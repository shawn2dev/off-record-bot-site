// MIDI pitch and beat pairs for the public-domain Jingle Bells verse and refrain.
const VERSE = [
  [67, 1], [76, 1], [74, 1], [72, 1],
  [67, 3], [67, 0.5], [67, 0.5],
  [67, 1], [76, 1], [74, 1], [72, 1],
  [69, 4],
  [69, 1], [77, 1], [76, 1], [74, 1],
  [71, 4],
  [79, 1], [79, 1], [77, 1], [74, 1],
  [76, 4],
  [67, 1], [76, 1], [74, 1], [72, 1],
  [67, 4],
  [67, 1], [76, 1], [74, 1], [72, 1],
  [69, 3], [69, 1],
  [69, 1], [77, 1], [76, 1], [74, 1],
  [79, 1], [79, 1], [79, 1], [79, 1],
  [81, 1], [79, 1], [77, 1], [74, 1],
  [72, 2], [null, 2],
];
const REFRAIN = [
  [76, 1], [76, 1], [76, 2],
  [76, 1], [76, 1], [76, 2],
  [76, 1], [79, 1], [72, 1], [74, 1],
  [76, 4],
  [77, 1], [77, 1], [77, 1], [77, 1],
  [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5],
  [76, 1], [74, 1], [74, 1], [76, 1],
  [74, 2], [79, 2],
  [76, 1], [76, 1], [76, 2],
  [76, 1], [76, 1], [76, 2],
  [76, 1], [79, 1], [72, 1], [74, 1],
  [76, 4],
  [77, 1], [77, 1], [77, 1], [77, 1],
  [77, 1], [76, 1], [76, 1], [76, 0.5], [76, 0.5],
  [79, 1], [79, 1], [77, 1], [74, 1],
  [72, 4],
];
const MELODY = [...VERSE, ...REFRAIN];
const BASS = [
  48, 48, 48, 53, 53, 55, 55, 48, 48, 48, 48, 53, 53, 48, 55, 48,
  48, 48, 48, 48, 53, 48, 55, 55, 48, 48, 48, 48, 53, 48, 55, 48,
];
const BEAT_SECONDS = 60 / 180;
const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

export default class SantaAudio {
  constructor(onError, createContext = () => {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('Web Audio is unavailable.');
    return new Context();
  }) {
    this.onError = onError;
    this.createContext = createContext;
    this.context = null;
    this.output = null;
    this.pending = null;
    this.voices = new Set();
    this.lastEffect = new Map();
    this.timer = null;
    this.playing = false;
    this.muted = false;
    this.failed = false;
    this.destroyed = false;
  }

  async unlock() {
    if (this.destroyed || this.failed || this.muted) return false;
    if (this.pending) return this.pending;
    const pending = (async () => {
      try {
        if (!this.context) {
          this.context = this.createContext();
          this.output = this.context.createGain();
          this.output.gain.value = 0.25;
          this.output.connect(this.context.destination);
        }
        if (this.context.state !== 'running') await this.context.resume();
        if (!this.destroyed && this.context.state !== 'running') {
          throw new Error('Web Audio could not start.');
        }
        return !this.destroyed;
      } catch (error) {
        this.failed = true;
        this.stopOutput();
        this.onError(error);
        return false;
      }
    })();
    this.pending = pending;
    try { return await pending; } finally {
      if (this.pending === pending) this.pending = null;
    }
  }

  tone(hz, duration, volume, type = 'triangle', at = this.context.currentTime, endHz = hz) {
    if (this.destroyed || this.muted || this.voices.size >= 24) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(hz, at);
    oscillator.frequency.exponentialRampToValueAtTime(endHz, at + duration);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(gain);
    gain.connect(this.output);
    const voice = { oscillator, gain };
    this.voices.add(voice);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
      this.voices.delete(voice);
    };
    oscillator.start(at);
    oscillator.stop(at + duration);
  }

  stopOutput() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.voices.forEach(({ oscillator, gain }) => {
      oscillator.onended = null;
      oscillator.stop();
      oscillator.disconnect();
      gain.disconnect();
    });
    this.voices.clear();
  }

  schedule() {
    const now = this.context.currentTime;
    if (this.nextNote < now - 0.25) this.nextNote = now;
    while (this.nextNote < now + 0.15) {
      const [pitch, beats] = MELODY[this.note % MELODY.length];
      if (pitch !== null) {
        this.tone(frequency(pitch), beats * BEAT_SECONDS * 0.85, 0.09, 'triangle', this.nextNote);
      }
      if (this.beat % 4 === 0) {
        this.tone(frequency(BASS[Math.floor(this.beat / 4) % BASS.length]), BEAT_SECONDS * 2.8, 0.07, 'sine', this.nextNote);
      }
      this.note += 1;
      this.beat += beats;
      this.nextNote += beats * BEAT_SECONDS;
    }
  }

  async play() {
    this.playing = true;
    if (!(await this.unlock()) || !this.playing || this.muted || this.timer !== null) return;
    this.nextNote = this.context.currentTime;
    this.note = 0;
    this.beat = 0;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 100);
  }

  pause() {
    this.playing = false;
    this.stopOutput();
  }

  async setMuted(muted) {
    this.muted = muted;
    this.stopOutput();
    if (!muted && this.playing) await this.play();
    else if (!muted) await this.unlock();
  }

  effect(kind) {
    if (this.destroyed || this.muted || !this.context || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    if (now - (this.lastEffect.get(kind) ?? -Infinity) < 0.09) return;
    this.lastEffect.set(kind, now);
    if (kind === 'gift') this.tone(1000, 0.075, 0.08, 'triangle', now, 550);
    else if (kind === 'bomb') this.tone(110, 0.3, 0.14, 'sawtooth', now, 28);
    else if (kind === 'hit') this.tone(240, 0.28, 0.12, 'square', now, 45);
    else if (kind === 'deer') {
      for (let index = 0; index < 3; index += 1) {
        this.tone(150, 0.055, 0.09, 'square', now + index * 0.085, 65);
      }
    }
  }

  end(success) {
    this.pause();
    if (this.destroyed || this.muted || !this.context || this.context.state !== 'running') return;
    if (!success) this.effect('hit');
    const now = this.context.currentTime;
    const notes = success ? [72, 76, 79, 84] : [64, 60, 55, 48];
    notes.forEach((note, index) => {
      const last = index === notes.length - 1;
      const hz = frequency(note);
      this.tone(
        hz,
        last ? 0.55 : 0.18,
        0.12,
        'triangle',
        now + (success ? 0 : 0.18) + index * (success ? 0.12 : 0.16),
        last && !success ? hz * 0.7 : hz,
      );
    });
    if (success) {
      [60, 64, 67].forEach((note) => {
        this.tone(frequency(note), 0.55, 0.05, 'sine', now + 0.36);
      });
    }
  }

  async destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pause();
    this.output?.disconnect();
    if (this.context && this.context.state !== 'closed') {
      try { await this.context.close(); } catch (error) { this.onError(error); }
    }
  }
}
