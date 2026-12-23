# Basketball — the match's art in the lab

**Companion to** [`basketball-live-match.md`](basketball-live-match.md) §10 (how the match
is shown) and §15's slice M9 (art and sound). This page says what the lab's art is, where
it lives and how it is drawn. It is brought forward from M9 so the match is watched with
real bodies, not discs; M9's sign-off (Leon watching a full match) still decides it.
Sound is not part of it yet.

Everything is under `src/match/hoops/view/` (Stage 1 of the fork: no existing art file
is touched), painted in code into pixel buffers, as the rest of the game's art is
(`src/art/pixel.ts`; no image files). Tests: `tests/match/hoops/art.test.ts`,
`tests/match/hoops/anim.test.ts` and `tests/match/hoops/hoopers.test.ts`.

## How it is drawn

- **The rugby match's view.** The court is isometric, on the same 2:1 grid as the rugby
  pitch (`src/world/iso.ts`): its length runs down-right, the way the home side attacks,
  its width down-left. One function, `courtToWorld(x, y, height)` in `layout.ts`, puts
  everything on screen: floor, lines, hoops, stands, benches, players, ball, shadows, the
  ring and pop-ups. A metre is 12 px across and 6 down along the floor
  (`TILES_PER_M` 0.375 of a tile) and 16 px up (`LIFT_PX`). A shot's flight ends at the
  rim because the rim is drawn 3.05 m above the hoop's spot on the floor.
  This replaced the flat floor plan of the first art pass, which Leon found too far from
  the rugby match.
- **Nearer is in front.** Bodies, the ball and each piece of a hoop sort by how far down
  the screen they stand on the floor.
