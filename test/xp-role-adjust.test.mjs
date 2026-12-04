import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import { routeFor } from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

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
  append(...children) {
    this.children.push(...children);
    if (this.tagName === 'SELECT') {
      this.value = (this.children.find((child) => child.selected !== undefined)
        || this.children[0])?.value || '';
    }
  }
  replaceChildren(...children) { this.children = children; }
  addEventListener(name, listener) { this.listeners[name] = listener; }
  reportValidity() { return true; }
  querySelector() { return null; }
}

async function withDom(callback) {
  const previousDocument = globalThis.document;
  const previousNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { await callback(); } finally {
    globalThis.document = previousDocument;
    globalThis.Node = previousNode;
  }
}

const roles = [
  { id: '123456789012345001', name: '대상 회원', dangerous: true, manageable: false },
  { id: '123456789012345002', name: '상품 역할', managed: true },
];
const targetHash = 'a'.repeat(64);
const descendants = (node) => [node, ...node.children.flatMap(descendants)];

function appForRole(saved) {
  const app = {
    fields: [],
    reads: [],
    mutations: [],
    errors: [],
    client: {
      draft: () => saved,
      request: async (...args) => {
        app.reads.push(args);
        return { roleName: roles[0].name, memberCount: 501, targetHash };
      },
    },
    content: new TestNode('div'),
    markDirty() {},
    error: (...args) => app.errors.push(args),
    refreshMember: async () => false,
    mutate: async (...args) => {
      app.mutations.push(args);
      return { roleName: roles[0].name, memberCount: 501, amountXp: 50, operation: 'remove', zeroedCount: 4 };
    },
    actionForm(id, fields, label, read, ...rest) {
      app.fields = fields;
      app.readBody = read;
      const form = Dashboard.prototype.actionForm.call(app, id, fields, label, read, ...rest);
      app.form = form;
      return form;
    },
  };
  return app;
}

test('role adjustment selects one role without shop-role restrictions and validates add, remove and exact assignment', async () => {
  await withDom(async () => {
    const app = appForRole();
    Dashboard.prototype.xpRoleAdjust.call(app, roles);
    const [role, amount, operation, reason] = app.fields;
    assert.equal(role.input.required, true);
    assert.equal(role.input.multiple, undefined);
    assert.equal(role.input.children.slice(1).some((option) => option.disabled), false);
    assert.throws(app.readBody, /입력값/);
    role.input.value = roles[0].id;
    reason.input.value = ' 조정 사유 ';
    for (const mode of ['add', 'remove', 'set']) {
      operation.input.value = mode;
      operation.input.listeners.change();
      assert.equal(amount.input.min, mode === 'set' ? '0' : '1');
      amount.input.value = '0';
      if (mode === 'set') assert.equal(app.readBody().amount, 0);
      else assert.throws(app.readBody, /입력값/);
      amount.input.value = '50';
      assert.deepEqual(app.readBody(), {
        roleId: roles[0].id, amount: 50, operation: mode, reason: '조정 사유',
      });
    }
    for (const value of ['', '-1', '0.5', '1000000001']) {
      amount.input.value = value;
      assert.throws(app.readBody, /입력값/);
    }
    const restored = appForRole({ values: [roles[0].id, '0', 'set', '복원'] });
    Dashboard.prototype.xpRoleAdjust.call(restored, roles);
    assert.equal(restored.fields[1].input.min, '0');
    assert.equal(restored.readBody().amount, 0);
    assert.equal(restored.readBody().roleId, roles[0].id);
  });
});

