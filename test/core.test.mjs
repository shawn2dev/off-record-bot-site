import test from 'node:test';
import assert from 'node:assert/strict';
import { apiOrigin } from '../scripts/off-record-config.js';
import {
  can, routeFor, validateProduct, productState, shortDescription, nextProductSortOrder,
  basicOutcomes, gamePreview, validateGame, canonical, requestSize,
  adminRolesFromPermissions, memberDisplayName, memberPresentation,
  MANAGEMENT_GROUPS, managementGroup, managementTabs,
} from '../scripts/off-record-core.js';
import { Dashboard, levelForXp } from '../scripts/off-record-dashboard.js';
import ko, { t, number, xpNumber } from '../scripts/off-record-locale.js';

test('new product order uses the selected category maximum including disabled products and an empty category starts at zero', () => {
  const items = [
    { categoryId: 'default', sortOrder: 0 },
    { categoryId: 'special', sortOrder: 99 },
    { categoryId: 'default', sortOrder: 7, enabled: false },
  ];
  assert.equal(nextProductSortOrder(items, 'default'), 8);
  assert.equal(nextProductSortOrder(items, 'special'), 100);
  assert.equal(nextProductSortOrder(items, 'empty'), 0);
  assert.equal(nextProductSortOrder([], 'default'), 0);
});

test('role policy is owner-only even with forged delegated permissions and role-unavailable products cannot be purchased', () => {
  assert.equal(can({ owner: false, permissions: ['rolepolicy.manage'] }, 'rolepolicy.manage'), false);
  assert.equal(can({ owner: true }, 'rolepolicy.manage'), true);
  assert.deepEqual(routeFor('#/owner/rolepolicy'), ['owner/rolepolicy', 'rolePolicy', 'rolepolicy.manage']);
  assert.deepEqual(adminRolesFromPermissions({}, { 'rolepolicy.manage': ['role'], 'shop.manage': ['role'] }), {
    role: ['shop.manage'],
  });
  assert.equal(productState({ enabled: true, priceXp: 100, roleUnavailable: true }, 1000), 'productRoleUnavailable');
  assert.equal(productState({ owned: true, roleUnavailable: true }, 1000), 'purchased');
});

test('member and administrator labels use experience terminology and lowercase xp without money-like wording', () => {
  for (const text of Object.values(ko)) {
    assert.doesNotMatch(text, /\bXP\b|잔액|금액|가격|수수료|환불|손익|원금|배당|베팅|당첨금/);
  }
  assert.equal(t('xpUnit'), 'xp');
  assert.equal(t('price'), '필요 경험치');
  assert.equal(t('afterBalance'), '구매 후 예상 경험치');
  assert.equal(t('feePercent'), '차감 비율 (%)');
  assert.equal(t('refundOrder'), '사용 경험치 반환');
  assert.equal(t('balanceAfter'), '처리 후 보유 경험치');
  assert.equal(t('netXp'), '확정 경험치 변동');
  assert.equal(t('migrationBalances'), '이전 경험치 설정');
  assert.equal(`${number(1234)} ${t('xpUnit')}`, '1,234 xp');
  assert.equal(`${number(-0.001)} ${t('xpUnit')}`, '-0.001 xp');
});

test('XP formatting uses Math.round without signed zero while generic decimal formatting stays precise', () => {
  for (const [value, expected] of [
    [0.001, '0'], [0.499, '0'], [0.5, '1'], [1.5, '2'],
    [-0.001, '0'], [-0.5, '0'], [-1.5, '-1'], [-1.501, '-2'],
    [1234.5, '1,235'],
  ]) assert.equal(xpNumber(value), expected);
  assert.equal(xpNumber(0.49, { signDisplay: 'exceptZero' }), '0');
  assert.equal(xpNumber(-0.49, { signDisplay: 'exceptZero' }), '0');
  assert.equal(xpNumber(1.5, { signDisplay: 'exceptZero' }), '+2');
  assert.equal(number(12.345), '12.345');
  assert.equal(number(1234567.89), '1,234,567.89');
  assert.equal(number(-1234567), '-1,234,567');
  assert.equal(xpNumber(-1234.6), '-1,235');
});

