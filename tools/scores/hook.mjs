// Lets Node run the score server: a stand-in for the class of Cloudflare, and the games as modules.

import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = new URL("../../", import.meta.url).href;
const module = (source) => ({ format: "module", shortCircuit: true, source });

registerHooks({
  resolve(name, context, next) {
    return name === "cloudflare:workers" ? { url: "stub:workers", shortCircuit: true } : next(name, context);
  },
  load(url, context, next) {
    if (url === "stub:workers") return module("export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }");
    if (url.endsWith(".wasm")) {
      return module(`import { readFileSync } from "node:fs";
        export default new WebAssembly.Module(readFileSync(${JSON.stringify(fileURLToPath(url))}));`);
    }
    // The page and the server are modules, although no package.json says so.
    if (url.startsWith(HERE) && url.endsWith(".js")) return module(readFileSync(fileURLToPath(url), "utf8"));
    return next(url, context);
  },
});
