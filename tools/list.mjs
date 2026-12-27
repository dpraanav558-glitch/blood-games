// Collects what the page needs to know about the games: built/games.json with their words, their colours and sizes and
// the letters for their titles, and built/covers.png with a small picture of each, one below the other. Run it after a
// game or its about.json has changed.
//
//   node arcade/tools/list.mjs

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { contrast, wordsOn } from "../page/arcade.js";
import { COLOURS, facts, HERE, HIGH, Play, png, WIDE } from "./file.mjs";
import { LETTERS } from "./letters.mjs";
import { INSTRUMENTS } from "./listen.mjs";

/** The order on the page. Games that are not in it come last. */
const ORDER = [
  "source", "taxi", "birds", "landing", "flowers", "candle", "overs",
  "windows", "chai", "month", "ledges", "train", "mole", "scale",
  "roots", "books", "primes", "cloth", "lunch", "pins",
];

/** A cover is a piece of the picture, half as wide and half as high. */
const COVER_WIDE = 96;
const COVER_HIGH = 72;

/** Every word about a game, and how long it may be. */
const LONGEST = { title: 24, kind: 22, story: 150, line: 76, keys: 80, touch: 80, fire: 10, alt: 10, level: 10 };
const PADS = ["stick", "sides", "one", "none"];

const place = (name) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);
const names = readdirSync(new URL("games/", HERE))
  .filter((name) => existsSync(new URL(`games/${name}/about.json`, HERE)))
  .sort((a, b) => place(a) - place(b) || a.localeCompare(b));

const faults = [];
const covers = new Uint8Array(COVER_WIDE * COVER_HIGH * names.length).fill("k".charCodeAt(0));
const list = names.map((name, at) => {
  const { cover, ...about } = JSON.parse(readFileSync(new URL(`games/${name}/about.json`, HERE), "utf8"));
  const fault = (text) => faults.push(`${name}: ${text}`);
  for (const [word, longest] of Object.entries(LONGEST)) {
    if (typeof about[word] !== "string") fault(`${word} is missing`);
    else if (about[word].length > longest) fault(`${word} has ${about[word].length} letters, and ${longest} is the limit`);
  }
  if (!PADS.includes(about.pads)) fault(`pads must be one of ${PADS.join(", ")}`);
  if (about.how?.length !== 2) fault("how must have two sentences");
  if (about.end?.length !== 3) fault("end must have three sentences: for 0, for 1 and for more");
  if (!about.level) fault("level must be the word for one of its levels");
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

  const [seed, steps, left, top] = cover ?? [1, 300, 48, 36];
  const play = new Play(name, seed);
  while (play.steps < steps && !play.head().over) play.step(...play.robot());
  if (play.steps < steps) fault(`the game of the cover ends after ${play.steps} steps`);
  if (left < 0 || top < 0 || left + COVER_WIDE > WIDE || top + COVER_HIGH > HIGH) fault("the cover sticks out");
  const image = play.image();
  for (let y = 0; y < COVER_HIGH; y++) {
    const from = (top + y) * WIDE + left;
    covers.set(image.subarray(from, from + COVER_WIDE), (at * COVER_HIGH + y) * COVER_WIDE);
  }
  return { name, ...about, cover: [seed, steps], bytes: facts(name).bytes };
});

for (const one of faults) console.log(`FAULT ${one}`);
if (faults.length) process.exit(1);
writeFileSync(new URL("built/games.json", HERE), `${JSON.stringify({ colours: COLOURS, letters: LETTERS, games: list })}\n`);
writeFileSync(new URL("built/covers.png", HERE), png(covers, COVER_WIDE, COVER_HIGH * names.length));
console.log(`${list.length} games, ${list.reduce((sum, one) => sum + facts(one.name).packed, 0)} bytes packed`);
