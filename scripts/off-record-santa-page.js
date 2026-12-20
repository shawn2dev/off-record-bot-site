import { OffRecordClient } from './off-record-auth.js';
import ApiError from './off-record-error.js';
import { t } from './off-record-locale.js';

export default class SantaPage {
  constructor(root, client = new OffRecordClient({ appPath: window.location.pathname })) {
    this.root = root;
    this.client = client;
    this.game = null;
    this.generation = 0;
    this.authNavigating = false;
    this.replayId = /^#replay=([a-f0-9]{32})$/.exec(window.location.hash)?.[1] ?? null;
    this.controller = new AbortController();
    root.innerHTML = `
      <header class="or-santa-page-heading">
        <h1>${t('santaGame')}</h1>
        <a href="https://dashboard.off-record-bot.workers.dev/">${t('santaDashboard')}</a>
        <div class="or-santa-page-account" hidden><span></span>
        <button type="button" data-santa-page-action="logout">${t('logout')}</button></div>
      </header>
      <section class="or-santa-access" aria-live="polite"></section>
      <div class="or-santa-page-game"></div>`;
    this.gate = root.querySelector('.or-santa-access');
    this.account = root.querySelector('.or-santa-page-account');
    this.stage = root.querySelector('.or-santa-page-game');
    root.addEventListener('click', (event) => {
      const action = event.target.closest('[data-santa-page-action]')?.dataset.santaPageAction;
      if (action === 'login') this.signIn();
      else if (action === 'logout') this.logout();
      else if (action === 'quiz-check') this.checkQuiz();
    }, { signal: this.controller.signal });
    document.documentElement.lang = 'ko';
    document.title = `${t('santaGame')} · ${t('brand')}`;
  }

  async initialize() {
    this.generation += 1;
    const { generation } = this;
    this.gate.textContent = t('sessionLoading');
    this.root.setAttribute('aria-busy', 'true');
    try {
      const result = await this.client.initialize();
      if (generation !== this.generation) return;
      const restoredReplay = /^#replay=([a-f0-9]{32})$/.exec(result.hash || '');
      if (restoredReplay) {
        const [, replayId] = restoredReplay;
        this.replayId = replayId;
        window.history.replaceState(
          window.history.state,
          '',
          `${window.location.pathname}${window.location.search}${result.hash}`,
        );
      }
      if (result.redirecting) this.authNavigating = true;
      else if (result.setup) this.login('setupHelp');
      else if (this.client.token) await this.loadMember();
      else this.login(result.error);
    } catch (error) {
      this.error(error);
    } finally {
      this.root.setAttribute('aria-busy', 'false');
    }
  }

  login(message = 'santaMemberHelp') {
    this.generation += 1;
    this.authNavigating = false;
    this.game?.destroy();
    this.game = null;
    this.client.clearCredentials();
    this.stage.replaceChildren();
    this.account.hidden = true;
    this.gate.hidden = false;
    this.gate.innerHTML = `<h2>${t('santaGame')}</h2><p></p>
      <button type="button" data-santa-page-action="login">${t('login')}</button>`;
    this.gate.querySelector('p').textContent = t(message);
  }

  error(error) {
    // eslint-disable-next-line no-console
    console.error('Santa page access failed.', { name: error.name, code: error.code, status: error.status });
    let message = error.status === 401 ? 'sessionExpired' : 'santaAccessFailed';
    if (this.replayId && error.status === 410) message = 'santaReplayExpiredHelp';
    if (this.replayId && error.status === 403) message = 'santaReplayForbidden';
    if (this.replayId && error.code === 'santaReplayInvalid') message = 'santaReplayInvalid';
    this.login(message);
    this.gate.setAttribute('role', 'alert');
  }

  async signIn() {
    if (this.authNavigating) return;
    this.authNavigating = true;
    try {
      if (!(await this.client.startLogin(false))) this.login('sessionExpired');
    } catch (error) {
      this.error(error);
    }
  }

  async loadMember() {
    this.generation += 1;
    const { generation } = this;
    const member = await this.client.request('/api/me');
    if (generation !== this.generation) return;
    if (!member?.user?.id || !member.guildId || typeof member.quizCompleted !== 'boolean') {
      throw new ApiError('invalid');
    }
    this.client.confirmSession();
    if (this.replayId) {
      if (!member.owner && !member.permissions?.includes('quiz.manage')) {
        throw new ApiError('santaReplayForbidden', '', 403);
      }
      await this.showReplay(member, generation);
    } else if (member.quizCompleted) await this.showGame(member, generation);
    else this.quizRequired(member);
  }

