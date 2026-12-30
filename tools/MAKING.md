# How a game is made

This is for everybody who builds or changes a game here. The README says what the project is. `kit/` is the toolbox: read
all of it before you begin, it is short.

## What every game has to be

1. **A story that the playing tells.** Every game has people who want something small and clear, five moments, and a turn
   that changes what the playing means. The turn is something the player does, not something the player reads.
2. **Understood in ten seconds.** Somebody who has never seen it knows what to do from the picture alone.
3. **Fair.** It passes `tools/crowd.mjs`: no wall, no flat stretch, no jumps.
4. **Alive.** Things breathe, swing, blink and answer. Every action has a picture and a sound within a tenth of a second.
5. **From here.** Every game stands in a real place in India. Get the details right: signs, clothes, light, food, weather.
   All words are English; names, places and signs on shops are Indian.

## The picture

- The picture has 384 by 288 dots. The rules work on a grid of 192 by 144 (`kit.WIDE`, `kit.HIGH`), and so does the pointer.
  A place in the rules times two is its place in the picture. Keep it that way: the robots and the records depend on it.
- It should look like a good arcade game of the early 1990s: hard square dots, a fixed set of colours, round shapes with
  light from the upper left, dark edges around figures, three layers of depth that move at different speeds, six to eight
  steps in a movement. No blur, no flat boxes where a thing should be round, no empty one-colour grounds.
- Each game has an art style of its own, and keeps the idea of its old one if it had one (a matchbox label, a railway
  poster, block print). 16-bit says how much detail there is, not that everything looks the same.
- **Colours:** 52 letters (`colours.json`) and twelve hues with eight shades: `kit.tone(kit.GOLD, 5)`. Pick a small set for a
  game. Put light things on dark grounds or dark things on light ones, so that everybody can see them.
- **People:** `kit.person` draws a figure from its bones in any pose, `kit.portrait` a big face. Make one `Look` for each
  person in the story and use it everywhere. Hold things in their hands with the `Bones` that `person` returns. 60 to 90
  dots is a good height for a hero.
- **Things:** `kit.limb`, `kit.egg`, `kit.ball`, `kit.shape_of`, `kit.sky`, `kit.grain`, `kit.shadow`, `kit.shine`. Or draw
  letters in half the size and let `kit.double` smooth them.
- **Backdrops:** `tools/PLACES.md` lists more than a hundred backdrops and things of India that the kit can paint: skies,
  houses, trains, taxis, trees, rooms, lamps. Use them, and add what your place needs to your own game. They cost time: a
  whole backdrop about 1 ms.
- **Words in the picture:** `kit.text` (14 dots high) and `kit.tiny` (10 dots high). Nothing smaller, a phone shows one dot as
  one point. Few words.
- The score, the best score and the help are written by the page. In the picture you show what is needed to play.
- With `head.calm` nothing shakes, flashes or slides across the whole picture.

## The seven functions

`g_size`, `g_new`, `g_step`, `g_paint`, `g_music`, `g_robot` as in the README, and one more:

```
@export("g_scene") pub fn g_scene(number: u32, time: u32, calm: u32, mut pic: [u8])
```

It paints moment `number` (1 to 5) of the story, `time` steps after it began. It knows nothing about a running game. The page
stops the game, shows the scene, writes its two lines below the picture and goes on after one press. So a scene is a picture
with a little movement and no words of the story in it. It must paint every dot, and look the same whatever was there before.
The story book shows it small too, as it is after 90 steps with `calm`. Fill the whole picture. Show who it is about: faces, hands, one thing
that matters. Every one of the five has another view: near, far, over a shoulder, from above.

## story.json

```
{
  "place": "Marine Drive, Mumbai",
  "people": [{ "name": "Salim", "who": "drives a black-and-yellow taxi and curses the last bus" }],
  "moments": [
    { "at": 0, "title": "The last bus", "lines": ["The last bus has gone.", "The whole bay wants to go home."] },
    ... five of them ...
  ],
  "means": "One sentence: what the playing means before and after the turn.",
  "later": { "camera": "...", "size": "...", "touch": "what a player could walk up to in a 3D version" }
}
```

- A line has at most 90 letters, a title at most 28. Plain words. Show, do not explain: the last moment never says what it
  means. No long dashes.
