import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import { can, routeFor } from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

class TestNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.listeners = {};
  }

  setAttribute(key, value) { this[key] = String(value); }
  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }
  get childNodes() { return this.children; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  remove() { this.removed = true; }
  focus() {}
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

const descendants = (node) => [node, ...node.children.flatMap(descendants)];
const find = (node, tag, label) => descendants(node).find((child) => (
  child.tagName === tag && (label === undefined || child.textContent === t(label))
));

test('nickname settings show a sync action and log link without fetching or displaying job history', async () => {
  await withDom(async () => {
    const calls = [];
    const app = {
      me: { owner: true },
      client: { request: async (path) => {
        calls.push(path);
        return { sections: { nickname: { version: 1, value: {} } } };
      } },
      getRoles: async () => [],
      settingEditor: () => new TestNode('form'),
      nicknameSyncPanel: Dashboard.prototype.nicknameSyncPanel,
    };
    const view = await Dashboard.prototype.settingsPage.call(app, 'nickname');
    assert.deepEqual(calls, ['/api/settings']);
    assert.ok(find(view, 'BUTTON', 'sync'));
    assert.equal(find(view, 'A', 'viewLogs').href, '#/admin/nickname/logs');
    assert.equal(find(view, 'PRE'), undefined);
    assert.equal(find(view, 'PROGRESS'), undefined);
    assert.equal(find(view, 'DL'), undefined);
  });
});

test('manual sync sends one empty request and leaves continuation to the server', async () => {
  await withDom(async () => {
    let finish;
    const calls = [];
    const app = { mutate: (...args) => {
      calls.push(args);
      return new Promise((resolve) => { finish = resolve; });
    } };
    const panel = Dashboard.prototype.nicknameSyncPanel.call(app);
    const sync = find(panel, 'BUTTON', 'sync');
    const pending = sync.listeners.click();
    assert.equal(sync.disabled, true);
    assert.deepEqual(calls[0].slice(0, 3), ['jobs:sync:first', '/api/jobs/sync', {}]);
    assert.equal(calls[0][3].keyed, false);
    finish({ queued: 50, nextCursor: '123456789012345678', scheduled: true });
    await pending;
    assert.equal(sync.disabled, false);
    assert.equal(calls.length, 1);
    assert.equal(descendants(panel).filter((node) => node.tagName === 'BUTTON').length, 1);
    assert.match(panel.textContent, new RegExp(t('syncRequested')));
  });
});

test('cancelled or failed sync does not show success and re-enables the action', async () => {
  await withDom(async () => {
    for (const mutate of [
      async () => null,
      async () => { throw new Error('already surfaced by mutate'); },
    ]) {
      const panel = Dashboard.prototype.nicknameSyncPanel.call({ mutate });
      const sync = find(panel, 'BUTTON', 'sync');
      await sync.listeners.click();
      assert.equal(sync.disabled, false);
      assert.equal(panel.textContent.includes(t('syncRequested')), false);
    }
  });
});

test('log viewer displays exact authenticated API JSON and supports older pages without mutating jobs', async () => {
  await withDom(async () => {
    const first = {
      items: [{ id: 60, userId: '123456789012345678', displayName: '<script>unsafe()</script>', state: 'failed', errorCode: 'DISCORD_UNAVAILABLE' }],
      counts: { failed: 1 }, sweep: { active: true, after: '123456789012345678' }, nextCursor: 60,
    };
    const older = { items: [{ id: 59, userId: '123456789012345678', state: 'completed' }], nextCursor: null };
    const calls = [];
    const app = {
      client: { request: async (...args) => {
        calls.push(args);
        return calls.length === 1 ? first : older;
      } },
      appendMore: Dashboard.prototype.appendMore,
      error: (error) => { throw error; },
    };
    const panel = await Dashboard.prototype.nicknameLogs.call(app);
    assert.equal(find(panel, 'A', 'backToNickname').href, '#/admin/nickname');
    assert.deepEqual(JSON.parse(find(panel, 'PRE').textContent), first);
    assert.equal(find(panel, 'SCRIPT'), undefined);
    const more = find(panel, 'BUTTON', 'loadMore');
    await more.listeners.click();
    const pages = descendants(panel).filter((node) => node.tagName === 'PRE');
    assert.deepEqual(pages.map((node) => JSON.parse(node.textContent)), [first, older]);
    assert.deepEqual(calls, [['/api/jobs'], ['/api/jobs?before=60']]);
    assert.equal(more.removed, true);
  });
});

test('log route requires nickname management permission and is absent from the sidebar', async () => {
  const route = routeFor('#/admin/nickname/logs');
  assert.equal(route[2], 'nickname.manage');
  assert.equal(can({ owner: true }, route[2]), true);
  assert.equal(can({ permissions: ['nickname.manage'] }, route[2]), true);
  assert.equal(can({ permissions: ['admin.view', 'audit.view'] }, route[2]), false);
  await withDom(async () => {
    const app = {
      me: { owner: true, user: { displayName: '오너' } },
      nav: new TestNode('nav'),
      account: new TestNode('div'),
      client: { hasDrafts: () => false },
      renderPending() {},
    };
    Dashboard.prototype.navigation.call(app);
    assert.ok(descendants(app.nav).some((node) => node.href === '#/admin/nickname'));
    assert.equal(descendants(app.nav).some((node) => node.href === '#/admin/nickname/logs'), false);
  });
});

test('log routing opens the viewer rather than settings and prevents unauthorized API reads', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = { location: { hash: '#/admin/nickname/logs' } };
  try {
    await withDom(async () => {
      let reads = 0;
      const app = {
        me: { permissions: [] },
        generation: 0,
        dirtyForms: new Map(),
        notice: new TestNode('div'),
        content: new TestNode('div'),
        navigation() {},
        nicknameLogs: async () => { reads += 1; return new TestNode('section'); },
        settingsPage: () => { throw new Error('logs must not open settings'); },
      };
      await Dashboard.prototype.render.call(app);
      assert.equal(reads, 0);
      assert.match(app.content.textContent, new RegExp(t('forbidden')));
      app.me.permissions = ['nickname.manage'];
      await Dashboard.prototype.render.call(app);
      assert.equal(reads, 1);
      assert.equal(globalThis.document.title, `${t('nicknameLogs')} · ${t('brand')}`);
    });
  } finally { globalThis.window = previousWindow; }
});
