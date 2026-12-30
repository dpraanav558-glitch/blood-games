// What is fair: the goals for every type of game, and the sentences that say where a game misses them. Only numbers go in
// and out here, no game is played. tools/crowd.mjs plays, and tools/crowd.test.mjs tests this file.

/** The levels that a full check plays. */
export const LEVELS = [1, 3, 5, 8, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100];

const FIRM = [[1, 95], [20, 65], [40, 50], [100, 25]];
/** Of a hundred tries, how many should win a level: [level, wins], and straight lines in between. */
export const WINS = {
  react: FIRM,
  timing: FIRM,
  plan: FIRM,
  explore: [[1, 95], [20, 75], [40, 60], [100, 40]],
  think: [[1, 98], [20, 85], [40, 70], [100, 50]],
};
/** How many minutes a typical run should take. There are no runs to explore; one would be like a game to plan. */
export const MINUTES = { react: 3, timing: 3, plan: 5, explore: 5, think: 4 };

export const FAIR = {
  /** How far the wins may be from the goal, in points, up to level 60 and above. */
  off: (level) => (level > 60 ? 12 : 10),
  /** From one level to the next: how much easier it may get, and how much harder than the goal itself does. */
  up: 5,
  down: 12,
  /** How many of a hundred may get stuck. */
  stuck: 5,
  /** The robot has to win at least so many of a hundred. */
  robot: 90,
  /** In every age group, and of the beginners, so many of a hundred have a good start: level 1, or a minute of a run. */
  start: 90,
  /** A typical run may be shorter or longer by this part. */
  run: 0.25,
  /** Of those who still play, so many of a hundred may lose within one window at most. */
  wall: 35,
  /** The length of a window, in seconds. */
  window: 20,
};

export function goal(type, level) {
  const points = WINS[type];
  const after = points.findIndex(([at]) => at >= level);
  if (after < 0) return points.at(-1)[1];
  if (after === 0) return points[0][1];
  const [[a, x], [b, y]] = [points[after - 1], points[after]];
  return x + ((y - x) * (level - a)) / (b - a);
}

/** The number below which `part` (0 to 1) of a list lies. */
export function quantile(list, part) {
  if (!list.length) return 0;
  const sorted = [...list].sort((a, b) => a - b);
  const at = (sorted.length - 1) * part;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (at - low);
}
export const median = (list) => quantile(list, 0.5);

/** How far a share of `count` tries may be off by chance, in points (one standard error). */
export function luck(percent, count) {
  const p = Math.min(0.98, Math.max(0.02, percent / 100));
  return count ? 100 * Math.sqrt((p * (1 - p)) / count) : 100;
}

/** Two digits that count: 1234 is 1200, and 87 is 85. */
export function nice(number) {
  if (number < 10) return Math.round(number);
  const unit = 10 ** Math.floor(Math.log10(number)) / 10;
  const half = number / unit < 50 ? 1 : 5;
  return Math.round(number / unit / half) * unit * half;
}

const round = Math.round;
/** 75 is 1:15. */
export const clock = (seconds) => `${Math.floor(round(seconds) / 60)}:${String(round(seconds) % 60).padStart(2, "0")}`;
const time = (seconds) => (round(seconds) < 60 ? `${round(seconds)} seconds` : `${clock(seconds)} minutes`);
const list = (words) => (words.length < 2 ? `${words[0] ?? ""}` : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** What a maker can do when many lose after a mistake of this kind. */
const ADVICE = {
  surprised: "they see it too late. Show what is coming earlier, or make it slower",
  "too late": "they miss the right moment by a little. Make the moment longer",
  "too early": "they miss the right moment by a little. Make the moment longer",
  "wrong button": "one wrong button is enough. Leave time to make up for it",
  "wrong place": "the finger lands beside it. Make it bigger, or leave time for a second try",
  "wrong way": "one wrong way is enough. Leave time to turn back",
  "wrong answer": "they give a wrong answer. Ask for less at once, or forgive one more",
  "stopped to think": "they have no time to think. Give more of it",
  "looked around": "they have no time to look around. Give more of it",
  hesitated: "they can't decide in time. Give more of it",
  asleep: "one moment without attention is enough. Leave time to make up for it",
  "": "they did nothing wrong before it hurt. Look at what hurts there",
};

/** What hurts most: `causes` counts mistakes by their name. "" when there is nothing to say. */
export function advice(causes) {
  // Too early and too late are the same trouble.
  const all = { ...causes };
  if (all["too early"]) all["too late"] = (all["too late"] ?? 0) + all["too early"];
  delete all["too early"];
  const sum = Object.values(all).reduce((a, b) => a + b, 0);
  const [what, count] = Object.entries(all).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!sum || count / sum < 0.3) return "";
  return `Mostly (${round((100 * count) / sum)} of 100 times) ${ADVICE[what] ?? what}.`;
}

