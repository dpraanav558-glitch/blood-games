# Backdrops and things of India in the kit

Every function is `kit.NAME(mut pic, ...)`. Numbers are `i32` unless marked. `y` is the row on which a thing stands. `x` is its middle, but the left side for houses, walls, shops and boxes. `way` is 1 for right and -1 for left. `time` is in steps. Use the big picture of 384 by 288.

**Light (`air`), the last or second last argument:** `BY_DAY AT_DAWN AT_DUSK AT_NIGHT IN_RAIN IN_MIST FAR_DUSK FAR_NIGHT LONG_AGO` (brown photo) `BY_LAMP`. At dusk and at night, lamps and windows are lit by themselves. `kit.person` has no `air`: draw people last so that they stay bright, or put everything into a light with `wash`.

**Order:** sky, sun or moon, clouds, hills or skyline, sea, houses, ground, things, people, rain.

## places: light and tools
- `in_air(c: u8, air) -> u8`: a colour in a light
- `lit(hue, shade, air) -> u8`: a tone in a light
- `far_air(air) -> i32`: the same hour, far away
- `is_dark(air) -> bool`: whether lamps burn
- `wash(x, y, w, h, air)`: puts a painted box into another light; the letters a y z O Y stay
- `lamplight(x, y, r, flat)`: warm shine; `flat` 100 is round, 30 lies on the ground
- `bands(x, y, w, h, colours: [u8])`: soft change through many colours, very fast

## nature: sky and sea
- `dawn_sky(y, h)`, `noon_sky(y, h)`, `evening_sky(y, h)`: whole width; `y + h` is the horizon
- `night_sky(y, h, time)`: with stars and the glow of a town
- `monsoon_sky(y, h, time)`: rolling clouds
- `storm_sky(y, h, time)`: slate clouds, yellow light under them
- `stars(x, y, w, h, many, time)`: twinkling stars in a box
- `cloud(x, y, size, seed, air)`: one round cloud
- `clouds(y, h, many, air, time)`: drifting clouds
- `sun(x, y, r, air)`: with a shine; big and red at dusk
- `moon(x, y, r, phase)`: 1 is a sickle, 4 half, 8 full
- `rain(slant, strong, time)`: slant -8 to 8, strong 1 to 6
- `splashes(x, y, w, h, strong, time)`: drops on the ground
- `haze(y, h, c: u8)`: mist, thicker downwards
- `sea(y, h, air, time)`: moving waves from the horizon `y`
- `glitter(x, y, h, wide, c: u8, time)`: light on the water
- `surf(y, air, time)`: foam at a beach
- `beach(y, h, air)`: sand

## country: hills, trees, wind, animals
- `hills(y, h, far, seed, shift, air)`: one row; far 0 near, 1, 2 last
- `sahyadri(y, h, shift, air)`: three layers that move at different speeds
- `fields(y, h, shift, air)`: rice fields in perspective
- `boulders(x, y, size, seed, air)`: a pile as at Hampi
- `grass(x, y, w, high, air, time)`: bends in the wind
- `stepwell(x, y, w, h, size, air)`: triangles of stairs; `size` is the height of a level
- `tree(x, y, size, hue, seed, air)`: LEAF green, GOLD or RED in flower
- `mango_tree(x, y, size, air, time)`: with fruits
- `banyan(x, y, size, has_seat: bool, air, time)`: hanging roots, stone seat
- `palm(x, y, size, lean, air, time)`: sways; lean -20 to 20
- `bush(x, y, size, flowers, seed, air)`: `flowers` is a hue, or -1
- `paper_kite(x, y, size, hue, other, air, time)`: two hues, waving tail
- `kite_string(x0, y0, x1, y1, sag, air)`: from the kite to a hand
- `lighthouse(x, y, size, air, time)`: turning beam after dark
- `crow(x, y, size, way, air, time)`: sits and nods
- `crow_flying(x, y, size, way, air, time)`: `size` from wing to wing
- `flock(x, y, w, h, many, air, time)`: far birds
- `cat_sitting(x, y, size, way, hue, shade, air, time)`: GOLD 4 ginger, STONE 2 grey
- `cat_walking(x, y, size, way, hue, shade, phase, air)`: 256 is two steps
- `dog(x, y, size, way, hue, shade, phase, air)`: stands, or trots when `phase` changes
- `dog_asleep(x, y, size, way, hue, shade, air, time)`: breathes

