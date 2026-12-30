// Whether a game is fair: a crowd of simulated players plays it, and this says where it is too hard or too easy.
//
//   node tools/crowd.mjs NAME               the whole check, with 300 players
//   node tools/crowd.mjs NAME --quick       60 players, for while one works on it
//   node tools/crowd.mjs NAME --levels 1-20 only these levels. --at 10,20 plays exactly these two
//   node tools/crowd.mjs NAME --trace 40    what some players did who lost level 40. In a run --trace is enough
//   node tools/crowd.mjs NAME --json        everything as JSON, for other tools
//   node tools/crowd.mjs --all              one line for each game, with 60 players. --people 300 takes more of them
//
// The way of playing comes from `mode` ("levels" or "run") and `type` in about.json; --mode and --type say something else.
// --seed 2 is another crowd. --workers 1 leaves one half of a small computer to others.
//
// Who the players are is in tools/people.mjs, and what is fair in tools/fair.mjs. It ends with 1 when something is unfair,
// and with 2 when a game can't be played.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { clock, FAIR, goal, helpFaults, helpRunFaults, levelFaults, LEVELS, luck, median, milestones, MINUTES, quantile, runFaults, startFaults } from "./fair.mjs";
import { HERE } from "./file.mjs";
import { AGES, crowd, KINDS, MINUTE, play, SECOND, Table, TYPES } from "./people.mjs";

// ---- In a worker: it gets a task, plays, and tells the results ----

function work() {
  const { name, type, seed, count, stride } = workerData;
  const table = new Table(name);
  const people = crowd(count, seed);
  parentPort.on("message", (task) => parentPort.postMessage(task.isRobot ? robot(table, task) : task.who.map((i) => one(table, people[i], type, seed, stride, task))));
  parentPort.postMessage(null);
}

/** One game of one player, with what the statistics need. */
function one(table, who, type, seed, stride, { level = 1, tries = level, help = 0, round = 0, most, isRun = false }) {
  let end;
  try {
    end = play(table, who, { type, level, seed: seed * 1000 + round, tries, help, most, isRun, stride });
  } catch (error) {
    throw new Error(`player ${who.id} at level ${level}, after ${(table.time / SECOND).toFixed(1)} s: ${error.message}`);
  }
  const causes = {};
  for (const hurt of end.hurts) causes[hurt.why] = (causes[hurt.why] ?? 0) + 1;
  return { id: who.id, age: who.age, kind: who.kind, won: end.won, stuck: end.stuck, over: end.over, seconds: end.steps / SECOND, score: end.score, causes, steps: end.steps };
}

/** How many of `count` tries the robot wins by itself. */
function robot(table, { level, count }) {
  let won = 0;
  for (let i = 0; i < count; i++) {
    table.begin(i * 7919 + level, level, 0);
    for (let t = 0; t < 4 * MINUTE && !table.over && table.level === level; t++) {
      const wish = table.robot(table.real) >>> 0;
      table.move(table.real, wish & 255, (wish >>> 8) & 255, (wish >>> 16) & 255);
    }
    if (table.level > level) won += 1;
  }
  return won;
}

/** Some workers that play one game, and take the next task when they are done with one. */
class Pool {
  constructor(size, data) {
    this.waiting = [];
    this.free = [];
    // This one only ever ends with an error: when a game stops in a worker.
    let stop;
    this.broken = new Promise((_, no) => (stop = no));
    this.broken.catch(() => {});
    this.workers = Array.from({ length: size }, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: data });
      worker.on("message", (answer) => {
        worker.done?.(answer);
        worker.done = undefined;
        const next = this.waiting.shift();
        if (next) this.give(worker, next);
        else this.free.push(worker);
      });
      worker.on("error", stop);
      return worker;
    });
  }

  give(worker, [task, done]) {
    worker.done = done;
    worker.postMessage(task);
  }

  ask(task) {
    return new Promise((done) => {
      const worker = this.free.pop();
      if (worker) this.give(worker, [task, done]);
      else this.waiting.push([task, done]);
    });
  }

  /** The games of all these players, in small parts so that no worker waits long for the other. */
  async games(who, task) {
    const parts = [];
    for (let i = 0; i < who.length; i += 15) parts.push(this.ask({ ...task, who: who.slice(i, i + 15) }));
    return (await Promise.all(parts)).flat();
  }

  close() {
    for (const worker of this.workers) worker.terminate();
  }
}

