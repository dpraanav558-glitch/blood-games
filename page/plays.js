// Tells the server what people do with the games: that one was opened, played for more than a minute, played again, or
// opened on another day. The server keeps only the totals, and puts the games in order by them. What this browser has told
// today is written down here, so that nobody counts twice.

import { dayOf } from "./common.js";

const SAVED = "blood-games.plays";

export class Plays {
  #kept = { day: "", told: [], begun: [], last: {} };

  /** `isThere` is a promise: whether there is a server that counts. On another host nothing is sent. */
  constructor(isThere) {
    this.isThere = isThere;
    try {
      const saved = JSON.parse(localStorage.getItem(SAVED));
      if (Array.isArray(saved?.told) && Array.isArray(saved.begun) && saved.last) this.#kept = saved;
    } catch {
      // Nothing can be saved here. It lasts as long as the page then.
    }
  }

  /** Somebody opens a game. */
  open(game) {
    const { last, day } = this.#today();
    const before = last[game];
    last[game] = day;
    this.#tell(game, "open");
    if (before && before !== day) this.#tell(game, "back");
    this.#save();
  }

  /** A game begins. The second time in a day it is played again. */
  begin(game) {
    const { begun } = this.#today();
    if (begun.includes(game)) this.#tell(game, "again");
    else begun.push(game);
    this.#save();
  }

  /** Somebody has played for a minute. */
  stay(game) {
    this.#today();
    this.#tell(game, "stay");
    this.#save();
  }

  /** What was told today. After midnight a new list begins. */
  #today() {
    const day = dayOf(Date.now());
    if (this.#kept.day !== day) Object.assign(this.#kept, { day, told: [], begun: [] });
    return this.#kept;
  }

  async #tell(game, what) {
    const { told } = this.#kept;
    if (told.includes(`${game} ${what}`)) return;
    told.push(`${game} ${what}`);
    if (!(await this.isThere)) return;
    // Nobody waits for the answer, and nothing is lost when there is none.
    fetch(`api/plays/${game}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ what }), keepalive: true }).catch(() => {});
  }

  #save() {
    try {
      localStorage.setItem(SAVED, JSON.stringify(this.#kept));
    } catch {
      // See above.
    }
  }
}
