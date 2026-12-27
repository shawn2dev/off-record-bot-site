import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import {
  OffRecordClient, makeProof, captureAuthCallback,
} from '../scripts/off-record-auth.js';
import { Dashboard } from '../scripts/off-record-dashboard.js';
import { routeFor } from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

function harness(overrides = {}) {
  const memory = new Map();
  const storage = {
    getItem: (key) => memory.get(key),
    setItem: (key, value) => memory.set(key, value),
  };
  const requests = [];
  const navigations = [];
  const client = new OffRecordClient({
    origin: 'https://api.example.test',
    storage,
    fetcher: async (url, init) => {
      requests.push({ url, ...init });
      return Response.json({ ok: true });
    },
    navigate: (url) => navigations.push(url),
    location: { href: 'https://site.example.test/?unrelated=1#/admin/attendance', hash: '#/admin/attendance' },
    ...overrides,
  });
  return { client, memory, storage, requests, navigations };
}

test('bulk draft clearing is scoped, atomic and notifies live controls', () => {
  const { client, storage } = harness();
  client.bindActor('operator', '111111111111111111');
  client.draft('setting:xp', { value: 1 });
  client.bindActor('other', '111111111111111111');
  client.draft('setting:shop', { value: 2 });
  client.bindActor('operator', '111111111111111111');
  client.prepare('request', '/api/xp/adjust/role', { amount: 50 });
  const accounts = structuredClone(client.state.accounts);
  const pending = structuredClone(client.state.requests);
  const messages = [];
  client.onDraftChange = () => messages.push(client.hasDrafts());
  client.draft('setting:attendance', { value: 3 });
  const persist = storage.setItem;
  storage.setItem = () => { throw new Error('storage failure'); };
  assert.throws(() => client.clearDrafts(), /storageFailed/);
  assert.equal(client.hasDrafts(), true);
  assert.deepEqual(messages, [true]);
  storage.setItem = persist;
  client.clearDrafts();
  assert.equal(client.hasDrafts(), false);
  assert.deepEqual(messages, [true, false]);
  assert.deepEqual(client.state.accounts, accounts);
  assert.deepEqual(client.state.requests, pending);
  const restored = harness({ storage }).client;
  assert.deepEqual(restored.state.drafts, {});
  restored.bindActor('other', '111111111111111111');
  assert.deepEqual(restored.draft('setting:shop'), { value: 2 });
});
test('a dedicated game entry can use its explicit login return path without relaxing the dashboard default', async () => {
  const location = { href: 'https://site.example.test/events/santa?discard=1', hash: '' };
  const { client, navigations } = harness({ location, appPath: '/events/santa' });
  assert.equal(await client.startLogin(false), true);
  assert.equal(new URL(navigations[0]).searchParams.get('return_to'),
    'https://site.example.test/events/santa');
  const dashboard = harness({ location });
  await assert.rejects(dashboard.client.startLogin(false), { code: 'configInvalid' });
  assert.deepEqual(dashboard.navigations, []);
});

test('the exact Santa result POST accepts one MiB while other methods and routes retain their limits', async () => {
  const { client, requests } = harness();
  client.token = 'test-token';
  client.expiresAt = Date.now() + 60000;
  const body = { replay: '' };
  body.replay = 'a'.repeat(1048576 - JSON.stringify(body).length);
  assert.equal(JSON.stringify(body).length, 1048576);
  await client.request('/api/santa/results', { method: 'POST', body });
  for (const [path, method] of [
    ['/api/santa/results', 'PUT'], ['/api/santa/results/other', 'POST'],
    ['/api/santa/runs', 'POST'], ['/api/quiz/rewards', 'POST'],
  ]) await assert.rejects(client.request(path, { method, body }), { code: 'tooLarge' });
  await assert.rejects(client.request('/api/santa/results', {
    method: 'POST', body: { replay: `${body.replay}a` },
  }), { code: 'tooLarge' });
  assert.equal(requests.length, 1);
});

test('emoji uploads allow a 256 KiB base64 image only on the exact upload POST route', async () => {
  const { client, requests } = harness();
  client.token = 'test-token';
  client.expiresAt = Date.now() + 60000;
  const body = { key: 'emoji-key', name: 'party', image: `data:image/png;base64,${'a'.repeat(349528)}` };
  await client.request('/api/embeds/emojis', { method: 'POST', body });
  assert.equal(requests.length, 1);
  for (const [path, method] of [
    ['/api/embeds/templates', 'POST'], ['/api/embeds/emojis/forged', 'POST'],
    ['/api/embeds/emojis', 'PUT'], ['/api/purchases', 'POST'],
  ]) await assert.rejects(client.request(path, { method, body }), { code: 'tooLarge' });
  await assert.rejects(client.request('/api/embeds/emojis', {
    method: 'POST', body: { ...body, image: 'x'.repeat(360448) },
  }), { code: 'tooLarge' });
  assert.equal(requests.length, 1);
});

test('guild changes discard previous guild drafts and requests even for the same owner', () => {
  const { client } = harness();
  client.bindActor('owner', '111111111111111111');
  client.draft('xp:adjustRole', { values: ['old-role'] });
  client.prepare('xp:adjustRole', '/api/xp/adjust/role', {
    roleId: 'old-role', targetHash: 'old-hash', amount: 50,
  });
  client.bindActor('member', '111111111111111111');
  client.bindActor('owner', '111111111111111111');
  assert.ok(client.state.requests['xp:adjustRole']);
  assert.equal(client.bindActor('owner', '222222222222222222'), true);
  assert.deepEqual(client.state.drafts, {});
  assert.deepEqual(client.state.requests, {});
  assert.deepEqual(client.state.accounts, {});
  assert.equal(client.state.guildId, '222222222222222222');
  client.bindActor('owner', '111111111111111111');
  assert.deepEqual(client.state.requests, {});
});

test('unscoped legacy requests cannot be replayed after binding a guild', () => {
  const { client } = harness();
  client.bindActor('owner');
  client.prepare('adjust', '/api/xp/adjust', { userId: 'old-user', amount: 1 });
  client.bindActor('owner', '111111111111111111');
  assert.deepEqual(client.state.requests, {});
});

