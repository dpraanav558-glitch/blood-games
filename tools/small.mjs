// Makes the files that visitors download: built/small/. They are about a third smaller than those in built/.
//
//   node tools/small.mjs           all games, from the parts that tools/build.sh kept in out/parts/
//   node tools/small.mjs check     only plays both files of every game and compares them
//
// Three things make them small. What several games draw with, such as people, hands and letters, is taken out of the games
// and lies once in the kit. Everything is built to be short. And a sum that runs over goes around, where the files in
// built/ stop the game. So those are the ones for the tests and for the server, which plays every good score again.
//
// It needs the tools of LLVM 18, the version inside Blood 0.0.24, and wasm-opt.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { brotliCompressSync } from "node:zlib";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const PARTS = `${HERE}out/parts/`;
const WORK = `${HERE}out/small/`;
const TO = `${HERE}built/small/`;
/** A function goes into the kit when at least this many games use it, and when it has at least this many lines. */
const GAMES = 4;
const LINES = 12;
/** The kit has the memory below this place, for its stack and its tables. The games begin above it. */
const FLOOR = 196608;
/** The memory at the beginning, in pieces of 64 KB, as in page/arcade.js. */
const PIECES = 24;
const DOTS = 384 * 288;

const LINK = [
  "--rsp-quoting=posix", "--gc-sections", "--no-entry", "--lto-O2", "-O2", "--import-memory", "--strip-debug",
  `--initial-memory=${PIECES * 65536}`, "--mllvm=-mattr=+bulk-memory,+mutable-globals,+sign-ext,+nontrapping-fptoint",
];
const SHRINK = [
  "-O3", "--converge", "--strip-debug", "--strip-producers", "--enable-bulk-memory", "--enable-bulk-memory-opt",
  "--enable-mutable-globals", "--enable-sign-ext", "--enable-nontrapping-float-to-int",
];

const run = (program, ...words) => execFileSync(program, words, { stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1e9 });
const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);
const bare = (name) => name.replaceAll('"', "");
const NAME = String.raw`"[^"\n]+"|[\w$.\-]+`;
const names = (text) => [...text.matchAll(new RegExp(`@(${NAME})`, "g"))].map((found) => bare(found[1]));

// ----------------------------------------------------------------------------------------------------- Reading a game

/** All functions and values in the text of a game: whether they are private, their text, and what they mention. */
function read(text) {
  const functions = new Map();
  const values = new Map();
  for (const [all, how, name] of text.matchAll(new RegExp(`^define ([^@\\n]*)@(${NAME})\\([\\s\\S]*?^\\}$`, "gm"))) {
    functions.set(bare(name), {
      text: all,
      lines: all.split("\n").length,
      isPrivate: /\b(internal|private)\b/.test(how),
      mentions: new Set(names(all).filter((one) => one !== bare(name))),
    });
  }
  for (const [, name, value] of text.matchAll(new RegExp(`^@(${NAME}) = (.*)$`, "gm"))) {
    values.set(bare(name), { text: value, isFixed: /\bconstant\b/.test(value.slice(0, 120)), mentions: new Set(names(value)) });
  }
  return { functions, values };
}

const isShared = (name) => /^blood\$(kit|std)/.test(name);

/** The compiler may fit a private function to the one game that it sees. So its name gets a mark that says what is in it,
    and after that the same name means the same code in every game. */
