import test from 'node:test';
import assert from 'node:assert/strict';
import SantaPage from '../scripts/off-record-santa-page.js';

function harness(client = {}) {
  const events = [];
  const app = Object.assign(Object.create(SantaPage.prototype), {
    root: { setAttribute() {} },
    gate: {},
    account: {},
    stage: { replaceChildren: () => events.push('clear') },
    controller: { abort() {} },
    generation: 0,
    client: {
      initialize: async () => ({}),
      clearCredentials() {},
      ...client,
    },
    login: (message) => events.push(['login', message]),
    error: (error) => events.push(['error', error.status]),
    showGame: async (member) => events.push(['game', member.user.id]),
    quizRequired: (member) => events.push(['quiz-required', member.user.id]),
  });
  return { app, events };
}

test('the separate page never mounts gameplay for anonymous, redirecting or nonmember sessions', async () => {
  const anonymous = harness();
  await anonymous.app.initialize();
  assert.deepEqual(anonymous.events, [['login', undefined]]);
  const redirect = harness({ initialize: async () => ({ redirecting: true }) });
  await redirect.app.initialize();
  assert.deepEqual(redirect.events, []);
  assert.equal(redirect.app.authNavigating, true);
  const denied = harness({
    token: 'test-token',
    request: async () => { throw Object.assign(new Error('Forbidden'), { status: 403 }); },
  });
  await denied.app.initialize();
  assert.deepEqual(denied.events, [['error', 403]]);
});

test('membership and session verification finish before the game is mounted', async () => {
  const calls = [];
  const { app, events } = harness({
    token: 'test-token',
    request: async (path) => {
      calls.push(path);
      return { user: { id: 'member' }, guildId: 'guild', quizCompleted: true };
    },
    confirmSession: () => calls.push('confirmed'),
  });
  await app.initialize();
  assert.deepEqual(calls, ['/api/me', 'confirmed']);
  assert.deepEqual(events, [['game', 'member']]);
});

test('an OAuth return restores the replay fragment before mounting the administrator viewer', async () => {
  const previous = globalThis.window;
  const destinations = [];
  const id = '7aec2a5dbf277e1b9a313f270cdbd037';
  globalThis.window = {
    location: { pathname: '/events/santa', search: '?keep=1' },
    history: { state: null, replaceState: (_state, _title, url) => destinations.push(url) },
  };
  try {
    const { app, events } = harness({
      token: 'test-token',
      initialize: async () => ({ hash: `#replay=${id}` }),
      request: async () => ({
        user: { id: 'administrator' }, guildId: 'guild', quizCompleted: false,
        permissions: ['quiz.manage'],
      }),
      confirmSession() {},
    });
    app.replayId = null;
    app.showReplay = async () => events.push(['replay', app.replayId]);
    await app.initialize();
    assert.deepEqual(destinations, [`/events/santa?keep=1#replay=${id}`]);
    assert.deepEqual(events, [['replay', id]]);
  } finally { globalThis.window = previous; }
});

test('a late OAuth return cannot restore the URL or mount a replay after disposal', async () => {
  let resolve;
  const { app, events } = harness({
    initialize: () => new Promise(done => { resolve = done; }),
  });
  const pending = app.initialize();
  app.destroy();
  resolve({ hash: `#replay=${'a'.repeat(32)}` });
  await pending;
  assert.deepEqual(events, []);
});

test('uncompleted members are gated, missing eligibility is an error, and an explicit recheck unlocks only after completion', async () => {
  let completed = false;
  const { app, events } = harness({
    token: 'test-token',
    request: async () => ({ user: { id: 'member' }, guildId: 'guild', quizCompleted: completed }),
    confirmSession() {},
  });
  await app.initialize();
  assert.deepEqual(events, [['quiz-required', 'member']]);
  completed = true;
  await app.checkQuiz();
  assert.deepEqual(events, [['quiz-required', 'member'], ['game', 'member']]);
  const invalid = harness({
    token: 'test-token',
    request: async () => ({ user: { id: 'member' }, guildId: 'guild' }),
  });
  await invalid.app.initialize();
  assert.deepEqual(invalid.events, [['error', 0]]);
});

