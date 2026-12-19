import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA, MAX_PROJECTILES, TICK_SECONDS, SantaGame, difficultyAt, formatSurvivalTime,
  formatSurvivalRecord,
} from '../scripts/off-record-santa-engine.js';

function isolatedGame() {
  const game = new SantaGame(() => 0.5);
  game.nextGift = Infinity;
  game.nextDeer = Infinity;
  game.nextBomb = Infinity;
  return game;
}

test('one hit fails before two minutes, succeeds exactly at and after it, and freezes the result', () => {
  for (const [ticks, expected] of [[7199, 'failure'], [7200, 'success'], [10800, 'success']]) {
    const game = isolatedGame();
    game.ticks = ticks;
    game.addProjectile('gift', game.player.x, game.player.y, 0, 0);
    game.step();
    assert.equal(game.outcome, expected);
    assert.equal(game.elapsed, ticks * TICK_SECONDS);
    const previous = game.elapsed;
    game.step({ x: 1, y: 1 });
    assert.equal(game.elapsed, previous);
  }
});

test('surviving the two-minute boundary never ends the game or sets a success notification state', () => {
  const game = isolatedGame();
  game.ticks = 7199;
  game.step();
  assert.equal(game.elapsed, 120);
  assert.equal(game.outcome, null);
  game.step();
  assert.equal(game.outcome, null);
});

test('swept collisions catch fast bullets and classify an impact before the two-minute boundary correctly', () => {
  const game = isolatedGame();
  game.ticks = 7199;
  game.addProjectile('gift', game.player.x - 100, game.player.y, 12000, 0);
  game.step();
  assert.equal(game.outcome, 'failure');
  assert.ok(game.elapsed > 119.98 && game.elapsed < 120);
  const miss = isolatedGame();
  miss.addProjectile('gift', miss.player.x - 100, miss.player.y + 20, 12000, 0);
  miss.step();
  assert.equal(miss.outcome, null);
});

test('movement is normalized diagonally and stays inside the playfield below Santa', () => {
  const straight = isolatedGame();
  const diagonal = isolatedGame();
  const start = { ...straight.player };
  straight.step({ x: 1, y: 0 });
  diagonal.step({ x: 1, y: -1 });
  assert.ok(Math.abs((straight.player.x - start.x)
    - Math.hypot(diagonal.player.x - start.x, diagonal.player.y - start.y)) < 1e-10);
  for (let index = 0; index < 600; index += 1) diagonal.step({ x: -1, y: -1 });
  assert.equal(diagonal.player.y, ARENA.ceiling);
  assert.ok(diagonal.player.x > 0);
  for (let index = 0; index < 600; index += 1) diagonal.step({ x: 1, y: 1 });
  assert.ok(diagonal.player.x < ARENA.width);
  assert.ok(diagonal.player.y < ARENA.height);
});

test('three minutes has a further six-percent gentler attack pace and keeps accelerating afterward', () => {
  const levels = [0, 30, 60, 120, 180, 240, 300, 600].map(difficultyAt);
  for (let index = 1; index < levels.length; index += 1) {
    assert.ok(levels[index].giftInterval <= levels[index - 1].giftInterval);
    assert.ok(levels[index].speed >= levels[index - 1].speed);
    assert.ok(levels[index].giftCount >= levels[index - 1].giftCount);
  }
  const threeMinutes = levels[4];
  assert.deepEqual(threeMinutes, {
    giftInterval: 0.69 / (0.95 * 0.94), giftCount: 7, speed: 210 * (0.95 * 0.94),
    deerInterval: 3.8 / (0.95 * 0.94), deerSpeed: 375 * (0.95 * 0.94),
    bombInterval: 4.6 / (0.95 * 0.94), burstCount: 17,
  });
  assert.ok(difficultyAt(240).speed > threeMinutes.speed);
  assert.ok(difficultyAt(300).speed > difficultyAt(240).speed);
  assert.ok(difficultyAt(900).speed > difficultyAt(600).speed);
  assert.ok(difficultyAt(900).deerSpeed > difficultyAt(600).deerSpeed);
});

test('gentler attack introductions and three-minute volleys retain escape warnings and single bombs', () => {
  for (const [seconds, kind] of [[2, 'gift'], [36, 'deer'], [90, 'bomb']]) {
    const game = new SantaGame(() => 0.5);
    if (kind !== 'gift') game.nextGift = Infinity;
    if (kind !== 'deer') game.nextDeer = Infinity;
    if (kind !== 'bomb') game.nextBomb = Infinity;
    game.ticks = seconds * 60 - 1;
    game.step();
    assert.equal(game.projectiles.length + game.warnings.length, 0);
    game.step();
    assert.ok(game.projectiles.length + game.warnings.length > 0, `${kind} never started`);
  }
  const game = isolatedGame();
  game.ticks = 180 * 60;
  game.gifts(difficultyAt(game.elapsed));
  assert.equal(game.projectiles.length, 7);
  assert.ok(game.projectiles.every(({ vx, vy }) => Math.abs(Math.hypot(vx, vy) - 187.53) < 1e-8));
  game.deer();
  assert.equal(game.warnings[0].remaining, 0.775);
  game.projectiles = [];
  game.bombs();
  assert.equal(game.projectiles.length, 1);
  game.projectiles = [];
  game.ticks = 300 * 60;
  game.bombs();
  assert.equal(game.projectiles.length, 2);
});

