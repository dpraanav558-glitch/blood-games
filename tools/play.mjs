// Plays the finished file of a game, looks for faults, and makes pictures of it.
//
//   node tools/play.mjs NAME            all checks, and a sheet of pictures in out
//   node tools/play.mjs NAME --quick    fewer games, for while one works on it
//   node tools/play.mjs NAME --levels   only the hundred levels: whether the robot can win each of them.
//                                              --levels 9-16 plays these, and --levels 9-16 --quick tries each one once
//   node tools/play.mjs NAME --music    only the music, with its first notes as text
//   node tools/play.mjs NAME --news     a sheet with a moment of the levels 1, 9, 17 ... 97, where something is new
//   node tools/play.mjs NAME --at 7:900 one big picture of the robot's game with seed 7 after 900 steps.
//                                              --at 7:900:33 begins with level 33
//   node tools/play.mjs NAME --every 60 a sheet with a picture every 60 steps instead of spread over the game
//   node tools/play.mjs NAME --moments 3,5,9
//                                              a sheet of the moments just after these sounds (see kit/head.blood)
//   node tools/play.mjs NAME --cover    the cover from about.json in big. --cover 7,900,48,36 tries another one
//   node tools/play.mjs NAME --scenes   a sheet of the five moments of its story. --scenes 300 shows them after 300 steps
//
// It ends with 1 when something is wrong.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { COLOURS, facts, GRID_HIGH, GRID_WIDE, HERE, HIGH, Play, png, sheet, WIDE } from "./file.mjs";
import { listen } from "./listen.mjs";
import { MOMENTS, readStory } from "./story.mjs";

// The time this program has worked, in ms. The time on the wall also counts the waiting when other programs are busy.
const clock = () => {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
};

const [name, ...rest] = process.argv.slice(2);
const flag = (word) => rest.includes(word);
const value = (word) => (flag(word) ? rest[rest.indexOf(word) + 1] : undefined);
const isQuick = flag("--quick");
const out = new URL("out/", HERE);
mkdirSync(out, { recursive: true });

const MINUTE = 60 * 60;
/** So many milliseconds a step and its picture may take together. */
const PATIENCE = 2.5;
const faults = new Set();
const fault = (text) => faults.add(text);
const seconds = (steps) => `${(steps / 60).toFixed(0)} s`;

const words = new URL(`games/${name}/about.json`, HERE);
const about = existsSync(words) ? JSON.parse(readFileSync(words, "utf8")) : {};
/** A run has no levels for the player. Inside it counts stages all the same, and the wish can begin with any of them. */
const isRun = about.mode === "run";

if (flag("--moments")) {
  const kinds = value("--moments").split(",").map(Number);
  const play = new Play(name, Number(value("--seed") ?? 7));
  const seen = kinds.map(() => 0);
  const [due, images, said] = [new Map(), [], []];
  while (images.length < 9 && play.steps < 4 * MINUTE && !play.head().over) {
    play.step(...play.robot());
    const { sound } = play.head();
    for (const one of [sound & 0xffff, sound >>> 16]) {
      const at = kinds.indexOf(one >> 8);
      if (at >= 0 && (seen[at] += 1) <= Math.ceil(9 / kinds.length)) due.set(play.steps + 4, one >> 8);
    }
    if (due.has(play.steps)) {
      images.push(play.image());
      said.push(`sound ${due.get(play.steps)} at step ${play.steps}`);
    }
  }
  const file = new URL(`${name}-moments.png`, out);
  writeFileSync(file, sheet(images, 3));
  console.log(`${fileURLToPath(file)}: ${said.join(", ")}`);
  process.exit(0);
}