  quizRequired(member) {
    this.game?.destroy();
    this.game = null;
    this.stage.replaceChildren();
    this.account.querySelector('span').textContent = member.user.displayName;
    this.account.hidden = false;
    this.gate.hidden = false;
    this.gate.setAttribute('role', 'status');
    const ticket = `<a href="https://discord.com/channels/1448354755012333713/1583517560404713542" target="_blank" rel="noopener noreferrer">${t('santaQuizTicket')}</a>`;
    this.gate.innerHTML = `<h2>${t('santaQuizRequired')}</h2><p>${t('santaQuizHelp').replace('{ticket}', ticket)}</p>
      <button type="button" data-santa-page-action="quiz-check">${t('santaQuizCheck')}</button>`;
  }

  async checkQuiz() {
    const generation = this.generation + 1;
    this.root.setAttribute('aria-busy', 'true');
    try {
      await this.loadMember();
    } catch (error) {
      if (generation === this.generation) {
        this.error(error);
        this.root.setAttribute('aria-busy', 'false');
      }
    } finally {
      if (generation === this.generation) this.root.setAttribute('aria-busy', 'false');
    }
  }

  async showGame(member, generation) {
    const { default: mountSantaGame } = await import('./off-record-santa-game.js');
    if (generation !== this.generation) return;
    this.game?.destroy();
    this.game = mountSantaGame({
      userId: member.user.id,
      startRun: (key) => this.client.request('/api/santa/runs', {
        method: 'POST', body: { key, rulesVersion: 4 },
      }),
      finishRun: (key, elapsedMs, replay) => this.client.request('/api/santa/results', {
        method: 'POST',
        body: {
          key, elapsedMs, replay, rulesVersion: 4,
        },
      }),
    });
    this.stage.replaceChildren(this.game.element);
    this.account.querySelector('span').textContent = member.user.displayName;
    this.account.hidden = false;
    this.gate.hidden = true;
  }

  async showReplay(member, generation) {
    const [{ default: mountSantaGame }, { readReplay }] = await Promise.all([
      import('./off-record-santa-game.js'), import('./off-record-santa-replay.js'),
    ]);
    const record = await this.client.request(`/api/santa/replays/${this.replayId}`);
    const replay = await readReplay(record);
    if (generation !== this.generation) return;
    if (typeof record.userId !== 'string' || !/^\d{17,20}$/.test(record.userId)
      || !Number.isSafeInteger(record.attempts) || record.attempts < 1
      || !Number.isSafeInteger(record.createdAt)
      || !Number.isFinite(new Date(record.createdAt).getTime())
      || !Array.isArray(record.signals)
      || record.signals.some((signal) => typeof signal !== 'string'
        || !signal.trim() || signal.length > 512)) throw new ApiError('santaReplayInvalid');
    const details = document.createElement('p');
    details.className = 'or-santa-replay-details';
    details.textContent = `${t('santaReplayMember')}: ${record.userId} · ${new Date(record.createdAt).toLocaleString('ko-KR')} · ${t('quizRewardAttempts')}: ${record.attempts} · ${t('santaReplaySignals')}: ${record.signals.join(', ') || t('santaReplayNone')}`;
    this.game?.destroy();
    this.game = mountSantaGame({ userId: record.userId, replay });
    this.stage.replaceChildren(details, this.game.element);
    this.account.querySelector('span').textContent = member.user.displayName;
    this.account.hidden = false;
    this.gate.hidden = true;
  }

  async logout() {
    this.generation += 1;
    this.game?.destroy();
    this.game = null;
    this.stage.replaceChildren();
    this.account.hidden = true;
    this.gate.hidden = false;
    this.gate.textContent = t('sessionLoading');
    this.root.setAttribute('aria-busy', 'true');
    try {
      await this.client.logout();
      this.login();
    } catch (error) {
      this.error(error);
    } finally {
      this.root.setAttribute('aria-busy', 'false');
    }
  }

  destroy() {
    this.generation += 1;
    this.game?.destroy();
    this.game = null;
    this.client.clearCredentials();
    this.controller.abort();
  }
}
