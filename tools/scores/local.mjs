// The score server without Cloudflare: server/scores.js with a database in memory. tools/serve.mjs shows the page with it,
// and test.mjs tests it. The hook must be there before, see hook.mjs.

import { DatabaseSync } from "node:sqlite";

/** What the storage of Cloudflare does with a question, as far as the server uses it. */
function sqlOf(database) {
  const come = (value) => (value instanceof ArrayBuffer ? new Uint8Array(value) : value);
  const go = (value) => (value instanceof Uint8Array ? value.slice().buffer : value);
  return {
    exec(question, ...values) {
      const rows = database.prepare(question).all(...values.map(come))
        .map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [name, go(value)])));
      return {
        toArray: () => rows,
        one() {
          if (rows.length !== 1) throw new Error(`one row was expected, and there are ${rows.length}`);
          return rows[0];
        },
      };
    },
  };
}

/** Starts the server. `onAlarm` hears when it wants to go on with its work, and calls `alarm` then. */
export async function open({ database = new DatabaseSync(":memory:"), onAlarm = () => {} } = {}) {
  const { default: worker, Scores } = await import("../../server/scores.js");
  const storage = { sql: sqlOf(database), setAlarm: async (time) => onAlarm(time) };
  let hall = new Scores({ storage }, {});
  const env = { SCORES: { getByName: () => hall }, ASSETS: { fetch: () => new Response("a file") } };
  return {
    database,
    fetch: (request) => worker.fetch(request, env),
    alarm: () => hall.alarm(),
    /** As after a push: the memory is gone, and the database stays. */
    again: () => (hall = new Scores({ storage }, {})),
  };
}