test('experience adjustment supports exact assignment, zero only for assignment, and restored drafts', () => {
  const previousDocument = globalThis.document;
  const previousNode = globalThis.Node;
  class TestNode {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.listeners = {};
      this.value = '';
    }

    set textContent(value) { this.text = String(value); }

    get textContent() { return this.text || this.children.map((child) => child.textContent).join(''); }

    setAttribute(key, value) { this[key] = String(value); }

    addEventListener(name, callback) { this.listeners[name] = callback; }

    append(...children) {
      this.children.push(...children);
      if (this.tag === 'select') {
        this.value = (this.children.find((child) => child.selected !== undefined)
          || this.children[0])?.value || '';
      }
    }
  }
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try {
    let fields;
    let read;
    let saved;
    const app = {
      client: { draft: () => saved },
      markDirty: () => {},
      actionForm(id, controls, label, readBody, path) {
        assert.equal(id, 'xp:adjust');
        assert.equal(path, '/api/xp/adjust');
        fields = controls;
        read = readBody;
        return Dashboard.prototype.actionForm.call(this, id, controls, label, readBody, path);
      },
    };
    Dashboard.prototype.xpAdjust.call(app);
    let [user, amount, operation, reason] = fields;
    assert.deepEqual(operation.input.children.map((option) => [option.value, option.textContent]), [
      ['add', '추가'], ['remove', '제거'], ['set', '지정'],
    ]);
    assert.equal(amount.input.min, '1');
    assert.equal(amount.input.max, '1000000000');
    user.input.value = ' 123456789012345678 ';
    reason.input.value = ' 지정 사유 ';
    operation.input.value = 'set';
    operation.input.listeners.change();
    assert.equal(amount.input.min, '0');
    for (const value of ['0', '750', '1000000000']) {
      amount.input.value = value;
      assert.deepEqual(read(), {
        userId: '123456789012345678', amount: Number(value), operation: 'set', reason: '지정 사유',
      });
    }
    for (const value of ['', '-1', '0.5', '1000000001']) {
      amount.input.value = value;
      assert.throws(read, /입력값/);
    }
    for (const mode of ['add', 'remove']) {
      operation.input.value = mode;
      operation.input.listeners.change();
      assert.equal(amount.input.min, '1');
      amount.input.value = '0';
      assert.throws(read, /입력값/);
      amount.input.value = '5';
      assert.equal(read().operation, mode);
      assert.equal(read().amount, 5);
    }
    saved = { values: ['123456789012345678', '0', 'set', '복원한 사유'] };
    Dashboard.prototype.xpAdjust.call(app);
    [user, amount, operation, reason] = fields;
    assert.equal(operation.read(), 'set');
    assert.equal(amount.input.min, '0');
    assert.deepEqual(read(), {
      userId: user.read(), amount: 0, operation: 'set', reason: reason.read(),
    });
  } finally {
    globalThis.document = previousDocument;
    globalThis.Node = previousNode;
  }
});

test('member names and nested display-only details never replace IDs in actual request bodies', () => {
  const id = '123456789012345678';
  const actor = '234567890123456789';
  const raw = {
    userId: id, roleId: actor, reason: id, key: 'unchanged-key', winners: [{ userId: id, displayName: '<b>서버 별명</b>' }],
  };
  const snapshot = canonical(raw);
  const names = { [id]: '서버 별명', [actor]: '서버 운영자' };
  assert.equal(memberDisplayName(raw, 'userId', names), '서버 별명');
  assert.equal(memberDisplayName({ actorId: actor }, 'actorId', names), '서버 운영자');
  assert.equal(memberDisplayName({ userId: 'unknown' }), '탈퇴한 사용자');
  assert.equal(memberDisplayName({ userId: id, displayName: '새 별명' }, 'userId', names), '새 별명');
  const displayed = memberPresentation(raw, names);
  assert.equal(displayed.userId, '서버 별명');
  assert.equal(displayed.winners[0].userId, '<b>서버 별명</b>');
  assert.equal(displayed.roleId, actor);
  assert.equal(displayed.reason, id);
  assert.equal(displayed.key, 'unchanged-key');
  assert.equal(canonical(raw), snapshot);
});

test('raffle dashboard is settings-only and cannot be opened with the retired execute permission', () => {
  const route = routeFor('#/admin/raffle');
  assert.equal(route[2], 'raffle.manage');
  assert.equal(can({ permissions: ['raffle.execute'] }, route[2]), false);
  assert.equal(can({ permissions: ['raffle.manage'] }, route[2]), true);
  assert.equal(Dashboard.prototype.raffleForm, undefined);
});

