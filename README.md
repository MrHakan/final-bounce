# Final Bounce — procedural survival race simulator

Four to eight coloured racers start locked in separate lanes at
the bottom of a tower. A purple flood rises from below. Each colour can only break
bricks of its own colour, so the racers need each other to get out. Then they
ricochet up a snaking tower of halls (pinball fields, slaloms, a blade armory,
brick gates, a narrow sprint corridor) toward a finish room behind a grey plug wall,
while the flood closes in on the last of them. Nobody steers. Whoever reaches the
finish first wins, if anyone does.

The project is a small **content engine** for vertical video: every seed is one
reproducible episode that can be previewed, replayed exactly, scored for drama,
and rendered straight to a frame-perfect 1080×1920 video with sound (a procedural
score included) for Instagram Reels.

It is a static site (HTML + CSS + JavaScript modules, Canvas 2D, Web Audio).
There is no build step, no backend and no runtime dependency.

---

## Running locally

ES modules do not load from `file://`, so serve the folder with any static server:

```sh
npx http-server -c-1 -p 8080 .      # or: npm start
# or
python3 -m http.server 8080
```

Open <http://localhost:8080/>.

Run the tests (Node 18+, no install needed):

```sh
node tests/run-tests.mjs            # self-tests + 60-seed stress test   (npm test)
node tests/stress.mjs medium 1000   # testSeeds(1000) for one preset     (npm run stress)
```

`tests/viz.html?seed=ABC123&t=12&debug` renders one frame of a race at a given
time, with the debug overlay. It is handy when tuning the generator.

## GitHub Pages deployment

All asset paths are relative, so the site works at
`https://USERNAME.github.io/REPOSITORY/` as well as at a domain root.

**Option A — GitHub Actions (included).** `.github/workflows/pages.yml` runs the
self-tests on every push and pull request. On pushes to `main` it copies the
static files into `_site/` and deploys that. One-time setup: *Settings → Pages →
Build and deployment → Source: GitHub Actions*.

**Option B — deploy from branch.** *Settings → Pages → Source: Deploy from a
branch → `main` / `(root)`*. This works because the site needs no build.
`.nojekyll` stops Jekyll from processing the files.

## Workflow

```
GENERATE → WATCH → (REPLAY) → RENDER → DOWNLOAD → NEW SEED
```

1. Choose 4–8 racers and a map size under **Race setup**. Enter a seed and press **Build course**, or press **Random seed** / **New seed**. The page URL updates to
   `?seed=…&preset=…&p=2&s2=1&ip=1` for a new race, so the address bar is always a share link.
2. **Play** starts the race at once, with a short title over the first seconds
   ("WHO ESCAPES THE FLOOD?" and a line explaining the bricks). A slow-motion
   moment when someone finishes is followed by the result card (~1.8 s). The old
   blocking intro card and 3-2-1 countdown are still available in *View*.
3. **Replay** re-runs the same seed and config. The result is identical.
4. **Render video** produces the file (see *Video export*). It is frame-perfect and
   does not need the tab to be visible. **Live capture** is the real-time fallback.
5. **Generate interesting race** tests up to *N* random seeds headless, scores each
   one, and loads the first qualifying race. If none meets the target, the current race stays loaded.
   **Cancel** keeps the race that was loaded when the search began.
   **Auto: find race + render** does both and can repeat it (**Batch**) to produce
   several different videos in a row.

### Controls

| Area | Controls |
| --- | --- |
| Transport | Play / Pause, Restart, Replay, New seed, Close cam toggle, speed ¼× ½× 1× 2× 4× 8× (8× is for testing; exports always use exact 1× time) |
| Seed & course | world seed, Build course, Random seed, Copy seed, Copy link, preset, racers, map size |
| Interesting race | minimum score, maximum candidates, Generate interesting race |
| Race settings | difficulty (Easy/Normal/Hard/Chaos), race mode (First wins / Survivors finish), Wait for 2nd, Ivory parry, map complexity, barrier density, map length, final wall HP, purple pursuit (Hunter / Alive / Classic), purple speed, contestant speed, course pull, blade kills, blade on/off, reject bad races |
| View | camera (Auto/Static/Follow pack/Follow leader), close camera, particles, trails, camera shake, text overlays, talk (Full/Last words only/Off), HUD, title over the start, intro card, countdown, death markers, safe-area guide, debug view, end text |
| Sound | master, effects and music volume, mute, test sound |
| Export video | frame rate (60/30), quality, format (only formats this browser can encode), Render video, Cancel, Auto: find race + render, Batch, Download, Copy caption, Convert to MP4 (only when the file is WebM), Live capture |
| Cover image | moment (current/start/middle/finish), overlay text, Capture cover (1080×1920 PNG) |
| Race report | result table, entertainment score breakdown, live event log |
| Developer | self-tests, `testSeeds(100/500/1000)` |

Keyboard: `Space` play/pause · `R` restart · `N` new seed · `G` interesting race · `D` debug view · `C` close camera.

Presets: **Short reel** (aims for 20–30 s), **Medium reel** (25–40 s), **Chaos**,
**Close race**, **Hard pursuit**, **Long course** and **Expedition**. A fresh studio session opens a six-racer Expedition. Its XL map has 14, 17 or 20 halls depending on complexity, including a switchyard and a bumper gallery. The course overview shows the actual tower, simulated duration and drama score before recording.
Target durations are aims, not guarantees. The race is never scripted.

### Talk: last words and replies

**View → Talk** picks *Full* (default), *Last words only* or *Off*. Off keeps the
normal race camera, speed and callouts. Talk never changes the result or the
share link.

Each colour is a character with its own voice, bubble and blip sound:

| Colour | Character | Sample line |
| --- | --- | --- |
| Red | Hothead | THIS GAME IS RIGGED! |
| Blue | Cool one | cool. fine. |
| Yellow | Panicker | NO NO NO NO NO!! |
| Green | Zen surfer | it's all flow, man... |
| Orange | Streamer | CLIP THAT!! |
| Pink | Drama queen | Tell my story... |
| Teal | Nerd | Survival odds: 0.0%. |
| Ivory | Old gentleman | I say, how damp. |