if (flag("--cover")) {
  const other = value("--cover")?.split(",").map(Number);
  const [seed, steps, left, top] = other?.length === 4 ? other : about.cover;
  const play = new Play(name, seed);
  while (play.steps < steps && !play.head().over) play.step(...play.robot());
  const image = play.image();
  // The corner is a place in the grid, and the cover is half as wide and half as high as the picture.
  const [wide, high] = [WIDE / 2, HIGH / 2];
  const cover = new Uint8Array(wide * high);
  for (let y = 0; y < high; y++) {
    const from = (top * 2 + y) * WIDE + left * 2;
    cover.set(image.subarray(from, from + wide), y * wide);
  }
  const file = new URL(`${name}-cover.png`, out);
  writeFileSync(file, png(cover, wide, high, 4));
  console.log(fileURLToPath(file), play.steps < steps ? `(the game ended after ${play.steps} steps)` : "");
  process.exit(0);
}

if (flag("--scenes")) {
  const time = Number(value("--scenes")) || 90;
  const play = new Play(name, 1);
  if (!play.hasScenes) {
    console.log(`FAULT ${name} has no g_scene`);
    process.exit(1);
  }
  const file = new URL(`${name}-scenes.png`, out);
  writeFileSync(file, sheet(Array.from({ length: MOMENTS }, (_, i) => play.scene(i + 1, time)), 3));
  console.log(`${fileURLToPath(file)}: the five moments, ${time} steps after each began`);
  process.exit(0);
}

if (value("--at")) {
  const [seed, steps, level = 1] = value("--at").split(":").map(Number);
  const play = new Play(name, seed, { level });
  while (play.steps < steps) play.step(...play.robot());
  const file = new URL(`${name}-${seed}-${steps}.png`, out);
  writeFileSync(file, png(play.image(), WIDE, HIGH, 3));
  console.log(play.head(), fileURLToPath(file));
  process.exit(0);
}

if (flag("--news")) {
  const steps = Number(value("--news")) || 420;
  const images = Array.from({ length: 13 }, (_, i) => {
    const play = new Play(name, 7, { level: i * 8 + 1 });
    while (play.steps < steps && !play.head().over) play.step(...play.robot());
    return play.image();
  });
  const file = new URL(`${name}-news.png`, out);
  writeFileSync(file, sheet(images, 4));
  console.log(`${fileURLToPath(file)}: the levels 1, 9, 17 and so on, after ${steps} steps. --news 60 shows their cards`);
  process.exit(0);
}

/** How the bench says goodbye. */
function goodbye() {
  for (const one of faults) console.log(`FAULT ${one}`);
  console.log(faults.size ? `${faults.size} faults` : "no faults");
  process.exit(faults.size ? 1 : 0);
}

const LEVELS = 100;
/** Whether the robot gets through each level when it begins there. Prints a line for every eight of them. */
function levels(from, to, tries) {
  const list = [];
  for (let level = from; level <= to; level++) {
    const one = { level, lost: 0, steps: 0, won: false };
    for (let seed = 1; seed <= tries && !one.won; seed++) {
      const play = new Play(name, seed * 7919 + level, { level });
      if (play.head().level !== level) fault(`level ${level}: the game begins with level ${play.head().level}`);
      while (play.steps < 4 * MINUTE && !play.head().over && play.head().level === level) play.step(...play.robot());
      one.won = play.head().level === level + 1;
      if (one.won) one.steps = play.steps;
      else one.lost += 1;
    }
    if (!one.won) fault(`level ${level}: the robot did not win it in ${tries} tries`);
    list.push(one);
  }
  for (let i = 0; i < list.length; i += 8) {
    const part = list.slice(i, i + 8);
    const lost = part.reduce((sum, one) => sum + one.lost, 0);
    const times = part.map((one) => (one.won ? seconds(one.steps) : "-")).join(", ");
    console.log(`levels ${part[0].level} to ${part.at(-1).level}: ${lost} tries lost, won after ${times}`);
  }
}

