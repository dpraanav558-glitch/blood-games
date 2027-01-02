// Between a finished game and a page: the file, the frames, the keys, the thumb pads, the sounds, the music, and the card
// with the instructions, the story, the name of the player and the high scores. The page of blood-games uses it (home.js).
//
//   const table = openGame(place, { game, url, colours, letters, kept, sounds, scores, onKeep, onLeave });
//   table.pause();
//   table.close();

import { counts, wishOf } from "./common.js";
import { NAME_LONG, tidyName } from "./names.js";
import { Log } from "./scores.js";

/** The picture. */
const WIDE = 384;
const HIGH = 288;
/** The grid of the rules, and of the pointer. */
const GRID_WIDE = 192;
const GRID_HIGH = 144;
/** Seconds of one step of a game. */
const STEP = 1 / 60;
/** After a game the keys do nothing for so many milliseconds: a key that was meant for the game must not start a new one. */
const BREATH = 700;
/** In a scene of the story the first steps hear no press, for the same reason. */
const SCENE_BREATH = 20;
/** So many milliseconds of each frame go into bringing a game to the moment of its cover. */
const WARM = 5;
/** After so many lost games without a new best the page offers a little help. */
const MANY_LOST = 3;
/** Somebody who has played for so many steps has stayed. */
const MINUTE = 60 * 60;

/** The buttons as the games know them, see kit/head.blood. */
const LEFT = 1;
const RIGHT = 2;
const UP = 4;
const DOWN = 8;
const FIRE = 16;
const ALT = 32;
const TOUCH = 64;
const NEAR = 128;

const KEYS = {
  ArrowLeft: LEFT, KeyA: LEFT,
  ArrowRight: RIGHT, KeyD: RIGHT,
  ArrowUp: UP, KeyW: UP,
  ArrowDown: DOWN, KeyS: DOWN,
  Space: FIRE, Enter: FIRE, KeyX: FIRE,
  KeyZ: ALT, KeyC: ALT,
};

const SVG = "http://www.w3.org/2000/svg";
const clamp = (n, low, high) => Math.min(Math.max(n, low), high);

/** A score with commas, the Indian way: 12,34,567. */
export const points = (n) => new Intl.NumberFormat("en-IN").format(n);

/** Whether the visitor wants less movement. */
export const wantsCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------------------------------------------------------------------------------------------------- The game itself

const files = new Map();

/** The file of a game. It is loaded once, when it is needed for the first time. */
function file(url) {
  if (!files.has(url)) {
    const loading = fetch(url).then(async (answer) => {
      if (!answer.ok) throw new Error(`${url} answers ${answer.status}`);
      return WebAssembly.compile(await answer.arrayBuffer());
    });
    loading.catch(() => files.delete(url));
    files.set(url, loading);
  }
  return files.get(url);
}

/** The memory of a game when it begins, in pieces of 64 KB. It takes more when it needs more. */
const PIECES = 24;

/** The kit that the games were most likely made with, see `expectKit`. */
let expected = "";

/** Tells where the kit of the games lies, as built/games.json has it. Then it is asked for together with the first game, and
    not only after it. Which kit is used is still what the game itself says. */
export function expectKit(url) {
  expected = new URL(url, document.baseURI).href;
}

/** The parts of a game that work together. What many games draw with, such as people and hands, lies in one file, the kit.
    A game says itself which kit it was made with, so an old page and a new game never get the wrong one. */
async function together(url) {
  // When it cannot be had, that shows below, if the game wants this one at all.
  if (expected) file(expected).catch(() => {});
  const game = await file(url);
  const kit = WebAssembly.Module.imports(game).find((one) => one.module.startsWith("kit-"))?.module;
  const memory = new WebAssembly.Memory({ initial: PIECES });
  const around = { env: { memory } };
  if (kit) around[kit] = (await WebAssembly.instantiate(await file(new URL(`${kit}.wasm`, new URL(url, document.baseURI)).href), around)).exports;
  return { memory, ...(await WebAssembly.instantiate(game, around)).exports };
}

/** One running copy of a game, with its memory and its picture. */
export class Machine {
  static async load(url) {
    return new Machine(await together(url));
  }

  constructor(game) {
    game.__wasm_call_ctors?.();
    this.game = game;
    this.size = game.g_size() >>> 0;
    this.state = game.blood_alloc(this.size, 16) >>> 0;
    this.picture = game.blood_alloc(WIDE * HIGH, 16) >>> 0;
  }

  /** Begins a game. The same start with the same keys always gives the same game. `wish` is explained in common.js.
      Returns what the start was. */
  start(seed, wish) {
    const from = { seed: seed >>> 0, wish };
    new Uint8Array(this.game.memory.buffer, this.state, this.size).fill(0);
    this.game.g_new(this.state, from.seed, from.wish);
    return from;
  }

  step(buttons, x, y) {
    this.game.g_step(this.state, buttons, x, y);
  }

  /** A step with the buttons that a careful player would press. */
  stepByRobot() {
    const wish = this.game.g_robot(this.state) >>> 0;
    this.step(wish & 255, (wish >>> 8) & 255, (wish >>> 16) & 255);
  }

  /** The first words of its memory, see kit/head.blood. */
  head() {
    const words = new Uint32Array(this.game.memory.buffer, this.state, 13);
    return { score: words[0], mark: words[1], isOver: words[2] !== 0, sound: words[3], level: words[11], tempo: words[12] };
  }

  /** What begins at a sixteenth note: a byte each for the tune, the second voice, the bass and the drum. */
  music(beat) {
    const word = this.game.g_music?.(this.state, beat) >>> 0;
    return [word & 255, (word >>> 8) & 255, (word >>> 16) & 255, word >>> 24];
  }

  paint() {
    this.game.g_paint(this.state, this.picture, WIDE * HIGH);
    return this.#dots();
  }

  /** Whether the file has pictures for its story. */
  get hasScenes() {
    return typeof this.game.g_scene === "function";
  }

  /** Paints a moment of the story, from 1 to 5, `time` steps after it began. The game that is played does not change. */
  scene(number, time, isCalm) {
    this.game.g_scene(number, time, isCalm ? 1 : 0, this.picture, WIDE * HIGH);
    return this.#dots();
  }

  #dots() {
    return new Uint8Array(this.game.memory.buffer, this.picture, WIDE * HIGH);
  }
}

/** The glass that shows the picture of a game. A letter in the picture is a colour, and so are the codes from 128 on. */
class Glass {
  constructor(canvas, colours) {
    this.canvas = canvas;
    this.small = document.createElement("canvas");
    this.small.width = WIDE;
    this.small.height = HIGH;
    this.ink = this.small.getContext("2d", { alpha: false });
    this.image = this.ink.createImageData(WIDE, HIGH);
    this.dots = new Uint32Array(this.image.data.buffer);
    // The four bytes of a dot are red, green, blue and how solid it is, and the first byte is the lowest one.
    this.inks = new Uint32Array(256).fill(0xff000000);
    for (const [letter, colour] of Object.entries(colours)) {
      const n = parseInt(colour.slice(1), 16);
      this.inks[letter.charCodeAt(0)] = 0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16);
    }
    this.zoom(1);
  }

  /**
   * Fits the picture into a box. A dot takes a whole number of points on the screen when that wastes little room. Else
   * the dots are drawn a bit too big and the browser makes the picture smaller, so that all of them look equally big.
   */
  fit(wide, high) {
    const fine = globalThis.devicePixelRatio || 1;
    const most = Math.min(wide / WIDE, high / HIGH);
    const whole = Math.floor(most * fine) / fine;
    const size = whole > most * 0.93 ? whole : most;
    if (!(size > 0)) return;
    this.zoom(clamp(Math.ceil(size * fine - 0.01), 1, 4));
    this.canvas.style.width = `${WIDE * size}px`;
    this.canvas.style.height = `${HIGH * size}px`;
  }

  /** For a canvas whose size comes from the style sheet. */
  fill() {
    this.zoom(clamp(Math.ceil((this.canvas.clientWidth * (globalThis.devicePixelRatio || 1)) / WIDE - 0.01), 1, 4));
  }

  zoom(times) {
    if (this.canvas.width === WIDE * times && this.brush) return;
    this.canvas.width = WIDE * times;
    this.canvas.height = HIGH * times;
    this.brush = this.canvas.getContext("2d", { alpha: false });
    this.brush.imageSmoothingEnabled = false;
    this.draw();
  }

  show(letters) {
    for (let i = 0; i < letters.length; i++) this.dots[i] = this.inks[letters[i]];
    this.ink.putImageData(this.image, 0, 0);
    this.draw();
  }

  draw() {
    this.brush.drawImage(this.small, 0, 0, this.canvas.width, this.canvas.height);
  }
}

