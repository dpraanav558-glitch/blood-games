// What the page and the server have to agree on.

/**
 * The edition of the games. When it goes up, everybody begins again: the server forgets its lists once, and the page
 * forgets the best scores and the levels of a visitor. A score from other rules would only be in the way.
 */
export const EDITION = 2;

/** How a game is asked to begin, see `Head.start` in kit/head.blood. The level comes on top, times 256. */
export const CALM = 1;
export const HELP = 2;
export const wishOf = ({ level = 1, isCalm = false, hasHelp = false }) => (isCalm ? CALM : 0) + (hasHelp ? HELP : 0) + level * 256;

/** Only a game from the first level and without help counts for the high scores. */
export const counts = (wish) => wish >>> 8 === 1 && (wish & 0xff & ~CALM) === 0;

/** What is saved when a game changes what was reached in it. `stored` is what is in the browser now: another tab may have
    got further in this or any other game since this page was opened, and that stays. */
export function keepIn(stored, name, reached) {
  const old = stored.edition === EDITION ? stored[name] : undefined;
  const most = (what) => Math.max(reached[what], old?.[what] ?? reached[what]);
  return { ...stored, edition: EDITION, [name]: { ...reached, best: most("best"), level: most("level"), seen: most("seen") } };
}

/** What is counted about a game: it was opened, played for more than a minute, played again, opened on another day. */
export const WHATS = ["open", "stay", "again", "back"];

const INDIA = 5.5 * 60 * 60 * 1000;

/** The day of a time, such as 2027-01-09. It begins at midnight in India. */
export const dayOf = (time) => new Date(time + INDIA).toISOString().slice(0, 10);

/** So many games stand in front of the hall. */
export const FRONT = 8;

/** An order for exactly the games of `standard`: the known ones as they stand in `order`, and then the others. */
export const fit = (order, standard) => [
  ...order.filter((name) => standard.includes(name)),
  ...standard.filter((name) => !order.includes(name)),
];
