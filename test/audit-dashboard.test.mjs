import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import { fixtureResponse, member } from './fixtures.mjs';
import { t } from '../scripts/off-record-locale.js';

class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.savedValue = '';
    this.dataset = {};
    this.classes = new Set();
    this.classList = { add: (...values) => values.forEach((value) => this.classes.add(value)) };
    this.style = { setProperty: (key, value) => { this.style[key] = value; } };
  }

  setAttribute(key, value) { this[key] = key === 'selected' ? true : String(value); }

  set textContent(value) { this.text = String(value); }

  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }

  get options() { return this.children.filter((child) => child.tagName === 'OPTION'); }

  set value(value) {
    this.savedValue = String(value);
    this.options.forEach((option) => { option.selected = option.value === String(value); });
  }

  get value() { return this.options.find((option) => option.selected)?.value ?? this.savedValue; }

  append(...children) { this.children.push(...children); }

  replaceChildren(...children) { this.children = children; }

  addEventListener(type, callback) { this.listeners[type] = callback; }

  reportValidity() { return true; }

  showModal() { this.open = true; }

  close() { this.open = false; this.listeners.close?.(); }

  remove() { this.removed = true; }

  focus() {}
}
const descendants = (node) => [node, ...node.children.flatMap(descendants)];
const byTag = (node, tag) => descendants(node).filter((child) => child.tagName === tag);
const control = (view, name) => descendants(view).find((node) => node.name === name);
const click = (view, key) => byTag(view, 'BUTTON').find((node) => node.textContent === t(key)).listeners.click();
const submit = (view) => byTag(view, 'FORM')[0].listeners.submit({ preventDefault() {} });
const rows = (view) => byTag(view, 'TBODY')[0].children.filter((row) => row['data-audit-id']);
async function withDom(run) {
  const previous = { document: globalThis.document, Node: globalThis.Node };
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
    body: new TestNode('body'),
  };
  const calls = [];
  const app = {
    generation: 1,
    client: {
      request: async (path) => {
        calls.push(path);
        return fixtureResponse(path);
      },
    },
  };
  try { await run(app, calls); } finally {
    globalThis.document = previous.document;
    globalThis.Node = previous.Node;
  }
}

test('shared reward history starts collapsed, labels completions and rewards, and pages with unapplied filter controls', async () => {
  await withDom(async (app, calls) => {
    const roleId = '333333333333333333';
    const userId = '222222222222222222';
    const reward = {
      id: 4,
      kind: 'quiz',
      attempts: 3,
      userId,
      displayName: '퀴즈 회원',
      amountXp: 100,
      rewardRoleIds: [roleId, '999999999999999999'],
      createdAt: 1800000000000,
    };
    app.client.request = async (path) => {
      calls.push(path);
      return path.includes('before=3')
        ? {
          items: [{
            ...reward, id: 2, amountXp: 0, rewardRoleIds: [],
          }],
          nextCursor: null,
        }
        : {
          items: [reward, {
            ...reward, id: 3, kind: 'santa', attempts: 6, amountXp: 1225,
            replayId: 'a'.repeat(32), replayExpiresAt: Date.now() + 1000000,
          }],
          nextCursor: 3,
        };
    };
    const view = Dashboard.prototype.quizRewardHistory.call(app, [{ id: roleId, name: '보상 역할' }]);
    assert.equal(view.tagName, 'DETAILS');
    assert.ok(!view.open);
    assert.deepEqual(calls, []);
    assert.equal(byTag(view, 'INPUT').length, 3);
    assert.equal(byTag(view, 'SELECT').length, 2);
    assert.equal(byTag(view, 'FORM').length, 0);
    assert.equal(byTag(view, 'BUTTON').every((node) => node.type === 'button'), true);
    view.open = true;
    await view.listeners.toggle();
    assert.deepEqual(calls, ['/api/quiz/rewards?limit=50']);
    assert.equal(byTag(view, 'TABLE')[0].className, 'or-audit-table');
    assert.equal(byTag(view, 'TH').length, 8);
    const replayLink = byTag(view, 'A')[0];
    assert.equal(replayLink.href, `/events/santa#replay=${'a'.repeat(32)}`);
    assert.equal(replayLink.target, '_blank');
    assert.equal(replayLink.rel, 'noopener noreferrer');
    assert.ok(view.textContent.includes('보상 역할, 999999999999999999'));
    assert.ok(view.textContent.includes(userId));
    assert.ok(view.textContent.includes('퀴즈 회원'));
    assert.ok(view.textContent.includes('100 xp'));
    assert.ok(view.textContent.includes(t('quizRewardKind')));
    assert.ok(view.textContent.includes(t('quizRewardSanta')));
    assert.ok(view.textContent.includes('6회'));
    assert.ok(view.textContent.includes('1,225 xp'));
    assert.equal(byTag(view, 'TBODY')[0].children[0].children[4].textContent, '3회');
    view.open = false;
    await view.listeners.toggle();
    view.open = true;
    await view.listeners.toggle();
    assert.equal(calls.length, 1);
    await click(view, 'auditNext');
    assert.equal(calls.at(-1), '/api/quiz/rewards?limit=50&before=3');
    assert.equal(byTag(view, 'TBODY')[0].children[0]['data-quiz-reward-id'], '2');
    assert.ok(view.textContent.includes('0 xp'));
    assert.ok(byTag(view, 'BUTTON').find((node) => node.textContent === t('auditNext')).disabled);
    await click(view, 'auditPrevious');
    assert.equal(calls.at(-1), '/api/quiz/rewards?limit=50');
    await click(view, 'refresh');
    assert.equal(calls.length, 4);

  });
});

