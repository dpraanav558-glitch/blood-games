// Tests the score server with a real database in memory. Every game is played by a clumsy robot, sent as the page sends
// it, and played again by the server. A made-up score must be refused. After that come the rules around it: practice,
// names, too long, too fast, what is kept, what is counted, and the order of the games.
//
//   node --import ./tools/scores/hook.mjs tools/scores/test.mjs              everything
//   node --import ./tools/scores/hook.mjs tools/scores/test.mjs taxi,books   only these games, without the rules
//   node --import ./tools/scores/hook.mjs tools/scores/test.mjs rules        only the rules

import { DatabaseSync } from "node:sqlite";
import { dayOf, EDITION, fit, FRONT, keepIn, wishOf } from "../../page/common.js";
import { GAMES, ORDER } from "../../server/games.js";
import { rank, valuesOf } from "../../server/ranking.js";
import { addressOf, Referee } from "../../server/scores.js";
import { open } from "./local.mjs";

const SITE = "https://x.test";
const DAY = 24 * 60 * 60 * 1000;
let bad = 0;
function want(what, is) {
  if (is) return;
  bad++;
  console.log("FAULT", what);
}

// ------------------------------------------------------------------------------------------------------------ The tools

/** The clock of the server. Tomorrow comes when a test wants it. */
let ahead = 0;
const realNow = Date.now;
Date.now = () => realNow() + ahead;

let alarm = false;
const start = (database) => open({ database, onAlarm: () => (alarm = true) });
let server = await start();
let people = 0;

const get = async (path) => (await server.fetch(new Request(SITE + path))).json();

/** Sends something. Each call comes from another address, if `head` does not say which. */
async function post(path, body, head = {}) {
  const answer = await server.fetch(new Request(SITE + path, {
    method: "POST", duplex: "half",
    body: typeof body === "string" || body instanceof ReadableStream ? body : JSON.stringify(body),
    headers: { Origin: SITE, "CF-Connecting-IP": `10.0.${people >> 8}.${people++ & 255}`, ...head },
  }));
  return { status: answer.status, ...(await answer.json()) };
}

/** Lets the server play everything that waits. Returns how many pieces that were. */
async function drain() {
  let pieces = 0;
  for (; alarm; pieces++) {
    alarm = false;
    await server.alarm();
  }
  return pieces;
}

/** Sends a score and says how it went. */
async function send(game, name, run) {
  const sent = await post(`/api/scores/${game}`, { name, ...run });
  if (sent.status !== 202) return sent;
  await drain();
  return { ...(await get(`/api/scores/${game}?run=${sent.id}`)), status: 202 };
}

/** Plays as the page does, and writes down what was pressed. */
function play(name, seed, wish, choose, most) {
  const referee = new Referee(GAMES[name]);
  referee.memory().fill(0);
  referee.game.g_new(referee.state, seed, wish);
  const log = [];
  let [last, same, steps] = [null, 0, 0];
  const flush = () => {
    let left = same;
    if (!left) return;
    for (; left > 127; left >>>= 7) log.push((left & 127) | 128);
    log.push(left, ...last);
    same = 0;
  };
  while (!referee.head().isOver && steps < most) {
    const now = choose(referee, steps);
    if (!last || now.some((part, i) => part !== last[i])) {
      flush();
      last = now;
    }
    referee.game.g_step(referee.state, ...now);
    same++;
    steps++;
  }
  flush();
  const { score, isOver } = referee.head();
  return { run: { seed, wish, score, log: Buffer.from(log).toString("base64") }, steps, isOver, bytes: log.length };
}