`js/config/dialogue.js` holds 870 lines. Every character has five pools: crushed
by the purple, cut by the blade, taunting the racer it just cut, reacting to a
racer crushed nearby, and dying while leading or near the finish; Ivory also has
14 parry lines. Every pair also
has its own lines (328). When that pair meets they are used for every reaction
and about two times in three for blade lines and taunts.
Relationships give the pair lines their flavour:

| Pair | Relationship |
| --- | --- |
| Red – Blue | Rivals. Blue's calm drives Red mad. |
| Yellow – Teal | Teal "calms" Yellow with terrifying odds. |
| Pink – Ivory | Pink swoons, Ivory is flustered. |
| Orange – Green | Streamer and his one loyal viewer. |
| Red – Orange | Both fight for the camera. |
| Blue – Green | Quiet chill buddies. |
| Yellow – Red | Yellow is scared of Red. |
| Teal – Orange | Teal fact-checks Orange. |
| Pink – everyone | Every death is about her. |
| Ivory – everyone | Calls everyone Master or Miss. |

Every death gets a zoom-in shot:

1. **Solo death.** The camera centres on the victim at 3.8× and follows it while
   it talks. The line types out and stays complete before the hit. In *Full*, a
   blade killer taunts or a witness reacts 0.12 s after the last words close,
   and the camera glides smoothly (~0.4 s) onto the replier.
2. **Group death.** Simultaneous deaths (consecutive hits within 0.75 s, up to a
   1.17 s span) merge into one group shot. Bubbles stagger by 0.42 s; the camera
   centres on the current living speakers' centroid and zooms out only as far as
   needed (1.35×–3.35×) to keep every active speaker and bubble in frame. When a
   speaker is eliminated or a new one starts talking, the camera glides smoothly
   to the new centre. Tails reach their speaker without crossing other bubbles
   or faces.
3. **Ivory's parry.** When `result.log` contains a `parry` event
   (`{ type: 'parry', tick, actor: 'ivory', attack, x, y }`), it gets the
   biggest moment of the race: 4.6× zoom, slow motion to 1/6.5× (~3.5 s screen
   time, ~2.5 s extra), a flat white-gloved slap with smear arc and impact
   starburst, a 4 px stepped recoil dent in the purple, a tilted **SLAP!**
   stamp, and a cocky Ivory line 0.40 s later.

Pacing and clutter control:

- Every shown line stays up long enough to read: at least 1.2 s and 0.25 s per
  word in video time.
- At most one new text starts at a time (0.35 s minimum gap). Priority order:
  parry > deaths (group shot) > finish > close calls > replies and HUD banners.
- Every death still gets its moment and every victim gets a line. Non-parry
  slow-motion extra time stays within a 7.6 s budget: busy or long races drop
  weak close calls (by rarity, then how close they were) and optional replies
  first instead of crushing read times. Measured extra time: 3.9 s median /
  5.3 s p95 on 50 medium Hunter 4-racer seeds, 5.4 s median / 7.5 s p95 on 50
  medium Hunter 8-racer seeds, and 6.2 s median / 7.6 s p95 on 20 long
  Expedition 8-racer seeds.
- Never zooms away from a finish: in *First wins*, nothing within 0.15 s of or
  after the first finish; in *Survivors*, shots never straddle the first finish.
- No reply when the next shot starts within 2.5 s, within 6 s of the last reply,
  or when the replier finishes during the shot.
- One-line callouts and the attack subtitle are queued or held back during
  shots, the opening title, and within 1.4–1.5 s of an upcoming shot.

The seed, the speaker and the event tick pick each line; a line is never used
twice in a race (until a pool is exhausted). Replays and exports use the same
timing at 1×.

#### Talk box

In *Full*, the racers also talk between the moments, in a box under the HUD:
one line at a time, with the speaker's face. The scripts are in
`js/config/talks.js` (pairs, groups, alone, after a loss) and `js/core/Talks.js`
plans them from the finished result, so every speaker stays in the race until the
talk is over. It keeps clear of close-ups, the title, callouts and the last 3 s.

Two optional view settings are for series: `view.memory` lets racers talk about
earlier races (`{ cuts: [{ by, of }], winner, second, streak: { id, n }, doomed,
champion, final, told }`), and `view.champion` puts a crown on that colour.

`view.table` adds the standings after the winner card: the points of this race arrive, the
rows change places and a call to follow stays on screen. With `champion` set, that colour is
crowned at the end. The format is in `js/core/SeriesTable.js`. `view.party` gives everyone a
party hat and puts fireworks behind the result. None of these touch the race.

### Close calls

A racer that escapes by a hair gets a moment too. After a race is generated it
is replayed once (2–4 ms, presentation only) to measure how close each escape
came:

| Close call | Counts when | Callout |
| --- | --- | --- |
| Hunter attack | the racer's edge came within 8 px of a struck tile | YELLOW DODGED THE LUNGE, BLUE ESCAPED THE JAWS, … |
| Alive surge | within 8 px of the flood front | RED DODGED THE SURGE |
| Blade | within 4 px of the blade holder, and not cut | GREEN DODGED THE BLADE |

Only escapes the racer survives by at least 1.5 s count. Close calls clear of a
finish, death or parry are ranked by attack tier and smallest gap, and kept
while within the 7.6 s race budget (overlapping close calls within 0.55 s pick
the closest/rarest escaper):

- A close call slows into the miss (~1.2 s extra) at 2.6× zoom centred on the
  escaper.
- A **CLOSE CALL!** stamp slams in naming that escaper, tinted by the attack's
  rarity, with lock-on brackets on the racer.
- 0.38 s after the stamp, that same racer says one line from `js/config/phew.js`
  (272 lines): `phew` for any close call, `big` for the Jaws, a Tidal wave or
  the Eruption, `dodge` for a blade. *Last words only* keeps the shot without the
  line; *Off* drops the shot and shows one-line callouts instead.

