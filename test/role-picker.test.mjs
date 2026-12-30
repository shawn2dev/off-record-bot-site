import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import { OffRecordClient } from '../scripts/off-record-auth.js';
import { t } from '../scripts/off-record-locale.js';
import {
  can, routeFor, validLevelRoleSettings, validPersonalRoleSettings, validSanctionSettings,
  PERSONAL_ROLE_OWNER_DEFAULTS,
} from '../scripts/off-record-core.js';

class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.value = '';
    this.classList = {
      add: (...names) => { this.className = [...new Set([...(this.className || '').split(' '), ...names])].join(' '); },
      remove: (...names) => { this.className = (this.className || '').split(' ').filter((name) => !names.includes(name)).join(' '); },
      contains: (name) => (this.className || '').split(' ').includes(name),
    };
  }

  setAttribute(key, value) {
    this[key] = key === 'selected' || (key === 'disabled' && this.tagName === 'BUTTON')
      ? true : String(value);
  }
  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }
  get options() { return this.children.filter((child) => child.tagName === 'OPTION'); }
  get selectedOptions() { return this.options.filter((child) => child.selected); }
  set value(value) {
    this.savedValue = String(value);
    if (this.tagName === 'SELECT') this.options.forEach((option) => { option.selected = option.value === value; });
  }
  get value() {
    if (this.tagName === 'SELECT') return this.selectedOptions[0]?.value ?? this.savedValue;
    return this.savedValue;
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  remove() { this.removed = true; }
  contains(node) { return this === node || this.children.some((child) => child.contains(node)); }
  focus() { this.focused = true; }
  scrollIntoView() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  checkValidity() { return true; }

  reportValidity() { return this.checkValidity(); }

  querySelectorAll(selector) {
    const nodes = descendants(this.children);
    if (selector === '[name="sortOrder"]') return nodes.filter((node) => node.name === 'sortOrder');
    if (selector === '[name="categoryId"]') return nodes.filter((node) => node.name === 'categoryId');
    if (selector.startsWith('.')) return nodes.filter((node) => node.classList.contains(selector.slice(1)));
    if (selector === 'form') return nodes.filter((node) => node.tagName === 'FORM');
    if (selector === 'button') return nodes.filter((node) => node.tagName === 'BUTTON');
    return nodes.filter((node) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName) && node.name);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  dispatchEvent(event) { this.listeners[event.type]?.forEach((listener) => listener(event)); }
}

async function withDom(callback) {
  const previousDocument = globalThis.document;
  const previousNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = {
    body: new TestNode('body'),
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { await callback(); } finally {
    globalThis.document = previousDocument;
    globalThis.Node = previousNode;
  }
}

const descendants = (nodes) => nodes.flatMap((node) => [node, ...descendants(node.children)]);
const roles = [
  { id: '123456789012345001', name: '첫 역할' },
  { id: '123456789012345002', name: '두 번째 역할', dangerous: true },
];
const categories = [{ id: 'default', name: '기본 카테고리' }, { id: 'special', name: '특별한 기록' }];

test('operators can clear all drafts from the header without affecting member-only accounts', async () => {
  await withDom(async () => {
    const memory = new Map();
    const storage = {
      getItem: (key) => memory.get(key),
      setItem: (key, value) => memory.set(key, value),
    };
    const client = new OffRecordClient({
      origin: 'https://api.example.test', storage,
      fetcher: async () => Response.json({}), navigate() {},
      location: { href: 'https://site.example.test/', hash: '#/admin/personalroles' },
    });
    client.bindActor('operator', '111111111111111111');
    const successes = [];
    const errors = [];
    let renders = 0;
    const app = Object.assign(Object.create(Dashboard.prototype), {
      client, root: new TestNode('div'), nav: new TestNode('nav'),
      account: new TestNode('div'), currentRoute: 'admin/personalroles',
      me: { permissions: ['personalroles.manage'], user: { displayName: '운영자' } },
      busy: false, clearingDrafts: false, dirtyForms: new Set(['setting:personalroles']),
      renderPending() {}, success: (value) => successes.push(value), error: (error) => errors.push(error),
      async render() { renders += 1; this.editorValue = 'saved'; this.navigation(); },
    });
    client.onDraftChange = () => app.updateDraftButton();
    app.navigation();
    assert.deepEqual(app.account.children.map((node) => node.textContent),
      ['운영자', t('clearDrafts'), t('logout')]);
    assert.equal(app.clearDraftsButton.disabled, true);
    client.draft('setting:personalroles', { value: { promotionCostXp: 7 } });
    assert.equal(app.clearDraftsButton.disabled, false);
    app.editorValue = 'unsaved';
    let clearing = app.clearDrafts();
    assert.equal(app.clearDraftsButton.disabled, true);
    let dialog = document.body.children.at(-1);
    descendants([dialog]).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('cancel')).listeners.click[0]();
    await clearing;
    assert.equal(client.hasDrafts(), true);
    assert.equal(renders, 0);
    assert.equal(app.editorValue, 'unsaved');
    clearing = app.clearDrafts();
    dialog = document.body.children.at(-1);
    descendants([dialog]).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('clearDrafts')).listeners.click[0]();
    await clearing;
    assert.equal(client.hasDrafts(), false);
    assert.equal(app.dirtyForms.size, 0);
    assert.equal(app.editorValue, 'saved');
    assert.equal(renders, 1);
    assert.deepEqual(successes, ['draftsCleared']);
    assert.deepEqual(errors, []);
    assert.equal(app.clearDraftsButton.disabled, true);
    client.draft('setting:personalroles', { value: 9 });
    app.dirtyForms.add('setting:personalroles');
    storage.setItem = () => { throw new Error('storage failure'); };
    clearing = app.clearDrafts();
    dialog = document.body.children.at(-1);
    descendants([dialog]).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('clearDrafts')).listeners.click[0]();
    await clearing;
    assert.equal(errors[0].message, 'storageFailed');
    assert.equal(client.hasDrafts(), true);
    assert.equal(app.dirtyForms.size, 1);
    assert.equal(renders, 1);
    for (const permissions of [[], ['access.manage']]) {
      app.me = { permissions, user: { displayName: '회원' } };
      app.navigation();
      assert.equal(app.clearDraftsButton, null);
      assert.deepEqual(app.account.children.map((node) => node.textContent), ['회원', t('logout')]);
    }
  });
});

test('owner welcome controls retain templates, validate destinations and preserve legacy draft edits', async () => {
  await withDom(() => {
    const channel = '123456789012345009';
    const channels = [{ id: channel, name: '환영 채널', sendable: true }];
    const value = {
      promotionCostXp: 25000, channelIds: [],
      owners: [{ userId: '123456789012345004', personalRoleId: roles[0].id,
        sharedRoleId: null, maxRecipients: 2, hasDedicatedChannel: true,
        dedicatedChannelId: channel, welcomeMessage: '기존 {유저}' }],
    };
    const editor = Dashboard.personalRoleFields(value, roles, channels);
    descendants(editor.nodes).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('personalRoleEdit')).listeners.click[0]();
    let fields = descendants(editor.nodes);
    const message = fields.find((node) => node.name === 'personalRoleWelcomeMessage');
    assert.equal(message.value, '기존 {유저}');
    assert.equal(message.placeholder, '{유저}님 {채널}에 어서오세요!');
    assert.equal(fields.find((node) => node.name === 'personalRoleWelcomeChannel').value, channel);
    assert.equal(fields.find((node) => node.name === 'personalRoleWelcomeChannel').options[0].textContent, '미지정');
    message.value = '{유저}님 {채널}에 어서오세요! {역할}';
    editor.validate(editor.read());
    assert.throws(() => editor.validate({
      ...editor.read(), owners: [{ ...editor.read().owners[0], welcomeMessage: `${'x'.repeat(1977)}{역할}` }],
    }), (error) => error.validationMessage.includes(t('personalRoleWelcomeMessage')));
    editor.validate({
      ...editor.read(), owners: [{ ...editor.read().owners[0], welcomeMessage: `${'x'.repeat(1976)}{역할}` }],
    });
    assert.ok(t('personalRoleWelcomeHelp').includes('{역할}'));
    assert.throws(() => editor.validate({
      ...editor.read(), owners: [{ ...editor.read().owners[0], welcomeMessage: `${'x'.repeat(1801)}{채널}` }],
    }), (error) => error.validationMessage.includes(t('personalRoleWelcomeMessage')));
    assert.throws(() => editor.validate({
      ...editor.read(), owners: [{ ...editor.read().owners[0], dedicatedChannelId: '123456789012345008' }],
    }), (error) => error.validationMessage.includes(t('personalRoleWelcomeChannel')));
    fields.find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('personalRoleFinish')).listeners.click[0]();
    const preview = editor.preview(editor.read()).map((node) => node.textContent).join('\n');
    assert.ok(preview.includes('환영 채널'));
    assert.ok(preview.includes('{유저}님 {채널}에 어서오세요!'));
    descendants(editor.nodes).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('personalRoleEdit')).listeners.click[0]();
    fields = descendants(editor.nodes);
    fields.find((node) => node.name === 'personalRoleWelcomeMessage').value = '';
    assert.equal(editor.read().owners[0].welcomeMessage, '');
    const saved = { version: 3, layout: 'personalroles-v4:0', rawValues: ['wrong'],
      value: { ...value, owners: [{ userId: value.owners[0].userId, personalRoleId: roles[0].id,
        sharedRoleId: null, maxRecipients: 7, hasDedicatedChannel: true }] } };
    let restored;
    Dashboard.prototype.settingEditor.call({
      client: { draft: () => saved }, markDirty() {}, success() {}, busy: false,
    }, 'personalroles', { version: 3, value }, (current, baseline) => {
      restored = Dashboard.personalRoleFields(current, roles, channels, { initialOwners: baseline.owners });
      return restored;
    });
    assert.equal(restored.read().owners[0].maxRecipients, 7);
    assert.equal(restored.read().owners[0].dedicatedChannelId, channel);
    assert.equal(restored.read().owners[0].welcomeMessage, '기존 {유저}');
    assert.equal(restored.draftLayout, 'personalroles-v6:list');
  });
});

