// Reads the story of a game, and says what is wrong with it. See tools/MAKING.md.

import { existsSync, readFileSync } from "node:fs";
import { HERE } from "./file.mjs";

/** So many moments has a story. */
export const MOMENTS = 5;
const LONGEST = { place: 60, name: 32, who: 120, title: 28, line: 90 };

/** The story.json of a game, or null when it has none. `fault` hears about everything that is wrong. */
export function readStory(name, mode, fault) {
  const file = new URL(`games/${name}/story.json`, HERE);
  if (!existsSync(file)) return null;
  const text = readFileSync(file, "utf8");
  let story;
  try {
    story = JSON.parse(text);
  } catch (error) {
    fault(`story.json cannot be read: ${error.message}`);
    return null;
  }
  const word = (what, words, longest = Infinity) => {
    if (typeof words !== "string" || !words.trim()) fault(`story.json: ${what} is missing`);
    else if (words.length > longest) fault(`story.json: ${what} has ${words.length} letters, and ${longest} is the limit`);
  };
  word("place", story.place, LONGEST.place);
  word("means", story.means);
  if (!Array.isArray(story.people) || !story.people.length) fault("story.json: people must be a list with somebody in it");
  else story.people.forEach((one, i) => {
    word(`the name of person ${i + 1}`, one?.name, LONGEST.name);
    word(`who person ${i + 1} is`, one?.who, LONGEST.who);
  });
  const moments = Array.isArray(story.moments) ? story.moments : [];
  if (moments.length !== MOMENTS) fault(`story.json: there must be ${MOMENTS} moments, not ${moments.length}`);
  const first = mode === "run" ? 0 : 1;
  moments.forEach((one, i) => {
    word(`the title of moment ${i + 1}`, one?.title, LONGEST.title);
    if (one?.lines?.length !== 2) fault(`story.json: moment ${i + 1} must have two lines`);
    else one.lines.forEach((line, n) => word(`line ${n + 1} of moment ${i + 1}`, line, LONGEST.line));
    if (!Number.isInteger(one?.at)) fault(`story.json: at of moment ${i + 1} must be a whole number`);
    else if (i === 0 && one.at !== first) fault(`story.json: at of the first moment must be ${first} in a game with the mode "${mode}"`);
    else if (i > 0 && !(one.at > moments[i - 1]?.at)) fault(`story.json: at of moment ${i + 1} must be more than the one before`);
    else if (mode !== "run" && one.at > 100) fault(`story.json: at of moment ${i + 1} is a level, and there are 100`);
  });
  if (/[\u2013\u2014]/.test(text)) fault("story.json has a long dash");
  return story;
}