if (flag("--levels")) {
  if (isRun) {
    console.log(`${name} is a run and has no levels`);
    goodbye();
  }
  const [from = 1, to = LEVELS] = (value("--levels")?.match(/^\d+-\d+$/)?.[0] ?? "1-100").split("-").map(Number);
  levels(from, to, isQuick ? 1 : 5);
  goodbye();
}
if (flag("--music")) {
  listen(name, fault, true);
  goodbye();
}

// The file itself.
const file = facts(name);
const WANTED = ["g_music", "g_new", "g_paint", "g_robot", "g_size", "g_step"];
const LIMIT = 180_000;
/** The server saves the memory of a game between two pieces, together with the record of the keys, and has 2 MB for both. */
const MEMORY = 1_000_000;
const story = readStory(name, about.mode ?? "levels", fault);
const own = file.exports.filter((one) => one.startsWith("g_"));
if (file.imports.length) fault(`it asks the page for ${file.imports.join(", ")}`);
if (own.filter((one) => one !== "g_scene").sort().join() !== WANTED.join()) fault(`it offers ${own.join(", ")} instead of ${WANTED.join(", ")}`);
if (file.bytes > LIMIT) fault(`the file has ${file.bytes} bytes, and ${LIMIT} is the limit`);
if (new Play(name, 1).size > MEMORY) fault(`a game needs ${new Play(name, 1).size} bytes of memory, and ${MEMORY} is the limit`);
console.log(`${name}: ${file.bytes} bytes, ${file.packed} packed, and ${new Play(name, 1).size} bytes of memory`);

// The players. Each one gets the game and says which buttons are down, and where the pointer is.
function chance(seed) {
  let s = seed * 2654435761 + 1;
  return (count) => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9;
    return ((s ^ (s >>> 13)) >>> 0) % count;
  };
}
const PLAYERS = {
  robot: () => (play) => play.robot(),
  // The robot with the hands of a person: it reacts a fifth of a second late, and now and then it does something else.
  person(seed) {
    const roll = chance(seed + 31);
    const seen = [];
    let [slip, wrong] = [0, 0];
    return (play) => {
      seen.push(play.robot());
      const act = seen.length > 12 ? seen.shift() : [0, 0, 0];
      if (slip === 0 && roll(150) === 0) [slip, wrong] = [6 + roll(14), 1 << roll(5)];
      if (slip === 0) return act;
      slip -= 1;
      return [wrong | (act[0] & 128), act[1], act[2]];
    };
  },
  nobody: () => () => [0, 0, 0],
  // Changes a button now and then, as somebody does who tries what the keys do.
  child(seed) {
    const roll = chance(seed + 11);
    let buttons = 0;
    return () => {
      if (roll(9) === 0) buttons ^= 1 << roll(6);
      return [buttons, 0, 0];
    };
  },
  // Every button at random in every step.
  storm(seed) {
    const roll = chance(seed + 77);
    return () => [roll(256), roll(GRID_WIDE + 8), roll(GRID_HIGH + 8)];
  },
  // A finger that goes around and taps.
  finger(seed) {
    const roll = chance(seed + 5);
    let [x, y, toX, toY, down] = [96, 72, 96, 72, 0];
    return () => {
      if (roll(25) === 0) [toX, toY] = [roll(GRID_WIDE), roll(GRID_HIGH)];
      if (roll(12) === 0) down ^= 64;
      x += Math.sign(toX - x) * 3;
      y += Math.sign(toY - y) * 3;
      return [128 | down, Math.max(0, Math.min(GRID_WIDE - 1, x)), Math.max(0, Math.min(GRID_HIGH - 1, y))];
    };
  },
};
const known = new Set(Object.keys(COLOURS).map((letter) => letter.charCodeAt(0)));

