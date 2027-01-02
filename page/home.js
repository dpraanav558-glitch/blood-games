// The page of blood-games: a hall full of machines, the table of the game that is open, and the story book. The address says
// what is open, such as #source, #stories or #stories/source, so everything can be sent to somebody.

import { expectKit, make, openGame, paintLike, pixelWords, points, showDemo, Sounds, wantsCalm } from "./arcade.js";
import { dayOf, EDITION, fit, FRONT, keepIn } from "./common.js";
import { Plays } from "./plays.js";
import { Scores } from "./scores.js";
import { openStories } from "./stories.js";

const SAVED = "blood-games";
const SAVED_ORDER = "blood-games.order";
const COVER = { wide: 192, high: 144 };
/** A machine plays for so many milliseconds before the next one takes over. */
const TURN = 12_000;
/** The hall waits so many milliseconds for the order of the games. After that it takes the last one that it knows. */
const PATIENCE = 900;
/** A game is new for so many days. */
const NEW = 14;

const hall = document.querySelector("#hall");
const place = document.querySelector("#table");
const main = document.querySelector("#games");
const demos = document.querySelector("#demos");
const chance = document.querySelector("#chance");
const title = document.title;
const sounds = new Sounds();
const scores = new Scores();
/** What the server says about all games, asked once at the start. */
const asked = scores.all();
const plays = new Plays(asked.then(Boolean));

