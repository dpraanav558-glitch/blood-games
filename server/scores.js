// The high scores of blood-games. A list knows the best of today and the best of all time, each with a name.
//
// Nobody has to be believed: with a score come the start of the game and all keys that were pressed, and the server plays
// the game again with them. Only when it ends at the same step with the same score does the name get on the list. A game
// is made of whole numbers and has no luck of its own, so it is the same on every computer.
//
// It also counts what people do with the games, as totals only, and puts the games in order once a day, see ranking.js.
//
//   GET  /api/scores             the best of today and of all time in every game, the order of the games, and since when
//                                the new ones are here
//   GET  /api/scores/taxi        the five best of both, and with ?run=ID how it went with a score that was sent
//   POST /api/scores/taxi        { name, seed, wish, score, log }, see `unpack`
//   POST /api/plays/taxi         { what }, one of "open", "stay", "again" and "back"

import { DurableObject } from "cloudflare:workers";
import { counts, dayOf, EDITION, fit, WHATS } from "../page/common.js";
import { isFineName, tidyName } from "../page/names.js";
import { GAMES, ORDER } from "./games.js";
import { HIDDEN } from "./hidden.js";
import { rank } from "./ranking.js";

/** The games of the first edition. All others are new for a while after the server has seen them for the first time. */
const FIRST = [
  "birds", "books", "candle", "chai", "cloth", "flowers", "landing", "ledges", "lunch", "mole",
  "month", "overs", "pins", "primes", "roots", "scale", "source", "taxi", "train", "windows",
];

/** So many names are on a list. */
const LONG = 5;
/** So many names of each game are kept. */
const MOST_NAMES = 50;
/** So many steps are played at once, and then the next piece gets its turn. */
const PIECE = 1_000;
/** An hour of playing. */
const MOST_STEPS = 60 * 60 * 60;
const MOST_LOG = 900_000;
/** A log takes a third more room on its way, and around it is a little more. */
const MOST_BODY = Math.ceil((MOST_LOG * 4) / 3) + 1_000;
/** So many scores can wait, and so many of one address, so that nobody fills the queue alone. */
const MOST_WAITING = 60;
const MOST_OWN = 2;
/** So many scores can come from one address in a minute, and so much to count. */
const MOST_SCORES = 8;
const MOST_PLAYS = 60;
/** So many visits are remembered in a day, so that nobody is counted twice. After that nothing is counted. */
const MOST_MARKS = 300_000;
/** The order of the games comes from so many days. */
const DAYS = 28;
const DAY = 24 * 60 * 60 * 1000;

const answer = (body, status = 200, wait = 0) =>
  Response.json(body, { status, headers: { "Cache-Control": wait ? `public, max-age=${wait}` : "no-store", "X-Content-Type-Options": "nosniff" } });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (/^\/api\/(scores|plays)(\/|$)/.test(pathname)) return env.SCORES.getByName("hall").fetch(request);
    if (pathname.startsWith("/api/")) return answer({ fault: "There is nothing here." }, 404);
    return env.ASSETS.fetch(request);
  },
};