test('touch targets move at keyboard speed without teleporting or overshooting a nearby point', () => {
  const keyboard = isolatedGame();
  const touch = isolatedGame();
  const start = { ...touch.player };
  const target = { x: start.x + 200, y: start.y - 200 };
  for (let tick = 0; tick < 30; tick += 1) {
    keyboard.step({ x: 1, y: -1 });
    touch.step({ target });
  }
  assert.ok(Math.abs(touch.player.x - keyboard.player.x) < 1e-8);
  assert.ok(Math.abs(touch.player.y - keyboard.player.y) < 1e-8);
  assert.ok(Math.abs(Math.hypot(touch.player.x - start.x, touch.player.y - start.y) - 132.5) < 1e-8);
  const nearby = { x: touch.player.x + 0.1, y: touch.player.y - 0.2 };
  touch.step({ target: nearby });
  assert.deepEqual(touch.player, nearby);
  touch.step({ target: nearby });
  assert.deepEqual(touch.player, nearby);
  const released = { ...touch.player };
  touch.step();
  assert.deepEqual(touch.player, released);
});

test('Rudolph warns before targeting the exact player position, including both corners', () => {
  for (const x of [18, 360, 702]) {
    const game = isolatedGame();
    game.player.x = x;
    game.deer();
    assert.equal(game.projectiles.length, 0);
    assert.equal(game.warnings[0].lanes.length, 6);
    assert.ok(game.warnings[0].lanes.includes(x));
    for (let index = 0; index < 30; index += 1) game.step();
    assert.equal(game.projectiles.length, 0);
    for (let index = 0; index < 30; index += 1) game.step();
    assert.equal(game.warnings.length, 0);
    assert.equal(game.projectiles.filter((item) => item.kind === 'deer').length, 18);
    assert.ok(game.projectiles.some((item) => item.kind === 'deer' && item.x === x));
  }
});

test('gift volleys alternate aimed fans, crossfire, curtains and rotating rings', () => {
  const game = isolatedGame();
  const signatures = [];
  for (let pattern = 0; pattern < 4; pattern += 1) {
    game.projectiles = [];
    game.gifts(difficultyAt(90));
    signatures.push(JSON.stringify(game.projectiles.map(({ x, vx, vy }) => [x, vx, vy])));
  }
  assert.equal(new Set(signatures).size, 4);
});

test('standing still in any corner is hit within 25 seconds rather than remaining a safe spot', () => {
  for (const x of [18, 702]) {
    for (const y of [150, 818]) {
      const game = new SantaGame(() => 0.5);
      game.player = { x, y };
      for (let tick = 0; tick < 25 * 60 && !game.outcome; tick += 1) game.step();
      assert.equal(game.outcome, 'failure', `Corner ${x},${y} was safe`);
    }
  }
});
test('gift bombs explode into radial projectiles and entity caps prevent unbounded growth', () => {
  const game = isolatedGame();
  game.addProjectile('bomb', 360, 250, 0, 0, { fuse: TICK_SECONDS });
  game.step();
  assert.ok(game.projectiles.length >= 12);
  assert.ok(game.projectiles.every((item) => item.kind === 'spark'));
  assert.ok(game.projectiles.some((item) => item.vy < 0));
  assert.ok(game.projectiles.some((item) => item.vy > 0));
  for (let index = 0; index < MAX_PROJECTILES * 2; index += 1) {
    game.addProjectile('gift', 0, 0, 0, 1);
  }
  assert.equal(game.projectiles.length, MAX_PROJECTILES);
});

test('full late-game attack scheduling stays bounded during sustained play', () => {
  const game = new SantaGame(() => 0.5);
  game.ticks = 300 * 60;
  for (let index = 0; index < 90 * 60; index += 1) {
    game.step({ x: Math.sin(index / 80), y: Math.cos(index / 120) });
    assert.ok(game.projectiles.length <= MAX_PROJECTILES);
    assert.ok(game.warnings.length <= 1);
    if (game.outcome) {
      assert.equal(game.outcome, 'success');
      game.outcome = null;
      game.endedAt = null;
      game.projectiles = game.projectiles.filter((item) => (
        Math.hypot(item.x - game.player.x, item.y - game.player.y) > 40
      ));
    }
  }
});

test('time labels retain whole minutes above five minutes', () => {
  assert.equal(formatSurvivalRecord(300123), '05:00');
  assert.equal(formatSurvivalRecord(1001), '00:01');
  assert.equal(formatSurvivalTime(0), '00:00');
  assert.equal(formatSurvivalTime(299.99), '04:59');
  assert.equal(formatSurvivalTime(300), '05:00');
  assert.equal(formatSurvivalTime(361.99), '06:01');
});