const robot = ({ game, state }) => {
  const wish = game.g_robot(state) >>> 0;
  return [wish & 255, (wish >>> 8) & 255, (wish >>> 16) & 255];
};
/** The robot, but `part` of the time it presses anything. Before the step `from` it makes no mistakes. */
function clumsy(part, from = 0) {
  let [isWild, now] = [false, [0, 96, 72]];
  const any = (most) => Math.floor(Math.random() * most);
  return (referee, step) => {
    if (step % 40 === 0) isWild = step >= from && Math.random() < part;
    if (!isWild) return robot(referee);
    if (step % 6 === 0) now = [any(256), any(192), any(144)];
    return now;
  };
}
/** A whole game with some points, from the beginning. */
function finished(name, wish = wishOf({})) {
  // Some games end when somebody presses anything, and others only far in, or when somebody nearly knows what to do.
  const ways = [[0.5], [0.65], [0.8], [0.3], [0.95, 12_000], [0.6, 24_000], [0.15], [0.3, 12_000]];
  for (let i = 0; ; i++) {
    const one = play(name, Math.floor(Math.random() * 2 ** 32), wish, clumsy(...ways[i % ways.length]), 40_000);
    if ((one.isOver && one.run.score) || i > 3 * ways.length) return one;
  }
}

// ------------------------------------------------------------------------------------------------------ Every game once

const only = process.argv[2] === "rules" ? [] : process.argv[2]?.split(",") ?? Object.keys(GAMES);
for (const name of only) {
  const { run, steps, isOver, bytes } = finished(name);
  want(`${name}: a game that ends with points`, isOver && run.score);
  const sent = await post(`/api/scores/${name}`, { name: "asha", ...run });
  want(`${name}: is taken ${JSON.stringify(sent).slice(0, 120)}`, sent.status === 202);
  const from = performance.now();
  const pieces = await drain();
  const each = (performance.now() - from) / pieces;
  const now = await get(`/api/scores/${name}?run=${sent.id}`);
  want(`${name}: counts`, now.run === "good" && now.today[0].name === "ASHA" && now.ever[0].score === run.score);
  want(`${name}: a made-up score is refused`, (await send(name, "RAVI", { ...run, score: run.score + 10 })).run === "bad");
  want(`${name}: another start is refused`, (await send(name, "RAVI", { ...run, score: run.score + 10, seed: (run.seed ^ 1) >>> 0 })).run === "bad");
  console.log(`${name.padEnd(8)} ${String(steps).padStart(6)} steps ${String(bytes).padStart(6)} bytes, ${pieces} pieces, ${each.toFixed(1)} ms each, score ${run.score}`);
}

// ------------------------------------------------------------------------------------------------------------ The rules

if (!process.argv[2] || process.argv[2] === "rules") {
  await testSending();
  await testKeeping();
  await testCounting();
  await testEdition();
  testRanking();
  testTwoTabs();
}
console.log(bad ? `${bad} faults` : "no faults");
process.exit(bad ? 1 : 0);

