// The high scores of blood-games. A list knows the best of today and the best of all time, each with a name.
//
// Nobody has to be believed: with a score come the start of the game and all keys that were pressed, and the server plays
// the game again with them. Only when it ends at the same step with the same score does the name get on the list. A game
// is made of whole numbers and has no luck of its own, so it is the same on every computer.
//
//   GET  /api/scores             the best of today and of all time in every game
//   GET  /api/scores/taxi        the five best of both, and with ?run=ID how it went with a score that was sent
//   POST /api/scores/taxi        { name, seed, wish, score, log }, see `unpack`

import { DurableObject } from "cloudflare:workers";
import { isFineName, tidyName } from "../page/names.js";
import { GAMES } from "./games.js";
import { HIDDEN } from "./hidden.js";

/** So many names are on a list. */
const LONG = 5;
/** So many steps are played at once, and then the next piece gets its turn. */
const PIECE = 1_000;
/** An hour of playing. */
const MOST_STEPS = 60 * 60 * 60;
const MOST_LOG = 600_000;
/** So many scores can wait, and so many can come from one place in a minute. */
const MOST_WAITING = 60;
const MOST_A_MINUTE = 8;
/** The day begins at midnight in India. */
const INDIA = 5.5 * 60 * 60 * 1000;

const dayOf = (time) => new Date(time + INDIA).toISOString().slice(0, 10);
const answer = (body, status = 200, wait = 0) =>
  Response.json(body, { status, headers: { "Cache-Control": wait ? `public, max-age=${wait}` : "no-store", "X-Content-Type-Options": "nosniff" } });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/scores" || pathname.startsWith("/api/scores/")) return env.SCORES.getByName("hall").fetch(request);
    if (pathname.startsWith("/api/")) return answer({ fault: "There is nothing here." }, 404);
    return env.ASSETS.fetch(request);
  },
};

/** What was pressed, as entries of so many steps with the same keys: the number of steps, 7 bits in each byte with the
    lowest ones first, and then the buttons, x and y. */
export function* unpack(log) {
  for (let at = 0; at < log.length;) {
    let steps = 0;
    for (let shift = 0; ; shift += 7) {
      if (at >= log.length || shift > 21) throw new Error("the log is broken");
      const byte = log[at++];
      steps |= (byte & 127) << shift;
      if (byte < 128) break;
    }
    if (steps < 1 || at + 3 > log.length) throw new Error("the log is broken");
    yield [steps, log[at], log[at + 1], log[at + 2]];
    at += 3;
  }
}

/** Plays a game piece by piece. What a piece leaves behind is the memory of the game. */
export class Referee {
  constructor(module) {
    this.game = new WebAssembly.Instance(module, {}).exports;
    this.game.__wasm_call_ctors?.();
    this.size = this.game.g_size() >>> 0;
    this.state = this.game.blood_alloc(this.size, 16) >>> 0;
  }

  memory() {
    return new Uint8Array(this.game.memory.buffer, this.state, this.size);
  }

  /**
   * Plays up to PIECE steps of `log`, from step `done` on. `memory` is null at the beginning. Returns the steps that are
   * done then, whether the log is at its end, and whether the game is over.
   */
  play({ seed, wish, log, done, memory }) {
    if (memory) {
      this.memory().set(memory);
    } else {
      this.memory().fill(0);
      this.game.g_new(this.state, seed, wish);
    }
    let [passed, left] = [0, PIECE];
    for (const [steps, buttons, x, y] of unpack(log)) {
      if (passed + steps > done) {
        for (let i = done - passed; i < steps; i++) {
          if (!left) return { done, isEnd: false, ...this.head() };
          if (this.head().isOver) throw new Error("the game was over before");
          this.game.g_step(this.state, buttons, x, y);
          done++;
          left--;
        }
      }
      passed += steps;
    }
    return { done, isEnd: true, ...this.head() };
  }

  head() {
    const words = new Uint32Array(this.game.memory.buffer, this.state, 13);
    return { score: words[0], isOver: words[2] !== 0, level: words[11] };
  }
}

