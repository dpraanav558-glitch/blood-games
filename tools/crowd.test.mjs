// Tests for the fairness check: node --test tools/crowd.test.mjs
// They need no built game: the statistics get made-up numbers, and the players get a small game that is written here.

import assert from "node:assert/strict";
import { test } from "node:test";
import { advice, clock, FAIR, goal, hazard, helpFaults, helpRunFaults, levelFaults, LEVELS, luck, median, milestones, nice, quantile, runFaults, startFaults, WINS } from "./fair.mjs";
import { AGES, crowd, Dice, forgets, KINDS, learned, mix, PERFECT, play, Table, TYPES } from "./people.mjs";

// ---- The goals and the statistics ----

test("the goals go in straight lines from point to point", () => {
  assert.equal(goal("react", 1), 95);
  assert.equal(goal("react", 20), 65);
  assert.equal(goal("plan", 30), 57.5);
  assert.equal(goal("timing", 70), 37.5);
  assert.equal(goal("explore", 40), 60);
  assert.equal(goal("think", 100), 50);
  for (const type of TYPES) {
    assert.ok(WINS[type]);
    for (let level = 2; level <= 100; level++) assert.ok(goal(type, level) < goal(type, level - 1));
  }
});

test("the middle, the best tenth, and numbers that are nice to read", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(quantile([0, 10], 0.9), 9);
  assert.equal(median([]), 0);
  assert.deepEqual([7, 12, 87, 1234, 8760, 12345].map(nice), [7, 12, 85, 1200, 9000, 12000]);
  assert.equal(clock(75), "1:15");
  assert.equal(clock(119.7), "2:00");
  assert.ok(Math.abs(luck(50, 300) - 2.89) < 0.01);
  assert.ok(luck(100, 300) > 0);
});

test("scores for the story never go down", () => {
  assert.deepEqual(milestones([[100, 120, 140], [300], [290], [1234]]), [120, 300, 300, 1200]);
});

// ---- The sentences for level games ----

const fairPoints = (type) => LEVELS.map((level) => ({ level, won: goal(type, level), stuck: 0, robot: 100, causes: {} }));
const changed = (type, changes) => fairPoints(type).map((one) => (one.level in changes ? { ...one, ...changes[one.level] } : one));

test("a game that follows the goal has no faults", () => {
  for (const type of TYPES) assert.deepEqual(levelFaults(type, fairPoints(type)), []);
});

test("one level that is too hard", () => {
  const faults = levelFaults("react", changed("react", { 40: { won: 12, causes: { surprised: 60, "too late": 10 } } }));
  assert.equal(faults[0], "Level 40 is won by 12 of 100 and should be by 50: too hard. Mostly (86 of 100 times) they see it too late. Show what is coming earlier, or make it slower.");
  assert.match(faults[1], /^Between levels 30 and 40 it gets hard at once: the wins fall from 58 to 12 of 100, and should by 8 points/);
  assert.match(faults[2], /^Levels 50 to 100 are easier than level 40/);
  assert.equal(faults.length, 3);
});

test("levels that miss the goal in the same direction are told together", () => {
  const faults = levelFaults("plan", changed("plan", { 1: { won: 100 }, 80: { won: 60 }, 90: { won: 58 }, 100: { won: 55 } }));
  assert.ok(faults.includes("Levels 80 to 100 are too easy: won by 60, 58, 55 of 100, and should be by 33, 29, 25."));
  assert.ok(faults.some((one) => one.startsWith("Levels 80 to 100 are easier than level 70: ")));
  assert.equal(faults.length, 2);
});

test("above level 60 a little more is allowed, and in a quick look what chance may do", () => {
  assert.equal(levelFaults("react", [{ level: 60, won: goal("react", 60) + 11, stuck: 0 }]).length, 1);
  assert.equal(levelFaults("react", [{ level: 70, won: goal("react", 70) + 11, stuck: 0 }]).length, 0);
  assert.equal(levelFaults("react", [{ level: 60, won: goal("react", 60) + 15, stuck: 0 }], 6).length, 0);
});

test("getting stuck, and a weak robot, are faults of their own", () => {
  const faults = levelFaults("explore", changed("explore", { 25: { stuck: 9 }, 100: { robot: 40 } }));
  assert.match(faults[0], /^They get stuck at level 25: 9 of 100/);
  assert.match(faults[1], /^The robot itself wins only 40 of 100 at level 100/);
  assert.equal(faults.length, 2);
});

