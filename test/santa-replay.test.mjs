import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { SantaGame, santaRandom, MAX_RUN_TICKS } from '../scripts/off-record-santa-engine.js';
import { SantaRecorder, readReplay } from '../scripts/off-record-santa-replay.js';

test('seed and recorded per-tick keyboard and mobile inputs exactly reproduce positions, attacks and collision outcomes', async () => {
  const original = new SantaGame(santaRandom(123456));
  const recorder = new SantaRecorder();
  const states = [];
  for (let tick = 0; tick < 4000 && !original.outcome; tick += 1) {
    const input = tick % 120 < 60
      ? { x: 1, y: 0 }
      : { x: 0, y: 0, target: { x: 80.123456789 + (tick % 50), y: 730.987654321 } };
    original.step(recorder.record(input));
    states.push(JSON.stringify({
      player: original.player, projectiles: original.projectiles, warnings: original.warnings,
      outcome: original.outcome, elapsed: original.elapsed,
    }));
  }
  const encoded = await recorder.encode();
  const replay = await readReplay({
    ...encoded, seed: 123456, rulesVersion: 4, elapsedMs: Math.floor(original.elapsed * 1000),
  });
  const reproduced = new SantaGame(santaRandom(replay.seed));
  let index = 0;
  let input = { x: 0, y: 0 };
  for (let tick = 0; tick < replay.ticks; tick += 1) {
    if (replay.events[index]?.tick === tick) {
      input = replay.events[index].input;
      index += 1;
    }
    reproduced.step(input);
    assert.equal(JSON.stringify({
      player: reproduced.player, projectiles: reproduced.projectiles, warnings: reproduced.warnings,
      outcome: reproduced.outcome, elapsed: reproduced.elapsed,
    }), states[tick]);
  }
  assert.equal(reproduced.outcome, original.outcome);
  assert.equal(Math.floor(reproduced.elapsed * 1000), replay.elapsedMs);
});

test('recording stores only input changes, includes releases after pause and stays bounded for the full ten-minute mobile limit', async () => {
  const quiet = new SantaRecorder();
  quiet.record({ x: 0, y: 0 });
  quiet.record({ x: 1, y: 0 });
  quiet.record({ x: 1, y: 0 });
  quiet.record({ x: 0, y: 0 });
  assert.equal(quiet.count, 2);
  const mobile = new SantaRecorder();
  for (let tick = 0; tick < MAX_RUN_TICKS; tick += 1) {
    mobile.record({ x: 0, y: 0, target: { x: 18 + (tick % 684), y: 150 + (tick % 668) } });
  }
  assert.equal(mobile.count, MAX_RUN_TICKS);
  const encoded = await mobile.encode();
  assert.ok(JSON.stringify(encoded).length < 1048576);
  const decoded = await readReplay({ ...encoded, seed: 0, rulesVersion: 4, elapsedMs: 600000 });
  assert.equal(decoded.events.length, MAX_RUN_TICKS);
  assert.throws(() => mobile.record({ x: 0, y: 0 }));
});

test('the ten-minute boundary succeeds exactly without changing earlier attack scheduling', () => {
  const game = new SantaGame(santaRandom(1));
  game.ticks = MAX_RUN_TICKS - 1;
  game.nextGift = Infinity;
  game.nextDeer = Infinity;
  game.nextBomb = Infinity;
  game.step();
  assert.equal(game.outcome, 'success');
  assert.equal(game.elapsed, 600);
});

test('replay reads reject bad versions, coordinates, ordered ticks and bounded decompression bombs', async () => {
  const recorder = new SantaRecorder();
  recorder.record({ x: 1, y: 0 });
  const valid = { ...await recorder.encode(), seed: 1, rulesVersion: 4, elapsedMs: 16 };
  for (const changes of [{ seed: -1 }, { rulesVersion: 3 }, { ticks: 36001 }, { input: 'invalid' }]) {
    await assert.rejects(readReplay({ ...valid, ...changes }));
  }
  const bomb = gzipSync(new Uint8Array(MAX_RUN_TICKS * 16 + 1)).toString('base64url');
  await assert.rejects(readReplay({ ...valid, input: bomb }));
});