/**
 * Calls `step` 60 times a second and then `paint`, until `step` returns false or the function that comes back is called.
 * On a slow device several steps share one picture.
 */
function run(step, paint) {
  let last = performance.now();
  let spare = 0;
  let next = requestAnimationFrame(frame);
  function frame(now) {
    next = requestAnimationFrame(frame);
    let time = (now - last) / 1000;
    last = now;
    // Most screens show 60 pictures a second, but never exactly. Then every picture is one step, and nothing stutters.
    if (Math.abs(time - STEP) < 0.003) time = STEP;
    // After a hiccup the game goes on from where it was. Nobody should lose for what they could not see.
    spare += Math.min(time, 0.1);
    let steps = 0;
    while (spare > STEP - 1e-6) {
      spare -= STEP;
      steps += 1;
      if (step() === false) {
        cancelAnimationFrame(next);
        break;
      }
    }
    if (steps) paint();
  }
  return () => cancelAnimationFrame(next);
}

/**
 * Shows a game that plays by itself, as the machines in an arcade do while nobody stands in front of them. It begins at
 * the moment of its cover, and the games after it begin somewhere on the way. `isStill` shows only the cover.
 *
 * The way to the cover can be thousands of steps. Done at once it would make the page stumble, so a few are done in each
 * frame. `onShown` hears when the moment is there. The function that comes back ends it at any time.
 */
function playByItself(machine, glass, { cover, mode }, isStill, { onShown = () => {}, onFault = () => {} } = {}) {
  const begin = (seed, level = 1) => machine.start(seed, wishOf({ level, isCalm: isStill }));
  const [seed, steps] = cover;
  let rest = 90;
  const step = () => {
    try {
      if (!machine.head().isOver) {
        machine.stepByRobot();
      } else if (--rest === 0) {
        rest = 90;
        begin(Math.random() * 2 ** 32, mode === "run" ? 1 : 1 + Math.floor(Math.random() * 50));
      }
    } catch (fault) {
      onFault(fault);
      return false;
    }
  };
  let left = steps;
  let frame = 0;
  let stop = () => cancelAnimationFrame(frame);
  const warm = () => {
    try {
      const until = performance.now() + WARM;
      while (left > 0 && !machine.head().isOver && performance.now() < until) {
        machine.stepByRobot();
        left -= 1;
      }
      if (left > 0 && !machine.head().isOver) {
        frame = requestAnimationFrame(warm);
        return;
      }
      glass.show(machine.paint());
    } catch (fault) {
      onFault(fault);
      return;
    }
    onShown();
    if (!isStill) stop = run(step, () => glass.show(machine.paint()));
  };
  begin(seed);
  // Until the moment is there, a screen that is seen shows how the game begins.
  glass.show(machine.paint());
  warm();
  return () => stop();
}

/**
 * Paints a moment of the story 60 times a second. `onStep` hears the time of every step. When the file has a fault there,
 * the picture stands still and `onFault` hears about it: a game can go on without its story.
 */
function playScene(machine, glass, number, isCalm, { onStep = () => {}, onFault = console.error } = {}) {
  let time = 0;
  let isBroken = false;
  const paint = () => {
    try {
      if (!isBroken) glass.show(machine.scene(number, time, isCalm));
    } catch (fault) {
      isBroken = true;
      onFault(fault);
    }
  };
  paint();
  return run(() => {
    time += 1;
    onStep(time);
    return !isBroken;
  }, paint);
}

/**
 * Shows a moment of the story of a game on `canvas`, for the story book. `machine` is the game as `Machine.load` gives it,
 * and one serves all its pictures. With `isStill` it is only one picture. Returns a function that ends it.
 */
export function showScene(canvas, { machine: loading, colours, number, isStill = false, onFault = console.error }) {
  let stop = () => {};
  let isGone = false;
  loading.then((machine) => {
    if (isGone) return;
    if (!machine.hasScenes) throw new Error("the game has no scenes");
    const glass = new Glass(canvas, colours);
    glass.fill();
    if (isStill) glass.show(machine.scene(number, 90, true));
    else stop = playScene(machine, glass, number, wantsCalm(), { onFault });
    canvas.classList.add("is-awake");
  }).catch(onFault);
  return () => {
    isGone = true;
    stop();
  };
}

/** Wakes up the cover of a game: it plays by itself on `canvas`. Returns a function that ends it. */
export function showDemo(canvas, { game, url, colours }) {
  let stop = () => {};
  let isGone = false;
  Machine.load(url).then((machine) => {
    if (isGone) return;
    const glass = new Glass(canvas, colours);
    glass.fill();
    stop = playByItself(machine, glass, game, false, { onShown: () => canvas.classList.add("is-awake") });
  }).catch(() => {
    // The cover stays as it is. Whoever opens the game reads what is wrong.
  });
  return () => {
    isGone = true;
    stop();
  };
}

// ------------------------------------------------------------------------------------------------------------- Sounds

const pitch = (note) => 440 * 2 ** ((note - 69) / 12);

/** The sounds of all games, made from simple waves and noise like those of the old machines. */
export class Sounds {
  #last = new Map();

  constructor(isOn = true) {
    this.isOn = isOn;
  }