test('history applies all four filters across pages and retries, resets them and rejects inverted dates without saving settings', async () => {
  await withDom(async (app, calls) => {
    app.client.request = async (path) => { calls.push(path); return { items: [], nextCursor: 2 }; };
    const view = Dashboard.prototype.quizRewardHistory.call(app, []);
    control(view, 'quizRewardKind').value = 'quiz';
    control(view, 'quizRewardSearch').value = ' 회원 ';
    control(view, 'auditFrom').value = '2026-12-01T00:00:00';
    control(view, 'auditTo').value = '2026-12-02T00:00:00';
    control(view, 'quizRewardGranted').value = 'no';
    await click(view, 'auditApply');
    const query = new URL(calls[0], 'https://api.test').searchParams;
    assert.equal(query.get('kind'), 'quiz');
    assert.equal(query.get('q'), '회원');
    assert.equal(query.get('rewarded'), 'no');
    assert.equal(query.get('from'), new Date('2026-12-01T00:00:00').toISOString());
    assert.equal(query.get('to'), new Date('2026-12-02T00:00:00').toISOString());
    control(view, 'quizRewardSearch').value = 'unapplied';
    await click(view, 'auditNext');
    assert.equal(new URL(calls.at(-1), 'https://api.test').searchParams.get('q'), '회원');
    assert.equal(new URL(calls.at(-1), 'https://api.test').searchParams.get('before'), '2');
    app.client.request = async (path) => { calls.push(path); throw new Error('Offline'); };
    await click(view, 'refresh');
    await click(view, 'retry');
    assert.equal(new URL(calls.at(-1), 'https://api.test').searchParams.get('q'), '회원');
    app.client.request = async (path) => {
      calls.push(path); return { items: [], nextCursor: null };
    };
    await click(view, 'auditReset');
    assert.equal(calls.at(-1), '/api/quiz/rewards?limit=50');
    control(view, 'auditFrom').value = '2026-12-03T00:00:00';
    control(view, 'auditTo').value = '2026-12-02T00:00:00';
    const count = calls.length;
    await click(view, 'auditApply');
    assert.equal(calls.length, count);
    assert.ok(view.textContent.includes(t('auditInvalidDateRange')));
    let prevented = false;
    let stopped = false;
    descendants(view).find((node) => node.className === 'or-audit-filters').listeners.keydown({
      key: 'Enter', preventDefault() { prevented = true; }, stopPropagation() { stopped = true; },
    });
    assert.ok(prevented && stopped);
    assert.equal(byTag(view, 'FORM').length, 0);
  });
});