## Seeds and determinism

New random seeds are unsigned 64-bit values drawn with Web Crypto and displayed as 20 decimal digits, including leading zeroes. The full 2⁶⁴ space is available. The studio discards repeat draws within the current page session, including seeds tried by the race finder. Seeds stay strings throughout loading and sharing so the low digits survive a round trip. Existing text seeds and four-racer links retain their layouts.

A race is fully defined by **seed + race settings**. The settings under *Race
settings* are part of the replay key and are written into share links
(`?seed=7D92A1&preset=chaos&d=hard&p=2&s2=1&ip=1&w=0`). `p=2` selects **Hunter**,
`p=1` selects **Alive**. A seeded link without `p` uses **Classic**.

New races and presets use Hunter with **Wait for 2nd** (`s2=1`) and **Ivory parry**
(`ip=1`) on, the new attacks (`ar=1`) and the rare awake finish (`ex=rare`). A seeded
link without one of these keys leaves that rule off. This keeps old replays intact. *View* and *Sound* only change the presentation.

**Wait for 3rd** (`s3=1`, setting `decideThird`) is off everywhere unless asked for
(the league turns it on from Season 2). With **Wait for 2nd** on, the race stays open
after second place for up to `PHYSICS.thirdPlaceSeconds` (3 s) so a third finisher
can be decided; the Hunter keeps hunting during that window, and the result card adds
a `3RD` line. Without `s3` the race is exactly the old one. Escape races are unaffected.

Share links use the settings of the loaded race. Apply edits under *Race settings*
before sharing them. With *Reject bad races* off, generation keeps the first
structurally valid layout and still simulates it to calculate a score.

How determinism is kept:

- One seeded PRNG (cyrb128 hash → sfc32) drives every random decision:
  generation, spawns, initial angles, mutation, field noise. `Math.random` is
  never used for simulation. Seed *creation* uses `crypto.getRandomValues`.
- The physics runs on a **fixed 120 Hz timestep**. `requestAnimationFrame` only
  sets how many whole ticks to run per frame. Frame rate, playback speed,
  slow-motion, pausing and audio timing change pacing, never results. A
  self-test runs the same race at 30, 59.94 and 144 fps and checks the results
  are identical.
- Contestants are processed in an order that rotates every tick, so no colour
  always resolves first.
- The anti-stuck nudge is a pure hash of (tick, contestant index).
- Replays re-run the simulation from seed + config. Nothing is stored per frame.
- Particles use their own seeded stream, so two recordings of a seed look the same too.

Results are identical across runs in the same browser engine. Floating-point
transcendental functions can differ slightly between JavaScript engines
(V8/SpiderMonkey/JavaScriptCore), so a seed can in rare cases play out
differently in another browser family.

## The simulation

- **Contestants** move at constant speed (base 165 px/s, ±2 % seeded
  variation, +0.4 %/s ramp, capped at +18 %). Position update
  `P += V·dt`. Collisions use circle contact against axis-aligned walls, round
  bumpers and blocks, with reflection `V' = V − 2(V·N)N`, positional correction,
  and bounded sub-steps (≤ half a radius per sub-step) so nothing tunnels.
  Contestant–contestant contacts are equal-mass elastic exchanges.
- **Course pull.** Each ricochet is blended slightly toward the local course
  direction, and racers heading backwards feel a weak current. Motion between
  bounces stays straight. Set *Course pull* to 0 for pure billiards.
- **Axis guard + anti-stuck.** Trajectories within ~7° of an axis are tilted, so
  racers never ping-pong forever between parallel walls. If a racer stays inside
  a 2.5-body box for 4 s, its velocity is rotated a deterministic amount. It is
  never teleported.
- **Starting stalls (puzzle).** Every race starts with the selected racers locked in
  their own narrow lanes at the bottom of the tower. The lanes are separated by
  columns of coloured bricks (hanging from the ceiling; the lower part of every
  divider is solid); the last column opens onto a compact exit lane. Only the
  matching colour can break a brick, and each brick in a column breaks on its own.
  The brick colours come from a small solver: the stall is always solvable, always
  chained (2+ rounds), and never lets the racer beside the exit leave on its own.
  Example: BLUE opens the way for YELLOW, YELLOW frees RED, and nobody leaves
  until RED opens the exit. Inside the stalls there is no course bias, so racers
  hit the bricks on both sides, except that a racer whose next brick column has an
  open hole ricochets toward it (otherwise a solved puzzle took ~35 s to clear).
- **Colour gates.** Some halls further up are closed by a full-height wall of
  same-colour bricks. Only that colour can open it, and everyone waits for it.
- **Every contact is a collision.** A racer bounces back even when it breaks
  a block of its own colour. When a colour is eliminated, its blocks turn into
  1-HP grey blocks, so a dead colour can never softlock the course.
- **The grey plug.** The shaft into the finish room is filled with 1–3 layers of
  three grey blocks each (1–2 HP). Any racer damages them; cracks and chipped
  corners show the damage.
- **Blade.** The first living racer to touch it carries it. An armed racer
  eliminates an unarmed one on contact. Two armed racers would bounce. By
  default the blade shatters after **1 kill** (configurable to 2, 3 or unlimited).
  If the carrier dies, the blade is lost.