/** What may be sent, and how. */
async function testSending() {
  server = await start();
  const { run } = finished("taxi");
  const scores = "/api/scores/taxi";
  want("a rude name", (await post(scores, { ...run, name: "  " })).status === 422);
  want("a game that is not there", (await post("/api/scores/nogame", run)).status === 404);
  want("another page", (await post(scores, { ...run, name: "A" }, { Origin: "https://evil.test" })).status === 403);
  want("nonsense", (await post(scores, { name: "A", seed: 1, wish: 256, score: 5, log: "%%%" })).status === 400);
  want("no JSON", (await post(scores, "hello")).status === 400);
  want("nothing", (await post(scores, "null")).status === 400);
  want("a broken log", (await post(scores, { name: "A", seed: 1, wish: 256, score: 9_999_999, log: Buffer.from([5, 1]).toString("base64") })).status === 400);
  // 216,000 steps are an hour. One more is refused at once, and so nothing of it is played.
  const hours = (steps) => ({ name: "A", seed: 1, wish: 256, score: 9_999_999, log: Buffer.from([(steps & 127) | 128, ((steps >> 7) & 127) | 128, steps >> 14, 0, 0, 0]).toString("base64") });
  want("more than an hour", (await post(scores, hours(216_001))).status === 413 && !alarm);
  want("an hour", (await post(scores, hours(216_000))).status === 202);
  await drain();
  want("another path", (await (await server.fetch(new Request(`${SITE}/page/home.js`))).text()) === "a file");
  want("another question", (await server.fetch(new Request(`${SITE}/api/other`))).status === 404);

  // Practice: from a later level, or with help.
  for (const wish of [wishOf({ level: 2 }), wishOf({ hasHelp: true }), wishOf({ isCalm: true, hasHelp: true }), 0, 256 + 4]) {
    const one = await post(scores, { ...run, name: "A", wish });
    want(`a start of ${wish} is only practice, not ${one.run}`, one.run === "practice" && one.status === 200 && !one.id);
  }
  const calm = finished("taxi", wishOf({ isCalm: true }));
  want("a calm game counts", (await send("taxi", "CALM", calm.run)).run === "good");

  // One game counts for one name, while it waits and when it stands.
  server = await start();
  const first = await post(scores, { ...run, name: "ASHA" });
  want("the first name waits", first.status === 202);
  want("the same game with another name, while it waits", (await post(scores, { ...run, name: "RAVI" })).status === 409);
  await drain();
  const again = await post(scores, { ...run, name: "RAVI" });
  want("the same game with another name", again.status === 409 && again.run === "twice" && again.fault && again.today.length === 1);
  want("the same game with the same name", (await post(scores, { ...run, name: "ASHA" })).run === "low");

  // Too long, whether the length is told before or not.
  const long = JSON.stringify({ ...run, name: "LONG", log: Buffer.alloc(900_001).toString("base64") });
  const pieces = (text) => new ReadableStream({
    start(all) {
      for (let at = 0; at < text.length; at += 65_536) all.enqueue(new TextEncoder().encode(text.slice(at, at + 65_536)));
      all.close();
    },
  });
  want("a log that is a little too long", (await post(scores, long)).status === 400);
  want("a text that is too long", (await post(scores, " ".repeat(1_300_000), { "Content-Length": "1300000" })).status === 413);
  want("a text that is too long and does not say so", (await post(scores, pieces(" ".repeat(1_300_000)))).status === 413);
  want("a text that comes in pieces", (await post(scores, pieces(JSON.stringify({ ...run, name: "ASHA" })))).run === "low");
  // Four bytes for each step, and so many as an hour has.
  want("the longest log", (await send("taxi", "LONG", { ...run, seed: 77, log: Buffer.alloc(864_000, 1).toString("base64") })).run === "bad");

  // Two scores of one address can wait, and no more.
  server = await start();
  const own = { "CF-Connecting-IP": "7.7.7.7" };
  // Made-up scores, so that none of them gets on the list and stands in the way of the next one.
  const waits = (seed, head) => post(scores, { ...run, name: "ASHA", seed, score: run.score + 1_000_000 }, head);
  want("two scores of one address wait", (await waits(1, own)).status === 202 && (await waits(2, own)).status === 202);
  const third = await waits(3, own);
  want(`a third does not, not ${third.status}`, third.status === 429 && third.fault);
  want("another address still can", (await waits(4)).status === 202);
  await drain();
  want("after they are played it can again", (await waits(3, own)).status === 202);
  await drain();
  const kept = JSON.stringify(["runs", "scores", "notes"].map((table) => server.database.prepare(`SELECT * FROM ${table}`).all()));
  want("no address of a sender is saved", !kept.includes("7.7.7.7"));

  let last;
  for (let i = 0; i < 10; i++) last = await post(scores, { name: "A", seed: 1, wish: 256, score: 1, log: "AQAAAA==" }, { "CF-Connecting-IP": "9.9.9.9" });
  want("too fast", last.status === 429);
  // Tries that were refused do not make the wait longer.
  const once = () => post("/api/scores/taxi", "null", { "CF-Connecting-IP": "6.6.6.6" });
  for (let i = 0; i < 9; i++) await once();
  ahead += 30_000;
  for (let i = 0; i < 9; i++) await once();
  ahead += 31_000;
  want("a minute after the last one that counted", (await once()).status === 400);
  ahead = 0;
  const home = (address) => addressOf(new Request(SITE, { headers: { "CF-Connecting-IP": address } }));
  want("a home has one long address", home("2405:201:6:1::5") === "2405:201:6:1" && home("2405:201:6:1:a:b:c:d") === "2405:201:6:1");
  want("a long address with zeros", home("2405:201::5") === "2405:201:0:0" && home("::1") === "0:0:0:0" && home("1.2.3.4") === "1.2.3.4");
}