test('personal role registration preserves optional sharing, explicit quotas and independent permissions', async () => {
  const personal = '123456789012345001';
  const share = '123456789012345003';
  const value = {
    promotionCostXp: 25000, channelIds: [],
    owners: [{
      userId: '123456789012345004', personalRoleId: personal, sharedRoleId: share, maxRecipients: 2,
    }],
  };
  const available = [
    { id: '1575755637856403456', position: 20, name: '위 기준' },
    { id: share, position: 19, name: '나눔 역할' },
    { id: '1559964813814272020', position: 10, name: '아래 기준' },
    { id: personal, position: 5, name: '개인 역할' },
  ];
  assert.equal(validPersonalRoleSettings(value), true);
  assert.equal(validPersonalRoleSettings({
    ...value, owners: [...value.owners, ...value.owners],
  }), false);
  assert.equal(validPersonalRoleSettings({
    ...value, owners: [{ ...value.owners[0], maxRecipients: -1 }],
  }), false);
  assert.equal(routeFor('#/admin/personalroles')[2], 'personalroles.manage');
  assert.equal(can({ permissions: ['levelroles.manage'] }, 'personalroles.manage'), false);
  await withDom(() => {
    const names = { [value.owners[0].userId]: '서버 닉네임' };
    const editor = Dashboard.personalRoleFields(value, available, [], { names });
    assert.deepEqual(editor.read(), {
      ...value,
      shop: {
        creationCostXp: 100000, creationEnabled: true,
        quotaCostXp: 100000, channelCostXp: 500000,
        quotaMaxRecipients: 15,
        channelMinRecipients: 5,
        promotionEnabled: true, quotaEnabled: true, channelEnabled: true,
      },
      owners: value.owners.map((owner) => ({ ...PERSONAL_ROLE_OWNER_DEFAULTS, ...owner })),
    });
    editor.validate(editor.read());
    const table = descendants(editor.nodes).find((node) => node.tagName === 'TABLE');
    assert.ok(table.textContent.includes('서버 닉네임'));
    assert.ok(!table.textContent.includes(value.owners[0].userId));
    assert.ok(!descendants(editor.nodes).some((node) => node.name === 'personalRoleOwner'));
    descendants(editor.nodes).find((node) => node.textContent === t('personalRoleEdit')
      && node.tagName === 'BUTTON').listeners.click[0]();
    const fields = descendants(editor.nodes);
    const personalSelect = fields.find((node) => node.name === 'personalRolePersonal');
    assert.ok(!personalSelect.options.some((option) => option.value === share));
    const shared = fields.find((node) => node.name === 'personalRoleShared');
    assert.deepEqual(shared.options.map((option) => option.value), ['', share]);
    shared.value = '';
    assert.equal(editor.read().owners[0].sharedRoleId, null);
    editor.validate(editor.read());
    const maximum = fields.find((node) => node.name === 'personalRoleMaximum');
    maximum.value = '0';
    editor.validate(editor.read());
    maximum.value = '-1';
    assert.throws(() => editor.validate(editor.read()), /personalRoleInvalid/);
    maximum.value = '2';
    assert.ok(editor.preview(editor.read()).some((node) => node.textContent.includes('개인 역할')));
    assert.ok(editor.preview(editor.read()).some((node) => node.textContent.includes('서버 닉네임')));
    assert.ok(editor.preview(editor.read()).every((node) => !node.textContent.includes(value.owners[0].userId)));
    maximum.value = '7';
    fields.find((node) => node.tagName === 'BUTTON' && node.textContent === t('personalRoleFinish')).listeners.click[0]();
    assert.equal(editor.read().owners[0].maxRecipients, 7);
    assert.ok(!descendants(editor.nodes).some((node) => node.name === 'personalRoleOwner'));
    const unsafe = Dashboard.personalRoleFields(value, available.map((role) => ({
      ...role, productRegistered: role.id === personal,
    })), []);
    assert.throws(() => unsafe.validate(unsafe.read()), /personalRoleInvalid/);
    const missingChannel = Dashboard.personalRoleFields({
      ...value, channelIds: ['123456789012345009'],
    }, available, []);
    assert.deepEqual(missingChannel.read().channelIds, ['123456789012345009']);
    assert.throws(() => missingChannel.validate(missingChannel.read()), /personalRoleInvalid/);
  });
});

test('sanction settings keep six independent role lists and an explicit non-persistent retroactivity choice', async () => {
  await withDom(() => {
    const value = {
      banThreshold: 0,
      verbalCheckRoles: [],
      commandRoles: { warn: [], deduct: [], kick: [], ban: [], check: [], timeout: [] },
    };
    assert.equal(routeFor('#/admin/sanctions')[2], 'sanctions.manage');
    const editor = Dashboard.sanctionFields(value, roles);
    editor.validate(editor.read());
    assert.deepEqual(editor.read(), value);
    assert.deepEqual(editor.request(), { applyExisting: false });
    assert.equal(editor.changed(), false);
    const nodes = descendants(editor.nodes);
    nodes.find((node) => node.name === 'sanctionThreshold').value = '3';
    nodes.find((node) => node.name === 'sanctionApplyExisting').checked = true;
    assert.equal(editor.read().banThreshold, 3);
    assert.equal(editor.changed(), true);
    assert.deepEqual(editor.request(), { applyExisting: true });
    assert.ok(!Object.hasOwn(editor.read(), 'applyExisting'));
    assert.ok(editor.preview(editor.read()).some((node) => node.textContent.includes('모든 서버원')));
    assert.ok(editor.preview(editor.read()).some((node) => node.textContent.includes(t('sanctionNoVerbalViewers'))));
    const viewers = nodes.find((node) => node.name === 'sanctionVerbalCheckRoles');
    viewers.options.forEach((option) => { option.selected = true; });
    assert.deepEqual(editor.read().verbalCheckRoles, roles.map(({ id }) => id));
    editor.validate(editor.read());
    assert.deepEqual(editor.read().commandRoles.check, []);
    const timeout = nodes.find((node) => node.name === 'sanction_timeout');
    timeout.options[0].selected = true;
    assert.deepEqual(editor.read().commandRoles.timeout, [roles[0].id]);
    editor.validate(editor.read());
    assert.ok(editor.preview(editor.read()).some((node) => roles.every((role) => node.textContent.includes(role.name))));
    for (const invalidRoles of [
      null, 'invalid', ['invalid'], [roles[0].id, roles[0].id],
      Array.from({ length: 101 }, (_, index) => String(500000000000000000n + BigInt(index))),
    ]) {
      assert.equal(validSanctionSettings({ ...value, verbalCheckRoles: invalidRoles }), false);
    }
    nodes.find((node) => node.name === 'sanctionThreshold').value = '';
    assert.throws(() => editor.validate(editor.read()), /sanctionInvalid/);
    const invalid = Dashboard.sanctionFields({
      ...value,
      commandRoles: { ...value.commandRoles, ban: ['999999999999999999'] },
    }, roles);
    assert.throws(() => invalid.validate(invalid.read()), /sanctionInvalid/);
    const missingViewer = Dashboard.sanctionFields({
      ...value, verbalCheckRoles: ['999999999999999999'],
    }, roles);
    assert.throws(() => missingViewer.validate(missingViewer.read()), /sanctionInvalid/);
  });
});

test('personal shop prices, availability and dedicated-channel ownership use registration drafts and validation', async () => {
  await withDom(() => {
    const value = {
      promotionCostXp: 25000, channelIds: [],
      shop: {
        creationCostXp: 100000, creationEnabled: true,
        quotaCostXp: 100000, channelCostXp: 500000,
        quotaMaxRecipients: 15,
        channelMinRecipients: 5,
        promotionEnabled: true, quotaEnabled: true, channelEnabled: true,
      },
      owners: [{
        userId: '123456789012345004', personalRoleId: roles[0].id,
        sharedRoleId: null, maxRecipients: 2, hasDedicatedChannel: false,
        dedicatedChannelId: null, welcomeMessage: '',
      }],
    };
    const editor = Dashboard.personalRoleFields(value, roles, []);
    assert.deepEqual(editor.read(), value);
    const fields = descendants(editor.nodes);
    assert.ok(fields.find((node) => node.tagName === 'TH' && node.textContent === t('personalRoleDedicatedChannel')));
    assert.equal(fields.filter((node) => node.tagName === 'TD')[4].textContent, 'X');
    fields.find((node) => node.name === 'personalRoleQuotaCost').value = '123456';
    fields.find((node) => node.name === 'personalRoleCreationCost').value = '123457';
    fields.find((node) => node.name === 'personalRoleCreationEnabled').checked = false;
    fields.find((node) => node.name === 'personalRoleQuotaMaximum').value = '20';
    fields.find((node) => node.name === 'personalRoleChannelMinimum').value = '6';
    fields.find((node) => node.name === 'personalRoleChannelEnabled').checked = false;
    fields.find((node) => node.tagName === 'BUTTON' && node.textContent === t('personalRoleEdit')).listeners.click[0]();
    const active = descendants(editor.nodes);
    active.find((node) => node.name === 'personalRoleDedicatedChannel').checked = true;
    active.find((node) => node.tagName === 'BUTTON' && node.textContent === t('personalRoleFinish')).listeners.click[0]();
    const draft = editor.read();
    assert.equal(draft.shop.quotaCostXp, 123456);
    assert.equal(draft.shop.creationCostXp, 123457);
    assert.equal(draft.shop.creationEnabled, false);
    assert.equal(draft.shop.quotaMaxRecipients, 20);
    assert.equal(draft.shop.channelMinRecipients, 6);
    assert.equal(draft.shop.channelEnabled, false);
    assert.equal(draft.owners[0].hasDedicatedChannel, true);
    assert.equal(value.owners[0].hasDedicatedChannel, false);
    assert.equal(descendants(editor.nodes).filter((node) => node.tagName === 'TD')[4].textContent, 'O');
    const restored = Dashboard.personalRoleFields(JSON.parse(JSON.stringify(draft)), roles, [], { initialOwners: value.owners });
    assert.deepEqual(restored.read(), draft);
    restored.validate(draft);
    assert.ok(restored.preview(draft).some((node) => node.textContent.includes('123,456')));
    assert.ok(restored.preview(draft).some((node) => node.textContent.endsWith(' · O')));
    assert.match(restored.preview(draft).map((node) => node.textContent).join('\n'),
      new RegExp(`${t('personalRoleChannelMinimum')}\\s*:?\\s*6`));
    assert.throws(() => restored.validate({
      ...draft, shop: { ...draft.shop, creationCostXp: 0 },
    }), (error) => error.validationMessage.includes(t('personalRoleCreationCost')));
    assert.throws(() => restored.validate({
      ...draft, shop: { ...draft.shop, channelCostXp: 0 },
    }), (error) => error.validationMessage.includes(t('personalRoleChannelCost')));
    for (const quotaMaxRecipients of [0, 1001, 1.5, null]) {
      assert.throws(() => restored.validate({
        ...draft, shop: { ...draft.shop, quotaMaxRecipients },
      }), (error) => error.validationMessage.includes(t('personalRoleQuotaMaximum')));
    }
    for (const channelMinRecipients of [0, 1001, 1.5, null]) {
      assert.throws(() => restored.validate({
        ...draft, shop: { ...draft.shop, channelMinRecipients },
      }), (error) => error.validationMessage.includes(t('personalRoleChannelMinimum')));
    }
    assert.equal(validPersonalRoleSettings({
      ...draft, owners: [{ ...draft.owners[0], hasDedicatedChannel: 'true' }],
    }), false);
  });
});

test('legacy sanction drafts inherit current viewer roles and preserve old positional form edits', async () => {
  await withDom(() => {
    const legacy = {
      banThreshold: 0,
      commandRoles: { warn: [], deduct: [], kick: [], ban: [], check: [] },
    };
    const value = {
      ...legacy, verbalCheckRoles: [roles[0].id],
      commandRoles: { ...legacy.commandRoles, timeout: [roles[1].id] },
    };
    const saved = {
      version: 3,
      layout: 'sanctions-v1',
      value: { ...legacy, banThreshold: 3 },
      rawValues: ['4', false, [], [], [], [], []],
    };
    const original = structuredClone(saved);
    const dirty = [];
    const app = {
      busy: false,
      client: { draft: () => saved },
      success: () => {},
      markDirty: (id, changed) => dirty.push(changed),
    };
    let editor;
    Dashboard.prototype.settingEditor.call(app, 'sanctions', { version: 3, value }, (current) => {
      editor = Dashboard.sanctionFields(current, roles);
      return editor;
    });
    editor.validate(editor.read());
    assert.equal(editor.read().banThreshold, 4);
    assert.deepEqual(editor.read().verbalCheckRoles, [roles[0].id]);
    assert.deepEqual(editor.read().commandRoles.timeout, [roles[1].id]);
    assert.equal(dirty.at(-1), true);
    assert.deepEqual(saved, original);
    Dashboard.prototype.settingEditor.call(app, 'sanctions', { version: 3, value: legacy }, (current) => {
      editor = Dashboard.sanctionFields(current, roles);
      return editor;
    });
    assert.deepEqual(editor.read().verbalCheckRoles, []);
    assert.deepEqual(editor.read().commandRoles.timeout, []);
  });
});

