import test from 'node:test';
import assert from 'node:assert/strict';
import SantaAudio from '../scripts/off-record-santa-audio.js';

function fakeContext(state = 'running') {
  const parameter = () => ({
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  });
  return {
    state, currentTime: 0, destination: {}, oscillators: [], resumes: 0,
    createGain() {
      return { gain: parameter(), connect() {}, disconnect() {} };
    },
    createOscillator() {
      const oscillator = {
        frequency: parameter(), connect() {}, disconnect() {},
        start() {}, stop() {},
      };
      this.oscillators.push(oscillator);
      return oscillator;
    },
    async resume() { this.resumes += 1; this.state = 'running'; },
    async close() { this.state = 'closed'; },
  };
}

test('gesture unlocking can resume again and mute/pause remove voices and the single music scheduler', async () => {
  const context = fakeContext();
  const audio = new SantaAudio(assert.fail, () => context);
  try {
    await audio.unlock();
    context.state = 'suspended';
    await audio.unlock();
    assert.equal(context.resumes, 1);
    await audio.play();
    const timer = audio.timer;
    await audio.play();
    assert.equal(audio.timer, timer);
    assert.ok(audio.voices.size > 0);
    await audio.setMuted(true);
    assert.equal(audio.timer, null);
    assert.equal(audio.voices.size, 0);
    audio.effect('bomb');
    assert.equal(audio.voices.size, 0);
    await audio.setMuted(false);
    assert.ok(audio.voices.size > 0);
    assert.notEqual(audio.timer, null);
    audio.pause();
    assert.equal(audio.timer, null);
    assert.equal(audio.voices.size, 0);
  } finally { await audio.destroy(); }
  assert.equal(context.state, 'closed');
});

test('repeated effects are throttled, simultaneous voices are capped, and endings leave no music timer', async () => {
  const context = fakeContext();
  const audio = new SantaAudio(assert.fail, () => context);
  try {
    await audio.unlock();
    audio.effect('gift');
    audio.effect('gift');
    assert.equal(audio.voices.size, 1);
    audio.effect('deer');
    assert.equal(audio.voices.size, 4);
    for (let index = 0; index < 100; index += 1) {
      context.currentTime += 0.1;
      audio.effect('bomb');
    }
    assert.equal(audio.voices.size, 24);
    await audio.play();
    audio.end(true);
    assert.equal(audio.timer, null);
    assert.ok(audio.voices.size > 0 && audio.voices.size <= 5);
  } finally { await audio.destroy(); }
  assert.equal(audio.voices.size, 0);
});

test('a late audio unlock cannot restart music after pause or disposal', async () => {
  const context = fakeContext('suspended');
  let release;
  context.resume = () => new Promise((resolve) => { release = resolve; });
  const audio = new SantaAudio(assert.fail, () => context);
  const playing = audio.play();
  audio.pause();
  await audio.destroy();
  release();
  await playing;
  assert.equal(audio.timer, null);
  assert.equal(context.oscillators.length, 0);
});

test('unavailable or rejected audio reports an explicit error once without preventing silent play', async () => {
  for (const createContext of [
    () => { throw new Error('Unsupported audio'); },
    () => ({ ...fakeContext('suspended'), resume: async () => { throw new Error('Audio blocked'); } }),
  ]) {
    const errors = [];
    const audio = new SantaAudio((error) => errors.push(error.message), createContext);
    try {
      assert.equal(await audio.unlock(), false);
      await audio.play();
      assert.equal(errors.length, 1);
      assert.equal(audio.timer, null);
    } finally { await audio.destroy(); }
  }
});
