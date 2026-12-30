import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SLOT_SYMBOLS, gamePreview, validateGame, validGameEmoji,
} from '../scripts/off-record-core.js';
// eslint-disable-next-line import/extensions -- Node ESM requires the fixture extension.
import { fixtureResponse } from './fixtures.mjs';
import { t } from '../scripts/off-record-locale.js';

const slots = () => ({
  mode: 'reels',
  targetRtp: 94,
  minBetXp: 10,
  maxBetXp: 1000,
  maxPayoutXp: 50000,
  outcomes: SLOT_SYMBOLS.map(({ id, weight, pairMultiplierMilli, multiplierMilli }) => ({
    id, weight, pairMultiplierMilli, multiplierMilli,
  })),
});

test('RPS preview matches the net-stake fee, win and forfeit accounting and permits custom multipliers', () => {
  const game = fixtureResponse('/api/settings').sections.games.value.rps;
  assert.equal(game.enabled, false);
  assert.equal(game.maxBetXp, 10000);
  assert.deepEqual(gamePreview(game, 1000, 'rps'), {
    rps: true, feeXp: 60, stakeXp: 940, winPayoutXp: 1880,
    winProfitXp: 880, lossXp: -1000, drawReturnXp: 940, theoretical: 94,
  });
  assert.equal(gamePreview(game, 25, 'rps').feeXp, 2);
  assert.equal(gamePreview(game, 1, 'rps').feeXp, 0);
  assert.equal(validateGame({ ...game, winMultiplierMilli: 3500 }, 'rps').winPayoutXp, 32900);
  for (const patch of [
    { maxBetXp: 0 }, { minBetXp: '1' }, { feePercent: 6 },
    { winMultiplierMilli: 999 }, { winMultiplierMilli: 2000.1 },
    { allowedChannelIds: ['invalid'] },
  ]) assert.throws(() => validateGame({ ...game, ...patch }, 'rps'), /invalidGame/);
});

test('RPS versioned settings persist maximum wager and payout multiplier without modifying other games', () => {
  const current = fixtureResponse('/api/settings').sections.games;
  const original = structuredClone(current.value);
  const rps = { ...current.value.rps, maxBetXp: 25000, winMultiplierMilli: 3000 };
  const saved = fixtureResponse('/api/settings/games', {
    method: 'PUT', body: JSON.stringify({ version: current.version, patch: { rps } }),
  });
  try {
    assert.deepEqual(saved.value.rps, rps);
    for (const kind of ['slots', 'wheel', 'oddEven', 'dice'])
      assert.deepEqual(saved.value[kind], original[kind]);
  } finally {
    fixtureResponse('/api/settings/games', {
      method: 'PUT', body: JSON.stringify({ version: saved.version, patch: { rps: original.rps } }),
    });
  }
});

test('slot preview shows both pair and triple chances with exact 94% default RTP and integer payouts', () => {
  const game = slots();
  const preview = validateGame(game, 'slots');
  assert.equal(preview.theoretical, 94);
  assert.equal(preview.actual, 94);
  assert.equal(preview.rows[0].appearanceProbability, 0.6);
  assert.equal(preview.rows.length, 6);
  assert.equal(preview.rows[0].probability, 0.432);
  assert.equal(preview.rows[1].probability, 0.216);
  assert.equal(preview.rows[5].probability, 0.000099897344);
  assert.equal(gamePreview(game, 1000, 'slots').rows[5].payout, 50000);
  assert.equal(gamePreview(game, 11, 'slots').rows[0].payout, 6);
  assert.notEqual(gamePreview(game, 11, 'slots').actual, 94);
  assert.ok(Math.abs(gamePreview(game, 10, 'slots').actual - 94.994492416) < 1e-10);
  for (const amount of [50, 100, 1000]) {
    const rounded = gamePreview(game, amount, 'slots');
    assert.equal(rounded.actual, 94);
    assert.ok(rounded.rows.every((row) => Number.isInteger(row.payout)));
  }
  game.outcomes[0].weight -= 200;
  game.outcomes[1].weight += 200;
  assert.notEqual(validateGame(game, 'slots').theoretical, 94);
});

test('game settings and previews require no configurable cooldown', () => {
  const settings = fixtureResponse('/api/settings').sections.games;
  for (const [kind, game] of Object.entries(settings.value)) {
    assert.equal(Object.hasOwn(game, 'cooldownSeconds'), false);
    const preview = validateGame(game, kind);
    if (['oddEven', 'dice'].includes(kind)) assert.equal(preview.pvp, true);
    else assert.equal(preview.theoretical, 94);
  }
});