test('member name lookup deduplicates targets without adding names to mutation bodies', async () => {
  const id = '123456789012345678';
  const calls = [];
  const app = {
    memberNames: {},
    client: {
      request: async (path) => {
        calls.push(path);
        return { items: [{ userId: id, displayName: '서버 별명' }] };
      },
    },
  };
  await Dashboard.prototype.loadMemberNames.call(app, [id, id]);
  assert.deepEqual(calls, [`/api/members?ids=${id}`]);
  assert.deepEqual(app.memberNames, { [id]: '서버 별명' });
});

test('nickname settings start settings and roles concurrently without fetching logs', async () => {
  const started = [];
  let rejectSettings;
  const app = {
    me: { owner: true },
    client: {
      request: () => {
        started.push('settings');
        return new Promise((resolve, reject) => { rejectSettings = reject; });
      },
    },
    getRoles: () => {
      started.push('roles');
      return new Promise(() => {});
    },
  };
  const loading = Dashboard.prototype.settingsPage.call(app, 'nickname');
  assert.deepEqual(started, ['settings', 'roles']);
  const failure = new Error('expected metadata failure');
  rejectSettings(failure);
  await assert.rejects(loading, failure);
});

test('simple settings do not start unrelated roles or job requests', async () => {
  const started = [];
  const failure = new Error('expected metadata failure');
  const loading = Dashboard.prototype.settingsPage.call({
    me: { owner: true },
    client: {
      request: () => {
        started.push('settings');
        return Promise.reject(failure);
      },
    },
    getRoles: () => { started.push('roles'); },
  }, 'attendance');
  assert.deepEqual(started, ['settings']);
  await assert.rejects(loading, failure);
});

test('configuration uses the production gateway, supports explicit disabling and rejects unsafe origins', () => {
  assert.equal(apiOrigin(), 'https://off-record-xp-api.cbycdy2.workers.dev');
  assert.equal(apiOrigin(''), '');
  assert.equal(apiOrigin('https://api.example.test'), 'https://api.example.test');
  for (const value of ['http://api.example.test', 'https://user:pass@api.example.test', 'https://api.example.test/a', 'https://api.example.test/?a=1', 'https://api.example.test/#x']) {
    assert.throws(() => apiOrigin(value));
  }
  assert.throws(() => apiOrigin('http://localhost:8080'));
  assert.equal(apiOrigin('http://localhost:8080', true), 'http://localhost:8080');
});

test('routes and permissions are deny-by-default, with non-delegable owner access', () => {
  const member = { permissions: ['attendance.manage', 'access.manage'] };
  assert.equal(can(member, 'attendance.manage'), true);
  assert.equal(can(member, 'access.manage'), false);
  assert.equal(can(member, 'xp.adjust'), false);
  assert.equal(can(null), false);
  assert.equal(can({ owner: true }, 'access.manage'), true);
  assert.equal(routeFor('#/admin/attendance')[1], 'attendance');
  for (const hash of ['', '#', '#/', '#/me', '#/me/']) {
    assert.deepEqual(routeFor(hash), ['me', 'me']);
  }
  assert.deepEqual(routeFor('#/shop'), ['shop', 'shop']);
  assert.equal(routeFor('#/unknown'), undefined);
  assert.equal(routeFor('#/admin/attendance?fake=1'), undefined);
});

test('management groups keep independent tab permissions and existing route identities', () => {
  assert.deepEqual(MANAGEMENT_GROUPS.map(({ title, tabs }) => [title, tabs.map(([id]) => id)]), [
    ['embeds', ['admin/embeds', 'admin/embedposts']],
    ['activityRewards', ['admin/attendance', 'admin/activity', 'admin/forumrewards']],
    ['levelAutomation', ['admin/nickname', 'admin/levelroles']],
    ['shopManagement', ['admin/products', 'admin/orders']],
    ['commandSettings', ['admin/gift', 'admin/raffle', 'admin/casinobans', 'admin/quiz', 'admin/personalroles']],
  ]);
  for (const group of MANAGEMENT_GROUPS) {
    assert.deepEqual(managementTabs(group, { owner: true }), group.tabs);
    assert.deepEqual(managementTabs(group, { permissions: ['admin.view'] }), []);
    assert.deepEqual(managementTabs(group, null), []);
    for (const [id] of group.tabs) {
      const route = routeFor(`#/${id}`);
      assert.equal(managementGroup(id), group);
      assert.ok(route[2]);
      const permitted = group.tabs.filter(([path]) => routeFor(`#/${path}`)[2] === route[2]);
      assert.deepEqual(managementTabs(group, { permissions: [route[2]] }), permitted);
    }
  }
  assert.equal(managementGroup('admin/nickname/logs'), MANAGEMENT_GROUPS.find(({ title }) => title === 'levelAutomation'));
  for (const id of ['', 'me', 'admin/xp', 'admin/nicknames', 'admin/products-invalid']) {
    assert.equal(managementGroup(id), undefined);
  }
});