- `at` is when a moment opens. In a score run it is a score: 0 for the first, and then about what a typical player reaches in
  the 2nd, 5th, 10th and 20th run. In a level game it is a level: 1, 9, 17, 29 and 41.
- The first moment comes before the very first game. In a level game the others come when `head.level` reaches them, in the
  middle of the playing: so let the level go up at a quiet place. In a run one moment comes after the game is over, when the
  best score has reached it.
- `place` has at most 60 letters, a name 32, and `who` 120. `who` goes on after the name, as in "Salim drives a taxi", without
  a dot.
- `means` and `later` stay here. The page never shows them.

## about.json

As before, with these:

- `"mode"`: `"run"` or `"levels"`.
- `"type"`: `"react"`, `"timing"`, `"plan"`, `"explore"` or `"think"`. The simulated players follow it.
- `"level"`: the word for a level. In a run it is `""`, and the picture shows no level number.
- `"cover"`: `[seed, steps, left, top]`, a piece of 96 by 72 steps of the grid. That is 192 by 144 dots of the picture.
- `"music"`: the tempo, and an instrument for `lead`, `second` and `bass`. The old machines: square, pulse, thin, triangle,
  saw, soft, pluck, bell, flute, organ, string. From here: sitar, santoor, harmonium, shehnai, sarangi, bansuri, and tanpura
  for a drone, with long notes. Drums in `kit.drum`: k s h t c p, on the tabla n (na), g (ge) and i (tin), on the dhol d (low)
  and D (high), and m for the manjira.

## A run and a level game

- **A run** always begins at the beginning (`head.level` is 1) and has no levels. Inside, `head.level` still counts stages from
  1 to 100 for the difficulty, but nothing in the picture says so. It gets harder smoothly with time. About every 30 to 40
  seconds something new or surprising happens. The turn of the story happens in the playing of every long run.
- **A level game** has a hundred levels, each a new place or puzzle, and something new every eighth. The story takes the
  levels 1 to 40: its turn changes the rules at level 29 at the latest. After level 40 the playing is free.

## Fair

`plan(level)` turns a level into everything that makes it hard, in one place. `node tools/crowd.mjs NAME` lets hundreds of
simulated players play and says where they fall out. Change the numbers until it finds no fault. The goals:

| Type | Level games: wins at level 1, 20, 40, 100 | Runs: typical length |
| --- | --- | --- |
| react, timing, plan | 95, 65, 50, 25 in a hundred | 3 minutes (plan: 5) |
| explore | 95, 75, 60, 40 | |
| think | 98, 85, 70, 50 | 4 minutes |

- Nobody loses in the first ten seconds, and nine of ten beginners play for a whole minute.
- The first level teaches by playing. A new idea first comes alone, in an easy level.
- `head.help` is 1 when the page gives a hand after three losses: then give one life more and about a fifth more time.
- The robot (`g_robot`) wins every level and never gets stuck: it is also what visitors see in the hall. If nothing has
  happened for some seconds, it has to try something else.

## Checks

```
export PATH="$HOME/.blood/bin:$PATH" BLOOD_CPU=generic
bash tools/build.sh NAME          check, lint, test, build
node tools/play.mjs NAME --quick  faults, and a sheet of pictures in out/NAME.png
node tools/play.mjs NAME --scenes the five moments in out/NAME-scenes.png
node tools/crowd.mjs NAME         whether it is fair
```

- **Look at your pictures**, often, and at full size: `node tools/play.mjs NAME --at 7:900` makes one big picture. Ask of each
  one: would I believe that this is a finished game from 1993?
- A step and its picture together take at most 2.5 ms here, a file has at most 180,000 bytes, and a game needs at most
  1,000,000 bytes of memory.
- `node tools/list.mjs` puts everything into the list for the page and the server. `node tools/serve.mjs` shows the page with
  working high scores.
- Whole numbers decide everything. `g_paint` and `g_scene` never change anything.

## Traps

- `kit.WIDE` is the grid, not the picture. In `g_paint` the picture ends at 384 and 288.
- Many small `kit.dot` calls are slow. Paint rows with `kit.fill` and `kit.clear`, and big grounds with `kit.sky`.
- `mut` belongs in the call too: `kit.fill(mut pic, ...)`.
- A `$` inside a text string starts an insertion. Do not use it as a letter of a small picture.
- Everything in this repository is written as by its owner. Do not name tools or assistants in code, comments or commits.
