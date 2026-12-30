// A finished game file, played from Node the way the page plays it. Also pictures of it, as PNG files.

import { readFileSync } from "node:fs";
import { brotliCompressSync, constants, deflateSync } from "node:zlib";

/** The picture. */
export const WIDE = 384;
export const HIGH = 288;
/** The grid of the rules, and of the pointer. */
export const GRID_WIDE = 192;
export const GRID_HIGH = 144;
export const HERE = new URL("..", import.meta.url);

/** The letters of the colours, and what they look like. */
export const COLOURS = JSON.parse(readFileSync(new URL("colours.json", HERE), "utf8"));

/** The words at the front of the memory of a game, in the order of kit/head.blood. */
const HEAD = ["score", "mark", "over", "sound", "time", "seed", "calm", "held", "pressed", "x", "y", "level", "tempo", "help"];
const GUARD = 64;
const modules = new Map();

function load(name) {
  if (!modules.has(name)) {
    const bytes = readFileSync(new URL(`built/${name}.wasm`, HERE));
    modules.set(name, { bytes, module: new WebAssembly.Module(bytes) });
  }
  return modules.get(name);
}

export function facts(name) {
  const { bytes, module } = load(name);
  const packed = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
  return {
    bytes: bytes.length,
    packed: packed.length,
    imports: WebAssembly.Module.imports(module).map((one) => `${one.module}.${one.name}`),
    exports: WebAssembly.Module.exports(module).map((one) => one.name),
  };
}

/** One game that is being played, from `level` on. `dirt` is what lies in its memory before it begins. */
export class Play {
  constructor(name, seed, { calm = 0, help = 0, dirt = 0, level = 1 } = {}) {
    const instance = new WebAssembly.Instance(load(name).module, {});
    this.game = instance.exports;
    this.game.__wasm_call_ctors?.();
    this.size = this.game.g_size() >>> 0;
    this.state = this.game.blood_alloc(this.size + GUARD, 16) >>> 0;
    this.picture = this.game.blood_alloc(WIDE * HIGH + GUARD, 16) >>> 0;
    this.pages = this.game.memory.buffer.byteLength;
    this.bytes().fill(dirt, this.state, this.state + this.size);
    this.bytes().fill(0xa5, this.state + this.size, this.state + this.size + GUARD);
    this.bytes().fill(dirt, this.picture, this.picture + WIDE * HIGH);
    this.bytes().fill(0xa5, this.picture + WIDE * HIGH, this.picture + WIDE * HIGH + GUARD);
    this.game.g_new(this.state, seed >>> 0, calm + help * 2 + level * 256);
    this.steps = 0;
  }

  bytes() {
    return new Uint8Array(this.game.memory.buffer);
  }

  step(buttons = 0, x = 0, y = 0) {
    this.game.g_step(this.state, buttons, x, y);
    this.steps += 1;
  }

  paint() {
    this.game.g_paint(this.state, this.picture, WIDE * HIGH);
  }

  /** What a careful player would do now. */
  robot() {
    const answer = this.game.g_robot(this.state) >>> 0;
    return [answer & 255, (answer >>> 8) & 255, (answer >>> 16) & 255];
  }

  /** What the four voices do at a sixteenth: tune, second voice, bass and drum. */
  music(beat) {
    const answer = this.game.g_music(this.state, beat) >>> 0;
    return [answer & 255, (answer >>> 8) & 255, (answer >>> 16) & 255, answer >>> 24];
  }

  head() {
    const words = new Uint32Array(this.game.memory.buffer, this.state, HEAD.length);
    return Object.fromEntries(HEAD.map((name, i) => [name, words[i]]));
  }

  memory() {
    return this.bytes().slice(this.state, this.state + this.size);
  }

  image() {
    this.paint();
    return this.bytes().slice(this.picture, this.picture + WIDE * HIGH);
  }

  get hasScenes() {
    return typeof this.game.g_scene === "function";
  }

  /** A moment of the story, from 1 to 5, `time` steps after it began. `dirt` is what lies in the picture before. */
  scene(number, time, calm = 0, dirt = 0) {
    this.bytes().fill(dirt, this.picture, this.picture + WIDE * HIGH);
    this.game.g_scene(number, time, calm, this.picture, WIDE * HIGH);
    return this.bytes().slice(this.picture, this.picture + WIDE * HIGH);
  }

  /** Whether the game wrote outside of its memory. */
  isClean() {
    const bytes = this.bytes();
    const after = [this.state + this.size, this.picture + WIDE * HIGH];
    return after.every((from) => bytes.subarray(from, from + GUARD).every((byte) => byte === 0xa5));
  }
}

/** A PNG with one letter of `letters` for each dot, every dot `zoom` times as big. */
export function png(letters, wide, high, zoom = 1) {
  const names = [...Object.keys(COLOURS), " "];
  const place = new Map(names.map((name, i) => [name.charCodeAt(0), i]));
  const row = wide * zoom;
  const raw = Buffer.alloc((row + 1) * high * zoom);
  for (let y = 0; y < high * zoom; y++) {
    const from = Math.floor(y / zoom) * wide;
    for (let x = 0; x < row; x++) {
      raw[y * (row + 1) + 1 + x] = place.get(letters[from + Math.floor(x / zoom)]) ?? names.length;
    }
  }
  const palette = Buffer.from([...names.map((name) => COLOURS[name] ?? "#808080"), "#ff00ff"].flatMap((c) => [
    parseInt(c.slice(1, 3), 16),
    parseInt(c.slice(3, 5), 16),
    parseInt(c.slice(5, 7), 16),
  ]));
  const head = Buffer.alloc(13);
  head.writeUInt32BE(row, 0);
  head.writeUInt32BE(high * zoom, 4);
  head.set([8, 3, 0, 0, 0], 8);
  const parts = [["IHDR", head], ["PLTE", palette], ["IDAT", deflateSync(raw, { level: 9 })], ["IEND", Buffer.alloc(0)]];
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, ...parts.map(([name, data]) => chunk(name, data))]);
}

function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
  const long = Buffer.alloc(4);
  long.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([long, body, sum]);
}

function crc(bytes) {
  let sum = 0xffffffff;
  for (const byte of bytes) {
    sum ^= byte;
    for (let k = 0; k < 8; k++) sum = sum & 1 ? (sum >>> 1) ^ 0xedb88320 : sum >>> 1;
  }
  return (sum ^ 0xffffffff) >>> 0;
}

/** Many pictures of a game on one sheet, `across` in a row. */
export function sheet(images, across, zoom = 1) {
  const gap = 4;
  const down = Math.ceil(images.length / across);
  const wide = across * (WIDE + gap) + gap;
  const high = down * (HIGH + gap) + gap;
  const all = new Uint8Array(wide * high).fill(32);
  images.forEach((image, i) => {
    const left = gap + (i % across) * (WIDE + gap);
    const top = gap + Math.floor(i / across) * (HIGH + gap);
    for (let y = 0; y < HIGH; y++) all.set(image.subarray(y * WIDE, (y + 1) * WIDE), (top + y) * wide + left);
  });
  return png(all, wide, high, zoom);
}