function read(name) {
  try {
    const saved = JSON.parse(localStorage.getItem(name));
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

function save(name, what) {
  try {
    localStorage.setItem(name, JSON.stringify(what));
  } catch {
    // Nothing can be saved here. It lasts as long as the page then.
  }
}

/** What the visitor has reached in each game stays in this browser, see `openGame`. In a new edition the games have other
    rules, so everybody begins again, and only the switch for the music stays. */
const kept = read(SAVED);
if (kept.edition !== EDITION) {
  for (const [name, reached] of Object.entries(kept)) kept[name] = { hasMusic: reached?.hasMusic !== false };
  kept.edition = EDITION;
  save(SAVED, kept);
}

/**
 * The hall can stand in a window of the computer in my portfolio. The page cannot see that this window is put away or the
 * screen there is locked, so the portfolio says so: { arcade: "rest" }, and { arcade: "wake" } when it is seen again.
 */
const PORTFOLIO = "https://pranavdhabale.vercel.app";
const Rest = { is: false, onChange: () => {} };
addEventListener("message", ({ origin, source, data }) => {
  if (origin !== PORTFOLIO || source !== parent || !["rest", "wake"].includes(data?.arcade)) return;
  Rest.is = data.arcade === "rest";
  Rest.onChange();
});

const url = (name) => `built/small/${name}.wasm`;
const bestWords = ({ name, level, mode }) => {
  const { best = 0, level: furthest = 1 } = kept[name] ?? {};
  const far = mode !== "run" && furthest > 1 ? `${level || "level"} ${furthest}` : "";
  if (!best) return far && `You reached ${far.toLowerCase()}`;
  return `Your best: ${points(best)}${far && `, ${far.toLowerCase()}`}`;
};

/**
 * The order of the games and since when the new ones are here. It comes from the server, else it is the last one that this
 * browser has seen, else the one in the list of the games. It is asked for once, before anybody sees the hall: machines
 * never change their places while somebody looks at them.
 */
async function whatOrder(standard) {
  const now = await Promise.race([asked, new Promise((done) => setTimeout(done, PATIENCE))]);
  // An answer that comes too late is for the next visit.
  asked.then((all) => all?.order && save(SAVED_ORDER, { order: all.order, since: all.since }));
  const { order, since } = now?.order ? now : read(SAVED_ORDER);
  const today = Date.parse(dayOf(Date.now()));
  return {
    order: fit(Array.isArray(order) ? order : [], standard),
    isNew: (name) => Boolean(since?.[name]) && today - Date.parse(since[name]) < NEW * 24 * 60 * 60 * 1000,
  };
}

/** Paints the cover of a game, a piece of the long picture with all covers. */
function paintCover(canvas, covers, at) {
  const zoom = Math.min(Math.ceil((canvas.clientWidth * devicePixelRatio) / COVER.wide), 6) || 2;
  canvas.width = COVER.wide * zoom;
  canvas.height = COVER.high * zoom;
  const brush = canvas.getContext("2d", { alpha: false });
  brush.imageSmoothingEnabled = false;
  brush.drawImage(covers, 0, at * COVER.high, COVER.wide, COVER.high, 0, 0, canvas.width, canvas.height);
}

/** `at` is the place of its cover in the long picture. */
function makeMachine(game, at, isFront, isNew, letters, colours) {
  const cover = make("canvas", { class: "cover", "aria-hidden": "true" });
  const live = make("canvas", { class: "live", "aria-hidden": "true" });
  const best = make("span", { class: "best" }, bestWords(game));
  const tops = make("span", { class: "tops" });
  const screen = make("span", { class: "screen" }, cover, live);
  const link = make("a", { class: "machine", href: `#${game.name}` },
    make("span", { class: "sign" }, make("span", { class: "arcade-aloud" }, `${game.title}. `), pixelWords(game.title, letters, isFront ? 13 : 11, true)),
    isNew && make("span", { class: "new" }, "New"),
    make("span", { class: "case" }, screen),
    make("span", { class: "deck" }),
    make("span", { class: "front" }, make("span", { class: "kind" }, game.kind), make("span", { class: "line" }, game.line), tops, best));
  paintLike(link, game, colours);
  return { game, at, link, screen, cover, live, best, tops };
}

/** Writes the best of today and of all time on every machine. */
function showTops(machines, all) {
  if (!all) return;
  for (const { game, tops } of machines) {
    const { today, ever } = all.games[game.name] ?? {};
    const row = (words, one) => make("span", {}, `${words} `, make("b", {}, one ? `${one.name} ${points(one.score)}` : "nobody yet"));
    tops.replaceChildren(row("Best today:", today), row("All time:", ever));
  }
}

/**
 * The machines take turns at playing by themselves, one at a time, along the row that is nearest to the middle of the
 * window. The one under the pointer or with the keyboard on it goes first. A button stops them all.
 */
function wakeMachines(machines, colours) {
  let isOn = !wantsCalm();
  let awake = null;
  let stop = () => {};
  let turn = 0;
  const sleep = () => {
    clearTimeout(turn);
    stop();
    awake?.live.classList.remove("is-awake");
    awake = null;
  };
  const wake = (machine) => {
    if (!isOn || !machine || hall.inert || document.hidden || Rest.is) return;
    if (machine !== awake) {
      sleep();
      awake = machine;
      stop = showDemo(machine.live, { game: machine.game, url: url(machine.game.name), colours });
    }
    clearTimeout(turn);
    turn = setTimeout(wakeNext, TURN);
  };
  /** The machines of the row in the middle, from left to right. */
  const row = () => {
    const far = machines.map(({ link }) => {
      const box = link.getBoundingClientRect();
      return Math.abs((box.top + box.bottom - innerHeight) / 2);
    });
    const least = Math.min(...far);
    return machines.filter((_, i) => far[i] < least + 2);
  };
  const wakeMiddle = () => {
    const all = row();
    if (!all.includes(awake)) wake(all[0]);
  };
  const wakeNext = () => {
    if (awake?.link.matches(":hover, :focus-visible")) return wake(awake);
    const all = row();
    wake(all[(all.indexOf(awake) + 1) % all.length]);
  };

  let waiting = 0;
  addEventListener("scroll", () => {
    clearTimeout(waiting);
    waiting = setTimeout(wakeMiddle, 250);
  }, { passive: true });
  document.addEventListener("visibilitychange", () => (document.hidden ? sleep() : wakeMiddle()));
  for (const machine of machines) {
    machine.link.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && wake(machine));
    machine.link.addEventListener("focus", () => machine.link.matches(":focus-visible") && wake(machine));
  }
  const name = () => (demos.textContent = isOn ? "Stop the demos" : "Start the demos");
  demos.hidden = false;
  demos.addEventListener("click", () => {
    isOn = !isOn;
    name();
    if (isOn) wakeMiddle();
    else sleep();
  });
  name();
  return { sleep, wakeMiddle };
}

/** Any game, but the ones far behind more often than the ones in front: they are seen less. */
function anyOf(order) {
  let left = Math.random() * (order.length * (order.length + 1)) / 2;
  return order.find((_, at) => (left -= at + 1) < 0) ?? order.at(-1);
}

/** Changes the page, and lets the screen of a machine grow into the screen of its game, or shrink back into it. */
function grow(from, change) {
  if (!document.startViewTransition || wantsCalm() || document.hidden) return void change();
  if (from) from.style.viewTransitionName = "screen";
  let to = null;
  const moving = document.startViewTransition(async () => {
    if (from) from.style.viewTransitionName = "";
    to = await change();
    if (to) to.style.viewTransitionName = "screen";
  });
  moving.ready.catch(() => {});
  moving.finished.finally(() => {
    if (to) to.style.viewTransitionName = "";
  });
}

async function begin() {
  const answer = await fetch("built/games.json");
  if (!answer.ok) throw new Error(`built/games.json answers ${answer.status}`);
  const { colours, letters, order: standard, games, kit } = await answer.json();
  if (kit) expectKit(url(kit));
  for (const one of document.querySelectorAll(".how-many")) one.textContent = games.length;
  const { order, isNew } = await whatOrder(standard);

  const front = order.slice(0, FRONT);
  const behind = order.slice(FRONT).sort((a, b) => isNew(b) - isNew(a));
  const machines = [...front, ...behind].map((name, i) => {
    const at = games.findIndex((game) => game.name === name);
    return makeMachine(games[at], at, i < FRONT, isNew(name), letters, colours);
  });
  const section = (words, name, all) => make("section", { class: name },
    make("h2", {}, make("span", { class: "arcade-aloud" }, words), pixelWords(words, letters)),
    make("ul", { class: "machines" }, ...all.map(({ link }) => make("li", {}, link))));
  main.replaceChildren(...[
    section("Most played now", "front-row", machines.slice(0, FRONT)),
    behind.length > 0 && section("More games", "back-rows", machines.slice(FRONT)),
  ].filter(Boolean));

  const covers = new Image();
  covers.src = "built/covers.png";
  covers.decode().then(() => machines.forEach(({ cover, at }) => paintCover(cover, covers, at)), () => {});
  const demo = wakeMachines(machines, colours);

  asked.then((all) => showTops(machines, all));
  const refresh = () => scores.all().then((all) => showTops(machines, all));
  setInterval(() => !document.hidden && !hall.inert && refresh(), 60_000);
  chance.hidden = false;
  chance.addEventListener("click", () => (location.hash = anyOf(order)));

  /** What covers the hall: a game or the story book, with `name`, `close` and whether it wants the key Escape. */
  let open = null;
  let isFromHall = false;
  Rest.onChange = () => {
    if (Rest.is) {
      demo.sleep();
      open?.rest?.();
    } else {
      open?.wake?.();
      demo.wakeMiddle();
    }
  };

  /** Goes back to the hall. Returns what the picture should shrink into. */
  const close = () => {
    const back = open.close();
    open = null;
    place.hidden = true;
    hall.inert = false;
    document.documentElement.classList.remove("has-table");
    document.title = title;
    demo.wakeMiddle();
    return back;
  };

  /** Puts something over the hall. */
  const cover = (words) => {
    open?.close();
    demo.sleep();
    place.hidden = false;
    hall.inert = true;
    document.documentElement.classList.add("has-table");
    document.title = `${words} | Blood Games`;
  };

  /** Opens a game. Returns its screen as soon as there is something to see on it. */
  const openTable = async ({ game, link, screen, best }) => {
    cover(game.title);
    plays.open(game.name);
    const table = openGame(place, {
      game, colours, letters, sounds, scores,
      url: url(game.name),
      storyUrl: `#stories/${game.name}`,
      kept: kept[game.name],
      onKeep: (reached) => {
        const all = keepIn(read(SAVED), game.name, reached);
        kept[game.name] = all[game.name];
        save(SAVED, all);
      },
      onBegin: () => plays.begin(game.name),
      onStay: () => plays.stay(game.name),
      onLeave: leave,
    });
    open = {
      get wantsEscape() {
        return table.wantsEscape;
      },
      canvas: table.canvas,
      rest: () => table.rest(),
      wake: () => table.wake(),
      close() {
        table.close();
        best.textContent = bestWords(game);
        refresh();
        link.scrollIntoView({ block: "nearest" });
        link.focus({ preventScroll: true });
        return screen;
      },
    };
    if (Rest.is) table.rest();
    await Promise.race([table.ready, new Promise((done) => setTimeout(done, 300))]);
    return table.canvas;
  };

  /** Opens the story book, at the story of one game or at the list of all. */
  const openBook = (game) => {
    cover(game ? `The story of ${game.title}` : "Story book");
    const book = openStories(place, { games: order.map((name) => games.find((one) => one.name === name)), game, kept, colours, letters, url, onLeave: leave });
    open = {
      wantsEscape: false,
      close() {
        book.close();
        document.querySelector("#stories").focus({ preventScroll: true });
      },
    };
  };

  /** Shows what the address says. */
  const show = () => {
    const [name, one] = location.hash.slice(1).split("/");
    const machine = machines.find(({ game }) => game.name === name);
    if (machine) grow(open ? null : machine.screen, () => openTable(machine));
    else if (name === "stories") grow(null, () => openBook(games.find((game) => game.name === one)));
    else if (open) grow(open.canvas, close);
    else demo.wakeMiddle();
  };

  /** Goes back in the history when the visitor came from the hall, so that the button "back" of the browser fits too. */
  const leave = () => {
    if (isFromHall) {
      history.back();
    } else {
      history.replaceState(null, "", location.pathname + location.search);
      show();
    }
    isFromHall = false;
  };

  addEventListener("hashchange", () => {
    isFromHall = open === null;
    show();
  });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && open && !open.wantsEscape) leave();
  });
  show();
}

begin().catch((fault) => {
  console.error(fault);
  main.replaceChildren(make("p", { class: "note" }, "The games could not be loaded. Is there a connection to the internet?"));
});
