# Match player art and live integration

The approved character art and close-contact poses render in career matches
and `/#lab`. [Release PR #584](https://github.com/ch-leon/nrl-sim/pull/584) records
the independent review, final-candidate checks and verified deployment. The
validation notes below retain the original local handoff evidence.
`/#artlab` preserves the isolated studies,
loaded before career setup or storage, including the previous-art comparison.

Leon approved the baseline including the leg correction on 11 November 2026 and
requested a playable build in a new Astra session. Continue with the
[release handover](../handoffs/match-art-playable-build.md). Transition polish
and big-moment animation work follow that release and phone play-test.

## Live match integration

- `MatchScene` paints stable player identities in reusable 44×42 textures. Kicks,
  fends, dummy-half pickups and celebrations share the approved head proportions.
  Catches keep the running legs, then tuck into a carry after four simulation ticks.
- `LiveView` draws only the carrier and defenders named by the sim in a shared
  contact layer. Arrivals follow recorded join ticks. Low tackles, dominant hits,
  wraps, breaks and legal one-on-one steals follow the recorded result. Real field
  movement remains authoritative.
- The optional League art trial (#1421) uses the same participants and layout.
  At contact, the grip starts on the carrying arm and moves in with the brace.
  At the end of a wrap the hand meets the first play-the-ball pose. A bump
  returns the ball to the runner, a strip moves it to the first defender, and
  a released offload leaves only the flight or the receiver drawing the ball.
  The grip also sets the spot to keep clear of foreground shirts. A clamped
  event label can move to the side to leave the tackle visible.
- On a trial play-the-ball (#1411) the last held pose has already put the
  oval on the ground. The independent roll starts at the heel with zero lift.
  It turns along the grass and follows the actual dummy half into the pickup,
  including the last fraction of a tick. The ball's ground coordinates and
  velocity still drive the camera. During a close overlap a foreground shirt
  clears just the silhouette of the active player at the ruck. Original pixels,
  sort depth, ring and shadow stay in place. A pause or seek reconstructs the
  same play from its snapshots and the observed roll release.
- Trial fatigue (#1419) uses the existing legs bands. A tired runner lowers
  the shoulders and shortens the arm swing. A spent runner sinks further,
  breathes through an open mouth and braces above the knees when stopped
  off the ball. Keep the stride, boot contacts, carry grip and blink timing.
  Paint expression details on the mounted face so the cached head stays clean.
- In the League trial (#1408), a carrying sidestep loads, plants, drives
  and recovers across the recorded step interval. The signed cut sets the
  shoulder lean. Jogging shortens the free arm's swing and the last braking
  step keeps its support as speed drops below the idle threshold. Without
  recorded distance the old stride remains available. A runner turning
  side-on keeps the ball on the same side of the hip. Streaks, dust,
  sidestep marks and chasing players' stamina bars pass behind the shirts.
  The runner's own bar stays in front. Both the lab and live playback
  clear the shared ground marks on every frame, including fallback.
- The trial kick (#1423) uses one contact point for the final drop, boot,
  free ball and start of the trail. Plant the supporting foot before
  swinging through. The kicking leg rises after contact, staying low for a
  grubber. The last beat of the goal routine includes a drive, a stride and
  a plant over the stationary tee. The free ball takes over at the strike.
  Its visual offset returns to zero within four ticks. Ground position,
  lift, spin, camera and outcome still come from the match. Rebuild the
  contact point from the recorded kick when seeking straight into it.
- Every kick shares one swing (`src/labs/art/trial/swing.ts`, #1618): gather,
  load, drop, contact, drive, extend and step down. The support boot is fixed and
  the hips stay just ahead of it, within 6 px, throughout. Punt, grubber, drop kick and
  goal kick differ only in their key poses; the strike points stay in `strike.ts`.
- Only an awarded scorer who still holds the ball uses the trial finish
  (#1424). At the award, replay the last carry or catch using the stored
  distance and catch tick. Turn into the in-goal, roll the oval flat under
  the hand, then support the rise with the other arm. The last grounding
  and first rise pictures match, as do the final rise and the first beat
  of each celebration. The match chooses the reaction and the teammates.
  A held-up tackle stays a tackle. No replay history is required.
- Keep the scorer visible across the dive. Cut only the overlapping ink
  from closer shirts, put an obstructing touch judge or corner flag behind
  the scorer for that draw and clear the try shout to the side if needed.
  Restore the ordinary layer order on the next draw or mode change. The
  existing whistle, score, reduced-motion setting and restart still apply.
- Contact variety (#674): the picture is chosen from the snapshot's own geometry,
  not a hash. `contactApproach` takes the line from the first defender to the
  carrier against the carrier's heading (the sim's own tackle-angle geometry):
  a cosine of at least `APPROACH_FRONT` (.6) is front-on, below `APPROACH_BEHIND` (0)
  is from behind, between is from the side. `contactVariant` then picks the picture:
  a held tackle is the front-on wrap (`square`, with the quick `low` stop), the
  `drag` (a man on the hips from the side, knees trailing, while the runner's legs
  pump a stride or two before he goes down) or the `ankle` tap (a dive at the boots
  from behind; the runner pitches forward over them, or back over the top when a
  second man hits him from the front). A big hit from the front is the `stop`
  (folded over a square shoulder, boots off the turf, flat on his back with the
  tackler driving through on top); from the side it keeps the backward recoil. A bust
  is the `bump`: a dropped shoulder, the defender rocked back, spun right round on his
  heels (`turnBody`) and dumped, drawn for `BUMP_TICKS` (8) instead of four. A strip
  is unchanged. Men joining after an ankle tap or a drag come in front. The variant is
  read from each tick's snapshot alone, never from the fold: a held pair moves
  together, so it holds for the whole hold and fall, and pause, seek and replay draw
  the same picture. Over the whole seed-11 lab match (161 contacts): square 77,
  drag 39, bump 18, stop 15, ankle 11, strip 1. The only contacts that change picture
  while drawn are late busts out of a hold, which turn into the bump as they happen.
- Falls and releases fit the actual ruck duration. Defenders return to their real
  positions before play-the-ball; a bust returns to individual movement after the
  bump's eight ticks, a steal after four. Possession is drawn once, in the holder's hands, with a separate
  sprite for a flying or loose ball.
- Contact snapshots include join, result, phase and release timing. Skipped display
  frames, replay, seeking and resume do not need to have observed the first hit.
  Old recordings without contact references use individual character poses.
- A successful open-play step carries the signed jink, the defender's line to the
  runner before the cut, and both players' timing in their snapshots. The carrier
  uses the grounded carry cut over the jink's four ticks. The beaten defender
  reaches into the vacated lane, balances, and stands
  ready again by the end of his twelve-tick lock. The same projection applies
  when the ends swap or the view mirrors. The carrier's cut ends on release or
  contact, and ordinary pictures apply to snapshots without the step facts.
- Appearance uses the existing player ID mapping and follows interchanges.
  Build, height and head (#643) are a pure function of the player's id and his own
  squad position (`appearanceFor(id, position)`; the match builds `castLooks` from
  both sheets' rosters and benches): props and locks are stocky, fullbacks, wingers
  and centres lean, second-rowers athletic or stocky, the rest by hash. Height is
  −2…+2 rows by position (second-rowers tallest, hookers and halves shortest), carried
  in the shins: painters draw the approved 40-row figure and `stand` fits it to the
  42-row frame with the boots on row 37, repeating or dropping shin rows; the shared
  contact picture lifts each upright man's skeleton the same way (`standTall`).
  All eleven head styles are reachable, about one player in eleven each.
- A fend (#644) is drawn on the run cycle: the legs stride with the odometer while
  the near arm locks out straight, palm first, and the ball goes under the far arm.
  Away from the shared contact picture a tackle and a beaten or tackled man have
  three beats over the pose's last frames (reach, wrap, drive low; jolt, rock back,
  regather). The `sleeves` pattern has a trim cuff across the upper arm. From
  behind, each player shows a 3×5 number (the hoarding digits in
  `art/match/font.ts`) on a plain panel, painted after the arms so they pass behind
  the jersey. Nothing in a save carries a jersey number, so `castLooks` gives each
  man his place on the match's team sheet: starters by slot, the bench after them.
  Ruck, kick and celebration poses keep the plain back.
  Simulation-tick frame selection keeps pauses and replays consistent. The CPU
  frame cache is capped at 768 (7 KB a frame, 5.4 MB; #646: a whole match draws about
  3,600 distinct frames, and a lookup misses one time in twenty at 768, one in nine at
  512); each fixture owns one texture per player and one contact texture, all freed at
  scene shutdown. A miss is a 0.1 ms repaint; the cost that scales with players is the
  upload of a changed pose (about seven a tick), so a frame is looked up and uploaded
  only when an actor's picture changes. The team rings are painted once per side as
  pixels (`ringTexture.ts`, 4 texels per art pixel, hard-edged) and drawn as Images
  sharing one texture, not as 36 Graphics redrawn every frame.
- Facing follows the heading as it moves on screen, not the field axes (#629):
  `screenFacing` projects the sim heading through `fieldToGrid` and `gridToScreen`;
  up the screen shows the back, down it the face, and a leftward heading flips the
  sprite. The player picture, the contact layer and the held ball's hand all use it.
  Within 0.2 of an axis (`FACING_BAND`, about 12°) the previous snapshot's heading
  decides, so a run along a boundary holds its view; no view state is stored.
- The run cycle follows ground covered, not time (#630). `LiveSim` keeps an odometer
  (metres each player has run under his own steering) and puts it on `PlayerSnap`;
  only the view reads it. `strideFor` takes one six-frame cycle per `STRIDE_METRES`
  (4 m, two steps), so a jog and a sprint plant their feet over the same ground and
  9 m/s shows about two-thirds of a frame a tick. Below `JOG_SPEED` (3 m/s, averaged
  with the previous tick) the stride ramps in with shorter jogging frames
  (`strideFrame` 6–11, no flight); under 0.6 m/s the feet plant.
- Each leg goes contact, support, push-off, trail, knee lift and reach, the far leg
  half a cycle behind, so beats 2 and 5 are flight with both boots off the turf.
  The far arm pumps against the near leg and the near arm against the far leg; a
  carry keeps the ball tucked while the far arm swings. Standing players breathe
  over two frames (the chest rises a pixel). In the 88 px art a man standing out
  of the play also makes small movements on his own clock
  (`src/labs/art/trial/standing.ts`, #1724): ten shared pictures, the full set only
  while the ball is dead, and just a weight shift or a look from 15 m away while it
  is live. Only the side without the ball points, so no arm reads as a call for a
  pass (#672). Proportions, palette and the 44×40
  frame are unchanged. Run and carry pictures key on the stride alone and idle on
  its two breaths, so the busiest five seconds of seed 11 request 465 distinct
  frames, inside the 512-frame cache (407 before the jogging frames).

Contest odds, RNG, movement, fatigue and strip rules are unchanged. Portraits and
grounds characters remain a later art pass. The larger head catalogue stays
available in the match since #643; existing careers keep their skin, hair colour,
beard, tape and boots. Some players changed look once with #643: about half changed
head style (a legacy style over its 1/11 share passes the rest to the six new ones),
props, locks, second-rowers and outside backs whose hashed build disagreed with their
position changed build, and everyone gained a height.

## Review

Run `npm run dev`, then open `http://localhost:5173/#artlab`. Compare the same
carry, pass, catch, contact, landing and play-the-ball in the current and proposed
art. Both panels use the same actors, clock, carrier path, kit colours and pitch.
During contact, the prototype uses a shared coordinate space for both bodies so
the defender's hands stay at the carrier's chest at every camera size.
The proposed sprites have a taller silhouette; both use the same integer pixel
scale (2× normally, 3× close up).

Choose the receiver's build, hair/headwear, beard and wrist tape. The head strip
is also clickable. Turn players switches front/back views. Beat buttons pause
at an action; the scrubber, replay, speed and Pass now controls allow closer
inspection. Arrow keys move the attacking lane. Reduced motion starts paused.

Study 02 uses larger three-quarter faces, with two readable eyes, broader hair
shapes and visibly padded headgear. Ponytail and flat top join the original nine
head choices. The receiver now keeps moving through the catch, tucking into the
carry after 0.2 seconds instead of holding until the next staged beat.
Neutral two-pixel mouths have stronger contrast than cheek shading, including a
small skin gap in beards; expressions remain reserved for a future animation pass.

**Nine-player test** shows a fixed illustrative cast in the same kit, with no
names or possession markers. Play/pause, scrub, turn, close up and comparison
still work. Change positions rearranges the same characters without changing
their looks. This cast is authored for the study; it does not assign new hair or
colours to existing career players.

**Study 03 / Tackle replay** loops the approach through play-the-ball. A single
pose clock drives the plant, contact, wrap, backward drive, descent, grounded
hold and release. The defender clears the carrier before play-the-ball. Heads
and appearance mappings use the approved Study 02 artwork. Pixel frames are
cached at 20 fps; keyframe sampling is deterministic when scrubbing or changing
speed. This first coordinated sequence remains available as **Original wrap**.
This sequence records the first visual review, before live integration.

**Study 04 / Tackle situations** adds two- and three-defender tackles, a quick low
stop, a dominant hit, a late tackle break, a one-on-one ball steal and an upright
wrestle. The standalone export now opens here with Current and Prototype visible:
side by side on desktop, stacked on a phone, using the same scenario and clock.
Current uses the existing sprite artwork in this rehearsal, not a live-match recording.
Outcome and follow-through buttons,
slow motion, scrubbing and two deterministic footwork/landing variations let each
situation be reviewed at phone size. The carrier stays visible between the high,
low and far-side defenders. Heads tilt with falls; release is staggered. Breaks
and steals run on without a play-the-ball, and the possession marker follows the
new holder on a steal.

These are authored rehearsal snapshots, not recordings of live matches. They
exercise the same exact-participant contract now exposed by `LiveSim`:

- `Snapshot.contact` names the carrier, actual joiners in arrival order, their
  appearance identities and the contact's starting tick.
- Contact outcome events carry the same references, including the final group
  on a late break or completed tackle. A strip names its single defender.
- `advanceContactAnimation` folds those snapshots, preserving join times and
  selecting from the recorded result. A short completed one-man hold can use
  the low-tackle artwork; it is a visual subtype, not a new simulation outcome.
- The current ball holder remains authoritative. Unknown legacy contact data
  falls back to ordinary player art; the view never infers participants from
  distance or rolls another outcome. The visual variant is read from the
  snapshot's positions and headings (#674), never the match RNG.

The snapshot/event additions are render metadata only. Fends, offloads, contact
errors, touch and scoring in contact use individual character poses; the shared
contact selector cancels on unsupported outcomes.

**Study 05 / Close contact** brings the defender's shoulder into the runner's
chest or hips during the grip. Torso overlap is intentional; heads tuck beside the
runner, and some of each defender can be hidden during the collision. Arms have
two short bent segments and a maximum reach, including while joining or releasing,
so they cannot stretch across a gap. The carrier absorbs each actual arrival
through the trunk and knees with planted feet. Dominant hits recoil more sharply,
and completed tackles drop into a quicker, tighter landing. The outcome, join
order and possession still come from the same snapshots. Current/Prototype
comparison remains the default.

**Footwork correction:** contact poses now constrain each thigh and shin to five
world pixels and total reach to 9.5, matching the normal character's proportions.
The standing contact keyframes lower the hips and upper body by four pixels,
removing the previous taller stance when a tackle starts. A boot
slides toward the moving hip once its planted position is out of reach, preserving
its ground height. The knee follows its authored bend continuously and stays above
the sole while falling. This applies to both legs on the carrier and every actual
joiner, after posture and docking, in the study and live matches. Close body
contact, appearance, ownership and simulation timing are preserved.

In an open-play offload the actual carrier braces under the tackler and frees
one hand in the direction of the pass. The tackler stays on his approach side
with his feet near their field positions and finishes the contact as play moves
on. The shared pose hands the single ball from the carry into the launched
flight. The real receiver, interception or spill uses the regular handling art.
The contact ends on a whistle, turnover, interrupted flight or release of the
pair's locks. The offload snapshot carries the real flight timing and aim so
replay seeks can reconstruct it.

For a standalone HTML artifact, with fonts and artwork included:

```sh
node scripts/export-art-preview.mjs /tmp/nrl-art-preview.html
```

## Study 06 Chibi lineup

**Art lab only** ([#1400](https://github.com/ch-leon/nrl-sim/issues/1400), 12 December 2026).
Run `npm run dev` and choose **Chibi lineup** in `/#artlab`, or open
[`/?chibi=88&facing=right&detail=4#artlab`](http://localhost:5173/?chibi=88&facing=right&detail=4#artlab).
On the dev server, copy the address after changing the drawing, direction or
magnification to repeat that view. For offline review, open the standalone HTML
export above and select **Chibi lineup**. The top row stays at 1× while the
pairs below show the same pixels at 4× or 8×. The four earlier studies remain available.

Expand **Compare squad and card portraits** for [#1413](https://github.com/ch-leon/nrl-sim/issues/1413).
The study fits both the current 48 × 52 portrait and an 80 × 80 bust into
28 × 32 squad slots and 56 × 54 card slots, beside the half-scale 88 pitch
player. Five fixed profiles share one strip. A free agent wears a neutral top.
The bust uses the match head with the existing card expression. This separates
four pairs that shared identical pixels with a common expression, giving
816 distinct native images in one strip. Compare faces with the names covered
and check tall headwear in the real layouts before choosing a replacement.
The study leaves career portraits and pitch expressions unchanged.

The baseline is [main at 7b502fc](https://github.com/ch-leon/nrl-sim/commit/7b502fc8aaa7cdc565f5a88150f7bc50fe983458).
**Released** calls `drawLivePlayer` with a planted carry (frame 0, stride −1,
`front`, possession). Its face turns further sideways and both hands support
the ball. **Chibi** uses the [Player study](https://github.com/ch-leon/nrl-sim/tree/e1dedca57dc449855e70d9da3d9446923b7e45fa/docs/design/chibi)
three-quarter ready pose. The near arm holds the ball under the hand. Both views
use `appearanceFor(id, position)` and mirror the whole drawing about the same foot.

| Drawing | Right-facing ground point | Size at 1× |
| --- | --- | --- |
| Released and native 44 × 42 | (19, 37) | 44 × 42 |
| 88 × 84 | (38, 74) | 44 × 42 |
| 176 × 168 inspection source | (76, 148) | 44 × 42 |

Both start from Harbour navy `#263f73`, red `#e43146` trim and a V. The released
kit derives dark shorts. The study adds pale `#f6f5fd` shorts and piping inside
the V, with a `#191629` contour. The 60 × 64 head takes about two fifths of the
figure. Native uses a separate 15 × 16 face and a wrist-tape accent. The larger
drawings group highlights around the brow, hair, shoulders and studs.

The taped halfback (`demo-792`) has swept brown hair and a cheek patch. The
prop (`demo-978`) has a broad stance, curls and a beard. The winger (`demo-132`)
has longer legs and tied braids. The hooker (`demo-38`) drops his hips nine
source pixels and leans forward under a padded cap. The lineup leaves career settings alone.

**16 December 2026 · Approved for implementation.** [Leon selected 88 × 84](https://github.com/ch-leon/nrl-sim/issues/1412#issuecomment-7757433542)
at half scale, foot (38, 74). This resolves the open pitch size question.
The larger drawing retains the brow, grip and kit detail at the same footprint.
Build new players and strips around it. Retain native 44 for comparison and
the earlier renderer for fallback. On 17 December the owner selected this art
as the permanent [career default](../plans/2026-12-chibi-art-and-animation.md#try-a-scheduled-league-match).
The game loads it on developer and release builds and caches it for offline play.
[Matched gameplay and phone checks](../status/2026-12-chibi-art.md) track readiness for release.

Run `npx vitest run tests/labs/artComparison.test.ts` for the cast and frame checks.
With the dev server running, `node scripts/e2e-art.mjs` exercises both directions,
all sizes, address reload, storage isolation through exit and the earlier studies.
The WebKit portrait job also checks the lineup and saves its comparison images
in the `chibi-lineup/` folder of the `e2e-webkit-portrait` artifact.

## Compatibility and scope

- `appearanceFor(id)` preserves the existing 12-entry look mapping. Extra body,
  tape and boot choices use a separate, version-labelled hash. Extending the new
  head catalogue does not change legacy assignments.
- New heads are preview overrides; there is no save migration or career editor.
- The renderer paints only requested frames, cached by the scene, rather than an
  atlas containing every possible cosmetic combination.
- Eleven head options, three builds, two three-quarter views (mirrored for left),
  and dedicated carry, brace, wrap and grounded poses are covered here.
- Portraits, grounds characters and a persistent appearance editor remain later work.

## Validation

`tests/art/prototype/player.test.ts` checks legacy identities, distinct looks,
frame bounds across 3,564 combinations, continuously moving catches, possession
through the passage, and stable identities through the recognition loop.
`scripts/e2e-art.mjs` checks the controls, unchanged current-art baseline, save
isolation, both studies, the tackle loop, reduced motion and three viewport sizes.
`tests/art/prototype/tackle.test.ts` checks joint continuity, maintained contact,
release, possession and frame bounds across heads, builds and viewing directions.
Point `E2E_URL` at the dev
or production preview server and set `CHROMIUM_PATH` to the browser executable.
Screenshots are written outside source control under `E2E_OUT`.

`tests/match/view/contactAnimation.test.ts` checks exact arrivals, outcome selection,
possession transfers, deterministic variation and old-recording fallback.
`tests/art/prototype/contact.test.ts` checks ownership, participants, continuation
after breaks/steals and sprite bounds across the new situations. The live-sim
tests check participant references against actual snapshots and verify that extra
render reads do not change seeded matches. Browser checks include all eight cases,
the three approaches (front, behind, side), and portrait/landscape layouts down to
360 pixels wide.

Contact-art regression checks also enforce short arms and close torso contact
through every situation, movement variation, fall and release.
They now cover both leg lengths and knee height at every sampled contact phase,
including compressed seven- and fourteen-tick live rucks and boot movement with
the hips.

`tests/art/match/livePlayer.test.ts` covers the remaining match poses and bounded
frame caching. Player-picture and live-view tests cover running catches, facing,
interchanges, participant visibility and single possession rendering. Live-sim
tests compare fresh snapshot selection with selection across consecutive ticks.
`scripts/e2e-live-art.mjs` runs real seeded matches, checks contacts and possession,
pause/seek consistency, desktop and phone layouts, scene texture cleanup, and the
career-match route. `E2E_RECORD=1` captures a real match passage at ×1.

Local verification on 11 November 2026: typecheck and production build passed;
all 3,039 tests in 248 files passed, including the leg-reach regression checks.
Chromium checks passed against the production
preview at 1280×800 and 844×390, including real two- and three-defender contacts,
breaks, steals and career playback. Scene restart kept the texture count at 59.
WebKit could not be installed here (browser-download hosts returned 403), so
Safari verification, independent review and CI/QA remain required before release.
