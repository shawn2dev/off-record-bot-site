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
      return { user: { id: 'member' }, guildId: 'guild' };
    },
    confirmSession: () => calls.push('confirmed'),
  });
  await app.initialize();
  assert.deepEqual(calls, ['/api/me', 'confirmed']);
  assert.deepEqual(events, [['game', 'member']]);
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