// ---- The check ----

const share = (list, is) => (list.length ? (100 * list.filter(is).length) / list.length : 0);
const everybody = (count) => Array.from({ length: count }, (_, i) => i);
/** A part of them. The first players of a crowd are of all ages and kinds, as the whole crowd is. */
const some = (count, part) => everybody(Math.round(count * part));
const add = (list) => {
  const all = {};
  for (const { causes } of list) for (const [name, count] of Object.entries(causes)) all[name] = (all[name] ?? 0) + count;
  return all;
};
const byKind = (games, is) => KINDS.map((_, kind) => share(games.filter((game) => game.kind === kind), is));
const byAge = (games, is) => AGES.map((age, i) => {
  const own = games.filter((game) => game.age === i);
  return { name: `people from ${age.from} to ${age.to} years`, good: share(own, is), count: own.length };
});

async function checkLevels(pool, { type, count, levels, isQuick, isPart }) {
  const extra = isQuick ? luck(50, count) : 0;
  const all = new Map();
  const [robotTries, hands] = isQuick ? [10, [20]] : [20, [10, 20, 40]];
  const point = (level) => {
    const games = all.get(level);
    return {
      level,
      goal: goal(type, level),
      tries: games.length,
      won: share(games, (game) => game.won),
      kinds: byKind(games, (game) => game.won),
      stuck: share(games, (game) => game.stuck),
      seconds: median(games.filter((game) => game.won).map((game) => game.seconds)),
      causes: add(games.filter((game) => !game.won)),
    };
  };
  const more = async (level, round) => {
    const games = await pool.games(everybody(count), { level, round });
    all.set(level, [...(all.get(level) ?? []), ...games]);
  };
  // The first level three times, because every age group is looked at by itself there.
  const robots = levels.map((level) => pool.ask({ isRobot: true, level, count: robotTries }));
  await Promise.all(levels.flatMap((level) => (level === 1 ? [0, 1, 2] : [0]).map((round) => more(level, round))));
  // Where it is close, the same people play once more, so that chance does not decide.
  if (!isQuick) await Promise.all(levels.filter((level, i) => level > 1 && isClose(levels.map(point), i)).map((level) => more(level, 1)));

  const points = levels.map(point);
  for (const [i, won] of (await Promise.all(robots)).entries()) points[i].robot = (100 * won) / robotTries;
  const faults = levelFaults(type, points, extra);
  const first = all.get(1);
  const ages = first ? byAge(first, (game) => game.won) : [];
  faults.push(...startFaults(ages, "win level 1"));

  // The helping hand, where there is something to help with.
  const hand = [];
  if (!isPart) {
    for (const level of hands) {
      const { won } = points.find((one) => one.level === level);
      if (won < 95) hand.push({ level, won, helped: share(await pool.games(everybody(count), { level, help: 1 }), (game) => game.won) });
    }
    faults.push(...helpFaults(hand));
  }
  const steps = [...all.values()].flat().reduce((sum, game) => sum + game.steps, 0);
  return { points, ages, hand, faults, extra, steps };
}

/** Whether chance could decide about this level: it is near a limit, or near one together with a neighbour. */
function isClose(points, i) {
  const own = points[i];
  const near = (value, limit, wide) => Math.abs(value - limit) < wide;
  if (near(Math.abs(own.won - own.goal), FAIR.off(own.level), 1.5 * luck(own.won, own.tries))) return true;
  return [i - 1, i].some((k) => {
    const [a, b] = [points[k], points[k + 1]];
    if (!a || !b) return false;
    const step = b.won - a.won;
    const wide = 1.5 * Math.hypot(luck(a.won, a.tries), luck(b.won, b.tries));
    return near(step, FAIR.up, wide) || near(-step, a.goal - b.goal + FAIR.down, wide);
  });
}

