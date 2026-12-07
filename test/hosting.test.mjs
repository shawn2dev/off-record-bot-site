import test from 'node:test';
import assert from 'node:assert/strict';
import { OffRecordClient } from '../scripts/off-record-auth.js';
import { Dashboard, storageSize } from '../scripts/off-record-dashboard.js';
import { can, routeFor, adminRolesFromPermissions } from '../scripts/off-record-core.js';
import { t } from '../scripts/off-record-locale.js';

const ID = '12345678-1234-4234-8234-123456789abc';
const BACKUP = 'a'.repeat(32);
function clientWith(fetcher) {
  const saved = new Map();
  const client = new OffRecordClient({
    origin: 'https://api.example.test',
    storage: { getItem: (key) => saved.get(key), setItem: (key, value) => saved.set(key, value) },
    fetcher,
    location: { href: 'https://example.test/dashboard' },
  });
  client.token = 'test-owner-bearer';
  client.expiresAt = Date.now() + 300000;
  return { client, saved };
}

test('hosting cannot be delegated, even by forged permission strings', () => {
  const route = routeFor('#/owner/hosting');
  assert.equal(route[2], 'hosting.manage');
  assert.equal(can({ owner: true }, route[2]), true);
  assert.equal(can({ permissions: ['admin.view', 'hosting.manage'] }, route[2]), false);
  assert.deepEqual(adminRolesFromPermissions({}, { 'hosting.manage': ['role'] }), {});
});

test('authenticated chunk uploads preserve binary bytes, offsets and private browser state', async () => {
  const calls = [];
  const chunks = [];
  const { client, saved } = clientWith(async (url, init) => {
    calls.push({ url, ...init });
    if (init.method === 'PUT') {
      chunks.push(Buffer.from(await init.body.arrayBuffer()));
      return Response.json({ id: ID, state: 'uploading', received: chunks.reduce((sum, chunk) => sum + chunk.length, 0), size: 350 });
    }
    return Response.json(url.endsWith('/validate')
      ? { id: ID, state: 'validating' } : { id: ID, state: 'uploading', received: 0, size: 350 });
  });
  const bytes = Uint8Array.from({ length: 350 }, (_, index) => index % 256);
  const progress = [];
  const result = await client.uploadDatabase(new Blob([bytes]), {
    chunkBytes: 100, maxDatabaseBytes: 1000, onProgress: (job) => progress.push(job.received),
  });
  assert.equal(result.state, 'validating');
  assert.deepEqual(progress, [0, 100, 200, 300, 350]);
  assert.deepEqual(Buffer.concat(chunks), Buffer.from(bytes));
  assert.deepEqual(calls.filter((call) => call.method === 'PUT').map((call) => call.url.split('/').pop()), ['0', '100', '200', '300']);
  calls.forEach((call) => {
    assert.equal(call.headers.Authorization, 'Bearer test-owner-bearer');
    assert.equal(call.credentials, 'omit');
    assert.equal(call.redirect, 'error');
    assert.ok(!call.url.includes('bearer'));
  });
  assert.equal(saved.size, 0);
  assert.deepEqual(client.state, { drafts: {}, requests: {} });
});

test('binary support never relaxes ordinary JSON limits, route validation or login checks', async () => {
  let fetched = 0;
  const { client } = clientWith(async () => { fetched += 1; return Response.json({}); });
  const path = `/api/owner/hosting/uploads/${ID}/0`;
  await assert.rejects(client.request('/api/settings/games', { method: 'PUT', body: new Blob(['x']), raw: true }));
  await assert.rejects(client.request(path, { method: 'PUT', body: new Blob([new Uint8Array(8 * 1024 * 1024 + 1)]), raw: true }));
  await assert.rejects(client.request('/api/settings/games', { method: 'PUT', body: { value: 'x'.repeat(32768) } }), { status: 413 });
  await assert.rejects(client.request('//other.test/file', { download: true }));
  await assert.rejects(client.request('/api/me', { download: true }));
  await assert.rejects(client.uploadDatabase(new Blob(['bad']), { chunkBytes: 100, maxDatabaseBytes: 1000 }));
  client.expiresAt = 0;
  await assert.rejects(client.request(path, { method: 'PUT', body: new Blob(['x']), raw: true }), { status: 401 });
  assert.equal(fetched, 0);
});

