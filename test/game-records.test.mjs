import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard, gameRecordsView } from '../scripts/off-record-dashboard.js';
import { can, routeFor } from '../scripts/off-record-core.js';
import { gameRecords, member } from './fixtures.mjs';
import { t } from '../scripts/off-record-locale.js';

class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase(); this.children = []; this.listeners = {}; this.dataset = {};
  }

  setAttribute(key, value) { this[key] = String(value); }

  set textContent(value) { this.text = String(value); }

  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }

  append(...children) { this.children.push(...children); }

  replaceChildren(...children) { this.children = children; this.text = undefined; }

  addEventListener(key, value) { this.listeners[key] = value; }
}

async function withDom(action) {
  const previous = [globalThis.document, globalThis.Node];
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: value }),
  };
  try { await action(); } finally {
    [globalThis.document, globalThis.Node] = previous;
  }
}
const descendants = (node) => [node, ...node.children.flatMap(descendants)];
const app = () => Object.assign(Object.create(Dashboard.prototype), { me: member });

test('personal game records show aggregate metrics first and all five games with signed profit/rate rather than payout ratio', async () => {
  await withDom(async () => {
    const view = gameRecordsView(gameRecords);
    const text = view.textContent;
    assert.ok(text.indexOf(t('gameRecordsTotal')) < text.indexOf(t('slots')));
    assert.match(text, /10,000 xp/);
    assert.match(text, /총 플레이 횟수15회/);
    assert.match(text, /-600 xp/);
    assert.match(text, /-6%/);
    assert.match(text, /\+400 xp/);
    assert.match(text, /\+13\.33%/);
    assert.ok(text.indexOf('PVE') < text.indexOf(t('slots')));
    assert.ok(text.indexOf(t('wheel')) < text.indexOf('PVP'));
    const tables = descendants(view).filter((node) => node.tagName === 'TABLE');
    assert.deepEqual(tables.map((table) => table['aria-label']), ['PVE 게임전적', 'PVP 게임전적']);
    assert.ok(tables.every((table) => table.className === 'or-game-records-table'));
    const categories = descendants(view).filter((node) => node.className === 'or-game-records-category');
    assert.deepEqual(categories.map((section) => section.children[0].textContent), ['PVE', 'PVP']);
    assert.ok(descendants(view).some((node) => node.className === 'or-grid or-game-records-totals'));
    tables.forEach((table, index) => {
      const rows = descendants(table).filter((node) => node.tagName === 'TR');
      assert.equal(rows.length, index === 0 ? 4 : 3);
      assert.deepEqual(rows[0].children.map((node) => node.textContent), ['게임', '총 플레이 횟수', '사용한 총 자금', '순이익', '이익률']);
      assert.deepEqual(rows.slice(1).map((row) => row.children[0].textContent),
        index === 0 ? ['슬롯', '돌림판', '가위바위보'] : ['홀짝', '주사위']);
      assert.ok(rows.slice(1).every((row) => row.children[0].scope === 'row'));
    });
  });
});

test('server summary retains current metrics and adds all-player game totals without per-game clutter', async () => {
  await withDom(async () => {
    const activityRecords = {
      messages: 12345, voiceMs: 3600000, earnedXp: 1234.567, participants: 99,
    };
    const view = app().summaryView(
      { memberCount: 120, gameRecords, activityRecords },
      ['memberCount'],
    );
    assert.match(view.textContent, /120/);
    assert.match(view.textContent, /서버 전체 게임 전적/);
    assert.match(view.textContent, /10,000 xp/);
    assert.match(view.textContent, /총 플레이 횟수15회/);
    assert.match(view.textContent, /-600 xp/);
    assert.match(view.textContent, /-6%/);
    assert.match(view.textContent, /서버 운영자의 수익이 아니에요/);
    assert.equal(descendants(view).filter((node) => node.tagName === 'TABLE').length, 0);
    assert.doesNotMatch(view.textContent, /PVE|PVP/);
    assert.match(view.textContent, /12,345/);
    assert.match(view.textContent, /활동 회원 수99/);
    assert.throws(() => app().summaryView({
      activityRecords: { ...activityRecords, messages: -1 },
    }, []), new RegExp(t('activityRecordsInvalid')));
  });
});

