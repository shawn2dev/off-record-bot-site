import test from 'node:test';
import assert from 'node:assert/strict';
import { Dashboard } from '../scripts/off-record-dashboard.js';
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

  append(...children) {
    children.forEach((child) => { child.parent = this; });
    this.children.push(...children);
  }

  replaceChildren(...children) { this.children = []; this.append(...children); }

  addEventListener(name, callback) { this.listeners[name] = callback; }

  querySelector(tag) { return descendants(this).find((node) => node.tagName === tag.toUpperCase()); }

  focus() {}

  showModal() { this.open = true; }

  close() { this.open = false; }

  remove() { this.parent.children = this.parent.children.filter((node) => node !== this); }
}
const descendants = (node) => [node, ...node.children.flatMap(descendants)];
const buttons = (node) => descendants(node).filter((child) => child.tagName === 'BUTTON');
const withDom = async (callback) => {
  const savedDocument = globalThis.document;
  const savedNode = globalThis.Node;
  globalThis.Node = TestNode;
  globalThis.document = {
    body: new TestNode('body'),
    documentElement: {},
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { await callback(); } finally {
    globalThis.document = savedDocument;
    globalThis.Node = savedNode;
  }
};

function makeApp(paused = false) {
  const app = new Dashboard(new TestNode('div'), {});
  const calls = [];
  let prepared;
  let version = 0;
  app.me = {
    owner: true, user: { displayName: '오너' },
    bot: { paused, version },
  };
  app.botWarning = new TestNode('div');
  app.notice = new TestNode('div');
  app.client = {
    request: async (path) => { calls.push(['GET', path]); return { paused, version }; },
    prepare: (...args) => { calls.push(['prepare', ...args]); prepared = args[2]; },
    submit: async () => {
      calls.push(['submit']);
      paused = prepared.paused;
      version += 1;
      return { paused, version, changing: false };
    },
    clearDraft() {},
  };
  app.renderPending = () => {};
  return { app, calls };
}

test('bot settings rename preserves the target-server route and the top-bar warning is part of the header', async () => {
  await withDom(async () => {
    const { app } = makeApp();
    app.navigation = () => {};
    app.shell();
    const header = descendants(app.root).find((node) => node.className === 'or-topbar');
    assert.equal(t('guildSettings'), '봇 설정');
    assert.ok(header.children.includes(app.botWarning));
    assert.equal(app.botWarning.hidden, '');
    assert.equal(app.botWarning.role, 'status');
    assert.equal(app.botWarning['aria-live'], 'polite');
    assert.equal(app.botWarning.textContent, t('botPauseBanner'));
    for (const owner of [true, false]) {
      app.me.owner = owner;
      app.applyBotStatus({ paused: true, version: 1 });
      assert.equal(app.botWarning.hidden, false);
      app.applyBotStatus({ paused: false, version: 2 });
      assert.equal(app.botWarning.hidden, true);
      app.me.bot.version = 0;
    }
  });
});

test('pause and resume both require confirmation; cancellation sends nothing and accepted actions update the warning', async () => {
  await withDom(async () => {
    const { app, calls } = makeApp();
    const view = await app.botSettings();
    const [pause, resume] = buttons(view);
    assert.equal(pause.disabled, undefined);
    assert.equal(resume.disabled, true);
    let task = pause.listeners.click();
    let dialog = document.body.children.at(-1);
    assert.equal(dialog.open, true);
    assert.ok(dialog.textContent.includes(t('botPauseConfirm')));
    buttons(dialog)[0].listeners.click();
    await task;
    assert.deepEqual(calls, [['GET', '/api/owner/bot']]);
    task = pause.listeners.click();
    dialog = document.body.children.at(-1);
    buttons(dialog)[1].listeners.click();
    await task;
    assert.deepEqual(calls[1].slice(0, 4), [
      'prepare', 'bot:state', '/api/owner/bot', { paused: true, version: 0 },
    ]);
    assert.equal(calls[1][5].keyed, false);
    assert.equal(app.botWarning.hidden, false);
    assert.equal(pause.disabled, true);
    assert.equal(resume.disabled, false);
    task = resume.listeners.click();
    dialog = document.body.children.at(-1);
    assert.ok(dialog.textContent.includes(t('botResumeConfirm')));
    buttons(dialog)[0].listeners.click();
    await task;
    assert.equal(calls.filter(([kind]) => kind === 'submit').length, 1);
    task = resume.listeners.click();
    dialog = document.body.children.at(-1);
    buttons(dialog)[1].listeners.click();
    await task;
    assert.equal(app.botWarning.hidden, true);
    assert.equal(app.me.bot.version, 2);
    assert.equal(pause.disabled, false);
    assert.equal(resume.disabled, true);
  });
});

test('status updates reject invalid shapes, ignore older responses and do not overwrite a changed session', async () => {
  await withDom(async () => {
    const { app } = makeApp();
    app.applyBotStatus({ paused: true, version: 3 });
    app.applyBotStatus({ paused: false, version: 2 });
    assert.equal(app.botWarning.hidden, false);
    for (const value of [null, {}, { paused: 'true', version: 4 }, { paused: true, version: -1 }]) {
      assert.throws(() => app.applyBotStatus(value), { message: t('invalid') });
    }
    let finish;
    app.client.request = () => new Promise((resolve) => { finish = resolve; });
    const pending = app.refreshBotStatus();
    app.me = { user: { displayName: '다른 회원' }, bot: { paused: true, version: 3 } };
    finish({ paused: false, version: 4 });
    await pending;
    assert.equal(app.me.bot.paused, true);
  });
});

test('a rejected pause mutation keeps the prior status and shows an explicit error', async () => {
  await withDom(async () => {
    const { app } = makeApp();
    const view = await app.botSettings();
    app.client.submit = async () => {
      throw Object.assign(new Error('먼저 변경된 상태를 확인해 주세요.'), { status: 409 });
    };
    const task = buttons(view)[0].listeners.click();
    buttons(document.body.children.at(-1))[1].listeners.click();
    await task;
    assert.equal(app.me.bot.paused, false);
    assert.equal(app.botWarning.hidden, true);
    assert.ok(app.notice.textContent.includes('먼저 변경된 상태'));
  });
});

test('status refresh coalesces requests, updates other members and reports polling failures without clearing the warning', async () => {
  await withDom(async () => {
    const { app } = makeApp();
    app.me.owner = false;
    let finish;
    const calls = [];
    app.client.request = (path) => {
      calls.push(path);
      return new Promise((resolve) => { finish = resolve; });
    };
    const pending = app.refreshBotStatus();
    await app.refreshBotStatus();
    assert.deepEqual(calls, ['/api/bot']);
    finish({ paused: true, version: 1 });
    await pending;
    assert.equal(app.botWarning.hidden, false);
    app.client.request = async () => { throw new Error('연결 실패'); };
    await app.refreshBotStatus();
    assert.equal(app.botWarning.hidden, false);
    assert.ok(app.notice.textContent.includes('연결 실패'));
  });
});

test('status polling refreshes visible tabs on focus and every 30 seconds, and restarts after back navigation', () => {
  const savedWindow = globalThis.window;
  const savedDocument = globalThis.document;
  const events = {};
  let interval;
  let reads = 0;
  let cleared = 0;
  const app = { me: {}, refreshBotStatus() { reads += 1; } };
  globalThis.window = {
    addEventListener: (name, callback) => { events[name] = callback; },
    setInterval: (callback, ms) => { assert.equal(ms, 30000); interval = callback; return 123; },
    clearInterval: (id) => { assert.equal(id, 123); cleared += 1; },
  };
  globalThis.document = {
    hidden: false,
    addEventListener: (name, callback) => { events[name] = callback; },
  };
  try {
    Dashboard.prototype.watchBotStatus.call(app);
    interval();
    events.focus();
    assert.equal(reads, 2);
    document.hidden = true;
    interval();
    assert.equal(reads, 2);
    document.hidden = false;
    events.visibilitychange();
    assert.equal(reads, 3);
    events.pagehide();
    assert.equal(cleared, 1);
    assert.equal(app.botStatusTimer, null);
    events.pageshow();
    assert.equal(app.botStatusTimer, 123);
    assert.equal(reads, 4);
    app.me = null;
    events.focus();
    assert.equal(reads, 4);
  } finally {
    globalThis.window = savedWindow;
    globalThis.document = savedDocument;
  }
});