/** The runs whose scores are for story.json. */
const STORY = [2, 5, 10, 20];

async function checkRun(pool, { type, count, isQuick }) {
  const extra = isQuick ? luck(50, count) : 0;
  const most = 3 * MINUTES[type] * MINUTE;
  // Everybody plays a first run, and the fifth one, which stands for the typical run. A third of them also plays others.
  const run = (tries, who = everybody(count), help = 0) => pool.games(who, { tries, help, most, isRun: true });
  const third = some(count, 1 / 3);
  const [first, second, fifth, tenth, last, helped] = await Promise.all([run(1), run(2, third), run(5), run(10, third), run(20, third), run(5, third, 1)]);

  const faults = runFaults(type, fifth, extra);
  const soon = first.filter((game) => game.over && game.seconds < 10).length;
  if (soon) faults.push(`${soon} of ${count} lose in the first 10 seconds of their first run, and nobody should.`);
  const isMinute = (game) => game.seconds >= 60 || !game.over;
  const beginners = first.filter((game) => game.kind === 0);
  const ages = byAge(first, isMinute);
  faults.push(...startFaults([{ name: "beginners", good: share(beginners, isMinute), count: beginners.length }, ...ages], "play for a minute in their first run"));
  const seconds = (games) => median(games.map((game) => game.seconds));
  const hand = { without: seconds(fifth.filter((game) => game.id < third.length)), helped: seconds(helped) };
  faults.push(...helpRunFaults(hand.without, hand.helped));

  const all = [first, second, fifth, tenth, last, helped].flat();
  return {
    goal: MINUTES[type] * 60,
    typical: seconds(fifth),
    first: seconds(first),
    best: quantile(fifth.map((game) => game.seconds), 0.9),
    kinds: KINDS.map((_, kind) => seconds(fifth.filter((game) => game.kind === kind))),
    minute: byKind(first, isMinute),
    ages,
    hand,
    causes: add(fifth),
    lengths: fifth.map(({ seconds, over }) => ({ seconds, over })),
    story: milestones([second, fifth, tenth, last].map((games) => games.map((game) => game.score))),
    faults,
    extra,
    steps: all.reduce((sum, game) => sum + game.steps, 0),
  };
}

// ---- What is printed ----

const cell = (value, wide) => String(value).padStart(wide);
const faultsOf = ({ faults }) => `${faults.length} fault${faults.length === 1 ? "" : "s"}`;
const percent = (value, wide = 9) => cell(Math.round(value), wide);

function printLevels({ points, extra }) {
  console.log(["level", "goal", "crowd", "beginner", "average", "good", "robot", "stuck", "seconds"].map((one, i) => cell(one, i ? 9 : 5)).join(""));
  for (const one of points) {
    const off = one.won - one.goal;
    const mark = Math.abs(off) <= FAIR.off(one.level) + extra ? "" : off < 0 ? "  too hard" : "  too easy";
    console.log(cell(one.level, 5) + percent(one.goal) + percent(one.won) + one.kinds.map((kind) => percent(kind)).join("") + percent(one.robot) + percent(one.stuck) + percent(one.seconds) + mark);
  }
}

function printRun(result) {
  const row = (name, cells) => console.log(name.padEnd(30) + cells.map((one) => cell(one, 9)).join(""));
  row("", ["goal", "crowd", ...KINDS.map((kind) => kind.name)]);
  row("typical run, in minutes", [clock(result.goal), clock(result.typical), ...result.kinds.map(clock)]);
  row("best tenth, at least", [clock(2 * result.typical), clock(result.best)]);
  row("a minute in the first run", [90, "", ...result.minute.map(Math.round)]);
  // How many still play, as a row of numbers: one sees a wall at once.
  const still = Array.from({ length: 13 }, (_, i) => (i * result.goal) / 6);
  row("still there after", still.map(clock));
  row("of a hundred", still.map((at) => Math.round(share(result.lengths, (run) => run.seconds >= at))));
  console.log(`A typical player reaches ${result.story.map((score, i) => `${score} in run ${STORY[i]}`).join(", ")}: these are for "at" in story.json.`);
}