test('category membership and per-game values remain correct regardless of API game ordering', async () => {
  await withDom(async () => {
    const view = gameRecordsView({ ...gameRecords, games: [...gameRecords.games].reverse() });
    const tables = descendants(view).filter((node) => node.tagName === 'TABLE');
    assert.match(tables[0].textContent, /슬롯8회5,000 xp-500 xp-10%/);
    assert.match(tables[0].textContent, /돌림판4회3,000 xp\+400 xp\+13\.33%/);
    assert.doesNotMatch(tables[0].textContent, /홀짝|주사위/);
    assert.match(tables[1].textContent, /홀짝2회1,000 xp-500 xp-50%/);
    assert.match(tables[1].textContent, /주사위1회1,000 xp0 xp0%/);
    assert.doesNotMatch(tables[1].textContent, /슬롯|돌림판/);
  });
});

test('summary displays mean and median XP from the authenticated API alongside existing metrics, including zero', async () => {
  await withDom(async () => {
    const instance = app();
    const requests = [];
    instance.client = { request: async (path) => {
      requests.push(path);
      return {
        members: 4, balanceMilli: 106000, averageBalanceXp: 26.5, medianBalanceXp: 2.5,
        shopSpentXp: 12.625,
        orders: { pending: 2 }, nickname: { queued: 3 }, gameRecords,
      };
    } };
    const view = await instance.summary();
    assert.deepEqual(requests, ['/api/admin/summary']);
    assert.match(view.textContent, /평균 경험치27/);
    assert.match(view.textContent, /중앙값 경험치3/);
    assert.match(view.textContent, /전체 보유 경험치106/);
    assert.deepEqual(view.children[0].children.map((node) => node.textContent),
      ['서버원4', '전체 보유 경험치106', '상점에 사용한 경험치13', '평균 경험치27', '중앙값 경험치3', '작업 수3']);
    assert.doesNotMatch(view.textContent, /대기 주문/);
    assert.match(view.textContent, /서버 전체 게임 전적/);
    assert.doesNotMatch(view.textContent, new RegExp(t('balanceStatsUpdateRequired')));
    const empty = instance.summaryView({ averageBalanceXp: 0, medianBalanceXp: 0, gameRecords },
      ['averageBalanceXp', 'medianBalanceXp']);
    assert.match(empty.textContent, /평균 경험치0/);
    assert.match(empty.textContent, /중앙값 경험치0/);
  });
});

test('shop spending shows zero, reports missing backend support and rejects invalid totals', async () => {
  await withDom(async () => {
    const instance = app();
    const base = { averageBalanceXp: 0, medianBalanceXp: 0, gameRecords };
    const view = instance.summaryView({ ...base, shopSpentXp: 0 }, ['shopSpentXp']);
    assert.match(view.textContent, /상점에 사용한 경험치0/);
    assert.doesNotMatch(view.textContent, new RegExp(t('shopSpentUpdateRequired')));
    const missing = instance.summaryView(base, ['shopSpentXp']);
    assert.match(missing.textContent, new RegExp(t('shopSpentUpdateRequired')));
    assert.doesNotMatch(missing.textContent, /상점에 사용한 경험치0/);
    for (const value of [null, '100', Number.NaN, Infinity, -1]) {
      assert.throws(() => instance.summaryView({ ...base, shopSpentXp: value }, ['shopSpentXp']),
        new RegExp(t('shopSpentInvalid')));
    }
  });
});

test('missing balance statistics show an update notice rather than zero estimates, and invalid values surface errors', async () => {
  await withDom(async () => {
    const instance = app();
    const view = instance.summaryView({ memberCount: 2, gameRecords }, ['memberCount', 'averageBalanceXp', 'medianBalanceXp']);
    assert.match(view.textContent, new RegExp(t('balanceStatsUpdateRequired')));
    assert.doesNotMatch(view.textContent, /평균 경험치0|중앙값 경험치0/);
    for (const value of [null, '100', Number.NaN, Infinity, -1]) {
      for (const key of ['averageBalanceXp', 'medianBalanceXp']) {
        assert.throws(() => instance.summaryView({ [key]: value, gameRecords }, [key]),
          new RegExp(t('balanceStatsInvalid')));
      }
    }
  });
});

