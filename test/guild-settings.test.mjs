import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import { can, routeFor, adminRolesFromPermissions } from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

const OLD = '858648961811873824';
const NEXT = '1448354755012333713';
class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.value = '';
  }
  setAttribute(key, value) { this[key] = String(value); }
  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }
  get childNodes() { return this.children; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  reportValidity() { return true; }
  focus() {}
}
async function withDom(callback) {
  const savedDocument = globalThis.document;
  const savedNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = {
    documentElement: {},
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { await callback(); } finally {
    globalThis.document = savedDocument;
    globalThis.Node = savedNode;
  }
}
const descendants = (node) => [node, ...node.children.flatMap(descendants)];
const find = (node, tag) => descendants(node).find((child) => child.tagName === tag);
const makeApp = () => {
  const calls = [];
  const mutations = [];
  const errors = [];
  let changed = false;
  return {
    calls, mutations, errors, changed: () => changed,
    client: {
      draft: () => ({ guildId: NEXT }),
      request: async (path, options) => {
        calls.push([path, options]);
        const current = { guildId: OLD, guildName: '테스트 서버', version: 3, pendingRaffles: 2 };
        return path.endsWith('/preview')
          ? { ...current, target: { guildId: NEXT, guildName: '운영 서버', memberCount: 450 } }
          : current;
      },
    },
    markDirty() {},
    mutate: async (...args) => { mutations.push(args); return { guildId: NEXT }; },
    guildChanged: () => { changed = true; },
    error: (...args) => errors.push(args),
  };
};

test('brand and error-page home links open personal history while explicit shop routes still render the shop', async () => {
  const previousWindow = globalThis.window;
  try {
    await withDom(async () => {
      globalThis.window = { location: { hash: '' } };
      const app = new Dashboard(new TestNode('div'), {});
      app.navigation = () => {};
      app.shell();
      const brand = descendants(app.root).find((node) => node.className === 'or-brand');
      assert.equal(brand.href, '#/me');
      app.me = { permissions: [] };
      const rendered = [];
      app.profile = async () => { rendered.push('me'); return new TestNode('section'); };
      app.shop = async () => { rendered.push('shop'); return new TestNode('section'); };
      for (const [hash, expected] of [['', 'me'], ['#/', 'me'], ['#/shop', 'shop'], ['#/me', 'me']]) {
        globalThis.window.location.hash = hash;
        await app.render();
        assert.equal(app.currentRoute, expected);
        assert.equal(rendered.at(-1), expected);
        assert.equal(globalThis.document.title, `${t(expected)} · ${t('brand')}`);
      }
      for (const hash of ['#/unknown', '#/admin']) {
        globalThis.window.location.hash = hash;
        await app.render();
        assert.equal(find(app.content, 'A').href, '#/me');
      }
      assert.deepEqual(rendered, ['me', 'me', 'shop', 'me']);
    });
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('member navigation shows personal history, rankings and shop in order for all account types', async () => {
  await withDom(async () => {
    for (const account of [{ permissions: [] }, { permissions: ['admin.view'] }, { owner: true }]) {
      const app = {
        me: { ...account, user: { displayName: '회원' } },
        nav: new TestNode('nav'), account: new TestNode('div'), renderPending() {},
        currentRoute: 'ranking',
      };
      Dashboard.prototype.navigation.call(app);
      const heading = app.nav.children.findIndex((child) => child.textContent === t('member'));
      const links = app.nav.children.slice(heading + 1);
      assert.deepEqual(links.map((child) => [child.href, child.textContent]), [
        ['#/me', t('me')], ['#/ranking', t('ranking')], ['#/shop', t('shop')],
      ]);
      assert.equal(links[1]['aria-current'], 'page');
    }
  });
});

test('server management is owner-only and cannot be delegated through administrator permissions', async () => {
  const route = routeFor('#/owner/guild');
  assert.equal(route[2], 'guild.manage');
  assert.equal(can({ owner: true }, route[2]), true);
  assert.equal(can({ permissions: ['guild.manage', 'access.manage'] }, route[2]), false);
  assert.equal(can({ permissions: ['admin.view'] }, route[2]), false);
  assert.deepEqual(adminRolesFromPermissions({}, { 'guild.manage': ['role'] }), {});
  await withDom(async () => {
    const app = {
      me: { owner: true, user: { displayName: '오너' } },
      nav: new TestNode('nav'), account: new TestNode('div'), renderPending() {},
    };
    Dashboard.prototype.navigation.call(app);
    const ownerHeader = app.nav.children.findIndex((child) => child.textContent === t('ownerGroup'));
    const guildLink = app.nav.children.findIndex((child) => child.href === '#/owner/guild');
    const managementHeader = app.nav.children.findIndex((child) => child.textContent === t('management'));
    assert.ok(ownerHeader < guildLink && guildLink < managementHeader);
    app.me = { user: { displayName: '관리자' }, permissions: ['admin.view', 'guild.manage'] };
    Dashboard.prototype.navigation.call(app);
    assert.equal(app.nav.children.some((child) => child.href === '#/owner/guild'), false);
  });
});

test('owner server settings show current ID, preview the validated destination and require explicit confirmation', async () => {
  await withDom(async () => {
    const app = makeApp();
    const view = await Dashboard.prototype.guildSettings.call(app);
    assert.ok(view.textContent.includes(OLD));
    assert.ok(view.textContent.includes(t('guildSwitchWarning')));
    const input = find(view, 'INPUT');
    assert.equal(input.value, NEXT);
    assert.equal(input.required, '');
    await find(view, 'FORM').listeners.submit({ preventDefault() {} });
    assert.deepEqual(app.calls, [
      ['/api/owner/guild', undefined],
      ['/api/owner/guild/preview', { method: 'POST', body: { guildId: NEXT } }],
    ]);
    const [id, path, body, options] = app.mutations[0];
    assert.equal(id, 'guild:change');
    assert.equal(path, '/api/owner/guild');
    assert.deepEqual(body, { guildId: NEXT, version: 3 });
    assert.equal(options.keyed, false);
    const confirmation = options.preview.map((node) => node.textContent).join('');
    for (const value of ['테스트 서버', '운영 서버', OLD, NEXT, '450', '2', t('guildSwitchWarning')])
      assert.ok(confirmation.includes(value));
    assert.equal(app.changed(), true);
  });
});

test('invalid IDs, preview failures and cancelled confirmation never trigger a successful server change', async () => {
  await withDom(async () => {
    let app = makeApp();
    let view = await Dashboard.prototype.guildSettings.call(app);
    find(view, 'INPUT').value = 'bad-id';
    await find(view, 'FORM').listeners.submit({ preventDefault() {} });
    assert.equal(app.calls.length, 1);
    assert.equal(app.mutations.length, 0);
    assert.equal(app.errors.length, 1);
    app = makeApp();
    view = await Dashboard.prototype.guildSettings.call(app);
    app.client.request = async () => { throw Object.assign(new Error('봇이 가입되어 있지 않아요'), { status: 400 }); };
    await find(view, 'FORM').listeners.submit({ preventDefault() {} });
    assert.equal(app.mutations.length, 0);
    assert.equal(app.errors.length, 1);
    assert.equal(find(view, 'BUTTON').disabled, false);
    app = makeApp();
    app.mutate = async () => null;
    view = await Dashboard.prototype.guildSettings.call(app);
    await find(view, 'FORM').listeners.submit({ preventDefault() {} });
    assert.equal(app.changed(), false);
  });
});

test('completed guild change removes stale role/member caches and returns to a clear re-login screen', async () => {
  await withDom(async () => {
    let reset = false;
    let loginMessage;
    const app = {
      client: { resetForGuildChange: () => { reset = true; } },
      generation: 4, roles: [{ id: 'old-role' }], memberNames: { user: 'old-name' },
      notice: new TestNode('div'),
      login: (message) => { loginMessage = message; },
    };
    Dashboard.prototype.guildChanged.call(app);
    assert.equal(reset, true);
    assert.equal(app.generation, 5);
    assert.equal(app.roles, null);
    assert.deepEqual(app.memberNames, {});
    assert.equal(loginMessage, 'guildChanged');
  });
});
