// Listens to the music of a game, as far as a program can: whether there is any, whether it is long enough before it
// comes again, whether it stays in one scale, and whether tune and bass fit together where it matters.

import { readFileSync } from "node:fs";
import { INSTRUMENTS as TABLE } from "../page/arcade.js";
import { HERE, Play } from "./file.mjs";

/** What a voice in about.json can be. The page makes them, see page/arcade.js. */
export const INSTRUMENTS = Object.keys(TABLE);

/** What about.json says of the music, for tools/list.mjs and for the check here. */
export function checkMusic(music, fault) {
  if (!(music?.tempo >= 60 && music.tempo <= 180)) fault("music needs a tempo between 60 and 180");
  for (const voice of ["lead", "second", "bass"]) {
    if (!INSTRUMENTS.includes(music?.[voice])) fault(`music: ${voice} must be one of ${INSTRUMENTS.join(", ")}`);
  }
}
/** The letters of the drums, in the order of their numbers in kit/music.blood. */
const DRUMS = ".kshtcpngidDm";
const NAMES = ["c", "C", "d", "D", "e", "f", "F", "g", "G", "a", "A", "b"];
const BAR = 16;
const [REST, STOP] = [0, 1];
const said = (note) => (note === REST ? ".." : note === STOP ? "--" : `${NAMES[note % 12]}${Math.floor(note / 12) - 1}`);

/** The notes that the page would play while the robot plays from this level on. */
function heard(name, level, bars, tempo) {
  const play = new Play(name, 5, { level });
  const list = [];
  let due = 0;
  while (list.length < bars * BAR && !play.head().over) {
    play.step(...play.robot());
    const before = play.memory();
    // A sixteenth has 900 steps for each beat in a minute.
    for (due += (tempo * play.head().tempo) / 100 / 900; due >= 1; due -= 1) list.push(play.music(list.length));
    if (Buffer.compare(before, play.memory())) throw new Error("g_music changes the game");
  }
  return list;
}

export function listen(name, fault, isLong) {
  const { music } = JSON.parse(readFileSync(new URL(`games/${name}/about.json`, HERE), "utf8"));
  if (!music) return fault("about.json says nothing about the music");
  checkMusic(music, fault);
  const list = heard(name, 1, 64, music.tempo);
  const later = heard(name, 58, 16, music.tempo);
  for (const [tune, second, bass, drum] of [...list, ...later]) {
    if ([tune, second, bass].some((note) => note > 1 && (note < 24 || note > 100))) fault("music: a note below c1 or above e7");
    if (drum >= DRUMS.length) fault(`music: drum ${drum} does not exist`);
  }
  const notes = [0, 1, 2].map((voice) => list.filter((one) => one[voice] > 1).length);
  const beats = list.filter((one) => one[3] > 0).length;
  if (notes[0] + notes[1] < list.length / 16) fault("music: hardly a note in the first 64 bars");

  // After how many bars everything comes again.
  const bars = Math.floor(list.length / BAR);
  const text = Array.from({ length: bars }, (_, i) => list.slice(i * BAR, (i + 1) * BAR).join());
  let again = 1;
  while (again < bars && text.some((bar, i) => i >= again && bar !== text[i - again])) again += 1;
  if (again < 16) fault(`music: it begins again after ${again} bars, and 16 is the least`);

  // The scale, and how often tune and bass rub against each other on the strong beats.
  const used = new Set(list.slice(0, 16 * BAR).flatMap((one) => one.slice(0, 3).filter((note) => note > 1).map((note) => note % 12)));
  let [tune, bass, strong, harsh] = [0, 0, 0, 0];
  list.forEach((one, i) => {
    if (one[0]) tune = one[0];
    if (one[2]) bass = one[2];
    if (i % 8 === 0 && tune > 1 && bass > 1) {
      strong += 1;
      if ([1, 6, 11].includes((tune - bass + 120) % 12)) harsh += 1;
    }
  });
  const share = strong ? Math.round((harsh / strong) * 100) : 0;
  if (used.size > 9) fault(`music: ${used.size} different tones in the first 16 bars. More than 9 sounds like chance`);
  if (share > 15) fault(`music: tune and bass rub on ${share}% of the strong beats, and 15% is the limit`);
  if (list.slice(0, 16 * BAR).join() === later.join()) fault("music: level 58 sounds exactly like level 1");
  console.log(
    `music: tempo ${music.tempo}, ${notes.join(" + ")} notes and ${beats} drums in ${bars} bars, again after ` +
      `${again === bars ? `more than ${bars}` : again} bars, ${used.size} tones, harsh on ${share}% of the strong beats`,
  );
  if (!isLong) return;
  for (let bar = 0; bar < Math.min(bars, 16); bar++) {
    const part = list.slice(bar * BAR, (bar + 1) * BAR);
    const [one, two, three] = [0, 1, 2].map((voice) => part.map((step) => said(step[voice])).join(""));
    console.log(`${String(bar + 1).padStart(2)} ${one}  ${two}  ${three}  ${part.map((step) => DRUMS[step[3]]).join("")}`);
  }
}