test('sanction tables display member names, ranked warning pagination and explicit delivery failures', async () => {
  await withDom(async () => {
    const calls = [];
    const data = {
      items: [{ userId: '123456789012345004', displayName: '첫 회원', count: 5, verbalCount: 3, updatedAt: 1 }],
      nextCursor: { count: 5, userId: '123456789012345004' },
    };
    const app = {
      settingsPage: async (section) => {
        assert.equal(section, 'sanctions');
        return new TestNode('form');
      },
      client: { request: async (path) => {
        calls.push(path);
        if (path === '/api/sanctions') return data;
        if (path === '/api/sanctions/history') return {
          items: [{
            id: 1,
            userId: '123456789012345004',
            displayName: '첫 회원',
            actorId: '123456789012345005',
            actorDisplayName: '관리자',
            kind: 'auto-ban',
            amount: 0,
            countAfter: 5,
            reason: 'SANCTION_THRESHOLD_REACHED',
            state: 'failed',
            errorCode: 'SANCTION_TARGET_PROTECTED',
            createdAt: 1,
          }, {
            id: 2,
            userId: '123456789012345006',
            displayName: '구두 회원',
            actorId: '123456789012345005',
            actorDisplayName: '관리자',
            kind: 'warn',
            warningType: 'verbal',
            amount: 4,
            countAfter: 4,
            reason: '구두 안내 사유',
            state: 'recorded',
            createdAt: 1,
          }, {
            id: 3,
            userId: '123456789012345006',
            displayName: '구두 회원',
            actorId: '123456789012345005',
            actorDisplayName: '관리자',
            kind: 'deduct',
            warningType: 'verbal',
            amount: 1,
            countAfter: 3,
            reason: '구두 차감 사유',
            state: 'recorded',
            createdAt: 1,
          }],
          nextCursor: null,
        };
        return {
          items: [{ userId: '123456789012345006', displayName: '두 번째 회원', count: 0, verbalCount: 3, updatedAt: 1 }],
          nextCursor: null,
        };
      } },
      appendMore: Dashboard.prototype.appendMore,
      error: (error) => { throw error; },
    };
    const view = await Dashboard.prototype.sanctionsPage.call(app);
    const nodes = descendants([view]);
    assert.ok(view.textContent.includes('첫 회원'));
    assert.ok(view.textContent.includes('관리자'));
    assert.ok(!view.textContent.includes('123456789012345004'));
    assert.ok(nodes.some((node) => node.textContent === t('sanctionRetry')));
    assert.ok(view.textContent.includes(t('sanctionProtectedError')));
    assert.ok(view.textContent.includes(t('sanctionVerbalCount')));
    assert.ok(view.textContent.includes(t('sanction_kind_verbal_warn')));
    assert.ok(view.textContent.includes(t('sanction_kind_verbal_deduct')));
    const firstRow = nodes.find((node) => node.tagName === 'TR' && node.textContent.includes('첫 회원'));
    assert.deepEqual(firstRow.children.slice(2, 4).map((node) => node.textContent), ['5', '3']);
    const more = nodes.find((node) => node.tagName === 'BUTTON' && node.textContent === t('loadMore'));
    await more.listeners.click[0]();
    assert.equal(calls.at(-1), '/api/sanctions?count=5&userId=123456789012345004');
    assert.equal(more.hidden, true);
    assert.ok(view.textContent.includes('두 번째 회원'));
  });
});

test('timeout history renders normalized day-hour-minute durations instead of a warning amount', async () => {
  await withDom(async () => {
    const app = {
      settingsPage: async () => new TestNode('form'),
      client: { request: async (path) => {
        if (path === '/api/sanctions') return { items: [], nextCursor: null };
        assert.equal(path, '/api/sanctions/history');
        return {
          items: [{
            id: 1, userId: '123456789012345004', displayName: '회원',
            actorId: '123456789012345005', actorDisplayName: '관리자',
            kind: 'timeout', warningType: 'warn', amount: 0, durationMs: 90600000,
            countAfter: 2, reason: 'timeout', state: 'succeeded', createdAt: 1,
          }],
          nextCursor: null,
        };
      } },
      appendMore: () => {},
    };
    const view = await Dashboard.prototype.sanctionsPage.call(app);
    assert.ok(view.textContent.includes('1일 1시간 10분'));
    assert.ok(view.textContent.includes(t('sanction_kind_timeout')));
    assert.ok(view.textContent.includes(t('sanctionAmount')));
    assert.ok(!view.textContent.includes('{days}'));
  });
});

test('member warning rows lazily expand, paginate only that member and reuse loaded details', async () => {
  await withDom(async () => {
    const calls = [];
    const memberPath = '/api/sanctions/history?userId=123456789012345004';
    const event = (id, kind, warningType, reason) => ({
      id, kind, warningType, reason, userId: '123456789012345004',
      displayName: '회원', actorDisplayName: '상담 관리자',
      actorId: '123456789012345005', amount: 1, countAfter: 2,
      createdAt: 1, state: 'recorded',
    });
    const app = {
      settingsPage: async () => new TestNode('form'),
      client: { request: async (path) => {
        calls.push(path);
        if (path === '/api/sanctions') return {
          items: [{ userId: '123456789012345004', displayName: '회원', count: 2, verbalCount: 1, updatedAt: 1 }],
          nextCursor: null,
        };
        if (path === '/api/sanctions/history') return { items: [], nextCursor: null };
        if (path === memberPath) return {
          items: [event(9, 'warn', 'verbal', '구두 안내'), event(8, 'deduct', 'warn', '경고 차감')],
          nextCursor: 8,
        };
        assert.equal(path, `${memberPath}&before=8`);
        return { items: [event(7, 'warn', 'warn', '이전 경고 사유')], nextCursor: null };
      } },
      appendMore: Dashboard.prototype.appendMore,
      error: (error) => { throw error; },
    };
    const view = await Dashboard.prototype.sanctionsPage.call(app);
    const nodes = () => descendants([view]);
    const toggle = nodes().find((node) => node.tagName === 'BUTTON' && node.textContent === t('sanctionShowHistory'));
    const detailRow = nodes().find((node) => node.tagName === 'TR' && node.children[0]?.colspan === '5');
    assert.equal(detailRow.hidden, true);
    assert.ok(!calls.includes(memberPath));
    await toggle.listeners.click[0]();
    assert.equal(toggle['aria-expanded'], 'true');
    assert.equal(detailRow.hidden, false);
    assert.ok(detailRow.textContent.includes('구두 안내'));
    assert.ok(detailRow.textContent.includes('상담 관리자'));
    assert.ok(detailRow.textContent.includes(t('sanction_kind_verbal_warn')));
    const more = nodes().find((node) => node.tagName === 'BUTTON' && node.textContent === t('loadMore'));
    await more.listeners.click[0]();
    assert.equal(calls.at(-1), `${memberPath}&before=8`);
    assert.ok(detailRow.textContent.includes('이전 경고 사유'));
    assert.equal(more.removed, true);
    await toggle.listeners.click[0]();
    assert.equal(detailRow.hidden, true);
    await toggle.listeners.click[0]();
    assert.equal(detailRow.hidden, false);
    assert.equal(calls.filter((path) => path === memberPath).length, 1);
  });
});

test('failed individual warning loads show an explicit error and allow retry with an empty result', async () => {
  await withDom(async () => {
    let attempts = 0;
    const errors = [];
    const app = {
      settingsPage: async () => new TestNode('form'),
      client: { request: async (path) => {
        if (path === '/api/sanctions') return {
          items: [{ userId: '123456789012345004', displayName: '회원', count: 1, verbalCount: 0, updatedAt: 1 }],
          nextCursor: null,
        };
        if (path === '/api/sanctions/history') return { items: [], nextCursor: null };
        attempts += 1;
        if (attempts === 1) throw new Error('Simulated connection failure');
        return { items: [], nextCursor: null };
      } },
      appendMore: Dashboard.prototype.appendMore,
      error: (error) => errors.push(error.message),
    };
    const view = await Dashboard.prototype.sanctionsPage.call(app);
    const nodes = () => descendants([view]);
    const toggle = nodes().find((node) => node.tagName === 'BUTTON' && node.textContent === t('sanctionShowHistory'));
    await toggle.listeners.click[0]();
    assert.ok(view.textContent.includes(t('sanctionMemberHistoryError')));
    assert.deepEqual(errors, ['Simulated connection failure']);
    assert.equal(toggle.disabled, false);
    const retry = nodes().find((node) => node.tagName === 'BUTTON' && node.textContent === t('retry'));
    await retry.listeners.click[0]();
    assert.equal(attempts, 2);
    assert.ok(!view.textContent.includes(t('sanctionMemberHistoryError')));
    assert.ok(view.textContent.includes(t('sanctionMemberHistoryEmpty')));
  });
});

test('personal role settings fetch authorized channels and move reviews without unrelated permissions', async () => {
  await withDom(async () => {
    const calls = [];
    const value = {
      promotionCostXp: 25000, owners: [], channelIds: [],
      shop: {
        creationCostXp: 100000, creationEnabled: true,
        quotaCostXp: 100000, channelCostXp: 500000,
        quotaMaxRecipients: 15,
        channelMinRecipients: 5,
        promotionEnabled: true, quotaEnabled: true, channelEnabled: true,
      },
    };
    const app = {
      me: { permissions: ['personalroles.manage'] },
      getRoles: async () => [],
      client: { request: async (path) => {
        calls.push(path);
        if (path === '/api/channels') return { items: [] };
        if (path === '/api/personalroles/moves') return { items: [] };
        return { sections: { personalroles: { version: 1, value } } };
      }, draft: () => undefined },
      memberNames: {},
      loadMemberNames: Dashboard.prototype.loadMemberNames,
      settingEditor: (section, record, builder) => {
        assert.equal(section, 'personalroles');
        assert.deepEqual(builder(record.value, record.value).read(), value);
        return new TestNode('form');
      },
      personalRoleMovesPanel: Dashboard.prototype.personalRoleMovesPanel,
    };
    const view = await Dashboard.prototype.settingsPage.call(app, 'personalroles');
    assert.deepEqual(calls, ['/api/settings', '/api/channels', '/api/personalroles/moves']);
    assert.ok(view.textContent.includes(t('personalRoleNoPending')));
  });
});

