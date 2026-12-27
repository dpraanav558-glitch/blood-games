// The names on the high score lists. The page and the server use the same rules.

/** The longest name. */
export const NAME_LONG = 10;

/** Large letters, numbers and single blanks, as on an old machine. */
export const tidyName = (name) =>
  String(name ?? "").toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/ +/g, " ").trimStart().slice(0, NAME_LONG);

/** What a name says when somebody reads numbers as letters and leaves out the blanks. */
const plain = (name) => name.replace(/[^A-Z0-9]/g, "").replace(/[0134578]/g, (n) => ({ 0: "O", 1: "I", 3: "E", 4: "A", 5: "S", 7: "T", 8: "B" })[n]);

/** A number for a word, so that the words nobody wants to read don't have to stand here. */
export function sign(word) {
  let n = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) n = Math.imul(n ^ word.charCodeAt(i), 0x01000193) >>> 0;
  return n;
}

/** Rude words in English and Hindi, as numbers. The first list counts anywhere in a name, the second one only as the whole name. */
const ANYWHERE = new Set([
  12622704, 84217294, 161661922, 180663054, 247773530, 308891305, 373571901, 382758893, 540810772, 557075354,
  570284443, 621805972, 642806360, 727649918, 794760394, 840110416, 842131691, 875781829, 937349921, 986025854,
  989860552, 1118056122, 1118155786, 1140582950, 1154100756, 1233046341, 1233473198, 1402063555, 1409359446, 1556903699,
  1728919513, 1738707625, 1894626688, 1943698727, 2003082842, 2065403595, 2087959833, 2103307653, 2108985736, 2211620961,
  2223646909, 2263140297, 2277018227, 2455083619, 2492307141, 2646364614, 2680698632, 2758944264, 2805525449, 2834917978,
  2862571225, 2865098299, 2881401900, 2923980594, 2999902900, 3012347088, 3064488520, 3129769727, 3179904710, 3456894602,
  3461904540, 3478928831, 3639899056, 3654165973, 3704343874, 3821608330, 3838564826, 3853066291, 3867033366, 3871488971,
  3903119700, 3920733949, 3938599447, 4038432605, 4058473155, 4125583631, 4139098319,
]);
const ALONE = new Set([
  129002784, 192684532, 240540029, 292387540, 308420450, 465674285, 501045426, 720122299, 787232775, 886211709,
  950518903, 960991326, 1029008040, 1037384781, 1172297281, 1212849520, 1363860318, 1426167239, 1561963249, 1603451925,
  1616499594, 1870563258, 1882233720, 1900155887, 1922960407, 1953144342, 1957536570, 2087365294, 2123067701, 2171170606,
  2269512605, 2363044739, 2390160288, 2411550927, 2435081613, 2474424261, 2647936449, 2664364668, 2666459158, 2678293527,
  2709915762, 2742866165, 2756612659, 2789760859, 2798585620, 2845058790, 2932431001, 2989382755, 2994566145, 3144219109,
  3152024371, 3163083136, 3224396825, 3343007432, 3425360985, 3522275508, 3565607237, 3649551325, 3660118366, 3718122331,
  3730392015, 3831360048, 4188883183,
]);

/** Whether a name may stand on the list. */
export function isFineName(name) {
  const words = plain(name);
  if (!words) return false;
  if (ALONE.has(sign(words))) return false;
  const once = words.replace(/(.)\1+/g, "$1");
  for (const text of [words, once]) {
    for (let from = 0; from < text.length; from++) {
      for (let to = from + 3; to <= text.length; to++) if (ANYWHERE.has(sign(text.slice(from, to)))) return false;
    }
  }
  return true;
}
