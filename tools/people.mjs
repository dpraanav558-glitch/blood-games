// The simulated players of tools/crowd.mjs: who they are, and how they play.
//
// Everybody plays with the ideas of `g_robot`, the player in the file who does everything right, but with the hands,
// eyes and nerves of a person. So the crowd says how much room for mistakes a game leaves, not whether its idea is
// understood. Where a number comes from a study, the study is named. "Estimate" means that nobody measured it for these
// games: it was chosen so that the three kinds of players come out as one knows them from arcades.
//
// Studies:
//   [1] Woods and others 2015, "Factors influencing the latency of simple reaction time", 1,469 people of 18 to 65.
//   [2] Woods and others 2015, "Age-related slowing of response selection ... choice reaction time", 1,466 people.
//   [3] Lee and Oulasvirta 2016, "Modelling error rates in temporal pointing": pressing at a moment that one sees coming.
//       Key presses scatter by 7.05 of 100 of the time one waits for them (42 ms after 0.6 s, 63 ms after 0.9 s) and come
//       24 ms late. Letting go scatters by 8.64 of 100, and comes 44 ms late.
//   [4] Finger tapping of healthy adults (Frontiers in Neurology 2022, 965031): 5.3 taps in a second, scatter 0.8.
//   [5] Miller 1956 and Cowan 2001: people keep about seven things in a row in mind, fewer when they can't repeat them.
//   [6] Newell and Rosenbloom 1981, the power law of practice: every try helps, the first ones most.
//   [7] Miall and others 1993: the hand follows a forecast of what will be, not only what the eye saw a moment ago.

import { readFileSync } from "node:fs";
import { quantile } from "./fair.mjs";
import { HERE } from "./file.mjs";

export const SECOND = 60;
export const MINUTE = 60 * SECOND;
const STEP_MS = 1000 / 60;
const steps = (ms) => Math.round(ms / STEP_MS);

// From kit/head.blood: the arrows, a finger that is down, a pointer that is there, and the sound of something bad.
const ARROWS = 15;
const TOUCH = 64;
const NEAR = 128;
const BAD = 5;
/** All buttons, without the news that a pointer is there. */
const BUTTONS = 127;

export const TYPES = ["react", "timing", "plan", "explore", "think"];
/** The age groups of [1], the average of their simple reaction, and how much the people of a group differ. */
export const AGES = [
  { from: 18, to: 24, reaction: 218, spread: 20 },
  { from: 25, to: 31, reaction: 221, spread: 23 },
  { from: 32, to: 38, reaction: 225, spread: 23 },
  { from: 39, to: 45, reaction: 228, spread: 27 },
  { from: 46, to: 51, reaction: 234, spread: 27 },
  { from: 52, to: 58, reaction: 236, spread: 27 },
  { from: 59, to: 65, reaction: 239, spread: 28 },
];
/** Beginners, average and good players: how many of a hundred, and their skill from 0 to 1. Estimate. */
export const KINDS = [
  { name: "beginner", share: 30, from: 0.0, to: 0.3 },
  { name: "average", share: 50, from: 0.3, to: 0.75 },
  { name: "good", share: 20, from: 0.75, to: 1.0 },
];