/** What stays on the lists. */
async function testKeeping() {
  server = await start();
  const put = (name, score, day, seed = score) =>
    server.database.prepare(`INSERT INTO scores (run, game, name, seed, score, level, day) VALUES ('', 'taxi', ?, ?, ?, 1, ?)`).run(name, seed, score, day);
  const old = dayOf(Date.now() - 3 * DAY);
  const { run } = finished("taxi");
  // One name with sixty good scores, and sixty others below it.
  for (let i = 0; i < 60; i++) put("GREEDY", 9_000_000 + i, old);
  for (let i = 0; i < 60; i++) put(`P${i}`, 8_000_000 - i, old);
  put("NOW", 5, dayOf(Date.now()));
  put("NOW", 6, dayOf(Date.now()));
  want("a score of today", (await send("taxi", "ASHA", run)).run === "good");
  const rows = server.database.prepare(`SELECT name, score, day FROM scores WHERE game = 'taxi'`).all();
  const older = rows.filter(({ day }) => day === old);
  want(`one row for each name, and ${older.length} are 50`, older.length === 50 && new Set(older.map(({ name }) => name)).size === 50);
  want("the best row stays", older.some(({ name, score }) => name === "GREEDY" && score === 9_000_059));
  want("the best names stay", older.some(({ name }) => name === "P48") && !older.some(({ name }) => name === "P49"));
  want("all of today stays", rows.filter(({ name }) => name === "NOW").length === 2 && rows.some(({ name }) => name === "ASHA"));
  put("TEST", 9_999_999, old);
  want("a hidden name", !(await get("/api/scores/taxi")).ever.some(({ name }) => name === "TEST"));

  // What the hall asks for is worked out once, until a score is kept or the day changes.
  server = await start();
  const hall = async () => (await get("/api/scores")).games.taxi;
  want("nobody yet", (await hall()).ever === null);
  put("PAST", 7, dayOf(Date.now()));
  want("the rows are not read again", (await hall()).ever === null);
  want("a score is kept", (await send("taxi", "ASHA", finished("taxi").run)).run === "good");
  want("then they are", (await hall()).ever?.name !== undefined && (await hall()).today !== null);
  ahead = DAY;
  want("and on the next day", (await hall()).today === null);
  ahead = 0;
}

