# Basketball — the match's art in the lab

**Companion to** [`basketball-live-match.md`](basketball-live-match.md) §10 (how the match
is shown) and §15's slice M9 (art and sound). This page says what the lab's art is, where
it lives and how it is drawn. It is brought forward from M9 so the match is watched with
real bodies, not discs; M9's sign-off (Leon watching a full match) still decides it.
Its [highlights](#highlights), [sound](#sound) and [commentary](#commentary) are at the end.

The art is under `src/match/hoops/view/` (Stage 1 of the fork: no existing art file
is touched), painted in code into pixel buffers, as the rest of the game's art is
(`src/art/pixel.ts`; no image files). Tests: `tests/match/hoops/art.test.ts`,
`tests/match/hoops/hoopers.test.ts`, `tests/match/hoops/anim.test.ts` and
`tests/match/hoops/stage.test.ts`.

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
  samples textures nearest (`pixelArt`). The players and the ball are finer, two painted
  pixels to an art pixel like the rugby match's, so at an odd zoom theirs are a pixel and a
  half each and sample a little unevenly. On a 3× iPhone the canvas runs at 1.5 and an art
  pixel is two or three canvas pixels.
- **Painted once.** The floor, the hoops and the crowd are one painting for every layout, as
  only the camera depends on the viewport. They are repainted when a Flag's knobs change the
  court. A player's frame is painted the first time it is shown and kept across restarts, in
  a bounded store; each player has one small texture, written only when his frame changes.
- **Read, never written.** `anim.ts` reads the snapshot and the event history; it never
  touches the match or its dice. The same snapshot gives the same picture after a seek
  too, but for what is a player's own history: which foot is forward and the side he last
  turned to.

## The rugby match's players in basketball kit (`art/hooper/`)

Live in the lab since 23 December 2026
([#7](https://github.com/ch-leon/big-coach-basketball/issues/7)). Leon's call on the lab's
first players was that they were too far from the rugby game's; these replaced them.

They are drawn by the rugby match's own chibi painters (`src/labs/art/chibi/`, imported,
never edited, so a merge from nrl-sim brings its improvements here): the same heads, faces
and cuts, skin and cloth ramps, three builds, forearms, outline, and the same
reduction from a drawing at four texels to a match pixel down to two. The feet and spine use the twelve-beat stride
(`carryStride`). Each running arm swings from its own shoulder, opposite the leading foot.
In profile the upper arm and forearm keep the painters' lengths of 21 and 18 texels.
The forearm follows the upper arm through the turn. From behind, the hands travel past
the sides of the shirt. In the front view, keep the trailing arm visible beside the torso.
On the dribble the free elbow sits just outside the ribs. A relaxed hand with fingers
together folds back across the shirt. Both hands drop toward the middle for the
crossover and trade roles on the floor beat. The open hand used to call for a pass
stays distinct from this guard. As a fast-break
bounce runs ahead, the fingers stop short of full extension while the ball continues
on its original path. Keep the same hand on that bounce going into a crossover, even in profile ([#217](https://github.com/ch-leon/big-coach-basketball/issues/217)).

| File | What it does |
| --- | --- |
| `kit.ts` | What a footy player doesn't wear: singlet, bare upper arms, long shorts, crew socks, high-tops, the number (cream on a dark backing; dark on a light singlet), the ball |
| `poses.ts` | Every action as a few key poses, solved into joints from where the hands and feet are, with frames blended between them |
| `body.ts` | Puts one frame together, and says where the ball, hands, chest and crown are in it (`hooperAnchors`) |
| `cast.ts` | Who looks like whom: a hash of the player's identity, one look each for all twenty (`hooperMen`), no two haircuts alike among a side's ten (the starters pick first); the rugby game's finer details (`faceDetails`: the cut within a haircut, eyes, nose, whiskers, a scar, freckles or a missing tooth); guards lean and short, bigs broad and tall |
| `picture.ts` | What a frame shows (action, frame, view, left, moving, ball), the frames in each action, when the ball leaves or reaches the hands |
| `frames.ts` | Paints a frame when it is first asked for and keeps it in the rugby match's bounded store |

- **Not from the rugby game:** nobody wears a scrum cap, or has the swollen ear that goes
  with scrums.
- **Size.** A frame is 112 × 120 px, drawn at half scale like the rugby match's 88 × 84
  frame, with the same body in it; the extra room is for a ball held over the tallest
  head. The floor point is (56, 110), in the middle, so turning a player doesn't move him.
- **Views.** Front, side and back, each facing right and left. A left-facing frame is the
  mirror of the right-facing one with the number lettered backwards first.
- **The ball is in the frame** whenever he has it, between the body and the fingers, the
  dribble's bounce included: one bounce to a stride, so hand, ball and feet keep time.
  In the air it is the same drawing on its own (`paintBasketball`), turning faster loose
  than on a pass.
- **Changing hands** ([#217](https://github.com/ch-leon/big-coach-basketball/issues/217), 26 December 2026).
  The ball keeps its side as the picture turns. A moving carrier who turns 40° or more within a
  six-tick sample can plant and cross over once per 16 ticks. After beat three, wait for the next
  push. Beat six is still floor contact. A pass, strip or whistle ends the action with the dribble.
  A new dribble starts away from the nearest defender within 1.45 m. With space on a break,
  stretch the first two strides and push the ball ahead. These are drawing choices only.
  On an off-hand pickup he brings the ball in low with two hands, then through the middle
  in the first tick of his next action. The pose stops as soon as he lets go. A seek starts a
  fresh bounce, while consecutive single steps follow the transfer.
  Compare Red v Blue at seed 7 from tick 55 (drive) and 454 (stripped), then seed 10 from
  9350 (open break). The wider crossover and low guard add poses to the same bounded store.
- **Cost.** About half a millisecond to paint a frame and 2.5 KB to keep it. The store
  holds 8,192 frames or 16 MB, whichever comes first: one match at normal
  speed needs about 6,300 to 6,800, which nearly fills the 16 MB.

To review them, run the dev server and open `/src/match/hoops/view/review.html`: both
sides, then one player doing every action in all six views. Pick the player, slow it down
or step it. `?player=4&frame=4` opens it paused.

## Who does what, and where the ball is (`anim.ts`, `stage.ts`)

`pickAnim` chooses each player's action and frame from the snapshot and the moments just
gone. `Stage` puts the bodies and the ball in the picture; it has no Phaser in it, so
`stage.test.ts` follows the ball through a whole match.

- **Who.** A place on the floor shows the man the snapshot has in it (`players[i].man`), so a
  substitute has his own face, number and build. From the tick he takes the place he runs on
  from the scorer's table while the other man, now one of the bench, walks off, and a seek or
  a link to a later tick shows the same man as playing to it. `substitutes.test.ts` checks this.
- **Facing.** By the heading as it points on screen (`headingToScreen`, then `faceToward`):
  front, side or back, and left or right, with the rugby match's bands and some hysteresis
  so it doesn't flicker. Home attacks toward the camera and right, away up the screen and
  left. A body faces the hoop when shooting or holding the ball, the ball when defending,
  and where it is going otherwise.
- **Feet.** A stride covers the ground he covers (`ANIM.strideM`), so a planted foot stays
  put. He is always drawn on the sim's own spot, except while he dunks or is knocked down by one,
  as he runs on for another man, and at the scorer's table, where men the sim has waiting on one
  spot are drawn a body apart. A jump lifts him
  off his shadow, which shrinks.
- **Hand to hand.** The sim flies the ball from chest height to chest height. In the picture
  a pass is drawn in first, then leaves the passer's fingers and ends in the catcher's
  hands, arriving on the sim's tick. Where its path is cut (tipped, off the rim, a man
  turning under it) the gap closes over a few frames instead of jumping. A shot leaves over the head at the top of the jump.
- **Dunk.** A made shot at the rim by a big man, or by anyone on a break. He keeps the ball
  all the way up and is carried to the ring, so his hand is on it when the sim scores. A
  shot that will miss is a layup.
- **Tired.** Under 60 legs (`ANIM.tired`) a man with nothing to do stands with his hands on his
  knees, and runs head down with short arms. In a lab match that is about 4.5% of all the time
  men spend on the floor, nearly all of it late.
- **Free throws.** The men along the key have a stance of their own: they wait, get down as the
  shooter gathers and go up on their toes while the ball is in the air. Nobody guards anybody.
- **Gathering.** Layup or jump shot is settled as he gathers, from where his run will have
  taken him by the release (`gathersAtRim`), so he rarely changes his mind on the way up.
- **Rebound.** A man under the miss goes up, takes it out of the air and brings it down while
  the sim's ball is still falling to him, and keeps it. One further off, or late, runs to it
  and picks it up.
- **At a rim** the ball is drawn between the back of the ring and the front, so a make goes
  through the net.
- **The knobs of the picture** are `ANIM` in `anim.ts`. None of them is a match knob: nothing
  here reaches the sim.

Still a jump cut: a player who turns round with the ball swaps hands in one frame, as the
rugby match's ball carriers do.

Shadows and the rings under the ball handler are in `art/floorMarks.ts`.

## Dunks and alley-oops (`show/`)

A made shot at the rim by a big man, or by anyone on a break, is a dunk, and a dunk is a
show. None of it reaches the sim: the shot is as long as it ever was, and only the picture
of it is played slowly.

- **Eight of them** (`styles.ts`): tomahawk, hammer, star jump, windmill, through the
  legs, full spin, reverse and the head-over-heels flip, each with poses, a height (4.4 to
  5.4 m off the floor) and words of its own. The style comes from the match's own events,
  so a replay shows the same ones, and never either of the last two seen. A snapshot may name a
  `style`, which wins.
- **The choreography** (`choreo.ts`, `SHOW`): up fast, a hang at the top, the slam; then
  half a second on the ring, down off it, a strut at the camera, and back into the play by
  2.2 s, sooner if the ball is his to get. The man who contested it, settled as he takes off, is knocked down.
- **Time and the camera** (`hoopsScene.ts`, `LEAN`): at ×1 and slower the match plays at
  0.28 to 0.42 of its pace through the hang (`SHOW.slow`) and stops for 70 to 125 ms at the
  ring. The camera leans in to as much as twice its zoom. At ×2 and ×4 nothing slows. The same
  switch as [big shots](#big-shots-momentts) turns it off.
- **Effects** (`fx.ts`): the arena dims, cameras flash in the stands, the dunker has a
  light round him, copies behind him and a tail on the ball; at the ring a burst, a
  shake, a bent rim and the word for it. With *reduce motion* set, the slow motion, zoom,
  shake and flashes stay off. `ShowFx.lean` and `ShowFx.shake` are the scene's one camera director.
- **One call at a time.** The word has the screen to itself. A dunk he was fouled on says
  `AND ONE!` on the line under it, with his number and name, and not in a pop-up as well.
  Whatever small pop-ups are up go away as the word lands.
  Pop-ups stay the same size on the page while the camera leans in, and never pass the window's edges.
- **The reel**: `#hooplab?reel=all` (the *Dunks* button) plays every one at both ends, from the moment it opens;
  `reel=oop` the alley-oops; `reel=windmill` and so on one of them. It is not a match, so it
  has no banners, commentary, scout report or highlights, and the row for how to watch is
  greyed out; the choice made there is kept for the match after it.

**Alley-oops from the sim.** The sim throws a pass with `lob: true`, begins the shot on the
tick it is caught, and marks that shot and its events `oop: true`; the picture is made from
those. Every one that goes in is a dunk. One that misses, or is blocked, brings him down
without the ball.

**Blocks** (`ANIM.block*`): the blocker goes up (higher at a lob), the ball stays in the
shooter's hands until the hand gets to it and flies off from there, and the shooter comes
down. Only the block is called, not the shot.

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
  side of it, with a coach on his feet. On each sit the five of that side who are really off the
  court, with their own faces and numbers (`bench.ts`). A man sent for gets up and waits at the
  table; the one he replaces walks back to the seat he left. Who sits where is read off the
  match's substitutions, so a seek lands on the same bench as playing there. A man who has fouled
  out stays in his seat when the others jump up. `benchView.test.ts` checks all of it.
- **Moods.** After a basket or a steal the scoring side's fans and bench are on their feet
  for a couple of seconds and the other side's groan (`crowdMood`); at full time the
  winners'.

## Big shots (`moment.ts`)

Two kinds of shot from the floor are played at 0.4 of the pace, with the camera leaning in: one
that would put a side in front in the last minute of the last quarter or an overtime, and one still
in the air as the clock runs out in any quarter. About two or three a match.

- **It doesn't give the result away.** The shot is slowed the same whether it goes in or not. A
  make keeps the pace until it is through the net; a miss is back to full pace off the rim.
- **It never changes the match.** The scene gives the Runner less real time, so the same ticks are
  played, and pace and camera come only from what is on screen. A dunk's own show has the say
  while there is one. At ×2 and ×4 nothing slows. A shot from over 9 m is slowed without the lean.
- **Off:** the 🎬 button beside mute, in the lab and in the club's matches, kept on the device. It
  is off, and stays off, when the device asks for reduced motion.
- **The numbers** are `MOMENT`. None of them is a match knob.

## Camera

`cameraTarget` frames the half in play: the hoop attacked, the ball and everyone within
16 m of that baseline, players and hoop whole. When that is more than the window holds (a
fast break) it keeps the ball in, well clear of the edge. `panCamera` eases toward it, the
same at any frame rate; a seek, a step or a restart jumps. The zoom is the largest whole
number of canvas pixels per art pixel at which 260 × 150 world px (`SET_VIEW`, a half-court
set) still fits: a standing player is about 74 CSS px at 844 × 390. Upright the window is
capped at 350 world px high, and the panel takes the rest.

## Banners (`banners.ts`)

A strip in the bottom left corner of the court window, above the
[commentary](#commentary), in the side's colour, for what a pop-up over one player can't say. Built for
[#29](https://github.com/ch-leon/big-coach-basketball/issues/29).

| In order of importance | When |
| --- | --- |
| Closing | Three points or fewer in it with 30 seconds or less on the clock of the last quarter or an overtime; once in each |
| Foul trouble | A man picks up the foul that leaves him one from fouling out |
| Run | 8 points without reply, and again each time the same run grows by 6 more |
| Milestone | A man reaches 10, 20, 30 or 40 points |

- **One at a time.** Each stays up 3.5 seconds of match time and nothing cuts it short. The
  most important one waiting goes next, and one that has waited 6 seconds is dropped. A run
  that ends, or a man who fouls out, while his banner waits never gets it.
- **Seeking.** `readBanners` reads every tick in turn, through the controller's `onStep`,
  which runs in a seek's replay too. So a seek shows what playing to that tick shows.
- **How often.** 3.1 a match over 60 lab matches (red v blue, seeds 1 to 60), 10 at most.
- **The numbers** are `BANNER` in `banners.ts`. None of them is a match knob.

## On a phone

`layout.ts` keeps the scoreboard, the court window and the panel apart at 390 × 844 and
844 × 390, with and without a notch's safe-area insets (tested). Pop-ups sit over the
player's head, clear of the ring (`popupClearOf`), and stay inside the court window; the full-time card lies over the window.
Every button and field in the lab, on the scout and full-time cards and on the club's match panel is at least 44 px each way
(`TOUCH_PX`), the lab's play, step, restart and speed buttons on one row at 390 px upright; text fields are 16 px so Safari doesn't zoom into them;
the canvas takes no scroll or zoom gestures and the page doesn't rubber-band. At 844 × 390 the
panel shows everything that plays the match without scrolling (`sidePanelHeight`); the sides, the seed, the Flag codes and the
reel are a scroll below. Panels end above the home bar, so a row scrolled past is never under it.

Three new pictures of players are painted in a frame (`PAINT` in `frames.ts`): when all ten change at once, some keep
the one they have on, for two frames at most. Some never wait: a man who has just come on, one whose hands the ball has just come into
or left (it is part of his picture), and everyone after a seek or a step (`paintTurns.test.ts`).

When the device asks for reduced motion there is no slow motion, camera lean, shake, flash, spark, dust or trail; the
crowd stands and sits without jumping, and pop-ups stay where they come up. It is read when a match opens.

`node scripts/phone-lab.mjs` checks the buttons and times the frames ([what it measured](basketball-phone.md)).

The scoreboard has room for 14 letters of a side's name (`nameRoom`): upright on a line of its
own over the fouls and the score. A longer one is cut to its last word, or to its first when both
sides end the same (`boardNames`), so Ceduna Oysters are Oysters.

## Highlights

Built for [#35](https://github.com/ch-leon/big-coach-basketball/issues/35), under
`src/match/hoops/highlights/`. The panel offers **Full match**, **Highlights** (about a
minute and a half) and **Result only**. Tests: `tests/match/hoops/highlights.test.ts`.

| File | What it does |
| --- | --- |
| `record.ts` | Plays the same seed to the end out of sight and keeps its events, with the clock and score at each |
| `moments.ts` | Picks the clips from that record: a pure function. Its numbers are `REEL` and `WORTH`; none is a match knob |
| `watch.ts` | The way of watching: when to cut, and running the match ahead to the next clip |
| `bar.ts` | The panel's row of buttons; the Highlights one counts the clips while they play |
| `measure.ts` | How long the reels take, over many seeds |

- **What is picked.** Full time and the last basket from open play always, and the points
  that forced an overtime, the basket or free throw that won one, and the last play of one nobody scored in; then, when the last minute (after an overtime, the last
  overtime's) starts with the sides within six points, its baskets, free throws, steals
  and late misses that mattered; then the best basket of each quarter and overtime; then the best of
  the rest until the reel is full (97 seconds). A basket is worth more for capping a run
  of eight or more, taking the lead, drawing level, coming off a steal, finishing
  a lob (nearly always enough to put it in: 345 of 351 over the 200 matches below), a dunk, an and one, a three, a fast break or beating the buzzer, and a little more each quarter.
- **A clip** starts with the possession, 5.5 seconds before the basket at most, or just
  before the steal, and ends 1.6 seconds after. Two that nearly touch play as one.
- **Same match.** Every tick is still played, in order, by the same sim; between clips it
  is run ahead unseen. So the score, fouls and legs are right at each cut, and the result
  is the full match's.
- **At a cut** the picture comes up from black, what was sounding stops, and nothing
  skipped is heard or pops up. The banner and the commentary line are cleared: both read
  the skipped ticks (`Watch.skipping`), so they have the runs, the fouls and each man's
  points right, but neither says anything from them. A close finish is still called after
  the cut if it is still close. Result only shows neither. Tests:
  `tests/match/hoops/reel.test.ts`.
- **Length.** Red against Blue, seeds 1 to 200, at ×1: median 94 s, 10th percentile 91 s,
  90th 97 s, about 13 clips; the full match's median is 594 s. The twelve of them that went to
  overtime are no longer: 91 to 97 s.
- **Changing over.** Highlights and Full match carry on from where the match is, or from
  the tip once it is over. The choice holds for the next match, which then opens straight
  into it, past the scout report; but a link or Flag to a moment opens in full. Play at full
  time changes nothing, and Result only then brings back a full-time card that was closed.
- **In a club match** (`src/scenes/clubMatch.ts`) Highlights is how it opens. The scout report stays
  up until Tip off, and before that a tap on the row is only a choice. The last choice is kept in the career (`settings.watch`) and in the match's own record
  and a match picked up again carries on in it, at the stop he left it on. There is no way back to the tip once it is over, saved there or not (`match/club/watching.ts`).
- **After a call or a change of plan** the rest is picked again as the match goes on, not at the tap: that plays the match
  out unseen, about a fifth of a second on a computer, and longer on a phone. The same pause comes at the tip.

## The full-time card (`summary.ts`, `cardTab.ts`, `boxScore.ts`, `flowChart.ts`, `reasonsTab.ts`)

At the end of a match a card lies over the court window: who won, the player of the match,
and a row of tabs. Close puts it away, and so does scrubbing back.

- **Teams:** the score by quarter and the two sides' totals beside each other.
- **Players:** the box score, a line for each of the twenty and a total for each side:
  minutes, points, shots, threes, free throws, rebounds, assists, steals, turnovers, fouls.
  The head of each table stays put as its rows scroll. There is no column for blocks until
  the match has them.
- **Flow:** the lead through the match, home's above the line and away's below, with a mark
  at each quarter, the biggest run shaded and the last lead change ringed. A finger on it
  reads the score off. Under it, in words: that run and that change, how many lead changes
  there were, how often it was level, and each side's biggest lead.

The flow comes from `matchFlow` in `flow.ts`. A lead change is a score that puts a side
ahead when the other led last, level in between or not; the first lead is not one. A run is
points with none in between by the other side, free throws included; of two the same, the
first counts. Events carry no game clock, so a score sits as far along its quarter as its
tick does, stoppages included, and the words name the quarter, never a time.

- **Why:** up to three reasons the match was won, in words with the numbers behind them and
  what each was worth in points; the biggest thing that went the loser's way; the bench, on a line of
  its own; then the whole margin split into its parts. Won by three or less it says the match was close, and gives
  what mattered most either way. Under two points is not a reason.

- **Paper:** the Monday back page, a headline and three or four sentences on a page of newsprint.

The report is `backPage` in `words/report.ts`: what happened, how it went, who was best, and
one more thing when the match has one. `reportFacts.ts` reads the facts off the event log,
the flow and the box score, and picks the first kind of match that is true: a draw, a
buzzer-beater, an upset, a comeback, overtime, a blowout, a close one, a see-saw, one side
in front all the way, or none of those. Its numbers are in `STORY`: they are the paper's,
not match knobs. The lines are in `reportLines.ts`, and a line may only claim what its
blanks hold. Headlines and openers are dealt in turn by the seed, so the next match never
has this one's. An upset needs the two sides' ratings, which the lab has. A career match is
told the same way at the top of the club's match report (`page` on the match result), by the
club's nicknames. Its seeds are not in order, so there a headline can come round again, and a
side with a volunteer in its five is never called the favourite.

The split is `splitMargin` in `insight/reasons.ts`. A shot is worth the match's average:
what both sides scored from the floor over the shots they took.

| Part | What it was worth to a side |
|---|---|
| Twos (not on a fast break), threes | The gap in points a shot, over the average number each side took |
| Fast breaks (twos; a three on the break is with the threes) | What each side scored on them over what as many average shots bring, one less the other |
| Free throws | Those made, less an average shot for each trip that took a shot's place (an "and one" did not), one less the other |
| Turnovers, offensive rebounds | One average shot for each more or fewer |
| Everything else | The mix of twos and threes, more possessions, and those that ended with no shot |

These add up to the margin exactly. The **bench** is not one of them: its points are already
in the parts, scored by other men. It is measured on its own (points a minute against the
other bench, over the average bench time, and not what it let in), it is never one of the
reasons, and its line on the tab says that the figure is over the
same minutes and that its points are counted in the parts already. The parts say where the points came from, not
what caused them: a steal that ends in a lay-up is a turnover for one side and a fast break
for the other.

The player of the match is chosen by the rule in the match spec's
[§13](basketball-live-match.md#13-contract-with-the-club-shell) (`playerOfMatch` in `totals.ts`).

A tab is a `CardTab`: a short label, a `draw` that is given the finished match (`FullTime`:
the last snapshot, the events, both sides' totals, the player lines and the player of the
match) and the room it has, and its own styles. To add one, write it in its own file and
put it in `TABS` in `summary.ts`; the row has room for six on a phone upright. `draw` runs
again when the phone is turned. When a tab is longer than the card, an arrow at the foot
says there is more below.

## Sound

Built for [#9](https://github.com/ch-leon/big-coach-basketball/issues/9), under
`src/match/hoops/sound/`. Every sound is made in code, as the rugby match's are; there are
no recordings. How it sounds has not been signed off: only a person can hear it.
Tests: `tests/match/hoops/sound.test.ts`.

| File | What it does |
| --- | --- |
| `cues.ts` | Decides, without making a sound: what falls due between one frame and the next, and how loud the crowd is. Its numbers are `SOUND` |
| `presets.ts` | The sounds as tones and bursts of noise, how often each may repeat, and the mix (`PRESETS`, `MIX`) |
| `player.ts` | Makes them with WebAudio. Opens on the first tap; what is asked for before that, or while muted, is dropped |
| `booth.ts` | Listens to each frame while the match is played, and hushes everything when it isn't |
| `mute.ts` | Remembers the lab's mute button on this device, apart from the club game's sound settings |

| Sound | When |
| --- | --- |
| Bounce | The dribble's picture reaches the floor; softer standing still. A ball left to drop sounds its own, longer bounce |
| Pass, catch, slap | The ball leaves a hand, reaches one, or is knocked away or stolen, as drawn |
| Net | A make, on the frame the net swishes |
| Rim | A miss, on the frame the rim rattles |
| Backboard | A layup going in, and a miss from close in or a heave |
| Dunk | A make by a man drawn dunking |
| Squeak | A man at a run brakes or turns hard, about once every two and a half seconds of a match |
| Whistle | A foul, a dead-ball turnover and the start of a quarter. A steal is played on |
| Shot-clock buzzer | A shot-clock turnover, then the whistle |
| Horn | The game clock reaches nothing, even with a shot still in the air |
| Crowd | A murmur; up for a basket (more for the home side, a three or a fast break; less for a free throw) and a steal; a little for a shot in the air; rising through the last 45 seconds of a match within five points; the winner's roar at full time |

- **Heard with the picture.** The dribble, the hands and the shoes are read from the
  scene's own `Stage`, and an event sounds when the time on screen reaches its tick, not
  when the sim steps to it.
- **Silence.** A pause, a step, a seek, a scrub or another browser tab stops everything
  within a tenth of a second, and so does the Flag prompt. What a seek passes over is
  never played.
- **Speed.** Sounds keep their own length and pitch at any speed. Each has a shortest gap
  before it may repeat, in real time. From ×2 the squeaks and passes go, and at ×4 the
  catches and drops too.
- **New events.** A kind `cues.ts` doesn't know is silent. A stoppage the officials
  whistle (a timeout, say) is added to `WHISTLED` there.
- It only reads the match: nothing in it reaches the sim or its dice.

## Commentary

Built for [#36](https://github.com/ch-leon/big-coach-basketball/issues/36), under
`src/match/hoops/words/`, with the strip in `view/ticker.ts`. The words follow
[tone.md](../hub/tone.md). Tests: `tests/match/hoops/commentary.test.ts`.

| File | What it does |
| --- | --- |
| `words/commentaryLines.ts` | The bank: every line, by moment |
| `words/commentary.ts` | Decides which moment an event is, which line it gets and whether there is time to say it. Its numbers are `CALLS` |
| `view/ticker.ts` | One row along the foot of the court window; gold for the big ones. Whatever else sits at the foot of the court window is placed with `aboveTicker(l)`, as the full-time card and the banners are |

- **Which moment.** Read off the event, the score and the clock: a basket can be the lead
  changing hands, a run, one on the horn, one in the last minute, or just a corner three.
  A dunk is called when the picture shows one (`isDunk` in `anim.ts`).
- **What gets said.** Each moment has a weight. A line keeps the strip long enough to read,
  a bigger moment may cut in sooner, and what is still waiting goes stale. From ×2 the
  strip shows only baskets, steals and bigger.
- **Beside a banner.** While a man's points are up on a [banner](#banners-bannersts), the
  call of that basket is of something else.
- **No repeats.** The lines of a moment are dealt like a shuffled pack. A routine moment that
  has used its pack says nothing; only a big one deals again.
- **The same match, the same words**, played, stepped, scrubbed or opened from a Flag. The
  pack is shuffled from the match seed by its own generator, never the match's dice.
- **Screens.** There are about 14 a match. At most one every two minutes of match time is
  offered a line, and only when nothing bigger is going on: about four a match are spoken of.
- **Playing the clock.** The match sends no event when a side holds the ball for the last shot
  or sits on a lead, so `Commentary.holding` reads it off the clocks, the score and the man
  standing there with the ball, by the rules in `endgame.ts`, once a possession. A rule that
  changes there has to change here.
- **A kind of event** the bank doesn't know is passed over; the tests fail when the match
  sends one with nothing to say of it.
- **A new line** has to be true every time its moment comes up (a word on how open a shot was
  belongs under an `open` key), and fit `TICKER_FIT_CHARS`
  with the longest names.