/** The faults of a level game, as sentences.
 *   points  one for each level: { level, tries, won, stuck, robot, causes }, with won, stuck and robot out of a hundred
 *   extra   what a small crowd may be off by chance, in points */
export function levelFaults(type, points, extra = 0) {
  const faults = [];
  // Levels that miss the goal in the same direction belong together.
  let group = [];
  const close = () => {
    if (!group.length) return;
    const isHard = group[0].won < goal(type, group[0].level);
    const what = isHard ? "too hard" : "too easy";
    if (group.length === 1) {
      const [one] = group;
      faults.push(`Level ${one.level} is won by ${round(one.won)} of 100 and should be by ${round(goal(type, one.level))}: ${what}.`);
    } else {
      const won = group.map((one) => round(one.won)).join(", ");
      const should = group.map((one) => round(goal(type, one.level))).join(", ");
      const name = group.length === 2 ? `Levels ${group[0].level} and ${group[1].level}` : `Levels ${group[0].level} to ${group.at(-1).level}`;
      faults.push(`${name} are ${what}: won by ${won} of 100, and should be by ${should}.`);
    }
    if (isHard) {
      const causes = {};
      for (const one of group) for (const [name, count] of Object.entries(one.causes ?? {})) causes[name] = (causes[name] ?? 0) + count;
      const more = advice(causes);
      if (more) faults[faults.length - 1] += ` ${more}`;
    }
    group = [];
  };
  let side = 0;
  for (const one of points) {
    const off = one.won - goal(type, one.level);
    const now = Math.abs(off) > FAIR.off(one.level) + extra ? Math.sign(off) : 0;
    if (now !== side) close();
    if (now) group.push(one);
    side = now;
  }
  close();

  // From one level to the next. Levels that are all easier than one before them are told together.
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const step = b.won - a.won;
    const own = goal(type, a.level) - goal(type, b.level);
    if (step > FAIR.up + extra) {
      let last = i + 1;
      while (last + 1 < points.length && points[last + 1].won > a.won + FAIR.up + extra) last += 1;
      const name = last === i + 1 ? `Level ${b.level} is` : `Levels ${b.level} to ${points[last].level} are`;
      faults.push(`${name} easier than level ${a.level}: ${points.slice(i + 1, last + 1).map((one) => round(one.won)).join(", ")} of 100 win, and ${round(a.won)} at level ${a.level}.`);
      i = last - 1;
    } else if (-step > own + FAIR.down + extra) {
      faults.push(`Between levels ${a.level} and ${b.level} it gets hard at once: the wins fall from ${round(a.won)} to ${round(b.won)} of 100, and should by ${round(own)} points. Spread it over more levels.`);
    }
  }

  const stuck = points.filter((one) => one.stuck > FAIR.stuck + extra / 2);
  if (stuck.length) faults.push(`They get stuck at ${stuck.length > 1 ? "levels" : "level"} ${list(stuck.map((one) => one.level))}: ${list(stuck.map((one) => round(one.stuck)))} of 100 neither win nor lose within 4 minutes. Let the level end, or show the way.`);
  const weak = points.filter((one) => one.robot !== undefined && one.robot < FAIR.robot);
  if (weak.length) faults.push(`The robot itself wins only ${list(weak.map((one) => round(one.robot)))} of 100 at ${weak.length > 1 ? "levels" : "level"} ${list(weak.map((one) => one.level))}. The crowd plays with its ideas, so make the robot better there before you change the level.`);
  return faults;
}

/** Whether every age group, and the beginners, have a good start. `groups` are { name, good, count }, with good out of a
 * hundred. Chance gets the benefit of the doubt. */
export function startFaults(groups, what) {
  const weak = groups.filter((one) => one.good + luck(FAIR.start, one.count) < FAIR.start);
  if (!weak.length) return [];
  return [`The start is too hard: ${FAIR.start} of 100 should ${what}, and only ${list(weak.map((one) => `${round(one.good)} of the ${one.name}`))} do.`];
}

