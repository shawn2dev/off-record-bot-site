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

test('personal history loads ledger only on demand and leaves failed reads retryable', async () => {
  await withDom(async (app, calls) => {
    const errors = [];
    let fail = true;
    app.error = (error) => errors.push(error);
    app.metrics = () => document.createElement('section');
    app.personalGameRecords = async () => document.createElement('section');
    app.records = async (path) => {
      calls.push(path);
      if (path === '/api/ledger' && fail) throw new Error('temporary read failure');
      return document.createElement('section');
    };
    const view = await Dashboard.prototype.profile.call(app);
    assert.deepEqual(calls, ['/api/orders']);
    await click(view, 'viewLedger');
    assert.equal(errors.length, 1);
    fail = false;
    await click(view, 'viewLedger');
    assert.deepEqual(calls, ['/api/orders', '/api/ledger', '/api/ledger']);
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
