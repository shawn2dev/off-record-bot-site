/* global globalThis */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import {
  can, routeFor, managementGroup, managementTabs,
} from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.value = '';
    this.classList = { add() {} };
  }

  setAttribute(key, value) { this[key] = key === 'selected' ? true : String(value); }

  get options() { return this.children.filter((child) => child.tagName === 'OPTION'); }

  get selectedOptions() { return this.options.filter((child) => child.selected); }

  checkValidity() { return this.validity?.valid !== false; }

  set textContent(value) { this.text = String(value); }

  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }

  append(...children) { this.children.push(...children); }

  replaceChildren(...children) { this.children = children; }

  addEventListener(type, callback) { this.listeners[type] = callback; }
}

async function withDom(callback) {
  const previous = { document: globalThis.document, Node: globalThis.Node };
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { await callback(); } finally { Object.assign(globalThis, previous); }
}

const descendants = (node) => [node, ...node.children.flatMap(descendants)];

test('casino list shows Korean rolling durations, indefinite restrictions, retries and paging', async () => {
  await withDom(async () => {
    const calls = [];
    let pagination;
    let refreshed = false;
    const app = {
      me: { owner: true },
      settingsPage: async (section) => {
        assert.equal(section, 'casinoban');
        return new TestNode('form');
      },
      client: {
        request: async (path) => {
          calls.push(path);
          return {
            items: [
              {
                userId: '1', displayName: '<script>회원</script>', remainingMs: 86400001, state: 'active',
              },
              {
                userId: '2', displayName: '무기한 회원', remainingMs: null, state: 'active',
              },
              {
                userId: '3', remainingMs: 0, state: 'removing', errorCode: 'DISCORD_UNAVAILABLE',
              },
            ],
            nextCursor: '3',
          };
        },
      },
      appendMore: (...args) => { pagination = args; },
      render: () => { refreshed = true; },
    };
    const view = await Dashboard.prototype.casinoBansPage.call(app);
    assert.match(view.textContent, /24시간 0분 1초/);
    assert.match(view.textContent, /관리자 문의/);
    assert.match(view.textContent, /역할 해제 중/);
    assert.match(view.textContent, /자동 재시도/);
    assert.match(view.textContent, /<script>회원<\/script>/);
    assert.equal(descendants(view).some((node) => node.tagName === 'SCRIPT'), false);
    assert.ok(descendants(view).some((node) => node.href === '#/admin/access'));
    assert.deepEqual(calls, ['/api/casinobans']);
    assert.equal(pagination[2], '/api/casinobans');
    assert.equal(pagination[4], 'after');
    pagination[3]([{
      userId: '4', displayName: '다음 회원', remainingMs: 61000, state: 'granting',
    }]);
    assert.match(view.textContent, /다음 회원/);
    assert.match(view.textContent, /0시간 1분 1초/);
    const refresh = descendants(view).find((node) => node.tagName === 'BUTTON' && node.textContent === t('refresh'));
    refresh.listeners.click();
    assert.equal(refreshed, true);
  });
});

test('empty casino list is explicit and only owners see the access settings link', async () => {
  await withDom(async () => {
    const view = await Dashboard.prototype.casinoBansPage.call({
      me: { permissions: ['casinoban.manage'] },
      settingsPage: async () => new TestNode('form'),
      client: { request: async () => ({ items: [], nextCursor: null }) },
      appendMore() {},
    });
    assert.match(view.textContent, new RegExp(t('casinoBansEmpty')));
    assert.equal(descendants(view).some((node) => node.href === '#/admin/access'), false);
  });
});

test('casino management has its own delegated permission rather than games management', () => {
  const route = routeFor('#/admin/casinobans');
  assert.equal(route[2], 'casinoban.manage');
  assert.equal(can({ owner: true }, route[2]), true);
  assert.equal(can({ permissions: ['casinoban.manage'] }, route[2]), true);
  assert.equal(can({ permissions: ['games.manage', 'admin.view'] }, route[2]), false);
});