/** How many of a hundred lose in each window, of those who still play. `runs` are { seconds, over }. */
export function hazard(runs, window = FAIR.window) {
  const rows = [];
  for (let from = 0; ; from += window) {
    const there = runs.filter((one) => one.seconds >= from && (one.seconds > from || one.over)).length;
    if (!there) return rows;
    const lost = runs.filter((one) => one.over && one.seconds >= from && one.seconds < from + window).length;
    rows.push({ from, there, lost, percent: (100 * lost) / there });
  }
}

/** The faults in the length of runs. `runs` are { seconds, over }: over is false when it was still going on at the end of
 * the check. */
export function runFaults(type, runs, extra = 0) {
  const faults = [];
  const should = MINUTES[type] * 60;
  const lengths = runs.map((one) => one.seconds);
  const typical = median(lengths);
  const allowed = should * (FAIR.run + extra / 100);
  if (Math.abs(typical - should) > allowed) {
    faults.push(`A typical run takes ${time(typical)} and should take ${time(should)}: ${typical < should ? "too hard" : "too easy"}.`);
  }
  const soon = runs.filter((one) => one.over && one.seconds < 10).length;
  if (soon) faults.push(`${soon} of ${runs.length} lose in the first 10 seconds, and nobody should.`);
  const best = quantile(lengths, 0.9);
  // Who still plays at the end of the check would have gone on, so then nobody knows how far the best tenth would come.
  const isKnown = runs.filter((one) => !one.over).length < 0.1 * runs.length;
  if (isKnown && best < 2 * typical) {
    faults.push(`The best tenth play for ${time(best)}, and should for at least ${time(2 * typical)}, twice as long as the typical player: it gets hard too fast after the middle of a run.`);
  }

  // Windows with a few people left say nothing.
  const enough = Math.max(15, runs.length / 12);
  const rows = hazard(runs).filter((one) => one.there >= enough);
  let walls = rows.filter((one) => one.percent > FAIR.wall + extra);
  for (const one of walls) {
    faults.push(`A wall: between ${clock(one.from)} and ${clock(one.from + FAIR.window)} minutes, ${round(one.percent)} of 100 of those who still play lose. ${FAIR.wall} is the limit.`);
  }

  // The longest time in which nobody loses, as long as there are enough people who could.
  const ends = runs.filter((one) => one.over).map((one) => one.seconds).sort((a, b) => a - b);
  let [from, to] = [0, 0];
  const last = rows.length ? rows.at(-1).from + FAIR.window : 0;
  for (const [a, b] of [0, ...ends.filter((one) => one <= last)].map((one, i, all) => [one, all[i + 1] ?? last])) {
    if (b - a > to - from) [from, to] = [a, b];
  }
  if (to - from > typical) faults.push(`Nobody loses between ${clock(from)} and ${clock(to)} minutes. That is longer than a typical run: let it get harder there.`);

  // It should not get easier. Those who are left are the better ones, so half as hard is still all right.
  const parts = [];
  for (let i = 0; i + 2 < rows.length; i += 3) {
    const three = rows.slice(i, i + 3);
    const there = three.reduce((sum, one) => sum + one.there, 0);
    parts.push({ from: three[0].from, there, percent: (100 * three.reduce((sum, one) => sum + one.lost, 0)) / there });
  }
  for (let i = 1; i < parts.length; i++) {
    const before = parts.slice(0, i).reduce((a, b) => (b.percent > a.percent ? b : a));
    const now = parts[i];
    if (now.percent + 2 * luck(now.percent, now.there) < before.percent / 2) {
      faults.push(`After ${time(now.from)} it gets easier: ${round(now.percent)} of 100 lose in 20 seconds, and it was ${round(before.percent)} after ${time(before.from)}.`);
      break;
    }
  }
  return faults;
}

/** Whether the helping hand helps in a level game. `pairs` are { level, won, helped }. */
export function helpFaults(pairs) {
  return pairs
    .filter((one) => one.won < 95 && 100 - one.helped > 0.8 * (100 - one.won))
    .map((one) => `The helping hand does not help enough: at level ${one.level}, ${round(one.won)} of 100 win without it and ${round(one.helped)} with it. Of those who lose, at least one of five should win.`);
}

/** The same for runs: how many seconds a typical one takes without the helping hand, and with it. */
export function helpRunFaults(without, helped) {
  if (helped >= 1.1 * without) return [];
  return [`The helping hand does not help enough: a typical run takes ${time(without)} without it and ${time(helped)} with it. It should be a tenth longer at least.`];
}

/** The scores for `at` in story.json: what a typical player reaches in each of these runs. They never go down. */
export function milestones(scores) {
  const nices = [];
  for (const one of scores) nices.push(Math.max(nice(median(one)), nices.at(-1) ?? 0));
  return nices;
}