  /** Browsers allow sound only after a click or a key, so this is called from there. */
  wake() {
    if (!this.isOn || !globalThis.AudioContext) return;
    if (!this.context) {
      this.context = new AudioContext();
      const { context } = this;
      this.out = new GainNode(context, { gain: 0.4 });
      this.out.connect(new DynamicsCompressorNode(context)).connect(context.destination);
      this.noise = context.createBuffer(1, context.sampleRate / 2, context.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    if (this.context.state !== "running") this.context.resume().catch(() => {});
  }

  get canPlay() {
    return this.isOn && this.context?.state === "running";
  }

  /** `word` is what a game writes into its memory: up to two sounds, each with its kind and its note. */
  play(word) {
    if (!this.canPlay) return;
    for (const one of [word & 0xffff, word >>> 16]) {
      const kind = one >> 8;
      const now = this.context.currentTime;
      if (!kind || now - (this.#last.get(kind) ?? -1) < 0.025) continue;
      this.#last.set(kind, now);
      this.#make(kind, one & 127 || 72);
    }
  }

  #make(kind, note) {
    const row = (notes, gap, long, loud) =>
      notes.forEach((one, i) => {
        const isLast = i === notes.length - 1;
        this.#tone("square", pitch(one), pitch(one), i * gap, isLast ? long * 2 : long, loud);
      });
    switch (kind) {
      case 1: return this.#tone("square", 1500, 1300, 0, 0.022, 0.09);
      case 2: return this.#tone("square", pitch(note), pitch(note - 5), 0, 0.08, 0.13);
      case 3:
        this.#tone("square", pitch(note), pitch(note), 0, 0.06, 0.13);
        return this.#tone("square", pitch(note + 7), pitch(note + 7), 0.05, 0.1, 0.13);
      case 4: return row([72, 76, 79], 0.07, 0.11, 0.14);
      case 5: return this.#tone("sawtooth", 230, 75, 0, 0.32, 0.2);
      case 6:
        this.#tone("triangle", 130, 40, 0, 0.2, 0.7);
        return this.#hiss(500, 200, 0.12, 0.35);
      case 7: return this.#hiss(700, 2600, 0.15, 0.3);
      case 8:
        this.#tone("triangle", pitch(note), pitch(note), 0, 0.34, 0.4);
        return this.#tone("square", pitch(note + 12), pitch(note + 12), 0, 0.12, 0.03);
      case 9: return row([67, 72, 76, 79, 84], 0.085, 0.13, 0.15);
      case 10: return this.#tone("triangle", 160, 70, 0, 0.08, 0.45);
      default: return row([72, 67, 64, 60], 0.17, 0.24, 0.13);
    }
  }

  /** A tone that begins `after` seconds from now, goes from one pitch to another, and dies away. */
  #tone(type, from, to, after, long, loud) {
    const { context } = this;
    const start = context.currentTime + after;
    const wave = new OscillatorNode(context, { type, frequency: from });
    if (to !== from) {
      wave.frequency.setValueAtTime(from, start);
      wave.frequency.exponentialRampToValueAtTime(to, start + long);
    }
    wave.connect(this.#fade(start, long, loud));
    wave.start(start);
    wave.stop(start + long + 0.02);
  }

  #hiss(from, to, long, loud) {
    const { context } = this;
    const start = context.currentTime;
    const noise = new AudioBufferSourceNode(context, { buffer: this.noise });
    const filter = new BiquadFilterNode(context, { type: "bandpass", frequency: from, Q: 1.2 });
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + long);
    noise.connect(filter).connect(this.#fade(start, long, loud));
    noise.start(start, Math.random() * 0.2, long + 0.02);
  }

  #fade(start, long, loud) {
    const gain = new GainNode(this.context, { gain: 0 });
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(loud, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0005, start + long);
    gain.connect(this.out);
    return gain;
  }
}

// -------------------------------------------------------------------------------------------------------------- Music

/** How strong each overtone is in a wave that is up for a part of the time and down for the rest, as in old sound chips. */
const pulse = (part) => Array.from({ length: 24 }, (_, i) => (2 / ((i + 1) * Math.PI)) * Math.sin((i + 1) * Math.PI * part));

/** Only the overtones from one number to another, all equally strong. */
const high = (from, to) => Array.from({ length: to }, (_, i) => (i + 1 < from ? 0 : 0.12));

/**
 * The instruments that a game can ask for in its about.json. `tones` are the strengths of the ground tone and its overtones.
 * A note is loudest after `rise` seconds, then falls to the part `hold` of it within `fall` seconds. `sway` lets it tremble,
 * so many times in a second and so far as `depth` says.
 *
 * The Indian ones need more: `twin` is a second string or reed, so many hundredths of a half tone away. `slide` is where a
 * note comes from, in half tones, and how long that takes. With `glide` it comes from the last note, if that still sounds.
 * `buzz` are high overtones that open after the stroke, as over the flat bridge of a sitar. `breath` is the air in a flute.
 * `tick` is the hammer on the string. `ring` is how slowly a note goes when the next one comes.
 */
export const INSTRUMENTS = {
  square: { tones: pulse(0.5), loud: 0.085, rise: 0.004, fall: 0.18, hold: 0.55 },
  pulse: { tones: pulse(0.25), loud: 0.1, rise: 0.004, fall: 0.2, hold: 0.5 },
  thin: { tones: pulse(0.125), loud: 0.14, rise: 0.004, fall: 0.16, hold: 0.45 },
  triangle: { tones: [0.81, 0, -0.09, 0, 0.032, 0, -0.017], loud: 0.24, rise: 0.005, fall: 0.25, hold: 0.7 },
  saw: { tones: Array.from({ length: 20 }, (_, i) => 0.64 / (i + 1)), loud: 0.075, rise: 0.005, fall: 0.2, hold: 0.55 },
  soft: { tones: [1, 0.18, 0.05], loud: 0.13, rise: 0.02, fall: 0.4, hold: 0.6 },
  pluck: { tones: [1, 0.45, 0.28, 0.14, 0.08, 0.04], loud: 0.16, rise: 0.003, fall: 0.42, hold: 0.02 },
  bell: { tones: [1, 0, 0.32, 0, 0, 0.16, 0, 0.05], loud: 0.13, rise: 0.003, fall: 1.1, hold: 0.02 },
  flute: { tones: [1, 0.22, 0.06, 0.02], loud: 0.14, rise: 0.045, fall: 0.3, hold: 0.8, sway: 5 },
  organ: { tones: [0.7, 0.5, 0.22, 0.26, 0, 0.1, 0, 0.12], loud: 0.08, rise: 0.012, fall: 0.1, hold: 0.9 },
  string: { tones: [0.8, 0.42, 0.3, 0.18, 0.12, 0.08, 0.05], loud: 0.09, rise: 0.06, fall: 0.3, hold: 0.8, sway: 5.5 },
  sitar: {
    tones: [0.8, 0.62, 0.5, 0.42, 0.3, 0.26, 0.2, 0.16, 0.12, 0.08], loud: 0.095, rise: 0.002, fall: 0.75, hold: 0.03, ring: 0.03,
    slide: [-0.8, 0.055], buzz: { tones: high(7, 22), loud: 0.5, rise: 0.07, fall: 0.5 },
  },
  santoor: { tones: [1, 0.42, 0.1, 0.34, 0.04, 0.16, 0, 0.12, 0, 0.05], loud: 0.08, rise: 0.002, fall: 0.8, hold: 0.01, ring: 0.09, twin: 6, tick: 0.3 },
  harmonium: { tones: [0.6, 0.62, 0.42, 0.4, 0.24, 0.22, 0.14, 0.12, 0.07, 0.05], loud: 0.046, rise: 0.045, fall: 0.2, hold: 0.92, ring: 0.02, twin: 5 },
  shehnai: {
    tones: [0.3, 0.42, 0.68, 0.74, 0.55, 0.42, 0.3, 0.22, 0.15, 0.1, 0.06], loud: 0.05, rise: 0.03, fall: 0.25, hold: 0.85, ring: 0.02,
    sway: 5.6, depth: 0.009, glide: 0.05,
  },
  sarangi: {
    tones: [0.6, 0.55, 0.5, 0.32, 0.4, 0.26, 0.22, 0.13, 0.12, 0.08, 0.05], loud: 0.051, rise: 0.07, fall: 0.3, hold: 0.85, ring: 0.035,
    sway: 5.8, depth: 0.007, glide: 0.085, twin: 3,
  },
  bansuri: { tones: [1, 0.3, 0.11, 0.03], loud: 0.13, rise: 0.055, fall: 0.3, hold: 0.85, ring: 0.03, sway: 4.6, depth: 0.007, glide: 0.06, breath: 0.35 },
  tanpura: {
    tones: [0.6, 0.62, 0.55, 0.45, 0.4, 0.34, 0.28, 0.22, 0.18, 0.14, 0.1], loud: 0.045, rise: 0.012, fall: 2.6, hold: 0.25, ring: 0.3, twin: 3,
    buzz: { tones: high(8, 26), loud: 0.6, rise: 0.25, fall: 1.8 },
  },
};
/** The tune leads, and the two others stay behind it. */
const PARTS = [["lead", 1], ["second", 0.5], ["bass", 0.85]];
/** The music is laid down for so many seconds ahead, so that a slow picture does not make it stumble. */
const AHEAD = 0.18;
const [NOTHING, SILENCE] = [0, 1];

/** Plays what a game says with `g_music`, one sixteenth after the other. */
export class Music {
  #waves = new Map();
  /** What sounds in each voice now: its note, and how to end it. */
  #ringing = [null, null, null];
  #beat = 0;
  #next = 0;

  constructor(sounds, { tempo = 0, ...instruments } = {}) {
    Object.assign(this, { sounds, tempo, instruments });
  }

  /** From the first bar. */
  rewind() {
    this.hush();
    this.#beat = 0;
  }