/** Plays until the game is over, at most `most` steps, and then a second more. */
function game(who, seed, most, options = {}) {
  const play = new Play(name, seed, options);
  const act = PLAYERS[who](seed);
  try {
    while (play.steps < most && play.head().over === 0) {
      play.step(...act(play));
      const { sound } = play.head();
      for (const one of [sound & 0xffff, sound >>> 16]) {
        if (one >>> 8 > 11) fault(`${who}, seed ${seed}: sound ${one >>> 8} does not exist`);
      }
      if (play.steps % 97 === 1 || play.steps === 2) {
        const before = play.memory();
        const strange = play.image().find((letter) => !known.has(letter));
        if (strange !== undefined) fault(`${who}, seed ${seed}, step ${play.steps}: ${strange} is not a colour`);
        if (Buffer.compare(before, play.memory())) fault(`${who}, seed ${seed}: painting changes the game`);
      }
    }
    const end = { ...play.head(), steps: play.steps };
    if (end.over) {
      for (let i = 0; i < 90; i++) play.step(...act(play));
      const after = play.head();
      if (after.over !== 1 || after.score !== end.score) fault(`${who}, seed ${seed}: it goes on after its end`);
    }
    if (!play.isClean()) fault(`${who}, seed ${seed}: it writes outside of its memory`);
    if (play.game.memory.buffer.byteLength !== play.pages) fault(`${who}, seed ${seed}: it takes more memory`);
    return { ...end, play };
  } catch (error) {
    const file = new URL(`${name}-stopped.png`, out);
    writeFileSync(file, png(play.image(), WIDE, HIGH, 2));
    fault(`${who}, seed ${seed}: it stopped at step ${play.steps} (${error.message}), see ${fileURLToPath(file)}`);
    return { ...play.head(), steps: play.steps, play };
  }
}

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const row = (cells) => console.log(cells.map((cell, i) => String(cell)[i ? "padStart" : "padEnd"](i ? 13 : 8)).join(""));
row(["player", "games", "ended", "shortest", "middle", "longest", "low score", "middle", "high", "mark"]);
for (const [who, count, most] of [
  ["robot", isQuick ? 8 : 40, 5 * MINUTE],
  ["person", isQuick ? 15 : 60, 5 * MINUTE],
  ["nobody", isQuick ? 2 : 6, 3 * MINUTE],
  ["child", isQuick ? 6 : 30, 1.5 * MINUTE],
  ["storm", isQuick ? 6 : 30, MINUTE],
  ["finger", isQuick ? 6 : 30, MINUTE],
]) {
  const games = Array.from({ length: count }, (_, i) => game(who, i * 7919 + 1, most));
  const steps = games.map((one) => one.steps);
  const scores = games.map((one) => one.score);
  const ended = games.filter((one) => one.over).length;
  const times = [Math.min(...steps), middle(steps), Math.max(...steps)].map(seconds);
  const points = [Math.min(...scores), middle(scores), Math.max(...scores)];
  row([who, count, ended, ...times, ...points, `${Math.min(...games.map((g) => g.mark))}-${Math.max(...games.map((g) => g.mark))}`]);
}

// The same seed and the same buttons give the same game, whatever lay in the memory before.
for (const who of ["robot", "storm"]) {
  const [a, b] = [0, 0xff].map((dirt) => game(who, 5, isQuick ? 600 : 2400, { dirt }).play);
  if (Buffer.compare(a.memory(), b.memory())) {
    const [one, two] = [a.memory(), b.memory()];
    const at = one.findIndex((byte, i) => byte !== two[i]);
    fault(`${who}: g_new leaves old numbers in its memory, first at byte ${at} (word ${at >> 2})`);
  }
  if (Buffer.compare(a.image(), b.image())) fault(`${who}: the picture shows what lay in the memory before`);
}
// The calm version works too, and the one with help, and so do the levels far in. In a run these are its later stages.
game("robot", 3, isQuick ? 900 : 3600, { calm: 1 });
game("robot", 4, isQuick ? 900 : 3600, { help: 1 });
if (new Play(name, 1, { help: 1 }).head().help !== 1) fault("the head has no word for help: is the kit older than the page?");
for (const level of isQuick ? [50, 101] : [20, 40, 60, 80, 100, 101, 250]) {
  for (const who of ["robot", "storm", "finger", "nobody"]) game(who, level, isQuick ? 900 : 3600, { level });
}
if (own.includes("g_music")) listen(name, fault, false);
if (story || own.includes("g_scene")) scenes();
else console.log("no story.json and no g_scene yet");
if (isRun) {
  if (new Play(name, 1).head().level !== 1) fault("a run must begin at the beginning, with head.level 1");
} else if (isQuick) {
  console.log("The levels were not played. For that there is --levels");
} else {
  levels(1, LEVELS, 5);
}