test('personal role editors exclude response-only nickname metadata from baselines and save payloads', async () => {
  await withDom(async () => {
    const value = {
      promotionCostXp: 25000,
      channelIds: [],
      owners: [{
        userId: '123456789012345004',
        personalRoleId: roles[0].id,
        sharedRoleId: null,
        maxRecipients: 2,
        displayName: '서버 닉네임',
      }, {
        userId: '123456789012345005',
        personalRoleId: '123456789012345003',
        sharedRoleId: null,
        maxRecipients: 3,
        displayName: null,
      }],
    };
    const original = structuredClone(value);
    const available = [...roles, { id: '123456789012345003', name: '추가 개인역할' }];
    const names = { [value.owners[0].userId]: '서버 닉네임' };
    const dirty = [];
    const writes = [];
    const notices = [];
    const cleared = [];
    let draft;
    let editor;
    const app = {
      busy: false,
      client: {
        draft: (id, next) => {
          if (next !== undefined) draft = next;
          return draft;
        },
        clearDraft: (id) => cleared.push(id),
      },
      markDirty: (id, changed) => dirty.push(changed),
      mutate: async (...args) => { writes.push(args); return {}; },
      success: (message) => notices.push(message),
      render: async () => {},
    };
    const view = Dashboard.prototype.settingEditor.call(app, 'personalroles', { version: 3, value }, (current, baseline) => {
      editor = Dashboard.personalRoleFields(current, available, [], {
        names, initialOwners: baseline.owners,
      });
      return editor;
    });
    const form = descendants([view]).find((node) => node.tagName === 'FORM');
    const save = descendants([view]).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('save'));
    assert.equal(dirty.at(-1), false);
    assert.equal(save.disabled, true);
    assert.equal(descendants([view]).filter((node) => node.textContent === t('personalRoleSaved')).length, 2);
    assert.ok(!descendants([view]).some((node) => node.classList.contains('or-error')));
    descendants(editor.nodes).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('personalRoleEdit')).listeners.click[0]();
    descendants(editor.nodes).find((node) => node.name === 'personalRoleMaximum').value = '10';
    descendants(editor.nodes).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('personalRoleFinish')).listeners.click[0]();
    form.dispatchEvent(new Event('input'));
    assert.equal(dirty.at(-1), true);
    assert.equal(save.disabled, false);
    assert.equal(draft.value.owners[0].maxRecipients, 10);
    await form.listeners.submit[0]({ preventDefault() {} });
    assert.equal(writes.length, 1);
    assert.equal(writes[0][1], '/api/settings/personalroles');
    const request = writes[0][2];
    assert.equal(request.version, 3);
    assert.deepEqual(request.patch.owners, value.owners.map((owner, index) => ({
      userId: owner.userId,
      personalRoleId: owner.personalRoleId,
      sharedRoleId: owner.sharedRoleId,
      maxRecipients: index === 0 ? 10 : 3,
      hasDedicatedChannel: false,
      dedicatedChannelId: null,
      welcomeMessage: '',
    })));
    assert.deepEqual(cleared, ['setting:personalroles']);
    assert.deepEqual(notices, ['saved']);
    assert.deepEqual(value, original);
  });
});

test('personal role drafts retain edits while dropping response-only nickname metadata', async () => {
  await withDom(() => {
    const value = {
      promotionCostXp: 25000,
      channelIds: [],
      owners: [{
        userId: '123456789012345004',
        personalRoleId: roles[0].id,
        sharedRoleId: null,
        maxRecipients: 2,
        displayName: '현재 닉네임',
      }],
    };
    const saved = {
      version: 3,
      layout: 'personalroles-v3:list',
      value: {
        ...structuredClone(value),
        owners: [{ ...value.owners[0], displayName: '이전 닉네임', maxRecipients: 10 }],
      },
    };
    const original = structuredClone(saved);
    const notices = [];
    const dirty = [];
    const app = {
      busy: false,
      client: { draft: () => saved },
      success: (message) => notices.push(message),
      markDirty: (id, changed) => dirty.push(changed),
    };
    let editor;
    const view = Dashboard.prototype.settingEditor.call(app, 'personalroles', { version: 3, value }, (current, baseline) => {
      editor = Dashboard.personalRoleFields(current, roles, [], { initialOwners: baseline.owners });
      return editor;
    });
    editor.validate(editor.read());
    assert.deepEqual(editor.read().owners, [{
      userId: value.owners[0].userId,
      personalRoleId: roles[0].id,
      sharedRoleId: null,
      maxRecipients: 10,
      hasDedicatedChannel: false,
      dedicatedChannelId: null,
      welcomeMessage: '',
    }]);
    assert.equal(dirty.at(-1), true);
    assert.equal(descendants([view]).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('save')).disabled, false);
    assert.equal(descendants([view]).filter((node) => node.name === 'personalRoleOwner').length, 0);
    assert.ok(descendants([view]).some((node) => node.textContent === t('personalRoleUnsaved')));
    assert.deepEqual(notices, ['personalRoleDraftRestored']);
    assert.deepEqual(saved, original);
  });
});

test('legacy personal-shop drafts inherit current purchase limits without changing server settings', async () => {
  await withDom(() => {
    const value = {
      promotionCostXp: 25000, channelIds: [],
      shop: {
        quotaCostXp: 100000, channelCostXp: 500000, quotaMaxRecipients: 20,
        channelMinRecipients: 7,
        promotionEnabled: true, quotaEnabled: true, channelEnabled: true,
      },
      owners: [{
        userId: '123456789012345004', personalRoleId: roles[0].id,
        sharedRoleId: null, maxRecipients: 2, hasDedicatedChannel: false,
      }],
    };
    const saved = { version: 3, value: structuredClone(value), layout: 'personalroles-v3:list' };
    delete saved.value.shop.quotaMaxRecipients;
    delete saved.value.shop.channelMinRecipients;
    let dirty;
    let editor;
    const app = {
      client: { draft: () => saved },
      markDirty: (id, changed) => { dirty = changed; },
      success: () => {},
    };
    Dashboard.prototype.settingEditor.call(app, 'personalroles', { version: 3, value }, (current, baseline) => {
      editor = Dashboard.personalRoleFields(current, roles, [], { initialOwners: baseline.owners });
      return editor;
    });
    assert.equal(editor.read().shop.quotaMaxRecipients, 20);
    assert.equal(editor.read().shop.channelMinRecipients, 7);
    assert.equal(dirty, false);
    assert.equal(Object.hasOwn(saved.value.shop, 'quotaMaxRecipients'), false);
    assert.equal(Object.hasOwn(saved.value.shop, 'channelMinRecipients'), false);
    const invalid = Dashboard.personalRoleFields({
      ...value, shop: { ...value.shop, quotaMaxRecipients: null },
    }, roles, []);
    assert.throws(() => invalid.validate(invalid.read()), (error) => (
      error.validationMessage.includes(t('personalRoleQuotaMaximum'))
    ));
  });
});

test('v5 personal-shop raw inputs restore around new creation fields without changing the saved draft', async () => {
  await withDom(() => {
    const value = {
      promotionCostXp: 25000, channelIds: [], owners: [],
      shop: {
        quotaCostXp: 100000, channelCostXp: 500000, quotaMaxRecipients: 15,
        channelMinRecipients: 5, promotionEnabled: true, quotaEnabled: true, channelEnabled: true,
      },
    };
    const fields = descendants(Dashboard.personalRoleFields(value, roles, []).nodes)
      .filter((node) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName) && node.name
        && !['personalRoleCreationCost', 'personalRoleCreationEnabled'].includes(node.name));
    fields.find((node) => node.name === 'personalRoleQuotaCost').value = '43210';
    const saved = {
      version: 3, value: structuredClone(value), layout: 'personalroles-v5:list',
      rawValues: fields.map((node) => (node.type === 'checkbox' ? node.checked : node.value)),
    };
    const original = structuredClone(saved);
    const app = { client: { draft: () => saved }, markDirty() {}, success() {} };
    let editor;
    Dashboard.prototype.settingEditor.call(app, 'personalroles', { version: 3, value }, (current, baseline) => {
      editor = Dashboard.personalRoleFields(current, roles, [], { initialOwners: baseline.owners });
      return editor;
    });
    assert.equal(editor.read().shop.quotaCostXp, 43210);
    assert.equal(editor.read().shop.creationCostXp, 100000);
    assert.equal(editor.read().shop.creationEnabled, true);
    assert.deepEqual(saved, original);
  });
});

test('personal role drafts stay collapsed on entry and reopen only when editing is requested', async () => {
  await withDom(() => {
    const channels = [
      { id: '123456789012345101', name: '봇-명령어', sendable: true },
      { id: '123456789012345102', name: '역할-관리', sendable: true },
    ];
    const value = {
      promotionCostXp: 25000, channelIds: [channels[0].id],
      owners: [{
        userId: '123456789012345004', personalRoleId: roles[0].id,
        sharedRoleId: null, maxRecipients: 2,
      }],
    };
    const editor = Dashboard.personalRoleFields(value, roles, channels, { editingIndex: 0 });
    assert.equal(descendants(editor.nodes).filter((node) => node.name === 'personalRoleOwner').length, 0);
    descendants(editor.nodes).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('personalRoleEdit')).listeners.click[0]();
    const nodes = descendants(editor.nodes);
    const check = nodes.find((node) => node.type === 'checkbox' && node.value === channels[1].id);
    check.checked = true;
    check.dispatchEvent(new Event('input'));
    assert.deepEqual(editor.read().channelIds, channels.map((channel) => channel.id));
    assert.equal(nodes.find((node) => node.type === 'search').placeholder, t('channelSearch'));
    assert.equal(editor.draftLayout, 'personalroles-v6:0');
    nodes.find((node) => node.name === 'personalRoleMaximum').value = '8';
    const restored = Dashboard.personalRoleFields(editor.read(), roles, channels, {
      editingIndex: 0, initialOwners: value.owners,
    });
    assert.equal(restored.read().owners[0].maxRecipients, 8);
    assert.equal(descendants(restored.nodes).filter((node) => node.name === 'personalRoleOwner').length, 0);
    assert.ok(descendants(restored.nodes).some((node) => node.textContent === t('personalRoleUnsaved')));
    descendants(restored.nodes).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('personalRoleEdit')).listeners.click[0]();
    assert.equal(descendants(restored.nodes).find((node) => node.name === 'personalRoleMaximum').value, '8');
    nodes.find((node) => node.tagName === 'BUTTON' && node.textContent === t('cancel')).listeners.click[0]();
    assert.equal(editor.read().owners[0].maxRecipients, 2);
    assert.deepEqual(editor.read().channelIds, channels.map((channel) => channel.id));
  });
});