test('downloads return independent authenticated blobs, not shared or JSON-cloned results', async () => {
  const calls = [];
  const { client } = clientWith(async (url, init) => {
    calls.push([url, init]);
    return new Response(new Uint8Array([0, 1, 128, 255]), { headers: { 'Content-Type': 'application/vnd.sqlite3' } });
  });
  const path = `/api/owner/hosting/backups/${BACKUP}/download`;
  const blobs = await Promise.all([client.request(path, { download: true }), client.request(path, { download: true })]);
  assert.equal(calls.length, 2);
  assert.ok(blobs[0] instanceof Blob);
  assert.deepEqual(new Uint8Array(await blobs[0].arrayBuffer()), new Uint8Array([0, 1, 128, 255]));
  assert.ok(calls.every(([url, init]) => !url.includes('bearer') && init.headers.Authorization === 'Bearer test-owner-bearer'));
});

test('binary errors revoke expired credentials and old-account responses are rejected', async () => {
  const { client } = clientWith(async () => Response.json({ error: { code: 'AUTH_EXPIRED', message: '다시 로그인해 주세요.' } }, { status: 401 }));
  const path = `/api/owner/hosting/backups/${BACKUP}/download`;
  await assert.rejects(client.request(path, { download: true }), { code: 'AUTH_EXPIRED', status: 401 });
  assert.equal(client.token, '');
  const next = clientWith(async () => {
    next.client.token = 'another-account';
    return new Response('db', { headers: { 'Content-Type': 'application/vnd.sqlite3' } });
  });
  await assert.rejects(next.client.request(path, { download: true }), { status: 401 });
});

test('navigation interrupts chunk uploads before another chunk or validation is sent', async () => {
  const calls = [];
  const { client } = clientWith(async (url) => {
    calls.push(url);
    return Response.json({ id: ID, received: 0, size: 200, state: 'uploading' });
  });
  await assert.rejects(client.uploadDatabase(new Blob([new Uint8Array(200)]), {
    chunkBytes: 100, maxDatabaseBytes: 1000, shouldContinue: () => false,
  }), { code: 'hostingUploadInterrupted' });
  assert.equal(calls.length, 1);
});

class TestNode {
  constructor(tag = '') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.listeners = {};
    this.value = '';
  }
  setAttribute(key, value) { this[key] = String(value); }
  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(''); }
  append(...children) { children.forEach((child) => { child.parentNode = this; this.children.push(child); }); }
  replaceChildren(...children) { this.text = undefined; this.children = []; this.append(...children); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  querySelector(tag) { return descendants(this).find((node) => node.tagName === tag.toUpperCase()); }
  remove() { this.parentNode.children = this.parentNode.children.filter((child) => child !== this); }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
}
const descendants = (node) => [node, ...node.children.flatMap(descendants)];
const select = (node, tag) => descendants(node).filter((child) => child.tagName === tag);
async function withDom(callback) {
  const saved = { document: globalThis.document, Node: globalThis.Node };
  globalThis.Node = TestNode;
  globalThis.document = {
    body: new TestNode('body'),
    createElement: (tag) => new TestNode(tag),
    createTextNode: (value) => Object.assign(new TestNode(), { textContent: String(value) }),
  };
  try { await callback(); } finally { Object.assign(globalThis, saved); }
}
const status = (job = null) => ({
  storage: {
    totalBytes: 48 * 1024 ** 3, usedBytes: 6 * 1024 ** 3,
    freeBytes: 42 * 1024 ** 3, usedPercent: 12.5,
  },
  databaseBytes: 32 * 1024 ** 2,
  chunkBytes: 8 * 1024 ** 2,
  maxDatabaseBytes: 256 * 1024 ** 2,
  items: [{ id: BACKUP, name: 'xp-test.sqlite', createdAt: 1800000000000, sizeBytes: 1000000, kind: 'scheduled' }],
  nextOffset: null, job, lastRestore: { state: 'completed', at: 1800000000000 },
});
const appWith = (job) => {
  const calls = [];
  const errors = [];
  const app = {
    generation: 1, notice: new TestNode(), roles: ['stale'], memberNames: { user: 'stale' },
    client: {
      request: async (path) => { calls.push(path); return status(job); },
      hostingRequest: async (...args) => { calls.push(args); return {}; },
      resetForGuildChange: () => { app.reset = true; },
    },
    login: (message) => { app.loginMessage = message; },
    error: (error) => errors.push(error),
  };
  return { app, calls, errors };
};
const ready = { id: ID, state: 'ready', proof: 'private-preparation-proof', size: 1000, received: 1000, preview: { schemaVersion: 11, members: 573, transactions: 60000 } };