test('the prerequisite notice links to the event ticket channel before asking the member to complete the quiz', () => {
  const { app } = harness();
  app.account.querySelector = () => ({});
  app.gate.setAttribute = () => {};
  SantaPage.prototype.quizRequired.call(app, { user: { displayName: 'Fixture member' } });
  assert.match(app.gate.innerHTML, /먼저 <a href="https:\/\/discord\.com\/channels\/1448354755012333713\/1583517560404713542" target="_blank" rel="noopener noreferrer">이벤트 티켓<\/a>을 열어 \/퀴즈 를 완수하시고 다시 오세요!/);
});

test('eligibility recheck errors stay visible and a late failed recheck cannot restore a disposed page', async () => {
  let reject;
  const { app, events } = harness({
    request: () => new Promise((_resolve, fail) => { reject = fail; }),
  });
  const pending = app.checkQuiz();
  app.destroy();
  reject(Object.assign(new Error('Offline'), { status: 503 }));
  await pending;
  assert.deepEqual(events, []);
  app.client.request = async () => { throw Object.assign(new Error('Offline'), { status: 503 }); };
  await app.checkQuiz();
  assert.deepEqual(events, [['error', 503]]);
});

test('a late membership response cannot mount a game after disposal', async () => {
  let resolve;
  const { app, events } = harness({
    request: () => new Promise((done) => { resolve = done; }),
  });
  const pending = app.loadMember();
  app.destroy();
  resolve({ user: { id: 'member' }, guildId: 'guild' });
  await pending;
  assert.deepEqual(events, []);
});

test('logout stops gameplay before awaiting the server and surfaces logout failures', async () => {
  let reject;
  const { app, events } = harness({
    logout: () => new Promise((_resolve, fail) => { reject = fail; }),
  });

  app.game = { destroy: () => events.push('destroy') };
  const pending = app.logout();
  assert.deepEqual(events, ['destroy', 'clear']);
  assert.equal(app.game, null);
  reject(Object.assign(new Error('Offline'), { status: 503 }));
  await pending;
  assert.deepEqual(events, ['destroy', 'clear', ['error', 503]]);
});

test('replay access depends on administrator permissions, not quiz eligibility, and never starts gameplay', async () => {
  for (const permissions of [[], ['quiz.manage']]) {
    const { app, events } = harness({
      token: 'test-token',
      request: async () => ({
        user: { id: 'member' }, guildId: 'guild', quizCompleted: false, permissions,
      }),
      confirmSession() {},
    });
    app.replayId = 'a'.repeat(32);
    app.showReplay = async () => events.push('replay');
    await app.initialize();
    assert.deepEqual(events, permissions.length ? ['replay'] : [['error', 403]]);
  }
});

test('expired and forbidden replays display their specific explanation rather than a generic login failure', () => {
  for (const [status, message] of [[410, 'santaReplayExpiredHelp'], [403, 'santaReplayForbidden']]) {
    const { app, events } = harness();
    app.gate.setAttribute = () => {};
    app.replayId = 'a'.repeat(32);
    SantaPage.prototype.error.call(app, Object.assign(new Error('Replay failed'), { status }));
    assert.deepEqual(events, [['login', message]]);
  }
});

test('invalid replay metadata is explained explicitly instead of being reported as an access failure', () => {
  const { app, events } = harness();
  app.gate.setAttribute = () => {};
  app.replayId = 'a'.repeat(32);
  SantaPage.prototype.error.call(app, Object.assign(new Error('Invalid replay'), {
    code: 'santaReplayInvalid', status: 0,
  }));
  assert.deepEqual(events, [['login', 'santaReplayInvalid']]);
});