function print(result) {
  const { name, mode, type, count, seed, stride } = result;
  console.log(`${name}: ${mode === "run" ? "runs" : "level game"}, ${type}, ${count} players, crowd ${seed}${stride ? ` (its robot is slow, so it is asked only every ${stride} steps)` : ""}`);
  if (mode === "run") printRun(result);
  else printLevels(result);
  if (result.extra) console.log(`This was a quick look. By chance a number may be off by ${Math.round(result.extra)} points, which are not counted as a fault.`);
  for (const one of result.faults) console.log(`UNFAIR ${one}`);
  console.log(result.faults.length ? faultsOf(result) : "It is fair.");
  console.log(`${(result.steps / 1e6).toFixed(1)} million steps, ${result.cpu.toFixed(0)} s of computing in ${result.took.toFixed(0)} s`);
}

function printLine(result) {
  const start = `${result.name.padEnd(9)}${result.mode.padEnd(7)}${result.type.padEnd(8)}`;
  if (result.mode === "run") {
    console.log(`${start}typical ${clock(result.typical)} of ${clock(result.goal)}, best tenth ${clock(result.best)}, beginners with a minute ${Math.round(result.minute[0])}, ${faultsOf(result)}`);
    return;
  }
  const off = result.points.reduce((sum, one) => sum + Math.abs(one.won - one.goal), 0) / result.points.length;
  const wins = result.points.map((one) => cell(Math.round(one.won), 4)).join("");
  console.log(`${start}${wins}  off by ${cell(Math.round(off), 2)}, ${faultsOf(result)}`);
}

// ---- Some games in detail ----

/** What some players did who lost: the last things before every time that it hurt. */
function trace(name, { type, seed, count, stride, level, isRun }) {
  const table = new Table(name);
  const wanted = [0, 1, 1, 2];
  let shown = 0;
  for (const who of crowd(count, seed)) {
    if (!wanted.includes(who.kind)) continue;
    const lines = [];
    const most = isRun ? 3 * MINUTES[type] * MINUTE : 4 * MINUTE;
    const end = play(table, who, { type, level, seed: seed * 1000, tries: isRun ? 5 : level, most, isRun, stride, log: (step, what, ms) => lines.push({ step, what, ms }) });
    if (end.won || (isRun && !end.over)) continue;
    wanted.splice(wanted.indexOf(who.kind), 1);
    shown += 1;
    const age = AGES[who.age];
    console.log(`\nPlayer ${who.id}: ${KINDS[who.kind].name}, ${age.from} to ${age.to} years, reaction ${Math.round(who.simple)} ms`);
    // Six things before each time that it hurt, and before the end.
    const from = lines.flatMap((one, i) => (one.what === "HURT" ? [i] : []));
    const show = new Set([...from, lines.length].flatMap((i) => [-6, -5, -4, -3, -2, -1, 0].map((k) => i + k)));
    lines.forEach((one, i) => {
      if (!show.has(i)) return;
      if (!show.has(i - 1) && i > 0) console.log("     ...");
      const late = one.what === "HURT" ? "" : one.what.startsWith("[") ? "" : `, ${Math.abs(one.ms)} ms`;
      console.log(`${cell((one.step / SECOND).toFixed(1), 8)} s  ${one.what}${late}`);
    });
    console.log(`${cell((end.steps / SECOND).toFixed(1), 8)} s  ${end.over ? "lost" : "still not done, so it counts as stuck"}, with ${end.score} points`);
    if (!wanted.length) break;
  }
  console.log(shown ? "\n[left] is what is down from then on. HURT is the sound for something bad (see kit/head.blood)." : `None of ${count} players lost.`);
}