/** A number from many: the same ones always give the same number. */
export function mix(...parts) {
  let h = 0x9e3779b9;
  for (const part of parts) {
    h = Math.imul(h ^ (part >>> 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/** Chance that can be repeated. */
export class Dice {
  constructor(seed) {
    this.seed = seed >>> 0;
  }

  /** From 0 up to, but not including, 1. */
  next() {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  between(low, high) {
    return low + (high - low) * this.next();
  }

  /** A bell curve. Nobody is further out than three spreads. */
  bell(middle, spread) {
    const far = Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(2 * Math.PI * this.next());
    return middle + spread * Math.max(-3, Math.min(3, far));
  }

  is(share) {
    return this.next() < share;
  }
}

/** `count` people. Ages and kinds are spread evenly, so that a small crowd is made like a big one. */
export function crowd(count, seed = 1) {
  const people = [];
  for (let i = 0; i < count; i++) {
    const dice = new Dice(mix(seed, i, 77));
    // Every age group gets its share of every kind: the kinds go by the rounds through the ages.
    const age = i % AGES.length;
    const place = ((Math.floor(i / AGES.length) + 0.5) * 0.618034 + age / AGES.length) % 1;
    const kind = place < 0.3 ? 0 : place < 0.8 ? 1 : 2;
    people.push(person(i, age, kind, dice));
  }
  return people;
}

function person(id, age, kind, dice) {
  const skill = dice.between(KINDS[kind].from, KINDS[kind].to);
  const group = AGES[age];
  return {
    id,
    age,
    kind,
    skill,
    // [1]
    simple: Math.max(160, dice.bell(group.reaction, group.spread)),
    // To choose between buttons costs more time. With strange signs it is 250 to 350 ms more [2]; in a game one knows the
    // signs, so 90 to 160 ms, less with skill. Estimate.
    choose: 160 - 70 * skill,
    // How much the answers of one person scatter: 40 ms for simple ones [1], more when there is a choice [2].
    scatter: dice.between(40, 60),
    // How exactly somebody hits a moment, in ms: 30 to 70, which are the numbers of [3] for half a second to a second.
    hand: (70 - 40 * skill) * dice.between(0.85, 1.15),
    // Everybody is a bit early or late in a way of their own. On average late [3].
    lean: dice.bell(18, 14),
    // Wrong buttons and moments of sleep in a minute. Estimate.
    slips: (3 - 2.4 * skill) * dice.between(0.6, 1.4),
    // Minutes until somebody gets tired and makes more mistakes. Estimate.
    patience: dice.between(3, 7),
    // How often somebody sees coming what they have to answer. Estimate.
    foresight: 0.35 + 0.45 * skill,
    // How many things in a row somebody keeps in mind [5].
    span: dice.bell(5.6 + 2.2 * skill, 0.8),
    // Steps that a button stays down, and up, at least: 5 to 7 taps in a second [4].
    down: Math.round(5 - 2 * skill),
    up: Math.round(7 - 2 * skill),
    // Where a finger or the mouse lands, in steps of the grid, and how fast it follows. Estimate.
    aim: 2.5 - 1.5 * skill,
    follow: 0.2 + 0.2 * skill,
    // 1 for everybody who makes mistakes.
    clumsy: 1,
  };
}

/** What is left of the mistakes of somebody who plays for the `n`th time: 1.2 at first, 0.9 after ten tries, 0.8 in
 * the end [6]. How much one can learn at all is an estimate. */
export function learned(n) {
  return 0.72 + 0.48 * Math.max(1, n) ** -0.4;
}

function open(name) {
  const module = new WebAssembly.Module(readFileSync(new URL(`built/${name}.wasm`, HERE)));
  return new WebAssembly.Instance(module, {}).exports;
}

/** Whether a wish of the robot asks for something else than what is down. Where the pointer is does not count: a hand that
 * is on the picture follows by itself. */
const differs = (wish, held) => ((wish ^ held) & BUTTONS) !== 0 || ((wish & NEAR) !== 0 && (held & NEAR) === 0);

/** A game that is played many times. It has two memories: the real game, and one to imagine in what will happen. */
export class Table {
  /** `game` is the name of a file in `built`, or what such a file offers. */
  constructor(game) {
    this.game = typeof game === "string" ? open(game) : game;
    this.game.__wasm_call_ctors?.();
    this.size = this.game.g_size() >>> 0;
    this.real = this.game.blood_alloc(this.size + 64, 16) >>> 0;
    this.copy = this.game.blood_alloc(this.size + 64, 16) >>> 0;
    this.words = new Uint32Array(this.game.memory.buffer);
    this.bytes = new Uint8Array(this.game.memory.buffer);
    this.robot = this.game.g_robot;
    this.move = this.game.g_step;
    this.head = this.real >> 2;
    this.wish = 0;
  }

  /** How slow the robot is, as a number without a unit: below 1 for the quickest, 80 for one that looks far ahead, 700 for
   * one that tries everything. Other programs may be in the way, so its time is compared with some counting right after
   * it, and the middle of many parts is taken. So the number is nearly the same every time. */
  measure() {
    const parts = [];
    this.begin(5, 20, 0);
    for (let i = 0; i < 80 && !this.over; i++) {
      let took = 0;
      for (let k = 0; k < 20; k++) {
        const start = performance.now();
        const wish = this.robot(this.real) >>> 0;
        took += performance.now() - start;
        this.move(this.real, wish & 255, (wish >>> 8) & 255, (wish >>> 16) & 255);
      }
      const start = performance.now();
      let sum = i;
      for (let k = 0; k < 20000; k++) sum = Math.imul(sum ^ k, 0x45d9f3b3) + 1;
      if (sum === 0.5) throw new Error();
      if (i >= 10) parts.push(took / 20 / (performance.now() - start));
    }
    return quantile(parts, 0.5) * 25;
  }

  begin(seed, level, help) {
    this.game.g_new(this.real, seed >>> 0, help * 2 + level * 256);
  }

  get score() { return this.words[this.head]; }
  get over() { return this.words[this.head + 2]; }
  get sound() { return this.words[this.head + 3]; }
  get time() { return this.words[this.head + 4]; }
  get level() { return this.words[this.head + 11]; }

  /** Whether the last step made a sound of this kind (see kit/head.blood). */
  heard(kind, at = this.head) {
    const sound = this.words[at + 3];
    return ((sound >>> 8) & 255) === kind || sound >>> 24 === kind;
  }

  imagine() {
    this.bytes.copyWithin(this.copy, this.real, this.real + this.size);
    // What the game has not decided yet, nobody can know: the copy rolls other dice.
    this.words[(this.copy >> 2) + 5] = (this.words[this.head + 5] ^ 0x5bd1e995) >>> 0 || 1;
  }

  /** Imagines to go on with `held`, and says after how many steps from now the robot would do something else, and `wish`
   * is what. -1 when nothing changes within `far` steps. The robot is asked every `stride` steps. When `from` is more
   * than 0, the imagined game is already so many steps ahead, and only goes on. */
  ahead(held, x, y, far, stride, from = 0) {
    if (from === 0) this.imagine();
    const { copy, robot, move } = this;
    for (let k = from; k <= far; k++) {
      if (k % stride === 0) {
        const wish = robot(copy) >>> 0;
        if (differs(wish, held)) {
          this.wish = wish;
          return k;
        }
        if (wish & NEAR) [x, y] = [(wish >>> 8) & 255, (wish >>> 16) & 255];
      }
      move(copy, held, x, y);
    }
    return -1;
  }

  /** Whether it hurts to hold `held` for `far` steps. */
  hurts(held, x, y, far) {
    this.imagine();
    const at = this.copy >> 2;
    for (let k = 0; k < far; k++) {
      this.move(this.copy, held, x, y);
      if (this.heard(BAD, at) || this.words[at + 2]) return true;
    }
    return false;
  }
}

// How the types of games are played. Estimates, except where a study is named above.
//   sees      how well one can see coming what has to be done. It divides what somebody does not see: with 1 a beginner
//             is surprised by two of three new things, with 4 by one of six
//   stride    how often the robot is asked while they look ahead, in steps
//   thinks    how many of a hundred new decisions need a pause, and its shortest and longest time in steps
//   errs      how many of a hundred new decisions are wrong at first, and for how long, in steps. In a hurry it is
//             6.5 of a hundred, as in a test with two buttons [2]
//   looks     how often somebody stops to look around: every so many steps, and for how long
const WAYS = {
  react: { sees: 1, stride: 1, errs: [6.5, 9, 18] },
  timing: { sees: 8, stride: 1, errs: [3, 9, 18] },
  plan: { sees: 3, stride: 2, thinks: [30, 15, 55], errs: [9, 30, 60] },
  explore: { sees: 2, stride: 2, thinks: [25, 25, 75], errs: [10, 60, 180], looks: [600, 30, 90] },
  think: { sees: 4, stride: 2, thinks: [35, 25, 90], errs: [4, 6, 9] },
};
/** Letting go comes later than pressing, in ms, and scatters more [3]: 44 against 24 ms, and 8.64 against 7.05 of 100. */
const UP_LATE = 20;
const UP_WIDE = 1.23;
/** How far somebody makes up their mind ahead, in steps, and how much earlier than that they look again. It is about as
 * long as a reaction: what one began to do so shortly before, one can't take back. */
const FAR = 14;
const AGAIN = 7;
/** How often it is checked whether something came as a surprise, in steps. */
const CHECK = 3;

/** Somebody plays one game, and this says how it went.
 *   tries    for how many times they play this game, with this one
 *   help     1 when the page gives a hand
 *   most     after so many steps it is enough
 *   isRun    whether it goes on after the first level
 *   stride   asks a slow robot less often
 *   log      gets everything that they do: the step, what, and by how many milliseconds too late */
export function play(table, who, { type, level, seed, tries = 1, help = 0, most = 4 * MINUTE, isRun = false, stride, log }) {
  const way = WAYS[type];
  const dice = new Dice(mix(seed, who.id, level, tries, 5));
  const less = learned(tries) * who.clumsy;
  const every = Math.max(stride ?? 1, who.clumsy ? way.stride : 1);
  const check = Math.max(stride ?? 1, who.clumsy ? CHECK : 1);
  const [far, again] = who.far === undefined ? [FAR, AGAIN] : [who.far, 0];
  // What a person can't see coming takes the time of a reaction, and what they see coming is done a little early or late.
  const reaction = (choose) => steps(Math.max(0.55 * who.simple, dice.bell(who.simple + (choose ? who.choose * less : 0), who.scatter)));
  const shift = (isUp) => steps(dice.bell((who.lean + (isUp ? UP_LATE : 0)) * less, who.hand * (isUp ? UP_WIDE : 1) * less));
  const sight = 1 - Math.min(1, (1 - who.foresight) * less) / way.sees;
  const often = (share) => (share / 100) * (1.5 - who.skill) * less;
  const long = ([, low, high]) => Math.round(dice.between(low, high) * (1.3 - 0.6 * who.skill));
  const next = (mean) => Math.max(1, Math.round(-Math.log(1 - dice.next()) * mean));

  table.begin(mix(seed, who.id, level, tries), level, help);
  let [held, x, y] = [0, 96, 72];
  // What they are about to do: when, what, how much too late, why, and how far beside the place.
  let [due, act, late, why, miss] = [-1, 0, 0, "", 1];
  // The button that they will take by mistake instead of it, or 0.
  let wrong = 0;
  // When the hand is free again, when they look ahead again, whether they see the end of what they did themselves, and
  // whether they have just thought about it.
  let [free, look, isOwn, hasThought] = [0, 0, true, false];
  // When they looked ahead the last time, and how often they have gone on with the same picture of what will be.
  let [looked, goes] = [0, 0];
  // When each button went down the last time, and when the direction was turned around, and how often in a row.
  const downs = new Int32Array(7).fill(-999);
  let [turned, turns] = [-999, 0];
  let known = 0;
  // Mistakes: what is down instead, until when, and when the next one comes.
  let [slip, until] = [0, 0];
  let nextSlip = who.slips ? next(MINUTE / (who.slips * less)) : Infinity;
  let nextLook = way.looks && who.clumsy ? next(way.looks[0]) : Infinity;
  // For answers in a row: how many so far, how many can have been shown before, and when the last one was due.
  let [row, shown, answered] = [0, 0, 0];
  let fault = { why: "", at: -999, ms: 0 };
  const hurts = [];
  const blame = (t, what, ms) => {
    fault = { why: what, at: t, ms: Math.round(ms) };
    log?.(t, what, fault.ms);
  };
  const instead = (t, buttons, length, what) => {
    [slip, until] = [buttons, t + length];
    blame(t, what, length * STEP_MS);
    if (due >= 0) [due, look, isOwn] = [-1, until, true];
    look = Math.max(look, until);
  };

  let t = 0;
  for (; t < most; t++) {
    if (table.over || (!isRun && table.level !== level)) break;
    if (until === t && t > 0) [held, free, look, isOwn] = [slip, t + 1, t, true];
    if (t >= until) {
      if (t >= nextSlip) {
        // Half of the slips are a wrong button, the others are a moment of sleep.
        const isAsleep = dice.is(0.5);
        instead(t, isAsleep ? held : other(held, known, dice), Math.round(isAsleep ? dice.between(15, 45) : dice.between(5, 15)), isAsleep ? "asleep" : "wrong button");
        const tired = 1 + Math.max(0, t / MINUTE - who.patience) * 0.25;
        nextSlip = until + next(MINUTE / (who.slips * less * tired));
      } else if (t >= nextLook) {
        const length = long(way.looks);
        if (!table.hurts(0, x, y, length + 20)) instead(t, 0, length, "looked around");
        goes = 99;
        nextLook = t + length + next(way.looks[0]);
      }
    }
    if (t >= until && due < 0 && t >= free - again) {
      // They look ahead, or something that nobody could see coming has happened.
      const isTime = t >= look;
      const isNews = !isTime && t % check === 0 && differs(table.robot(table.real) >>> 0, held);
      const isFresh = isOwn || goes >= 3 || t - looked >= far;
      const k = isTime ? table.ahead(held, x, y, far, every, isFresh ? 0 : far + 1 - (t - looked)) : isNews ? 0 : -1;
      if (isNews) table.wish = table.robot(table.real) >>> 0;
      if (isTime && k < 0) [look, looked, goes, isOwn] = [t + Math.max(1, far - again), t, isFresh ? 0 : goes + 1, false];
      if (k >= 0) {
        act = table.wish;
        const down = act & BUTTONS & ~held;
        const isUp = down === 0;
        // A button that they have just used needs no new decision, but another place to touch does.
        const isElsewhere = (down & TOUCH) !== 0 && Math.abs(((act >>> 8) & 255) - x) + Math.abs(((act >>> 16) & 255) - y) > 12;
        const isNew = !isUp && (isElsewhere || t + k - downs[31 - Math.clz32(down)] > 45);
        const isTurn = (down & ARROWS) !== 0 && isBack(down, downs, t);
        const isSurprise = isNews || (isTime && isFresh && !isOwn && k < again - every);
        let pause = 0;
        if (isNew && !isSurprise && !hasThought && way.thinks && who.clumsy && dice.is(often(way.thinks[0]))) pause = long(way.thinks);
        const wait = Math.min(40, turns * 4);
        if (isTurn && turns > 2 && !hasThought && who.clumsy && !table.hurts(0, x, y, wait + 30)) {
          // Nobody turns around many times in a second when there is no danger: they let go, longer each time, and then
          // make up their mind.
          hasThought = true;
          instead(t, 0, wait, "hesitated");
        } else if (pause && !table.hurts(0, x, y, k + pause)) {
          // They stop to think, and look again afterwards.
          hasThought = true;
          answered += k + pause;
          instead(t, k > 6 ? held : 0, k + pause, "stopped to think");
        } else {
          if (!isUp) {
            // After a silence a new row begins. In a second of it no more than two or three things can have been shown.
            if (t + k - answered > 75) [row, shown] = [0, (t + k - answered) / 24];
            row += 1;
            answered = t + k;
          }
          const isChoice = who.clumsy && !isUp && (type === "think" || (isNew && (!isSurprise || !way.thinks)));
          const isWrong = isChoice && dice.is((isNew ? often(way.errs[0]) : 0) + (type === "think" && row <= shown ? forgets(row, who.span) : 0));
          // With a finger, a mistake is a wrong place.
          const isAstray = isWrong && (act & TOUCH) !== 0;
          miss = isAstray ? 12 : 1;
          // The wrong button comes when the right one would have come, and not at once.
          wrong = isWrong && !isAstray ? other(act & BUTTONS, known, dice) : 0;
          if (isSurprise || (isNew && !dice.is(sight))) [late, why] = [reaction(!isUp), "surprised"];
          else [late, why] = [shift(isUp), "timing"];
          due = Math.max(free, t, t + k + late);
          hasThought = false;
        }
      }
    }
    if (due >= 0 && t >= due && t >= until && wrong) {
      const length = long(way.errs);
      // Who has time to think sees that a wrong way would hurt at once, the better ones more often.
      const isCareful = way.thinks && type !== "think" && dice.is(0.4 + 0.5 * who.skill);
      if (!isCareful || !table.hurts(wrong, x, y, length)) {
        instead(t, wrong, length, type === "think" ? "wrong answer" : way.thinks ? "wrong way" : "wrong button");
      }
      wrong = 0;
    }
    if (due >= 0 && t >= due && t >= until) {
      const down = act & BUTTONS & ~held;
      if (down & ARROWS) {
        if (isBack(down, downs, t)) [turned, turns] = [t, t - turned < 45 ? turns + 1 : 0];
      }
      for (let i = 0; i < 7; i++) if (down & (1 << i)) downs[i] = t;
      known |= act & BUTTONS;
      held = act & 255;
      if (act & NEAR) [x, y] = [((act >>> 8) & 255) + dice.bell(0, who.aim * miss), ((act >>> 16) & 255) + dice.bell(0, who.aim * miss)];
      if (miss > 1) blame(t, "wrong place", 0);
      else if (Math.abs(late) > 3) blame(t, why === "timing" ? (late < 0 ? "too early" : "too late") : why, late * STEP_MS);
      log?.(t, `[${names(held)}]`, late * STEP_MS);
      due = -1;
      free = t + (down ? who.down : who.up);
      [look, isOwn] = [t, true];
    }
    if (t < until) held = slip;
    table.move(table.real, held, x | 0, y | 0);
    if (held & NEAR && t % 2 === 0) {
      // A finger that is down follows what it wants to reach, a little behind.
      const wish = table.robot(table.real) >>> 0;
      if (wish & NEAR) [x, y] = [x + (((wish >>> 8) & 255) - x) * who.follow, y + (((wish >>> 16) & 255) - y) * who.follow];
    }
    if (table.heard(BAD)) {
      hurts.push({ t, why: t - fault.at < 90 ? fault.why : "", ms: fault.ms });
      log?.(t, "HURT", 0);
    }
  }
  const won = !isRun && table.level > level;
  return { won, over: !!table.over, stuck: !won && !table.over, steps: t, score: table.score, level: table.level, hurts, last: t - fault.at < 120 ? fault : { why: "", at: -1, ms: 0 } };
}

const NAMES = ["left", "right", "up", "down", "fire", "alt", "touch"];
export const names = (buttons) => NAMES.filter((_, i) => buttons & (1 << i)).join("+") || "nothing";

/** Another button than `right`, from those that one has used in this game. */
function other(right, known, dice) {
  const some = [1, 2, 4, 8, 16, 32].filter((one) => known & one && !(right & one));
  const list = some.length ? some : [1, 2, 4, 8].filter((one) => !(right & one));
  return list[Math.floor(dice.next() * list.length)];
}

/** Whether an arrow turns around what the other arrow has just done. */
function isBack(down, downs, t) {
  const against = down & 1 ? 1 : down & 2 ? 0 : down & 4 ? 3 : 2;
  return t - downs[against] < 20;
}

/** The chance to have forgotten answer number `row` of a list [5]. Only what was shown in the silence before can be
 * forgotten: a long way through a puzzle is not a list that one learns by heart. How steep it is, is an estimate. */
export function forgets(row, span) {
  return Math.max(0, Math.min(0.6, (row - span) * 0.2));
}

/** Somebody who makes no mistake at all. With this one the crowd has to do as well as the robot. */
export const PERFECT = {
  id: 0, age: 0, kind: 2, skill: 1, simple: 0, choose: 0, scatter: 0, hand: 0, lean: 0, slips: 0, patience: 99, foresight: 1,
  span: 99, down: 1, up: 1, aim: 0, follow: 1, clumsy: 0, far: 0,
};