test('migration epochs discard all old account drafts and requests and namespace fresh keys', () => {
  const { client, storage } = harness();
  const guild = '111111111111111111';
  const epoch = 'a'.repeat(64);
  client.bindActor('owner', guild);
  client.prepare('old', '/api/xp/adjust', { amount: 1 });
  client.bindActor('member', guild);
  client.draft('old-draft', { value: 'old' });
  client.prepare('other-old', '/api/purchases', { productId: '1' });
  assert.equal(client.bindActor('member', guild, epoch), true);
  assert.deepEqual(client.state.accounts, {});
  assert.deepEqual(client.state.drafts, {});
  assert.deepEqual(client.state.requests, {});
  const request = client.prepare('fresh', '/api/purchases', { productId: '1' });
  assert.match(request.body.key, new RegExp(`^m:${epoch}:t:\\d{13}:[A-Za-z0-9_-]{24}$`));
  assert.ok(request.body.key.length <= 120);
  const restored = harness({ storage }).client;
  assert.equal(restored.bindActor('member', guild, epoch), false);
  assert.deepEqual(restored.state.requests.fresh, request);
  restored.bindActor('owner', guild, epoch);
  assert.deepEqual(restored.state.requests, {});
  restored.bindActor('member', guild, 'b'.repeat(64));
  assert.deepEqual(restored.state.requests, {});
  assert.deepEqual(restored.state.accounts, {});
  assert.throws(() => restored.bindActor('member', guild, 'invalid'), { code: 'invalid' });
});

test('successful server switching clears bearer credentials, in-flight reads and account drafts', () => {
  const { client } = harness();
  client.token = 'old-token';
  client.expiresAt = Date.now() + 60000;
  client.bindActor('owner', '111111111111111111');
  client.draft('old-draft', { value: 'old' });
  client.inFlightReads.set('/api/settings', { promise: Promise.resolve({}) });
  client.resetForGuildChange();
  assert.equal(client.token, '');
  assert.equal(client.expiresAt, 0);
  assert.equal(client.inFlightReads.size, 0);
  assert.deepEqual(client.state, { drafts: {}, requests: {} });
});

test('expired pending requests are retained and rejected at the exact 30-day boundary without a network call', async () => {
  const { client, requests, storage } = harness();
  const record = client.prepare('old', '/api/purchases', { productId: '1' });
  record.at = Date.now() - 30 * 86400000;
  client.persist();
  await assert.rejects(client.submit('old'), { code: 'requestExpired' });
  assert.equal(requests.length, 0);
  assert.equal(client.state.requests.old, record);
  const restored = harness({ storage }).client;
  await assert.rejects(restored.submit('old'), { code: 'requestExpired' });
  client.forget('old');
  assert.equal(client.state.requests.old, undefined);
});

test('fresh retries keep their timestamped key and body after a failed network call', async () => {
  let fail = true;
  const sent = [];
  const { client } = harness({
    fetcher: async (_url, init) => {
      sent.push(init.body);
      if (fail) throw new Error('offline');
      return Response.json({ ok: true });
    },
  });
  client.token = 'test-token';
  client.expiresAt = Date.now() + 60000;
  const record = client.prepare('fresh', '/api/purchases', { productId: '1' });
  assert.ok(record.body.key.includes(`t:${record.at}:`));
  await assert.rejects(client.submit('fresh'));
  fail = false;
  await client.submit('fresh');
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  assert.equal(client.state.requests.fresh, undefined);
});

test('identical in-flight reads share one fetch but completed reads are never cached', async () => {
  let resolve;
  let calls = 0;
  const { client } = harness({
    fetcher: () => {
      calls += 1;
      return new Promise((done) => { resolve = done; });
    },
  });
  client.token = 'fixture-token';
  client.expiresAt = Date.now() + 60000;
  const first = client.request('/api/ledger');
  const second = client.request('/api/ledger');
  assert.equal(calls, 1);
  resolve(Response.json({ items: [{ id: 1 }] }));
  const [a, b] = await Promise.all([first, second]);
  a.items[0].id = 2;
  assert.equal(b.items[0].id, 1);
  const next = client.request('/api/ledger');
  assert.equal(calls, 2);
  resolve(Response.json({ items: [{ id: 3 }] }));
  assert.equal((await next).items[0].id, 3);
});

test('failed shared reads are removed so an explicit retry makes a new request', async () => {
  let rejectNetwork;
  let calls = 0;
  const { client } = harness({
    fetcher: () => {
      calls += 1;
      if (calls === 1) return new Promise((resolve, reject) => { rejectNetwork = reject; });
      return Promise.resolve(Response.json({ items: [] }));
    },
  });
  client.token = 'fixture-token';
  client.expiresAt = Date.now() + 60000;
  const first = client.request('/api/ledger');
  const second = client.request('/api/ledger');
  const results = Promise.allSettled([first, second]);
  rejectNetwork(new Error('offline'));
  assert.deepEqual((await results).map((result) => result.status), ['rejected', 'rejected']);
  assert.equal(client.inFlightReads.size, 0);
  assert.deepEqual(await client.request('/api/ledger'), { items: [] });
  assert.equal(calls, 2);
});

test('an expired caller cannot join a pending read and logout clears pending read entries', async () => {
  const responses = [];
  const { client } = harness({
    fetcher: () => new Promise((resolve) => responses.push(resolve)),
  });
  client.token = 'fixture-token';
  client.expiresAt = Date.now() + 60000;
  const old = client.request('/api/ledger');
  client.expiresAt = 0;
  await assert.rejects(client.request('/api/ledger'), { status: 401 });
  assert.equal(responses.length, 1);
  assert.equal(client.inFlightReads.size, 0);
  responses[0](Response.json({ items: [] }));
  await assert.rejects(old, { status: 401 });
  client.token = 'next-fixture-token';
  client.expiresAt = Date.now() + 60000;
  const pending = client.request('/api/ledger');
  const logout = client.logout();
  responses[2](Response.json({ ok: true }));
  await logout;
  assert.equal(client.inFlightReads.size, 0);
  responses[1](Response.json({ items: [] }));
  await assert.rejects(pending, { status: 401 });
});

