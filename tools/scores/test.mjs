// Tests the score server with a real database in memory. Every game is played by a clumsy robot, sent as the page sends it, and
// played again by the server. A made-up score must be refused.
//
//   node --import ./tools/scores/hook.mjs tools/scores/test.mjs [taxi,books]

import { DatabaseSync } from "node:sqlite";
const R = new URL("../../", import.meta.url).href;
const { default: worker, Scores, Referee, unpack } = await import(R + "server/scores.js"); const { GAMES } = await import(R + "server/games.js");
const db = new DatabaseSync(":memory:"); let alarm = null;
const plain = (v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v);
const sql = { exec(q, ...args) { const s = db.prepare(q); const isRead = /^\s*SELECT/i.test(q); const rows = isRead ? s.all(...(q.includes("?1") ? [Object.fromEntries(args.map((a, i) => [String(i + 1), plain(a)]))] : args.map(plain))) : (q.includes("?1") ? s.run(...args.map(plain)) : s.run(...args.map(plain)), []); return { toArray: () => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Uint8Array ? v.slice().buffer : v]))), one: () => rows[0] }; } };
const hall = new Scores({ storage: { sql, setAlarm: async (t) => { alarm = t; } } }, {});
const env = { SCORES: { getByName: () => hall }, ASSETS: { fetch: () => new Response("asset") } };
let ip = 0; const O = "https://x.test";
const get = async (p) => (await worker.fetch(new Request(O + p), env)).json();
const post = async (game, body, head = {}) => { const r = await worker.fetch(new Request(`${O}/api/scores/${game}`, { method: "POST", body: JSON.stringify(body), headers: { Origin: O, "CF-Connecting-IP": `10.0.0.${++ip}`, ...head } }), env); return { status: r.status, ...(await r.json()) }; };
const drain = async () => { let n = 0; while (alarm !== null) { alarm = null; await hall.alarm(); n++; } return n; };
/** Plays as the page does, and writes the log. */
export function play(name, seed, level, choose, most = 40000) {
  const g = new Referee(GAMES[name]); g.memory().fill(0); const wish = level * 256; g.game.g_new(g.state, seed, wish);
  const log = []; let last = null, n = 0, steps = 0; const flush = () => { if (!n) return; let k = n; while (k > 127) { log.push((k & 127) | 128); k >>>= 7; } log.push(k, ...last); n = 0; };
  while (!g.head().isOver && steps < most) { const now = choose(g, steps); if (!last || now.some((v, i) => v !== last[i])) { flush(); last = now; } g.game.g_step(g.state, ...now); n++; steps++; } flush();
  return { seed, wish, score: g.head().score, log: Buffer.from(log).toString("base64"), steps, isOver: g.head().isOver, bytes: log.length };
}
const robot = (g) => { const w = g.game.g_robot(g.state) >>> 0; return [w & 255, (w >>> 8) & 255, (w >>> 16) & 255]; };
const clumsy = (r) => { let wild = 0, now = [0, 96, 72]; return (g, i) => { if (i % 40 === 0) wild = Math.random() < r ? 1 : 0; if (wild) { if (i % 6 === 0) now = [Math.floor(Math.random() * 256), Math.floor(Math.random() * 192), Math.floor(Math.random() * 144)]; return now; } return robot(g); }; };
let bad = 0; const want = (what, is) => { if (!is) { bad++; console.log("FAULT", what); } };
const only = process.argv[2]?.split(",") ?? Object.keys(GAMES);
for (const name of only) {
  let run; for (let s = 1; s < 12; s++) { run = play(name, (Math.random() * 2 ** 32) >>> 0, 1 + Math.floor(Math.random() * 60), clumsy(0.45 + s * 0.05)); if (run.isOver && run.score) break; }
  want(`${name}: a game that ends with points`, run.isOver && run.score);
  const sent = await post(name, { name: "asha", ...run }); want(`${name}: is taken ${JSON.stringify(sent).slice(0, 120)}`, sent.status === 202);
  const t = performance.now(), pieces = await drain(), ms = performance.now() - t;
  const now = await get(`/api/scores/${name}?run=${sent.id}`); want(`${name}: counts`, now.run === "good" && now.today[0].name === "ASHA" && now.ever[0].score === run.score);
  const lie = await post(name, { name: "RAVI", ...run, score: run.score + 10 }); await drain(); want(`${name}: a made-up score is refused`, (await get(`/api/scores/${name}?run=${lie.id}`)).run === "bad");
  const other = await post(name, { name: "RAVI", ...run, score: run.score + 10, seed: run.seed ^ 1 }); await drain(); want(`${name}: another start is refused`, (await get(`/api/scores/${name}?run=${other.id}`)).run === "bad");
  console.log(name.padEnd(8), String(run.steps).padStart(6), "steps", String(run.bytes).padStart(6), "bytes,", pieces, "pieces,", (ms / pieces).toFixed(1), "ms each, score", run.score);
}
if (!process.argv[2]) {
  const g = only[0]; const all = await get("/api/scores"); want("the hall knows all games", Object.keys(all.games).length === 20 && all.games[g].ever.name === "ASHA");
  const run = play("taxi", 5, 1, clumsy(0.6));
  want("rude name", (await post("taxi", { ...run, name: "  " })).status === 422); want("no game", (await post("nogame", run)).status === 404);
  want("wrong page", (await post("taxi", { ...run, name: "A" }, { Origin: "https://evil.test" })).status === 403);
  want("nonsense", (await post("taxi", { name: "A", seed: 1, wish: 256, score: 5, log: "%%%" })).status === 400);
  want("broken log", await (async () => { const r = await post("taxi", { name: "A", seed: 1, wish: 256, score: 9999999, log: Buffer.from([5, 1]).toString("base64") }); await drain(); return (await get(`/api/scores/taxi?run=${r.id}`)).run === "bad"; })());
  let last; for (let i = 0; i < 10; i++) last = await post("taxi", { name: "A", seed: 1, wish: 256, score: 1, log: "AQAAAA==" }, { "CF-Connecting-IP": "9.9.9.9" }); want("too fast", last.status === 429);
  want("another path", (await (await worker.fetch(new Request(O + "/page/home.js"), env)).text()) === "asset"); want("hidden", !(await get("/api/scores/taxi")).ever.some((x) => x.name === "TEST"));
}
console.log(bad ? `${bad} faults` : "no faults");