test('personal role validation identifies the exact registration and invalid field', async () => {
  await withDom(() => {
    const owner = {
      userId: '123456789012345004', personalRoleId: roles[0].id,
      sharedRoleId: null, maxRecipients: 2,
    };
    const value = { promotionCostXp: 25000, channelIds: [], owners: [owner] };
    const available = [...roles, { id: '123456789012345003', name: '추가 개인역할' }];
    const second = { ...owner, userId: '123456789012345005', personalRoleId: available[2].id };
    const cases = [
      [{ ...value, owners: [{ ...owner, userId: '123' }] }, available, ['유저 ID', '17~20자리']],
      [{ ...value, owners: [owner, { ...second, userId: owner.userId }] }, available, ['유저 ID', '이미 등록']],
      [{ ...value, owners: [owner, { ...second, personalRoleId: owner.personalRoleId }] }, available, ['개인역할', '첫 역할', '사용 중']],
      [{ ...value, owners: [{ ...owner, maxRecipients: -1 }] }, available, ['나눔 인원 한도', '0~1,000']],
      [{ ...value, owners: [{ ...owner, personalRoleId: '' }] }, available, ['개인역할', '선택']],
      [value, available.map((role) => ({ ...role, productRegistered: role.id === owner.personalRoleId })), ['개인역할', '상점 상품']],
      [value, available.map((role) => ({ ...role, managed: role.id === owner.personalRoleId })), ['개인역할', 'Discord 연동']],
      [value, available.map((role) => ({ ...role, manageable: role.id !== owner.personalRoleId })), ['개인역할', '관리할 수 없']],
      [value, available.map((role) => ({ ...role, dangerous: role.id === owner.personalRoleId })), ['개인역할', '안전정책']],
      [value, available.filter((role) => role.id !== owner.personalRoleId), ['개인역할', '찾을 수 없']],
      [{ ...value, promotionCostXp: 0 }, available, ['나눔역 순서 상승', '1~1,000,000,000']],
      [{ ...value, channelIds: ['123456789012345009'] }, available, ['명령어 사용 가능 채널', '사용할 수 없']],
    ];
    for (const [settings, catalog, expected] of cases) {
      const editor = Dashboard.personalRoleFields(settings, catalog, []);
      assert.throws(() => editor.validate(editor.read()), (error) => (
        error.message === 'personalRoleInvalid'
        && expected.every((message) => error.validationMessage?.includes(message))
      ), expected.join(' / '));
    }
  });
});

test('an empty recipient limit remains invalid after draft serialization instead of becoming zero', async () => {
  await withDom(() => {
    const value = {
      promotionCostXp: 25000, channelIds: [],
      owners: [{
        userId: '123456789012345004', personalRoleId: roles[0].id,
        sharedRoleId: null, maxRecipients: 2,
      }],
    };
    const editor = Dashboard.personalRoleFields(value, roles, []);
    descendants(editor.nodes).find((node) => node.tagName === 'BUTTON'
      && node.textContent === t('personalRoleEdit')).listeners.click[0]();
    descendants(editor.nodes).find((node) => node.name === 'personalRoleMaximum').value = '';
    const saved = JSON.parse(JSON.stringify(editor.read()));
    assert.equal(saved.owners[0].maxRecipients, null);
    const restored = Dashboard.personalRoleFields(saved, roles, []);
    assert.equal(descendants(restored.nodes).filter((node) => node.name === 'personalRoleOwner').length, 0);
    assert.throws(() => restored.validate(restored.read()), (error) => (
      error.validationMessage?.includes('나눔 인원 한도')
    ));
  });
});

test('legacy active drafts retain empty limits and show precise unsaved-state validation while collapsed', async () => {
  await withDom(() => {
    const value = {
      promotionCostXp: 25000, channelIds: [],
      owners: [{
        userId: '123456789012345004', personalRoleId: roles[0].id,
        sharedRoleId: null, maxRecipients: 0,
      }],
    };
    const saved = {
      version: 3, value: structuredClone(value), layout: 'personalroles-v2:0',
      rawValues: ['25000', [], value.owners[0].userId, roles[0].id, '', ''],
    };
    const notices = [];
    const app = {
      client: { draft: () => saved },
      success: (message) => notices.push(message),
      markDirty: () => {},
    };
    let editor;
    const view = Dashboard.prototype.settingEditor.call(app, 'personalroles', { version: 3, value }, (current, baseline) => {
      editor = Dashboard.personalRoleFields(current, roles, [], { initialOwners: baseline.owners });
      return editor;
    });
    const nodes = descendants([view]);
    assert.equal(nodes.filter((node) => node.name === 'personalRoleOwner').length, 0);
    assert.equal(editor.read().owners[0].maxRecipients, null);
    assert.ok(nodes.some((node) => node.textContent === t('personalRoleUnsaved')));
    assert.ok(nodes.some((node) => node.classList.contains('or-validation')
      && node.textContent.includes('나눔 인원 한도') && node.textContent.includes('빈칸')));
    assert.deepEqual(notices, ['personalRoleDraftRestored']);
    assert.equal(saved.value.owners[0].maxRecipients, 0);
  });
});

test('member nickname lookup batches all 100 owners without making an empty request', async () => {
  const calls = [];
  const ids = Array.from({ length: 100 }, (_, index) => String(123456789012345000n + BigInt(index)));
  const app = {
    memberNames: {},
    client: { request: async (path) => {
      const page = new URL(path, 'https://api.test').searchParams.get('ids').split(',');
      calls.push(page);
      return { items: page.map((userId) => ({ userId, displayName: `닉네임 ${userId.slice(-3)}` })) };
    } },
  };
  await Dashboard.prototype.loadMemberNames.call(app, []);
  assert.equal(calls.length, 0);
  await Dashboard.prototype.loadMemberNames.call(app, [...ids, ids[0]]);
  assert.deepEqual(calls.map((page) => page.length), [50, 50]);
  assert.equal(Object.keys(app.memberNames).length, 100);
});

test('level role rules preserve exclusive removal levels, optional limits and the independent management permission', async () => {
  const value = { enabled: true, rules: [{ roleId: roles[0].id, fromLevel: 0, removeLevel: 10 }] };
  assert.equal(validLevelRoleSettings(value), true);
  for (const patch of [
    { fromLevel: -1 }, { fromLevel: 1.5 }, { removeLevel: 0 }, { removeLevel: '10' }, { roleId: 'bad' },
  ]) assert.equal(validLevelRoleSettings({ ...value, rules: [{ ...value.rules[0], ...patch }] }), false);
  assert.equal(validLevelRoleSettings({ ...value, rules: [...value.rules, ...value.rules] }), false);
  const permission = routeFor('#/admin/levelroles')[2];
  assert.equal(permission, 'levelroles.manage');
  assert.equal(can({ permissions: ['nickname.manage'] }, permission), false);
  assert.equal(can({ permissions: [permission] }, permission), true);
  await withDom(() => {
    const editor = Dashboard.levelRoleFields(value, roles);
    assert.deepEqual(editor.read(), value);
    editor.validate(editor.read());
    const fields = descendants(editor.nodes);
    const remove = fields.find((node) => node.name === 'removeLevel');
    remove.value = '';
    assert.equal(editor.read().rules[0].removeLevel, null);
    editor.validate(editor.read());
    const from = fields.find((node) => node.name === 'fromLevel');
    from.value = '';
    assert.throws(() => editor.validate(editor.read()), /invalidLevelRoles/);
    from.value = '10'; remove.value = '10';
    assert.throws(() => editor.validate(editor.read()), /invalidLevelRoles/);
    remove.value = '11'; editor.validate(editor.read());
    assert.ok(editor.preview(editor.read()).some((node) => node.textContent.includes(t('levelrolesConfirm'))));
    assert.ok(editor.preview(editor.read()).some((node) => node.textContent.includes(roles[0].name)));
    const add = fields.find((node) => node.tagName === 'BUTTON' && node.textContent === t('addLevelRole'));
    add.listeners.click[0]();
    assert.equal(editor.read().rules.length, 2);
    assert.throws(() => editor.validate(editor.read()), /invalidLevelRoles/);
    const row = descendants(editor.nodes).filter((node) => node.tagName === 'FIELDSET').at(-1);
    row.remove = () => { row.removed = true; };
    const deleteRule = descendants([row]).find((node) => node.tagName === 'BUTTON' && node.textContent === t('removeLevelRole'));
    deleteRule.listeners.click[0]();
    assert.equal(editor.read().rules.length, 1);
    assert.equal(row.removed, true);
    const productEditor = Dashboard.levelRoleFields(value, [{ ...roles[0], productRegistered: true }]);
    assert.throws(() => productEditor.validate(productEditor.read()), /invalidLevelRoles/);
    const productOption = descendants(productEditor.nodes).find((node) => node.tagName === 'OPTION' && node.value === roles[0].id);
    assert.equal(Object.hasOwn(productOption, 'disabled'), true);
  });
});

test('level role settings load roles and sync status and explain backend updates explicitly', async () => {
  await withDom(async () => {
    const calls = [];
    const value = { enabled: false, rules: [] };
    const app = {
      client: { request: async (path) => {
        calls.push(path);
        return { sections: { levelroles: { version: 0, value } } };
      } },
      me: { owner: true },
      getRoles: async () => roles,
      settingEditor: (section, record, builder) => {
        assert.equal(section, 'levelroles');
        return builder(record.value).nodes[0];
      },
      levelRolesPanel: async () => new TestNode('section'),
    };
    await Dashboard.prototype.settingsPage.call(app, 'levelroles');
    assert.deepEqual(calls, ['/api/settings']);
    app.client.request = async () => ({ sections: {} });
    await assert.rejects(Dashboard.prototype.settingsPage.call(app, 'levelroles'), new RegExp(t('levelrolesUpdateRequired')));
  });
});

test('log settings show channel/category names, allow shared channels and disable unavailable channels', async () => {
  await withDom(() => {
    const channels = [
      { id: '123456789012346001', name: '▸역할구매로그', categoryName: '서버 기록', sendable: true },
      { id: '123456789012346002', name: '권한 없음', categoryName: null, sendable: false },
    ];
    const value = {
      purchase: channels[0].id,
      raffle: channels[0].id,
      gift: null,
      xp: null,
      forum: null,
      quiz: channels[0].id,
      personalRolePurchase: channels[0].id,
      personalRoleManage: null,
    };
    const editor = Dashboard.logFields(value, channels);
    assert.deepEqual(editor.read(), value);
    editor.validate(editor.read());
    const selects = descendants(editor.nodes).filter((node) => node.tagName === 'SELECT');
    assert.equal(selects.length, 8);
    assert.ok(selects.every((select) => select.options[1].textContent === '서버 기록 · #▸역할구매로그'));
    assert.ok(selects.every((select) => select.options[2].disabled === ''));
    assert.ok(editor.preview(value).some((node) => node.textContent.includes('▸역할구매로그')));
    assert.ok(editor.preview(value).every((node) => !node.textContent.includes(channels[0].id)));
    selects[0].value = '';
    assert.equal(editor.read().purchase, null);
    const missing = Dashboard.logFields({ ...value, purchase: '999999999999999999' }, channels);
    assert.equal(missing.read().purchase, '999999999999999999');
    assert.throws(() => missing.validate(missing.read()), /invalidLogChannel/);
    assert.throws(() => editor.validate({ ...value, xp: channels[1].id }), /invalidLogChannel/);
    selects[6].value = '';
    selects[7].value = channels[0].id;
    assert.equal(editor.read().personalRolePurchase, null);
    assert.equal(editor.read().personalRoleManage, channels[0].id);
    assert.throws(() => editor.validate({
      ...value, personalRoleManage: channels[1].id,
    }), /invalidLogChannel/);
  });
});

