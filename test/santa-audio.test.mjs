import test from 'node:test';
import assert from 'node:assert/strict';
import SantaAudio from '../scripts/off-record-santa-audio.js';

function fakeContext(state = 'running') {
  const parameter = () => ({
    values: [], ramps: [],
    setValueAtTime(value, at) { this.values.push([value, at]); },
    exponentialRampToValueAtTime(value, at) { this.ramps.push([value, at]); },
  });
  return {
    state, currentTime: 0, destination: {}, oscillators: [], resumes: 0,
    createGain() {
      return { gain: parameter(), connect() {}, disconnect() {} };
    },
    createOscillator() {
      const oscillator = {
        frequency: parameter(), connect() {}, disconnect() {},
        start(at) { this.startedAt = at; },
        stop(at) { this.stoppedAt = at; },
      };
      this.oscillators.push(oscillator);
      return oscillator;
    },
    async resume() { this.resumes += 1; this.state = 'running'; },
    async close() { this.state = 'closed'; },
    advanceTo(time) {
      this.currentTime = time;
      this.oscillators.forEach((node) => {
        if (node.onended && node.stoppedAt <= time) {
          const ended = node.onended;
          node.onended = null;
          ended();
        }
      });
    },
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

test('the 180 BPM song plays the full verse and chorus before restarting, including the phrase rest', async () => {
  const context = fakeContext();
  const audio = new SantaAudio(assert.fail, () => context);
  try {
    await audio.play();
    let scheduled = 0;
    while (audio.beat <= 128) {
      assert.ok(scheduled < 150, 'Song never completed its verse and chorus');
      context.advanceTo(audio.nextNote - 0.1);
      audio.schedule();
      assert.ok(audio.voices.size <= 24);
      scheduled += 1;
    }
    const melody = context.oscillators.filter((node) => node.type === 'triangle');
    const pitches = melody.map((node) => Math.round(69 + 12 * Math.log2(node.frequency.values[0][0] / 440)));
    assert.deepEqual(pitches.slice(0, 4), [67, 76, 74, 72]);
    const quarter = melody[1].startedAt - melody[0].startedAt;
    assert.ok(Math.abs(quarter - 1 / 3) < 1e-8, 'BGM should play at 180 BPM');
    const pitchAtBeat = (beat) => {
      const index = melody.findIndex((node) => Math.abs(node.startedAt - beat * quarter) < 1e-8);
      return index === -1 ? null : pitches[index];
    };
    assert.equal(pitchAtBeat(62), null, 'The verse should breathe before the chorus');
    assert.deepEqual([64, 65, 66, 68, 69, 70, 72, 73, 74, 75].map(pitchAtBeat),
      [76, 76, 76, 76, 76, 76, 76, 79, 72, 74]);
    assert.equal(pitchAtBeat(124), 72, 'The chorus should reach its closing tonic');
    assert.equal(pitchAtBeat(128), 67, 'Only the complete song should loop back to the verse');
    assert.ok(Math.abs(melody.at(-1).startedAt - 128 / 3) < 1e-8);
    assert.ok(context.oscillators.every((node) => node.frequency.values[0][0] > 0));
  } finally { await audio.destroy(); }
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
    assert.ok(audio.voices.size > 0 && audio.voices.size <= 24);
  } finally { await audio.destroy(); }
  assert.equal(audio.voices.size, 0);
});

test('failure descends with an impact while success rises into a chord, and both stop music', async () => {
  for (const success of [false, true]) {
    const context = fakeContext();
    const audio = new SantaAudio(assert.fail, () => context);
    try {
      await audio.play();
      const music = [...context.oscillators];
      audio.end(success);
      const ending = context.oscillators.slice(music.length);
      assert.equal(audio.timer, null);
      assert.ok(music.every((node) => node.stoppedAt === undefined));
      const melody = ending.filter((node) => node.type === 'triangle');
      const pitches = melody.map((node) => node.frequency.values[0][0]);
      assert.equal(pitches.length, 4);
      assert.ok(pitches.slice(1).every((hz, index) => (success ? hz > pitches[index] : hz < pitches[index])));
      assert.equal(ending.some((node) => node.type === 'square'), !success);
      assert.equal(ending.some((node) => node.type === 'sine'), success);
      assert.ok(Math.max(...ending.map((node) => node.stoppedAt)) >= 0.9);
      await audio.setMuted(true);
      audio.end(success);
      assert.equal(context.oscillators.length, music.length + ending.length);
      assert.equal(audio.voices.size, 0);
    } finally { await audio.destroy(); }
  }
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