/** The text of a request, or null when it is longer than `most` bytes. Nobody has to say how long it is before. */
async function read(request, most) {
  if (Number(request.headers.get("Content-Length") ?? 0) > most) return null;
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let [text, size] = ["", 0];
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/** Where a request comes from. A home has the first half of a long address for itself, and changes the rest as it likes. */
export function addressOf(request) {
  const address = request.headers.get("CF-Connecting-IP") ?? "";
  if (!address.includes(":")) return address;
  const [left, right] = address.split("::").map((half) => half.split(":").filter(Boolean));
  const all = right ? [...left, ...new Array(Math.max(8 - left.length - right.length, 0)).fill("0"), ...right] : left;
  return all.slice(0, 4).join(":");
}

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
    this.sql.exec(`CREATE TABLE IF NOT EXISTS notes (name TEXT PRIMARY KEY, value TEXT)`);
    // The scores of an older edition come from other rules. They go once, and what waits to be checked goes too.
    if (Number(this.note("edition") ?? 1) < EDITION) {
      this.sql.exec(`DROP TABLE IF EXISTS scores`);
      this.sql.exec(`DROP TABLE IF EXISTS runs`);
      this.setNote("edition", EDITION);
    }
    this.sql.exec(`CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY, run TEXT, game TEXT, name TEXT, seed INTEGER, score INTEGER, level INTEGER, day TEXT)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS best ON scores (game, day, score)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, came INTEGER, game TEXT, name TEXT, seed INTEGER, wish INTEGER, score INTEGER, log BLOB, done INTEGER, memory BLOB, tries INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS plays (day TEXT, game TEXT, what TEXT, count INTEGER, PRIMARY KEY (day, game, what))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS games (name TEXT PRIMARY KEY, day TEXT)`);
    const known = new Set(this.sql.exec(`SELECT name FROM games`).toArray().map(({ name }) => name));
    for (const name of Object.keys(GAMES)) {
      if (!known.has(name)) this.sql.exec(`INSERT INTO games VALUES (?, ?)`, name, FIRST.includes(name) ? "" : dayOf(Date.now()));
    }
    this.referees = new Map();
    /** When something came from an address in the last minute. It is only kept here, and never saved. */
    this.visits = new Map();
    /** Whose score waits: the address under the id of the run. It is only kept here too. */
    this.waiting = new Map();
    /** Who was counted today, as marks that nobody can read back. They are only kept here too. */
    this.marks = { day: "", salt: "", all: new Set() };
  }

  /** A small thing to remember, such as the edition. */
  note(name) {
    return this.sql.exec(`SELECT value FROM notes WHERE name = ?`, name).toArray()[0]?.value;
  }

  setNote(name, value) {
    this.sql.exec(`INSERT INTO notes VALUES (?1, ?2) ON CONFLICT (name) DO UPDATE SET value = ?2`, name, String(value));
  }

  async fetch(request) {
    const url = new URL(request.url);
    const [, , kind, name] = url.pathname.split("/");
    if (request.method === "GET" && kind === "scores" && !name) {
      return answer({ day: dayOf(Date.now()), games: this.all(), order: this.order(), since: this.since() }, 200, 15);
    }
    if (!Object.hasOwn(GAMES, name ?? "")) return answer({ fault: "There is no such game." }, 404);
    if (kind === "plays") return request.method === "POST" ? this.count(name, request, url) : answer({ fault: "Only POST." }, 405);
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

  /** Every open hall asks for this once a minute, and it reads all rows. So it is kept until a score is kept, or the day changes. */
  all() {
    const today = dayOf(Date.now());
    if (this.tops?.day !== today) {
      const first = (list) => (list[0] ? { name: list[0].name, score: list[0].score } : null);
      const games = Object.fromEntries(Object.keys(GAMES).map((game) => [game, { today: first(this.best(game, today, 1)), ever: first(this.best(game, "", 1)) }]));
      this.tops = { day: today, games };
    }
    return this.tops.games;
  }

  /** How it went with a score that was sent: "checking", "good" or "bad". */
  fateOf(run) {
    if (!run) return undefined;
    if (this.sql.exec(`SELECT id FROM runs WHERE id = ?`, run).toArray().length) return "checking";
    return this.sql.exec(`SELECT id FROM scores WHERE run = ?`, run).toArray().length ? "good" : "bad";
  }

  /** Whether a score would be on one of the two lists. */
  isGood(game, name, score) {
    return [dayOf(Date.now()), ""].some((day) => {
      const list = this.best(game, day);
      const own = list.find((one) => one.name === name);
      return own ? score > own.score : list.length < LONG || score > list.at(-1).score;
    });
  }

  /** Why a request does not count: it comes from another page, or too many come from one address. Else null. */
  refuse(request, url, most) {
    if (request.headers.get("Origin") !== url.origin) return answer({ fault: "This only comes from the page itself." }, 403);
    const now = Date.now();
    for (const [one, times] of this.visits) if (times.at(-1) < now - 60_000) this.visits.delete(one);
    const from = `${most} ${addressOf(request)}`;
    const times = (this.visits.get(from) ?? []).filter((time) => time > now - 60_000);
    // What is refused is not written down, so that nobody can make the list long.
    if (times.length <= most) times.push(now);
    this.visits.set(from, times);
    return times.length > most ? answer({ fault: "That was too fast. Try again in a minute." }, 429) : null;
  }

  /** The games, the best liked ones first. The first question after midnight puts them in order for the whole day. */
  order() {
    const now = Date.now();
    const before = fit(JSON.parse(this.note("order") ?? "[]"), ORDER);
    if (this.note("ranked") === dayOf(now)) return before;
    // Older days are never read again.
    this.sql.exec(`DELETE FROM plays WHERE day < ?`, dayOf(now - DAYS * DAY));
    const plays = {};
    for (const { game, what, n } of this.sql.exec(`SELECT game, what, SUM(count) AS n FROM plays WHERE day >= ? AND day < ? GROUP BY game, what`, dayOf(now - DAYS * DAY), dayOf(now)).toArray()) {
      (plays[game] ??= {})[what] = n;
    }
    const after = rank(before, plays);
    this.setNote("ranked", dayOf(now));
    // Until there is enough to go by, the order in the code holds.
    if (after !== before) this.setNote("order", JSON.stringify(after));
    return after;
  }

  /** The day on which each newer game came into the hall. */
  since() {
    return Object.fromEntries(this.sql.exec(`SELECT name, day FROM games WHERE day <> ''`).toArray()
      .filter(({ name }) => Object.hasOwn(GAMES, name)).map(({ name, day }) => [name, day]));
  }

  /** Counts one thing that somebody did with a game, once a day for each visitor. Only the totals are saved. */
  async count(game, request, url) {
    const refused = this.refuse(request, url, MOST_PLAYS);
    if (refused) return refused;
    let what;
    try {
      ({ what } = JSON.parse(await read(request, 200)));
    } catch {
      // It is not one of the four then.
    }
    if (!WHATS.includes(what)) return answer({ fault: "This is nothing to count." }, 400);
    const day = dayOf(Date.now());
    if (this.marks.day !== day) this.marks = { day, salt: crypto.randomUUID(), all: new Set() };
    const { salt, all } = this.marks;
    const mark = String(new Uint32Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode([salt, addressOf(request), day, game, what].join(" ")))).slice(0, 3));
    if (all.has(mark) || all.size >= MOST_MARKS) return answer({ counted: false });
    all.add(mark);
    this.sql.exec(`INSERT INTO plays VALUES (?, ?, ?, 1) ON CONFLICT (day, game, what) DO UPDATE SET count = count + 1`, day, game, what);
    return answer({ counted: true });
  }

  async take(game, request, url) {
    const refused = this.refuse(request, url, MOST_SCORES);
    if (refused) return refused;
    const text = await read(request, MOST_BODY);
    if (text === null) return answer({ fault: "The game was too long." }, 413);
    let sent, log;
    try {
      sent = JSON.parse(text);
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
    // Refused here, before it costs the server an hour of playing.
    let steps = 0;
    try {
      for (const [more] of unpack(log)) steps += more;
    } catch {
      return answer({ fault: "This is not a score." }, 400);
    }
    if (steps > MOST_STEPS) return answer({ fault: "The game was too long." }, 413);
    if (!counts(sent.wish)) return answer({ ...this.lists(game), run: "practice" });
    if (!sent.score || !this.isGood(game, name, sent.score)) return answer({ ...this.lists(game), run: "low" });
    // One game that was played counts for one name.
    if (["scores", "runs"].some((table) => this.sql.exec(`SELECT id FROM ${table} WHERE game = ? AND seed = ? AND score = ? AND name <> ? LIMIT 1`, game, sent.seed, sent.score, name).toArray().length)) {
      return answer({ ...this.lists(game), run: "twice", fault: "This game is on the list already, with another name." }, 409);
    }
    if (this.sql.exec(`SELECT COUNT(*) AS n FROM runs`).one().n >= MOST_WAITING) return answer({ fault: "Too many scores are waiting. Try again soon." }, 503);
    const from = addressOf(request);
    if ([...this.waiting.values()].filter((one) => one === from).length >= MOST_OWN) {
      return answer({ fault: "Two of your scores are still being checked. Try again soon." }, 429);
    }
    const id = crypto.randomUUID();
    this.waiting.set(id, from);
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
    const drop = () => {
      this.waiting.delete(run.id);
      this.sql.exec(`DELETE FROM runs WHERE id = ?`, run.id);
    };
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
  keep({ id, came, game, name, seed }, { score, level }) {
    this.tops = null;
    this.sql.exec(`INSERT INTO scores (run, game, name, seed, score, level, day) VALUES (?, ?, ?, ?, ?, ?, ?)`, id, game, name, seed, score, level, dayOf(came));
    // Everything of today stays, and the best row of each of the best names. So nobody pushes others out with many rows.
    this.sql.exec(
      `DELETE FROM scores WHERE game = ?1 AND day < ?2 AND id NOT IN
        (SELECT id FROM (SELECT id, MAX(score) AS most FROM scores WHERE game = ?1 GROUP BY name ORDER BY most DESC, id LIMIT ?3))`,
      game, dayOf(Date.now()), MOST_NAMES);
  }
}