/** What people do with the games, and the order that comes from it. */
async function testCounting() {
  ahead = 0;
  server = await start();
  const total = (game, what) => server.database.prepare(`SELECT SUM(count) AS n FROM plays WHERE game = ? AND what = ?`).get(game, what).n ?? 0;
  const one = { "CF-Connecting-IP": "2405:201:6:1::5" };
  want("an open counts", (await post("/api/plays/taxi", { what: "open" }, one)).counted === true);
  want("the same visitor counts once a day", (await post("/api/plays/taxi", { what: "open" }, { "CF-Connecting-IP": "2405:201:6:1::6" })).counted === false);
  want("something else counts", (await post("/api/plays/taxi", { what: "stay" }, one)).counted === true);
  want("another game counts", (await post("/api/plays/books", { what: "open" }, one)).counted === true);
  want("another visitor counts", (await post("/api/plays/taxi", { what: "open" })).counted === true);
  want(`two opens and one stay`, total("taxi", "open") === 2 && total("taxi", "stay") === 1);
  ahead = DAY;
  want("the next day it counts again", (await post("/api/plays/taxi", { what: "open" }, one)).counted === true && total("taxi", "open") === 3);
  want("something that is not counted", (await post("/api/plays/taxi", { what: "name" })).status === 400);
  want("no JSON to count", (await post("/api/plays/taxi", "open")).status === 400);
  want("a long text to count", (await post("/api/plays/taxi", { what: "open", more: "x".repeat(300) })).status === 400);
  want("a count from another page", (await post("/api/plays/taxi", { what: "open" }, { Origin: "https://evil.test" })).status === 403);
  want("a count for no game", (await post("/api/plays/nogame", { what: "open" })).status === 404);
  want("only sent", (await server.fetch(new Request(`${SITE}/api/plays/taxi`))).status === 405);
  let last;
  for (let i = 0; i < 61; i++) last = await post("/api/plays/taxi", { what: "open" }, { "CF-Connecting-IP": "8.8.8.8" });
  want("counting too fast", last.status === 429);
  want("the scores have a limit of their own", (await post("/api/scores/taxi", "null", { "CF-Connecting-IP": "8.8.8.8" })).status === 400);
  const saved = JSON.stringify(["plays", "notes", "games"].map((table) => server.database.prepare(`SELECT * FROM ${table}`).all()));
  want("no address is saved", !/2405|8\.8\.8|10\.0/.test(saved));

  // The order: worked out once a day, from the days before.
  ahead = 0;
  server = await start();
  const put = (game, day, open, stay, again = 0, back = 0) => Object.entries({ open, stay, again, back }).forEach(([what, n]) =>
    server.database.prepare(`INSERT INTO plays VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET count = count + excluded.count`).run(dayOf(Date.now() + day * DAY), game, what, n));
  const order = async () => (await get("/api/scores")).order;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  want("the order of the code at first", same(await order(), ORDER));
  want("no old game is new", Object.keys((await get("/api/scores")).since).every((name) => ORDER.indexOf(name) >= 0 && !["taxi", "source"].includes(name)));
  const star = ORDER.at(-1);
  for (const name of ORDER) if (name !== star) put(name, 0, 100, name === ORDER[3] ? 5 : 40);
  put(star, 0, 100, 90, 60, 30);
  want("the order holds for the whole day", same(await order(), ORDER));
  ahead = DAY;
  const next = await order();
  want("the next day a better game is in front", next[0] === star && next.length === ORDER.length && new Set(next).size === ORDER.length);
  want("it took the place of the weakest one", !next.slice(0, FRONT).includes(ORDER[3]) && ORDER.slice(0, FRONT).filter((name) => next.slice(0, FRONT).includes(name)).length === FRONT - 1);
  server.again();
  want("the order stays after a push", same(await order(), next));
  ahead = 40 * DAY;
  want("without new visitors it stays as it is", same(await order(), next));

  // Days that no order is made from any more are thrown away.
  const oldest = () => server.database.prepare(`SELECT MIN(day) AS day FROM plays`).get().day;
  put(star, -40, 1, 0);
  put(star, -28, 1, 0);
  ahead = 40 * DAY + DAY;
  put(star, -28, 1, 0);
  await order();
  want("old days are gone, and those that are read stay", oldest() === dayOf(Date.now() - 28 * DAY));
  ahead = 0;
}

/** With a new edition the old lists go, once. */
async function testEdition() {
  const database = new DatabaseSync(":memory:");
  // As the first edition left it.
  database.exec(`CREATE TABLE scores (id INTEGER PRIMARY KEY, run TEXT, game TEXT, name TEXT, score INTEGER, level INTEGER, day TEXT);
    CREATE INDEX best ON scores (game, day, score);
    CREATE TABLE runs (id TEXT PRIMARY KEY, came INTEGER, game TEXT, name TEXT, seed INTEGER, wish INTEGER, score INTEGER, log BLOB, done INTEGER, memory BLOB, tries INTEGER);
    INSERT INTO scores VALUES (1, 'x', 'taxi', 'OLD', 999999, 9, '2026-12-01');
    INSERT INTO runs VALUES ('y', 1, 'taxi', 'OLD', 1, 256, 999999, x'01000000', 0, NULL, 0)`);
  server = await start(database);
  want("the old scores are gone", (await get("/api/scores")).games.taxi.ever === null);
  want("nothing old waits", database.prepare(`SELECT COUNT(*) AS n FROM runs`).get().n === 0);
  want("the edition is written down", database.prepare(`SELECT value FROM notes WHERE name = 'edition'`).get().value === String(EDITION));
  const { run } = finished("taxi");
  want("a new score counts", (await send("taxi", "ASHA", run)).run === "good");
  server.again();
  want("the new scores stay", (await get("/api/scores")).games.taxi.ever?.name === "ASHA");
}