function nameByContent(text) {
  const { functions, values } = read(text);
  const known = new Map();
  const markOf = (name, above = []) => {
    if (known.has(name)) return known.get(name);
    if (above.includes(name)) return `round ${above.indexOf(name)}`;
    const one = functions.get(name);
    let all = one.text.replace(/#\d+/g, "#").replace(/,? !\w[\w.]* !\d+/g, "").replace(/!\d+/g, "!");
    for (const other of one.mentions) {
      if (functions.get(other)?.isPrivate) all += `|${other}${markOf(other, [...above, name])}`;
      else if (values.has(other) && !other.startsWith("qconst_val_")) all += `|${other}${values.get(other).text}`;
    }
    const mark = hash(all);
    if (above.length === 0) known.set(name, mark);
    return mark;
  };
  const renamed = new Map([...functions].filter(([name, one]) => one.isPrivate && isShared(name)).map(([name]) => [name, `${name}$v${markOf(name)}`]));
  return text
    .replace(/@"([^"\n]+)"/g, (all, name) => (renamed.has(name) ? `@"${renamed.get(name)}"` : all))
    .replace(/^define (?:internal|private) ([^@\n]*@"[^"\n]+\$v[0-9a-f]{12}"\()/gm, "define hidden $1");
}

/** The shared functions that a game really uses and that keep nothing in the memory for later. */
function usable({ functions, values }) {
  const reached = new Set();
  const visit = (name) => {
    if (reached.has(name)) return;
    reached.add(name);
    (functions.get(name) ?? values.get(name))?.mentions.forEach(visit);
  };
  [...functions.keys()].filter((name) => name.startsWith("g_")).forEach(visit);
  const known = new Map();
  const above = new Set();
  const keeps = (name) => {
    if (known.has(name)) return known.get(name);
    if (above.has(name) || /^__blood_(wasm_record_)?trap/.test(name)) return false;
    above.add(name);
    let answer = false;
    if (values.has(name)) answer = !values.get(name).isFixed && name !== "__blood_last_trap";
    else if (!functions.has(name)) answer = !name.startsWith("llvm.");
    else answer = [...functions.get(name).mentions].some(keeps);
    known.set(name, answer);
    return answer;
  };
  return [...reached].filter((name) => functions.has(name) && isShared(name) && !keeps(name));
}

// ----------------------------------------------------------------------------------------------------- Changing a game

/** Takes out the question whether a sum ran over, where the answer would only stop the game. */
function withoutOverflow(one) {
  const stops = new Set([...one.matchAll(/^("[^"\n]+"|[\w$.\-]+):[^\n]*\n(?:  %[^\n]* = phi [^\n]*\n)*  (?:tail )?call [\w ]*void @__blood_trap_(?:integer_overflow|overflow_among)\w*\(/gm)].map((found) => found[1]));
  if (stops.size === 0) return one;
  return one.replace(new RegExp(`^  br i1 [^,\\n]+, label %(${NAME}), label %(${NAME})`, "gm"), (line, yes, no) => {
    if (stops.has(yes) === stops.has(no)) return line;
    return `  br i1 ${stops.has(no)}, label %${yes}, label %${no}`;
  });
}

/** Every function is built to be short, a fault stops the game without a message, and a sum that runs over goes around.
    `more` gives what else has to stand at a function. */
function shorten(text, more) {
  let all = text.replace(/^define [\s\S]*?^\}$/gm, withoutOverflow);
  all = all.replace(/^( *)(?:tail |notail |musttail )?call [\w ]*void @__blood_trap_\w+\([^\n]*$/gm, "$1call void @llvm.trap()");
  if (!/^declare .*@llvm\.trap\(/m.test(all)) all += "\ndeclare void @llvm.trap()\n";
  const has = new Map([...all.matchAll(/^attributes (#\d+) = \{ (.*) \}$/gm)].map((found) => [found[1], found[2]]));
  return all.replace(new RegExp(`^(define [^@\\n]*@(${NAME})\\(.*?)((?: #\\d+)?)((?: (?:comdat(?:\\([^)]*\\))?|align \\d+|section "[^"]*"))*) \\{$`, "gm"), (line, begin, name, number, end) => {
    const already = has.get(number.trim()) ?? "";
    const short = /optnone|alwaysinline|minsize/.test(already + begin) ? "" : /optsize/.test(already) ? "minsize" : "optsize minsize";
    const words = [short, more(bare(name))].filter(Boolean).join(" ");
    return words ? `${begin}${number} ${words}${end} {` : line;
  });
}

const define = (what) => new RegExp(`^define (?:hidden |internal |private |linkonce_odr |weak_odr )?([^@\\n]*@(${NAME})\\(${what})`, "gm");

function build() {
  const games = readdirSync(PARTS).sort();
  const listed = JSON.parse(readFileSync(`${HERE}built/games.json`)).games.map((game) => game.name);
  const missing = listed.filter((name) => !games.includes(name));
  if (missing.length > 0) throw new Error(`there are no parts of ${missing.join(", ")}. Build all games first: bash tools/build.sh`);
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  mkdirSync(TO, { recursive: true });

  const texts = new Map();
  const uses = new Map();
  const holders = new Map();
  for (const game of listed) {
    const parts = readdirSync(PARTS + game).map((part) => `${PARTS}${game}/${part}`);
    run("llvm-link-18", "-S", "-o", `${WORK}game.ll`, ...parts);
    const text = nameByContent(readFileSync(`${WORK}game.ll`, "utf8"));
    const all = read(text);
    texts.set(game, text);
    holders.set(game, all.functions);
    for (const name of usable(all)) uses.set(name, (uses.get(name) ?? 0) + 1);
  }
  const lines = (name) => [...holders.values()].find((functions) => functions.has(name)).get(name).lines;
  const shared = [...uses].filter(([name, many]) => many >= GAMES && lines(name) >= LINES).map(([name]) => name).sort();
  const short = new Map(shared.map((name, i) => [name, `k${i.toString(36)}`]));

  // The kit: all shared functions, each from one of the games that have it.
  const left = new Set(shared);
  const all = `${WORK}all.bc`;
  for (const game of [...listed].sort((a, b) => holders.get(b).size - holders.get(a).size)) {
    const gives = [...left].filter((name) => holders.get(game).has(name));
    if (gives.length === 0) continue;
    gives.forEach((name) => left.delete(name));
    writeFileSync(`${WORK}one.ll`, texts.get(game).replace(define(""), (line, rest, name) => (short.has(bare(name)) ? `define hidden ${rest}` : line)));
    run("llvm-link-18", "-o", all, ...(existsSync(all) ? [all, "--override", `${WORK}one.ll`] : [`${WORK}one.ll`]));
  }
  run("llvm-dis-18", all, "-o", `${WORK}all.ll`);
  writeFileSync(`${WORK}all.ll`, readFileSync(`${WORK}all.ll`, "utf8").replace(/^@llvm\.(compiler\.)?used = .*$/gm, ""));
  writeFileSync(`${WORK}shared.txt`, `${shared.join("\n")}\n`);
  run("opt-18", "-passes=internalize,globaldce", `-internalize-public-api-file=${WORK}shared.txt`, "-S", `${WORK}all.ll`, "-o", `${WORK}kit.ll`);
  let kit = shorten(readFileSync(`${WORK}kit.ll`, "utf8"), (name) => (short.has(name) ? `"wasm-export-name"="${short.get(name)}"` : ""));
  kit = kit.replace(/^define hidden /gm, "define ");
  kit += `\n@llvm.used = appending global [${shared.length} x ptr] [${shared.map((name) => `ptr @"${name}"`).join(", ")}], section "llvm.metadata"\n`;
  link(kit, `${WORK}kit.wasm`, "--stack-first", "-z", "stack-size=65536");
  const end = endOfData(readFileSync(`${WORK}kit.wasm`));
  if (end > FLOOR) throw new Error(`the kit needs ${end} bytes of memory, and has ${FLOOR}`);
  const kitName = `kit-${hash(readFileSync(`${WORK}kit.wasm`))}`;

  // The games: they still see what is in the kit, and may copy a short piece of it, but the rest is only called.
  for (const game of listed) {
    let text = shorten(texts.get(game), (name) => (short.has(name) ? `"wasm-import-module"="${kitName}" "wasm-import-name"="${short.get(name)}"` : ""));
    text = text.replace(define(".*"), (line, rest, name) => (short.has(bare(name)) ? `define available_externally ${rest.replace(/ comdat(?:\([^)]*\))?/, "")}` : line));
    link(text, `${WORK}${game}.wasm`, "--export-if-defined=__wasm_call_ctors", `--global-base=${FLOOR}`, "-z", "stack-size=524288");
  }
  for (const old of readdirSync(TO)) rmSync(TO + old);
  renameSync(`${WORK}kit.wasm`, `${TO}${kitName}.wasm`);
  for (const game of listed) renameSync(`${WORK}${game}.wasm`, `${TO}${game}.wasm`);
  // The page asks for the kit together with the first game, so the list of the games says what it is called.
  const data = JSON.parse(readFileSync(`${HERE}built/games.json`));
  writeFileSync(`${HERE}built/games.json`, `${JSON.stringify({ ...data, kit: kitName })}\n`);
  console.log(`${shared.length} functions are in the kit`);
}

function link(text, to, ...words) {
  writeFileSync(`${WORK}one.ll`, text);
  run("llvm-as-18", `${WORK}one.ll`, "-o", `${WORK}one.bc`);
  run("wasm-ld-18", ...LINK, ...words, `${WORK}one.bc`, "-o", to);
  run("wasm-opt", ...SHRINK, to, "-o", to);
}

/** Where the data of a file ends in the memory. */
function endOfData(bytes) {
  let at = 8;
  const number = () => {
    let sum = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = bytes[at++];
      sum |= (byte & 127) << shift;
      if (byte < 128) return sum >>> 0;
    }
  };
  while (at < bytes.length) {
    const kind = bytes[at++];
    const next = number() + at;
    if (kind === 11) {
      let end = 0;
      for (let left = number(); left > 0; left--) {
        const way = number();
        let from = 0;
        if (way !== 1) {
          at += 1; // i32.const
          from = number();
          at += 1; // end
        }
        const size = number();
        end = Math.max(end, from + size);
        at += size;
      }
      return end;
    }
    at = next;
  }
  return 0;
}

// ----------------------------------------------------------------------------------------------- Comparing both files

/** Starts a game from `folder` as page/arcade.js does. */
function start(folder, name) {
  const module = new WebAssembly.Module(readFileSync(`${folder}${name}.wasm`));
  const memory = new WebAssembly.Memory({ initial: PIECES });
  const around = { env: { memory } };
  const kit = WebAssembly.Module.imports(module).find((one) => one.module.startsWith("kit-"))?.module;
  if (kit) around[kit] = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(`${folder}${kit}.wasm`)), around).exports;
  const game = { memory, ...new WebAssembly.Instance(module, around).exports };
  game.__wasm_call_ctors?.();
  return game;
}

/** A mark of everything a game shows and does: its pictures, its music, its points and its five moments. */
function markOf(folder, name) {
  const game = start(folder, name);
  const size = game.g_size() >>> 0;
  const state = game.blood_alloc(size, 16) >>> 0;
  const picture = game.blood_alloc(DOTS, 16) >>> 0;
  const mark = createHash("sha256");
  const look = () => mark.update(new Uint8Array(game.memory.buffer, picture, DOTS));
  let steps = 0;
  let pictures = 0;
  let time = 0;
  const paint = () => {
    const from = process.cpuUsage();
    game.g_paint(state, picture, DOTS);
    const { user, system } = process.cpuUsage(from);
    time += (user + system) / 1000;
    pictures++;
  };
  for (const [i, level] of [1, 8, 16, 24, 33, 41, 50, 58, 67, 75, 84, 92, 100].entries()) {
    new Uint8Array(game.memory.buffer, state, size).fill(0);
    game.g_new(state, 7 + i, level * 256 + (i % 5 === 4 ? 1 : 0));
    for (let step = 0; step < 1500 && new Uint32Array(game.memory.buffer, state, 3)[2] === 0; step++, steps++) {
      const wish = game.g_robot(state) >>> 0;
      // Now and then a wrong button, so that mistakes are compared as well.
      const wrong = i % 3 === 2 && step % 23 < 6 ? (step * 7) & 31 : 0;
      game.g_step(state, (wish & 255) ^ wrong, (wish >>> 8) & 255, (wish >>> 16) & 255);
      // Painting changes nothing in the game, so only the pictures that are compared are painted.
      if (step % 5 === 0) {
        paint();
        look();
      }
      if (step % 8 === 0) mark.update(String(game.g_music(state, step / 8)));
    }
    mark.update(new Uint8Array(game.memory.buffer, state, 52));
  }
  for (let moment = 1; moment <= 5; moment++) {
    for (let at = 0; at < 600; at += 12) {
      game.g_scene(moment, at, at % 24 ? 1 : 0, picture, DOTS);
      look();
    }
  }
  return { mark: mark.digest("hex"), steps, time: time / pictures };
}

function check() {
  const sum = { full: 0, small: 0, packedFull: 0, packedSmall: 0, timeFull: 0, timeSmall: 0 };
  const count = (path, all, packed) => {
    sum[all] += statSync(path).size;
    sum[packed] += brotliCompressSync(readFileSync(path)).length;
  };
  let faults = 0;
  const files = readdirSync(TO).map((file) => file.slice(0, -5));
  for (const name of files.filter((file) => file.startsWith("kit-"))) count(`${TO}${name}.wasm`, "small", "packedSmall");
  for (const name of files.filter((file) => !file.startsWith("kit-"))) {
    const full = markOf(`${HERE}built/`, name);
    const small = markOf(TO, name);
    count(`${HERE}built/${name}.wasm`, "full", "packedFull");
    count(`${TO}${name}.wasm`, "small", "packedSmall");
    sum.timeFull += full.time / (files.length - 1);
    sum.timeSmall += small.time / (files.length - 1);
    if (full.mark !== small.mark) {
      faults += 1;
      console.log(`FAULT ${name}: its small file does something else`);
    }
  }
  console.log(`${files.length - 1} games: ${sum.full} bytes, small ${sum.small}`);
  console.log(`packed ${sum.packedFull}, small ${sum.packedSmall}`);
  console.log(`one picture takes ${sum.timeFull.toFixed(2)} ms, small ${sum.timeSmall.toFixed(2)} ms`);
  console.log(faults === 0 ? "both files of every game do the same" : `${faults} faults`);
  if (faults > 0) process.exitCode = 1;
}

if (process.argv[2] !== "check") build();
check();
