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
    this.classList = { add: (name) => { this.className = `${this.className || ''} ${name}`; } };
  }

  setAttribute(key, value) { this[key] = key === 'selected' ? true : String(value); }
  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }
  get options() { return this.children.filter((child) => child.tagName === 'OPTION'); }
  get selectedOptions() { return this.options.filter((child) => child.selected); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  contains(node) { return this === node || this.children.some((child) => child.contains(node)); }
  focus() { this.focused = true; }
  checkValidity() { return true; }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  dispatchEvent(event) { this.listeners[event.type]?.forEach((listener) => listener(event)); }
}

function withDom(callback) {
  const previousDocument = globalThis.document;
  const previousNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { callback(); } finally {
    globalThis.document = previousDocument;
    globalThis.Node = previousNode;
  }
}

const descendants = (nodes) => nodes.flatMap((node) => [node, ...descendants(node.children)]);
const roles = [
  { id: '123456789012345001', name: '첫 역할' },
  { id: '123456789012345002', name: '두 번째 역할', dangerous: true },
];

test('new product role lists exclude registered roles and reject stale drafts while edits keep their own role', () => {
  withDom(() => {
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

test('role label presses preserve focus until native checkbox activation without swallowing checkbox presses', () => {
  withDom(() => {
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

test('the same role-label focus guard preserves shared nickname and permission selections', () => {
  withDom(() => {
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