  /** For every picture of a game that goes on: lays down the notes of the next moment. */
  play(machine) {
    const { context, canPlay } = this.sounds;
    if (!canPlay || !this.tempo) return;
    if (!this.out) {
      this.out = new GainNode(context, { gain: 1 });
      this.out.connect(this.sounds.out);
    }
    const now = context.currentTime;
    // At the start and after a pause it begins again a moment from now.
    if (this.#next < now) this.#next = now + 0.04;
    while (this.#next < now + AHEAD) {
      const notes = machine.music(this.#beat);
      PARTS.forEach(([name, share], voice) => this.#voice(voice, this.instruments[name], share, notes[voice], this.#next));
      this.#drum(notes[3], this.#next);
      this.#beat += 1;
      // Four sixteenths are a beat, and the game may hurry it, in percent.
      this.#next += 1500 / (this.tempo * (machine.head().tempo || 100));
    }
  }

  /** Silence, until it is played again. */
  hush() {
    const { context } = this.sounds;
    if (!this.out || !context) return;
    this.out.gain.setTargetAtTime(0, context.currentTime, 0.03);
    const old = this.out;
    setTimeout(() => old.disconnect(), 400);
    this.out = null;
    this.#ringing = [null, null, null];
    this.#next = 0;
  }

  #voice(voice, name, share, note, at) {
    if (note === NOTHING) return;
    const last = this.#ringing[voice];
    last?.end(at);
    this.#ringing[voice] = null;
    const instrument = INSTRUMENTS[name];
    if (note === SILENCE || !instrument) return;
    const { context } = this.sounds;
    const { tones, rise, fall, hold, ring = 0.012, twin, slide, glide, sway, depth = 0.006, buzz, breath, tick } = instrument;
    const loud = instrument.loud * share;
    const tone = pitch(note);
    const [from, long] = glide && last && Math.abs(last.note - note) < 8 ? [pitch(last.note), glide] : slide ? [pitch(note + slide[0]), slide[1]] : [tone, 0];

    const gain = new GainNode(context, { gain: 0 });
    this.#shape(gain.gain, loud, rise, fall, hold, at);
    gain.connect(this.out);
    const sources = [];
    const sound = (key, overtones, detune, into) => {
      const wave = new OscillatorNode(context, { frequency: from, detune, periodicWave: this.#wave(key, overtones) });
      if (long) {
        wave.frequency.setValueAtTime(from, at);
        wave.frequency.exponentialRampToValueAtTime(tone, at + long);
      }
      wave.connect(into);
      sources.push(wave);
      return wave;
    };
    const waves = twin ? [sound(name, tones, -twin, gain), sound(name, tones, twin, gain)] : [sound(name, tones, 0, gain)];
    if (buzz) {
      const open = new GainNode(context, { gain: 0 });
      this.#shape(open.gain, buzz.loud, buzz.rise, buzz.fall, 0.05, at);
      open.connect(gain);
      waves.push(sound(`${name} buzz`, buzz.tones, 0, open));
    }
    if (breath) {
      const air = new AudioBufferSourceNode(context, { buffer: this.sounds.noise, loop: true });
      const much = new GainNode(context, { gain: breath });
      air.connect(new BiquadFilterNode(context, { type: "bandpass", frequency: tone * 2, Q: 1.5 })).connect(much).connect(gain);
      sources.push(air);
    }
    if (tick) this.#noise("bandpass", 3200, 0.02, loud * tick, at);
    if (sway) {
      const slow = new OscillatorNode(context, { frequency: sway });
      const much = new GainNode(context, { gain: 0 });
      much.gain.setValueAtTime(0, at + 0.15);
      much.gain.linearRampToValueAtTime(tone * depth, at + 0.45);
      slow.connect(much);
      for (const wave of waves) much.connect(wave.frequency);
      sources.push(slow);
    }
    for (const source of sources) {
      source.start(at);
      // Nothing rings for ever, not even when a game forgets it.
      source.stop(at + 8);
    }
    this.#ringing[voice] = {
      note,
      end(time) {
        gain.gain.cancelScheduledValues(time);
        gain.gain.setTargetAtTime(0, time, ring);
        for (const source of sources) source.stop(time + ring * 6 + 0.01);
      },
    };
  }

  /** Loudest after `rise` seconds, and then down to the part `hold` of that. */
  #shape(gain, loud, rise, fall, hold, at) {
    gain.setValueAtTime(0, at);
    gain.linearRampToValueAtTime(loud, at + rise);
    gain.setTargetAtTime(loud * hold, at + rise, fall / 3);
  }

  #wave(key, tones) {
    if (!this.#waves.has(key)) {
      const wave = new PeriodicWave(this.sounds.context, { imag: [0, ...tones], real: new Array(tones.length + 1).fill(0), disableNormalization: true });
      this.#waves.set(key, wave);
    }
    return this.#waves.get(key);
  }

  #drum(kind, at) {
    switch (kind) {
      case 1: return this.#thump(150, 46, 0.13, 0.4, at);
      case 2:
        this.#thump(210, 130, 0.07, 0.1, at);
        return this.#noise("bandpass", 1900, 0.11, 0.17, at);
      case 3: return this.#noise("highpass", 7500, 0.035, 0.07, at);
      case 4: return this.#thump(230, 95, 0.16, 0.26, at);
      case 5: return [0, 0.012, 0.024].forEach((late) => this.#noise("bandpass", 1300, late ? 0.08 : 0.02, 0.13, at + late));
      case 6: return this.#thump(430, 310, 0.06, 0.17, at);
      // The tabla: "na" rings high, "ge" bends up from below, and "tin" is round.
      case 7:
        this.#noise("bandpass", 3600, 0.016, 0.16, at);
        this.#thump(596, 588, 0.26, 0.11, at);
        return this.#thump(890, 882, 0.2, 0.07, at);
      case 8:
        this.#noise("lowpass", 420, 0.03, 0.16, at);
        return this.#thump(78, 128, 0.34, 0.3, at);
      case 9:
        this.#thump(298, 294, 0.22, 0.1, at);
        return this.#thump(594, 588, 0.3, 0.075, at);
      // The dhol, with a thick and a thin stick.
      case 10:
        this.#noise("bandpass", 300, 0.05, 0.22, at);
        return this.#thump(118, 58, 0.24, 0.35, at);
      case 11:
        this.#noise("bandpass", 2500, 0.05, 0.2, at);
        return this.#thump(560, 390, 0.06, 0.13, at);
      // The manjira: tones that do not fit together, as in all metal.
      case 12: return [[3140, 0.45, 0.024], [4710, 0.36, 0.02], [6230, 0.22, 0.014]].forEach(([tone, long, loud]) => this.#thump(tone, tone * 0.999, long, loud, at));
    }
  }

  /** A short tone that goes from one pitch to another while it dies away. */
  #thump(from, to, long, loud, at) {
    const { context } = this.sounds;
    const wave = new OscillatorNode(context, { frequency: from });
    wave.frequency.setValueAtTime(from, at);
    wave.frequency.exponentialRampToValueAtTime(to, at + long);
    wave.connect(this.#short(long, loud, at));
    wave.start(at);
    wave.stop(at + long + 0.02);
  }

  #noise(type, frequency, long, loud, at) {
    const { context } = this.sounds;
    const noise = new AudioBufferSourceNode(context, { buffer: this.sounds.noise });
    noise.connect(new BiquadFilterNode(context, { type, frequency, Q: 0.8 })).connect(this.#short(long, loud, at));
    noise.start(at, Math.random() * 0.3, long + 0.02);
  }

  #short(long, loud, at) {
    const gain = new GainNode(this.sounds.context, { gain: 0 });
    gain.gain.setValueAtTime(loud, at);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + long);
    gain.connect(this.out);
    return gain;
  }
}

// ------------------------------------------------------------------------------------------------- Words and elements

/** Makes an element: make("button", { class: "big", onclick }, "Play"). */
export function make(tag, marks = {}, ...inside) {
  const one = document.createElement(tag);
  for (const [name, value] of Object.entries(marks)) {
    if (name.startsWith("on")) one.addEventListener(name.slice(2), value);
    else if (value !== false && value != null) one.setAttribute(name, value === true ? "" : value);
  }
  one.append(...inside.filter((part) => part != null && part !== false));
  return one;
}

/** Breaks words into lines of at most `most` letters. */
function lines(words, most) {
  const all = [];
  for (const word of words.split(" ")) {
    const line = all.at(-1);
    if (line !== undefined && line.length + 1 + word.length <= most) all[all.length - 1] = `${line} ${word}`;
    else all.push(word);
  }
  return all;
}

/**
 * Words in the letters that the games use, as a drawing that is sharp at every size. `--dot` in the style sheet is how
 * big one dot of a letter is. A line has at most `most` letters. With `isMiddle` short lines stand in the middle.
 */
export function pixelWords(words, letters, most, isMiddle) {
  const drawing = document.createElementNS(SVG, "svg");
  drawing.setAttribute("aria-hidden", "true");
  drawing.setAttribute("class", "pixel-words");
  const path = document.createElementNS(SVG, "path");
  drawing.append(path);
  writePixels(drawing, words, letters, most, isMiddle);
  return drawing;
}

function writePixels(drawing, words, letters, most = 99, isMiddle = false) {
  const rows = lines(words.toUpperCase(), most);
  const wide = Math.max(...rows.map((row) => row.length)) * 6 - 1;
  let path = "";
  rows.forEach((row, y) => {
    const left = isMiddle ? Math.floor((wide + 1 - row.length * 6) / 2) : 0;
    [...row].forEach((sign, x) => {
      (letters[sign] ?? []).forEach((bits, col) => {
        for (let from = 0; from < 7; from++) {
          let long = 0;
          while ((bits >> (from + long)) & 1) long++;
          if (long) path += `M${left + x * 6 + col} ${y * 9 + from}h1v${long}h-1z`;
          from += long;
        }
      });
    });
  });
  const high = rows.length * 9 - 2;
  drawing.setAttribute("viewBox", `0 0 ${wide} ${high}`);
  drawing.style.setProperty("--wide", wide);
  drawing.firstChild.setAttribute("d", path);
}

/** Words for the eyes and for a voice. */
export const heading = (tag, name, words, letters, most) =>
  make(tag, { class: name }, make("span", { class: "arcade-aloud" }, words), pixelWords(words, letters, most));

/** How well two colours can be told apart, from 1 to 21. Words need 4.5 at least. */
export function contrast(one, other) {
  const [low, high] = [light(one), light(other)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

/** Black or white, whichever is easier to read on a colour. */
export const wordsOn = (colour) => (light(colour) > 0.18 ? "#000000" : "#ffffff");

/** How light a colour is, from 0 to 1, as the rules for readable pages count it. */
function light(colour) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(colour.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Gives an element the three colours of a game: its ground, its words, and its button with words on it. */
export function paintLike(element, game, colours) {
  const [ground, words, accent] = [...game.paint].map((letter) => colours[letter]);
  element.style.setProperty("--ground", ground);
  element.style.setProperty("--words", words);
  element.style.setProperty("--accent", accent);
  element.style.setProperty("--on-accent", wordsOn(accent));
}

// ------------------------------------------------------------------------------------------------- The table of a game

/** Which buttons are down, by keys, pads and the pointer. */
class Buttons {
  #held = new Map();
  #fresh = 0;

  /** `source` holds these buttons now, and no others. */
  hold(source, bits) {
    this.#fresh |= bits & ~(this.#held.get(source) ?? 0);
    this.#held.set(source, bits);
  }

  /** For the next step. A press that was over before the step still counts once. */
  take() {
    let bits = this.#fresh;
    this.#fresh = 0;
    for (const one of this.#held.values()) bits |= one;
    return bits;
  }

  clear() {
    this.#held.clear();
    this.#fresh = 0;
  }
}

/**
 * Puts a game into `place`, an element with a size of its own.
 *
 * `game` is an entry of built/games.json, `url` its file. `kept` is what the visitor has reached in it: the best score, the
 * furthest level, how many moments of the story were seen, how many games were lost in a row, and whether the music is on.
 * `onKeep(kept)` saves that when it has changed. `onLeave` goes back to the list. `isFront` says whether the keys are for the
 * game. `scores` knows the name and the high scores, see scores.js. `storyUrl` is where the story can be read again.
 * `onBegin` hears of every game that begins, and `onStay` when somebody has played for a minute.
 *
 * There are two kinds of games. A "run" has no levels: it always begins at the beginning, and its story goes on with the best
 * score. A game with "levels" can begin at any level that was reached, and its story goes on with the levels.
 */
export function openGame(place, options) {
  return new Table(place, options);
}

class Table {
  #state = "loading";
  #buttons = new Buttons();
  #at = { x: GRID_WIDE / 2, y: GRID_HIGH / 2 };
  #score = 0;
  #quietUntil = 0;
  /** The moment of the story that is shown: its number, how long it has been there, and what comes after it. */
  #scene = null;
  /** The steps that were played here, in all games together. */
  #steps = 0;
  #stop = () => {};
  #end = new AbortController();

  constructor(place, { game, url, colours, letters, kept = {}, sounds = new Sounds(), scores = null, isCalm = wantsCalm(),
    storyUrl = "", isFront = () => true, onKeep = () => {}, onLeave = () => {}, onSound = () => {}, onBegin = () => {}, onStay = () => {} }) {
    Object.assign(this, { game, url, letters, sounds, scores, isCalm, storyUrl, isFront, onKeep, onLeave, onSound, onBegin, onStay });
    this.kept = { best: 0, level: 1, seen: 0, lost: 0, hasMusic: true, ...kept };
    this.isRun = game.mode === "run";
    this.levelWord = (game.level || "level").toLowerCase();
    /** The level that the next game begins with. */
    this.from = this.isRun ? 1 : this.kept.level;
    this.music = new Music(sounds, game.music);
    this.canvas = make("canvas", { class: "arcade-picture", tabindex: "-1", role: "img",
      "aria-label": `${game.title}, a game that is played by eye. ${game.line}` });
    this.glass = new Glass(this.canvas, colours);
    this.stage = make("div", { class: "arcade-stage" }, this.canvas);
    this.card = make("div", { class: "arcade-card" });
    // While a moment of the story is shown, a press anywhere goes on.
    // Only a press that began in the scene ends it: a button that was held while a level was won says nothing when it comes
    // up. A click without any press comes from a keyboard or a screen reader.
    for (const part of [this.stage, this.card]) {
      part.addEventListener("pointerdown", () => this.#scene && (this.#scene.isPressed = true));
      part.addEventListener("click", (event) => (event.detail === 0 || this.#scene?.isPressed) && this.#endScene());
    }
    this.pads = make("div", { class: "arcade-pads", "aria-hidden": "true" }, ...this.#makePads());
    this.scoreWords = pixelWords("0", letters);
    this.bestWords = pixelWords(points(this.kept.best), letters);
    this.topWords = pixelWords("0", letters);
    this.top = make("div", { class: "arcade-top-score", hidden: true }, "Best today", this.topWords);
    this.musicButton = make("button", { type: "button", class: "arcade-small arcade-music", onclick: () => this.setMusic(!this.kept.hasMusic) });
    this.soundButton = make("button", { type: "button", class: "arcade-small arcade-sound", onclick: () => this.setSound(!sounds.isOn) });
    this.pauseButton = make("button", { type: "button", class: "arcade-small arcade-pause", onclick: () => this.toggle() });
    this.root = make("section", { class: "arcade", "aria-label": game.title },
      make("div", { class: "arcade-room" },
        make("header", { class: "arcade-top" },
          make("button", { type: "button", class: "arcade-small arcade-back", onclick: () => this.onLeave() }, "All games"),
          heading("h2", "arcade-title", game.title, letters),
          this.musicButton,
          this.soundButton,
          this.pauseButton),
        this.stage,
        make("div", { class: "arcade-numbers", "aria-hidden": "true" },
          make("div", {}, "Score", this.scoreWords), make("div", {}, "Your best", this.bestWords), this.top),
        this.card, this.pads));
    paintLike(this.root, game, colours);
    this.#setHands(matchMedia("(pointer: coarse)").matches ? "touch" : "mouse");
    this.#listen();
    this.setSound(sounds.isOn);
    this.#nameMusic();
    place.replaceChildren(this.root);
    /** Done when there is something to see on the screen, or when it is clear that nothing will come. */
    this.ready = this.#load();
  }

  get isPlaying() {
    return this.#state === "playing";
  }

  /** Whether the key Escape means something here. Else it leaves the game. */
  get wantsEscape() {
    return this.isPlaying || this.#state === "scene";
  }

  /** Stops the clock, when a game goes on. */
  pause() {
    if (!this.isPlaying) return;
    this.#halt("paused");
    this.#showCard(
      heading("h3", "arcade-word", "Paused", this.letters),
      this.#mainButton("Go on", () => this.#goOn()),
      this.#levelSlider(),
      make("button", { type: "button", class: "arcade-small", onclick: () => this.start({ hasHelp: this.hasHelp }) }, "Start again"));
  }

  /** Nobody can see the page now, although it is open: see `Rest` in home.js. A game waits until somebody goes on with it. */
  rest() {
    this.isResting = true;
    this.pause();
    this.music.hush();
  }

  wake() {
    this.isResting = false;
  }

  toggle() {
    if (this.isPlaying) this.pause();
    else if (this.#state === "paused") this.#goOn();
  }

  setSound(isOn) {
    this.sounds.isOn = isOn;
    if (isOn) this.sounds.wake();
    else this.music.hush();
    this.soundButton.textContent = isOn ? "Sound on" : "Sound off";
    this.soundButton.setAttribute("aria-pressed", String(isOn));
    this.onSound(isOn);
  }

  /** The music of this game, on or off. The other sounds stay. */
  setMusic(isOn) {
    this.#keep({ hasMusic: isOn });
    if (isOn) this.sounds.wake();
    else this.music.hush();
    this.#nameMusic();
  }

  #nameMusic() {
    const { hasMusic } = this.kept;
    this.musicButton.textContent = hasMusic ? "Music on" : "Music off";
    this.musicButton.setAttribute("aria-pressed", String(hasMusic));
    this.musicButton.hidden = !this.game.music;
  }

  #keep(change) {
    Object.assign(this.kept, change);
    this.onKeep(this.kept);
  }

  close() {
    this.#stop();
    this.music.hush();
    this.#end.abort();
    this.root.remove();
  }

  /** A new game, from the level that was chosen. With help the player has more lives and more time, and the score does not count. */
  start({ hasHelp = false } = {}) {
    this.sounds.wake();
    this.music.rewind();
    this.hasHelp = hasHelp;
    this.begun = this.machine.start(Math.random() * 2 ** 32, wishOf({ level: this.from, isCalm: this.isCalm, hasHelp }));
    this.log = new Log();
    this.furthest = this.kept.level;
    this.#showScore(0);
    this.onBegin();
    // The first moment of the story comes before the very first game.
    this.#tell(this.isRun ? 0 : this.from, () => this.#goOn());
  }

  async #load() {
    this.#setState("loading");
    try {
      this.machine = await Machine.load(this.url);
      if (this.#end.signal.aborted) return;
      this.#showReady();
    } catch (fault) {
      if (!this.#end.signal.aborted) this.#showFault("The game could not be loaded. Is there a connection to the internet?", fault);
    }
  }

  #showReady() {
    const { game } = this;
    this.#setState("ready");
    this.#showCard(
      make("div", { class: "arcade-name", "aria-hidden": "true" }, pixelWords(game.title, this.letters, 13)),
      make("p", { class: "arcade-kind" }, game.kind),
      make("p", { class: "arcade-story" }, game.story),
      make("p", {}, game.how.join(" ")),
      this.#howToPress(),
      this.#storyLink(),
      this.#board(),
      make("div", { class: "arcade-go" }, this.#nameField(), this.#levelSlider(), this.#mainButton("Play", () => this.start())));
    this.scores?.of(game.name).then((lists) => this.#showLists(lists));
    // Somebody new is asked for a name first. On a phone that would open the keyboard over the game.
    if (this.scores && !this.scores.name && this.root.dataset.hands === "mouse" && this.isFront()) this.card.querySelector(".arcade-name-field input")?.focus({ preventScroll: true });
    this.#stop();
    this.#stop = playByItself(this.machine, this.glass, game, this.isCalm,
      { onFault: (fault) => this.#showFault("The game stopped by itself. That should not happen.", fault) });
  }

  #showFault(words, fault) {
    console.error(fault);
    this.#halt("fault");
    this.#showCard(
      heading("h3", "arcade-word", "Out of order", this.letters, 7),
      make("p", {}, words),
      this.#mainButton("Try again", () => this.#load()));
  }

  #howToPress() {
    return make("p", { class: "arcade-help" }, this.root.dataset.hands === "touch" ? this.game.touch : `${this.game.keys}. P to pause, M for the music.`);
  }

  /** How much of the story was told already, and the way to see it again. */
  #storyLink() {
    const { moments } = this;
    if (!moments.length || !this.kept.seen || !this.storyUrl) return null;
    return make("a", { class: "arcade-link", href: this.storyUrl }, `The story so far: ${this.kept.seen} of ${moments.length} moments`);
  }

  /** The name for the lists. Without one a game is played just the same, and nothing is sent. */
  #nameField() {
    if (!this.scores) return null;
    const hint = make("span", { class: "arcade-hint" }, "Everybody can see it, so take a nickname.");
    const input = make("input", { type: "text", value: this.scores.name, maxlength: NAME_LONG, autocomplete: "nickname", autocapitalize: "characters", spellcheck: "false", enterkeyhint: "go", placeholder: "YOUR NAME",
      oninput: () => {
        // Writing the tidy name back would throw the cursor to the end, so it is put where it was.
        const at = tidyName(input.value.slice(0, input.selectionStart)).length;
        const tidy = this.scores.setName(input.value);
        if (tidy !== input.value) {
          input.value = tidy;
          input.setSelectionRange(at, at);
        }
        hint.classList.remove("is-fault");
      },
      onkeydown: (event) => {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        // After a game the name is for the score. "Play again" would throw the score away.
        (this.card.querySelector(".arcade-put") ?? this.card.querySelector(".arcade-main"))?.click();
      } });
    return make("label", { class: "arcade-name-field" }, make("span", {}, "Your name"), input, hint);
  }

  /** Whether the name can stay. If not, it says so. */
  #hasFineName() {
    const field = this.card.querySelector(".arcade-name-field");
    if (!field || !this.scores || this.scores.isFine) return true;
    const hint = field.querySelector(".arcade-hint");
    hint.textContent = "Please take another name.";
    hint.classList.add("is-fault");
    field.querySelector("input").focus();
    return false;
  }

  /** The place for the two lists, the best of today and the best of all time. */
  #board() {
    this.board = make("div", { class: "arcade-board", hidden: true });
    return this.scores ? this.board : null;
  }

  #showLists(lists, own = null) {
    if (!lists?.today || !this.board) return;
    const list = (words, all) => make("section", {}, make("h3", {}, words), all.length
      ? make("ol", {}, ...all.map(({ name, score }) => make("li", { class: own && name === own.name && score === own.score ? "is-own" : "" }, make("b", {}, name), make("span", {}, points(score)))))
      : make("p", {}, "Nobody yet. Be the first."));
    this.board.replaceChildren(list("Best today", lists.today), list("Best of all time", lists.ever));
    this.board.hidden = false;
    this.top.hidden = !lists.today.length;
    if (lists.today.length) writePixels(this.topWords, points(lists.today[0].score), this.letters);
  }

  /** Sends the score of the game that just ended, and tells how it went. */
  async #sendScore(run) {
    const says = this.card.querySelector(".arcade-fate");
    if (!says) return;
    const own = { name: this.scores.name, score: run.score };
    says.textContent = "The server plays your game again, to check the score.";
    const now = await this.scores.send(this.game.name, run);
    if (!says.isConnected) return;
    const at = (list) => (list ?? []).findIndex(({ name, score }) => name === own.name && score === own.score) + 1;
    const [today, ever] = [at(now.today), at(now.ever)];
    if (now.fault) says.textContent = now.fault;
    else if (now.run === "practice") says.textContent = "This was practice, so it is not on the list.";
    else if (now.run === "low") says.textContent = "Not enough for the list this time.";
    else if (now.run === "checking") says.textContent = "Your score is still being checked. It will be on the list soon.";
    else if (now.run !== "good") says.textContent = "This score could not be checked, so it is not on the list.";
    else if (!today && !ever) says.textContent = "Your score was right, but it is not on the list now.";
    else if (ever === 1) says.textContent = `The best score of all time, ${own.name}!`;
    else says.textContent = `${own.name}, you are number ${today || ever} ${today ? "today" : "of all time"}${today && ever ? `, and number ${ever} of all time` : ""}.`;
    this.#showLists(now, own);
  }

  /** Where the next game begins. Nobody has to play the first levels again, but only a whole game counts for the lists. */
  #levelSlider() {
    const { level } = this.kept;
    if (this.isRun || level < 2) return null;
    const word = this.levelWord;
    const shown = make("output", {});
    const hint = make("span", { class: "arcade-hint" });
    const slider = make("input", { type: "range", min: 1, max: level, value: this.from, oninput: () => tell() });
    const tell = () => {
      this.from = Number(slider.value);
      shown.textContent = slider.value;
      slider.setAttribute("aria-valuetext", `${word} ${slider.value}`);
      hint.textContent = this.from > 1 ? `Practice. A game from ${word} 1 counts for the lists.` : "This game counts for the lists.";
    };
    tell();
    return make("label", { class: "arcade-level" }, make("span", {}, `Start on ${word} `, shown), slider, hint);
  }

  // ------------------------------------------------------------------------------------------------------- The story

  /** The moments of the story, or none when the file has no pictures for them. */
  get moments() {
    return (this.machine?.hasScenes && this.game.moments) || [];
  }

  /** The number of the next moment when it is time for it, else 0. `reached` is a score or a level, see `openGame`. */
  #due(reached) {
    const next = this.moments[this.kept.seen];
    return next && reached >= next.at ? this.kept.seen + 1 : 0;
  }