test("advice needs one cause that stands out", () => {
  assert.equal(advice({}), "");
  assert.equal(advice({ surprised: 1, asleep: 1, hesitated: 1, "wrong way": 1 }), "");
  assert.match(advice({ "too late": 3, "too early": 3, surprised: 4 }), /^Mostly \(60 of 100 times\) they miss the right moment/);
});

test("an age group that has no fair start", () => {
  const faults = startFaults([{ name: "people from 18 to 24", good: 97, count: 129 }, { name: "people from 59 to 65", good: 80, count: 129 }], "win level 1");
  assert.deepEqual(faults, ["The start is too hard: 90 of 100 should win level 1, and only 80 of the people from 59 to 65 do."]);
  assert.deepEqual(startFaults([{ name: "x", good: 88, count: 43 }], "win level 1"), [], "chance gets the benefit of the doubt");
});

test("the helping hand has to help", () => {
  assert.equal(helpFaults([{ level: 20, won: 65, helped: 66 }]).length, 1);
  assert.equal(helpFaults([{ level: 20, won: 65, helped: 80 }, { level: 10, won: 99, helped: 99 }]).length, 0);
  assert.equal(helpRunFaults(180, 185).length, 1);
  assert.equal(helpRunFaults(180, 220).length, 0);
});

// ---- The sentences for runs ----

/** Runs that end as often as `lose` says: how many of a hundred lose in the 20 seconds from a time on. */
function runs(lose, count = 600, most = 540) {
  const list = [];
  let there = count;
  for (let from = 0; from < most && there >= 1; from += 20) {
    const lost = (there * lose(from)) / 100;
    for (let i = 0; i < Math.round(lost); i++) list.push({ seconds: from + (20 * (i + 0.5)) / Math.round(lost), over: true });
    there -= Math.round(lost);
  }
  while (list.length < count) list.push({ seconds: most, over: false });
  return list;
}
// Nearly safe for a minute, and then ten to fifteen of a hundred in 20 seconds: with this shape all goals are met at once.
const good = (from) => (from === 0 ? 0 : from < 60 ? 2 : 9 + from / 100);

test("a fair run", () => {
  assert.deepEqual(runFaults("react", runs(good)), []);
});

test("runs that are too short or too long", () => {
  assert.match(runFaults("react", runs((from) => good(from) * 2.5))[0], /^A typical run takes 1:\d\d minutes and should take 3:00 minutes: too hard/);
  assert.match(runFaults("react", runs((from) => good(from) / 3))[0], /too easy/);
  assert.match(runFaults("plan", runs(good, 600, 900))[0], /should take 5:00 minutes: too hard/);
});

test("the best tenth", () => {
  const even = Array.from({ length: 300 }, (_, i) => ({ seconds: 60 + i * 0.8, over: true }));
  assert.ok(runFaults("react", even).some((one) => one.startsWith("The best tenth play for 4:3")));
  // Those who are still there when the check ends are not a fault.
  const long = even.map((one) => (one.seconds < 200 ? one : { seconds: 200, over: false }));
  assert.ok(!runFaults("react", long).some((one) => one.startsWith("The best tenth")));
});

test("a wall", () => {
  const faults = runFaults("react", runs((from) => (from === 180 ? 60 : good(from))));
  assert.ok(faults.some((one) => one.startsWith("A wall: between 3:00 and 3:20 minutes, 60 of 100")));
});

test("losing at once, and a flat stretch", () => {
  assert.match(runFaults("react", [{ seconds: 7, over: true }, ...runs(good)])[0], /^1 of 601 lose in the first 10 seconds/);
  const flat = runFaults("react", runs((from) => (from < 60 ? 12 : from < 340 ? 0 : 30), 600, 900), 0);
  assert.ok(flat.every((one) => typeof one === "string"));
  const half = runs((from) => (from < 80 ? 17 : from < 260 ? 0 : 12), 600, 900);
  assert.ok(runFaults("react", half).some((one) => /^Nobody loses between 1:\d\d and 4:\d\d minutes/.test(one)));
});