- **Crisp at any devicePixelRatio.** One art pixel is a whole number of canvas pixels
  (`layout.zoom`, the camera's), images sit on the canvas pixel grid, and the game
  samples textures nearest (`pixelArt`). On a 3× iPhone the canvas runs at 1.5 and an art
  pixel is two or three canvas pixels.
- **Painted once.** Each player's atlas is painted when the lab opens and kept across
  restarts; the floor, the hoops and the crowd are one painting for every layout, as only
  the camera depends on the viewport. They are repainted when a Flag's knobs change the
  court. Every frame the scene moves, flips and re-frames images: nothing is drawn. Atlases
  for sides no longer on the floor are let go, so restarts do not grow the texture memory.
- **Read, never written.** `anim.ts` reads the snapshot and the event history; it never
  touches the match or its dice. The same snapshot gives the same picture, after a seek
  too.

## The rugby match's players in basketball kit (`art/hooper/`)

**Status, 23 December 2026: painted and tested, not yet in the lab.** Leon's call on the
lab's first players was that they are too far from the rugby game's. These replace them
once the isometric court is in ([#7](https://github.com/ch-leon/big-coach-basketball/issues/7));
until then the lab still shows the players described in the next section.

They are drawn by the rugby match's own chibi painters (`src/labs/art/chibi/`, imported,
never edited, so a merge from nrl-sim brings its improvements here): the same heads, faces
and cuts, skin and cloth ramps, three builds, forearms and hands, outline, and the same
reduction from a drawing at four texels to a match pixel down to two. The run is the rugby
runner's twelve-beat stride (`carryStride`).

| File | What it does |
| --- | --- |
| `kit.ts` | What a footy player doesn't wear: singlet, bare upper arms, long shorts, crew socks, high-tops, the number, the ball |
| `poses.ts` | Every action as a few key poses, solved into joints from where the hands and feet are, with frames blended between them |
| `body.ts` | Puts one frame together, and says where the ball, hands, chest and crown are in it (`hooperAnchors`) |
| `cast.ts` | Who looks like whom: a hash of the player's identity, no two cuts alike on a side; guards lean and short, bigs broad and tall |
| `picture.ts` | What a frame shows (action, frame, view, left, moving, ball), the frames in each action, when the ball leaves or reaches the hands |
| `frames.ts` | Paints a frame when it is first asked for and keeps it in the rugby match's bounded store |

- **Size.** A frame is 112 × 120 px, drawn at half scale like the rugby match's 88 × 84
  frame, with the same body in it; the extra room is for a ball held over the tallest
  head. The floor point is (56, 110), in the middle, so turning a player doesn't move him.
- **Views.** Front, side and back, each facing right and left. A left-facing frame is the
  mirror of the right-facing one with the number lettered backwards first.
- **The ball is in the frame** whenever he has it, between the body and the fingers, the
  dribble's bounce included: one bounce to a stride, so hand, ball and feet keep time.
  In the air it is the same drawing on its own (`paintBasketball`).
- **Cost.** About half a millisecond to paint a frame and 2.5 KB to keep it. The store
  holds 4,096 frames or 16 MB, whichever comes first.

To review them, run the dev server and open `/src/match/hoops/view/review.html`: both
sides, then one player doing every action in all six views. Pick the player, slow it down
or step it. `?player=4&frame=4` opens it paused.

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
- **Facing.** By the heading as it points on screen (`headingToScreen`, then `faceToward`
  in `anim.ts`): front, side or back, and left or right, with the rugby match's bands and
  some hysteresis so it doesn't flicker. Home attacks toward the camera and right, away up
  the screen and left. These sprites have two views, front (three-quarter) and back, so
  side-on borrows the front one (`spriteView`) until there is a profile to draw.
  Left-facing frames are mirrored with the number painted backwards first, so it reads the
  right way round. A body faces the hoop when shooting or holding the ball, the ball when
  defending, and where it is going otherwise.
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
arc to the rim (eased flatter rather than leaving the top of the window), the
drop through the net and the carom off the rim. At a rim it is drawn between the back of
the rim and the front, so a make goes through the net. Its shadow shrinks with height.

## Court and arena (`art/arena.ts`, `art/hoop.ts`, `art/crowd.ts`)

- **Floor.** Maple planks along the length in four tones, staggered joints, seams and
  grain; the keys painted in the home colour; inside the three-point line a touch paler;
  every line (boundary, half-way, centre circles, keys with lane marks, free-throw circles
  dashed in the key, three-point lines, restricted areas); the centre emblem (a ball in a
  gold ring on the home colour). The run-off round it is dark.
- **Hoops.** A padded stanchion behind each baseline with its pole and boom, a glass
  board with its frame, an orange rim and a net. The far hoop is seen from the front, with
  its shooter's square; the near one from behind, so its glass is clearer and the ring,
  the net and a shot going in are drawn over it. The net swishes, whips and settles after
  a make at that end (`netFrame`); a miss rattles the rim (`rimShake`).
- **Stands.** Five rows round the two far sides behind advertising hoardings, and two low
  rows on the near sides, seen from behind. The fans are the rugby match's own crowd
  (`src/art/match/crowd.ts`), dyed in the two sides' colours, more in red at the home end.
- **Benches.** Beyond the near sideline: the scorer's table at half-way and a bench either
  side of it, the rugby match's benches with their subs and a coach on his feet.
- **Moods.** After a basket or a steal the scoring side's fans and bench are on their feet
  for a couple of seconds and the other side's groan (`crowdMood`); at full time the
  winners'.

## Camera

`cameraTarget` frames the half in play: the hoop attacked, the ball and everyone within
16 m of that baseline, players and hoop whole. When that is more than the window holds (a
fast break) it keeps the ball in, well clear of the edge. `panCamera` eases toward it, the
same at any frame rate; a seek, a step or a restart jumps. The zoom is the largest whole
number of canvas pixels per art pixel at which 260 × 150 world px (`SET_VIEW`, a half-court
set) still fits: a standing player is 56 CSS px at 844 × 390. Upright the window is
capped at 350 world px high, and the panel takes the rest.

## On a phone

`layout.ts` keeps the scoreboard, the court window and the panel apart at 390 × 844 and
844 × 390, with and without a notch's safe-area insets (tested). Pop-ups sit over the
player's head, clear of the ring (`popupClearOf`), and stay inside the court window; the full-time card lies over the window.
The panel's buttons are at least 40 px (36 px on its side), the play, step, restart and
speed buttons on one row upright; text fields are 16 px so Safari doesn't zoom into them;
the canvas takes no scroll or zoom gestures and the page doesn't rubber-band.