test('form previews role and count before confirmation, freezes the request and presents the bulk result', async () => {
  await withDom(async () => {
    const app = appForRole({ values: [roles[0].id, '50', 'remove', '조정 사유'] });
    const panel = Dashboard.prototype.xpRoleAdjust.call(app, roles);
    await app.form.listeners.submit({ preventDefault() {} });
    const body = { roleId: roles[0].id, amount: 50, operation: 'remove', reason: '조정 사유' };
    assert.deepEqual(app.reads, [['/api/xp/adjust/role/preview', { method: 'POST', body }]]);
    const [id, path, request, options] = app.mutations[0];
    assert.equal(id, 'xp:adjustRole');
    assert.equal(path, '/api/xp/adjust/role');
    assert.deepEqual(request, { ...body, targetHash });
    assert.deepEqual(options.summary, { roleName: roles[0].name, memberCount: 501 });
    const confirmation = options.preview.map((node) => node.textContent).join('');
    assert.ok(confirmation.includes(roles[0].name));
    assert.ok(confirmation.includes('501'));
    assert.ok(confirmation.includes('50 xp'));
    assert.ok(confirmation.includes(t('roleAdjustHelp')));
    assert.equal(confirmation.includes(targetHash), false);
    assert.equal(confirmation.includes(roles[0].id), false);
    assert.ok(panel.textContent.includes(t('zeroedMembers')));
    assert.equal(app.errors.length, 0);
  });
});

test('preview errors do not execute adjustment and are explicitly surfaced with the role action path', async () => {
  await withDom(async () => {
    const app = appForRole({ values: [roles[0].id, '50', 'add', '조정 사유'] });
    const error = Object.assign(new Error('대상 회원 없음'), { status: 400 });
    app.client.request = async () => { throw error; };
    Dashboard.prototype.xpRoleAdjust.call(app, roles);
    await app.form.listeners.submit({ preventDefault() {} });
    assert.equal(app.mutations.length, 0);
    assert.deepEqual(app.errors, [[error, '/api/xp/adjust/role']]);
    const submit = descendants(app.form).find((node) => node.type === 'submit');
    assert.equal(submit.disabled, false);
  });
});

test('adjustment page switches between the preserved individual form and role form and restores the selection', async () => {
  await withDom(async () => {
    const drafts = { 'xp:target': { value: 'role' } };
    const individual = new TestNode('section');
    const role = new TestNode('section');
    const app = {
      getRoles: async () => roles,
      xpAdjust: () => individual,
      xpRoleAdjust: (options) => { assert.deepEqual(options, roles); return role; },
      client: { draft: (key, value) => {
        if (value) drafts[key] = value;
        return drafts[key];
      } },
    };
    const page = await Dashboard.prototype.xpAdjustPage.call(app);
    const selector = descendants(page).find((node) => node.tagName === 'SELECT');
    assert.equal(individual.hidden, true);
    assert.equal(role.hidden, false);
    selector.value = 'individual';
    selector.listeners.change();
    assert.equal(individual.hidden, false);
    assert.equal(role.hidden, true);
    assert.equal(drafts['xp:target'].value, 'individual');
    assert.equal(routeFor('#/admin/xp')[2], 'xp.adjust');
  });
});

test('pending role adjustment preserves the original request and shows role, count and values instead of technical hashes', async () => {
  await withDom(async () => {
    const body = { roleId: roles[0].id, amount: 50, operation: 'remove', reason: '조정 사유', targetHash, key: 'original-key' };
    const app = {
      me: { owner: true },
      pendingArea: new TestNode('div'),
      client: { state: { requests: { 'xp:adjustRole': {
        path: '/api/xp/adjust/role', method: 'POST', body, at: 1,
        summary: { roleName: roles[0].name, memberCount: 501 },
      } } } },
    };
    const original = JSON.stringify(body);
    Dashboard.prototype.renderPending.call(app);
    assert.equal(JSON.stringify(body), original);
    const text = app.pendingArea.textContent;
    assert.ok(text.includes(t('roleAdjustment')));
    assert.ok(text.includes(roles[0].name));
    assert.ok(text.includes('501'));
    assert.ok(text.includes('50 xp'));
    assert.equal(text.includes(targetHash), false);
    assert.equal(text.includes('original-key'), false);
  });
});