test("a run that gets easier", () => {
  const faults = runFaults("react", runs((from) => (from < 120 ? 14 : 2)));
  assert.ok(faults.some((one) => /^After \d:\d\d minutes it gets easier/.test(one)));
});

test("how many lose in a window, of those who still play", () => {
  const rows = hazard([{ seconds: 5, over: true }, { seconds: 25, over: true }, { seconds: 40, over: false }, { seconds: 40, over: false }]);
  assert.deepEqual(rows.map((one) => [one.there, one.lost]), [[4, 1], [3, 1]]);
});

// ---- The people ----

test("the same crowd every time, made like the plan says", () => {
  assert.deepEqual(crowd(60, 1), crowd(60, 1));
  assert.notDeepEqual(crowd(60, 1), crowd(60, 2));
  for (const count of [60, 100, 300]) {
    const people = crowd(count);
    KINDS.forEach((kind, i) => assert.ok(Math.abs((100 * people.filter((who) => who.kind === i).length) / count - kind.share) <= 5));
    AGES.forEach((_, i) => assert.ok(Math.abs(people.filter((who) => who.age === i).length - count / 7) <= 1));
  }
});

test("older people react later, by as much as in the study", () => {
  const people = crowd(2800);
  AGES.forEach((age, i) => {
    const own = people.filter((who) => who.age === i);
    const middle = own.reduce((sum, who) => sum + who.simple, 0) / own.length;
    assert.ok(Math.abs(middle - age.reaction) < 5, `${middle} should be ${age.reaction}`);
  });
});

test("practice helps, the first tries most", () => {
  assert.ok(Math.abs(learned(1) - 1.2) < 0.001);
  assert.ok(learned(1) - learned(2) > learned(10) - learned(20));
  assert.ok(learned(100) < learned(20) && learned(1000) > 0.7);
});

test("what is longer than the span is forgotten more and more often", () => {
  assert.equal(forgets(5, 6.5), 0);
  assert.ok(forgets(8, 6.5) < forgets(9, 6.5));
  assert.equal(forgets(30, 6.5), 0.6);
});

test("dice", () => {
  const dice = new Dice(mix(1, 2, 3));
  const throws = Array.from({ length: 4000 }, () => dice.bell(10, 2));
  assert.ok(Math.abs(median(throws) - 10) < 0.2);
  assert.ok(Math.max(...throws) <= 16);
});

/** A small game for the players: a light goes on every 0.9 seconds and stays on for `width` steps. FIRE counts while it is
 * on. Four misses end a level, and ten hits win it. When `isNews`, the light comes at a moment that nobody can know. */
function lights(width, isNews = false) {
  const memory = { buffer: new ArrayBuffer(65536) };
  const words = new Uint32Array(memory.buffer);
  const [SCORE, OVER, SOUND, TIME, SEED, HELD, LEVEL, ON, MISSES, HITS] = [0, 2, 3, 4, 5, 7, 11, 14, 15, 16];
  let free = 1024;
  const roll = (g) => {
    let s = words[g + SEED];
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    words[g + SEED] = s;
    return (s >>> 0) / 4294967296;
  };
  const miss = (g) => {
    words[g + MISSES] += 1;
    words[g + SOUND] = 5 * 256;
    if (words[g + MISSES] === 4) words[g + OVER] = 1;
  };
  return {
    memory,
    blood_alloc: (size) => (free += size + 64) - size - 64,
    g_size: () => 80,
    g_new(at, seed, wish) {
      const g = at >> 2;
      words.fill(0, g, g + 20);
      words[g + SEED] = seed || 1;
      words[g + LEVEL] = wish >>> 8;
      // ON is the step in which the light goes on, or 0 while nobody knows it yet.
      words[g + ON] = isNews ? 0 : 54;
    },
    g_step(at, buttons) {
      const g = at >> 2;
      const pressed = buttons & ~words[g + HELD] & 16;
      words[g + HELD] = buttons;
      words[g + TIME] += 1;
      words[g + SOUND] = 0;
      if (words[g + OVER]) return;
      const [t, on] = [words[g + TIME], words[g + ON]];
      if (!on && roll(g) < 0.02) words[g + ON] = t;
      let isDone = false;
      if (on && pressed) {
        isDone = true;
        if (t >= on && t < on + width) [words[g + HITS], words[g + SCORE]] = [words[g + HITS] + 1, words[g + SCORE] + 10];
        else miss(g);
      } else if (on && t >= on + width) {
        isDone = true;
        miss(g);
      }
      if (isDone) words[g + ON] = isNews ? 0 : on + 54;
      if (words[g + HITS] === 10) [words[g + LEVEL], words[g + HITS]] = [words[g + LEVEL] + 1, 0];
    },
    g_robot(at) {
      const g = at >> 2;
      const next = words[g + TIME] + 1;
      const on = words[g + ON];
      if (words[g + HELD] & 16) return 0;
      if (isNews) return on ? 16 : 0;
      return on && next === on + (width >> 1) ? 16 : 0;
    },
  };
}
const wins = (table, people, settings) => (100 * people.filter((who) => play(table, who, { level: 1, seed: 3, ...settings }).won).length) / people.length;