test('reads from a previous token cannot clear a new token or return previous-account data', async () => {
  const responses = [];
  const { client } = harness({
    fetcher: () => new Promise((resolve) => responses.push(resolve)),
  });
  client.token = 'old-fixture-token';
  client.expiresAt = Date.now() + 60000;
  const old = client.request('/api/me');
  client.token = 'new-fixture-token';
  const current = client.request('/api/me');
  assert.equal(responses.length, 2);
  responses[0](Response.json({ error: { code: 'AUTH_EXPIRED' } }, { status: 401 }));
  await assert.rejects(old, { status: 401 });
  assert.equal(client.token, 'new-fixture-token');
  responses[1](Response.json({ user: { id: 'new-user' } }));
  assert.equal((await current).user.id, 'new-user');
  const pending = client.request('/api/ledger');
  client.token = '';
  responses[2](Response.json({ items: [{ id: 'old-account-record' }] }));
  await assert.rejects(pending, { status: 401 });
});

test('expired concurrent reads renew once without navigation or serializing renewal credentials', async () => {
  const calls = [];
  let finish;
  const { client, memory, navigations } = harness({
    fetcher: (url, init) => {
      calls.push({ url, ...init });
      if (url.endsWith('/auth/refresh')) return new Promise((resolve) => { finish = resolve; });
      return Promise.resolve(Response.json({ items: [] }));
    },
  });
  client.token = 'a'.repeat(43);
  client.refreshToken = 'r'.repeat(43);
  client.expiresAt = Date.now() - 1;
  client.draft('activity', { value: 'preserved' });
  const first = client.request('/api/settings');
  const second = client.request('/api/settings');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers.Authorization, `Bearer ${'r'.repeat(43)}`);
  assert.equal(calls[0].credentials, 'omit');
  finish(Response.json({ accessToken: 'b'.repeat(43), refreshToken: 's'.repeat(43), expiresIn: 300 }));
  assert.deepEqual(await Promise.all([first, second]), [{ items: [] }, { items: [] }]);
  assert.equal(calls.length, 2);
  assert.deepEqual(navigations, []);
  assert.equal(client.refreshToken, 's'.repeat(43));
  assert.equal(client.draft('activity').value, 'preserved');
  for (const serialized of memory.values()) {
    for (const credential of ['a', 'b', 'r', 's']) assert.ok(!serialized.includes(credential.repeat(43)));
  }
});

test('in-flight reads survive same-session rotation but cannot return data after an account switch', async () => {
  const pending = [];
  const { client } = harness({
    fetcher: () => new Promise((resolve) => pending.push(resolve)),
  });
  client.token = 'a'.repeat(43);
  client.refreshToken = 'r'.repeat(43);
  client.expiresAt = Date.now() + 60000;
  const old = client.request('/api/me');
  const renewal = client.refreshAccess();
  pending[1](Response.json({ accessToken: 'b'.repeat(43), refreshToken: 's'.repeat(43), expiresIn: 300 }));
  await renewal;
  pending[0](Response.json({ id: 'same-member' }));
  assert.equal((await old).id, 'same-member');
  const stale = client.request('/api/me');
  client.token = 'other-account-token';
  pending[2](Response.json({ id: 'same-member' }));
  await assert.rejects(stale, { status: 401 });
});

test('an expired old read retries with the already-renewed token without a second renewal', async () => {
  const pending = [];
  const calls = [];
  const { client } = harness({
    fetcher: (url) => {
      calls.push(url);
      return new Promise((resolve) => pending.push(resolve));
    },
  });
  client.token = 'a'.repeat(43);
  client.refreshToken = 'r'.repeat(43);
  client.expiresAt = Date.now() + 60000;
  const read = client.request('/api/me');
  const renewal = client.refreshAccess();
  pending[1](Response.json({ accessToken: 'b'.repeat(43), refreshToken: 's'.repeat(43), expiresIn: 300 }));
  await renewal;
  pending[0](Response.json({ error: { code: 'AUTH_EXPIRED' } }, { status: 401 }));
  await new Promise((resolve) => { setImmediate(resolve); });
  pending[2](Response.json({ id: 'same-member' }));
  assert.equal((await read).id, 'same-member');
  assert.equal(calls.filter((url) => url.endsWith('/auth/refresh')).length, 1);
});

test('renewal network failures preserve credentials for retry while rejected credentials are cleared', async () => {
  let networkFailure = true;
  const { client, navigations } = harness({
    fetcher: async () => {
      if (networkFailure) throw new Error('offline');
      return Response.json({ error: { code: 'AUTH_EXPIRED' } }, { status: 401 });
    },
  });
  client.token = 'a'.repeat(43);
  client.refreshToken = 'r'.repeat(43);
  client.expiresAt = 0;
  await assert.rejects(client.request('/api/me'), { code: 'error' });
  assert.equal(client.refreshToken, 'r'.repeat(43));
  assert.equal(client.refreshing, null);
  networkFailure = false;
  await assert.rejects(client.request('/api/me'), { status: 401 });
  assert.equal(client.token, '');
  assert.equal(client.refreshToken, '');
  assert.deepEqual(navigations, []);
});

test('late renewal responses cannot resurrect a cleared or switched session', async () => {
  let finish;
  const { client } = harness({
    fetcher: () => new Promise((resolve) => { finish = resolve; }),
  });
  client.token = 'a'.repeat(43);
  client.refreshToken = 'r'.repeat(43);
  const renewal = client.refreshAccess();
  client.resetForGuildChange();
  finish(Response.json({ accessToken: 'b'.repeat(43), refreshToken: 's'.repeat(43), expiresIn: 300 }));
  await assert.rejects(renewal, { status: 401 });
  assert.equal(client.token, '');
  assert.equal(client.refreshToken, '');
});

test('a late renewal response cannot restore credentials after logout completes', async () => {
  let finish;
  const { client } = harness({
    fetcher: (url) => {
      if (url.endsWith('/auth/refresh')) return new Promise((resolve) => { finish = resolve; });
      return Promise.resolve(Response.json({ ok: true }));
    },
  });
  client.token = 'a'.repeat(43);
  client.refreshToken = 'r'.repeat(43);
  client.expiresAt = Date.now() + 60000;
  const renewal = client.refreshAccess();
  await client.logout();
  finish(Response.json({ accessToken: 'b'.repeat(43), refreshToken: 's'.repeat(43), expiresIn: 300 }));
  await assert.rejects(renewal, { status: 401 });
  assert.equal(client.token, '');
  assert.equal(client.refreshToken, '');
  assert.equal(client.state.suppressRestore, true);
});