test('permission-first assignments preserve the role-based policy and permission order', () => {
  const original = { first: ['xp.adjust', 'attendance.manage'], second: ['audit.view'] };
  const assignments = {
    'attendance.manage': ['first', 'third'],
    'xp.adjust': ['first'],
    'audit.view': ['second', 'third'],
    'access.manage': ['first', 'third'],
  };
  assert.deepEqual(adminRolesFromPermissions(original, assignments), {
    first: ['xp.adjust', 'attendance.manage'],
    second: ['audit.view'],
    third: ['attendance.manage', 'audit.view'],
  });
  assert.deepEqual(original, {
    first: ['xp.adjust', 'attendance.manage'], second: ['audit.view'],
  });
});

test('clearing assignments removes empty and missing roles without delegating owner access', () => {
  assert.deepEqual(adminRolesFromPermissions({
    missing: ['attendance.manage'], old: ['xp.adjust'],
  }, { 'attendance.manage': [], 'xp.adjust': [], 'access.manage': ['owner-role'] }), {});
  assert.deepEqual(adminRolesFromPermissions({}, { 'attendance.manage': ['one', 'two'] }), {
    one: ['attendance.manage'], two: ['attendance.manage'],
  });
});

test('shop uses current role ownership for completion and permits repurchase after role loss', () => {
  const item = { enabled: true, priceXp: 100 };
  assert.equal(productState({ ...item, purchased: true, owned: true }, 1000), 'purchased');
  assert.equal(productState({ ...item, purchased: true, owned: false }, 1000), 'buy');
  assert.equal(productState({ ...item, owned: true }, 1000), 'purchased');
  assert.equal(productState({
    ...item, purchased: true, owned: false, pending: true,
  }, 1000), 'pending');
  assert.equal(productState({ ...item, purchased: true, owned: false }, 99), 'insufficient');
  assert.equal(productState({
    ...item, purchased: true, owned: false, enabled: false,
  }, 1000), 'disabled');
  assert.equal(productState({ ...item, purchased: true, owned: false }, 1000, false), 'disabled');
  assert.equal(productState({ ...item, pending: true }, 1000), 'pending');
  assert.equal(productState(item, 99), 'insufficient');
  assert.equal(productState(item, 100), 'buy');
  assert.equal(productState({ ...item, enabled: false }, 100), 'disabled');
});