test('new filter searches supersede in-flight results without stale rows or errors', async () => {
  await withDom(async (app) => {
    let release;
    app.client.request = async () => new Promise((resolve) => { release = resolve; });
    const view = Dashboard.prototype.quizRewardHistory.call(app, []);
    const old = click(view, 'auditApply');
    app.client.request = async () => ({ items: [], nextCursor: null });
    control(view, 'quizRewardSearch').value = 'new';
    await click(view, 'auditApply');
    release({ items: [{ id: 1 }], nextCursor: null });
    await old;
    assert.ok(byTag(view, 'TBODY')[0].textContent.includes(t('empty')));
    assert.ok(!view.textContent.includes(t('quizRewardHistoryInvalid')));
  });
});

test('quiz reward history reports failures, retries empty pages and ignores stale route responses', async () => {
  await withDom(async (app, calls) => {
    let response = () => { throw new Error('읽기 실패'); };
    app.client.request = async (path) => { calls.push(path); return response(); };
    const view = Dashboard.prototype.quizRewardHistory.call(app, []);
    view.open = true;
    await view.listeners.toggle();
    assert.ok(view.textContent.includes('읽기 실패'));
    assert.equal(byTag(view, 'BUTTON').find((node) => node.textContent === t('retry')).hidden, false);
    response = () => ({ items: [], nextCursor: null });
    await click(view, 'retry');
    assert.equal(calls.length, 2);
    assert.ok(view.textContent.includes(t('empty')));
    assert.equal(byTag(view, 'BUTTON').find((node) => node.textContent === t('retry')).hidden, true);
    response = () => ({ items: [{ id: 1 }], nextCursor: null });
    await click(view, 'refresh');
    assert.ok(view.textContent.includes(t('quizRewardHistoryInvalid')));
    const valid = {
      id: 3, kind: 'santa', attempts: 0, userId: '222222222222222222',
      amountXp: 1225, createdAt: 1800000000000, rewardRoleIds: [],
    };
    for (const changes of [{ kind: 'unknown' }, { attempts: -1 }, { attempts: 1.5 }]) {
      response = () => ({ items: [{ ...valid, ...changes }], nextCursor: null });
      await click(view, 'refresh');
      assert.ok(view.textContent.includes(t('quizRewardHistoryInvalid')));
    }
    let release;
    response = () => new Promise((resolve) => { release = resolve; });
    const pending = click(view, 'retry');
    const previousRows = byTag(view, 'TBODY')[0].textContent;
    app.generation += 1;
    release({ items: [], nextCursor: null });
    await pending;
    assert.equal(byTag(view, 'TBODY')[0].textContent, previousRows);
  });
});

test('actual member theme keeps tier ornaments independent and explicitly reports unavailable metadata', async () => {
  await withDom(async (app) => {
    app.me = member;
    ['tierName', 'tierMark', 'accountTier', 'themeNotice'].forEach((key) => {
      app[key] = document.createElement('span');
    });
    const apply = (metadata) => Dashboard.prototype.applyProfileTheme.call(app, metadata);
    apply(member.profileTheme);
    assert.equal(document.body.dataset.profileTier, 'epic');
    assert.equal(document.body.style['--or-theme-accent'], '#ffb400');
    assert.equal(document.body.style['--or-theme-edge'], '#c49bff');
    assert.equal(app.accountTier.textContent, t('profileTier_epic'));
    assert.equal(app.tierName.textContent, 'EPIC');
    assert.ok(app.tierMark.innerHTML.includes('<polygon'));
    assert.equal(app.themeNotice.hidden, true);
    ['common', 'uncommon', 'rare', 'epic', 'legendary', 'god'].forEach((tier, index) => {
      apply({ tier, roleColor: null });
      assert.equal(app.accountTier.textContent, ['일반', '고급', '희귀', '서사', '전설', '신화'][index]);
      assert.equal(app.tierName.textContent, tier.toUpperCase());
      assert.ok(app.tierMark.innerHTML.startsWith('<svg '));
    });
    apply({ error: 'PROFILE_ROLES_MISSING' });
    assert.equal(document.body.dataset.profileTier, 'common');
    assert.equal(app.themeNotice.hidden, false);
    assert.equal(app.themeNotice.textContent, t('profileThemeUnavailable'));
    apply(undefined);
    assert.equal(app.themeNotice.textContent, t('profileThemeUpdateRequired'));
    app.me = null;
    apply(null);
    assert.equal(app.accountTier.hidden, true);
    assert.equal(app.themeNotice.hidden, true);
    assert.throws(() => apply({ tier: 'owner' }), { message: t('profileThemeInvalid') });
  });
});

