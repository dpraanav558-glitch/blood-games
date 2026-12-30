// Shows the page on this computer, with working high scores. They last until it stops: the database is only in memory.
//
//   node tools/serve.mjs         http://localhost:8600
//   node tools/serve.mjs 9000    another port
//
// It serves the files with the rules of _headers and without those of .assetsignore, as Cloudflare does.

import "./scores/hook.mjs";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "./scores/local.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const KINDS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm",
};
const lines = (name) => readFileSync(join(HERE, name), "utf8").split("\n");
/** Every page gets the same headers, so the one block in _headers is enough. */
const HEADERS = Object.fromEntries(lines("_headers").filter((line) => /^\s+\S+:/.test(line)).map((line) => {
  const at = line.indexOf(":");
  return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
}));
const HIDDEN = lines(".assetsignore").filter((line) => line && !line.startsWith("#"));

function file(path) {
  const name = normalize(path === "/" ? "/index.html" : path).slice(1);
  if (HIDDEN.includes(name.split("/")[0]) || name.startsWith("..")) return null;
  const full = join(HERE, name);
  return existsSync(full) && statSync(full).isFile() ? { body: readFileSync(full), kind: KINDS[extname(full)] ?? "application/octet-stream" } : null;
}

/** Starts the page on a port. Returns the score server too, so that a test can look into it. */
export async function serve(port) {
  const scores = await open({ onAlarm: (time) => setTimeout(() => scores.alarm(), Math.max(0, time - Date.now())) });
  const site = createServer(async (ask, answer) => {
    try {
      const url = new URL(ask.url, `http://${ask.headers.host}`);
      if (!url.pathname.startsWith("/api/")) {
        const found = file(decodeURIComponent(url.pathname));
        answer.writeHead(found ? 200 : 404, { ...HEADERS, "Content-Type": found?.kind ?? "text/plain", "Cache-Control": "no-cache" });
        return void answer.end(found?.body ?? "There is nothing here.");
      }
      const headers = { ...ask.headers, "cf-connecting-ip": ask.socket.remoteAddress ?? "" };
      const back = await scores.fetch(new Request(url, { method: ask.method, headers, duplex: "half", body: ["GET", "HEAD"].includes(ask.method) ? undefined : ask }));
      answer.writeHead(back.status, Object.fromEntries(back.headers));
      answer.end(Buffer.from(await back.arrayBuffer()));
    } catch (fault) {
      console.error(fault);
      if (!answer.headersSent) answer.writeHead(500);
      answer.end();
    }
  });
  await new Promise((done, failed) => site.once("error", failed).listen(port, done));
  return { ...scores, stop: () => site.close() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 8600;
  await serve(port);
  console.log(`Blood Games: http://localhost:${port}`);
}