test('personal records retain four metrics without duplicate rank pairs and load actor records before purchase history', async () => {
  await withDom(async () => {
    const instance = app();
    const calls = [];
    instance.client = { request: async (path) => { calls.push(path); return gameRecords; } };
    instance.records = async (path) => { calls.push(path); return Object.assign(new TestNode('div'), { textContent: '구매기록' }); };
    const view = await instance.profile();
    assert.deepEqual(calls, ['/api/orders', '/api/games/records']);
    assert.equal(view.children.length, 3);
    assert.equal(view.children[0].className, 'or-metrics');
    assert.deepEqual(view.children[0].children.map((card) => card.children[0].textContent),
      ['보유 경험치', '레벨', '누적 출석', '연속 출석']);
    assert.deepEqual(view.children[0].children.map((card) => card.children[1].textContent),
      ['1,000 xp', '5', '24 일', '8 일']);
    assert.ok(view.children.every((node) => node.className !== 'or-pairs'));
    assert.ok(view.textContent.indexOf(t('gameRecords')) < view.textContent.indexOf('구매기록'));
  });
});

test('balances and purchase/refund history round XP without changing precise API records', async () => {
  await withDom(async () => {
    const instance = app();
    const data = {
      items: [{
        id: 1, product: { title: '역할' }, state: 'refunded',
        amountXp: 12.625, refundXp: 12.625,
      }],
    };
    const original = JSON.stringify(data);
    instance.client = { request: async () => data };
    const metrics = instance.metrics({ ...member.profile, xp: 1000.625 });
    assert.match(metrics.textContent, /1,001 xp/);
    const records = await instance.records('/api/orders', 'orders');
    assert.match(records.textContent, /필요 경험치13 xp/);
    assert.doesNotMatch(records.textContent, /12\.625/);
    assert.equal(JSON.stringify(data), original);
  });
});

test('XP rankings round both leaderboard and personal values while attendance remains in days', async () => {
  await withDom(async () => {
    const instance = app();
    const data = {
      items: [{ rank: 1, xp: 1000.625, total: 25 }],
      own: { rank: 2, xp: 0.49, total: 3 },
    };
    const original = JSON.stringify(data);
    instance.client = { request: async () => data };
    instance.error = (error) => { throw error; };
    const view = await instance.rankings();
    assert.match(view.textContent, /1,001 xp/);
    assert.match(view.textContent, /0 xp/);
    assert.doesNotMatch(view.textContent, /1,000\.625|0\.49/);
    const tabs = descendants(view).filter((node) => node.role === 'tab');
    await tabs[1].listeners.click();
    assert.match(view.textContent, /25 일/);
    assert.match(view.textContent, /3 일/);
    assert.equal(JSON.stringify(data), original);
  });
});

test('ledger XP rounds after milli-XP conversion without inventing missing rows or rounding raw details', async () => {
  await withDom(async () => {
    const instance = app();
    const data = {
      items: [
        { id: 1, amountMilli: -1500, balanceAfterMilli: 950, details: { netXp: -1.5 } },
        { id: 2, amountXp: 12.625, balanceAfterXp: 0.49 },
        { id: 1234567 },
      ],
    };
    const original = JSON.stringify(data);
    instance.client = { request: async () => data };
    const view = await instance.records('/api/ledger', 'ledger');
    const pairs = descendants(view).filter((node) => node.tagName === 'DL');
    assert.ok(pairs[0].textContent.includes(`${t('amountXp')}-1${t('balanceAfter')}1`));
    assert.ok(pairs[1].textContent.includes(`${t('amountXp')}13${t('balanceAfter')}0`));
    assert.ok(!pairs[2].textContent.includes(t('amountXp')));
    assert.ok(!pairs[2].textContent.includes(t('balanceAfter')));
    assert.ok(pairs[2].textContent.includes(`${t('id')}1234567`));
    assert.match(view.textContent, /-1\.5/);
    assert.equal(JSON.stringify(data), original);
  });
});

test('level-role synchronization counts use thousands separators without changing returned data', async () => {
  await withDom(async () => {
    const instance = app();
    const data = {
      sweep: { active: false },
      counts: { pending: 1200, processing: 34, review: 2345, completed: 1234567 },
    };
    const original = JSON.stringify(data);
    instance.client = { request: async () => data };
    const view = await instance.levelRolesPanel();
    for (const [key, expected] of [
      ['levelRolePending', '1,234'], ['levelRoleReview', '2,345'], ['levelRoleCompleted', '1,234,567'],
    ]) assert.ok(view.textContent.includes(`${t(key)}${expected}`));
    assert.equal(JSON.stringify(data), original);
  });
});

