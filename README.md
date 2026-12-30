# Blood Games

[![Pictures of all twenty games around the words Blood Games](built/share.png)](https://blood-games.pranavdhabale.workers.dev/)

**Play them here: [blood-games.pranavdhabale.workers.dev](https://blood-games.pranavdhabale.workers.dev/)**

Twenty small arcade games for the browser. Each one is another kind of game, with its own story, its own way of drawing, its own music and a hundred levels. They work with the keyboard, the mouse and a finger, on a computer and on a phone.

They are written in [Blood](https://github.com/anomalyco/blood), a young programming language. There is no blood in them.

| | |
|---|---|
| Games | 20 |
| Levels | 2,000. A robot has to win every one of them before a game comes in |
| Size | One WebAssembly file of 50 to 90 kilobytes for each game. All of them together are 490 KB when they are packed |
| Pictures and music | Made in code. There is no picture file and no sound file in any game |
| High scores | The best of today and of all time in every game, with names. The server plays each record again before it counts |
| What is sent away | Without a name, nothing. With one, your name, your score and the keys of that game |

I'm [Pranav Dhabale](https://pranavdhabale.vercel.app), a research analyst in Mumbai. I decide which games there are and how they should feel, and I test them. AI coding agents write most of the code.

## The games

| | Kind | What you do |
|---|---|---|
| [**Down to the Source**](https://blood-games.pranavdhabale.workers.dev/#source) | Dungeon | Follow a number down through an archive to the page it came from. |
| [**Sea Face Taxi**](https://blood-games.pranavdhabale.workers.dev/#taxi) | Road racer | Drive people home along the bay, as fast and as gently as you can. |
| [**Four Birds**](https://blood-games.pranavdhabale.workers.dev/#birds) | Memory | Listen to the birds on the wire, and answer them in the same order. |
| [**Soft Landing**](https://blood-games.pranavdhabale.workers.dev/#landing) | Lander | Bring a box to every flat place, and come down like a feather. |
| [**Flower Market**](https://blood-games.pranavdhabale.workers.dev/#flowers) | Bubble shooter | Toss flowers onto hanging garlands and fill each customer's order. |
| [**Candle and Keys**](https://blood-games.pranavdhabale.workers.dev/#candle) | 3D maze | Find the keys, open the doors and reach the stairs before it is dark. |
| [**Three Overs**](https://blood-games.pranavdhabale.workers.dev/#overs) | Sport | Read the field, time your swing, and chase the runs in three overs. |
| [**Window by Window**](https://blood-games.pranavdhabale.workers.dev/#windows) | Bat and ball | Bounce a firefly off a leaf and light a dark street, window by window. |
| [**Cutting Chai**](https://blood-games.pranavdhabale.workers.dev/#chai) | Serving game | Carry six glasses of tea through a busy yard, and bring the empties back. |
| [**Month End**](https://blood-games.pranavdhabale.workers.dev/#month) | Rows of invaders | Stamp alternating debits and credits before the pile reaches your desk. |
| [**Ledge by Ledge**](https://blood-games.pranavdhabale.workers.dev/#ledges) | Jump up | Hop up a folded paper mountain to reach the best grass at the top. |
| [**Slow Local**](https://blood-games.pranavdhabale.workers.dev/#train) | Train driving | Stop a long local train right at its board along a sunlit coastal line. |
| [**Mole and Metal**](https://blood-games.pranavdhabale.workers.dev/#mole) | Digging | Dig up the metals for a radio, and be home before the sun goes down. |
| [**Up the Scale**](https://blood-games.pranavdhabale.workers.dev/#scale) | Cave flyer | Sing through the windows of a palace, from the first note to the last. |
| [**Root to Root**](https://blood-games.pranavdhabale.workers.dev/#roots) | Rope swinging | Swing from root to root through an old banyan, and let go just in time. |
| [**One More Book**](https://blood-games.pranavdhabale.workers.dev/#books) | Stacking | Stack one book on the next, up through a hundred storeys to the moon. |
| [**Down to Primes**](https://blood-games.pranavdhabale.workers.dev/#primes) | Rock shooter | Fly a paper plane, break the numbers into factors, and collect the primes. |
| [**Fill the Cloth**](https://blood-games.pranavdhabale.workers.dev/#cloth) | Area filling | Print a cotton cloth with a wooden block, around five golden knots. |
| [**Lunch by One**](https://blood-games.pranavdhabale.workers.dev/#lunch) | Maze delivery | Ride home-cooked lunch to the right doors while it is still hot. |
| [**Pin to Pin**](https://blood-games.pranavdhabale.workers.dev/#pins) | Growing line | Lead a red thread from pin to pin, and see what somebody has taken. |

Every eighth level brings something new. Each game begins at any level that you have reached, and its music has a switch of its own: the button on top, or the key M.

## Where a high score comes from

A list of high scores on a website usually believes what the page tells it, so anybody can send a score that never happened. This one asks for proof.

A game here is made of whole numbers only. The same start with the same keys gives the same game on every computer, to the last point. So the page keeps two things while you play: the number that the game began with, and which keys were down at each of its 60 steps in a second. When your score is good enough for a list, both are sent, and the server plays your whole game again. Only when it ends at the same step with the same score does your name go on the list.

The names have up to ten letters and numbers, as on an old machine, and rude ones are refused. The day begins at midnight in India. The server keeps the name, the score, the level and the day, and nothing about your computer.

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

## What is where

| Folder | What is in it |
|---|---|
| `kit` | What the games share: drawing, letters, light, sparks, random numbers, buttons, sounds, levels and music |
| `games` | The games, one folder for each |
| `built` | The finished files. They are kept here, so nobody needs Blood to use them |
| `page` | The arcade itself: the hall with the machines, and the player for a game |
| `server` | The high scores: it plays every record again before it counts |
| `tools` | Builds the games, plays them to look for faults, and makes pictures of them |

## Build and test

You need Blood 0.0.24, and clang 16 or later with `wasm-ld`. For the second line you need [Node](https://nodejs.org).

```
tools/build.sh
node tools/play.mjs NAME
```

The first line checks, tests and builds all games. The second one plays a finished file: the robot plays, nobody plays, somebody presses everything at once, and a finger goes around the picture. The robot also has to win every one of the hundred levels, and the music is checked for wrong notes. It stops at a fault, such as a game that goes on after its end, and it leaves a sheet of pictures in `out`.

```
node tools/crowd.mjs NAME
```

This one says whether a game is fair. A crowd of 300 simulated players from 18 to 65 years plays it: beginners, average and good ones, who see things with the delay of real people, press too early or too late, take a wrong button, and get better with practice. Then it compares how many win each level, or how long a run takes, with the goal for this type of game, and says in plain words what to change. `--quick` takes 60 players, `--trace 40` tells how some of them lost level 40, and `--all` prints one line for each game. Who the players are, and which studies their numbers come from, is in `tools/people.mjs`, and what counts as fair in `tools/fair.mjs`. The players know what to do, as the robot does, so for real people a game is a little harder than for them. `node --test tools/crowd.test.mjs` tests the check itself.

## Put it online

There is nothing to build for the page. Any host for plain files can serve this folder as it is, and then everything works except for the high scores.

With the high scores it runs on Cloudflare Workers, also on the free plan. Connect the repository there, and every push to `main` goes online by itself. The settings are in `wrangler.jsonc`, the rules for safety in `_headers`, and what visitors don't need in `.assetsignore`. To take a name off the lists, add it to `server/hidden.js` and push.

```
node --import ./tools/scores/hook.mjs tools/scores/test.mjs
```

This tests the score server without Cloudflare: a clumsy robot plays every game, and made-up scores must be refused.

## Add a game

Make a folder in `games` with these files:

| File | What is in it |
|---|---|
| `package.blood` | The name of the game, and that it uses the kit |
| `NAME.blood` | The rules: `g_size`, `g_new`, `g_step` and `g_robot` |
| `NAME_art.blood` | What it looks like: `g_paint` and the small pictures |
| `NAME_music.blood` | What it sounds like: `g_music` and the tunes |
| `NAME_tests.blood` | What must be true whatever the seed, such as that every level can be won |
| `about.json` | Its title, its story, its help, the names of its buttons, the word for a level, the instruments of its music, its three colours, of which one lights the room around the screen, and the moment for its cover |

`games/source` is a good one to learn from. Then `node tools/list.mjs` puts it into the list for the page.

## Rules for a game

- A hundred levels at least, each harder than the last, with something new every eighth level.
- Whole numbers decide the game, so that it is the same on every computer.
- Nobody loses in the first ten seconds.
- Nothing depends on sound alone or on telling two colours apart.
- After the end, the next game starts with one press.
- With `calm`, nothing shakes, flashes or slides across the whole picture.

## Licence

[MIT](LICENSE). Use the games and the toolbox as you like, and keep the note about where they come from.