test('audit table shows 50 compact summaries, nickname plus ID, and original detail IDs on demand', async () => {
  await withDom(async (app, calls) => {
    const view = await Dashboard.prototype.auditPage.call(app);
    assert.equal(rows(view).length, 50);
    const firstQuery = new URL(calls[0], 'https://test.invalid').searchParams;
    assert.equal(firstQuery.get('limit'), '50');
    assert.ok(Math.abs(Date.parse(firstQuery.get('from')) - (Date.now() - 30 * 86400000)) < 1000);
    assert.ok(rows(view)[0].textContent.includes(member.user.id));
    assert.ok(rows(view)[0].textContent.includes(member.user.displayName));
    assert.equal(byTag(view, 'PRE').length, 0);
    await click(view, 'auditOpenDetails');
    const dialog = document.body.children.at(-1);
    assert.equal(dialog.open, true);
    assert.ok(dialog.textContent.includes(member.user.id));
    assert.ok(byTag(dialog, 'PRE')[0].textContent.includes('987654321098765432'));
    await click(dialog, 'close');
    assert.equal(dialog.removed, true);
  });
});

test('personal ledger renders monthly kind/count/net totals and normalizes milli-XP balances', async () => {
  await withDom(async (app, calls) => {
    app.appendMore = () => {};
    app.client.request = async (path) => {
      calls.push(path);
      return {
        items: [{
          id: 1,
          kind: 'message',
          deltaMilli: 2500,
          balanceAfter: 100000,
          balanceAfterMilli: 100000,
        }],
        summaries: [
          {
            month: '2026-10', kind: 'casino_release', count: 1, deltaXp: -10000,
          },
          {
            month: '2026-10', kind: 'game_bet', count: 7, deltaXp: -12345,
          },
          {
            month: '2026-12', kind: 'rounding', count: 1, deltaXp: 0.5,
          },
        ],
      };
    };
    const view = await Dashboard.prototype.records.call(app, '/api/ledger', 'ledgerTitle');
    assert.deepEqual(calls, ['/api/ledger']);
    assert.ok(view.textContent.includes('2026-10'));
    assert.ok(view.textContent.includes(t('casinoReleaseLedger')));
    assert.ok(view.textContent.includes('10,000'));
    assert.equal(view.textContent.includes('100,000'), false);
    assert.ok(view.textContent.includes(t('ledgerBet')));
    assert.equal(view.textContent.includes('game_bet'), false);
    assert.ok(view.textContent.includes(t('ledgerRounding')));
    assert.equal(view.textContent.includes('0.5'), false);
  });
});

test('personal records no longer load or embed XP history', async () => {
  await withDom(async (app, calls) => {
    app.metrics = () => document.createElement('section');
    app.personalGameRecords = async () => document.createElement('section');
    app.records = async (path) => {
      calls.push(path);
      return document.createElement('section');
    };
    const view = await Dashboard.prototype.profile.call(app);
    assert.deepEqual(calls, ['/api/orders']);
    assert.equal(byTag(view, 'BUTTON').length, 0);
  });
});

