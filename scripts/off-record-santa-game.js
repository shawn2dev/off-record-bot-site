import { t } from './off-record-locale.js';
import {
  ARENA, TICK_SECONDS, SantaGame, formatSurvivalTime, formatSurvivalRecord,
  clampPlayerPosition,
  santaRandom,
} from './off-record-santa-engine.js';
import SANTA_MEDIA from './off-record-santa-media.js';
import { randomKey } from './off-record-auth.js';
import { SantaRecorder } from './off-record-santa-replay.js';
import ApiError from './off-record-error.js';
import SantaAudio from './off-record-santa-audio.js';

const SPRITE_SIZES = { deer: 52, bomb: 47, gift: 32 };

function contextFor(canvas) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error(t('santaCanvasUnavailable'));
  return context;
}

function sprite(kind, color = '#b33e62') {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = contextFor(canvas);
  ctx.translate(32, 32);
  if (kind === 'player') {
    ctx.fillStyle = '#527b65';
    ctx.beginPath();
    ctx.ellipse(15, 6, 14, 18, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#494665';
    ctx.beginPath();
    ctx.roundRect(-17, -10, 30, 34, 12);
    ctx.fill();
    ctx.fillStyle = '#d1d1e6';
    ctx.beginPath();
    ctx.arc(-3, -13, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f1cebd';
    ctx.fillRect(-15, -16, 25, 16);
    ctx.fillStyle = '#302b42';
    ctx.fillRect(-16, -13, 28, 8);
    ctx.fillStyle = '#fff3ce';
    ctx.fillRect(-11, -11, 5, 3);
    ctx.fillRect(2, -11, 5, 3);
  } else if (kind === 'deer') {
    ctx.strokeStyle = '#e2c29b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, -8);
    ctx.lineTo(-18, -22);
    ctx.lineTo(-18, -29);
    ctx.moveTo(-13, -17);
    ctx.lineTo(-24, -18);
    ctx.moveTo(6, -8);
    ctx.lineTo(18, -22);
    ctx.lineTo(18, -29);
    ctx.moveTo(13, -17);
    ctx.lineTo(24, -18);
    ctx.stroke();
    ctx.fillStyle = '#bd8b64';
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f1d0a6';
    ctx.beginPath();
    ctx.ellipse(0, 13, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f45f78';
    ctx.beginPath();
    ctx.arc(0, 16, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c273c';
    ctx.fillRect(-8, 0, 3, 4);
    ctx.fillRect(5, 0, 3, 4);
  } else {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-19, -17, 38, 36, 5);
    ctx.fill();
    ctx.fillStyle = '#f4d296';
    ctx.fillRect(-4, -18, 8, 37);
    ctx.fillRect(-20, -6, 40, 7);
    ctx.strokeStyle = '#f4d296';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(-8, -20, 8, 5, 0.5, 0, Math.PI * 2);
    ctx.ellipse(8, -20, 8, 5, -0.5, 0, Math.PI * 2);
    ctx.stroke();
    if (kind === 'bomb') {
      ctx.strokeStyle = '#fff4d8';
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(6, -31);
      ctx.stroke();
    }
  }
  return canvas;
}

function background() {
  const canvas = document.createElement('canvas');
  canvas.width = ARENA.width;
  canvas.height = ARENA.height;
  const ctx = contextFor(canvas);
  const sky = ctx.createLinearGradient(0, 0, 0, ARENA.height);
  sky.addColorStop(0, '#171b33');
  sky.addColorStop(0.65, '#30243e');
  sky.addColorStop(1, '#573047');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, ARENA.width, ARENA.height);
  const moon = ctx.createRadialGradient(590, 135, 2, 590, 135, 100);
  moon.addColorStop(0, '#f4dcc688');
  moon.addColorStop(1, '#f4dcc600');
  ctx.fillStyle = moon;
  ctx.fillRect(485, 30, 210, 210);
  ctx.fillStyle = '#151d30';
  for (let index = 0; index < 14; index += 1) {
    const side = index % 2 ? ARENA.width : 0;
    const y = index * 75;
    ctx.beginPath();
    ctx.moveTo(side, y - 100);
    ctx.lineTo(side + (side ? -85 : 85), y + 100);
    ctx.lineTo(side, y + 70);
    ctx.fill();
  }
  ctx.strokeStyle = '#d6c6d008';
  ctx.lineWidth = 2;
  for (let x = 120; x < ARENA.width; x += 120) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ARENA.height);
    ctx.stroke();
  }
  return canvas;
}

