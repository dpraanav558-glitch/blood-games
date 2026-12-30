// Which games stand in front of the hall. Only arithmetic: the counting is in scores.js.
//
// A game is worth what people do after they have opened it: how many play for more than a minute, how many play again, and
// how many come back on another day. How often it is opened does not count, or the first ones would stay the first for ever.

import { FRONT } from "../page/common.js";

/** What the three parts of the value weigh. */
const WEIGHTS = { stay: 0.4, again: 0.4, back: 0.2 };
/** Every game gets so many made-up visitors who do what visitors do on average. So three lucky ones change little. */
const PRIOR = 50;
/** So often a game must have been opened before it can come to the front. */
const LEAST = 50;
/** So much better it must be than the one that it sends away. Without this two equal games would change places every day. */
const BETTER = 1.1;

const opens = (counts, name) => counts[name]?.open ?? 0;
/** Nobody can stay without having opened the game, whatever was sent. */
const part = (counts, name, what) => Math.min(counts[name]?.[what] ?? 0, opens(counts, name));

/** The value of each game, from 0 to 1. `counts` says `{ open, stay, again, back }` for each name. */
export function valuesOf(names, counts) {
  const sum = (list) => list.reduce((all, one) => all + one, 0);
  const all = sum(names.map((name) => opens(counts, name)));
  const average = Object.fromEntries(Object.keys(WEIGHTS).map((what) => [what, all ? sum(names.map((name) => part(counts, name, what))) / all : 0]));
  return Object.fromEntries(names.map((name) => [name, sum(Object.entries(WEIGHTS).map(([what, weight]) =>
    (weight * (part(counts, name, what) + PRIOR * average[what])) / (opens(counts, name) + PRIOR)))]));
}

/**
 * The order of the next day. While no game has been opened often enough, everything stays as it is, and `before` itself
 * comes back. A game from behind takes the place of the weakest one in front only when it is clearly better.
 */
export function rank(before, counts) {
  const isKnown = (name) => opens(counts, name) >= LEAST;
  if (!before.some(isKnown)) return before;
  const values = valuesOf(before, counts);
  // Equal ones keep their places.
  const sorted = (names) => names.toSorted((a, b) => values[b] - values[a]);
  let front = sorted(before.slice(0, FRONT));
  let rest = sorted(before.slice(FRONT));
  for (;;) {
    const weakest = front.at(-1);
    const next = rest.find(isKnown);
    if (!next || values[next] <= values[weakest] || values[next] < values[weakest] * BETTER) return [...front, ...rest];
    front = sorted([...front.slice(0, -1), next]);
    rest = sorted([weakest, ...rest.filter((name) => name !== next)]);
  }
}
