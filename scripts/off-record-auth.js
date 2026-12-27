import { apiOrigin, APP_PATH } from './off-record-config.js';
import { canonical, requestSize } from './off-record-core.js';
import ApiError from './off-record-error.js';

const STORAGE_KEY = 'offrecord.transient.v1';
let callback;

export function captureAuthCallback(location = window.location, history = window.history) {
  if (typeof window !== 'undefined' && window.offRecordAuthLanding) {
    callback = window.offRecordAuthLanding;
    delete window.offRecordAuthLanding;
    return;
  }
  const url = new URL(location.href);
  if (!url.searchParams.has('offrecord_code') && !url.searchParams.has('offrecord_error')) return;
  callback = {
    code: url.searchParams.get('offrecord_code'),
    error: url.searchParams.get('offrecord_error'),
  };
  url.searchParams.delete('offrecord_code');
  url.searchParams.delete('offrecord_error');
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

export function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomKey() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function makeProof() {
  const verifier = randomKey();
  const attempt = randomKey();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, attempt, challenge: base64url(new Uint8Array(digest)) };
}

export class OffRecordClient {
  constructor({
    origin, storage, fetcher, navigate, location, appPath = APP_PATH,
  } = {}) {
    this.origin = apiOrigin(origin);
    this.storage = storage || window.sessionStorage;
    this.fetcher = fetcher || window.fetch.bind(window);
    this.navigate = navigate || ((url) => window.location.assign(url));
    this.location = location || window.location;
    this.appPath = appPath;
    this.token = '';
    this.expiresAt = 0;
    this.refreshToken = '';
    this.refreshing = null;
    this.authGeneration = 0;
    this.activeCredentials = new Set();
    this.inFlightReads = new Map();
    this.state = { drafts: {}, requests: {} };
    try {
      const saved = JSON.parse(this.storage.getItem(STORAGE_KEY) || '{}');
      if (saved && typeof saved === 'object') {
        this.state = { ...this.state, ...saved };
        this.state.drafts ||= {};
        this.state.requests ||= {};
      }
    } catch { /* Corrupt or unavailable storage must not break the login screen. */ }
  }

