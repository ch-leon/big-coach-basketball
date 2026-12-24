# Match big moments — item 4

Status: integrated release candidate, 11 November 2026, tracked by
[issue #588](https://github.com/ch-leon/nrl-sim/issues/588). The character/contact
baseline shipped in [PR #584](https://github.com/ch-leon/nrl-sim/pull/584).
Items 3 and 4 now build on that released source (`35bdf67`), preserving its
subsequent fixes and progression/save work. The release PR records the combined
candidate's checks and publication status; prototype evidence below is historical.

## Goal and scope

Make kicks, high takes and scored tries immediately readable with the approved
characters. Keep persistent faces, proportions and short limbs. The animation
follows the sim's actual ownership, deadlines and outcomes; it never rolls or
predicts a winner.

Done when the kick clearly reaches the strike on the real release tick, a
successful high reception has a distinct airborne take and landing, and the
scorer grounds the ball, recovers and celebrates without an abrupt pose change.
Teammates can react differently without inventing a paired interaction; since #668 they
gather round the scorer to do it, each on his own.

## Implementation

- `moments.ts` paints punts, low grubber stabs, drop kicks, high takes, scored
  dives, recovery and individual celebrations. It reuses the approved head
  painter and short arm/leg solvers. Dives rotate the body and face together;
  turf flecks mark the slide. All images fit the 44×42 player texture (#643).
- The kick sampler uses real start, strike and unlock ticks. Frames before the
  strike keep the ball embedded in the holder's hands; the strike and follow-
  through use the real flying ball. Immediate goal kicks begin at the strike,
  without adding a wind-up or postponing the flight.
- Successful non-bouncing kick receptions are explicitly tagged at the three
  existing success paths: ordinary landing, won bomb contest, and won short
  kick-off. Ground grubbers, spills and other players get no high-catch tag.
  A fieldable high kick gets four ticks of empty-handed preparation. A clear receiver
  stays grounded. An opponent within three metres of the landing spot can contest
  the take. Both reach their high point on the award. The free ball and its trail
  meet the actual winner’s hands, or drop from the spiller into the bounce.
  A six-beat take/landing follows the winner only while he still holds the ball;
  new contact interrupts it. Its final frame matches the continuing carry.
- In the opt-in League player trial (#1423), a nearby named receiver looks up in
  the last 12 ticks. The plant and award still come from the live cue. The final
  free samples approach the larger face from above with up to four world pixels
  of correction per axis. The first touch stays on the regular hand anchor.
  A pair lifts opposite knees. Open hands separate on a miss and only the owner
  brings the ball to the chest. A foreground shirt softens around the hands.
  The trial trail tapers short of the ball and fades in 160 ms after landing.
  Marks, rings, shadows and camera timing keep the ordinary kick clock.
- High catches and celebratory hops lift only the actor image, by up to six
  world pixels. Shadows, possession rings, depth and simulation coordinates
  stay on the turf. No texture allocation is needed for height changes.
- The try phase identifies the actual scorer and his scoring side. The first
  ten ticks show the dive/grounding; the next ten bridge the sim's change from
  `dive` to `celebrate` with a rise. The scorer then joins the celebration.
  Teammates choose stable fist-pump, pointing, arms-up or knee-slide (#644)
  reactions from player identity and try time. No extra RNG, invented chest-bump
  partner or opponent celebration is introduced: `chestBump` stays drawn but
  unpicked, as it needs a partner. The holder keeps the only rendered ball.
- The scorer's reaction has a twin for each of those four (#1615, `tryCheer.ts`):
  fist pump or flex, point or cupped ear, arms up or jet ski, knee slide or bow.
  The same hash of who and try time picks the base action (unchanged, so the
  original renderer draws what it always did) and, from its next bit, the twin,
  which the match art draws. Twins keep both boots planted and the oval tucked,
  are drawn in the scorer's own frame and mirrored whole for either end, and in
  reduced motion hold the jet ski's chop and the ear's nod still.
  From behind, the bow is a shallower dip from the knees with the sweeping hand hidden by
  the shirt, so neither his hair nor his arm runs under the number.

## Snapshot contract and compatibility

`PlayerSnap` adds optional `kick`, `aerialCatchTick`, `tryTick` and
`celebrationTick` presentation fields. Kick/try facts are derived during
`snapshot()` from current state. Only `aerialCatchTick` is retained on the player,
written after a successful catch and read solely by snapshot/render code.
An old tag cannot affect a later pass or pickup because it must match the current
`caughtTick`, real holder and allowed pose. Older records lacking the new fields
retain ordinary pose sampling.

No movement, rules, contest probabilities, timing knobs, match RNG, saves or
appearance assignments change. The frame cache remains bounded (768 since #646) CPU
frames, with one reusable GPU texture per actor. Pause and seek sample from the
snapshot alone; no wall-clock animation state is accumulated.

## The mob and the slump (#668)

From the scorer's `tryTick` the view (`src/match/view/tryMob.ts`) draws his
nearest team-mates gathering round him: up to four, those within 10 m, the pull
fading out by 14 m and as a fifth man closes on the fourth, so nobody joins or
leaves in a single tick. Each comes in from his own side of the scorer and stops
2.6 m short, drawn at most 6 m from where the sim has him. They gather over 18
ticks, hold to 31 (28 before #1568), and are eased back by 48, two ticks before the try phase ends
(`live.tryTicks`, 50) and the conversion's positions take over. They run while
the view carries them and cheer on the spot otherwise, each on his own
(`fistPump` or `celebrate`, from his identity): still no hugs, handshakes or
chest-bumps, and no partner. Like the contact layout, this changes only where
they are drawn; the sim's positions, and the snap test on them (a body placed
more than 4 m in a tick), are untouched, and the offsets are interpolated
between ticks like any position. The worst drawn step through a try is about
10 world px a tick, under a sprinter's and far under a snap.

At the left end infield is towards the camera, so mates who stopped on their own side
of the scorer stood over his celebration: over 78 tries (lab seeds 1–12) a mate covered him
in about 41 at any tick of his reaction. Since #1568 each slot has its own place round him
there, at least 65° round from the camera's side (`MOB_OPEN`), on the side the sim walks that
slot to, and he comes round the scorer rather than through him. That leaves about 3 in 78
through the middle of the reaction, with the worst drawn step 2.0 m a tick (1.4 m before).
The right end, where infield is behind the scorer, is unchanged. The conceding side is not
moved: a beaten defender can still be in front for part of it.

The side that conceded slumps 8 ticks after the try: standing, hands on hips
with the head down (the pose painted for #667); on the move back to their
positions, the spent trudge (#666's level 2: hunched, head down, no spring).

## The scorer's shot (#1568)

The award's close-up let go just as the scorer began his reaction, so the celebration played
in the wide view. `src/match/view/tryShot.ts` holds the camera on him instead. It is worked out
from the snapshot on screen alone (the try phase and the man with `tryTick`), so a pause, a
seek, Skip or the end of a half cannot leave the camera behind, and a held-up carrier or a dive
that scores nothing never has a shot.

| | Value | Why |
| --- | --- | --- |
| On him | ticks 13 to 46 after the award | the grounding (0–10) keeps its framing; back out before the conversion at 50 |
| Zoom | two whole steps in from the match's (`SHOT_ZOOM_STEPS`), one fewer where he would not fit | he is held whole, hands up, in the band the overlay leaves clear |
| Across | on a short landscape phone, between the Replay chip at its widest and Play on (`shotMargin`) | the chip sits at his height there, and covered him at 667 × 375 |
| Pace | ×0.6 through the reaction (`SHOT_PACE`), at 1× with key moments on | about 4 seconds from award to conversion, up from 2.9 |
| Speeds | no extra time above 1×; no shot above ×2 on screen | fast-forward stays fast |
| Reduced motion | no shot; the reaction still gets its extra time | |

**Timing.** Four seconds is the preferred length. The whole reaction plays once, in about 2.3
seconds, with nothing held or looped. Five would need the reaction at under half speed. It has
not been compared on a physical phone or with a first-time viewer yet; `SHOT_PACE` is the one number to move.

**Play on** sits over the speed control while a try is on screen. It steps the match to the
conversion: every tick is still played and every event still goes out. A post or crossbar
standing across him fades to 30% while the camera is on him. Only the view changes: over
full matches on lab seeds 1–12, every position, pose, event and score is the same as before.
`npm run e2e:webkit -- --try-shot-only` checks a career try at both phone sizes and saves a clip.

## Reactions (#667)

The big moments are no longer only the scoring side's. `PlayerSnap` adds
`reactTick` and `react` (`error`, `miss`, `bin`), the same kind of
presentation fact as `tryTick` and `celebrationTick`: stamped (`react()` in
`live/base.ts`) beside an event the sim already emits, never read back by the
sim, no RNG, and reported for `REACT_SNAP_TICKS` (40) after it. Nothing is
invented for the view; each stamp is a fact the sim has just announced:

| Event (emit) | Who | Reaction |
| --- | --- | --- |
| `error` (knock-on on a pass, ball lost in the tackle) | the man who lost it | hands on head |
| `drop` (a spilled kick) | the catcher | hands on head |
| `strip` | the carrier stripped (the event names the tackler) | hands on head |
| `conversion`, `penalty-goal`, `field-goal` missed | the kicker | hands on head |
| `sin-bin` | the culprit | arms folded, while `binned` |

`playerPicture` holds hands on head for `REACT_HOLD_TICKS` (24, about a second
at ×1) from the stamp, over his standing or running legs, and only while he is
free: not holding the ball, not in a tackle or other locked pose, and with no
opponent carrying the ball within 8 m (he is needed). A man stood still nods it
over two frames. The binned man folds his arms for as long as `binned` is set,
walking off or on the touchline; where he stands is the stadium's. A missed
tackle that led to a break is left out: the line-break event names only the
breaker, and the beaten tackler named by `break-tackle` is immediately chasing,
so there is no fact that says he missed *and* is free. Hands on hips, head
down, is painted for the conceding side after a try (#668).

## The goal kicker's routine (#669)

A conversion or penalty goal waits `goals.conversionTicks` (30 ticks, 1.5 s) from the
tick the kicker reaches his spot (`readyAt` on the conversion phase) to the strike, never
later than `goals.conversionMaxTicks` after the phase began. `goalStrikeTick()` in
`goals.ts` is that rule, and the sim kicks on it. `PlayerSnap.goalKick` carries
`readyTick`, `strikeTick` and `toward` (the posts' way along the field) on the kicker from
his spot to the end of the conversion: built in `snapshot()` from the phase, never read
by the sim, no RNG.

Between the two ticks the view (`src/match/view/goalKick.ts`) draws `goalRoutine`
(`moments.ts`), one pose a beat, the beats shares of the gap (`ROUTINE_BEATS`): the ball
set on a small tee (5 ticks at the sim's gap), stood over it (3), three paces back (4), a
look up at the posts, head back (6), a breath, chest up (6), the run in (6). From the
strike the sim's kick is drawn as `teeKick`: the drop kick's strike and follow-through
with the tee left on the ground and the real flying ball. He faces the posts throughout.
The tee and the stood-up ball are painted onto the frame after the legs take his
height, so they sit on the ground row for every build. Because the beats are shares of
the gap, the routine ends exactly on the strike for any gap; over 40 seeds (327 shots)
the gap was always 30 ticks, so every beat holds for at least three ticks.
Nines takes its goals as drop kicks; the tee is the picture asked for in #669, not a rule.

### Touch judges at conversions

Two touch judges stand behind the uprights at the end the try-scoring side attacks.
They use the same standing stance as the referee. They look up as the ball flies
with their flags at their sides. On the result tick they start lifting their flags
vertically on a make, or start two side-to-side sweeps at the waist on a miss before
lowering their flags. The snapshot carries the decision briefly into the existing
dead-ball interval so the judges can be read before the kick-off. The automatic
camera includes both judges and respects manual zoom and replay framing. The score,
clock and restart keep their existing timing.

### Touch judges in open play

The same two judges follow play from 0.9 m outside their assigned touchlines, one on
each side. They accelerate or brake to come level with the ball, capped at 5.8 m/s,
so kicks, passes and changes of possession can leave them a few strides behind. They
face where they run, look back infield at a standstill and carry their flags down by
their sides. Footfalls are sampled from distance covered, with a boot on the turf
throughout the jog cycle. The near bench and sin-bin seats sit further back on the
apron to leave the touchline lane clear.

After a try they head toward the corresponding uprights. If the try hold is too short
to get them there on foot, the touchline picture fades out and the pair fades in on
their usual posts. After the signal they jog out behind the dead-ball line to their
touchlines. The judges settle and fade at a half-time or full-time whistle, after any
conversion signal. The Match Lab and career playback carry their positions in the
fixed-tick snapshots, including scrubs and replays. Their movement has no effect on
the ball, rules, score or clock.

## The whistle: walk-offs and the golden-point huddle (#675)

`Snapshot.phase` reports the phase of play, the tick it began (`since`, kept by
`LiveSim.step()` when the phase object changes) and `golden` once golden point is on.
Presentation only, like the facts above: the sim never reads it, and no RNG.

The view (`src/match/view/walkOff.ts`, applied in `liveView.ts` like the try mob) offsets
where each man is drawn and fades him; the sim's positions are untouched.

- **Half-time:** from the whistle both sides walk (2.4 m/s, the jog's frames) toward the
  tunnel, off the near touchline on halfway behind the benches, each side to its own half
  of it, and fade over the last 20 ticks of the sim's break (`halfTimeTicks`, 60). The
  second half's kick-off fades them in on their spots over 8 ticks, so nobody is seen
  where the sim puts them for the restart.
- **Full time:** for 60 ticks the winners celebrate on the spot, each his own way
  (`fistPump`, `celebrate` or `point`, from his identity), and the losers stand hands on
  hips or hands on head (#667's poses); then everyone walks off, the losers in the spent
  trudge (#666), fading from 136 to 176 ticks. A draw has no reactions. A man still holding
  the ball puts it down.
- **The beat before the full-time card (#1728):** the result is final, and saved, at the
  whistle. Only the card waits. `match:finished` carries `beatMs` (`fullTimeBeat`): 40 of the
  60 ticks at the speed being watched (key moments' slower pace included), so 2 s at 1×, 1 s
  at 2× and never under 0.5 s. The reactions outlast it because a slow device's frame clock
  runs ahead of real time. A tap anywhere, Enter, Space, Escape or Back opens the card at
  once. For 0.4 s after it opens they do nothing more, so a double tap cannot leave. The
  final's moment, the score count-up and the ladder start when the card opens.
- **The camera for it:** `whistleFrame` finds the spot with the most winners (up to five) and
  some losers (up to three), clear of the score bug and nearest the ball on a tie. If the
  match's own zoom cannot hold three winners and two losers it stands one step further out.
  After a late conversion the winners are nowhere near the ball. A pinch still has the camera.
- **Skip** has no beat. A Skip played in the Worker leaves this match where it was, so
  `whistlePicture` stands the men up at full time with the final score, and the winners
  celebrate behind the card.
- **Golden point:** in the break before it each side gathers in a loose huddle round its
  captain over 24 ticks: each man in from his own side of him, 2.2 m off, drawn at most
  12 m from where the sim has him. The sim does not know the captain; the halfback (slot
  5) stands in. The huddle fades over the break's last 10 ticks, and at the kick-off each
  side fades in huddled round the same man on its kick-off spots, holds, and spreads to
  its places by tick 34, before the kick at 40.

No handshakes, hugs or any paired interaction. After the whistle the sim stops stepping
(full time) or is held for the half-time and golden-point card, so the picture keeps its
own count of the ticks it has stood still at a break (`BreakClock`, at the playback
speed) and adds it to the sim's; it resets when the phase changes or the picture goes back.
The huddle's fade is on the sim's clock alone, so a card held over it keeps it formed.

Measured on seed 12 played as a final (the lab's `/#lab?seed=12&final=1`, level at full
time) at four frames a tick (`tests/match/view/walkOff.test.ts`): the largest step a man
makes between frames while he can be seen is 1.4 world px through half-time and full time
and 3.2 px through golden point's huddle and spread.

## Review

`match-moments-comparison.html` is a standalone offline comparison with shared
play/pause, scrub and speed controls and selectable scenarios. Both sides show
actual seed-1 moments from the same simulation ticks, in a closer camera view:

| Scenario | Event tick |
| --- | ---: |
| Kick-off / punt motion | 43 |
| High reception | 120 |
| Grubber | 1979 |
| Try, recovery and reactions | 2099 |
| Drop-kick conversion | 2209 |
| Another try and personal reactions | 7317 |

The before version is the completed item-3 source (`ff0b1dd`). Captures advance
the real game at a fixed simulation clock, with camera framing held for a useful
comparison. They are visual evidence, not a device frame-rate benchmark. The
production browser checks also exercise the ordinary camera and phone layout.

## Validation

The new art tests cover all moment actions, six frames, eleven heads, three
builds, front/back views, bounded limbs and exact landing/recovery joins. Sampler
tests cover actual strike timing, an immediate goal kick, ownership changes,
contact interruptions, the scorer's recovery, personal reactions and replay.
A real-engine test checks kick/reception/try facts and confirms repeated
presentation reads do not alter the match.

The baseline comparison sampled every snapshot for seeds 1, 7 and 42 over
10,000 ticks each. After removing only the four new presentation fields, all
positions, headings, poses, possession, ball trajectories, events, clocks and
scores matched the previous version exactly (30,000 matching ticks).

`scripts/e2e-moments.mjs` finds real moments rather than forcing outcomes and
checks pause/seek pixels, actor height versus grounded shadow/ring, one ball,
cache/texture stability and phone layout. The existing `e2e-live-art.mjs` also
checks contacts, transitions, texture cleanup and a real career match.

```sh
npx tsc --noEmit
npx vitest run
npm run build
npm run preview -- --host 0.0.0.0 --port 4176
E2E_URL=http://localhost:4176/ CHROMIUM_PATH=/usr/bin/chromium E2E_OUT=/tmp/nrl-moments/browser-production node scripts/e2e-moments.mjs
E2E_URL=http://localhost:4176/ CHROMIUM_PATH=/usr/bin/chromium E2E_OUT=/tmp/nrl-moments/live-browser node scripts/e2e-live-art.mjs
```

Local results on 11 November 2026: typecheck and production build passed;
all 3,054 tests in 252 files passed. Both production Chromium scripts passed,
including actual moments, per-player pause/seek consistency, grounded shadows,
one ball, phone layouts and a real career match. Scene restart kept 59 textures.
The offline comparison passed all six clips, shared seeking, play/pause, half
speed and 390-pixel stacked layout checks. This is not a deployed build.
Safari/device testing, independent review under [AGENTS.md](../../AGENTS.md#development-process) and the repository's CI/QA gates
remain release work.

## Integration

The transfer bundle supplies an item-4-only patch on `ff0b1dd`, and a cumulative
items-3-and-4 patch on the approved art source tree
`721cd0f3db64b138fa5bee04442b53c403f81c3b` (local checkpoint `d3c1f1f`). Choose the
patch matching the integration branch; do not apply both. Check applicability
and reconcile any release-session fixes rather than overwriting that branch.
The manifest records and verifies both patch paths to the same final source tree.

The original playable-build handover was completed in PR #584. Issue #588 owns
publication of these follow-ups. Portraits, grounds characters and an appearance
editor remain outside this animation pass.
