// The story book. Every game tells a story in five moments, and they open while somebody plays. Here all games stand with
// their places and people. What this visitor has seen can be seen again, and the rest says when it opens.

import { Machine, make, paintLike, pixelWords, points, showScene } from "./arcade.js";

const openOf = (game, kept) => Math.min(kept[game.name]?.seen ?? 0, game.moments?.length ?? 0);

/** When a moment opens that was not seen yet. `at` is a score in a run, and a level in a game with levels. */
function hintOf(game, i, { best = 0, level = 1, seen = 0 } = {}) {
  const { at } = game.moments[i];
  if (i === 0) return "Opens with your first game";
  const isRun = game.mode === "run";
  // One moment opens after each run, so somebody very good can be ahead of the story.
  if (i === seen && (isRun ? best : level) >= at) return "Opens with your next game";
  return isRun ? `Opens at ${points(at)} points` : `Opens at ${(game.level || "level").toLowerCase()} ${points(at)}`;
}

/**
 * Puts the book into `place`: the story of `game`, or the list of all games when there is none. `kept` is what the visitor
 * has reached in each game, and `url(name)` the file of a game. `onLeave` goes back to the hall. Returns `{ close }`.
 */
export function openStories(place, { games, game, kept, colours, letters, url, onLeave }) {
  const book = { games, kept, colours, letters, url, onLeave, stops: new Set(), machines: new Map() };
  const root = game ? makeStory(book, game) : makeList(book);
  place.replaceChildren(root);
  root.querySelector(".book-back").focus({ preventScroll: true });
  return {
    close() {
      for (const stop of book.stops) stop();
      root.remove();
    },
  };
}

const back = ({ onLeave }) => make("button", { type: "button", class: "book-button book-back", onclick: () => onLeave() }, "All games");
const heading = (tag, words, letters, most) =>
  make(tag, {}, make("span", { class: "arcade-aloud" }, words), pixelWords(words, letters, most));

/** The one loaded game that paints all pictures of a story. A picture is taken from it at once, so they can share it. */
function machineOf({ machines, url }, { name }) {
  if (!machines.has(name)) {
    const loading = Machine.load(url(name));
    loading.catch(() => machines.delete(name));
    machines.set(name, loading);
  }
  return machines.get(name);
}

/** A picture of a moment that stands still. It is painted when it comes into sight, because each one needs its game. */
function makeStill(book, game, number) {
  const { colours, stops } = book;
  const canvas = make("canvas", { class: "book-still", "aria-hidden": "true" });
  let stop = () => {};
  const watch = new IntersectionObserver(([one]) => {
    if (!one.isIntersecting) return;
    watch.disconnect();
    stop = showScene(canvas, { machine: machineOf(book, game), colours, number, isStill: true, onFault: () => {} });
  }, { rootMargin: "200px" });
  watch.observe(canvas);
  stops.add(() => {
    watch.disconnect();
    stop();
  });
  return canvas;
}

/** All games, each with its place and a row of five pictures. */
function makeList(book) {
  const { games, kept, letters, colours } = book;
  const all = games.reduce((sum, game) => sum + (game.moments?.length ?? 0), 0);
  const seen = games.reduce((sum, game) => sum + openOf(game, kept), 0);
  const rows = games.map((game) => {
    const link = make("a", { class: "book-story", href: `#stories/${game.name}` },
      make("span", { class: "book-name" }, make("span", { class: "arcade-aloud" }, game.title), pixelWords(game.title, letters)),
      make("span", { class: "book-place" }, game.place ?? game.kind),
      game.moments
        ? make("span", { class: "book-row" }, make("span", { class: "arcade-aloud" }, `${openOf(game, kept)} of ${game.moments.length} moments seen`),
          ...game.moments.map((_, i) => (i < openOf(game, kept) ? makeStill(book, game, i + 1) : make("span", { class: "book-shut", "aria-hidden": "true" }))))
        : make("span", { class: "book-line" }, game.story));
    paintLike(link, game, colours);
    return make("li", {}, link);
  });
  return make("section", { class: "book", "aria-label": "Story book" },
    make("header", { class: "book-top" }, back(book)),
    make("div", { class: "book-intro" },
      heading("h2", "Story book", letters),
      make("p", {}, "Every game tells a small story in five moments, and they open while you play."),
      all > 0 && make("p", { class: "book-count" }, `You have seen ${seen} of ${all}.`)),
    make("ul", { class: "book-list" }, ...rows));
}

/** The story of one game: a big picture, its words, and the five moments beside it. */
function makeStory(book, game) {
  const { kept, colours, letters, stops } = book;
  const seen = openOf(game, kept);
  const moments = game.moments ?? [];
  const picture = make("canvas", { class: "book-picture", role: "img", "aria-label": "" });
  const words = make("div", { class: "book-words", "aria-live": "polite" });
  const next = make("button", { type: "button", class: "book-button", onclick: () => choose(at + 1) }, "Next moment");
  let at = 0;
  let stop = () => {};
  stops.add(() => stop());

  const show = (number) => {
    at = number;
    const { title, lines } = moments[number - 1];
    stop();
    stop = showScene(picture, { machine: machineOf(book, game), colours, number, onFault: (fault) => {
      console.error(fault);
      words.append(make("p", {}, "This picture could not be loaded."));
    } });
    picture.setAttribute("aria-label", `A picture of the story: ${title}`);
    words.replaceChildren(make("h3", {}, title), ...lines.map((line) => make("p", {}, line)));
    next.hidden = number >= seen;
    root.querySelectorAll(".book-moment").forEach((one, i) => one.setAttribute("aria-current", String(i + 1 === number)));
  };

  /** On a phone the list stands below the picture. */
  const choose = (number) => {
    show(number);
    picture.scrollIntoView({ block: "nearest" });
  };

  const list = moments.map((moment, i) => make("li", {}, i < seen
    ? make("button", { type: "button", class: "book-moment", onclick: () => choose(i + 1) }, makeStill(book, game, i + 1), make("span", {}, moment.title))
    : make("div", { class: "book-moment is-shut" }, make("span", { class: "book-shut", "aria-hidden": "true" }), make("span", {}, hintOf(game, i, kept[game.name])))));

  const root = make("section", { class: "book is-story", "aria-label": `The story of ${game.title}` },
    make("header", { class: "book-top" }, back(book), make("a", { class: "book-button", href: "#stories" }, "All stories")),
    make("div", { class: "book-open" },
      make("div", { class: "book-head" }, heading("h2", game.title, letters, 14), game.place && make("p", { class: "book-place" }, game.place)),
      make("div", { class: "book-stage" },
        seen ? picture : make("div", { class: "book-picture book-shut" }),
        seen ? words : make("div", { class: "book-words" }, make("p", {}, moments.length ? "Play this game once, and its story begins." : game.story)),
        seen > 1 && next),
      make("div", { class: "book-side" },
        game.people && make("ul", { class: "book-people" }, ...game.people.map(({ name, who }) => make("li", {}, make("b", {}, name), ` ${who}`))),
        make("ol", { class: "book-moments" }, ...list),
        make("a", { class: "book-button book-play", href: `#${game.name}` }, seen && seen < moments.length ? "Play on" : "Play"))));
  paintLike(root, game, colours);
  // The picture needs its size first.
  if (seen) requestAnimationFrame(() => root.isConnected && show(1));
  return root;
}