test("somebody without mistakes wins like the robot", () => {
  for (const type of TYPES) {
    assert.equal(wins(new Table(lights(3)), crowd(20).map((who) => ({ ...PERFECT, id: who.id })), { type }), 100, type);
  }
});

test("the same player and the same seed give the same game, and another try another one", () => {
  const table = new Table(lights(6));
  const [who] = crowd(1);
  const settings = { type: "timing", level: 1, seed: 3 };
  assert.deepEqual(play(table, who, settings), play(table, who, settings));
  const some = Array.from({ length: 8 }, (_, seed) => play(table, who, { ...settings, seed }).steps);
  assert.ok(new Set(some).size > 1);
});

test("good players beat average ones, and these beat beginners", () => {
  for (const [game, type] of [[lights(7), "timing"], [lights(24, true), "react"]]) {
    const table = new Table(game);
    const people = crowd(300);
    const [beginner, average, best] = KINDS.map((_, kind) => wins(table, people.filter((who) => who.kind === kind), { type }));
    assert.ok(best > average + 8 && average > beginner + 8, `${type}: ${beginner}, ${average}, ${best}`);
  }
});

test("a moment that one sees coming is hit about as well as in the study, and a surprise takes a reaction", () => {
  // In [3] of people.mjs, 53 of 100 presses missed lights of 50, 117 and 200 ms. These people do a little better, because
  // in a game one sees a thing move and does not only wait for it.
  const people = crowd(100);
  const missed = [3, 7, 12].map((width) => {
    const table = new Table(lights(width));
    let [hits, misses] = [0, 0];
    for (const who of people) for (let seed = 0; seed < 5; seed++) {
      const end = play(table, who, { type: "timing", level: 1, seed, isRun: true, most: 3600 });
      hits += end.score / 10;
      misses += end.hurts.length;
    }
    return (100 * misses) / (hits + misses);
  });
  const all = missed.reduce((a, b) => a + b, 0) / 3;
  assert.ok(missed[0] > missed[1] && missed[1] > missed[2], missed.join());
  assert.ok(all > 30 && all < 60, missed.join());
  // Nobody presses 100 ms after something that they could not know.
  assert.ok(wins(new Table(lights(6, true)), people, { type: "timing" }) < 5);
  assert.ok(wins(new Table(lights(45, true)), people, { type: "timing" }) > 90);
});

test("the limits are those of the plan", () => {
  assert.equal(FAIR.off(60), 10);
  assert.equal(FAIR.off(61), 12);
  assert.equal(FAIR.wall, 35);
  assert.equal(FAIR.window, 20);
});

test("wrong decisions are made as often as they should be, also when they are planned ahead", () => {
  // The light of this game can be seen coming, so every answer is found some steps before its time.
  const table = new Table(lights(12));
  for (const [type, what, low, high] of [["react", "wrong button", 4, 11], ["plan", "wrong way", 5, 14], ["think", "wrong answer", 2, 8]]) {
    let [wrong, all] = [0, 0];
    for (const who of crowd(150)) {
      play(table, { ...who, slips: 0 }, { type, level: 1, seed: 3, isRun: true, most: 3600, log: (_, name) => {
        if (name === what) wrong += 1;
        if (name === "[fire]") all += 1;
      } });
    }
    const percent = (100 * wrong) / (wrong + all);
    assert.ok(percent > low && percent < high, `${type}: ${percent}`);
  }
});