export class Scores extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY, run TEXT, game TEXT, name TEXT, score INTEGER, level INTEGER, day TEXT)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS best ON scores (game, day, score)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, came INTEGER, game TEXT, name TEXT, seed INTEGER, wish INTEGER, score INTEGER, log BLOB, done INTEGER, memory BLOB, tries INTEGER)`);
    this.referees = new Map();
    /** When something came from an address in the last minute. It is only kept here, and never saved. */
    this.visits = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const name = url.pathname.split("/")[3];
    if (request.method === "GET" && !name) return answer({ day: dayOf(Date.now()), games: this.all() }, 200, 15);
    if (!Object.hasOwn(GAMES, name ?? "")) return answer({ fault: "There is no such game." }, 404);
    if (request.method === "GET") return answer({ ...this.lists(name), run: this.fateOf(url.searchParams.get("run")) });
    if (request.method === "POST") return this.take(name, request, url);
    return answer({ fault: "Only GET and POST." }, 405);
  }

  /** The best scores, each name once. */
  best(game, day, long = LONG) {
    const rows = this.sql.exec(
      `SELECT name, MAX(score) AS score, level FROM scores WHERE game = ? AND (? = '' OR day = ?) GROUP BY name ORDER BY score DESC, id LIMIT ?`,
      game, day, day, long + HIDDEN.length).toArray();
    return rows.filter(({ name }) => !HIDDEN.includes(name)).slice(0, long).map(({ name, score, level }) => ({ name, score, level }));
  }

  lists(game) {
    return { today: this.best(game, dayOf(Date.now())), ever: this.best(game, "") };
  }

  all() {
    const today = dayOf(Date.now());
    const first = (list) => (list[0] ? { name: list[0].name, score: list[0].score } : null);
    return Object.fromEntries(Object.keys(GAMES).map((game) => [game, { today: first(this.best(game, today, 1)), ever: first(this.best(game, "", 1)) }]));
  }

  /** How it went with a score that was sent: "checking", "good" or "bad". */
  fateOf(run) {
    if (!run) return undefined;
    if (this.sql.exec(`SELECT id FROM runs WHERE id = ?`, run).toArray().length) return "checking";
    return this.sql.exec(`SELECT id FROM scores WHERE run = ?`, run).toArray().length ? "good" : "bad";
  }

  /** Whether a score would be on one of the two lists. */
  counts(game, name, score) {
    return [dayOf(Date.now()), ""].some((day) => {
      const list = this.best(game, day);
      const own = list.find((one) => one.name === name);
      return own ? score > own.score : list.length < LONG || score > list.at(-1).score;
    });
  }

  isTooFast(address) {
    const now = Date.now();
    for (const [one, times] of this.visits) if (times.at(-1) < now - 60_000) this.visits.delete(one);
    const times = (this.visits.get(address) ?? []).filter((time) => time > now - 60_000);
    times.push(now);
    this.visits.set(address, times);
    return times.length > MOST_A_MINUTE;
  }

  async take(game, request, url) {
    if (request.headers.get("Origin") !== url.origin) return answer({ fault: "Scores only come from the page itself." }, 403);
    if (this.isTooFast(request.headers.get("CF-Connecting-IP") ?? "")) return answer({ fault: "That was too fast. Try again in a minute." }, 429);
    if (Number(request.headers.get("Content-Length") ?? 0) > MOST_LOG * 1.4) return answer({ fault: "The game was too long." }, 413);
    let sent, log;
    try {
      sent = await request.json();
      log = Uint8Array.from(atob(sent.log), (sign) => sign.charCodeAt(0));
    } catch {
      return answer({ fault: "This is not a score." }, 400);
    }
    const name = tidyName(sent.name).trim();
    const isWhole = (n, most) => Number.isInteger(n) && n >= 0 && n <= most;
    if (!isFineName(name)) return answer({ fault: "Please take another name." }, 422);
    if (!isWhole(sent.seed, 0xffffffff) || !isWhole(sent.wish, 0xfffff) || !isWhole(sent.score, 0xffffffff) || !log.length || log.length > MOST_LOG) {
      return answer({ fault: "This is not a score." }, 400);
    }
    if (!sent.score || !this.counts(game, name, sent.score)) return answer({ ...this.lists(game), run: "low" });
    if (this.sql.exec(`SELECT COUNT(*) AS n FROM runs`).one().n >= MOST_WAITING) return answer({ fault: "Too many scores are waiting. Try again soon." }, 503);
    const id = crypto.randomUUID();
    this.sql.exec(`INSERT INTO runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 0)`, id, Date.now(), game, name, sent.seed, sent.wish, sent.score, log);
    await this.ctx.storage.setAlarm(Date.now());
    return answer({ run: "checking", id }, 202);
  }

  /** Each alarm plays one piece of the game that has waited longest. */
  async alarm() {
    const [run] = this.sql.exec(`SELECT * FROM runs ORDER BY came LIMIT 1`).toArray();
    if (!run) return;
    // Counted before it is played, so that a run which breaks the server cannot come back for ever.
    this.sql.exec(`UPDATE runs SET tries = tries + 1 WHERE id = ?`, run.id);
    const drop = () => this.sql.exec(`DELETE FROM runs WHERE id = ?`, run.id);
    try {
      if (run.tries > MOST_STEPS / PIECE + 5) throw new Error("it takes too long");
      if (!this.referees.has(run.game)) this.referees.set(run.game, new Referee(GAMES[run.game]));
      const referee = this.referees.get(run.game);
      const end = referee.play({ ...run, log: new Uint8Array(run.log), memory: run.memory && new Uint8Array(run.memory) });
      if (end.isEnd) {
        if (end.isOver && end.score === run.score) this.keep(run, end);
        drop();
      } else if (end.done > MOST_STEPS) {
        drop();
      } else {
        this.sql.exec(`UPDATE runs SET done = ?, memory = ? WHERE id = ?`, end.done, referee.memory().slice(), run.id);
      }
    } catch (fault) {
      console.log(`${run.game}: ${fault}`);
      this.referees.delete(run.game);
      drop();
    }
    if (this.sql.exec(`SELECT COUNT(*) AS n FROM runs`).one().n) await this.ctx.storage.setAlarm(Date.now() + 5);
  }

  /** Puts a name on the list, and forgets what is on no list any more. */
  keep({ id, came, game, name }, { score, level }) {
    this.sql.exec(`INSERT INTO scores (run, game, name, score, level, day) VALUES (?, ?, ?, ?, ?, ?)`, id, game, name, score, level, dayOf(came));
    this.sql.exec(
      `DELETE FROM scores WHERE game = ?1 AND day < ?2 AND id NOT IN (SELECT id FROM scores WHERE game = ?1 ORDER BY score DESC LIMIT 50)`,
      game, dayOf(Date.now()));
  }
}