- **Purple pursuit.** The purple field is not a shape sliding across the screen.
  It is a threshold on **geodesic course distance**: distance from the back of
  every stall lane, measured through the halls, so it follows the route through
  every turn. Its front advances at a base rate
  `(v0 + a·(t − delay)) · scale` plus a **catch-up term** that grows with the
  distance between the front and the *last* surviving racer. That makes it crawl
  while the racers are still locked in the stalls and then close in on whoever
  falls behind (at a gate, in the plug). **Classic** uses just this schedule.
  **Alive** waits at 20 px if any stall column still has no opening. It cannot
  crush anyone while the puzzle is locked. Once the lanes are clear, it can
  lunge if at least two racers are running or the race is waiting for second.
  It waits until the last racer is in the outer third of its reach (usually
  24–36 px ahead), then stops for 0.75 s. The floor it will take is shaded,
  with a solid line where the lunge stops.
  It lunges to the line in 0.3 s, then runs at half speed for 0.6 s. The lunge
  covers at most 36 px (less at low speed caps). It cannot wipe out the whole
  pack. Warnings are at least 5 s apart. At 16 course px from the first
  checkerboard tile, the front backs off 36 px to leave room at the last bend.
  **Hunter** is Alive with five attacks instead of one lunge. Each attack
  marks the exact tiles it will take on the floor, waits, then sweeps them.
  A racer on a marked tile when the sweep reaches it dies. The rarer the
  attack, the longer the warning and the deadlier the strike:

  | Attack | Tier | Odds | Warning | What it takes |
  | --- | --- | ---: | ---: | --- |
  | Lunge | common | 60% | 0.75 s | the floor up to 36 px ahead |
  | Lash | uncommon | 25% | 0.85 s | a tentacle along the route through the last racer, 92 px |
  | Jaws | rare | 10% | 1.0 s | a ring 16–84 px ahead that closes from both edges |
  | Tidal wave | epic | 4% | 1.2 s | everything up to 108 px ahead |
  | Eruption | legendary | 1% | 1.4 s | a 72 px circle about 88 px ahead of the middle racer, in its hall |

  The first 3 s after the stalls open allow only Lunge and Lash. At most one
  Eruption per race. Attacks stay 16 px clear of the finish. They come 5–10 s
  apart (longer after rarer ones). Until someone finishes, attacks cannot kill
  the last racer. No blade kills while the stalls are locked or a warning is up.
  The HUD names the attack and its tier.

  **Arsenal** (`ar=1`, on for new races) adds three attacks and shares out the odds again:

  | Attack | Tier | Odds | Warning | What it does |
  | --- | --- | ---: | ---: | --- |
  | Undertow | uncommon | 12% | 0.7 s | 1.6 s of current back toward the purple, 24–176 px ahead. Kills nobody by itself |
  | Spitball | uncommon | 10% | 0.8 s | a ball that bounces off walls (up to 3 times) and knocks the first racer it hits away |
  | Grab | rare | 9% | 0.8 s | a hand on a fixed 28 px pad holds the first racer that touches it for 1.5 s, then drags it under. Any other racer that bumps the held one frees it |

  The rest: Lunge 34%, Lash 20% (108 px), Jaws 10% (to 96 px), Tidal wave 4%
  (120 px), Eruption 1%. Measured on 1500 league races each (medium, eight racers):
  4.2–4.3 caught per race against 4.3–4.4 without, the same length and score, and each
  colour wins 11–14%.

  **The finish wakes up** (`ex=rare`, `on` or `off`; Hunter, First wins, standard
  map). In one seed in twenty the finish line opens its eyes while the pack is in the
  middle. It comes down as a checkerboard while the purple comes up. 3.6 s later a side
  wall of the middle hall bursts open onto a hidden wing of three short halls with a
  camper van at the end. The two fronts meet and chase the pack together. The finish
  has two attacks of its own: **Checkmate** (red squares with a rook kill, pale ones are
  safe) and **Finish tape** (throws back the first racer to touch it, then snaps). The
  first racer in the van wins; it waits 6 s for the others and drives off. On 500 seeds
  3.9 of 8 are caught, each colour wins 10–14%, and 93% of the races end within 50 s.
  Rules: `js/core/EscapeAct.js`, `js/entities/Checker.js`, `js/generation/EscapeWing.js`.

  **Ivory parry.** In an eight-racer Hunter race, Ivory can slap back a strike
  that would kill it. The chance is 1 in 200 (0.5%) per lethal strike, not per
  tick. Ivory takes a lethal strike in roughly one race in three, so a daily
  series sees a parry about once every one to two months. Ivory survives and
  the strike recedes on the next tick.
  The solid flood and blades can still kill Ivory.

  In 300 medium races (seeds `ATK…`), attacks fired 60 / 24 / 10 / 5 / 1% of
  the time; a Lash killed about half the time, Jaws, Tidal wave and Eruption
  nearly always. Hunter averages 2.3 deaths and 1.7 survivors per race (Alive:
  1.6 and 2.4) and scores 67 against Alive's 73, mostly because fewer racers
  reach the late halls.
  The purple is **solid**: touching it bounces a racer and shoves it **along the
  normal of the purple's own front** (the gradient of its distance field), never
  along the course flow, which points sideways inside a lane. The gap is sampled
  bilinearly so it changes smoothly as a racer moves. A racer dies only when it is
  **crushed**: the purple keeps coming but a wall, a closed gate, the plug or
  another racer stops it from being pushed any further. Coming within 1.5
  body-widths logs a near miss.
- **Finish.** A racer finishes when its centre enters the checkered zone.
  In *First wins*, the first racer across wins. With **Wait for 2nd** on, the
  purple keeps hunting for up to 3 s, even if only one racer is still running.
  The wait ends when someone takes second or nobody is left to chase. The race
  runs another 0.6 s after the wait. Anyone who crosses in that time still counts.
  With the setting off, the 0.6 s starts at the first finish.
  *Survivors finish* runs until everyone has finished or died, or until the timeout.

Every system talks through events (`contestant:bounce`, `contestant:collision`,
`barrier:damage`, `barrier:destroy`, `weapon:pickup`, `contestant:killed`,
`danger:nearMiss`, `danger:parry`, `contestant:finish`, `race:end`, …). Audio, particles, the
event log and the stats panel subscribe to these. Gameplay code never calls them.

## Procedural generation

Maps are *designed, then varied*: "the flooded tower". The generator does not
scatter obstacles. It plans a sequence of halls with a purpose each, and every seed
varies the plan, the proportions and the contents.

