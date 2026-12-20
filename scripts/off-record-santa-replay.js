import ApiError from './off-record-error.js';
import { MAX_RUN_TICKS } from './off-record-santa-engine.js';

const invalid = () => { throw new ApiError('santaReplayInvalid'); };
export function replayInput(input) {
  return input.target
    ? { x: 0, y: 0, target: { x: Math.fround(input.target.x), y: Math.fround(input.target.y) } }
    : { x: input.x, y: input.y };
}
const direction = (input) => (input.x + 1) * 3 + input.y + 1;
function base64(bytes) {
  let text = '';
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    text += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  }
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export class SantaRecorder {
  constructor() {
    this.bytes = new Uint8Array(MAX_RUN_TICKS * 16);
    this.view = new DataView(this.bytes.buffer);
    this.count = 0;
    this.ticks = 0;
    this.previous = { x: 0, y: 0 };
  }

  record(input) {
    if (this.ticks >= MAX_RUN_TICKS) invalid();
    const actual = replayInput(input);
    const { previous } = this;
    if (direction(actual) !== direction(previous)
      || Boolean(actual.target) !== Boolean(previous.target)
      || actual.target?.x !== previous.target?.x || actual.target?.y !== previous.target?.y) {
      const offset = this.count * 16;
      this.view.setUint32(offset, this.ticks, true);
      this.view.setUint8(offset + 4, direction(actual));
      this.view.setUint8(offset + 5, Number(Boolean(actual.target)));
      this.view.setFloat32(offset + 8, actual.target?.x ?? 0, true);
      this.view.setFloat32(offset + 12, actual.target?.y ?? 0, true);
      this.count += 1;
      this.previous = actual;
    }
    this.ticks += 1;
    return actual;
  }

  async encode() {
    const stream = new Blob([this.bytes.subarray(0, this.count * 16)]).stream()
      .pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    return { ticks: this.ticks, input: base64(bytes) };
  }
}

export async function readReplay(record) {
  if (!record || record.rulesVersion !== 4 || !Number.isInteger(record.seed)
    || record.seed < 0 || record.seed > 4294967295 || !Number.isInteger(record.ticks)
    || record.ticks < 1 || record.ticks > MAX_RUN_TICKS || typeof record.input !== 'string'
    || record.input.length > 800000 || !/^[A-Za-z0-9_-]+$/.test(record.input)
    || !Number.isSafeInteger(record.elapsedMs)
    || record.elapsedMs < 0 || record.elapsedMs > 600000) invalid();
  const text = atob(record.input.replace(/-/g, '+').replace(/_/g, '/'));
  const compressed = Uint8Array.from(text, (character) => character.charCodeAt(0));
  const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_RUN_TICKS * 16) {
        // eslint-disable-next-line no-await-in-loop
        await reader.cancel();
        invalid();
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('santaReplayInvalid');
  }
  if (length % 16 || length / 16 > record.ticks) invalid();
  const bytes = new Uint8Array(length);
  let offset = 0;
  chunks.forEach((chunk) => { bytes.set(chunk, offset); offset += chunk.length; });
  const view = new DataView(bytes.buffer);
  const events = [];
  let previous = -1;
  for (offset = 0; offset < length; offset += 16) {
    const tick = view.getUint32(offset, true);
    const code = view.getUint8(offset + 4);
    const touch = view.getUint8(offset + 5);
    const x = view.getFloat32(offset + 8, true); const
      y = view.getFloat32(offset + 12, true);
    if (tick <= previous || tick >= record.ticks || code > 8 || touch > 1
      || view.getUint16(offset + 6, true) !== 0
      || (touch ? code !== 4 || !Number.isFinite(x) || !Number.isFinite(y)
        || x < 18 || x > 702 || y < 150 || y > 818 : x !== 0 || y !== 0)) invalid();
    events.push({
      tick,
      input: touch ? { x: 0, y: 0, target: { x, y } }
        : { x: Math.floor(code / 3) - 1, y: (code % 3) - 1 },
    });
    previous = tick;
  }
  return { ...record, events };
}