test('hosting renders usage, timestamps, protected download buttons and DB-only safety explanations', async () => {
  await withDom(async () => {
    const { app } = appWith(null);
    const page = await Dashboard.prototype.hostingPage.call(app);
    assert.ok(page.textContent.includes('12.5%'));
    for (const key of ['hostingBackups', 'hostingDownload', 'hostingPrepare', 'hostingPrivateHelp', 'hostingDiskHelp', 'hostingLastCompleted']) {
      assert.ok(page.textContent.includes(t(key)));
    }
    assert.equal(select(page, 'PROGRESS')[0].value, '12.5');
    assert.equal(select(page, 'TIME').length, 1);
    assert.equal(select(page, 'A').length, 0);
    assert.equal(select(page, 'INPUT').find((node) => node.type === 'file').accept, '.sqlite,.db');
  });
});

test('restore requires exact typing, a second confirmation, then clears stale credentials and caches', async () => {
  await withDom(async () => {
    const { app, calls, errors } = appWith(ready);
    const page = await Dashboard.prototype.hostingPage.call(app);
    const form = select(page, 'FORM')[0];
    const input = select(form, 'INPUT')[0];
    input.value = '복구 ';
    await form.listeners.submit({ preventDefault() {} });
    assert.equal(errors.length, 1);
    assert.equal(calls.length, 1);
    input.value = '복구';
    const submitted = form.listeners.submit({ preventDefault() {} });
    const dialog = select(document.body, 'DIALOG')[0];
    assert.ok(dialog.textContent.includes(t('hostingWarning')));
    const confirm = select(dialog, 'BUTTON').find((node) => node.textContent === t('hostingRestore'));
    confirm.listeners.click();
    await submitted;
    assert.deepEqual(calls[1], ['/api/owner/hosting/restore', {
      method: 'POST', body: { id: ID, proof: ready.proof, confirmation: '복구' },
    }]);
    assert.equal(app.reset, true);
    assert.equal(app.roles, null);
    assert.deepEqual(app.memberNames, {});
    assert.equal(app.loginMessage, 'hostingRestoreAccepted');
    assert.ok(!page.textContent.includes(ready.proof));
  });
});

test('cancelling the final confirmation never sends a restore request', async () => {
  await withDom(async () => {
    const { app, calls } = appWith(ready);
    const page = await Dashboard.prototype.hostingPage.call(app);
    const form = select(page, 'FORM')[0];
    select(form, 'INPUT')[0].value = '복구';
    const submitted = form.listeners.submit({ preventDefault() {} });
    const dialog = select(document.body, 'DIALOG')[0];
    select(dialog, 'BUTTON')[0].listeners.click();
    await submitted;
    assert.equal(calls.length, 1);
    assert.equal(app.reset, undefined);
  });
});

test('storage formatting distinguishes byte, MiB and GiB thresholds and refuses invalid metrics', () => {
  assert.equal(storageSize(0), '0 B');
  assert.equal(storageSize(1024), '1 KiB');
  assert.equal(storageSize(32 * 1024 ** 2), '32 MiB');
  assert.equal(storageSize(48 * 1024 ** 3), '48 GiB');
  assert.throws(() => storageSize(NaN));
  assert.throws(() => storageSize(-1));
});
