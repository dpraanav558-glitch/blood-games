// Puts the player and a few games into a folder, for a page that shows only those. The computer in my portfolio gets its
// three games in this way. Run list.mjs before.
//
//   node arcade/tools/pick.mjs FOLDER figure element petal

import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HERE } from "./file.mjs";

const [folder, ...names] = process.argv.slice(2);
const place = (name) => fileURLToPath(new URL(name, HERE));
const { colours, letters, games } = JSON.parse(readFileSync(place("built/games.json"), "utf8"));
const picked = names.map((name) => {
  const game = games.find((one) => one.name === name);
  if (!game) throw new Error(`there is no game ${name} in built/games.json`);
  return game;
});
mkdirSync(folder, { recursive: true });
for (const file of ["arcade.js", "arcade.css"]) copyFileSync(place(`page/${file}`), join(folder, file));
for (const name of names) copyFileSync(place(`built/${name}.wasm`), join(folder, `${name}.wasm`));
writeFileSync(join(folder, "games.json"), `${JSON.stringify({ colours, letters, games: picked })}\n`);
console.log(`${names.length} games and their player are in ${folder}`);