test('forum reward settings keep activation times, enforce ascending tiers and readable forums', async () => {
  await withDom(() => {
    const forums = [
      { id: '123456789012347001', name: '사진전', categoryName: '커뮤니티', readable: true },
      { id: '123456789012347002', name: '비공개', categoryName: null, readable: false },
    ];
    const value = {
      enabled: true,
      adminRoleIds: [roles[0].id],
      forums: [{
        channelId: forums[0].id,
        roleMode: 'highest',
        addedAt: 1700000000000,
        tiers: [{ count: 10, xp: 100, roleId: null }, { count: 20, xp: 0, roleId: roles[0].id }],
      }],
    };
    const editor = Dashboard.forumRewardFields(value, roles, forums);
    assert.deepEqual(editor.read(), value);
    editor.validate(editor.read());
    assert.ok(editor.preview(value).some((node) => node.textContent.includes('커뮤니티 · #사진전')));
    const tierOrder = structuredClone(value);
    tierOrder.forums[0].tiers[1].count = 5;
    assert.throws(() => editor.validate(tierOrder), /invalidForumRewards/);
    const empty = structuredClone(value);
    empty.forums[0].tiers[0].xp = 0;
    assert.throws(() => editor.validate(empty), /invalidForumRewards/);
    const forumSelect = descendants(editor.nodes).find((node) => node.name === 'forumRewardForum');
    assert.equal(forumSelect.options.find((option) => option.value === forums[1].id).disabled, '');
    forumSelect.value = forums[1].id;
    assert.equal(editor.read().forums[0].addedAt, undefined);
    assert.throws(() => editor.validate(editor.read()), /invalidForumRewards/);
    const sharedRole = structuredClone(value);
    sharedRole.forums.push({
      channelId: forums[1].id,
      roleMode: 'keep',
      tiers: [{ count: 10, xp: 0, roleId: roles[0].id }],
    });
    const sharedEditor = Dashboard.forumRewardFields(sharedRole, roles, forums);
    sharedEditor.validate(sharedEditor.read());
    const duplicateTierRole = structuredClone(sharedRole);
    duplicateTierRole.forums[1].tiers.push({
      count: 20,
      xp: 0,
      roleId: roles[0].id,
    });
    const duplicateEditor = Dashboard.forumRewardFields(duplicateTierRole, roles, forums);
    assert.throws(
      () => duplicateEditor.validate(duplicateEditor.read()),
      /invalidForumRewards/,
    );
  });
});

test('log route requires delegatable logs.manage and loads settings, fresh channels and retry status', async () => {
  await withDom(async () => {
    const route = routeFor('#/admin/logs');
    assert.equal(route[2], 'logs.manage');
    assert.equal(can({ owner: true }, route[2]), true);
    assert.equal(can({ permissions: ['logs.manage'] }, route[2]), true);
    assert.equal(can({ permissions: ['admin.view'] }, route[2]), false);
    const requests = [];
    const app = {
      client: { request: async (path) => {
        requests.push(path);
        if (path === '/api/settings') return { sections: { logs: { version: 0, value: { purchase: null, raffle: null, gift: null, xp: null, forum: null } } } };
        if (path === '/api/channels') return { items: [] };
        return { items: [{ kind: 'gift', pending: 2, failed: 1 }] };
      } },
      settingEditor: (section, record, builder) => {
        assert.equal(section, 'logs');
        assert.equal(record.version, 0);
        const node = new TestNode('div');
        node.append(...builder(record.value).nodes);
        return node;
      },
    };
    const view = await Dashboard.prototype.settingsPage.call(app, 'logs');
    assert.deepEqual(requests.sort(), ['/api/settings', '/api/channels', '/api/logs'].sort());
    assert.ok(view.textContent.includes(t('failedLogs')));
    assert.ok(view.textContent.includes(t('logSettingsHelp')));
  });
});

test('owner role-policy controls search without edits, retain hidden choices, reset defaults and preview Korean permission names', async () => {
  await withDom(() => {
    const catalog = [
      { id: 'Administrator', label: '관리자', defaultBlocked: true },
      { id: 'MentionEveryone', label: '전체 멘션', defaultBlocked: true },
      { id: 'ViewChannel', label: '채널 보기', defaultBlocked: false },
    ];
    const value = { blockedPermissions: ['Administrator', 'MentionEveryone'] };
    const editor = Dashboard.rolePolicyFields(value, catalog);
    assert.deepEqual(editor.read(), value);
    const nodes = descendants(editor.nodes);
    const search = nodes.find((node) => node.type === 'search');
    const mention = nodes.find((node) => node.name === 'MentionEveryone');
    mention.checked = false;
    const before = editor.read();
    search.value = '전체';
    let stopped = false;
    search.dispatchEvent({ type: 'input', stopPropagation: () => { stopped = true; } });
    assert.equal(stopped, true);
    assert.deepEqual(editor.read(), before);
    const rows = nodes.filter((node) => node.classList.contains('or-permission-row'));
    assert.deepEqual(rows.map((node) => node.hidden), [true, false, true]);
    const reset = nodes.find((node) => node.tagName === 'BUTTON');
    reset.dispatchEvent(new Event('click'));
    assert.deepEqual(editor.read(), value);
    const preview = editor.preview(editor.read()).map((node) => node.textContent).join('');
    assert.ok(preview.includes('전체 멘션'));
    assert.ok(!preview.includes('MentionEveryone'));
    assert.throws(() => Dashboard.rolePolicyFields({ blockedPermissions: ['UnknownPermission'] }, catalog), /서버의 권한 목록/);
  });
});

test('owner role-policy pages use the protected catalog and standard versioned settings editor', async () => {
  const record = { version: 3, value: { blockedPermissions: [] }, catalog: [] };
  let request;
  let editor;
  const app = {
    client: { request: async (path) => { request = path; return record; } },
    settingEditor: (...args) => { editor = args; return 'policy-panel'; },
  };
  assert.equal(await Dashboard.prototype.rolePolicyPage.call(app), 'policy-panel');
  assert.equal(request, '/api/owner/role-policy');
  assert.equal(editor[0], 'rolepolicy');
  assert.equal(editor[1], record);
});

test('new product role lists exclude registered roles and reject stale drafts while edits keep their own role', async () => {
  await withDom(() => {
    const available = [
      { ...roles[0], productRegistered: true },
      { id: '123456789012345003', name: '새 상품 역할', productRegistered: false },
    ];
    const product = {
      title: '상품', description: '', roleId: '', priceXp: 100, sortOrder: 0, enabled: false, categoryId: 'default',
    };
    const created = Dashboard.productFields(product, null, available, categories);
    const select = descendants(created.nodes).find((node) => node.tagName === 'SELECT');
    assert.deepEqual(select.options.map((option) => option.value), [
      '', available[1].id,
    ]);
    assert.throws(() => created.validate({ ...product, roleId: roles[0].id }), /invalidProduct/);
    assert.doesNotThrow(() => created.validate({ ...product, roleId: available[1].id }));
    const stale = Dashboard.productFields({ ...product, roleId: roles[0].id }, null, available, categories);
    const staleSelect = descendants(stale.nodes).find((node) => node.tagName === 'SELECT');
    assert.equal(Object.hasOwn(staleSelect.options.find((option) => option.value === roles[0].id), 'disabled'), true);
    assert.throws(() => stale.validate(stale.read()), /invalidProduct/);
    const original = { ...product, roleId: roles[0].id };
    const edited = Dashboard.productFields(original, original, available, categories);
    const editSelect = descendants(edited.nodes).find((node) => node.tagName === 'SELECT');
    assert.deepEqual(editSelect.options.map((option) => option.value), [
      '', roles[0].id, available[1].id,
    ]);
    assert.doesNotThrow(() => edited.validate(original));
  });
});

test('role label presses preserve focus until native checkbox activation without swallowing checkbox presses', async () => {
  await withDom(() => {
    const editor = Dashboard.prototype.simpleFields.call({}, 'raffle', {
      maxAmountXp: 10000, maxDurationMinutes: 1440, adminRoleIds: [], feeEnabled: true, feePercent: 15,
    }, roles);
    const nodes = descendants(editor.nodes);
    const picker = nodes.find((node) => node.tagName === 'DETAILS');
    const label = nodes.find((node) => node.className === 'or-role-option');
    const [checkbox, name] = label.children;
    const summary = picker.children[0];
    let prevented = false;
    label.dispatchEvent({
      type: 'mousedown', target: name, preventDefault: () => { prevented = true; },
    });
    assert.equal(prevented, true);
    prevented = false;
    label.dispatchEvent({
      type: 'mousedown', target: checkbox, preventDefault: () => { prevented = true; },
    });
    assert.equal(prevented, false);
    picker.open = true;
    picker.dispatchEvent({ type: 'focusout', relatedTarget: checkbox });
    assert.equal(picker.open, true);
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('input'));
    assert.deepEqual(editor.read().adminRoleIds, [roles[0].id]);
    assert.equal(summary.textContent, roles[0].name);
    assert.equal(picker.open, true);
    picker.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {}, stopPropagation() {} });
    assert.equal(picker.open, false);
    assert.equal(summary.focused, true);
    picker.open = true;
    picker.dispatchEvent({ type: 'focusout', relatedTarget: new TestNode('button') });
    assert.equal(picker.open, false);
    const clear = nodes.find((node) => node.tagName === 'BUTTON' && node.textContent === t('clearSelection'));
    clear.dispatchEvent(new Event('click'));
    assert.deepEqual(editor.read().adminRoleIds, []);
    assert.equal(summary.textContent, t('noRoleSelection'));
  });
});

test('the same role-label focus guard preserves shared nickname and permission selections', async () => {
  await withDom(() => {
    const nickname = Dashboard.prototype.simpleFields.call({
      me: { profile: { level: 1 }, user: { displayName: '회원' } },
    }, 'nickname', { enabled: true, template: '[lv.{레벨}]', excludedRoleIds: [] }, roles);
    const app = { me: { permissionCatalog: ['xp.adjust', 'raffle.manage'] } };
    const access = Dashboard.prototype.accessFields.call(app, { adminRoles: {} }, roles);
    for (const editor of [nickname, access]) {
      const label = descendants(editor.nodes).find((node) => node.className === 'or-role-option');
      let prevented = false;
      label.dispatchEvent({
        type: 'mousedown', target: label.children[1], preventDefault: () => { prevented = true; },
      });
      assert.equal(prevented, true);
      const checkbox = label.children[0];
      checkbox.checked = true;
      checkbox.dispatchEvent(new Event('input'));
    }
    assert.deepEqual(nickname.read().excludedRoleIds, [roles[0].id]);
    assert.deepEqual(access.read().adminRoles, { [roles[0].id]: ['xp.adjust'] });
  });
});

