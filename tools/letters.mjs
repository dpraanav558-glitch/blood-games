// Turns the two alphabets below into numbers and writes them to kit/letters.blood. Run it after changing a letter:
//
//   node arcade/tools/letters.mjs

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The order that kit/words.blood counts on: digits, capitals, then the signs. */
const ORDER = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ.,:!?+-/%'=<>";

const BIG = `
.###. ..#.. .###. ####. ...#. ##### ..##. ##### .###. .###.
#...# .##.. #...# ....# ..##. #.... .#... ....# #...# #...#
#..## ..#.. ....# ....# .#.#. ####. #.... ...#. #...# #...#
#.#.# ..#.. ...#. .###. #..#. ....# ####. ..#.. .###. .####
##..# ..#.. ..#.. ....# ##### ....# #...# ..#.. #...# ....#
#...# ..#.. .#... ....# ...#. #...# #...# .#... #...# ...#.
.###. .###. ##### ####. ...#. .###. .###. .#... .###. .##..

.###. ####. .###. ####. ##### ##### .###. #...# .###. ..### #...# #.... #...#
#...# #...# #...# #...# #.... #.... #...# #...# ..#.. ...#. #..#. #.... ##.##
#...# #...# #.... #...# #.... #.... #.... #...# ..#.. ...#. #.#.. #.... #.#.#
##### ####. #.... #...# ####. ####. #.### ##### ..#.. ...#. ##... #.... #.#.#
#...# #...# #.... #...# #.... #.... #...# #...# ..#.. ...#. #.#.. #.... #...#
#...# #...# #...# #...# #.... #.... #...# #...# ..#.. #..#. #..#. #.... #...#
#...# ####. .###. ####. ##### #.... .###. #...# .###. .##.. #...# ##### #...#

#...# .###. ####. .###. ####. .#### ##### #...# #...# #...# #...# #...# #####
##..# #...# #...# #...# #...# #.... ..#.. #...# #...# #...# #...# #...# ....#
##..# #...# #...# #...# #...# #.... ..#.. #...# #...# #...# .#.#. .#.#. ...#.
#.#.# #...# ####. #...# ####. .###. ..#.. #...# #...# #.#.# ..#.. ..#.. ..#..
#..## #...# #.... #.#.# #.#.. ....# ..#.. #...# #...# #.#.# .#.#. ..#.. .#...
#..## #...# #.... #..#. #..#. ....# ..#.. #...# .#.#. ##.## #...# ..#.. #....
#...# .###. #.... .##.# #...# ####. ..#.. .###. ..#.. #...# #...# ..#.. #####

..... ..... ..... ..#.. .###. ..... ..... ....# ##..# ..#.. ..... ...#. .#...
..... ..... ..#.. ..#.. #...# ..#.. ..... ....# ##..# ..#.. ..... ..#.. ..#..
..... ..... ..#.. ..#.. ....# ..#.. ..... ...#. ...#. .#... ##### .#... ...#.
..... ..... ..... ..#.. ...#. ##### ##### ..#.. ..#.. ..... ..... #.... ....#
..... ..#.. ..#.. ..#.. ..#.. ..#.. ..... .#... .#... ..... ##### .#... ...#.
.##.. ..#.. ..#.. ..... ..... ..#.. ..... #.... #..## ..... ..... ..#.. ..#..
.##.. .#... ..... ..#.. ..#.. ..... ..... #.... #..## ..... ..... ...#. .#...
`;

const SMALL = `
### .#. ### ### #.# ### ### ### ### ###
#.# ##. ..# ..# #.# #.. #.. ..# #.# #.#
#.# .#. ### .## ### ### ### .#. ### ###
#.# .#. #.. ..# ..# ..# #.# .#. #.# ..#
### ### ### ### ..# ### ### .#. ### ###

.#. ##. .## ##. ### ### .## #.# ### ..# #.# #.. #.#
#.# #.# #.. #.# #.. #.. #.. #.# .#. ..# #.# #.. ###
### ##. #.. #.# ##. ##. #.# ### .#. ..# ##. #.. ###
#.# #.# #.. #.# #.. #.. #.# #.# .#. #.# #.# #.. #.#
#.# ##. .## ##. ### #.. .## #.# ### .#. #.# ### #.#

##. .#. ##. .#. ##. .## ### #.# #.# #.# #.# #.# ###
#.# #.# #.# #.# #.# #.. .#. #.# #.# #.# #.# #.# ..#
#.# #.# ##. #.# ##. .#. .#. #.# #.# ### .#. .#. .#.
#.# #.# #.. ### #.# ..# .#. #.# .#. ### #.# .#. #..
#.# .#. #.. .## #.# ##. .#. .## .#. #.# #.# .#. ###

... ... ... .#. ### ... ... ..# #.# .#. ... ..# #..
... ... .#. .#. ..# .#. ... ..# ..# .#. ### .#. .#.
... ... ... .#. .#. ### ### .#. .#. ... ... #.. ..#
... .#. .#. ... ... .#. ... #.. #.. ... ### .#. .#.
.#. #.. ... .#. .#. ... ... #.. #.# ... ... ..# #..
`;

/** Every letter as its columns from left to right. The top dot of a column is the lowest bit. */
function columns(drawing) {
  const letters = drawing.trim().split("\n\n").flatMap((block) => {
    const rows = block.split("\n").map((row) => row.trim().split(/\s+/));
    return rows[0].map((_, letter) => rows.map((row) => row[letter]));
  });
  if (letters.length !== ORDER.length) throw new Error(`${letters.length} letters, but ${ORDER.length} are expected`);
  return letters.flatMap((rows) =>
    [...rows[0]].map((_, x) => rows.reduce((bits, row, y) => bits | (row[x] === "#" ? 1 << y : 0), 0)),
  );
}

function table(name, about, drawing) {
  const bytes = columns(drawing);
  const lines = [];
  for (let i = 0; i < bytes.length; i += 20) lines.push(`    ${bytes.slice(i, i + 20).join(", ")},`);
  return `/// ${about}\npub const ${name}: [u8; ${bytes.length}] = [\n${lines.join("\n")}\n]\n`;
}

/** The big letters for the page: every sign with its five columns. */
export const LETTERS = Object.fromEntries([...ORDER].map((sign, i) => [sign, columns(BIG).slice(i * 5, i * 5 + 5)]));

const text = `// Made by arcade/tools/letters.mjs, where the letters are drawn. Do not change it here.
//
// Every number is one column of a letter, from left to right. The top dot is the lowest bit. The letters stand in this
// order: ${ORDER}

namespace kit

${table("BIG_LETTERS", "Letters of 5 by 7 dots.", BIG)}
${table("SMALL_LETTERS", "Letters of 3 by 5 dots.", SMALL)}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL("../kit/letters.blood", import.meta.url), text);
  console.log(`kit/letters.blood: ${ORDER.length} letters in two sizes`);
}