## streets: houses (`size` is the height of one storey, unless said)
- `bricks(x, y, w, h, size, hue, shade, air)`: brick or stone wall; `size` is one course
- `plaster(x, y, w, h, hue, shade, seed, air)`: wall with rain streaks
- `tile_roof(x, y, w, h, in_by, air)`: (x, y) is the left end of the eave
- `window(x, y, w, h, kind, hue, shade, is_lit: bool, seed, air)`: kind `BARRED SHUTTERS PANES POINTED PORTHOLE`
- `door(x, y, w, h, hue, shade, is_open: bool, air)`: two leaves
- `railing(x, y, w, h, hue, shade, air)`: iron, or turned wood for WOOD
- `washing(x, y, w, h, seed, air, time)`: clothes on a line
- `chawl(x, y, size, bays, floors, hue, people, air, time)`: galleries; `people` of ten bays have a neighbour at the rail
- `wada(x, y, size, air)`: 3.5 storeys wide
- `wooden_house(x, y, size, hue, air)`: Khotachiwadi, about 2.5 storeys wide, and the outside stairs add one more on the right
- `smoke(x, y, size, air, time)`: rises and drifts to the right
- `mill(x, y, size, bays, is_running: bool, air, time)`: saw-tooth roof and chimney
- `deco_house(x, y, size, floors, hue, name: str, air)`: 5.5 storeys wide; the name shows from size 26
- `glass_tower(x, y, w, h, hue, seed, air)`: BLUE, SEA or NIGHT glass
- `stone_office(x, y, size, bays, has_clock: bool, air)`: Gothic, as in the Fort
- `clock(x, y, r, hour, minute, air)`: a dial
- `skyline(y, h, far, seed, shift, air)`: whole width; far 1 nearer, 2 last

## lanes: what stands in the street
- `street(y, h, shift, air)`: pavement, kerb, road
- `puddle(x, y, r, air)`: mirrors the sky
- `gas_lamp(x, y, size, air, time)`, `street_lamp(x, y, size, way, air)`: burn after dark; paint them after the wall behind
- `wires(x0, y0, x1, y1, sag, many, birds, air, time)`: with crows
- `wire_pole(x, y, size, air)`: electricity pole
- `awning(x, y, w, h, hue, air, time)`: striped cloth
- `sign_board(x, y, w, h, words: str, hue, shade, edge, air)`: words 14 dots high from h 20 on, 10 from h 13 on
- `shutter(x, y, w, h, hue, open, air)`: `y` is its foot; open 0 to 100
- `shop(x, y, w, h, words: str, hue, goods, open, air, time)`: goods `GROCER CLOTH SWEETS BOOKS POTS REPAIR`; h 80 fits a person of 60
- `tea_stall(x, y, size, words: str, air, time)`: a person is 3/4 of `size`
- `kettle(x, y, r, air)`, `tea_glass(x, y, size, air)`
- `flower_stall(x, y, size, air, time)`: baskets and garlands
- `garland(x0, y0, x1, y1, sag, r, hue, air, time)`: GOLD marigold, SAND jasmine, RED roses
- `light_string(x0, y0, x1, y1, sag, size, time)`: blinking lamps
- `balcony(x, y, w, h, hue, is_open: bool, air, time)`: `h` is the storey
- `water_tank(x, y, size, is_concrete: bool, air)`
- `rooftop(y, h, shift, air, time)`: a floor to stand on, with tanks and aerials
- `poster_wall(x, y, w, h, seed, air)`, `poster(x, y, w, h, seed, air)`: torn, no real films
- `marine_drive(y, air, time)`: the bay with its string of lamps, from `y` to the bottom; only the sky is yours
- `promenade(y, h, shift, air)`: wall and pavement from the side; paint the sea first; seat height is `y - 18`
- `platform_beyond(y, shift, air)`: the far platform. Order: sky, this, a train on about `y - 2`, then `platform`
- `platform(y, shift, air)`: roof, columns, floor, rails
- `indicator(x, y, place: str, hour, minute, wait, time)`: 118 by 44 dots, place up to 8 letters
- `station_board(x, y, w, name: str, air)`: yellow, on posts

## rides (`size` is the length, `turn` turns the wheels, 256 is once around)
- `wheel(x, y, r, turn, air)`: (x, y) is its middle
- `taxi(x, y, size, way, turn, is_free: bool, air)`: 20 to 220 dots
- `double_decker(x, y, size, way, turn, words: str, full, air)`: the words show from 110 dots on; `full` of ten seats are taken
- `rickshaw(x, y, size, way, turn, air)`
- `handcart(x, y, size, way, load, turn, air)`: load 0 none, 1 sacks, 2 crates, 3 cloth
- `bicycle(x, y, size, way, has_can: bool, turn, air)`: milk cans, or a basket
- `local_train(x, y, size, cars, way, full, turn, air, time)`: `x` is its left end, `size` the HEIGHT; a car is 3.5 times as long; way 0 has no driver's cab
- `fishing_boat(x, y, size, way, hue, has_sail: bool, air, time)`: floats on `y` and rocks