1. **Plan** (`LevelGenerator.planTower`). A director picks the halls between the
   stalls and the finish (2 / 3 / 4 halls for low / medium / high complexity, 5 / 7 / 9
   for long courses and 12 / 15 / 18 for Expedition) along an intensity curve: early halls let the pack regroup
   (plinko, slalom, pillars, lanes), middle halls add obstacles (funnels, lanes),
   late halls add pressure. It places exactly one **blade armory** in the first
   half, usually a **sprint corridor** right before the plug, and a number of
   **brick gates** by barrier density (every sprint corridor gets one: that is
   where the purple catches the slow). Gate colours cycle through the active roster.
2. **Geometry.** Halls are stacked bands. Every band's ends alternate left/right,
   so the course snakes upward; each door sits at the end of a hall where the next
   one begins. Tower width (380–470 px on classic courses and 500–590 px on Expedition), hall lengths (78–100 % of the space
   left), heights, door widths and the stall side vary per seed, so silhouettes
   differ. The slab before the finish is thick enough to hold the plug.
3. **Set pieces** (`Pieces.js`): `SCATTER` (diamond plinko grid or scattered
   bumpers), `SLALOM` (alternating baffles with bumpers in the gaps), `PILLARS`,
   `LANES` (a divider forming two lanes), `FUNNEL` (a wide mouth, then a tight
   neck), `ARMORY` (the blade in a ring of bumpers, with cover), `SPRINT` (a 44–50 px
   corridor) and brick gates. Every shape passes a fit check that keeps ≥ 20 px of
   clear space to walls, other shapes and both doors, so nothing is ever too narrow
   for a racer or blocks a doorway.
4. **Course field** on a 4 px grid: configuration space (where a racer's centre
   fits), Dijkstra distances, normalised progress `distS / (distS + distF)`, the
   organic purple threshold, the flow direction and the purple's push normal.
5. **Validation.** Structural checks (spawns free and separate, finish, blade,
   every door and the plug reachable by a racer-sized body, walls inside the
   world, every colour present in the stalls, no large sealed pockets), then a
   **headless test race** rejects layouts where everyone dies almost immediately,
   nobody passes 30 % of the course, the race times out, there is no winner, or
   the duration falls outside the preset's range. In *First wins*, this check
   uses the winner's time plus 0.6 s. Waiting for second cannot change the
   course. The score and video use the full race.
6. On rejection, the next attempt stream of the same seed is tried (up to 14). The
   seed → course mapping stays a pure function. Measured over 150 seeds per preset,
   the average is 0.06–0.3 extra attempts per seed (it was 1.4–3.4 with the old
   generator).

**Progress** (0 → 1) comes from the geodesic field, not from Y position. It drives
the purple field, leader detection, the HUD progress bar, the follow camera and
scoring.

The tools in `tests/` (see *Testing*) exist because this was tuned with data: for
example, an early version killed 81 % of racers inside the stalls, which turned
out to be two bugs in the crush rule, and the stall puzzle took 35 s to clear
until racers were taught to seek open holes.

## Entertainment score

After the headless run, each race gets a 0–100 score. Every part is capped so one
noisy statistic cannot saturate it. After penalties, points are converted to a
percentage of the available total. The conflict allowance accounts for blade
availability and its kill limit.

| Part | Max | Rewards |
| --- | --- | --- |
| pacing | 8 | duration inside the preset's target range |
| tension | 20 | survived near misses, closest gap and escapes from a surge |
| conflict | 21 | blade pickup (earlier is better), kills, racers crushed after the opening |
| finish | 16 | runner-up close behind; winner barely ahead of the purple |
| turnover | 8 | the lead changing hands |
| puzzle | 6 | gates opened, the plug dug through |
| depth | 12 | several racers reaching the late tower |

A surge alone earns nothing. A racer must come within one body length during
the lunge, clear two during recovery and survive another 1.5 s. Each escape
adds 2 tension points, up to 4 per race.

Penalties: an instant wipe, no winner, no progress, anti-stuck interventions, a
timeout, the fraction of race time spent beyond five seconds between highlights
(including lead changes), and one racer leading
wire to wire. The breakdown is shown in the race report (creator UI only).

**Generate interesting race** samples random seeds, simulates each one without
rendering. **Find 80+ race** beside Play uses the same search. The default budget
is 100 candidates. If none qualifies, the panel reports the best score and auto-render
stops.

## Visual style

The recorded view is meant to look like a small experimental physics game, not
an app. Everything on the canvas has a gameplay job:

- **Surround**: dark charcoal with an almost invisible diagonal hatch.
- **Course**: pale cool-grey floor with a faint 24 px grid, cream walls with
  thin charcoal outlines, flat bumpers. The finish is a flat checkerboard. The
  static level is drawn as vector shapes culled to the visible window, so edges
  stay crisp at the 2.4× close camera and a frame costs about 5 ms.
- **Racers**: 12 px flat squares with a thin dark border and a short tapering
  translucent trail (drawn under the walls).
- **Purple**: dark purple on the 4 px tile grid with a lighter edge. In Alive,
  the eyes watch from under the stalls, then follow the last racer. They glide
  on a critically damped spring (about 0.45 s to settle, no overshoot), stay put
  unless a much better spot opens up, and blink across jumps longer than 40 px
  instead of teleporting. Lids, brows and pupils ease separately, in race time,
  so pause, slow motion and export look the same. They narrow as the edge
  thickens. A rising note and the `SURGE` meter warn of the lunge
  even when the front is off screen. No glow, gradients or fog.
  In Hunter, each attack has its own shape, built once per attack and drawn
  from race time only. Lunge shades the floor up to a stop line. Lash is a
  tentacle creeping along the route, then whipping out. Jaws grows two rows of
  teeth that snap shut. The Tidal wave swells in bands under a curling, foaming
  crest. The Eruption cracks the floor around a pulsing vent, bursts outward in
  a ring with flying debris, and rains back down. The HUD meter names the
  attack, framed in the tier colour from rare up.
