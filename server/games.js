// The finished files of all games, for the server: it plays a game again before its score counts. And the order in the hall
// until enough people have played. Written by tools/list.mjs, so change nothing here.
import birds from "../built/birds.wasm";
import books from "../built/books.wasm";
import candle from "../built/candle.wasm";
import chai from "../built/chai.wasm";
import cloth from "../built/cloth.wasm";
import flowers from "../built/flowers.wasm";
import landing from "../built/landing.wasm";
import ledges from "../built/ledges.wasm";
import lunch from "../built/lunch.wasm";
import mole from "../built/mole.wasm";
import month from "../built/month.wasm";
import overs from "../built/overs.wasm";
import pins from "../built/pins.wasm";
import primes from "../built/primes.wasm";
import roots from "../built/roots.wasm";
import scale from "../built/scale.wasm";
import source from "../built/source.wasm";
import taxi from "../built/taxi.wasm";
import train from "../built/train.wasm";
import windows from "../built/windows.wasm";

export const GAMES = { birds, books, candle, chai, cloth, flowers, landing, ledges, lunch, mole, month, overs, pins, primes, roots, scale, source, taxi, train, windows };
export const ORDER = ["source", "taxi", "lunch", "chai", "train", "windows", "overs", "candle", "birds", "landing", "flowers", "month", "ledges", "mole", "scale", "roots", "books", "primes", "cloth", "pins"];
