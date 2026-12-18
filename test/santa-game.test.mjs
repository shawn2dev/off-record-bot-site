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

test('one hit fails before five minutes, succeeds exactly at and after it, and freezes the result', () => {
  for (const [ticks, expected] of [[17999, 'failure'], [18000, 'success'], [27000, 'success']]) {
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

test('surviving the five-minute boundary never ends the game or sets a success notification state', () => {
  const game = isolatedGame();
  game.ticks = 17999;
  game.step();
  assert.equal(game.elapsed, 300);
  assert.equal(game.outcome, null);
  game.step();
  assert.equal(game.outcome, null);
});

test('swept collisions catch fast bullets and classify an impact before the five-minute boundary correctly', () => {
  const game = isolatedGame();
  game.ticks = 17999;
  game.addProjectile('gift', game.player.x - 100, game.player.y, 12000, 0);
  game.step();
  assert.equal(game.outcome, 'failure');
  assert.ok(game.elapsed > 299.98 && game.elapsed < 300);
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

test('difficulty ramps monotonically and five-minute gift density is over eight times the opening', () => {
  const levels = [0, 60, 120, 180, 240, 300, 360].map(difficultyAt);
  for (let index = 1; index < levels.length; index += 1) {
    assert.ok(levels[index].giftInterval <= levels[index - 1].giftInterval);
    assert.ok(levels[index].speed >= levels[index - 1].speed);
    assert.ok(levels[index].giftCount >= levels[index - 1].giftCount);
  }
  const initial = levels[0];
  const fiveMinutes = levels[5];
  assert.ok((fiveMinutes.giftCount / fiveMinutes.giftInterval)
    > (initial.giftCount / initial.giftInterval) * 8);
  assert.ok(fiveMinutes.speed > initial.speed * 2);
  assert.deepEqual(difficultyAt(3600), difficultyAt(360));
});

test('Rudolph charges warn first and leave two adjacent lanes including the player lane open', () => {
  const game = isolatedGame();
  game.deer();
  assert.equal(game.projectiles.length, 0);
  const safeLane = Math.floor(game.player.x / 90);
  assert.equal(game.warnings[0].lanes.length, 6);
  assert.ok(!game.warnings[0].lanes.includes((safeLane + 0.5) * 90));
  for (let index = 0; index < 30; index += 1) game.step();
  assert.equal(game.projectiles.length, 0);
  for (let index = 0; index < 30; index += 1) game.step();
  assert.equal(game.warnings.length, 0);
  assert.equal(game.projectiles.filter((item) => item.kind === 'deer').length, 18);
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
  assert.equal(formatSurvivalRecord(300123), '05:00.123');
  assert.equal(formatSurvivalRecord(1001), '00:01.001');
  assert.equal(formatSurvivalTime(0), '00:00');
  assert.equal(formatSurvivalTime(299.99), '04:59');
  assert.equal(formatSurvivalTime(300), '05:00');
  assert.equal(formatSurvivalTime(361.99), '06:01');
});