## rooms
- `room_wall(y, hue, shade, seed, air)`: whole width, from the top down to `y`
- `tiled_floor(y, h, size, hue, other, air)`, `wooden_floor(y, h, size, hue, shade, air)`: in perspective; `size` at the front
- `curtain(x, y, w, h, hue, shade, border, air, time)`: moves
- `room_window(x, y, w, h, outside, air, time)`: `outside` is the light out there
- `sunbeam(x, y, w, h, over, floor_y, time)`: light from that window onto the floor
- `desk(x, y, w, h, air)`, `chair(x, y, size, way, air)`, `cot(x, y, w, has_quilt: bool, air)`
- `bookshelf(x, y, w, h, rows, air)`, `books(x, y, w, h, seed, air)`: `x` is the left side
- `book_pile(x, y, w, many, seed, air)`
- `ceiling_fan(x, y, size, air, time)`: hangs from (x, y)
- `wall_clock(x, y, size, hour, minute, air, time)`: (x, y) is the middle of the dial
- `telephone(x, y, size, is_ringing: bool, air, time)`
- `radio(x, y, size, is_on: bool, air, time)`: notes rise when it is on
- `diya(x, y, size, air, time)`, `flame(x, y, h, time)`
- `lantern(x, y, size, is_on: bool, air, time)`: lights what is around it
- `brass_pot(x, y, size, air)`, `tiffin(x, y, size, boxes, hue, air)`: 2 to 5 boxes
- `wall_picture(x, y, w, h, who, has_garland: bool, air)`: `x`, `y` is the upper left corner; who 0 landscape, 1 old man, 2 younger
- `bulb(x, y, long, is_on: bool, time)`: hangs from (x, y)

## People

Figures and faces (kit/people.blood). `x`, `y` are the feet of a figure and the middle of a face.

- `looks(skin, hair, wear, top_hue, top_shade, low_hue, low_shade, signs)`: how somebody looks. New signs: `CHILD`, `NOSE_PIN`, `MANGALSUTRA`. A `LUNGI` in `SAND` 6 or 7 is a dhoti.
- `person(mut pic, x, y, high, look, pose, way)`: a figure `high` dots high; returns its `Bones`, to put things into its hands.
- `portrait(mut pic, x, y, r, look, mood, turn, time)`: a big face; `r` 40 to 70 fills a scene.
- `between(a, b, part)`: a pose on the way from one to another.

Poses:

- `standing(time)`: at ease, weight on one leg, breathing.
- `walking(phase, far)`: a step after the other.
- `running(phase)`: fast, leaning forward.
- `sitting()`: on a chair or a low wall.
- `holding(time)`: two hands in front of the chest, for a tray, a pot, a drum.
- `pointing(time)`: the near arm stretched out.
- `clapping(time)`: hands that meet and part.
- `pleading(time)`: hands together before the face, back bent.
- `cheering(time)`: arms up, and hops.
- `talking(time)`: a hand that helps the words.
- `carrying(phase)`: a walk with something heavy in both hands.
- `crouching()`: down on the heels.
- `climbing(phase)`: up a ladder, a wall or a rope.
- `falling(part)`: over backwards, `part` of 256.
- `bowing(part)`: a bow from the hips, `part` of 256.
- `sitting_on_floor()`: cross-legged on the ground.

Close-ups and many people (kit/hands.blood, kit/crowds.blood):

- `hand(mut pic, x, y, r, angle, kind, look, way)`: a big hand: `OPEN`, `FIST`, `PINCH`, `POINT`, `GRIP`, `HOLDING_PEN`. `angle` as `direction` gives it (0 right, 192 up). The arm runs `6 * r` back from the palm: let it leave the picture.
- `back_of_head(mut pic, x, y, r, look, time)`: head and shoulders from behind, to look over a shoulder.
- `onlookers(mut pic, x, y, w, high, seed, time, mood)`: a crowd standing on the line `y`: `QUIET`, `KEEN` or `CHEERING_ON`, plus `FROM_BEHIND`.
- `edges(mut pic, x, y, w, h, strong)`: dark corners in dots, `strong` 1 to 3. Paint it before the signs and numbers. About 1 ms for a whole picture: for scenes, or over still backdrops.

