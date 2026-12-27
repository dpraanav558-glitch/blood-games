// The page of blood-games: a hall full of machines, and the table of the game that is open. The address says which one,
// such as #source, so a game can be sent to somebody.

import { make, openGame, paintLike, pixelWords, points, showDemo, Sounds, wantsCalm } from "./arcade.js";
import { Scores } from "./scores.js";

const SAVED = "blood-games";
const COVER = { wide: 96, high: 72 };
/** A machine plays for so many milliseconds before the next one takes over. */
const TURN = 12_000;

const hall = document.querySelector("#hall");
const place = document.querySelector("#table");
const list = document.querySelector("#games");
const demos = document.querySelector("#demos");
const chance = document.querySelector("#chance");
const title = document.title;
const sounds = new Sounds();
const scores = new Scores();

/** What the visitor has reached in each game stays in this browser: the best score, the furthest level, and whether the
    music is on. Without a place to save it, it lasts as long as the page. */
const kept = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED));
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
})();

function keep(name, reached) {
  kept[name] = reached;
  try {
    localStorage.setItem(SAVED, JSON.stringify(kept));
  } catch {
    // Nothing can be saved here.
  }
}

const url = (name) => `built/${name}.wasm`;
const bestWords = ({ name, level }) => {
  const { best = 0, level: furthest = 1 } = kept[name] ?? {};
  if (!best) return "";
  return `Your best: ${points(best)}${furthest > 1 ? `, ${level.toLowerCase()} ${furthest}` : ""}`;
};

/** Paints the cover of a game, a piece of the long picture with all covers. */
function paintCover(canvas, covers, at) {
  const zoom = Math.min(Math.ceil((canvas.clientWidth * devicePixelRatio) / COVER.wide), 6) || 3;
  canvas.width = COVER.wide * zoom;
  canvas.height = COVER.high * zoom;
  const brush = canvas.getContext("2d", { alpha: false });
  brush.imageSmoothingEnabled = false;
  brush.drawImage(covers, 0, at * COVER.high, COVER.wide, COVER.high, 0, 0, canvas.width, canvas.height);
}

function makeMachine(game, letters, colours) {
  const cover = make("canvas", { class: "cover", "aria-hidden": "true" });
  const live = make("canvas", { class: "live", "aria-hidden": "true" });
  const best = make("span", { class: "best" }, bestWords(game));
  const tops = make("span", { class: "tops" });
  const screen = make("span", { class: "screen" }, cover, live);
  const link = make("a", { class: "machine", href: `#${game.name}` },
    make("span", { class: "sign" }, make("span", { class: "arcade-aloud" }, `${game.title}. `), pixelWords(game.title, letters, 13, true)),
    make("span", { class: "case" }, screen),
    make("span", { class: "deck" }),
    make("span", { class: "front" }, make("span", { class: "kind" }, game.kind), make("span", { class: "line" }, game.line), tops, best));
  paintLike(link, game, colours);
  return { game, link, screen, cover, live, best, tops };
}

/** Writes the best of today and of all time on every machine. */
async function showTops(machines) {
  const all = await scores.all();
  if (!all) return;
  for (const { game, tops } of machines) {
    const { today, ever } = all[game.name] ?? {};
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
    if (!isOn || !machine || hall.inert || document.hidden) return;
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
  const { colours, letters, games } = await answer.json();
  const machines = games.map((game) => makeMachine(game, letters, colours));
  list.replaceChildren(...machines.map(({ link }) => make("li", {}, link)));

  const covers = new Image();
  covers.src = "built/covers.png";
  covers.decode().then(() => machines.forEach(({ cover }, at) => paintCover(cover, covers, at)), () => {});
  const demo = wakeMachines(machines, colours);

  showTops(machines);
  setInterval(() => !document.hidden && !hall.inert && showTops(machines), 60_000);
  chance.hidden = false;
  chance.addEventListener("click", () => (location.hash = games[Math.floor(Math.random() * games.length)].name));

  let table = null;
  let isFromHall = false;

  /** Goes back to the hall. Returns the screen of the machine. */
  const close = () => {
    const { game, link, screen, best } = machines.find((one) => one.game === table.game);
    table.close();
    table = null;
    place.hidden = true;
    hall.inert = false;
    document.documentElement.classList.remove("has-table");
    document.title = title;
    best.textContent = bestWords(game);
    showTops(machines);
    link.scrollIntoView({ block: "nearest" });
    link.focus({ preventScroll: true });
    demo.wakeMiddle();
    return screen;
  };

  /** Opens a game. Returns its screen as soon as there is something to see on it. */
  const open = async ({ game }) => {
    table?.close();
    demo.sleep();
    place.hidden = false;
    hall.inert = true;
    document.documentElement.classList.add("has-table");
    document.title = `${game.title} | Blood Games`;
    table = openGame(place, {
      game, colours, letters, sounds, scores,
      url: url(game.name),
      kept: kept[game.name],
      onKeep: (reached) => keep(game.name, reached),
      onLeave: leave,
    });
    const { canvas, ready } = table;
    await Promise.race([ready, new Promise((done) => setTimeout(done, 300))]);
    return canvas;
  };

  /** Shows what the address says. */
  const show = () => {
    const machine = machines.find(({ game }) => game.name === location.hash.slice(1));
    if (machine) grow(table ? null : machine.screen, () => open(machine));
    else if (table) grow(table.canvas, close);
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
    isFromHall = table === null;
    show();
  });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && table && !table.isPlaying) leave();
  });
  show();
}

begin().catch((fault) => {
  console.error(fault);
  list.replaceChildren(make("li", { class: "note" }, "The games could not be loaded. Is there a connection to the internet?"));
});