/** The arithmetic of the order. */
function testRanking() {
  const names = Array.from({ length: 12 }, (_, i) => `g${i}`);
  const same = (a, b) => a.join() === b.join();
  const all = (open, stay) => Object.fromEntries(names.map((name) => [name, { open, stay, again: stay, back: stay }]));
  want("nothing counted, nothing changes", rank(names, {}) === names);
  want("49 opens are not enough", rank(names, { g11: { open: 49, stay: 49, again: 49, back: 49 } }) === names);
  want("equal games keep their order", same(rank(names, all(100, 50)), names));

  // With 100 real visitors and 50 made-up ones: (x + 50 * average) / 150.
  const few = { ...all(100, 50), g11: { open: 100, stay: 55, again: 55, back: 55 } };
  want("a little better is not enough for the front", rank(names, few).indexOf("g11") === FRONT);
  const more = { ...all(100, 50), g11: { open: 100, stay: 70, again: 70, back: 70 } };
  const after = rank(names, more);
  want("clearly better comes to the front", after[0] === "g11" && after[FRONT] === "g7" && same(after.slice(1, FRONT), names.slice(0, 7)));
  want("and then it stays", same(rank(after, more), after));
  const rare = { ...all(100, 50), g11: { open: 40, stay: 40, again: 40, back: 40 } };
  want("a game with few visitors waits behind", rank(names, rare).indexOf("g11") === FRONT);
  const two = { ...all(100, 50), g9: { open: 200, stay: 180, again: 180, back: 180 }, g11: { open: 100, stay: 95, again: 95, back: 95 } };
  want("two better ones take two places", same(rank(names, two).slice(0, 2), ["g9", "g11"]) && same(rank(names, two).slice(2, FRONT), names.slice(0, 6)));
  const lie = { ...all(100, 50), g11: { open: 60, stay: 9_000, again: 9_000, back: 9_000 } };
  want("nobody stays without an open", valuesOf(names, lie).g11 <= 1);
  const { a, b } = valuesOf(["a", "b"], { a: { open: 100, stay: 50, again: 20, back: 10 }, b: { open: 0 } });
  want("a game without visitors is an average one", Math.abs(a - (0.4 * 0.5 + 0.4 * 0.2 + 0.2 * 0.1)) < 1e-9 && Math.abs(a - b) < 1e-9);
  want("a new game comes last, and a game that left is gone", same(fit(["c", "x", "a"], ["a", "b", "c"]), ["c", "a", "b"]));
}

/** What a tab saves in the browser must not undo what another tab has saved since. */
function testTwoTabs() {
  const old = { best: 10, level: 1, seen: 1, lost: 2, hasMusic: true };
  const stored = { edition: EDITION, taxi: { ...old, best: 900, level: 7, seen: 3 }, books: old };
  const after = keepIn(stored, "books", { ...old, hasMusic: false });
  want("the other game keeps what the other tab reached", after.taxi.best === 900 && after.books.hasMusic === false);
  const same = keepIn(stored, "taxi", { ...old, lost: 0, hasMusic: false }).taxi;
  want("the same game keeps the further of both", same.best === 900 && same.level === 7 && same.seen === 3 && same.lost === 0 && !same.hasMusic);
  want("nothing was there before", keepIn({}, "taxi", old).taxi.best === 10);
  want("another edition does not count", keepIn({ ...stored, edition: EDITION - 1 }, "taxi", old).taxi.best === 10);
}