  persist() {
    // Tokens are deliberately separate from this serializable state.
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      throw new ApiError('storageFailed');
    }
  }

  draft(id, value) {
    if (value === undefined) return this.state.drafts[id];
    this.state.drafts[id] = value;
    try { this.persist(); } finally { this.onDraftChange?.(); }
    return value;
  }

  clearDraft(id) {
    delete this.state.drafts[id];
    try { this.persist(); } finally { this.onDraftChange?.(); }
  }

  hasDrafts() {
    return Object.keys(this.state.drafts).length > 0;
  }

  clearDrafts() {
    const previous = this.state.drafts;
    this.state.drafts = {};
    try {
      this.persist();
    } catch (error) {
      this.state.drafts = previous;
      throw error;
    }
    this.onDraftChange?.();
  }

  confirmSession() {
    if (!this.token || Date.now() >= this.expiresAt) {
      throw new ApiError('sessionExpired', '', 401);
    }
    if (this.state.suppressRestore || !this.state.lastRestore) return;
    this.state.lastRestore = 0;
    this.persist();
  }

  bindActor(userId, guildId, dataEpoch = null) {
    if (dataEpoch !== null && (typeof dataEpoch !== 'string' || !/^[a-f0-9]{64}$/.test(dataEpoch))) throw new ApiError('invalid');
    const changedGuild = guildId && this.state.guildId !== guildId;
    const changedEpoch = (this.state.dataEpoch ?? null) !== dataEpoch;
    if (changedGuild || changedEpoch) {
      this.state.drafts = {};
      this.state.requests = {};
      this.state.accounts = {};
      delete this.state.actorId;
    }
    if (changedEpoch || dataEpoch !== null) {
      this.state.dataEpoch = dataEpoch;
      this.persist();
    }
    if (guildId && this.state.guildId !== guildId) {
      this.state.guildId = guildId;
      this.persist();
    }
    if (this.state.actorId === userId) return false;
    this.state.accounts ||= {};
    if (this.state.actorId) {
      this.state.accounts[this.state.actorId] = {
        drafts: this.state.drafts, requests: this.state.requests,
      };
    }
    const restored = this.state.accounts[userId] || { drafts: {}, requests: {} };
    this.state.drafts = restored.drafts;
    this.state.requests = restored.requests;
    delete this.state.accounts[userId];
    this.state.actorId = userId;
    this.persist();
    return true;
  }

  resetForGuildChange() {
    this.clearCredentials();
    this.state = { drafts: {}, requests: {} };
    this.persist();
  }

  async startLogin(restore = false) {
    if (this.loginStarting) return true;
    this.loginStarting = true;
    try { return await this.beginLogin(restore); } finally { this.loginStarting = false; }
  }

  async beginLogin(restore) {
    if (!this.origin) throw new ApiError('setupHelp');
    const now = Date.now();
    if (restore && (this.state.suppressRestore || now - (this.state.lastRestore || 0) < 30000)) {
      return false;
    }
    const proof = await makeProof();
    const returnUrl = new URL(this.location.href);
    if (this.appPath && returnUrl.pathname !== this.appPath) throw new ApiError('configInvalid');
    returnUrl.search = '';
    returnUrl.hash = '';
    this.state.auth = { verifier: proof.verifier, attempt: proof.attempt, at: now };
    this.state.returnHash = this.location.hash;
    if (restore) this.state.lastRestore = now;
    else {
      this.state.suppressRestore = false;
      this.state.lastRestore = 0;
    }
    this.persist();
    const url = new URL('/auth/start', this.origin);
    url.searchParams.set('return_to', returnUrl.href);
    url.searchParams.set('challenge', proof.challenge);
    url.searchParams.set('attempt', proof.attempt);
    if (restore) url.searchParams.set('restore', '1');
    this.navigate(url.href);
    return true;
  }

  async initialize() {
    const returned = callback;
    callback = undefined;
    if (!this.origin) return { setup: true };
    if (returned) {
      if (returned.error) {
        delete this.state.auth;
        this.state.suppressRestore = true;
        this.persist();
        return { error: returned.error === 'session_expired' ? 'sessionExpired' : 'loginFailed' };
      }
      const proof = this.state.auth;
      delete this.state.auth;
      this.persist();
      if (!proof || Date.now() - proof.at > 10 * 60000) {
        this.state.suppressRestore = true;
        this.persist();
        return { error: 'loginFailed' };
      }
      try {
        const response = await this.request('/auth/exchange', {
          method: 'POST',
          body: { code: returned.code, verifier: proof.verifier, attempt: proof.attempt },
          anonymous: true,
        });
        if (typeof response.accessToken !== 'string' || !Number.isFinite(response.expiresIn)
          || response.expiresIn <= 0 || (response.refreshToken !== undefined
          && (typeof response.refreshToken !== 'string'
          || !/^[A-Za-z0-9_-]{43}$/.test(response.refreshToken)))) throw new ApiError('loginFailed');
        this.clearCredentials();
        this.token = response.accessToken;
        this.refreshToken = response.refreshToken || '';
        this.inFlightReads.clear();
        this.expiresAt = Date.now() + response.expiresIn * 1000;
        return { hash: this.state.returnHash };
      } catch {
        this.state.suppressRestore = true;
        this.persist();
        return { error: 'loginFailed' };
      }
    }
    return { redirecting: await this.startLogin(true) };
  }

  clearCredentials() {
    this.authGeneration += 1;
    this.token = '';
    this.refreshToken = '';
    this.refreshing = null;
    this.expiresAt = 0;
    this.inFlightReads.clear();
  }

  async refreshAccess() {
    if (this.refreshing) return this.refreshing;
    if (!this.refreshToken) throw new ApiError('sessionExpired', '', 401);
    const generation = this.authGeneration;
    const { token, refreshToken } = this;
    const pending = this.fetchRequest('/auth/refresh', {
      method: 'POST', body: {}, anonymous: false, token: refreshToken, credential: { token },
    }).then((response) => {
      if (generation !== this.authGeneration || this.token !== token
        || this.refreshToken !== refreshToken) throw new ApiError('sessionExpired', '', 401);
      if (!response || typeof response.accessToken !== 'string'
        || !/^[A-Za-z0-9_-]{43}$/.test(response.accessToken)
        || typeof response.refreshToken !== 'string'
        || !/^[A-Za-z0-9_-]{43}$/.test(response.refreshToken)
        || !Number.isFinite(response.expiresIn) || response.expiresIn <= 0) throw new ApiError('error');
      this.token = response.accessToken;
      this.refreshToken = response.refreshToken;
      this.expiresAt = Date.now() + response.expiresIn * 1000;
      this.activeCredentials.forEach((credential) => {
        if (credential.token === token) credential.token = this.token;
      });
      this.inFlightReads.clear();
    }).catch((error) => {
      if ([401, 403].includes(error.status) && generation === this.authGeneration
        && this.refreshToken === refreshToken) this.clearCredentials();
      throw error;
    }).finally(() => {
      if (this.refreshing === pending) this.refreshing = null;
    });
    this.refreshing = pending;
    return pending;
  }

  async request(path, {
    method = 'GET', body, anonymous = false, raw = false, download = false,
  } = {}) {
    if (!this.origin) throw new ApiError('setupHelp');
    if (!path.startsWith('/') || path.startsWith('//')) throw new ApiError('configInvalid');
    if (raw && (anonymous || method !== 'PUT'
      || !/^\/api\/owner\/hosting\/uploads\/[a-f0-9-]{36}\/\d{1,10}$/.test(path)
      || !(body instanceof Blob) || body.size > 8 * 1024 * 1024)) throw new ApiError('configInvalid');
    if (download && (anonymous || method !== 'GET' || body !== undefined
      || !/^\/api\/owner\/hosting\/backups\/[a-f0-9]{32}\/download$/.test(path))) throw new ApiError('configInvalid');
    let bodyLimit = path === '/api/embeds/emojis' && method === 'POST' ? 360448 : 32768;
    if (path === '/api/santa/results' && method === 'POST') bodyLimit = 1048576;
    if (!raw && body && requestSize(body) > bodyLimit) throw new ApiError('tooLarge', '', 413);
    if (!anonymous && this.refreshToken && Date.now() + 30000 >= this.expiresAt) {
      await this.refreshAccess();
    }
    if (!anonymous && (!this.token || Date.now() >= this.expiresAt)) {
      this.token = '';
      this.inFlightReads.clear();
      throw new ApiError('sessionExpired', '', 401);
    }
    const { token } = this;
    const share = method === 'GET' && body === undefined && !anonymous && !download;
    const existing = this.inFlightReads.get(path);
    if (share && existing?.token === token) {
      return JSON.parse(JSON.stringify(await existing.promise));
    }
    const promise = this.performRequest(path, {
      method, body, anonymous, token, raw, download,
    });
    if (!share) return promise;
    const entry = { token, promise };
    this.inFlightReads.set(path, entry);
    try {
      return JSON.parse(JSON.stringify(await promise));
    } finally {
      if (this.inFlightReads.get(path) === entry) this.inFlightReads.delete(path);
    }
  }

  async performRequest(path, {
    method, body, anonymous, token, raw, download,
  }) {
    const credential = { token };
    if (!anonymous) this.activeCredentials.add(credential);
    const options = {
      method, body, anonymous, token, raw, download, credential,
    };
    try {
      try { return await this.fetchRequest(path, options); } catch (error) {
        if (error.status !== 401 || anonymous || method !== 'GET'
          || !this.refreshToken || credential.token !== this.token) throw error;
        if (token === this.token) await this.refreshAccess();
        return await this.fetchRequest(path, { ...options, token: this.token });
      }
    } finally { this.activeCredentials.delete(credential); }
  }

  async fetchRequest(path, {
    method, body, anonymous, token, raw, download, credential,
  }) {
    const headers = { Accept: download ? 'application/vnd.sqlite3' : 'application/json' };
    if (body !== undefined) headers['Content-Type'] = raw ? 'application/octet-stream' : 'application/json';
    if (!anonymous) headers.Authorization = `Bearer ${token}`;
    let response;
    let data;
    const controller = new AbortController();
    let timeoutMs = 15000;
    if (raw) timeoutMs = 60000;
    if (download) timeoutMs = 180000;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      response = await this.fetcher(`${this.origin}${path}`, {
        method,
        headers,
        body: body === undefined || raw ? body : JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      });
      if (download && response.ok) {
        if (!response.headers.get('Content-Type')?.startsWith('application/vnd.sqlite3')) throw new ApiError('error');
        data = await response.blob();
      } else {
        data = response.status === 204 ? {} : await response.json().catch(() => {
          if (response.ok) throw new ApiError('error');
          return {};
        });
      }
    } catch {
      throw new ApiError('error');
    } finally { clearTimeout(timeout); }
    if (!response.ok) {
      if (response.status === 401 && this.token === token && !this.refreshToken) {
        this.token = '';
        this.inFlightReads.clear();
      }
      throw new ApiError(data.error?.code || 'error', data.error?.message, response.status, response.headers.get('Retry-After'));
    }
    if (!anonymous && this.token !== credential.token) throw new ApiError('sessionExpired', '', 401);
    if (!anonymous && method !== 'GET') this.inFlightReads.clear();
    return data;
  }

  /* eslint-disable no-await-in-loop -- Upload offsets and rate-limit waits must be sequential. */
  async hostingRequest(path, options) {
    for (let attempt = 0; ; attempt += 1) {
      try { return await this.request(path, options); } catch (error) {
        if (error.status !== 429 || attempt >= 3) throw error;
        const seconds = Number(error.retryAfter);
        if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 120) throw error;
        await new Promise((resolve) => { setTimeout(resolve, seconds * 1000); });
      }
    }
  }

  async uploadDatabase(file, {
    chunkBytes, maxDatabaseBytes, onProgress = () => {}, shouldContinue = () => true,
  }) {
    if (!(file instanceof Blob) || file.size < 100 || file.size > maxDatabaseBytes
      || !Number.isInteger(chunkBytes) || chunkBytes < 1 || chunkBytes > 8 * 1024 * 1024) {
      throw new ApiError('hostingFileSize');
    }
    const job = await this.hostingRequest('/api/owner/hosting/uploads', {
      method: 'POST', body: { size: file.size },
    });
    onProgress(job);
    for (let offset = 0; offset < file.size; offset += chunkBytes) {
      if (!shouldContinue()) throw new ApiError('hostingUploadInterrupted');
      const current = await this.hostingRequest(`/api/owner/hosting/uploads/${job.id}/${offset}`, {
        method: 'PUT', body: file.slice(offset, offset + chunkBytes), raw: true,
      });
      onProgress(current);
    }
    return this.hostingRequest('/api/owner/hosting/validate', {
      method: 'POST', body: { id: job.id },
    });
  }
  /* eslint-enable no-await-in-loop */

  prepare(id, path, body, method = 'POST', { keyed = true, summary } = {}) {
    const snapshot = JSON.parse(JSON.stringify(body));
    const existing = this.state.requests[id];
    if (existing) {
      const { key, ...original } = existing.body;
      if (existing.path !== path || existing.method !== method
        || canonical(original) !== canonical(snapshot)) throw new ApiError('pendingConflict');
      return existing;
    }
    const at = Date.now();
    const record = {
      path,
      method,
      body: keyed ? {
        ...snapshot,
        key: `${this.state.dataEpoch ? `m:${this.state.dataEpoch}:` : ''}t:${at}:${randomKey().slice(0, 24)}`,
      } : snapshot,
      at,
      ...(summary === undefined ? {} : { summary: JSON.parse(JSON.stringify(summary)) }),
    };
    if (requestSize(record.body) > 32768) throw new ApiError('tooLarge', '', 413);
    this.state.requests[id] = record;
    this.persist();
    return record;
  }

  async submit(id) {
    const record = this.state.requests[id];
    if (!record) throw new ApiError('error');
    if (!Number.isSafeInteger(record.at) || record.at <= Date.now() - 30 * 86400000) {
      throw new ApiError('requestExpired');
    }
    const result = await this.request(record.path, record);
    delete this.state.requests[id];
    this.persist();
    return result;
  }

  forget(id) {
    delete this.state.requests[id];
    this.persist();
  }

  async logout() {
    // Suppress restoration even when the network fails; a failed revocation is still reported.
    this.state.suppressRestore = true;
    delete this.state.auth;
    this.state.lastRestore = Date.now();
    let persistenceError;
    try { this.persist(); } catch (error) { persistenceError = error; }
    try {
      await this.request('/auth/logout', { method: 'POST', body: {} });
      if (persistenceError) throw persistenceError;
    } finally {
      this.clearCredentials();
    }
  }
}
