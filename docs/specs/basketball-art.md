# Basketball — the match's art in the lab

**Companion to** [`basketball-live-match.md`](basketball-live-match.md) §10 (how the match
is shown) and §15's slice M9 (art and sound). This page says what the lab's art is, where
it lives and how it is drawn. It is brought forward from M9 so the match is watched with
real bodies, not discs; M9's sign-off (Leon watching a full match) still decides it.
Sound is not part of it yet.

Everything is under `src/match/hoops/view/` (Stage 1 of the fork: no existing art file
is touched), painted in code into pixel buffers, as the rest of the game's art is
(`src/art/pixel.ts`; no image files). Tests: `tests/match/hoops/art.test.ts` and
`tests/match/hoops/anim.test.ts`.

## How it is drawn

- **One view for everything.** The court is the floor plan; bodies, hoops and the crowd
  stand upright on it, and height is drawn straight up the screen (`layout.liftPx` px a
  metre). A shot's flight ends at the rim because the rim is drawn 3.05 m up from the
  hoop's spot on the floor. Upright the court runs up the screen and the backboards are
  seen face-on; on its side they are seen edge-on.
- **Crisp at any devicePixelRatio.** One art pixel is a whole number of canvas pixels
  (`layout.artPx`, from `artPixel`), images sit on the canvas pixel grid, and the game
  samples textures nearest (`pixelArt`). On a 3× iPhone the canvas runs at 1.5 and an art
  pixel is two canvas pixels.
- **Painted once.** Each player's atlas is painted when the lab opens and kept across
  restarts; the floor, the hoops and the crowd again only when the layout's scale or way
  up changes. Every frame the scene moves, flips and re-frames images: nothing is drawn
  and nothing is allocated in its loop. Atlases for sides no longer on the floor are let
  go, so restarts do not grow the texture memory.
- **Read, never written.** `anim.ts` reads the snapshot and the event history; it never
  touches the match or its dice. The same snapshot gives the same picture, after a seek
  too.

## Players (`art/players.ts`, `art/look.ts`)

Chibi players, 28 art px tall standing (guards; wings one more, bigs two), in the match
players' method: hand-authored head, singlet and shorts grids, 2 px limbs joint to joint,
one ink outline (arms inked on their own, so an arm across the body keeps its edge).

- **Kits.** Home red singlets with gold trim, away deep blue with white: apart in hue and
  in lightness. Numbers in a 3 × 5 font on the chest and the back. White crew socks with
  a trim hoop; sneakers white, black, fluoro or the side's colour.
- **Looks.** Skin (five tones), hair colour, hairstyle (buzz, short, afro, flat-top, bun,
  bald, twists), a headband sometimes, sneakers and build come from a hash of the player's
  side, name and number (`lookFor`). Within a side no two players share a face (`teamLooks`).
- **Facing.** Two views, front (three-quarter, toward the camera) and back, each facing
  right and left. Left-facing frames are mirrored with the number painted backwards first,
  so it reads the right way round. A body faces the hoop when shooting or holding the
  ball, the ball when defending, and where it is going otherwise, with some hysteresis so
  it doesn't flicker.
- **Animations** (`pickAnim`): idle, defensive stance, run, dribble, hold (triple threat),
  pass (wind, release), jump shot (gather, release at the top, follow-through), layup
  (gather, leap, finish), dunk (cocked, slam), rebound (up for it, secured), contest
  (one hand up, both), steal (lunge, swipe), celebrate (arms up, fist pump). Jumps lift
  the sprite off its shadow, which shrinks.

## Ball (`art/ball.ts`)

A lit 8 px ball with its seams, six frames of spin (faster on a loose ball than a pass).
Dribbled, it bounces between the floor and the hand in time with the dribble frames
(`dribbleHeight`, `dribbleFrame`); held, it sits at the chest, or over the head in a
shooter's gather. In the air it follows the sim's flight: the pass's arc, the shot's high
arc to the rim (eased flatter rather than leaving the window near the far sideline), the
drop through the net and the carom off the rim. At a rim it is drawn between the back of
the rim and the front, so a make goes through the net. Its shadow shrinks with height.

## Court and arena (`art/arena.ts`, `art/hoop.ts`, `art/crowd.ts`)

- **Floor.** Maple planks along the length in four tones, staggered joints, seams and
  grain; the keys painted in the home colour; inside the three-point line a touch paler;
  every line (boundary, half-way, centre circles, keys with lane marks, free-throw circles
  dashed in the key, three-point lines, restricted areas); the centre emblem (a ball in a
  gold ring on the home colour). The apron is stained dark.
- **Hoops.** A padded stanchion behind each baseline with its pole and boom, a glass
  board with its frame and shooter's square, an orange rim and a net. The net swishes,
  whips and settles after a make at that end (`netFrame`); a miss rattles the rim
  (`rimShake`).
- **Crowd and benches.** The stand beyond the far sideline: two rows of fans, more in red
  at the home end, an LED board in both colours in front. Beyond the near sideline the
  scorer's table and the two benches: seated subs in their warm-ups, the coach standing.
  After a basket or a steal the scoring side's fans and bench are on their feet for a
  couple of seconds (`crowdMood`); at full time the winners'.

## On a phone

`layout.ts` keeps the scoreboard, the court window and the panel apart at 390 × 844 and
844 × 390, with and without a notch's safe-area insets (tested). Pop-ups sit over the
player's head and stay inside the court window; the full-time card lies over the window.
The panel's buttons are at least 40 px (36 px on its side), the play, step, restart and
speed buttons on one row upright; text fields are 16 px so Safari doesn't zoom into them;
the canvas takes no scroll or zoom gestures and the page doesn't rubber-band.