- **Blocks**: colour barriers are solid blocks with a dark outline and simple
  brick joints. Grey final blocks are blue-grey and show damage through cracks, chipped
  corners and darkening. There are no health bars.
- **Blade**: a tiny flat icon lying on the floor. When carried, it points along
  the carrier's direction of travel.
- **HUD strip** (top, below Instagram's header): `SEED`/`TIME` labels over
  values, one status section per racer (dead = 35 % opacity with ×; blade icon
  when armed; `#1` when finished), and a thin race timeline showing the purple
  progress, racer markers and a checkered finish tick. The course scrolls
  under the strip in follow mode.
- **Title over the start**: for the first ~2.4 s, `WHO ESCAPES THE FLOOD?` with a
  smaller line, `EACH COLOR BREAKS ONLY ITS OWN BRICKS`, so a new viewer understands
  the stalls at once. It fades in over 180 ms and never blocks the race.
  Scripts can replace both lines with `view.hookTitle` / `view.hookSub` (e.g. a
  series title such as `PICK YOUR COLOR` / `SEASON 1 - DAY 3`); empty strings keep
  the defaults. The race itself is unchanged.
- **Messages**: one line of condensed text such as `YELLOW GOT THE BLADE`. The
  name is in the racer's colour and the rest is off-white, with a thin dark
  outline and no box. It fades in over ~120 ms and lasts ~1 s.
- **Ending**: the scene dims and the final state stays visible. The text is
  `YELLOW WINS`, then `TIME`, `KILLS` and `SEED` in small mono, and an optional
  end line (default `WHO WINS THE NEXT ONE?`, editable in *View*). It reveals over
  300 ms. There are no banners, crowns or trophies, except in a series (`view.table`,
  `view.champion`, `view.party`).
- **Composition**: in the static camera the course is top-aligned under the HUD
  and never scaled above 1.3×; courses using less than ~80 % of the frame width sit
  on the left and leave negative space on the right, where Instagram's buttons are.
- **Close camera** (optional, on by default; `Close cam` button, View →
  *Close camera*, or the `C` key): with the Auto camera, every course is
  followed up close (2.4×, never further than 1.7×) on the main group of
  racers. Switched off, courses that fit the frame are shown whole and long
  courses get a wide follow camera.
  When a racer breaks away and leaves the screen, a circular inset camera
  appears in the lower-right corner and follows it until it rejoins.
- **Follow camera feel**: the follow cameras move like an operator, not a
  tracker. They keep their group until another has been the better story for
  1.5 s; a racer leaves the group only past 190 px, and
  racers fade into and out of the framing over about half a second (a racer
  that dies or finishes lingers a little longer). Pan and zoom are critically
  damped springs, so the camera never jumps or stops dead; the frame looks a
  little ahead along the course, ignores bounces inside a small dead zone, and
  stiffens only when a fast group would otherwise leave the frame. It zooms in
  only when the group allows 8 % more, and out at once. Close-up shots hold
  still on the spot and follow a racer only once it moves away from it.
  Compared with the old tracker on 20 medium Hunter races: median pan speed
  101 → 28 px/s, fastest pan 1880 → 420 px/s, quick side-to-side swings
  26 → 6 a minute, with the same share of racers in view (90 %). No pan is
  ever faster than 640 px/s.
- **Tension**: the better story is the group's size plus the danger it is in.
  A racer the purple is closing on (within 110 px, fully at 30 px) counts as
  up to 1.8 more racers, one pressed against it a little more, and the target
  of a Hunter attack or an Alive surge as 3 more; a blade holder closing on a
  racer counts the same way. Danger pulls at once and lets go over about a
  second, and the camera answers an attack after 0.15 s and a racer pressed
  against the purple after 0.4 s instead of 1.5 s. Near the finish the group
  about to cross pulls too (more when the first finish wins). While a racer is
  in danger the frame keeps it off the edges, shows the purple behind it and
  looks less far ahead. The inset then follows whoever leads off screen (after
  1.2 s), and a group member the closest zoom can't hold gets the inset too.
  On 30 medium Hunter races: Hunter strikes with the target on screen
  82 → 96 %, deaths on screen 82 → 94 %, with the leader on screen or in the
  inset as often as before (93 %).
- **Finish shot** (*First wins*): the camera leaves for the line 0.7 s before
  the winner crosses and stays there for second place if it comes within 1.8 s.
  Otherwise it goes back to the chase and returns 0.7 s before second crosses.
  It aims at the crossing point, not the bouncing racer. If a close-up runs
  right up to the win, its last silent part slows a little so the camera has
  0.65 s to get there. The result card also names second place. On 60
  eight-racer medium Hunter races: winner on screen at the line 41 → 60 of 60,
  second place 36 → 48 of 48, videos 0.05 s longer on average.
- **Close-up transitions**: during any moment, a critically damped spring
  (ω = 10.5 rad/s pan, 9.5 rad/s zoom; settles in ~0.4 s) centres the frame on
  the speaking racer and tracks it as it moves. When several racers speak at
  once, the camera centres on the living speakers' centroid and zooms out only
  as far as needed (1.35×–3.35×) to keep every speaker and bubble in frame.
  When the speaker set changes (someone is eliminated, a new bubble opens, a
  reply starts) or when a moment begins or ends, the camera glides smoothly
  with no jump. While the shot is on, the follow camera underneath stays with
  the racers at the spot so the pull-out lands cleanly.
- **Effects**: small square fragments (3–8) for breaks and eliminations, and a
  camera shake capped at 4 px. Sound carries most of the feedback.
- **Type**: Barlow Condensed for labels and IBM Plex Mono for numbers. Both
  are bundled in `assets/fonts/` (SIL OFL), so recordings look the same on
  every machine. The page waits for them before drawing the first frame.

## Video export

### Render video (frame-perfect, WebCodecs)

The live recorder can only capture whatever the browser happens to draw in real
time, so frame pacing and audio sync depend on how busy the machine is. **Render
video** does not record anything: it *runs the race itself*, one exact `1/fps` step
per video frame.

```
game.update(1/fps) -> draw to an offscreen 1080x1920 canvas -> VideoEncoder
sound events, stamped with the frame time -> OfflineAudioContext -> AudioEncoder
both tracks, merged in timestamp order -> mp4-muxer / webm-muxer -> file
```

- **Formats** are probed with `isConfigSupported`, so only what this browser can
  actually encode is offered: **MP4 (H.264 + AAC)** (what Instagram likes) where the
  browser has those encoders, otherwise **WebM (VP9 + Opus)**. MP4 is written with
  the index up front (fast start). If an encoder fails midway, the next format is
  tried automatically.
- **Deterministic.** Same seed and settings give the same frames and the same
  soundtrack (to float rounding: Chromium sums overlapping voices in a varying order,
  which moves samples by about 1e-7, i.e. -140 dBFS), on any machine load. The tab can
  be in the background and rendering can run faster than real time. Compressed bytes
  may still differ between encoders and machines.
- **Soundtrack.** The sound effects use the same synthesis code as live playback,
  scheduled at exact times. A procedural score (`Music.js`: 128 bpm, key and
  variations from the seed, four layers from a drone up to arpeggio + clap) follows
  a race-tension curve (`Intensity.js`: how close the purple is to a racer, how far
  the leader has climbed, whether the blade is out) and fades out at the end. The mix
  is compressed and normalised to a consistent loudness with a soft limiter (no
  clipping). Set *Music* to 0 for effects only.
- **What is in the frame.** Only the canvas: HUD, world and messages. The safe-area
  guide and debug overlay are never rendered into an export.
- **Also included**: progress with speed and ETA, cancel, a live preview while it
  renders, **Auto: find race + render** and **Batch** (N different interesting
  seeds, downloaded one after another; the browser may ask once to allow multiple
  downloads), and **Copy caption** (winner, time, seed and hashtags as plain text).
- **Requirements**: WebCodecs (Chrome or Edge 94+, Firefox 130+, Safari 16.4+). The
  panel says so when it is missing and falls back to live capture.

### Live capture (fallback)

`canvas.captureStream()` + the Web Audio mix → `MediaRecorder`, in real time. The
container and codec are picked with `MediaRecorder.isTypeSupported()`
(`vp9,opus` → `vp8,opus` → `webm`; MP4 where the browser can record it). The WebM
duration is patched into the file (MediaRecorder omits it). Keep the tab visible
while it records.

### MP4 from a WebM

If Render video could only produce WebM, **Convert to MP4** runs ffmpeg.wasm in the
browser (H.264 + AAC). The wrapper is vendored in `vendor/ffmpeg/` (MIT); the ~31 MB
core is fetched from jsDelivr only when you click the button. It is slow (minutes for
a 30 s clip) and not recommended on phones. On a desktop you can do the same with
`ffmpeg -i race.webm -c:v libx264 -pix_fmt yuv420p -c:a aac race.mp4`.

### Cover image

A 1080×1920 PNG of the current frame, or of the start, middle or finish
(re-simulated deterministically), with optional text such as “WHO WILL WIN?”.

### Browser support

| | Simulation | Sound | Render video | Live capture |
| --- | --- | --- | --- | --- |
| Chrome / Edge (desktop) | yes | yes | MP4 (H.264 + AAC) or WebM (VP9 + Opus), by what the browser can encode | WebM; MP4 on recent versions |
| Firefox 130+ (desktop) | yes | yes | WebM (VP9 + Opus) | WebM |
| Safari 16.4+ | yes | yes | depends on the codecs exposed | MP4 where supported |
| Mobile Chrome (Android) | yes | yes | works where WebCodecs encoders exist; slow on weak devices | usually WebM |

Only the WebM/VP9 path and the MP4 *container* path (with VP9) were exercised in
automated tests; H.264 and AAC encoding depend on codecs this project's test browser
does not ship. Audio starts after the first click or tap, because of browser autoplay
rules (rendering does not need it).

### Instagram-safe composition

The course is fitted between the HUD band (top ~12 %) and the caption zone
(bottom ~13 %). The HUD, callouts and result card stay clear of the right-hand
action buttons. **Safe-area guide** overlays the zones that Instagram usually
covers.

## Architecture

```
index.html                 creator page (canvas + DOM controls)
css/app.css
js/main.js                 bootstrap, wiring, window.race dev handle
js/config/presets.js       constants, difficulties, presets, URL keys
js/core/
  RNG.js                   seeded PRNG, hashing, seed strings
  EventBus.js              pub/sub
  Simulation.js            deterministic fixed-step race (no DOM)
  Intensity.js             race tension curve (drives the score)
  Game.js                  state machine + presentation timeline
  GameLoop.js              rAF driver
  Share.js                 URL <-> config
js/physics/                Collision.js, SpatialGrid.js (broadphase), Vector.js
js/entities/               Contestant, Wall/Bumper, Barrier, Weapon, FinishZone, DangerZone
js/generation/
  LevelGenerator.js        plan -> geometry -> content -> field -> checks, with retries
  Pieces.js                set pieces (plinko, slalom, lanes, funnel, armory, gates)
  StartStalls.js           starting stalls + the colour-chain solver
  CourseField.js           configuration space, geodesic fields, flow, purple push normal
  LevelValidator.js        structural checks + race verdict
  EntertainmentEvaluator.js
  RaceFinder.js            "generate interesting race"
js/rendering/              Renderer.js, Camera.js, Particles.js (pooled)
js/audio/
  AudioEngine.js           live graph, throttling, music bus
  Sounds.js, SoundMap.js   synthesised effects, event -> sound map (shared with export)
  Music.js                 procedural score (live player + shared step scheduler)
  OfflineMixer.js          renders a whole soundtrack offline, loudness normalisation
js/recording/
  FrameExporter.js         frame-perfect WebCodecs export
  Recorder.js              live MediaRecorder capture (fallback)
  VideoExporter.js         downloads, PNG covers, ffmpeg.wasm conversion
  WebmDuration.js          patches the duration into MediaRecorder WebM
js/ui/                     CreatorPanel.js, StatsPanel.js
js/dev/                    SelfTests.js, DevTools.js (testSeeds)
vendor/ffmpeg/             ffmpeg.wasm wrapper (MIT), loaded on demand
vendor/muxers/             mp4-muxer, webm-muxer (MIT)
assets/fonts/              Barlow Condensed, IBM Plex Mono (SIL OFL)
tests/                     run-tests.mjs, e2e.mjs, stress.mjs, and tuning tools (below)
```

Game states: `IDLE → GENERATED → COUNTDOWN → RUNNING → FINISHED`. `REPLAY`,
`RECORDING` and `RENDERING` are session modes layered on the running race and are
shown in the header badge.

The simulation modules have no DOM dependency. The same code runs the on-screen
race, the headless validation run, the interesting-race search, the Node tests,
cover-frame re-simulation and the video export.

## Testing

Run `node tests/run-tests.mjs` or **Developer → Run self-tests** in the page.
The tests check:

- same seed → same map, same winner and duration, same event timeline; results
  independent of frame rate (30 / 59.94 / 144 fps); different seeds → different maps
- old links keep their finish times, placings and deaths. New links preserve both race rules
- a forced Ivory parry and second place replay at 30, 59.94 and 144 fps
- Alive waits for the stalls, warns before a surge, stays within its marked
  reach and leaves the finish clear
- Hunter is frame-rate independent and scores rarer escapes and kills higher
- racers cannot pass through a thin wall even at 6× speed
- colour bricks break only for their colour and still bounce the racer; grey blocks
  accept every colour; orphaned colour bricks turn neutral
- blade ownership; an armed collision eliminates the target
- the purple crushes racers against a gate they cannot open, but only bounces them
  otherwise; **it shoves a racer along its own front normal, and a fast front
  sweeping through a lane never crushes a racer that still has room**
- the starting stalls are solvable, chained, and the exit brick never belongs to its neighbour
- the tower structure (stalls at the bottom, finish on top, alternating halls, doors
  inside both halls, plug block count, hall counts per preset) and ≥ 20 px clear
  gaps between obstacles
- the tension curve is deterministic, bounded and rises toward the finish
- the score's key and arrangement are seeded and layered; audio normalisation reaches
  the target loudness and never clips
- finish detection; recording-support detection on browsers without the APIs;
  structural validation of 120 generated maps across presets

The two purple regression tests were checked by **mutation**: re-introducing the
original bugs (push along the course flow; per-tile gap) makes them fail.

`node tests/e2e.mjs` needs Playwright + Chromium (`PLAYWRIGHT_MODULE` can point at an
existing install) and runs the real thing: exports WebM and MP4-container videos,
decodes them back (1080×1920, duration = frames/fps, audio and video lengths agree,
audible and unclipped, moov before mdat), checks determinism (same frames, same
soundtrack fingerprint, sample drift below 1e-5), 60 vs 30 fps, the automatic encoder fallback, the auto/batch flow
and live capture.

Tuning tools (they print the numbers the presets are tuned against):

| Tool | Use |
| --- | --- |
| `tests/stress.mjs [preset] [n]` | `testSeeds(n)`: validity, retries, duration, wins per colour, score |
| `tests/profile.mjs [preset] [n]` | where racers die, near misses, quiet gaps, attempts |
| `tests/tune.mjs preset '[overrides]' [n] ['{cfg}']` | compare purple parameters on unfiltered races |
| `tests/stallprobe.mjs [n]` | how long the starting puzzle takes with the purple off |
| `tests/scoredist.mjs presets [n]` | distribution of the entertainment score |
| `tests/gallery.html?preset=medium&n=6&t=14` | contact sheet of generated levels (`t` = seconds to simulate first) |

## Known limitations

- **H.264/AAC encoding was not testable here.** The MP4 path shares its code with the
  tested one, and a failing encoder falls back to WebM automatically, but it has not
  been run against a real H.264/AAC encoder.
- Rendering speed depends on the browser. In this project's software-only headless
  Chromium a 26 s video renders in about 30 s; browsers with GPU-accelerated canvas
  and hardware encoders should be faster, but that was not measured.
- The score is generated and checked numerically (steady 128 bpm pulse, balanced
  spectrum, no clipping) but its taste is unreviewed.
- Live capture is real-time, needs a visible tab, and frame pacing depends on the
  machine.
- MP4 conversion with ffmpeg.wasm is heavy (31 MB download, single-threaded).
- Determinism is guaranteed within a JavaScript engine, not across engines
  (transcendental functions can differ). Encoded bytes can differ between machines.
- The simulation and every video frame are exactly reproducible; the soundtrack is
  reproducible to float rounding only. Chromium adds simultaneous voices in a varying
  order, so two renders of one race differ by about 1e-7 (-140 dBFS), which is inaudible
  and far below the 16-bit/Opus noise floor.
- The purple front is drawn on a 4 px grid, which gives it a slightly stepped edge by design.

## Roadmap

The engine is built so these can be added without restructuring. New
obstacles plug into the level data, the spatial grid, `Simulation.resolveStatic`
and the renderer. New power-ups follow the `Weapon` pattern. New effects
subscribe to events.

- shields, speed boosts, teleporters, mines, slow/ice zones, lava
- moving walls, rotating bumpers, doors and keys
- multiple weapons and duel rules
- team mode, boss walls
- prediction/betting overlay, tournament brackets
- automated captions and highlight cuts from the event log

## License

GPL-3.0 (see `LICENSE`). `vendor/ffmpeg/` is MIT-licensed (ffmpeg.wasm); see
`vendor/ffmpeg/LICENSE`. The fonts in `assets/fonts/` are under the SIL Open
Font License 1.1; see `assets/fonts/OFL.txt`.