test('member XP history reuses audit paging, filters, detail dialogs and separate archived totals', async () => {
  await withDom(async (app, calls) => {
    const ledgerRows = (view) => byTag(view, 'TBODY')[0].children.filter((row) => row['data-ledger-id']);
    const view = await Dashboard.prototype.auditPage.call(app, true);
    assert.equal(ledgerRows(view).length, 50);
    assert.equal(ledgerRows(view)[0]['data-ledger-id'], '137');
    assert.ok(ledgerRows(view)[0].textContent.includes('1,000 xp'));
    assert.ok(view.textContent.includes('2026-10'));
    assert.equal(byTag(view, 'TH').slice(0, 6).map((node) => node.textContent).join('|'),
      ['id', 'createdAt', 'kind', 'amountXp', 'balanceAfter', 'recordDetails'].map(t).join('|'));
    await click(view, 'auditOpenDetails');
    const dialog = document.body.children.at(-1);
    assert.ok(dialog.textContent.includes(t('ledgerMessage')));
    assert.ok(byTag(dialog, 'PRE')[0].textContent.includes('"deltaMilli": 2500'));
    await click(dialog, 'close');
    await click(view, 'auditNext');
    assert.equal(ledgerRows(view)[0]['data-ledger-id'], '87');
    await click(view, 'auditPrevious');
    assert.equal(ledgerRows(view)[0]['data-ledger-id'], '137');
    control(view, 'auditPageSize').value = '100';
    await submit(view);
    assert.equal(ledgerRows(view).length, 100);
    control(view, 'kind').value = 'purchase';
    await submit(view);
    assert.ok(ledgerRows(view).every((row) => row.textContent.includes(t('ledgerPurchase'))));
    assert.equal(app.ledgerFilters.kind, 'purchase');
    assert.equal(app.auditFilters, undefined);
    assert.equal(new URL(calls.at(-1), 'https://test.invalid').searchParams.has('before'), false);
    await click(view, 'auditReset');
    assert.equal(ledgerRows(view).length, 50);
    assert.equal(control(view, 'kind').value, '');
    assert.equal(control(view, 'auditPageSize').value, '50');
  });
});

test('member XP history keeps failed filters retryable and rejects unsupported APIs and invalid balances', async () => {
  await withDom(async (app, calls) => {
    const view = await Dashboard.prototype.auditPage.call(app, true);
    let failed = true;
    app.client.request = async (path) => {
      calls.push(path);
      if (failed) throw new Error('temporary ledger failure');
      return fixtureResponse(path);
    };
    control(view, 'auditSearch').value = '137';
    await submit(view);
    assert.equal(byTag(view, 'TBODY')[0].children.length, 0);
    assert.equal(control(view, 'auditSearch').value, '137');
    const attempted = calls.at(-1);
    failed = false;
    await click(view, 'retry');
    assert.equal(calls.at(-1), attempted);
    assert.equal(byTag(view, 'TBODY')[0].children.length, 1);
    app.client.request = async () => ({ items: [] });
    await assert.rejects(Dashboard.prototype.auditPage.call(app, true), { message: t('ledgerUpdateRequired') });
    app.client.request = async () => ({
      items: [{ deltaMilli: 1000, balanceAfterMilli: -1 }], total: 1, kinds: ['adjust'],
    });
    await assert.rejects(Dashboard.prototype.auditPage.call(app, true), { message: t('ledgerUpdateRequired') });
  });
});

test('audit next/previous replace pages and 100-row selection and filters reset the cursor', async () => {
  await withDom(async (app, calls) => {
    const view = await Dashboard.prototype.auditPage.call(app);
    assert.equal(rows(view)[0]['data-audit-id'], '237');
    await click(view, 'auditNext');
    assert.equal(rows(view).length, 50);
    assert.equal(rows(view)[0]['data-audit-id'], '187');
    assert.equal(new URL(calls.at(-1), 'https://test.invalid').searchParams.get('before'), '188');
    await click(view, 'auditPrevious');
    assert.equal(rows(view)[0]['data-audit-id'], '237');
    control(view, 'auditPageSize').value = '100';
    await submit(view);
    assert.equal(rows(view).length, 100);
    await click(view, 'auditProblems');
    assert.ok(rows(view).every((row) => /오류|경고/.test(row.textContent)));
    assert.equal(new URL(calls.at(-1), 'https://test.invalid').searchParams.has('before'), false);
    assert.equal(app.auditFilters.level, 'problems');
    control(view, 'auditWindow').value = '180';
    await submit(view);
    const expanded = new URL(calls.at(-1), 'https://test.invalid').searchParams;
    assert.ok(Math.abs(Date.parse(expanded.get('from')) - (Date.now() - 180 * 86400000)) < 1000);
    control(view, 'auditSearch').value = 'fixture-trace-234';
    control(view, 'auditLevel').value = 'error';
    await submit(view);
    assert.equal(rows(view).length, 1);
    assert.equal(rows(view)[0]['data-audit-id'], '234');
    await click(view, 'auditReset');
    assert.equal(rows(view).length, 50);
    assert.equal(control(view, 'auditSearch').value, '');
    assert.equal(control(view, 'auditLevel').value, 'all');
    assert.equal(control(view, 'auditWindow').value, '30');
  });
});

