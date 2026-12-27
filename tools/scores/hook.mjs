// Lets Node run the score server: a stand-in for the class of Cloudflare, and the games as modules.
import { registerHooks } from "node:module"; import { readFileSync } from "node:fs"; import { fileURLToPath } from "node:url";
registerHooks({
  resolve(spec, ctx, next) { if (spec === "cloudflare:workers") return { url: "stub:workers", shortCircuit: true }; return next(spec, ctx); },
  load(url, ctx, next) {
    if (url === "stub:workers") return { format: "module", shortCircuit: true, source: "export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }" };
    if (url.endsWith(".wasm")) return { format: "module", shortCircuit: true, source: `import { readFileSync } from "node:fs"; export default new WebAssembly.Module(readFileSync(${JSON.stringify(fileURLToPath(url))}));` };
    if (url.startsWith(new URL("../../", import.meta.url).href) && url.endsWith(".js")) return { format: "module", shortCircuit: true, source: readFileSync(fileURLToPath(url), "utf8") };
    return next(url, ctx);
  },
});