test('action results round displayed XP without changing request bodies or precise diagnostic details', async () => {
  await withDom(async () => {
    const instance = app();
    const response = {
      amountXp: 12.625, feeXp: 0.375, receivedXp: 12.25,
      payoutXp: 1.5, netXp: -1.5, profile: { xp: 4.5, level: 0 }, totalXp: 13.5,
      winners: [{ amountXp: 2.5 }],
    };
    const original = JSON.stringify(response);
    const bodies = [];
    instance.client = { draft: () => undefined };
    instance.mutate = async (id, path, body) => { bodies.push(body); return response; };
    instance.refreshMember = async () => false;
    instance.error = (error) => { throw error; };
    const form = instance.actionForm('test', [], 'playGame', () => ({ amount: 2 }), '/api/games/slots');
    form.reportValidity = () => true;
    await form.listeners.submit({ preventDefault() {} });
    const values = descendants(form).find((node) => node.tagName === 'DL').textContent;
    for (const [key, value] of [
      ['amount', 13], ['fee', 0], ['recipientGets', 12], ['payout', 2],
      ['netXp', -1], ['balance', 5], ['totalXp', 14],
    ]) assert.ok(values.includes(`${t(key)}${value} xp`));
    assert.match(descendants(form).find((node) => node.tagName === 'LI').textContent, /3 xp/);
    assert.match(form.textContent, /12\.625/);
    assert.deepEqual(bodies, [{ amount: 2 }]);
    assert.equal(JSON.stringify(response), original);
  });
});

test('no-play records show zero without NaN, and invalid successful API responses surface errors instead of fabricated stats', async () => {
  await withDom(async () => {
    const record = { roundCount: 0, wageredXp: 0, payoutXp: 0, netXp: 0, profitRate: 0 };
    const empty = { total: record, games: ['slots', 'wheel', 'oddEven', 'dice', 'rps'].map((game) => ({ game, ...record })) };
    const view = gameRecordsView(empty);
    assert.match(view.textContent, /0 xp/);
    assert.match(view.textContent, /총 플레이 횟수0회/);
    assert.doesNotMatch(view.textContent, /NaN|Infinity/);
    assert.match(view.textContent, /PVE/);
    assert.match(view.textContent, /PVP/);
    for (const invalid of [null, {}, { ...empty, total: { ...record, profitRate: Infinity } }, { ...empty, games: empty.games.slice(1) }]) {
      assert.throws(() => gameRecordsView(invalid), new RegExp(t('gameRecordsInvalid')));
    }
  });
});

test('large play counts remain exact and the dashboard tagline describes escapism rather than accumulated records', async () => {
  await withDom(async () => {
    const data = { ...gameRecords, total: { ...gameRecords.total, roundCount: 1234 } };
    assert.match(gameRecordsView(data).textContent, /총 플레이 횟수1,234회/);
    assert.equal(t('subtitle'), '일탈과 도파민, 삶의 비공식적인 순간들');
    assert.doesNotMatch(t('subtitle'), /기록|쌓/);
    for (const roundCount of [undefined, null, -1, 1.5, Infinity, Number.NaN]) {
      assert.throws(() => gameRecordsView({ ...data, total: { ...data.total, roundCount } }),
        new RegExp(t('gameRecordsInvalid')));
    }
  });
});

test('older backend explicitly shows update-required notices without breaking other records, while read failures remain errors', async () => {
  await withDom(async () => {
    const instance = app();
    instance.client = { request: async () => { throw Object.assign(new Error('not found'), { status: 404 }); } };
    const view = await instance.personalGameRecords();
    assert.match(view.textContent, new RegExp(t('gameRecordsUpdateRequired')));
    const summary = instance.summaryView({ memberCount: 120 }, ['memberCount']);
    assert.match(summary.textContent, new RegExp(t('gameRecordsUpdateRequired')));
    for (const status of [401, 403, 500]) {
      instance.client.request = async () => { throw Object.assign(new Error('read failed'), { status }); };
      await assert.rejects(instance.personalGameRecords(), /read failed/);
    }
  });
});

test('server totals reuse existing admin.view access and personal records remain available to ordinary members', () => {
  assert.deepEqual(routeFor('#/me'), ['me', 'me']);
  assert.equal(can({ owner: false, permissions: [] }, routeFor('#/me')[2]), true);
  assert.equal(can({ owner: false, permissions: [] }, routeFor('#/admin')[2]), false);
  assert.equal(can({ owner: false, permissions: ['admin.view'] }, routeFor('#/admin')[2]), true);
});