test('single product role search filters by name and ID without edits, selects once and keeps unsafe and locked roles disabled', async () => {
  await withDom(() => {
    const value = {
      title: '상품', description: '', roleId: '', priceXp: 100, sortOrder: 0, enabled: false, categoryId: 'default',
    };
    const editor = Dashboard.productFields(value, null, roles, categories);
    const nodes = descendants(editor.nodes);
    const select = nodes.find((node) => node.tagName === 'SELECT');
    const picker = nodes.find((node) => node.tagName === 'DETAILS');
    const search = nodes.find((node) => node.type === 'search');
    const options = nodes.filter((node) => node.className === 'or-role-option');
    let stopped = false;
    search.value = '첫';
    search.dispatchEvent({ type: 'input', stopPropagation() { stopped = true; } });
    assert.equal(stopped, true);
    assert.deepEqual(options.filter((node) => !node.hidden).map((node) => node.children[1].textContent), [roles[0].name]);
    assert.equal(editor.read().roleId, '');
    search.value = roles[1].id;
    search.dispatchEvent({ type: 'input', stopPropagation() {} });
    assert.equal(Object.hasOwn(options.filter((node) => !node.hidden)[0].children[0], 'disabled'), true);
    picker.open = true;
    options[1].children[0].dispatchEvent(new Event('input'));
    assert.equal(editor.read().roleId, roles[0].id);
    assert.equal(select.hidden, true);
    assert.equal(picker.open, false);
    assert.equal(picker.children[0].textContent, roles[0].name);
    const locked = Dashboard.productFields({ ...value, roleId: roles[0].id }, { ...value, roleId: roles[0].id, roleLocked: true }, roles, categories);
    assert.ok(descendants(locked.nodes).filter((node) => node.type === 'radio').every((node) => Object.hasOwn(node, 'disabled')));
    const unknown = Dashboard.productFields({ ...value, roleId: '123456789012345999' }, null, roles, categories);
    assert.ok(!unknown.nodes.map((node) => node.textContent).join('').includes('123456789012345999'));
  });
});

test('role hierarchy ordering is applied after all ID-cursor pages are merged', async () => {
  const calls = [];
  const low = { ...roles[0], position: 1 };
  const high = { ...roles[1], position: 4 };
  const tie = { id: '123456789012345003', name: '같은 위치', position: 4 };
  const app = { client: { request: async (path) => {
    calls.push(path);
    return calls.length === 1 ? { items: [low, high], nextCursor: high.id } : { items: [tie], nextCursor: null };
  } } };
  const result = await Dashboard.prototype.getRoles.call(app);
  assert.deepEqual(result.map((role) => role.id), [high.id, tie.id, low.id]);
  assert.deepEqual(calls, ['/api/roles', `/api/roles?after=${high.id}`]);
});

const productApp = (items, mutate) => {
  const calls = [];
  const drafts = new Map();
  const requests = {};
  const mutations = [];
  const errors = [];
  const editors = [];
  const app = {
    calls, mutations, errors, editors,
    client: {
      state: { requests },
      draft: (key, value) => {
        if (value !== undefined) drafts.set(key, value);
        return drafts.get(key);
      },
      forget: (key) => { delete requests[key]; },
      request: async (path) => {
        calls.push(path);
        if (path === '/api/settings') return { sections: {} };
        return path.includes('&after=')
          ? { items: items.slice(50), nextCursor: null, categories }
          : { items: items.slice(0, 50), nextCursor: items.length > 50 ? '50.50' : null, categories };
      },
    },
    getRoles: async () => roles,
    settingEditor: (...args) => {
      editors.push(args);
      const panel = new TestNode('section');
      panel.append(new TestNode('form'));
      return panel;
    },
    error: (...args) => errors.push(args),
    renderPending() {},
    mutate: async (...args) => {
      mutations.push(args);
      if (mutate) return mutate(...args);
      const categoryOrders = new Map();
      return { items: args[2].items.map((item) => {
        const sortOrder = categoryOrders.get(item.categoryId) ?? 0;
        categoryOrders.set(item.categoryId, sortOrder + 1);
        return { ...item, version: item.version + 1, sortOrder };
      }) };
    },
  };
  return app;
};
const makeProducts = (count) => Array.from({ length: count }, (_, index) => ({
  id: String(index + 1), version: 1, title: `상품 ${index + 1}`,
  description: `상품 설명 ${index + 1}`,
  roleId: roles[0].id, priceXp: 100, sortOrder: index, enabled: false, categoryId: 'default',
}));
const productCards = (view) => descendants([view]).filter((node) => node.classList.contains('or-product'));
const dragEvent = () => ({
  preventDefault() {}, stopPropagation() {}, dataTransfer: { setData() {} },
});

test('old APIs report a clear upgrade requirement instead of crashing on missing categories', async () => {
  await withDom(async () => {
    const app = {
      client: { request: async () => ({ items: [] }) },
      getRoles: async () => roles,
    };
    await assert.rejects(Dashboard.prototype.products.call(app), new RegExp(t('shopUpdateRequired')));
    await assert.rejects(Dashboard.prototype.shop.call(app), new RegExp(t('shopUpdateRequired')));
  });
});

test('product management hides versions and IDs and immediately saves a drop including products beyond page 50', async () => {
  await withDom(async () => {
    const app = productApp(makeProducts(51));
    const view = await Dashboard.prototype.products.call(app);
    const cards = productCards(view);
    const list = () => descendants([view]).find((node) => node.classList.contains('or-product-grid'));
    assert.equal(cards.length, 51);
    assert.ok(!view.textContent.includes(t('productVersion')));
    assert.ok(!view.textContent.includes(roles[0].id));
    assert.ok(view.textContent.includes(roles[0].name));
    assert.deepEqual(cards.map((node) => descendants([node]).find((child) => child.classList.contains('or-description')).textContent),
      makeProducts(51).map((item) => item.description));
    assert.equal(app.calls.includes('/api/shop?manage=true&after=50.50'), true);
    cards[0].listeners.dragstart[0](dragEvent());
    await cards[50].listeners.drop[0](dragEvent());
    assert.deepEqual(list().children.map((node) => node['data-product-id']), [...Array.from({ length: 50 }, (_, index) => String(index + 2)), '1']);
    assert.equal(app.mutations.length, 1);
    assert.equal(app.mutations[0][1], '/api/products/reorder');
    assert.equal(app.mutations[0][2].items.length, 51);
    assert.equal(app.mutations[0][3].confirm, false);
    assert.equal(descendants([view]).some((node) => node.classList.contains('or-product-drag-handle')), false);
    cards[0].listeners.dragstart[0](dragEvent());
    await cards[49].listeners.drop[0](dragEvent());
    assert.equal(app.mutations[1][2].items.find((item) => item.id === '1').version, 2);
  });
});

test('saved product editors remove with the latest reordered version and do not expose removal for new products', async () => {
  await withDom(async () => {
    const app = productApp(makeProducts(2), (...args) => (
      args[3].method === 'DELETE' ? { removed: true } : {
        items: args[2].items.map((item, index) => ({
          ...item, version: item.version + 1, sortOrder: index,
        })),
      }
    ));
    app.client.clearDraft = (id) => { app.cleared = id; };
    app.success = (key) => { app.saved = key; };
    app.render = async () => { app.rendered = true; };
    const view = await Dashboard.prototype.products.call(app);
    const editorArea = descendants([view]).find((node) => node.classList.contains('or-product-editor'));
    const add = descendants([view]).find((node) => node.tagName === 'BUTTON' && node.textContent === t('addProduct'));
    await add.listeners.click[0]();
    assert.ok(!editorArea.textContent.includes(t('removeProduct')));
    const cards = productCards(view);
    const edit = descendants([cards[0]]).find((node) => node.tagName === 'BUTTON' && node.textContent === t('edit'));
    await edit.listeners.click[0]();
    const remove = descendants([editorArea]).find((node) => node.tagName === 'BUTTON' && node.textContent === t('removeProduct'));
    assert.ok(remove);
    cards[0].listeners.dragstart[0](dragEvent());
    await cards[1].listeners.drop[0](dragEvent());
    await remove.listeners.click[0]();
    const mutation = app.mutations.at(-1);
    assert.equal(mutation[1], '/api/products/1');
    assert.deepEqual(mutation[2], { version: 2 });
    assert.equal(mutation[3].method, 'DELETE');
    assert.equal(mutation[3].title, 'removeProduct');
    assert.ok(mutation[3].preview.some((node) => node.textContent.includes(t('removeProductConfirm'))));
    assert.equal(app.saved, 'productRemoved');
    assert.equal(app.rendered, true);
  });
});

test('failed drops restore order, retain uncertain requests and clear definitive conflicts without dropping drafts', async () => {
  await withDom(async () => {
    for (const status of [500, 409]) {
      const app = productApp(makeProducts(3), async () => {
        app.client.state.requests['products:reorder'] = { body: {} };
        throw Object.assign(new Error('실패'), { status });
      });
      app.dirty = true;
      const view = await Dashboard.prototype.products.call(app);
      const cards = productCards(view);
      cards[0].listeners.dragstart[0](dragEvent());
      await cards[2].listeners.drop[0](dragEvent());
      const list = descendants([view]).find((node) => node.classList.contains('or-product-grid'));
      assert.deepEqual(list.children.map((node) => node['data-product-id']), ['1', '2', '3']);
      assert.equal(app.errors.length, 1);
      assert.equal(Boolean(app.client.state.requests['products:reorder']), status === 500);
      assert.equal(cards[0].draggable, String(status !== 500));
    }
  });
});

test('new products default to the highest persisted order plus one across pages and include disabled products', async () => {
  await withDom(async () => {
    for (const [items, expected] of [
      [[], 0],
      [makeProducts(2), 2],
      [makeProducts(51), 51],
      [[{ ...makeProducts(1)[0], sortOrder: 7, enabled: false }], 8],
      [[{ ...makeProducts(1)[0], sortOrder: 99, categoryId: 'special' }], 0],
      [[...makeProducts(2), { ...makeProducts(1)[0], id: '3', sortOrder: 99, categoryId: 'special' }], 2],
    ]) {
      const app = productApp(items);
      const view = await Dashboard.prototype.products.call(app);
      const add = descendants([view]).find((node) => node.tagName === 'BUTTON' && node.textContent === t('addProduct'));
      await add.listeners.click[0]();
      assert.equal(app.editors.at(-1)[1].value.sortOrder, expected);
      assert.equal(app.editors.at(-1)[1].value.categoryId, categories[0].id);
    }
  });
});

test('new product category changes choose the latest category end while existing product orders remain editable', async () => {
  await withDom(() => {
    let products = [
      ...makeProducts(2),
      { ...makeProducts(1)[0], id: '3', categoryId: 'special', sortOrder: 7, enabled: false },
    ];
    const value = {
      title: '새 상품', description: '상품 설명', roleId: roles[0].id,
      priceXp: 100, sortOrder: 2, categoryId: 'default', enabled: false,
    };
    const editor = Dashboard.productFields(value, null, roles, categories, () => products);
    const nodes = descendants(editor.nodes);
    const category = nodes.find((node) => node.name === 'categoryId');
    const sort = nodes.find((node) => node.name === 'sortOrder');
    category.value = 'special';
    category.dispatchEvent(new Event('change'));
    assert.equal(editor.read().sortOrder, 8);
    assert.equal(editor.read().title, value.title);
    assert.equal(editor.read().description, value.description);
    sort.value = '123';
    products = [{ ...products[0], sortOrder: 4 }, products[2]];
    category.value = 'default';
    category.dispatchEvent(new Event('change'));
    assert.equal(editor.read().sortOrder, 5);
    const existing = Dashboard.productFields({ ...value, sortOrder: 77 }, value, roles, categories, () => products);
    const existingCategory = descendants(existing.nodes).find((node) => node.name === 'categoryId');
    existingCategory.value = 'special';
    existingCategory.dispatchEvent(new Event('change'));
    assert.equal(existing.read().sortOrder, 77);
  });
});