test('writes renew before sending but are never automatically replayed on an authentication failure', async () => {
  const calls = [];
  const { client } = harness({
    fetcher: async (url) => {
      calls.push(url);
      if (url.endsWith('/auth/refresh')) return Response.json({
        accessToken: 'b'.repeat(43), refreshToken: 's'.repeat(43), expiresIn: 300,
      });
      return Response.json({ error: { code: 'AUTH_EXPIRED' } }, { status: 401 });
    },
  });
  client.token = 'a'.repeat(43);
  client.refreshToken = 'r'.repeat(43);
  client.expiresAt = 0;
  await assert.rejects(client.request('/api/gifts', { method: 'POST', body: { amount: 10 } }), { status: 401 });
  assert.deepEqual(calls.map((url) => new URL(url).pathname), ['/auth/refresh', '/api/gifts']);
});

test('mutations do not share requests and invalidate older in-flight read entries', async () => {
  const responses = [];
  const { client } = harness({
    fetcher: () => new Promise((resolve) => responses.push(resolve)),
  });
  client.token = 'fixture-token';
  client.expiresAt = Date.now() + 60000;
  const old = client.request('/api/ledger');
  const firstWrite = client.request('/api/gifts', { method: 'POST', body: { amount: 1 } });
  const secondWrite = client.request('/api/gifts', { method: 'POST', body: { amount: 1 } });
  assert.equal(responses.length, 3);
  responses[1](Response.json({ ok: true }));
  responses[2](Response.json({ ok: true }));
  await Promise.all([firstWrite, secondWrite]);
  const current = client.request('/api/ledger');
  assert.equal(responses.length, 4);
  responses[0](Response.json({ items: [{ id: 1 }] }));
  responses[3](Response.json({ items: [{ id: 2 }] }));
  assert.equal((await old).items[0].id, 1);
  assert.equal((await current).items[0].id, 2);
});

test('versioned settings and nickname sync preserve exact unkeyed request shapes', async () => {
  const { client, requests } = harness();
  client.token = 'fixture-token';
  client.expiresAt = Date.now() + 60000;
  for (const [id, path, body, method] of [
    ['setting:attendance', '/api/settings/attendance', { version: 0, patch: { rewardXp: 750 } }, 'PUT'],
    ['jobs:sync', '/api/jobs/sync', {}, 'POST'],
  ]) {
    const record = client.prepare(id, path, body, method, { keyed: false });
    assert.deepEqual(record.body, body);
    assert.equal(client.prepare(id, path, body, method, { keyed: false }), record);
    await client.submit(id);
    assert.deepEqual(JSON.parse(requests.at(-1).body), body);
  }
});

