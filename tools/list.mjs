// Collects what the page and the server need to know about the games:
//
//   built/games.json    their words, their stories, their colours and sizes, their order, the letters for the numbers, and
//                       the name of the kit
//   built/covers.png    a small picture of each, one below the other
//   built/share.png     the picture that a link to the page shows
//   server/games.js     the finished files for the server, so that nobody writes this list by hand
//
// Run it after a game, its about.json or its story.json has changed:
//
//   node tools/list.mjs
//
// A game without a story.json comes in too, with a warning. So the list can be made at any time.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { contrast, wordsOn } from "../page/arcade.js";
import { COLOURS, facts, HERE, HIGH, Play, png, WIDE } from "./file.mjs";
import { LETTERS } from "./letters.mjs";
import { INSTRUMENTS } from "./listen.mjs";
import { readStory } from "./story.mjs";

/**
 * The order in the hall until enough people have played, see server/ranking.js. The first eight stand in front. Games that
 * are not in it come last.
 */
const ORDER = [
  "source", "taxi", "lunch", "chai", "train", "windows", "overs", "candle",
  "letters", "whale", "weight", "stunt", "kite", "returner", "drums", "post",
  "calls", "clock", "show", "tiger", "birds", "mole", "landing", "flowers",
  "month", "roots", "ledges", "scale", "cloth", "pins", "books", "primes",
];

/** A cover is a piece of the picture, half as wide and half as high. In about.json its corner is a place in the grid. */
const COVER_WIDE = 192;
const COVER_HIGH = 144;

/** Every word about a game, and how long it may be. */
const LONGEST = { title: 24, kind: 22, story: 150, line: 76, keys: 80, touch: 80, fire: 10, alt: 10, level: 10 };
const PADS = ["stick", "cross", "sides", "one", "none"];
const MODES = ["run", "levels"];
const TYPES = ["react", "timing", "plan", "explore", "think"];

const place = (name) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);
const faults = [];
/** What is not wrong but not finished either, and in which games. */
const warnings = new Map();
const warnOf = (name, text) => warnings.set(text, [...(warnings.get(text) ?? []), name]);
const names = readdirSync(new URL("games/", HERE))
  .filter((name) => existsSync(new URL(`games/${name}/about.json`, HERE)))
  .filter((name) => existsSync(new URL(`built/${name}.wasm`, HERE)) || !warnOf(name, "not built yet, so not in the list"))
  .sort((a, b) => place(a) - place(b) || a.localeCompare(b));

const covers = new Uint8Array(COVER_WIDE * COVER_HIGH * names.length).fill("k".charCodeAt(0));
const list = names.map((name, at) => {
  const { cover, mode, type, ...about } = JSON.parse(readFileSync(new URL(`games/${name}/about.json`, HERE), "utf8"));
  const fault = (text) => faults.push(`${name}: ${text}`);
  const warn = (text) => warnOf(name, text);
  for (const [word, longest] of Object.entries(LONGEST)) {
    if (typeof about[word] !== "string") fault(`${word} is missing`);
    else if (about[word].length > longest) fault(`${word} has ${about[word].length} letters, and ${longest} is the limit`);
  }
  if (!PADS.includes(about.pads)) fault(`pads must be one of ${PADS.join(", ")}`);
  if (about.how?.length !== 2) fault("how must have two sentences");
  if (about.end?.length !== 3) fault("end must have three sentences: for 0, for 1 and for more");
  if (!mode) warn(`about.json says no mode (${MODES.join(", ")}), so it counts as levels`);
  else if (!MODES.includes(mode)) fault(`mode must be one of ${MODES.join(", ")}`);
  if (!type) warn(`about.json says no type (${TYPES.join(", ")})`);
  else if (!TYPES.includes(type)) fault(`type must be one of ${TYPES.join(", ")}`);
  if (!about.level && mode !== "run") fault("level must be the word for one of its levels");
  if (!(about.music?.tempo >= 60 && about.music.tempo <= 180)) fault("music needs a tempo between 60 and 180");
  for (const voice of ["lead", "second", "bass"]) {
    if (!INSTRUMENTS.includes(about.music?.[voice])) fault(`music: ${voice} must be one of ${INSTRUMENTS.join(", ")}`);
  }
  if (/[\u2013\u2014]/.test(JSON.stringify(about))) fault("it has a long dash");
  const [ground, words, button] = [...(about.paint ?? "")].map((letter) => COLOURS[letter]);
  if (!button || about.paint.length !== 3) fault("paint must be three colours: the ground, the words and the button");
  else if (contrast(ground, words) < 5.5) fault(`its words are hard to read on its ground: ${contrast(ground, words).toFixed(1)}`);
  else if (contrast(button, wordsOn(button)) < 4.5) fault("the words on its button are hard to read");
  else if (contrast(ground, button) < 1.5) fault("its button is hard to see on its ground");

  const story = readStory(name, mode ?? "levels", fault);
  if (!story) warn("no story.json yet");

  const [seed, steps, left, top] = cover ?? [1, 300, 48, 36];
  const play = new Play(name, seed);
  while (play.steps < steps && !play.head().over) play.step(...play.robot());
  if (play.steps < steps) fault(`the game of the cover ends after ${play.steps} steps`);
  if (left < 0 || top < 0 || left * 2 + COVER_WIDE > WIDE || top * 2 + COVER_HIGH > HIGH) fault("the cover sticks out");
  const image = play.image();
  for (let y = 0; y < COVER_HIGH; y++) {
    const from = (top * 2 + y) * WIDE + left * 2;
    covers.set(image.subarray(from, from + COVER_WIDE), (at * COVER_HIGH + y) * COVER_WIDE);
  }
  return {
    name, ...about, mode: mode ?? "levels", type,
    // What the story means stays in story.json. The page never says it.
    place: story?.place, people: story?.people, moments: story?.moments.map(({ at, title, lines }) => ({ at, title, lines })),
    cover: [seed, steps], bytes: facts(name).bytes,
  };
});