/** Paints every moment of the story at many times, over a clean picture and over a dirty one. */
function scenes() {
  if (!own.includes("g_scene")) return fault("there is a story.json, but the file has no g_scene");
  // An eye is shut for a few steps only, so the times are not round numbers.
  const every = isQuick ? 47 : 13;
  const took = [];
  const play = new Play(name, 1);
  for (let number = 1; number <= MOMENTS; number++) {
    const views = new Set();
    for (const calm of [0, 1]) {
      for (let time = 0; time <= 900; time += every) {
        const where = `moment ${number}, step ${time}${calm ? ", calm" : ""}`;
        try {
          const start = clock();
          const one = play.scene(number, time, calm);
          took.push(clock() - start);
          views.add(Buffer.from(one).toString("latin1"));
          const strange = one.find((letter) => !known.has(letter));
          if (strange === 0) fault(`${where}: some dots are not painted`);
          else if (strange !== undefined) fault(`${where}: ${strange} is not a colour`);
          if (time % (10 * every) === 0 && Buffer.compare(one, play.scene(number, time, calm, 0xff))) fault(`${where}: the picture shows what was there before`);
        } catch (error) {
          fault(`${where}: it stopped (${error.message})`);
          return;
        }
      }
    }
    if (views.size < 3 && !isQuick) console.log(`moment ${number} stands still: nothing breathes, blinks or swings in it`);
  }
  if (!play.isClean()) fault("g_scene writes outside of its memory");
  if (play.game.memory.buffer.byteLength !== play.pages) fault("g_scene takes more memory");
  const slow = middle(took);
  console.log(`story: ${MOMENTS} moments, and painting one takes ${slow.toFixed(2)} ms`);
  if (slow > PATIENCE) fault(`a picture of the story takes ${slow.toFixed(1)} ms, and ${PATIENCE} is the limit`);
}

// How long it takes. A slow phone needs about six times as long, and has 16 ms for both together.
{
  const play = new Play(name, 9);
  const took = { step: [], paint: [] };
  while (play.steps < 1500 && !play.head().over) {
    const buttons = play.robot();
    const start = clock();
    play.step(...buttons);
    const between = clock();
    play.paint();
    took.step.push(between - start);
    took.paint.push(clock() - between);
  }
  // The middle one of all, because now and then the computer is busy with something else.
  const [step, paint] = [took.step, took.paint].map((list) => middle(list.slice(200)));
  console.log(`a step takes ${step.toFixed(3)} ms, and painting ${paint.toFixed(2)} ms`);
  if (step + paint > PATIENCE) fault(`a step and its picture take ${(step + paint).toFixed(1)} ms, and ${PATIENCE} is the limit`);
}

// Pictures of a game of the robot.
if (!faults.size || flag("--sheet")) {
  const seed = Number(value("--seed") ?? 7);
  const long = game("robot", seed, 4 * MINUTE).steps;
  const every = Number(value("--every") ?? Math.max(1, Math.floor(long / 11)));
  const play = new Play(name, seed);
  const images = [];
  while (images.length < 12) {
    play.step(...play.robot());
    if (play.steps === 1 || play.steps === images.length * every) images.push(play.image());
    if (play.steps > long + every) images.push(play.image());
  }
  const file = new URL(`${name}.png`, out);
  writeFileSync(file, sheet(images, 4));
  console.log(`pictures: ${fileURLToPath(file)}`);
}
goodbye();