test('product validation protects immutable roles, Unicode bounds and safe prices', () => {
  const roles = [
    { id: 'a', manageable: true }, { id: 'b', dangerous: true },
    { id: 'c', managed: true }, { id: 'd', manageable: false },
  ];
  const categories = [{ id: 'default', name: '기본 카테고리' }];
  const item = {
    title: '역할', description: '<img src=x onerror=alert(1)>', roleId: 'a', priceXp: 100, sortOrder: 0, enabled: true, categoryId: 'default',
  };
  assert.equal(validateProduct(item, null, roles, categories), true);
  assert.equal(validateProduct({ ...item, id: '1', version: 1 }, item, roles, categories), false);
  assert.equal(validateProduct({ ...item, categoryId: '' }, null, roles, categories), false);
  assert.equal(validateProduct({ ...item, categoryId: 'missing' }, null, roles, categories), false);
  assert.equal(validateProduct({ ...item, enabled: false, roleId: undefined }, null, roles, categories), false);
  assert.equal(validateProduct({ ...item, title: '가'.repeat(101) }, null, roles, categories), false);
  assert.equal(validateProduct({ ...item, description: '가'.repeat(4097) }, null, roles, categories), false);
  assert.equal(validateProduct({ ...item, priceXp: -1 }, null, roles, categories), false);
  assert.equal(validateProduct({ ...item, priceXp: 0 }, null, roles, categories), false);
  assert.equal(validateProduct({ ...item, sortOrder: -1000000 }, null, roles, categories), true);
  ['b', 'c', 'd'].forEach((roleId) => assert.equal(validateProduct({ ...item, roleId }, null, roles, categories), false));
  assert.equal(validateProduct({ ...item, roleId: 'b' }, { ...item, roleLocked: true }, roles, categories), false);
  assert.equal(validateProduct(item, { ...item, roleLocked: true }, [], categories), false);
  assert.equal(validateProduct({ ...item, enabled: false }, { ...item, roleLocked: true }, [], categories), true);
  assert.equal(validateProduct({ ...item, roleId: 'b', enabled: false }, { ...item, roleId: 'b' }, roles, categories), true);
  assert.equal(validateProduct({ ...item, roleId: 'b', enabled: false }, null, roles, categories), false);
  assert.equal(shortDescription('😀'.repeat(101)).length, 100);
  assert.equal(shortDescription(`a${'😀'.repeat(100)}`).isWellFormed(), true);
  assert.equal(shortDescription(' 긴\n 설명 '), '긴 설명');
});

test('wheel and historical solo tables retain their 94% math, but solo PVP settings cannot be saved', () => {
  ['wheel', 'oddEven', 'dice'].forEach((kind) => {
    const game = {
      mode: 'basic',
      targetRtp: 94,
      minBetXp: 1,
      maxBetXp: 1000,
      maxPayoutXp: 10000,
      cooldownSeconds: 10,
      outcomes: basicOutcomes({}, 94, kind),
    };
    const preview = gamePreview(game, game.maxBetXp, kind);
    if (kind === 'wheel') validateGame(game, kind);
    else assert.throws(() => validateGame(game, kind), /invalidGame/);
    assert.ok(Math.abs(preview.theoretical - 94) < 1e-8, kind);
    const atOne = gamePreview(game, 1, kind);
    assert.ok(Math.abs(gamePreview(game, 1000, kind).actual - 94) < 1e-8, kind);
    assert.equal(atOne.exact, true);
    if (kind === 'oddEven') assert.deepEqual(atOne.rows.map(({ payout }) => payout), [2, 0]);
    if (kind === 'dice') assert.ok(Math.abs(gamePreview(game, 1000, kind, '6').actual - 94) < 1e-8);
    assert.throws(() => validateGame({ ...game, maxPayoutXp: 1 }, kind), /invalidGame/);
  });
  assert.throws(() => basicOutcomes({}, 94.0001, 'slots'), /gamePrecision/);
  const game = {
    mode: 'advanced',
    minBetXp: 1,
    maxBetXp: 10,
    cooldownSeconds: 10,
    maxPayoutXp: 100,
    outcomes: [{ id: 'odd', weight: 3, multiplierMilli: 1880 }, { id: 'even', weight: 1, multiplierMilli: 1880 }],
  };
  assert.throws(() => validateGame(game, 'oddEven'), /invalidGame/);
});

test('advanced probabilities are calculated per choice and payout caps are not clipping', () => {
  const game = { outcomes: [{ id: 'odd', weight: 3, multiplierMilli: 1880 }, { id: 'even', weight: 1, multiplierMilli: 1880 }] };
  assert.equal(gamePreview(game, 10, 'oddEven', 'odd').actual, 142.5);
  assert.equal(gamePreview(game, 10, 'oddEven', 'even').actual, 47.5);
  assert.equal(gamePreview(game, 10, 'oddEven', 'odd').maximum, 19);
  assert.throws(() => gamePreview({ outcomes: [{ id: 'a', weight: -1, multiplierMilli: 1 }] }), /invalidGame/);
});

test('request comparison is deterministic and size limit measures UTF-8 bytes', () => {
  assert.equal(canonical({ b: 2, a: 1 }), canonical({ a: 1, b: 2 }));
  assert.equal(requestSize({ a: '가' }), 11);
});

test('client level preview matches shared server formula at boundaries', () => {
  [0, 1, 100, 1000, 12345, 10000000].forEach((xp) => {
    assert.equal(levelForXp(xp), Math.floor(Math.sqrt((3 * Math.floor(xp) + 4) / 100)));
  });
});
