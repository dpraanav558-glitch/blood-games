# Blood games

Small arcade games for the browser. Each one is a single WebAssembly file of a few kilobytes, smaller than most pictures on a website. They are made for the computer in [my portfolio](https://pranavdhabale.vercel.app), and they also work on their own.

They are written in [Blood](https://github.com/anomalyco/blood), a young programming language. I decide which games there are and how they should feel, and I test them. AI coding agents write most of the code.

## How a game works

A game knows nothing about the page around it, and asks it for nothing. The page keeps the memory of the game, says which buttons are down, and gets a picture back, 60 times a second. Everything else belongs to the page: the title, the help, the sounds, the best score and the pause.

Every file offers the same six functions:

| Function | What it does |
|---|---|
| `g_size()` | How many bytes of memory a game needs |
| `g_new(game, seed, wish)` | Starts a game. The same seed always gives the same game. `wish` is 1 for visitors who want less movement, plus 256 times the level to begin with |
| `g_step(game, buttons, x, y)` | One step of 1/60 of a second. `x` and `y` are where the mouse or the finger is |
| `g_paint(game, picture, bytes)` | Paints the picture. It never changes the game, so a slow computer can leave a picture out |
| `g_music(game, beat)` | Which notes begin at a sixteenth: one byte each for the tune, the second voice, the bass and the drum. The page makes the tones, and has the switch that turns them off |
| `g_robot(game)` | What a careful player would press now. The page uses it to show a game before somebody starts it, and the tests use it to see that a game can be played |

**The picture** is 192 by 144 dots, with one letter for each dot. The letter is the colour, so a small picture in the code looks like what it shows. This one is a lamp:

```
const LAMP: str = """
    ..yyyy..
    .yzzzzy.
    yzwwwwzy
    yzwwwwzy
    .yzzzzy.
    ..yyyy..
    ..uuuu..
    .utttttu
    """
```

A dot lets the ground show through. There are 52 colours, one for each small and each capital letter, in [`colours.json`](colours.json). The small ones come from the room in my portfolio, and the capitals are the loud ones of old arcade screens.

**The levels.** Every game has a hundred of them, each harder than the one before, and every eighth one brings something new. In each game one function, `plan(level)`, turns the number of the level into everything that makes it hard. The tests check that it rises, and the robot has to win all hundred.

**The first words of the memory** are the same in every game: the score, the level, whether it is over, and which sounds to play now. They are in [`kit/head.blood`](kit/head.blood).

## The games

| | |
|---|---|
| **Down to the Source** | A dungeon. Somebody wrote down a number. Follow it down through a hundred floors of an archive, from copy to copy, to the page it came from. A lamp, a blotter, and ink that moves in the dark |

More are on the way.

## What is where

| Folder | What is in it |
|---|---|
| `kit` | What the games share: drawing, letters, light, sparks, random numbers, buttons, sounds, levels and music |
| `games` | The games, one folder for each |
| `built` | The finished files. They are kept here, so nobody needs Blood to use them |
| `page` | The arcade itself: the hall with the machines, and the player for a game |
| `tools` | Builds the games, plays them to look for faults, and makes pictures of them |

## Build and test

You need Blood 0.0.24, and clang 16 or later with `wasm-ld`. For the second line you need [Node](https://nodejs.org).

```
tools/build.sh
node tools/play.mjs NAME
```

The first line checks, tests and builds all games. The second one plays a finished file: the robot plays, nobody plays, somebody presses everything at once, and a finger goes around the picture. The robot also has to win every one of the hundred levels, and the music is checked for wrong notes. It stops at a fault, such as a game that goes on after its end, and it leaves a sheet of pictures in `out`.

## Add a game

Make a folder in `games` with these files:

| File | What is in it |
|---|---|
| `package.blood` | The name of the game, and that it uses the kit |
| `NAME.blood` | The rules: `g_size`, `g_new`, `g_step` and `g_robot` |
| `NAME_art.blood` | What it looks like: `g_paint` and the small pictures |
| `NAME_music.blood` | What it sounds like: `g_music` and the tunes |
| `NAME_tests.blood` | What must be true whatever the seed, such as that every level can be won |
| `about.json` | Its title, its story, its help, the names of its buttons, the word for a level, the instruments of its music, the colours of its machine, and the moment for its cover |

`games/source` is a good one to learn from. Then `node tools/list.mjs` puts it into the list for the page.

## Rules for a game

- A hundred levels at least, each harder than the last, with something new every eighth level.
- Whole numbers decide the game, so that it is the same on every computer.
- Nobody loses in the first ten seconds.
- Nothing depends on sound alone or on telling two colours apart.
- After the end, the next game starts with one press.
- With `calm`, nothing shakes, flashes or slides across the whole picture.