export default function mountSantaGame({
  startRun, finishRun, userId, replay = null,
}) {
  const root = document.createElement('section');
  root.className = 'or-santa-game';
  root.innerHTML = `
    <div class="or-santa-introduction">
      <span class="or-santa-eyebrow">${t('santaEyebrow')}</span>
      <h2>${t('santaTitle')}</h2><p>${t('santaDescription')}</p>
    </div>
    <div class="or-santa-arena">
      <canvas tabindex="0" role="application" aria-label="${t('santaCanvasLabel')}" aria-describedby="or-santa-controls">${t('santaCanvasUnavailable')}</canvas>
      <div class="or-santa-boss"><img src="${SANTA_MEDIA.portrait}" alt="" decoding="async"></div>
      <div class="or-santa-clock"><span>${t('santaSurvivalTime')}</span><time role="timer" aria-live="off">00:00</time></div>
      <div class="or-santa-overlay or-santa-ready"></div>
    </div>
    <div class="or-santa-toolbar">
      <p id="or-santa-controls"><kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> ${t('santaControls')}</p>
      <button type="button" class="or-secondary" data-santa-action="pause" disabled>${t('santaPause')}</button>
      <button type="button" class="or-secondary" data-santa-action="sound" aria-pressed="false">${t('santaSoundOn')}</button>
    </div>
    <p class="or-santa-image-error" role="alert" hidden>${t('santaImageFailed')}</p>
    <p class="or-santa-audio-error" role="alert" hidden>${t('santaAudioFailed')}</p>
    <p class="or-santa-request-status" role="status" hidden></p>
    <section class="or-santa-rankings" aria-label="${t('santaRankingTitle')}" hidden></section>
    <p class="or-santa-footnote">${t('santaLocalOnly')}</p>`;
  const canvas = root.querySelector('canvas');
  canvas.width = ARENA.width;
  canvas.height = ARENA.height;
  const ctx = contextFor(canvas);
  const overlay = root.querySelector('.or-santa-overlay');
  const clock = root.querySelector('time');
  const pauseButton = root.querySelector('[data-santa-action="pause"]');
  const notice = root.querySelector('.or-santa-request-status');
  const rankings = root.querySelector('.or-santa-rankings');
  const soundButton = root.querySelector('[data-santa-action="sound"]');
  const controller = new AbortController();
  const { signal } = controller;
  root.addEventListener('error', (event) => {
    if (event.target.tagName !== 'IMG') return;
    // eslint-disable-next-line no-console
    console.error('Santa illustration failed to load.');
    root.querySelector('.or-santa-image-error').hidden = false;
  }, { signal, capture: true });
  const keys = new Set();
  const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const sprites = {
    player: sprite('player'),
    deer: sprite('deer'),
    bomb: sprite('bomb', '#3e5960'),
    gifts: ['#b23d60', '#467b70', '#a379ad'].map((color) => sprite('gift', color)),
  };
  const sky = background();
  let game = new SantaGame();
  let state = 'ready';
  let frameId = null;
  let previous = null;
  let accumulator = 0;
  let round = 0;
  let startKey = null;
  let run = null;
  let pendingScore = null;
  let saving = false;
  let pointer = null;
  let recorder = null;
  let playedTicks = 0;
  let replayCursor = 0;
  let replayCurrent = { x: 0, y: 0 };
  const audio = new SantaAudio((error) => {
    // eslint-disable-next-line no-console
    console.error('Santa audio failed.', { name: error.name, message: error.message });
    if (state === 'destroyed') return;
    root.querySelector('.or-santa-audio-error').hidden = false;
    soundButton.disabled = true;
    soundButton.textContent = t('santaSoundUnavailable');
  });

  function startBusy(busy) {
    root.querySelectorAll('[data-santa-action="start"]').forEach((button) => {
      button.disabled = busy;
    });
  }

  function requestError(error, label) {
    // eslint-disable-next-line no-console
    console.error('Santa record request failed.', { code: error.code, status: error.status });
    notice.hidden = false;
    notice.setAttribute('role', 'alert');
    notice.textContent = `${t(label)}${error.status ? ` ${error.message}` : ''}`;
  }

  function renderRankings(data) {
    const valid = (entry) => entry && typeof entry.userId === 'string'
      && Number.isSafeInteger(entry.elapsedMs) && entry.elapsedMs >= 0
      && Number.isSafeInteger(entry.rank) && entry.rank > 0;
    if (!Array.isArray(data?.items) || data.items.length > 20
      || !data.items.every(valid) || (data.own !== null && !valid(data.own))) {
      throw new ApiError('error');
    }
    const summary = data.own
      ? `${t('santaOwnRank')} ${data.own.rank}${t('santaRankSuffix')} · ${t('santaBest')} ${formatSurvivalRecord(data.own.elapsedMs)}`
      : t('santaNoRecord');
    rankings.innerHTML = `<h3>${t('santaRankingTitle')}</h3>
      <p class="or-santa-own-rank" aria-live="polite"></p>
      <table><thead><tr><th scope="col">${t('rank')}</th>
      <th scope="col">${t('santaServerName')}</th><th scope="col">${t('santaSurvivalTime')}</th>
      </tr></thead><tbody></tbody></table><p class="or-santa-ranking-empty" hidden>${t('santaEmptyRanking')}</p>`;
    rankings.querySelector('.or-santa-own-rank').textContent = summary;
    overlay.querySelector('.or-santa-ending-rank').textContent = summary;
    const body = rankings.querySelector('tbody');
    data.items.forEach((entry) => {
      const row = document.createElement('tr');
      row.dataset.own = String(entry.userId === userId);
      const name = entry.displayName || `${t('santaUnknownMember')} (${entry.userId})`;
      [`${entry.rank}${t('santaRankSuffix')}`, name, formatSurvivalRecord(entry.elapsedMs)].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      });
      body.append(row);
    });
    rankings.querySelector('table').hidden = data.items.length === 0;
    rankings.querySelector('.or-santa-ranking-empty').hidden = data.items.length !== 0;
    const reward = overlay.querySelector('.or-santa-reward');
    if (data.reward === undefined) throw new ApiError('error');
    if (data.reward?.state === 'awarded') {
      const grant = data.reward;
      if (game.outcome !== 'success' || !Number.isSafeInteger(grant.xp) || grant.xp <= 0
        || typeof grant.roleName !== 'string' || !grant.roleName
        || !/^\d{17,20}$/.test(grant.roleId) || typeof grant.rolePending !== 'boolean') {
        throw new ApiError('error');
      }
      reward.innerHTML = `<h4>${t('santaFirstReward')}</h4>
        <p>${t('santaRewardXp')} <strong></strong> ${t('santaRewardGranted')}</p>
        <p><span class="or-santa-reward-role"></span> ${t('santaRewardRole')}
        <span class="or-santa-reward-status"></span></p>`;
      reward.querySelector('strong').textContent = `${grant.xp.toLocaleString('ko-KR')}xp`;
      const role = reward.querySelector('.or-santa-reward-role');
      role.textContent = grant.roleName;
      role.dataset.roleId = grant.roleId;
      reward.querySelector('.or-santa-reward-status').textContent = t(
        grant.rolePending ? 'santaRewardRolePending' : 'santaRewardGranted',
      );
      if (grant.rolePending) {
        const check = document.createElement('button');
        check.type = 'button';
        check.dataset.santaAction = 'ranking-retry';
        check.textContent = t('santaRewardCheck');
        reward.append(check);
      }
      reward.hidden = false;
    } else if (data.reward !== null && data.reward.state !== 'already') {
      throw new ApiError('error');
    }
  }

  async function saveScore() {
    if (saving || state !== 'ended' || !pendingScore) return;
    const version = round;
    saving = true;
    startBusy(true);
    notice.hidden = true;
    rankings.hidden = false;
    rankings.textContent = t('santaSaving');
    try {
      pendingScore.replay ??= await recorder.encode();
      if (version !== round || state === 'destroyed') return;
      const data = await finishRun(pendingScore.key, pendingScore.elapsedMs, pendingScore.replay);
      if (version !== round || state === 'destroyed') return;
      renderRankings(data);
      if (data.reward?.state !== 'awarded' || !data.reward.rolePending) pendingScore = null;
    } catch (error) {
      if (version !== round || state === 'destroyed') return;
      requestError(error, 'santaSaveFailed');
      overlay.querySelector('.or-santa-ending-rank').textContent = t('santaRankingFailed');
      rankings.innerHTML = `<p>${t('santaRankingFailed')}</p>
        <button type="button" data-santa-action="ranking-retry">${t('retry')}</button>`;
    } finally {
      if (version === round && state !== 'destroyed') {
        saving = false;
        startBusy(false);
      }
    }
  }

  function draw() {
    ctx.drawImage(sky, 0, 0);
    ctx.fillStyle = '#fff3e7';
    for (let index = 0; index < 50; index += 1) {
      const x = (index * 173 + Math.sin(game.elapsed / 4 + index) * 12 + 720) % 720;
      const y = (index * 97 + game.elapsed * (12 + (index % 9))) % 840;
      ctx.globalAlpha = 0.15 + (index % 4) * 0.1;
      ctx.beginPath();
      ctx.arc(x, y, 1 + (index % 2), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    game.warnings.forEach((warning) => {
      warning.lanes.forEach((x) => {
        ctx.fillStyle = '#ee83951c';
        ctx.fillRect(x - 25, 0, 50, ARENA.height);
        ctx.strokeStyle = '#efad9c99';
        ctx.setLineDash([12, 14]);
        ctx.beginPath();
        ctx.moveTo(x, 150);
        ctx.lineTo(x, ARENA.height);
        ctx.stroke();
        ctx.setLineDash([]);
      });
    });
    game.projectiles.forEach((projectile) => {
      if (projectile.kind === 'spark') {
        ctx.fillStyle = projectile.id % 2 ? '#f5bc8b' : '#f090b5';
        ctx.beginPath();
        ctx.arc(projectile.x, projectile.y, 6, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.save();
      ctx.translate(projectile.x, projectile.y);
      if (projectile.kind === 'gift') ctx.rotate(projectile.age * 0.9);
      const image = projectile.kind === 'gift' ? sprites.gifts[projectile.id % 3]
        : sprites[projectile.kind];
      const size = SPRITE_SIZES[projectile.kind];
      ctx.drawImage(image, -size / 2, -size / 2, size, size);
      if (projectile.kind === 'bomb') {
        ctx.strokeStyle = '#f1b895';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          30,
          -Math.PI / 2,
          -Math.PI / 2 + (1 - projectile.age / projectile.fuse) * Math.PI * 2,
        );
        ctx.stroke();
      }
      ctx.restore();
    });
    ctx.drawImage(sprites.player, game.player.x - 26, game.player.y - 26, 52, 52);
    ctx.fillStyle = '#fff5cb';
    ctx.beginPath();
    ctx.arc(game.player.x, game.player.y, 4, 0, Math.PI * 2);
    ctx.fill();
    const time = formatSurvivalTime(game.elapsed);
    if (clock.textContent !== time) clock.textContent = time;
  }

  function releaseTouch() {
    if (!pointer) return;
    const { id } = pointer;
    pointer = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function stopFrame() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    keys.clear();
    releaseTouch();
    previous = null;
    accumulator = 0;
  }

  function finish() {
    state = 'ended';
    stopFrame();
    pauseButton.disabled = true;
    if (replay) {
      audio.pause();
      overlay.hidden = false;
      const matches = playedTicks === replay.ticks
        && Math.floor(game.elapsed * 1000) === replay.elapsedMs && Boolean(game.outcome);
      overlay.innerHTML = `<h3>${t('santaReplayFinished')}</h3>
        <p>${t(matches ? 'santaReplayMatched' : 'santaReplayMismatch')}</p>
        <button type="button" data-santa-action="start">${t('santaReplayRestart')}</button>`;
      if (!matches) overlay.setAttribute('role', 'alert');
      return;
    }
    const success = game.outcome === 'success';
    audio.end(success);
    overlay.hidden = false;
    overlay.classList.add('or-santa-ending');
    overlay.innerHTML = `
      <div class="or-santa-ending-art"><img src="${success ? SANTA_MEDIA.success : SANTA_MEDIA.failure}" alt="${t('santaOriginalArt')}" decoding="async"></div>
      <div class="or-santa-ending-copy"><span class="or-santa-eyebrow">${t(success ? 'santaSuccessLabel' : 'santaFailureLabel')}</span>
      <h3 tabindex="-1">${t(success ? 'santaSuccessTitle' : 'santaFailureTitle')}</h3>
      <p>${t(success ? 'santaSuccessBody' : 'santaFailureBody')}</p>
      <p class="or-santa-ending-time">${t('santaSurvivalTime')} <strong>${formatSurvivalTime(game.elapsed)}</strong></p>
      <p class="or-santa-ending-rank" aria-live="polite">${t('santaSaving')}</p>
      <section class="or-santa-reward" aria-live="polite" hidden></section>
      <button type="button" data-santa-action="start">${t('santaRestart')}</button></div>`;
    overlay.querySelector('h3').focus({ preventScroll: true });
    pendingScore = { key: run.id, elapsedMs: Math.floor(game.elapsed * 1000) };
    saveScore();
  }

  function pause() {
    audio.pause();
    if (state !== 'running') return;
    state = 'paused';
    stopFrame();
    overlay.hidden = false;
    overlay.innerHTML = `<span class="or-santa-eyebrow">${t('santaPauseLabel')}</span>
      <h3>${t('santaPaused')}</h3><p>${t('santaPauseHelp')}</p>
      <button type="button" data-santa-action="resume">${t('santaResume')}</button>`;
    pauseButton.disabled = true;
  }

  function frame(timestamp) {
    if (state !== 'running') return;
    if (!root.isConnected) {
      state = 'destroyed';
      round += 1;
      stopFrame();
      controller.abort();
      audio.destroy();
      return;
    }
    const delta = previous === null ? 0 : (timestamp - previous) / 1000;
    previous = timestamp;
    if (delta > 0.25) { pause(); return; }
    accumulator += delta;
    while (accumulator >= TICK_SECONDS && !game.outcome) {
      let input = {
        x: Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft')),
        y: Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp')),
        target: pointer?.target,
      };
      if (replay) {
        if (replay.events[replayCursor]?.tick === playedTicks) {
          replayCurrent = replay.events[replayCursor].input;
          replayCursor += 1;
        }
        input = replayCurrent;
      } else input = recorder.record(input);
      game.step(input);
      playedTicks += 1;
      game.events.forEach((kind) => audio.effect(kind));
      accumulator -= TICK_SECONDS;
      if (replay && playedTicks >= replay.ticks) break;
    }
    draw();
    if (game.outcome || (replay && playedTicks >= replay.ticks)) finish();
    else frameId = requestAnimationFrame(frame);
  }

  function resume() {
    if (!['ready', 'paused'].includes(state)) return;
    canvas.focus({ preventScroll: true });
    overlay.hidden = true;
    overlay.classList.remove('or-santa-ending');
    overlay.classList.remove('or-santa-ready');
    pauseButton.disabled = false;
    state = 'running';
    if (document.hidden || !document.hasFocus()) { pause(); return; }
    audio.play();
    canvas.scrollIntoView({ block: 'center', inline: 'nearest' });
    frameId = requestAnimationFrame(frame);
  }

  async function start() {
    if (saving || ['starting', 'running', 'destroyed'].includes(state)) return;
    if (replay) {
      round += 1;
      stopFrame();
      playedTicks = 0;
      replayCursor = 0;
      replayCurrent = { x: 0, y: 0 };
      game = new SantaGame(santaRandom(replay.seed));
      state = 'ready';
      draw();
      resume();
      return;
    }
    audio.pause();
    const previousState = state;
    state = 'starting';
    round += 1;
    const version = round;
    pendingScore = null;
    rankings.hidden = true;
    startBusy(true);
    notice.hidden = false;
    notice.setAttribute('role', 'status');
    notice.textContent = t('santaStarting');
    try {
      startKey ||= randomKey();
      const started = await startRun(startKey);
      if (version !== round || state === 'destroyed') return;
      if (started?.id !== startKey || !Number.isInteger(started.seed)
        || started.seed < 0 || started.seed > 4294967295) throw new ApiError('error');
      run = started;
      startKey = null;
      notice.hidden = true;
      stopFrame();
      game = new SantaGame(santaRandom(started.seed));
      recorder = new SantaRecorder();
      playedTicks = 0;
      state = 'ready';
      draw();
      resume();
    } catch (error) {
      if (version !== round || state === 'destroyed') return;
      state = previousState;
      requestError(error, 'santaStartFailed');
    } finally {
      if (version === round && state !== 'destroyed') startBusy(false);
    }
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (replay || state !== 'running' || pointer || !event.isPrimary
      || !['touch', 'pen'].includes(event.pointerType)) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    keys.clear();
    pointer = {
      id: event.pointerId, x: event.clientX, y: event.clientY, target: { ...game.player },
    };
    canvas.setPointerCapture(event.pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== pointer?.id) return;
    event.preventDefault();
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    pointer.target = clampPlayerPosition({
      x: pointer.target.x + ((event.clientX - pointer.x) / bounds.width) * ARENA.width,
      y: pointer.target.y + ((event.clientY - pointer.y) / bounds.height) * ARENA.height,
    });
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  }, { signal });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => {
    canvas.addEventListener(type, (event) => {
      if (event.pointerId === pointer?.id) releaseTouch();
    }, { signal });
  });
  root.addEventListener('click', (event) => {
    const action = event.target.closest('[data-santa-action]')?.dataset.santaAction;
    if (action === 'start') {
      audio.unlock();
      start();
    } else if (action === 'resume') { audio.unlock(); resume(); } else if (action === 'pause') pause();
    else if (action === 'ranking-retry') saveScore();
    else if (action === 'sound') {
      const muted = !audio.muted;
      audio.setMuted(muted);
      soundButton.setAttribute('aria-pressed', String(muted));
      soundButton.textContent = t(muted ? 'santaSoundOff' : 'santaSoundOn');
    }
  }, { signal });
  root.addEventListener('keydown', (event) => {
    if (!replay && arrows.includes(event.key) && state === 'running') {
      event.preventDefault();
      keys.add(event.key);
    } else if (event.key === 'Escape' && ['running', 'paused'].includes(state)) {
      event.preventDefault();
      if (event.repeat) return;
      if (state === 'paused') { audio.unlock(); resume(); } else {
        pause();
        overlay.querySelector('button').focus({ preventScroll: true });
      }
    }
  }, { signal });
  root.addEventListener('keyup', (event) => keys.delete(event.key), { signal });
  root.addEventListener('focusout', (event) => {
    if (!root.contains(event.relatedTarget)) pause();
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  }, { signal });
  window.addEventListener('blur', pause, { signal });
  window.addEventListener('pagehide', pause, { signal });
  overlay.innerHTML = `<img class="or-santa-intro-art" src="${SANTA_MEDIA.portrait}" alt="${t('santaOriginalArt')}" decoding="async">
    <div class="or-santa-intro-copy"><span class="or-santa-eyebrow">${t('santaIntroLabel')}</span>
    <h3>${t('santaIntroTitle')}</h3><p>${t('santaIntroBody')}</p>
    <button type="button" data-santa-action="start">${t('santaStart')}</button>
    <small>${t('santaKeyboardHelp')}</small></div>`;
  if (replay) {
    overlay.innerHTML = `<h3>${t('santaReplayTitle')}</h3>
      <p>${t('santaReplayHelp')}</p>
      <button type="button" data-santa-action="start">${t('santaReplayPlay')}</button>`;
    root.querySelector('h2').textContent = t('santaReplayTitle');
    root.querySelector('.or-santa-footnote').textContent = t('santaReplayHelp');
    root.querySelector('#or-santa-controls').textContent = t('santaReplayControls');
    audio.setMuted(true);
    soundButton.setAttribute('aria-pressed', 'true');
  } else if (typeof CompressionStream === 'undefined') {
    notice.hidden = false;
    notice.setAttribute('role', 'alert');
    notice.textContent = t('santaReplayUnsupported');
    startBusy(true);
  }
  draw();
  return {
    element: root,
    destroy() {
      state = 'destroyed';
      round += 1;
      stopFrame();
      controller.abort();
      audio.destroy();
    },
  };
}
