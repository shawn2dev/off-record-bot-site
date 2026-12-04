import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import { t } from '../scripts/off-record-locale.js';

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

  setAttribute(key, value) { this[key] = key === 'selected' ? true : String(value); }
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
  contains(node) { return this === node || this.children.some((child) => child.contains(node)); }
  focus() { this.focused = true; }
  scrollIntoView() {}
  checkValidity() { return true; }
  querySelectorAll(selector) {
    const nodes = descendants(this.children);
    if (selector === '[name="sortOrder"]') return nodes.filter((node) => node.name === 'sortOrder');
    if (selector === 'form') return nodes.filter((node) => node.tagName === 'FORM');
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

test('new product role lists exclude registered roles and reject stale drafts while edits keep their own role', async () => {
  await withDom(() => {
    const available = [
      { ...roles[0], productRegistered: true },
      { id: '123456789012345003', name: '새 상품 역할', productRegistered: false },
    ];
    const product = {
      title: '상품', description: '', roleId: '', priceXp: 100, sortOrder: 0, enabled: false,
    };
    const created = Dashboard.productFields(product, null, available);
    const select = descendants(created.nodes).find((node) => node.tagName === 'SELECT');
    assert.deepEqual(select.options.map((option) => option.value), [
      '', available[1].id,
    ]);
    assert.throws(() => created.validate({ ...product, roleId: roles[0].id }), /invalidProduct/);
    assert.doesNotThrow(() => created.validate({ ...product, roleId: available[1].id }));
    const stale = Dashboard.productFields({ ...product, roleId: roles[0].id }, null, available);
    const staleSelect = descendants(stale.nodes).find((node) => node.tagName === 'SELECT');
    assert.equal(Object.hasOwn(staleSelect.options.find((option) => option.value === roles[0].id), 'disabled'), true);
    assert.throws(() => stale.validate(stale.read()), /invalidProduct/);
    const original = { ...product, roleId: roles[0].id };
    const edited = Dashboard.productFields(original, original, available);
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
      title: '상품', description: '', roleId: '', priceXp: 100, sortOrder: 0, enabled: false,
    };
    const editor = Dashboard.productFields(value, null, roles);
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
    const locked = Dashboard.productFields({ ...value, roleId: roles[0].id }, { ...value, roleId: roles[0].id, roleLocked: true }, roles);
    assert.ok(descendants(locked.nodes).filter((node) => node.type === 'radio').every((node) => Object.hasOwn(node, 'disabled')));
    const unknown = Dashboard.productFields({ ...value, roleId: '123456789012345999' }, null, roles);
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
  const app = {
    calls, mutations, errors,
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
          ? { items: items.slice(50), nextCursor: null }
          : { items: items.slice(0, 50), nextCursor: items.length > 50 ? '50.50' : null };
      },
    },
    getRoles: async () => roles,
    settingEditor: () => {
      const panel = new TestNode('section');
      panel.append(new TestNode('form'));
      return panel;
    },
    error: (...args) => errors.push(args),
    renderPending() {},
    mutate: async (...args) => {
      mutations.push(args);
      if (mutate) return mutate(...args);
      return { items: args[2].items.map((item, sortOrder) => ({ ...item, version: item.version + 1, sortOrder })) };
    },
  };
  return app;
};
const makeProducts = (count) => Array.from({ length: count }, (_, index) => ({
  id: String(index + 1), version: 1, title: `상품 ${index + 1}`,
  roleId: roles[0].id, priceXp: 100, sortOrder: index, enabled: false,
}));
const productCards = (view) => descendants([view]).filter((node) => node.classList.contains('or-product'));
const dragEvent = () => ({
  preventDefault() {}, dataTransfer: { setData() {} },
});

test('product management hides versions and IDs and immediately saves a drop including products beyond page 50', async () => {
  await withDom(async () => {
    const app = productApp(makeProducts(51));
    const view = await Dashboard.prototype.products.call(app);
    const cards = productCards(view);
    const list = cards[0] && descendants([view]).find((node) => node.classList.contains('or-product-grid'));
    assert.equal(cards.length, 51);
    assert.ok(!view.textContent.includes(t('productVersion')));
    assert.ok(!view.textContent.includes(roles[0].id));
    assert.ok(view.textContent.includes(roles[0].name));
    assert.equal(app.calls.includes('/api/shop?manage=true&after=50.50'), true);
    cards[0].listeners.dragstart[0](dragEvent());
    await cards[50].listeners.drop[0](dragEvent());
    assert.deepEqual(list.children.map((node) => node['data-product-id']), [...Array.from({ length: 50 }, (_, index) => String(index + 2)), '1']);
    assert.equal(app.mutations.length, 1);
    assert.equal(app.mutations[0][1], '/api/products/reorder');
    assert.equal(app.mutations[0][2].items.length, 51);
    assert.equal(app.mutations[0][3].confirm, false);
    const handle = cards[0].children[0].children[1];
    await handle.listeners.keydown[0]({ key: 'ArrowUp', preventDefault() {} });
    assert.equal(handle.focused, true);
    assert.equal(app.mutations[1][2].items.find((item) => item.id === '1').version, 2);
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
      const list = descendants([view]).find((node) => node.classList.contains('or-product-grid'));
      cards[0].listeners.dragstart[0](dragEvent());
      await cards[2].listeners.drop[0](dragEvent());
      assert.deepEqual(list.children.map((node) => node['data-product-id']), ['1', '2', '3']);
      assert.equal(app.errors.length, 1);
      assert.equal(Boolean(app.client.state.requests['products:reorder']), status === 500);
      assert.equal(cards[0].draggable, String(status !== 500));
    }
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
    const value = { title: '상품', description: '', roleId: roles[0].id, priceXp: 100, sortOrder: 0, enabled: false };
    const panel = Dashboard.prototype.settingEditor.call(app, 'products', { version: 1, value }, (draft) => Dashboard.productFields(draft, value, roles), { id: 'product:1', product: true });
    const form = panel.querySelector('form');
    const title = descendants([form]).find((node) => node.name === 'title');
    title.value = '편집 중';
    form.dispatchEvent(new Event('input'));
    form.dispatchEvent({ type: 'productorderchange', detail: { previousVersion: 1, version: 2, sortOrder: 3 } });
    assert.equal(drafts.get('product:1').version, 2);
    assert.equal(drafts.get('product:1').value.sortOrder, 3);
    assert.equal(drafts.get('product:1').value.title, '편집 중');
    assert.equal(drafts.get('product:1').rawValues.length, 6);
    form.dispatchEvent({ type: 'productorderchange', detail: { previousVersion: 1, version: 4, sortOrder: 7 } });
    assert.equal(drafts.get('product:1').version, 2);
  });
});