// ---- From the command line ----

function about(name) {
  const file = new URL(`games/${name}/about.json`, HERE);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

async function check(name, settings) {
  if (!existsSync(new URL(`built/${name}.wasm`, HERE))) throw new Error(`there is no built/${name}.wasm. Build it first: bash tools/build.sh ${name}`);
  const own = about(name);
  const mode = settings.mode ?? own.mode ?? "levels";
  const type = settings.type ?? own.type ?? "react";
  if (!TYPES.includes(type)) throw new Error(`there is no type "${type}", only ${TYPES.join(", ")}`);
  if (!["levels", "run"].includes(mode)) throw new Error(`there is no mode "${mode}", only levels and run`);
  const { count, seed } = settings;
  const [start, used] = [performance.now(), process.cpuUsage()];
  // A slow robot is asked less often, or the check would take an hour. For timing every step counts.
  const slow = new Table(name).measure();
  const stride = slow > 200 ? (type === "timing" ? 2 : 4) : slow > 35 && type !== "timing" ? 2 : 0;
  if (settings.trace !== undefined) {
    trace(name, { type, seed, count, stride, level: mode === "run" ? 1 : settings.trace, isRun: mode === "run" });
    return undefined;
  }
  const pool = new Pool(settings.workers, { name, type, seed, count, stride });
  const work = { ...settings, type };
  const result = await Promise.race([mode === "run" ? checkRun(pool, work) : checkLevels(pool, work), pool.broken]).finally(() => pool.close());
  const now = process.cpuUsage(used);
  return { name, mode, type, count, seed, stride, ...result, cpu: (now.user + now.system) / 1e6, took: (performance.now() - start) / 1000 };
}

async function main() {
  const words = process.argv.slice(2);
  const flag = (word) => words.includes(word);
  const value = (word) => (flag(word) ? words[words.indexOf(word) + 1] : undefined);
  const name = words[0]?.startsWith("--") ? undefined : words[0];
  if (!name && !flag("--all")) {
    console.log("node tools/crowd.mjs NAME, or --all. The first lines of the file tell the rest.");
    process.exit(2);
  }
  const isQuick = flag("--quick") || flag("--all");
  const count = Number(value("--people") ?? (isQuick ? 60 : 300));
  const [from, to] = (value("--levels") ?? "1-100").split("-").map(Number);
  let levels = LEVELS.filter((level) => level >= from && level <= to);
  // A few levels are played one by one.
  if (levels.length < 3) levels = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (value("--at")) levels = value("--at").split(",").map(Number).sort((a, b) => a - b);
  const settings = {
    mode: value("--mode"),
    type: value("--type"),
    seed: Number(value("--seed") ?? 1),
    workers: Math.min(2, Number(value("--workers") ?? 2)),
    count,
    levels,
    isQuick: count < 200,
    isPart: flag("--at") || flag("--levels"),
    trace: flag("--trace") ? Number(value("--trace")) || 1 : undefined,
  };
  const names = flag("--all")
    ? readdirSync(new URL("built/", HERE)).filter((file) => file.endsWith(".wasm")).map((file) => file.slice(0, -5)).filter((one) => existsSync(new URL(`games/${one}/about.json`, HERE)))
    : [name];
  const results = [];
  let isBroken = false;
  if (flag("--all") && !flag("--json")) console.log(`Wins of 100 at the levels ${settings.levels.join(", ")}`);
  for (const one of names) {
    let result;
    try {
      result = await check(one, settings);
    } catch (error) {
      console.error(`${one} stopped: ${error.message}`);
      isBroken = true;
      continue;
    }
    if (!result) return;
    results.push(result);
    if (flag("--json")) continue;
    if (flag("--all")) printLine(result);
    else print(result);
  }
  if (flag("--json")) console.log(JSON.stringify(flag("--all") ? results : results[0]));
  process.exitCode = isBroken ? 2 : results.some((one) => one.faults.length) ? 1 : 0;
}

if (isMainThread) await main();
else work();