/** The covers around the name of the page. Up to 20 games stand in 4 rows of 6, and up to 32 in 5 rows of 8. */
function sharePicture() {
  const [wide, high, gap] = [1200, 630, 8];
  const [across, down, hole] = names.length > 20 ? [8, 5, { wide: 4, high: 2, col: 2, row: 1 }] : [6, 4, { wide: 2, high: 2, col: 2, row: 1 }];
  const cell = { wide: Math.min(Math.floor(wide / across) - gap, COVER_WIDE), high: Math.min(Math.floor(high / down) - gap, COVER_HIGH) };
  const left = Math.floor((wide - across * (cell.wide + gap) + gap) / 2);
  const top = Math.floor((high - down * (cell.high + gap) + gap) / 2);
  // The middle of a cover, when there is no room for all of it.
  const cut = { x: Math.floor((COVER_WIDE - cell.wide) / 2), y: Math.floor((COVER_HIGH - cell.high) / 2) };
  const picture = new Uint8Array(wide * high).fill("U".charCodeAt(0));
  let at = 0;
  for (let row = 0; row < down; row++) {
    for (let col = 0; col < across; col++) {
      if (col >= hole.col && col < hole.col + hole.wide && row >= hole.row && row < hole.row + hole.high) continue;
      // With fewer games than places the first ones stand there twice.
      const one = at++ % names.length;
      for (let y = 0; y < cell.high; y++) {
        const from = (one * COVER_HIGH + cut.y + y) * COVER_WIDE + cut.x;
        picture.set(covers.subarray(from, from + cell.wide), (top + row * (cell.high + gap) + y) * wide + left + col * (cell.wide + gap));
      }
    }
  }
  const middle = top + hole.row * (cell.high + gap) + (hole.high * (cell.high + gap) - gap) / 2;
  const write = (words, from, size, colours) => {
    const start = Math.round((wide - (words.length * 6 - 1) * size) / 2);
    [...words].forEach((sign, n) => (LETTERS[sign] ?? []).forEach((bits, col) => {
      for (let y = 0; y < 7 * size; y++) {
        if (!((bits >> Math.floor(y / size)) & 1)) continue;
        const dot = (Math.round(middle) + from + y) * wide + start + (n * 6 + col) * size;
        picture.fill(colours.charCodeAt(n % colours.length), dot, dot + size);
      }
    }));
  };
  if (hole.wide > 2) {
    write("BLOOD GAMES", -56, 8, "YCPGO");
    write(`${names.length} ARCADE GAMES FROM INDIA`, 32, 3, "N");
  } else {
    write("BLOOD", -119, 12, "YCPGO");
    write("GAMES", -15, 12, "CYGPO");
    write(`${names.length} ARCADE GAMES`, 101, 4, "N");
  }
  return picture;
}

for (const [text, all] of warnings) console.log(`warning: ${text}: ${all.join(", ")}`);
for (const one of faults) console.log(`FAULT ${one}`);
if (faults.length) process.exit(1);

// Made by tools/small.mjs. Its name says what is in it.
const small = new URL("built/small/", HERE);
const kit = existsSync(small) ? readdirSync(small).find((file) => file.startsWith("kit-"))?.slice(0, -5) : undefined;

const data = { colours: COLOURS, letters: LETTERS, order: names, games: list, kit };
writeFileSync(new URL("built/games.json", HERE), `${JSON.stringify(data)}\n`);
writeFileSync(new URL("built/covers.png", HERE), png(covers, COVER_WIDE, COVER_HIGH * names.length));
writeFileSync(new URL("built/share.png", HERE), png(sharePicture(), 1200, 630));
const byName = names.toSorted();
writeFileSync(new URL("server/games.js", HERE), `// The finished files of all games, for the server: it plays a game again before its score counts. And the order in the hall
// until enough people have played. Written by tools/list.mjs, so change nothing here.
${byName.map((name) => `import ${name} from "../built/${name}.wasm";`).join("\n")}

export const GAMES = { ${byName.join(", ")} };
export const ORDER = ${JSON.stringify(names).replaceAll(",", ", ")};
`);
console.log(`${list.length} games, ${list.reduce((sum, one) => sum + facts(one.name).packed, 0)} bytes packed`);