test('PKCE uses independent random verifier and attempt with SHA256 base64url', async () => {
  const proof = await makeProof();
  assert.match(proof.verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.match(proof.attempt, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(proof.attempt, proof.verifier);
  assert.equal(proof.challenge, createHash('sha256').update(proof.verifier).digest('base64url'));
});

test('top-level restore has an exact queryless/hashless return URL and is bounded', async () => {
  const { client, navigations } = harness();
  assert.equal(await client.startLogin(true), true);
  const url = new URL(navigations[0]);
  assert.equal(url.origin, 'https://api.example.test');
  assert.equal(url.pathname, '/auth/start');
  assert.equal(url.searchParams.get('return_to'), 'https://site.example.test/');
  assert.equal(url.searchParams.get('restore'), '1');
  assert.equal(url.searchParams.get('attempt'), client.state.auth.attempt);
  assert.equal(await client.startLogin(true), false);
  assert.equal(navigations.length, 1);
});

test('login and restoration reject the removed dashboard path before navigation or saving a proof', async () => {
  for (const path of ['/dashboard', '/dashboard/', '/other']) {
    for (const restore of [false, true]) {
      const { client, navigations, memory } = harness({
        location: { href: `https://site.example.test${path}`, hash: '' },
      });
      await assert.rejects(client.startLogin(restore), { code: 'configInvalid' });
      assert.equal(navigations.length, 0);
      assert.equal(client.state.auth, undefined);
      assert.equal(memory.size, 0);
    }
  }
});

test('explicit login returns to the root while preserving the hash route locally', async () => {
  const { client, navigations } = harness();
  await client.startLogin(false);
  const url = new URL(navigations[0]);
  assert.equal(url.searchParams.get('return_to'), 'https://site.example.test/');
  assert.equal(url.searchParams.has('restore'), false);
  assert.equal(client.state.returnHash, '#/admin/attendance');
});

test('login without a route lands on personal history and explicit shop links keep their destination', async () => {
  for (const [hash, expected] of [['', 'me'], ['#/shop', 'shop']]) {
    const { client } = harness({
      location: { href: `https://site.example.test/${hash}`, hash },
      fetcher: async () => Response.json({ accessToken: 'test-token', expiresIn: 300 }),
    });
    await client.startLogin();
    captureAuthCallback({ href: 'https://site.example.test/?offrecord_code=test-code' }, {
      state: null, replaceState: () => {},
    });
    const result = await client.initialize();
    assert.equal(result.hash, hash);
    assert.equal(routeFor(result.hash)[0], expected);
  }
});

test('completed session restoration permits an immediate page reload without a login click', async () => {
  const h = harness({
    fetcher: async (url) => Response.json(new URL(url).pathname === '/auth/exchange'
      ? { accessToken: 'restored-memory-token', expiresIn: 300 }
      : { user: { id: '123456789012345678' } }),
  });
  await h.client.startLogin(true);
  captureAuthCallback({ href: 'https://site.example.test/?offrecord_code=restore-code' }, {
    state: null, replaceState: () => {},
  });
  await h.client.initialize();
  await Dashboard.prototype.loadMember.call({
    client: h.client, navigation: () => {}, applyProfileTheme: () => {},
  });
  const reloaded = harness({ storage: h.storage });
  assert.deepEqual(await reloaded.client.initialize(), { redirecting: true });
  assert.equal(reloaded.navigations.length, 1);
  assert.equal(new URL(reloaded.navigations[0]).searchParams.get('restore'), '1');
  assert.equal([...h.memory.values()].join('').includes('restored-memory-token'), false);
});

test('exchanging a code without a successful protected identity check does not reset the restore guard', async () => {
  const h = harness({
    fetcher: async (url) => new URL(url).pathname === '/auth/exchange'
      ? Response.json({ accessToken: 'unconfirmed-token', expiresIn: 300 })
      : Response.json({ error: { code: 'AUTH_EXPIRED' } }, { status: 401 }),
  });
  await h.client.startLogin(true);
  captureAuthCallback({ href: 'https://site.example.test/?offrecord_code=unconfirmed-code' }, {
    state: null, replaceState: () => {},
  });
  await h.client.initialize();
  const pending = harness({ storage: h.storage });
  assert.deepEqual(await pending.client.initialize(), { redirecting: false });
  assert.equal(pending.navigations.length, 0);
  await assert.rejects(
    Dashboard.prototype.loadMember.call({ client: h.client, navigation: () => {} }),
    { status: 401 },
  );
  const failed = harness({ storage: h.storage });
  assert.deepEqual(await failed.client.initialize(), { redirecting: false });
  assert.equal(failed.navigations.length, 0);
});

test('automatic restoration shows a visible loading state before and during navigation', async () => {
  let complete;
  const root = { hidden: false };
  const app = {
    root,
    client: { initialize: () => new Promise((resolve) => { complete = resolve; }), token: '' },
    content: { setAttribute() {} },
    shell: () => {},
    login: () => { throw new Error('Login must not render during automatic restoration.'); },
  };
  const initializing = Dashboard.prototype.initialize.call(app);
  assert.equal(root.hidden, false);
  assert.equal(app.content.textContent, t('sessionLoading'));
  complete({ redirecting: true });
  await initializing;
  assert.equal(root.hidden, false);
  assert.equal(app.authNavigating, true);
});

test('initialization reveals login, expiry, configuration and error screens instead of leaving them blank', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = { addEventListener: () => {} };
  try {
    for (const scenario of [
      { result: { redirecting: false }, expected: [['login', undefined]] },
      { result: { error: 'sessionExpired' }, expected: [['login', 'sessionExpired']] },
      { result: { setup: true }, expected: [['setup']] },
      { failure: new Error('storage unavailable'), expected: [['error', 'storage unavailable']] },
    ]) {
      const root = { hidden: false };
      const calls = [];
      await Dashboard.prototype.initialize.call({
        root,
        client: {
          initialize: async () => {
            assert.equal(root.hidden, false);
            if (scenario.failure) throw scenario.failure;
            return scenario.result;
          },
          token: '',
        },
        shell: () => {},
        content: { setAttribute() {} },
        watchBotStatus() {},
        setup: () => calls.push(['setup']),
        login: (error) => calls.push(['login', error]),
        error: (error) => calls.push(['error', error.message]),
        sessionError: (error) => calls.push(['error', error.message]),
      });
      assert.equal(root.hidden, false);
      assert.deepEqual(calls, scenario.expected);
    }
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('restored member data loads behind a visible state and the completed view receives focus', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = { addEventListener: () => {} };
  try {
    const root = { hidden: false };
    let finishRender;
    let rendering;
    const renderStarted = new Promise((resolve) => { rendering = resolve; });
    let focused = false;
    const app = {
      root,
      client: { initialize: async () => ({}), token: 'fixture-token' },
      shell: () => {},
      watchBotStatus() {},
      loadMember: async () => {
        assert.equal(root.hidden, false);
        app.me = { user: { id: '123456789012345678' } };
      },
      loadSession: () => Dashboard.prototype.loadSession.call(app),
      render: () => {
        assert.equal(root.hidden, false);
        rendering();
        return new Promise((resolve) => { finishRender = resolve; });
      },
      content: {
        setAttribute() {},
        focus: (options) => {
          assert.equal(root.hidden, false);
          assert.deepEqual(options, { preventScroll: true });
          focused = true;
        },
      },
    };
    const initializing = Dashboard.prototype.initialize.call(app);
    await renderStarted;
    assert.equal(root.hidden, false);
    assert.equal(focused, false);
    finishRender();
    await initializing;
    assert.equal(root.hidden, false);
    assert.equal(focused, true);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('a pending logout cannot have its automatic-restore suppression cleared by a late identity response', async () => {
  let rejectLogout;
  const h = harness({
    fetcher: () => new Promise((resolve, reject) => { rejectLogout = reject; }),
  });
  h.client.token = 'logout-memory-token';
  h.client.expiresAt = Date.now() + 300000;
  h.client.state.lastRestore = Date.now();
  const logout = h.client.logout();
  h.client.confirmSession();
  assert.equal(h.client.state.suppressRestore, true);
  rejectLogout(new Error('offline'));
  await assert.rejects(logout);
  const reloaded = harness({ storage: h.storage });
  assert.deepEqual(await reloaded.client.initialize(), { redirecting: false });
  assert.equal(reloaded.navigations.length, 0);
});

test('callback code is removed before exchange and access token stays in memory only', async () => {
  const h = harness();
  await h.client.startLogin();
  const savedProof = { ...h.client.state.auth };
  const calls = [];
  captureAuthCallback({ href: 'https://site.example.test/?offrecord_code=one-use&keep=1#/shop' }, {
    state: null,
    replaceState: (state, title, url) => calls.push(['replace', url]),
  });
  h.client.fetcher = async (url, init) => {
    calls.push(['fetch', url]);
    assert.equal(init.credentials, 'omit');
    assert.equal(init.headers.Authorization, undefined);
    assert.deepEqual(JSON.parse(init.body), {
      code: 'one-use', verifier: savedProof.verifier, attempt: savedProof.attempt,
    });
    return Response.json({ accessToken: 'memory-only-token', expiresIn: 300 });
  };
  await h.client.initialize();
  assert.equal(calls[0][0], 'replace');
  assert.equal(calls[0][1], '/?keep=1#/shop');
  assert.equal(h.client.token, 'memory-only-token');
  assert.equal(h.client.state.auth, undefined);
  assert.equal([...h.memory.values()].join('').includes('memory-only-token'), false);
});

test('general requests omit cookies and include Bearer; expired requests never fetch', async () => {
  const h = harness();
  h.client.token = 'in-memory';
  h.client.expiresAt = Date.now() + 300000;
  await h.client.request('/api/me');
  assert.equal(h.requests[0].credentials, 'omit');
  assert.equal(h.requests[0].headers.Authorization, 'Bearer in-memory');
  h.client.expiresAt = 0;
  await assert.rejects(() => h.client.request('/api/me'), { status: 401 });
  assert.equal(h.requests.length, 1);
  await assert.rejects(() => h.client.request('//other.test/api'), { code: 'configInvalid' });
});

test('idempotency keys and complete request bodies survive login, reload and explicit retry', async () => {
  const h = harness();
  const body = { productId: '1', version: 7 };
  const summary = { title: '보라빛 기록', roleName: '보라빛 역할', priceXp: 100 };
  const original = h.client.prepare('purchase:1', '/api/purchases', body, 'POST', { summary });
  summary.title = '변경된 상품';
  summary.priceXp = 500;
  assert.deepEqual(original.summary, { title: '보라빛 기록', roleName: '보라빛 역할', priceXp: 100 });
  h.client.draft('setting:attendance', { version: 1, value: { rewardXp: 750 } });
  await h.client.startLogin(true);
  const second = harness({ storage: h.storage });
  assert.deepEqual(second.client.state.requests['purchase:1'], original);
  assert.equal(second.client.draft('setting:attendance').value.rewardXp, 750);
  assert.deepEqual(second.client.prepare('purchase:1', '/api/purchases', body, 'POST', { summary }), original);
  assert.throws(() => second.client.prepare('purchase:1', '/api/purchases', { ...body, version: 8 }), { code: 'pendingConflict' });
  await assert.rejects(() => second.client.submit('purchase:1'), { status: 401 });
  assert.deepEqual(second.client.state.requests['purchase:1'], original);
  assert.equal(second.requests.length, 0);
  second.client.token = 'valid-memory-token';
  second.client.expiresAt = Date.now() + 300000;
  await second.client.submit('purchase:1');
  assert.equal(second.requests[0].body, JSON.stringify(original.body));
  assert.deepEqual(JSON.parse(second.requests[0].body), { ...body, key: original.body.key });
  assert.equal(second.client.state.requests['purchase:1'], undefined);
});

test('explicit logout suppresses automatic restoration, including failed revocation', async () => {
  const h = harness({ fetcher: async () => { throw new Error('offline'); } });
  h.client.token = 'valid';
  h.client.expiresAt = Date.now() + 300000;
  await assert.rejects(() => h.client.logout());
  assert.equal(h.client.token, '');
  assert.equal(await h.client.startLogin(true), false);
  assert.equal(h.navigations.length, 0);
  await h.client.startLogin(false);
  assert.equal(h.navigations.length, 1);
});

test('missing configuration never makes API or site-relative requests', async () => {
  const h = harness({ origin: '' });
  assert.deepEqual(await h.client.initialize(), { setup: true });
  await assert.rejects(() => h.client.request('/api/me'), { code: 'setupHelp' });
  assert.equal(h.requests.length, 0);
  assert.equal(h.navigations.length, 0);
});

test('server errors preserve status, Korean message and Retry-After without auto retry', async () => {
  const h = harness({
    fetcher: async () => Response.json({ error: { code: 'RATE_LIMITED', message: '잠시 후 다시 시도해 주세요.' } }, {
      status: 429, headers: { 'Retry-After': '12' },
    }),
  });
  h.client.token = 'valid';
  h.client.expiresAt = Date.now() + 300000;
  await assert.rejects(() => h.client.request('/api/me'), {
    status: 429, retryAfter: '12', message: '잠시 후 다시 시도해 주세요.',
  });
});

test('unsafe storage prevents redirect and oversized requests never dispatch', async () => {
  const h = harness({ storage: { getItem: () => '', setItem: () => { throw new Error('blocked'); } } });
  await assert.rejects(() => h.client.startLogin(), { code: 'storageFailed' });
  assert.equal(h.navigations.length, 0);
  assert.throws(() => h.client.prepare('large', '/api/products', { product: { description: '가'.repeat(12000) } }), { status: 413 });
});

test('head sanitizes login landing synchronously before AEM/RUM and sets no-referrer', async () => {
  const head = await readFile(new URL('../head.html', import.meta.url), 'utf8');
  const inline = head.match(/<script nonce="aem">([\s\S]*?)<\/script>/);
  assert.ok(inline);
  assert.ok(head.indexOf(inline[0]) < head.indexOf('src="/scripts/aem.js"'));
  assert.ok(head.indexOf('name="referrer" content="no-referrer"') < head.indexOf('<script'));
  const fakeWindow = {
    location: { href: 'https://site.test/?offrecord_code=secret&offrecord_error=denied&keep=1#/me' },
    history: { state: null, replaceState: (state, title, url) => { fakeWindow.location.href = `https://site.test${url}`; } },
  };
  runInNewContext(inline[1], { window: fakeWindow, URL });
  assert.equal(fakeWindow.location.href, 'https://site.test/?keep=1#/me');
  assert.equal(fakeWindow.offRecordAuthLanding.code, 'secret');
  const h = harness();
  globalThis.window = fakeWindow;
  captureAuthCallback(fakeWindow.location, fakeWindow.history);
  assert.equal(fakeWindow.offRecordAuthLanding, undefined);
  delete globalThis.window;
  assert.deepEqual(await h.client.initialize(), { error: 'loginFailed' });
});

test('drafts and pending requests are separated when a different Discord account logs in', () => {
  const { client } = harness();
  client.bindActor('user-a');
  client.draft('gift:send', { amount: 100 });
  const original = client.prepare('gift:send', '/api/gifts', { userId: 'target', amount: 100 });
  client.bindActor('user-b');
  assert.equal(client.draft('gift:send'), undefined);
  assert.deepEqual(client.state.requests, {});
  client.bindActor('user-a');
  assert.equal(client.draft('gift:send').amount, 100);
  assert.deepEqual(client.state.requests['gift:send'], original);
});

test('preparing a mutation takes an immutable snapshot, not references to a live form model', () => {
  const { client } = harness();
  const body = { product: { title: '확인한 타이틀', priceXp: 100 }, version: 1 };
  const record = client.prepare('product:1', '/api/products/1', body, 'PUT');
  body.product.title = '나중에 수정한 타이틀';
  body.product.priceXp = 200;
  assert.equal(record.body.product.title, '확인한 타이틀');
  assert.equal(record.body.product.priceXp, 100);
});

test('simultaneous expired requests start only one browser-bound restore attempt', async () => {
  const { client, navigations } = harness();
  await Promise.all([client.startLogin(true), client.startLogin(true), client.startLogin(true)]);
  assert.equal(navigations.length, 1);
  const url = new URL(navigations[0]);
  assert.equal(url.searchParams.get('attempt'), client.state.auth.attempt);
});

test('later expiry notifications cannot show login after automatic navigation has already started', async () => {
  const { client, navigations } = harness();
  const states = [];
  const app = {
    client,
    restoring: () => states.push('restoring'),
    login: (key) => states.push(`login:${key}`),
    error: (error) => { throw error; },
  };
  await Dashboard.prototype.signIn.call(app, true);
  await Dashboard.prototype.signIn.call(app, true);
  await Dashboard.prototype.signIn.call(app, true);
  assert.equal(navigations.length, 1);
  assert.deepEqual(states, ['restoring']);
});

test('a protected bootstrap failure restores the session without briefly exposing a login screen', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = { addEventListener() {} };
  let complete;
  let started;
  const restoringStarted = new Promise((resolve) => { started = resolve; });
  const states = [];
  const app = {
    root: { hidden: false },
    client: {
      initialize: async () => ({}), token: 'fixture-token',
      startLogin: () => {
        started();
        return new Promise((resolve) => { complete = resolve; });
      },
    },
    shell() {},
    content: { setAttribute() {} },
    loadMember: async () => { throw Object.assign(new Error('expired'), { status: 401 }); },
    loadSession: () => Dashboard.prototype.loadSession.call(app),
    signIn: (restore) => Dashboard.prototype.signIn.call(app, restore),
    restoring: () => states.push('restoring'),
    login: () => states.push('login'),
    error: () => { app.signIn(true); },
  };
  const initializing = Dashboard.prototype.initialize.call(app);
  try {
    await restoringStarted;
    assert.deepEqual(states, ['restoring']);
    assert.equal(app.root.hidden, false);
  } finally {
    complete(true);
    await initializing;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test('route changes do not restart reads or replace the UI during session restoration', async () => {
  const app = {
    me: { user: { id: '123456789012345678' } }, authNavigating: true,
    navigation: () => { throw new Error('Navigation must wait for restoration'); },
  };
  await Dashboard.prototype.render.call(app);
});

test('temporary identity failures preserve the authenticated state and retry verification without showing login', async () => {
  const previousWindow = globalThis.window;
  globalThis.window = { addEventListener() {} };
  const member = { user: { id: '123456789012345678' } };
  const states = [];
  let retry;
  let failing = true;
  const app = {
    me: member, root: { hidden: false },
    client: { initialize: async () => ({}), token: 'fixture-token' },
    shell() {},
    watchBotStatus() {},
    loadSession: () => Dashboard.prototype.loadSession.call(app),
    loadMember: async () => {
      if (failing) throw Object.assign(new Error('temporary outage'), { status: 503 });
    },
    render: async () => states.push('ready'),
    sessionError: (error, next) => { states.push(error.status); retry = next; },
    login: () => states.push('login'),
    content: { focus() {}, setAttribute() {} },
  };
  try {
    await Dashboard.prototype.initialize.call(app);
    assert.deepEqual(states, [503]);
    assert.equal(app.root.hidden, false);
    assert.equal(app.me, member);
    failing = false;
    await retry();
    assert.deepEqual(states, [503, 'ready']);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

class AuthNode {
  constructor(tag) {
    this.tagName = tag?.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.hidden = false;
  }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(' '); }
  get childNodes() { return this.children; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.text = undefined; this.children = children; }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  focus() {}
}

async function withAuthDom(callback) {
  const saved = { document: globalThis.document, Node: globalThis.Node, window: globalThis.window };
  globalThis.Node = AuthNode;
  globalThis.document = {
    createElement: (tag) => new AuthNode(tag),
    createTextNode: (value) => Object.assign(new AuthNode(), { textContent: String(value) }),
  };
  globalThis.window = { location: { hash: '#/shop' } };
  try { await callback(); } finally {
    Object.entries(saved).forEach(([key, value]) => {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    });
  }
}

const authApp = (client) => {
  const app = new Dashboard(new AuthNode('div'), client);
  app.content = new AuthNode('main');
  app.notice = new AuthNode('div');
  app.navigation = () => {};
  app.renderPending = () => {};
  return app;
};

test('restoration silently preserves the current view, identity and drafts while coalescing unauthorized responses', async () => {
  await withAuthDom(async () => {
    let attempts = 0;
    const drafts = { 'product:1': { value: { title: '미저장' } } };
    const client = {
      state: { drafts, requests: {} },
      startLogin: async () => { attempts += 1; return true; },
    };
    const app = authApp(client);
    const member = { user: { id: '123456789012345678' } };
    const currentView = Object.assign(new AuthNode('section'), { textContent: '기존 상품' });
    app.content.append(currentView);
    app.me = member;
    app.dirtyForms.add('product:1');
    app.error({ status: 401, message: t('sessionExpired') });
    await Promise.resolve();
    app.error({ status: 401, message: t('sessionExpired') });
    assert.equal(attempts, 1);
    assert.equal(app.me, member);
    assert.equal(app.dirty, true);
    assert.equal(client.state.drafts, drafts);
    assert.equal(app.authNavigating, true);
    assert.equal(app.root.hidden, false);
    assert.equal(app.content.attributes['aria-busy'], 'true');
    assert.equal(app.content.children[0], currentView);
    assert.equal(app.content.textContent, '기존 상품');
    assert.equal(app.content.inert, true);
    assert.ok(!app.content.textContent.includes(t('login')));
    assert.ok(!app.notice.textContent.includes(t('sessionExpired')));
  });
});

test('a refused restore still shows the genuine expired-session login UI and clears the busy state', async () => {
  await withAuthDom(async () => {
    const app = authApp({ startLogin: async () => false });
    app.applyProfileTheme = () => {};
    app.me = { user: { id: '123456789012345678' } };
    await app.signIn(true);
    assert.equal(app.authNavigating, false);
    assert.equal(app.me, null);
    assert.equal(app.content.attributes['aria-busy'], 'false');
    assert.equal(app.content.inert, false);
    assert.equal(app.pendingView, null);
    assert.ok(app.content.textContent.includes(t('sessionExpired')));
    assert.ok(app.content.textContent.includes(t('login')));
  });
});

test('failed restoration displays an explicit retryable error rather than login or a stuck checking state', async () => {
  await withAuthDom(async () => {
    let failing = true;
    const app = authApp({ startLogin: async () => {
      if (failing) throw Object.assign(new Error('일시적인 오류'), { status: 503 });
      return true;
    } });
    await app.signIn(true);
    assert.equal(app.authNavigating, false);
    assert.equal(app.content.attributes['aria-busy'], 'false');
    assert.equal(app.content.inert, false);
    assert.ok(app.notice.textContent.includes('일시적인 오류'));
    assert.ok(!app.content.textContent.includes(t('login')));
    const retry = app.content.children[0].children.find((node) => node.tagName === 'BUTTON');
    failing = false;
    await retry.listeners.click();
    assert.equal(app.authNavigating, true);
    assert.equal(app.content.attributes['aria-busy'], 'true');
    assert.equal(app.content.inert, true);
    assert.ok(app.content.textContent.includes(t('error')));
  });
});

test('a late page response cannot replace the silently preserved view or mark it idle', async () => {
  await withAuthDom(async () => {
    const app = authApp({ startLogin: async () => true });
    app.me = { user: { id: '123456789012345678' }, permissions: [] };
    const currentView = Object.assign(new AuthNode('section'), { textContent: '기존 상품' });
    app.content.append(currentView);
    let complete;
    let started;
    const pending = new Promise((resolve) => { started = resolve; });
    app.shop = () => {
      started();
      return new Promise((resolve) => { complete = resolve; });
    };
    const rendering = app.render();
    await pending;
    await app.signIn(true);
    complete(Object.assign(new AuthNode('section'), { textContent: '이전 페이지' }));
    await rendering;
    assert.equal(app.content.children[0], currentView);
    assert.equal(app.content.textContent, '기존 상품');
    assert.equal(app.content.inert, true);
    assert.ok(!app.content.textContent.includes('이전 페이지'));
    assert.equal(app.content.attributes['aria-busy'], 'true');
  });
});

test('overlapping page loads preserve the last complete view rather than an intermediate loading message', async () => {
  await withAuthDom(async () => {
    const app = authApp({ startLogin: async () => true });
    app.me = { user: { id: '123456789012345678' }, permissions: [] };
    const currentView = Object.assign(new AuthNode('section'), { textContent: '기존 상품' });
    app.content.append(currentView);
    let complete;
    app.shop = () => new Promise((resolve) => { complete = resolve; });
    app.rankings = async () => { throw Object.assign(new Error('expired'), { status: 401 }); };
    const oldRequest = app.render();
    window.location.hash = '#/ranking';
    await app.render();
    complete(new AuthNode('section'));
    await oldRequest;
    assert.equal(app.content.children[0], currentView);
    assert.equal(app.content.textContent, '기존 상품');
    assert.equal(app.pendingView, null);
    assert.equal(app.content.inert, true);
  });
});

test('new-product retry compares the actual JSON body, including omitted optional version', () => {
  const { client } = harness();
  const body = { product: { title: '새 상품', priceXp: 100 }, version: undefined };
  const original = client.prepare('product:new', '/api/products', body);
  assert.equal(original.body.version, undefined);
  assert.deepEqual(client.prepare('product:new', '/api/products', body), original);
});

test('member receipts and purchase conflicts hide diagnostics without changing admin views', async () => {
  const previousDocument = globalThis.document;
  const previousNode = globalThis.Node;
  const previousWindow = globalThis.window;
  class TestNode {
    constructor() {
      this.children = [];
      this.value = '';
    }

    set textContent(value) { this.value = String(value); }
    get textContent() { return this.value + this.children.map((child) => child.textContent).join(' '); }
    get childNodes() { return this.children; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.value = ''; this.children = children; }
    setAttribute() {}
    addEventListener() {}
    focus() {}
  }
  globalThis.Node = TestNode;
  globalThis.document = {
    createElement: () => new TestNode(),
    createTextNode: (value) => {
      const node = new TestNode();
      node.textContent = value;
      return node;
    },
  };
  try {
    const order = {
      id: 42, userId: '123456789012345678', product: { title: '보라빛 기록', version: 7 },
      amountXp: 100, state: 'completed', errorCode: 'RAW_DIAGNOSTIC',
      details: { version: 7, key: 'internal-request-key' },
    };
    const app = new Dashboard(new TestNode(), { request: async () => ({ items: [order] }) });
    for (const owner of [false, true]) {
      app.me = { owner, permissions: [] };
      const receipt = (await app.records('/api/orders', 'purchaseHistory')).textContent;
      assert.match(receipt, /주문 번호 42/);
      assert.match(receipt, /상품 보라빛 기록/);
      assert.match(receipt, /필요 경험치 100 xp/);
      assert.match(receipt, /상태 구매 완료/);
      assert.doesNotMatch(receipt, /식별자|RAW_DIAGNOSTIC|version|internal-request-key|123456789012345678/);
    }
    order.state = 'constructor';
    assert.match((await app.records('/api/orders', 'purchaseHistory')).textContent, /상태 확인 필요/);
    order.state = 'completed';
    app.me = { owner: true };
    const admin = (await app.records('/api/orders?manage=true', 'orders', true)).textContent;
    assert.match(admin, /RAW_DIAGNOSTIC/);
    assert.match(admin, /internal-request-key/);
    app.notice = new TestNode();
    app.renderPending = () => {};
    const conflict = { code: 'PRODUCT_CHANGED', status: 409, message: '상품 조건이 변경됐어요.' };
    app.error(conflict, '/api/purchases');
    assert.equal(app.notice.textContent, conflict.message);
    app.error(conflict, '/api/settings/attendance');
    assert.match(app.notice.textContent, /다른 관리자가 먼저 변경했어요/);
    assert.match(app.notice.textContent, /상품 조건이 변경됐어요/);
    globalThis.window = { location: { hash: '#/shop' } };
    app.currentRoute = 'shop';
    app.navigation = () => {};
    app.content = new TestNode();
    let failRead = true;
    const unavailable = { code: 'UNAVAILABLE', status: 503, message: '상점 정보를 불러오지 못했어요.' };
    app.shop = async () => {
      if (failRead) throw unavailable;
      return new TestNode();
    };
    await app.render();
    assert.equal(app.readError, true);
    assert.equal(app.notice.textContent, unavailable.message);
    failRead = false;
    await app.render();
    assert.equal(app.readError, false);
    assert.equal(app.notice.textContent, '');
    app.error(unavailable, '/api/purchases');
    await app.render();
    assert.equal(app.notice.textContent, unavailable.message);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousNode === undefined) delete globalThis.Node;
    else globalThis.Node = previousNode;
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