test('casino settings edit command administrator roles using the standard versioned settings editor', async () => {
  await withDom(async () => {
    const roleIds = ['123456789012345001', '123456789012345002'];
    const calls = [];
    let editor;
    const app = {
      me: { permissions: ['casinoban.manage'] },
      client: {
        request: async (path) => {
          calls.push(path);
          return { sections: { casinoban: { version: 7, value: { adminRoleIds: [roleIds[0]] } } } };
        },
      },
      getRoles: async () => {
        calls.push('roles');
        return roleIds.map((id) => ({ id, name: `역할 ${id}` }));
      },
      simpleFields: Dashboard.prototype.simpleFields,
      settingEditor: (section, record, builder) => {
        assert.equal(section, 'casinoban');
        assert.equal(record.version, 7);
        editor = builder(record.value);
        return new TestNode('form');
      },
    };
    const view = await Dashboard.prototype.settingsPage.call(app, 'casinoban');
    assert.deepEqual(calls, ['/api/settings', 'roles']);
    assert.ok(descendants(view).some((node) => node.tagName === 'FORM'));
    const fields = editor.nodes.flatMap(descendants);
    assert.ok(fields.some((node) => node.textContent === '카지노 금지 관리자 역할'));
    const select = fields.find((node) => node.tagName === 'SELECT');
    assert.equal(select.name, 'adminRoleIds');
    assert.deepEqual(editor.read(), { adminRoleIds: [roleIds[0]] });
    select.options.forEach((option) => { option.selected = option.value === roleIds[1]; });
    assert.deepEqual(editor.read(), { adminRoleIds: [roleIds[1]] });
    editor.validate(editor.read());
  });
});

test('command settings use one navigation entry and preserve permission-specific tab destinations', async () => {
  await withDom(async () => {
    const cases = [
      [{ owner: true }, 'admin/gift'],
      [{ permissions: ['gift.manage'] }, 'admin/gift'],
      [{ permissions: ['raffle.manage'] }, 'admin/raffle'],
      [{ permissions: ['casinoban.manage'] }, 'admin/casinobans'],
      [{ permissions: ['raffle.manage', 'casinoban.manage'] }, 'admin/raffle'],
      [{ permissions: ['games.manage', 'raffle.execute'] }, null],
    ];
    cases.forEach(([member, target]) => {
      const app = {
        me: { ...member, user: { displayName: '관리자' } },
        nav: new TestNode('nav'),
        account: new TestNode('div'),
        client: { hasDrafts: () => false },
        renderPending() {},
      };
      Dashboard.prototype.navigation.call(app);
      const links = descendants(app.nav).filter((node) => node.tagName === 'A');
      const grouped = links.filter((node) => node.textContent === t('commandSettings'));
      assert.equal(grouped.length, target ? 1 : 0);
      if (target) assert.equal(grouped[0].href, `#/${target}`);
      ['gift', 'raffle', 'casinoBans'].forEach((label) => {
        assert.equal(links.some((node) => node.textContent === t(label)), false);
      });
    });
    const group = managementGroup('admin/gift');
    assert.equal(managementGroup('admin/raffle'), group);
    assert.equal(managementGroup('admin/casinobans'), group);
    assert.deepEqual(managementTabs(group, { permissions: ['gift.manage', 'casinoban.manage'] }), [
      ['admin/gift', 'giftTab'], ['admin/casinobans', 'casinoBanTab'],
    ]);
    const app = {
      me: { owner: true, user: { displayName: '오너' } },
      currentRoute: 'admin/casinobans',
      client: { hasDrafts: () => false },
      nav: new TestNode('nav'),
      account: new TestNode('div'),
      renderPending() {},
    };
    Dashboard.prototype.navigation.call(app);
    const selected = descendants(app.nav).find((node) => node.textContent === t('commandSettings'));
    assert.equal(selected.href, '#/admin/casinobans');
    assert.equal(selected['aria-current'], 'page');
  });
});