  /** Shows all moments that are due, one after the other, and then goes on with `then`. */
  #tell(reached, then) {
    const number = this.#due(reached);
    if (number) this.#showScene(number, () => this.#tell(reached, then));
    else then();
  }

  /** Shows one moment of the story: a picture that moves, and its words. The clock of the game stands still. */
  #showScene(number, then) {
    const { moments } = this;
    const { title, lines } = moments[number - 1];
    this.#scene = { number, then, time: 0 };
    this.#buttons.clear();
    this.#setState("scene");
    this.#showCard(
      make("div", { class: "arcade-scene" },
        make("p", { class: "arcade-marks", "aria-hidden": "true" }, ...moments.map((_, i) => make("i", { class: i < number ? "is-seen" : "" }))),
        make("h3", {}, title),
        ...lines.map((line) => make("p", {}, line))),
      make("button", { type: "button", class: "arcade-main" }, "Go on"));
    this.#stop();
    // After the end of a game its last sound comes first.
    const quiet = this.machine.head().isOver ? 90 : 0;
    this.#stop = playScene(this.machine, this.glass, number, this.isCalm, { onStep: (time) => {
      this.#scene.time = time;
      if (time > quiet && this.kept.hasMusic && !this.isResting) this.music.play(this.machine);
    } });
  }

  /** The press that goes on after a moment of the story. */
  #endScene() {
    if (this.#state !== "scene" || this.#scene.time < SCENE_BREATH || performance.now() < this.#quietUntil) return;
    const { number, then } = this.#scene;
    this.#stop();
    this.#stop = () => {};
    this.#scene = null;
    this.#keep({ seen: number });
    then();
  }

  // -------------------------------------------------------------------------------------------------------- The game

  #play() {
    this.#buttons.clear();
    this.#setState("playing");
    this.canvas.focus({ preventScroll: true });
    this.#stop();
    this.#stop = run(() => this.#step(), () => {
      this.#paint();
      if (this.isPlaying && this.kept.hasMusic) this.music.play(this.machine);
    });
  }

  #goOn() {
    this.sounds.wake();
    this.#showCard(make("p", {}, this.game.how.join(" ")), this.#howToPress());
    this.#play();
  }

  /** One step of the game that somebody plays. False when it was the last one. */
  #step() {
    let head;
    try {
      const [buttons, { x, y }] = [this.#buttons.take(), this.#at];
      this.log.add(buttons, x, y);
      this.machine.step(buttons, x, y);
      head = this.machine.head();
    } catch (fault) {
      this.#showFault(`The game stopped by itself. That should not happen. You had ${points(this.#score)} points.`, fault);
      return false;
    }
    if (head.sound) this.sounds.play(head.sound);
    if (head.score !== this.#score) this.#showScore(head.score);
    if (!this.isRun && head.level > this.kept.level) this.#keep({ level: head.level });
    if (++this.#steps === MINUTE) this.onStay();
    if (head.isOver) {
      this.#finish(head);
      return false;
    }
    // The step before is written down already, so the record of the keys stays right however long the scene takes.
    if (!this.isRun && this.#due(head.level)) {
      this.#tell(head.level, () => this.#goOn());
      return false;
    }
    return true;
  }

  #paint() {
    if (this.#state === "fault" || this.#state === "scene") return;
    try {
      this.glass.show(this.machine.paint());
    } catch (fault) {
      this.#showFault("The game stopped by itself. That should not happen.", fault);
    }
  }

  /** The end of a game: what stays of it, perhaps a moment of the story, and then the card. */
  #finish(end) {
    this.#halt("over");
    this.sounds.play(11 << 8);
    const isWhole = counts(this.begun.wish);
    const isRecord = isWhole && end.score > this.kept.best;
    const isFurther = this.kept.level > this.furthest;
    if (isRecord) this.#keep({ best: end.score });
    if (isRecord || isFurther) this.#keep({ lost: 0 });
    else if (!this.hasHelp) this.#keep({ lost: this.kept.lost + 1 });
    writePixels(this.bestWords, points(this.kept.best), this.letters);
    // The next game goes on where this one ended.
    if (!this.isRun) this.from = Math.min(end.level, this.kept.level);
    this.#quietUntil = performance.now() + BREATH;
    // One moment after each run, although a very good one may have reached several.
    const number = this.isRun ? this.#due(this.kept.best) : 0;
    const card = () => this.#showOver(end, isWhole, isRecord);
    if (number) this.#showScene(number, card);
    else card();
  }

  #showOver({ score, mark }, isWhole, isRecord) {
    this.#setState("over");
    this.music.hush();
    this.#paint();
    this.#quietUntil = performance.now() + BREATH;
    const begun = this.begun.wish >>> 8;
    const says = isRecord ? "That is your new best score."
      : isWhole ? `Your best score is ${points(this.kept.best)}.`
      : this.hasHelp ? "You had a little help, so this score is not kept."
      : `You began on ${this.levelWord} ${begun}, so this was practice.`;
    const isSent = isWhole && this.scores && score > 0;
    this.#showCard(
      heading("h3", "arcade-word", "Game over", this.letters),
      heading("p", "arcade-result", points(score), this.letters),
      isSent && make("p", { class: "arcade-fate", role: "status" }),
      make("p", {}, this.game.end[Math.min(mark, 2)].replace("{mark}", points(mark))),
      make("p", { class: "arcade-kind" }, says),
      this.#board(),
      make("div", { class: "arcade-go" },
        isSent && !this.scores.name && this.#nameField(),
        this.#levelSlider(),
        this.#mainButton("Play again", () => this.start()),
        this.kept.lost >= MANY_LOST && this.#helpButton()));
    if (!this.scores) return;
    const run = { ...this.begun, score, log: this.log };
    if (isSent && this.scores.name) {
      this.#sendScore(run);
      return;
    }
    if (isSent) {
      // Who did not give a name before can still do it now.
      const button = make("button", { type: "button", class: "arcade-small arcade-put", onclick: () => {
        if (!this.scores.name) return void this.card.querySelector(".arcade-name-field input").focus();
        if (!this.#hasFineName()) return;
        this.card.querySelector(".arcade-name-field").remove();
        button.remove();
        this.#sendScore(run);
      } }, "Put this score on the list");
      this.card.querySelector(".arcade-name-field").after(button);
    }
    this.scores.of(this.game.name).then((lists) => this.#showLists(lists));
  }

  /** After many lost games: one more life and a little more time, for the next game only. */
  #helpButton() {
    return make("div", { class: "arcade-hand" },
      make("button", { type: "button", class: "arcade-small", onclick: () => performance.now() >= this.#quietUntil && this.start({ hasHelp: true }) }, "A little help"),
      make("span", { class: "arcade-hint" }, "One more life and a little more time. The score does not count then."));
  }

  #showScore(score) {
    this.#score = score;
    writePixels(this.scoreWords, points(score), this.letters);
  }

  /** Ends the frames and shows how things stand. */
  #halt(state) {
    this.#stop();
    this.#stop = () => {};
    this.music.hush();
    this.#buttons.clear();
    this.#setState(state);
  }

  #setState(state) {
    this.#state = state;
    this.root.dataset.state = state;
    this.pauseButton.hidden = state !== "playing" && state !== "paused";
    this.pauseButton.textContent = state === "paused" ? "Go on" : "Pause";
  }

  #showCard(...parts) {
    // A voice reads the words of the story by itself. The other cards are read by whoever looks for them.
    this.card.setAttribute("aria-live", this.#state === "scene" ? "polite" : "off");
    this.card.replaceChildren(...parts.filter(Boolean));
    this.card.scrollTop = 0;
    const main = this.card.querySelector(".arcade-main");
    if (main && this.isFront() && !this.isResting) main.focus({ preventScroll: true });
  }

  /** The button that most people want now. The keyboard goes to it, so Enter is enough. */
  #mainButton(words, act) {
    return make("button", { type: "button", class: "arcade-main", onclick: () => {
      if (performance.now() >= this.#quietUntil && this.#hasFineName()) act();
    } }, words);
  }

  // ------------------------------------------------------------------------------------------------------- The hands

  #setHands(hands) {
    this.root.dataset.hands = hands;
  }

  #listen() {
    const { signal } = this.#end;
    addEventListener("keydown", (event) => this.#key(event, true), { signal });
    addEventListener("keyup", (event) => this.#key(event, false), { signal });
    addEventListener("blur", () => this.pause(), { signal });
    document.addEventListener("visibilitychange", () => document.hidden && this.pause(), { signal });

    const { canvas } = this;
    const point = (event, isDown) => {
      const box = canvas.getBoundingClientRect();
      this.#at.x = clamp(Math.floor(((event.clientX - box.left) / box.width) * GRID_WIDE), 0, GRID_WIDE - 1);
      this.#at.y = clamp(Math.floor(((event.clientY - box.top) / box.height) * GRID_HIGH), 0, GRID_HIGH - 1);
      // A mouse is there without a press, and a finger is not.
      const isNear = isDown || event.pointerType === "mouse";
      this.#buttons.hold("picture", (isNear ? NEAR : 0) | (isDown ? TOUCH : 0));
    };
    let finger = null;
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || finger !== null) return;
      if (event.pointerType === "touch") this.#setHands("touch");
      finger = event.pointerId;
      canvas.setPointerCapture(finger);
      point(event, true);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (finger === null || finger === event.pointerId) point(event, finger !== null);
    });
    for (const name of ["pointerup", "pointercancel"]) {
      canvas.addEventListener(name, (event) => {
        if (finger !== event.pointerId) return;
        finger = null;
        point(event, false);
      });
    }
    canvas.addEventListener("pointerleave", () => finger === null && this.#buttons.hold("picture", 0));
    // Holding a finger still must not open a menu.
    this.root.addEventListener("contextmenu", (event) => event.pointerType !== "mouse" && event.preventDefault());

    const sized = new ResizeObserver(() => this.glass.fit(this.stage.clientWidth, this.stage.clientHeight));
    sized.observe(this.stage);
    signal.addEventListener("abort", () => sized.disconnect());
  }

  #key(event, isDown) {
    const { code } = event;
    // In the field for the name all keys are letters.
    if (event.target instanceof HTMLInputElement && event.target.type === "text" && !this.isPlaying) return;
    const bits = KEYS[code] ?? 0;
    if (!isDown) {
      this.#buttons.hold(code, 0);
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented || !this.isFront()) return;
    if (code === "KeyM" && !event.repeat && this.game.music) this.setMusic(!this.kept.hasMusic);
    if (this.isPlaying) {
      if (code === "KeyP" || code === "Escape") {
        if (!event.repeat) this.pause();
      } else if (bits) {
        this.#buttons.hold(code, bits);
        this.#setHands("mouse");
      } else {
        return;
      }
      event.preventDefault();
      return;
    }
    if (this.#state === "scene" && (bits & FIRE || code === "Escape")) {
      // The buttons on top stay what they are.
      if (code !== "Escape" && event.target instanceof Element && event.target.closest("button:not(.arcade-main), a")) return;
      event.preventDefault();
      if (!event.repeat) this.#endScene();
      return;
    }
    if (code === "KeyP" && !event.repeat) this.toggle();
    if (code !== "Space" && code !== "Enter") return;
    // A key that is still down from the game presses nothing, and neither does one right after it.
    const isEarly = event.repeat || performance.now() < this.#quietUntil;
    const isOnButton = event.target instanceof Element && event.target.closest("button, a, input");
    if (isEarly || !isOnButton) event.preventDefault();
    if (!isEarly && !isOnButton) this.card.querySelector(".arcade-main")?.click();
  }

  #makePads() {
    const { pads, fire, alt } = this.game;
    const button = (words, bits, name) => {
      const one = make("div", { class: `arcade-button ${name}` }, make("span", {}, words));
      this.#follow(one, () => bits, name);
      return one;
    };
    if (pads === "one") return [button(fire || "Press", FIRE, "is-wide")];
    const buttons = [alt && button(alt, ALT, "is-other"), fire && button(fire, FIRE, "is-fire")].filter(Boolean);
    if (pads === "stick" || pads === "cross") return [this.#makeStick(pads === "cross"), ...buttons];
    if (pads !== "sides") return buttons;
    if (!buttons.length) return [button("\u25c0", LEFT, "is-side"), button("\u25b6", RIGHT, "is-side")];
    const sides = make("div", { class: "arcade-sides" }, make("span", {}, "\u25c0"), make("span", {}, "\u25b6"));
    // One thumb slides between the two halves.
    this.#follow(sides, (x, _, box) => (x < box.width / 2 ? LEFT : RIGHT), "sides");
    return [sides, ...buttons];
  }

  /** The middle of the stick is wherever the thumb comes down, and it follows a thumb that goes far. */
  #makeStick(hasFourWays) {
    const knob = make("div", { class: "arcade-knob" });
    const ring = make("div", { class: "arcade-ring" }, knob);
    const field = make("div", { class: "arcade-stick" }, ring);
    let middle = null;
    const place = (x, y, dx, dy) => {
      ring.style.translate = `${x}px ${y}px`;
      knob.style.translate = `${dx}px ${dy}px`;
    };
    this.#follow(field, (x, y, box, isFirst) => {
      if (isFirst) middle = { x: clamp(x, 44, box.width - 44), y: clamp(y, 44, box.height - 44) };
      let dx = x - middle.x;
      let dy = y - middle.y;
      const far = Math.hypot(dx, dy);
      if (far > 44) {
        const over = 1 - 44 / far;
        middle.x += dx * over;
        middle.y += dy * over;
        dx -= dx * over;
        dy -= dy * over;
      }
      place(middle.x, middle.y, dx, dy);
      if (far < 11) return 0;
      const wide = Math.abs(dx);
      const high = Math.abs(dy);
      // Eight directions, each an eighth of the circle. With four, the stronger one counts.
      const least = hasFourWays ? 1 : Math.tan(Math.PI / 8);
      const across = wide >= high * least ? (dx < 0 ? LEFT : RIGHT) : 0;
      const along = high > wide * least ? (dy < 0 ? UP : DOWN) : 0;
      return across | along;
    }, "stick", () => {
      ring.style.translate = "";
      knob.style.translate = "";
    });
    return field;
  }

  /** Calls `bitsAt` for every place where a finger is on `element`, and holds what it returns. */
  #follow(element, bitsAt, source, onEnd = () => {}) {
    let finger = null;
    const hold = (event, isFirst) => {
      const box = element.getBoundingClientRect();
      this.#buttons.hold(source, bitsAt(event.clientX - box.left, event.clientY - box.top, box, isFirst));
    };
    element.addEventListener("pointerdown", (event) => {
      if (finger !== null) return;
      event.preventDefault();
      finger = event.pointerId;
      element.setPointerCapture(finger);
      element.classList.add("is-down");
      hold(event, true);
    });
    element.addEventListener("pointermove", (event) => finger === event.pointerId && hold(event, false));
    for (const name of ["pointerup", "pointercancel"]) {
      element.addEventListener(name, (event) => {
        if (finger !== event.pointerId) return;
        finger = null;
        element.classList.remove("is-down");
        this.#buttons.hold(source, 0);
        onEnd();
      });
    }
  }
}
