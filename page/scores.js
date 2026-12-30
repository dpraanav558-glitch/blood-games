// The name of the visitor and the high scores. The server for them is in server/scores.js. Where there is none, such as on
// another host, everything works without the lists.

import { isFineName, tidyName } from "./names.js";

const SAVED = "blood-games.name";
const URL_ = "api/scores";
/** The server needs a moment to play a game again. */
const ASK_AGAIN = 700;
const MOST_ASKS = 60;

/** What was pressed in a game, short enough to be sent. See `unpack` in server/scores.js. */
export class Log {
  #bytes = [];
  #last = [-1, 0, 0];
  #steps = 0;

  add(buttons, x, y) {
    const [b, c, d] = this.#last;
    if (buttons !== b || x !== c || y !== d) {
      this.#flush();
      this.#last = [buttons, x, y];
    }
    this.#steps++;
  }

  #flush() {
    let left = this.#steps;
    if (!left) return;
    for (; left > 127; left >>>= 7) this.#bytes.push((left & 127) | 128);
    this.#bytes.push(left, ...this.#last);
    this.#steps = 0;
  }

  toString() {
    this.#flush();
    let text = "";
    for (let at = 0; at < this.#bytes.length; at += 8192) text += String.fromCharCode(...this.#bytes.slice(at, at + 8192));
    return btoa(text);
  }
}

export class Scores {
  constructor() {
    let name = "";
    try {
      name = localStorage.getItem(SAVED) ?? "";
    } catch {
      // Nothing can be saved here.
    }
    this.name = tidyName(name).trim();
  }

  /** Keeps a name for all games. Returns how it is written on the lists. */
  setName(name) {
    const tidy = tidyName(name);
    this.name = tidy.trim();
    try {
      localStorage.setItem(SAVED, this.name);
    } catch {
      // It lasts as long as the page.
    }
    return tidy;
  }

  /** Whether the name can stand on a list. No name is fine too: then nothing is sent. */
  get isFine() {
    return !this.name || isFineName(this.name);
  }

  async #ask(path = "", options) {
    const answer = await fetch(URL_ + path, options);
    if (!(answer.headers.get("Content-Type") ?? "").includes("json")) throw new Error("There are no lists here.");
    return answer.json();
  }

  /** What the hall wants to know: the best of today and of all time in every game, the order of the games, and since when
      the new ones are here: `{ games, order, since }`. Null when there is no server. */
  async all() {
    return this.#ask().then((all) => (all.games ? all : null), () => null);
  }

  /** The lists of a game: `{ today, ever }`, or null. */
  async of(game) {
    return this.#ask(`/${game}`).then((lists) => (lists.today ? lists : null), () => null);
  }

  /** Sends a score, and waits until the server has played the game again. Returns the lists, `run` and perhaps a `fault`. */
  async send(game, { seed, wish, score, log }) {
    try {
      const body = JSON.stringify({ name: this.name, seed, wish, score, log: String(log) });
      let now = await this.#ask(`/${game}`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      const { id } = now;
      for (let i = 0; id && now.run === "checking" && i < MOST_ASKS; i++) {
        await new Promise((done) => setTimeout(done, ASK_AGAIN));
        now = await this.#ask(`/${game}?run=${id}`);
      }
      return now;
    } catch {
      return { fault: "The list cannot be reached now." };
    }
  }
}