test('audit failed filters clear old rows, retain inputs and retry the same request', async () => {
  await withDom(async (app, calls) => {
    const view = await Dashboard.prototype.auditPage.call(app);
    let failed = true;
    app.client.request = async (path) => {
      calls.push(path);
      if (failed) throw new Error('test network error');
      return fixtureResponse(path);
    };
    control(view, 'auditSearch').value = '10062';
    await submit(view);
    assert.equal(rows(view).length, 0);
    assert.equal(control(view, 'auditSearch').value, '10062');
    assert.ok(view.textContent.includes('test network error'));
    const attempted = calls.at(-1);
    failed = false;
    await click(view, 'retry');
    assert.equal(calls.at(-1), attempted);
    assert.equal(rows(view).length, 50);
  });
});

test('audit ignores stale searches and route changes and preserves the newest results', async () => {
  await withDom(async (app) => {
    const view = await Dashboard.prototype.auditPage.call(app);
    const pending = [];
    app.client.request = (path) => new Promise((resolve) => pending.push({ path, resolve }));
    control(view, 'auditSearch').value = '10062';
    const first = submit(view);
    control(view, 'auditSearch').value = 'fixture-trace-234';
    const second = submit(view);
    pending[1].resolve(fixtureResponse(pending[1].path));
    await second;
    assert.equal(rows(view).length, 1);
    pending[0].resolve(fixtureResponse(pending[0].path));
    await first;
    assert.equal(rows(view).length, 1);
    assert.equal(rows(view)[0]['data-audit-id'], '234');
    const third = submit(view);
    app.generation += 1;
    pending[2].resolve(fixtureResponse('/api/audit?limit=100'));
    await third;
    assert.equal(rows(view).length, 0);
  });
});

test('audit rejects inverted dates and makes old backend and empty states explicit', async () => {
  await withDom(async (app, calls) => {
    const view = await Dashboard.prototype.auditPage.call(app);
    const count = calls.length;
    control(view, 'auditFrom').value = '2026-12-10T12:00';
    control(view, 'auditTo').value = '2026-12-09T12:00';
    await submit(view);
    assert.equal(calls.length, count);
    assert.ok(view.textContent.includes(t('auditInvalidDateRange')));
    await click(view, 'auditReset');
    control(view, 'auditSearch').value = '<img src=x onerror=alert(1)>';
    await submit(view);
    assert.equal(rows(view).length, 0);
    assert.ok(view.textContent.includes(t('empty')));
    app.client.request = async () => ({ items: [] });
    await assert.rejects(() => Dashboard.prototype.auditPage.call(app), new RegExp(t('auditUpdateRequired')));
  });

});

test('audit preserves the normal sign-in recovery when a later search loses authentication', async () => {
  await withDom(async (app) => {
    const view = await Dashboard.prototype.auditPage.call(app);
    let recovered;
    const expired = Object.assign(new Error('expired'), { status: 401 });
    app.error = (error, path) => { recovered = { error, path }; };
    app.client.request = async () => { throw expired; };
    await submit(view);
    assert.deepEqual(recovered, { error: expired, path: '/api/audit' });
    assert.equal(rows(view).length, 0);
  });
});