test('PVP defaults and exact small-wager previews use winner and draw fees, not a single RTP', () => {
  assert.match(t('pvpParityRules'), /호스트가/u);
  assert.doesNotMatch(t('pvpParityRules'), /방장/u);
  assert.match(t('pvpDiceRules'), /묻고 더블/u);
  assert.match(t('pvpDoubleHelp'), /한도는 묻고 더블에/u);
  const { oddEven, dice } = fixtureResponse('/api/settings').sections.games.value;
  assert.equal(oddEven.feePercent, 15);
  assert.equal(dice.feePercent, 5);
  assert.equal(dice.drawFeePercent, 5);
  assert.equal(dice.waitSeconds, 300);
  assert.equal(dice.decisionSeconds, 300);
  assert.deepEqual(gamePreview(oddEven, 100, 'oddEven'), {
    pvp: true, winFeeXp: 15, winProfitXp: 85, lossXp: -100,
  });
  assert.deepEqual(gamePreview(dice, 1000, 'dice'), {
    pvp: true,
    winFeeXp: 50,
    winProfitXp: 950,
    lossXp: -1000,
    drawFeeXp: 50,
    drawReturnXp: 950,
  });
  assert.equal(gamePreview(oddEven, 1, 'oddEven').winProfitXp, 0.85);
  assert.equal(gamePreview({ ...dice, feePercent: 0.01 }, 1, 'dice').winFeeXp, 0.001);
  assert.equal(Object.hasOwn(validateGame(dice, 'dice'), 'theoretical'), false);
  assert.equal(Object.hasOwn(dice, 'outcomes'), false);
  assert.equal(Object.hasOwn(dice, 'maxPayoutXp'), false);
});

test('PVP rejects solo modes, house RTP fields, invalid fee precision, timeouts and access lists', () => {
  const { dice } = fixtureResponse('/api/settings').sections.games.value;
  [
    { mode: 'basic' }, { targetRtp: 94 }, { maxPayoutXp: 1000 },
    { feePercent: -1 }, { feePercent: 100.01 }, { feePercent: 5.001 },
    { drawFeePercent: NaN }, { waitSeconds: 9 }, { decisionSeconds: 3601 },
    { minBetXp: '1' }, { allowedChannelIds: ['123'] },
    { allowedRoleIds: ['111111111111111111', '111111111111111111'] },
  ].forEach((patch) => assert.throws(() => validateGame({ ...dice, ...patch }, 'dice'), /invalidGame/));
});

test('versioned PVP saves persist fees and deadlines without adding a fake RTP', () => {
  const current = fixtureResponse('/api/settings').sections.games;
  const dice = {
    ...current.value.dice,
    feePercent: 10,
    drawFeePercent: 7.5,
    waitSeconds: 30,
    decisionSeconds: 60,
    minBetXp: 25,
    maxBetXp: 2000,
  };
  const saved = fixtureResponse('/api/settings/games', {
    method: 'PUT', body: JSON.stringify({ version: current.version, patch: { dice } }),
  });
  assert.deepEqual(saved.value.dice, dice);
  assert.equal(Object.hasOwn(saved.value.dice, 'targetRtp'), false);
  assert.equal(gamePreview(saved.value.dice, 100, 'dice').drawReturnXp, 92.5);
});

test('manual slot totals, precision, symbol IDs and RTP are rejected rather than normalized', () => {
  [
    (game) => { game.outcomes[0].weight += 1; },
    (game) => { game.outcomes[0].weight = 0.1; },
    (game) => { game.outcomes[0].id = 'unknown'; },
    (game) => { game.outcomes[0].multiplierMilli = 1000000; },
    (game) => { game.outcomes[0].pairMultiplierMilli = 1600; },
    (game) => { game.mode = 'basic'; },
  ].forEach((change) => {
    const game = slots();
    change(game);
    assert.throws(() => validateGame(game, 'slots'));
  });
});

test('wheel item preview honors percentages, names, emoji and zero-weight payout limits', () => {
  const game = {
    ...slots(),
    mode: 'items',
    outcomes: [
      {
        id: 'blank', name: '꽝', emoji: '💀', weight: 5000, multiplierMilli: 0,
      },
      {
        id: 'reward', name: '직접 추가한 보상', emoji: '🎁', weight: 5000, multiplierMilli: 1880,
      },
      {
        id: 'disabled', name: '비활성 보상', emoji: '💎', weight: 0, multiplierMilli: 1000000,
      },
    ],
  };
  const preview = validateGame(game, 'wheel');
  assert.equal(preview.theoretical, 94);
  assert.equal(preview.maximum, 1880);
  assert.equal(preview.rows[1].name, '직접 추가한 보상');
  ['🍒', '7️⃣', '👨‍👩‍👧‍👦', '<:custom:123456789012345678>'].forEach((emoji) => {
    assert.equal(validGameEmoji(emoji), true);
  });
  ['text', '🎁text', '🎁🎁', '@everyone'].forEach((emoji) => {
    assert.equal(validGameEmoji(emoji), false);
  });
  game.outcomes[0].emoji = 'invalid';
  assert.throws(() => validateGame(game, 'wheel'));
});

test('versioned fixture game saves persist item additions and editable appearance weights', () => {
  const current = fixtureResponse('/api/settings').sections.games;
  const { version } = current;
  const patch = structuredClone(current.value);
  patch.slots.outcomes[0].weight -= 200;
  patch.slots.outcomes[1].weight += 200;
  patch.wheel.outcomes.push({
    id: 'custom', name: '테스트 보상', emoji: '🎁', weight: 0, multiplierMilli: 0,
  });
  const saved = fixtureResponse('/api/settings/games', {
    method: 'PUT', body: JSON.stringify({ version, patch }),
  });
  assert.equal(saved.version, version + 1);
  assert.equal(saved.value.slots.targetRtp, gamePreview(patch.slots, 1000, 'slots').theoretical);
  assert.equal(saved.value.wheel.outcomes.at(-1).name, '테스트 보상');
  assert.throws(() => fixtureResponse('/api/settings/games', {
    method: 'PUT', body: JSON.stringify({ version: saved.version - 1, patch }),
  }), /Stale/);
});