test('new-product drafts retain the selected category and its default order on editor restoration', async () => {
  await withDom(() => {
    const drafts = new Map();
    const app = {
      client: { draft: (key, value) => { if (value) drafts.set(key, value); return drafts.get(key); } },
      markDirty() {}, success() {}, error: (error) => { throw error; },
    };
    const products = [{ ...makeProducts(1)[0], categoryId: 'special', sortOrder: 7 }];
    const value = {
      title: '새 상품', description: '상품 설명', roleId: roles[0].id,
      priceXp: 100, sortOrder: 0, categoryId: 'default', enabled: false,
    };
    const build = (draft) => Dashboard.productFields(draft, null, roles, categories, () => products);
    const panel = Dashboard.prototype.settingEditor.call(app, 'products', { version: 0, value }, build, { id: 'product:new', product: true });
    const form = panel.querySelector('form');
    const category = descendants([form]).find((node) => node.name === 'categoryId');
    category.value = 'special';
    category.dispatchEvent(new Event('change'));
    form.dispatchEvent(new Event('change'));
    assert.equal(drafts.get('product:new').value.categoryId, 'special');
    assert.equal(drafts.get('product:new').value.sortOrder, 8);
    const restored = Dashboard.prototype.settingEditor.call(app, 'products', { version: 0, value }, build, { id: 'product:new', product: true });
    assert.equal(restored.querySelector('[name="categoryId"]').value, 'special');
    assert.equal(restored.querySelector('[name="sortOrder"]').value, '8');
  });
});

test('category editors add stable identities, edit names and reject empty or duplicate categories while shop copy stays editable', async () => {
  await withDom(() => {
    const editor = Dashboard.categoryFields(categories);
    const add = descendants(editor.nodes).find((node) => node.tagName === 'BUTTON' && node.textContent === t('addCategory'));
    add.dispatchEvent(new Event('click'));
    const names = descendants(editor.nodes).filter((node) => node.name === 'categoryName');
    assert.equal(names.length, 3);
    assert.throws(() => editor.validate(editor.read()), /categoryInvalid/);
    names[0].value = '첫 번째 기록';
    names[2].value = '새로운 기록';
    const saved = editor.read();
    assert.equal(saved[0].id, categories[0].id);
    assert.equal(saved[0].name, '첫 번째 기록');
    assert.match(saved[2].id, /^[A-Za-z0-9_-]+$/);
    assert.doesNotThrow(() => editor.validate(saved));
    names[2].value = '첫 번째 기록';
    assert.throws(() => editor.validate(editor.read()), /categoryInvalid/);
    const settings = Dashboard.prototype.simpleFields.call({}, 'shop', {
      enabled: true, intro: t('shopHelp'), categories,
    }, []);
    const intro = descendants(settings.nodes).find((node) => node.name === 'intro');
    intro.value = '편집한 상점 안내';
    assert.equal(settings.read().intro, '편집한 상점 안내');
    assert.deepEqual(settings.read().categories, categories);
    assert.equal(settings.read().enabled, true);
  });
});

test('product categories are required and unsaved category IDs cannot be selected', async () => {
  await withDom(() => {
    const value = { title: '상품', description: '', roleId: roles[0].id, priceXp: 100, sortOrder: 0, enabled: false, categoryId: 'default' };
    const editor = Dashboard.productFields(value, null, roles, categories);
    assert.doesNotThrow(() => editor.validate(value));
    assert.throws(() => editor.validate({ ...value, categoryId: '' }), /invalidProduct/);
    assert.throws(() => editor.validate({ ...value, categoryId: 'unsaved' }), /invalidProduct/);
    const category = descendants(editor.nodes).find((node) => node.name === 'categoryId');
    assert.ok(Object.hasOwn(category, 'required'));
    assert.deepEqual(category.options.map((option) => option.value), ['', 'default', 'special']);
  });

});

test('category deletion uses all current products, signals a draft change and preserves a final category', async () => {
  await withDom(() => {
    let products = [{ categoryId: 'default', enabled: false }];
    const editor = Dashboard.categoryFields(categories, () => products);
    const removals = descendants(editor.nodes).filter((node) => node.tagName === 'BUTTON' && node.textContent === t('removeCategory'));
    assert.equal(removals[0].disabled, true);
    assert.equal(removals[0].title, t('categoryNotEmpty'));
    assert.equal(removals[1].disabled, false);
    let changed = 0;
    const list = editor.nodes.find((node) => node.classList?.contains('or-category-editor'));
    list.addEventListener('input', () => { changed += 1; });
    removals[1].dispatchEvent(new Event('click'));
    assert.deepEqual(editor.read(), [categories[0]]);
    assert.equal(changed, 1);
    assert.equal(removals[0].disabled, true);
    products = [];
    editor.update();
    assert.equal(removals[0].title, t('categoryLast'));
    removals[0].dispatchEvent(new Event('click'));
    assert.deepEqual(editor.read(), [categories[0]]);
    assert.equal(changed, 1);
    const restored = Dashboard.categoryFields(editor.read());
    assert.deepEqual(restored.read(), [categories[0]]);
    assert.throws(() => editor.validate([]), /categoryInvalid/);
  });
});

test('moving the last product enables category deletion and a new product in a deleted draft category invalidates save', async () => {
  await withDom(() => {
    let products = [{ categoryId: 'special' }];
    const editor = Dashboard.categoryFields(categories, () => products);
    const remove = descendants(editor.nodes).filter((node) => node.tagName === 'BUTTON' && node.textContent === t('removeCategory'))[1];
    assert.equal(remove.disabled, true);
    products = [{ categoryId: 'default' }];
    editor.update();
    assert.equal(remove.disabled, false);
    remove.dispatchEvent(new Event('click'));
    assert.doesNotThrow(() => editor.validate(editor.read()));
    products = [{ categoryId: 'special' }];
    assert.throws(() => editor.validate(editor.read()), /categoryNotEmpty/);
  });
});

test('dropping into an empty category changes membership and later editing uses the saved category and version', async () => {
  await withDom(async () => {
    const app = productApp(makeProducts(2));
    const view = await Dashboard.prototype.products.call(app);
    const [first] = productCards(view);
    const target = descendants([view]).find((node) => node['data-category-id'] === 'special');
    first.listeners.dragstart[0](dragEvent());
    await target.listeners.drop[0](dragEvent());
    assert.equal(app.mutations.length, 1);
    assert.deepEqual(app.mutations[0][2].items, [
      { id: '2', version: 1, categoryId: 'default' },
      { id: '1', version: 1, categoryId: 'special' },
    ]);
    const group = descendants([view]).find((node) => node['data-category-id'] === 'special');
    assert.equal(productCards(group)[0]['data-product-id'], '1');
    const edit = descendants([first]).find((node) => node.tagName === 'BUTTON');
    await edit.listeners.click[0]();
    assert.equal(app.editors.at(-1)[1].value.categoryId, 'special');
    assert.equal(app.editors.at(-1)[1].version, 2);
    assert.equal(app.editors.at(-1)[1].value.sortOrder, 0);
  });
});

test('the shop defaults to all categories, keeps category headings in filtered views and uses the filter on pagination', async () => {
  await withDom(async () => {
    const items = makeProducts(2).map((item, index) => ({
      ...item, categoryId: index ? 'special' : 'default',
      categoryName: categories[index].name, enabled: true,
    }));
    const calls = [];
    const app = {
      me: { profile: { xp: 1000 } }, shopCategory: '',
      client: { request: async (path) => {
        calls.push(path);
        const selected = new URL(path, 'https://api.test').searchParams.get('categoryId');
        return {
          items: items.filter((item) => !selected || item.categoryId === selected),
          categories, intro: '상점에 오신 것을 환영해요', enabled: true, profile: { xp: 1000 }, nextCursor: '1.1',
        };
      } },
      metrics: () => new TestNode('div'),
      appendMore: (...args) => { app.more = args; },
      render: async () => { app.view = await Dashboard.prototype.shop.call(app); },
    };
    const view = await Dashboard.prototype.shop.call(app);
    assert.ok(view.textContent.includes('상점에 오신 것을 환영해요'));
    assert.equal(calls[0], '/api/shop');
    assert.equal(descendants([view]).filter((node) => node.classList.contains('or-category-group')).length, 2);
    productCards(view).forEach((node) => {
      assert.ok(!node.textContent.includes(categories[0].name));
      assert.ok(!node.textContent.includes(categories[1].name));
    });
    const filter = descendants([view]).find((node) => node.name === 'categoryFilter');
    assert.equal(filter.value, '');
    filter.value = 'special';
    await filter.listeners.change[0]();
    assert.equal(calls.at(-1), '/api/shop?categoryId=special');
    assert.equal(app.more[2], '/api/shop?categoryId=special');
    assert.equal(productCards(app.view).length, 1);
    const group = descendants([app.view]).find((node) => node.classList.contains('or-category-group'));
    assert.equal(group.children[0].textContent, categories[1].name);
    app.more[3]([{ ...items[1], id: '3' }]);
    assert.equal(productCards(app.view).length, 2);
  });
});

test('confirmation-free mutations still prepare and submit the existing persistent request flow', async () => {
  await withDom(async () => {
    const calls = [];
    const app = {
      client: {
        prepare: (...args) => calls.push(['prepare', ...args]),
        submit: async (id) => { calls.push(['submit', id]); return { items: [] }; },
        clearDraft: (id) => calls.push(['clearDraft', id]),
      },
      notice: new TestNode('div'),
      renderPending() {}, markDirty() {}, success() {},
      error: (error) => { throw error; },
    };
    const body = { items: [{ id: '1', version: 2 }] };
    await Dashboard.prototype.mutate.call(app, 'products:reorder', '/api/products/reorder', body, { confirm: false });
    assert.equal(calls[0][0], 'prepare');
    assert.deepEqual(calls[0].slice(1, 5), ['products:reorder', '/api/products/reorder', body, 'POST']);
    assert.equal(calls[0][5].keyed, true);
    assert.deepEqual(calls[1], ['submit', 'products:reorder']);
    assert.equal(app.busy, false);
  });
});

test('an open editor adopts the reordered version and position while preserving edits and ignoring already stale drafts', async () => {
  await withDom(() => {
    const drafts = new Map();
    const app = {
      client: { draft: (key, value) => { if (value) drafts.set(key, value); return drafts.get(key); } },
      markDirty() {}, error: (error) => { throw error; },
    };
    const value = { title: '상품', description: '', roleId: roles[0].id, priceXp: 100, sortOrder: 0, enabled: false, categoryId: 'default' };
    const panel = Dashboard.prototype.settingEditor.call(app, 'products', { version: 1, value }, (draft) => Dashboard.productFields(draft, value, roles, categories), { id: 'product:1', product: true });
    const form = panel.querySelector('form');
    const title = descendants([form]).find((node) => node.name === 'title');
    title.value = '편집 중';
    form.dispatchEvent(new Event('input'));
    form.dispatchEvent({ type: 'productorderchange', detail: { previousVersion: 1, version: 2, sortOrder: 3, categoryId: 'special' } });
    assert.equal(drafts.get('product:1').version, 2);
    assert.equal(drafts.get('product:1').value.sortOrder, 3);
    assert.equal(drafts.get('product:1').value.title, '편집 중');
    assert.equal(drafts.get('product:1').value.categoryId, 'special');
    assert.equal(drafts.get('product:1').rawValues.length, 7);
    form.dispatchEvent({ type: 'productorderchange', detail: { previousVersion: 1, version: 4, sortOrder: 7 } });
    assert.equal(drafts.get('product:1').version, 2);
  });
});
