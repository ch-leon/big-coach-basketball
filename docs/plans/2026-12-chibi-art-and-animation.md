# Chibi player art and animation

**18 December 2026 · Implementation plan.** [Live tracker #1393](https://github.com/ch-leon/nrl-sim/issues/1393) · [Rebuild the player studio](https://github.com/ch-leon/nrl-sim/tree/e1dedca57dc449855e70d9da3d9446923b7e45fa/docs/design/chibi) · [Existing match art](../specs/match-art-prototype.md)

Can a coach recognise their halfback on the team sheet, watch him turn his back and still follow the ball through the next tackle? That is the test for this change. Use one team through a whole week, from selection and training to the match report.

## Direction and progress

**17 December 2026 · Default artwork approved.** Use 88 × 84 players at half scale with the foot at (38, 74), keeping the 44 × 42 pitch footprint and the existing camera. The game now selects this art and the matching portraits at startup, including release builds. The original renderer remains available for recovery. This supersedes the trial-only rollout in the historical notes below.

### Contact, deception and finishing

**18 December 2026 · Live animation pass.** Apply the stronger physical reactions to six more match moments. The simulation already records who was beaten, whether a dummy fooled anyone, which players contest a kick and when a tackle resolves. Use those facts to animate the play. The match clock, decisions, possession, scoring and random draws stay with the simulation.

| Moment | Read on the pitch | Original Reapers v Wolves reel, revision 40 (seed / tick) |
| --- | --- | --- |
| Big hit | The defender drives through the hips. The runner folds back with both boots coming up. Short rays behind the shoulders replace the white ring. | 11 / 7410 |
| Bump-off | An immediate bust loads the shoulder and knocks the tackler diagonally clear of the next stride. Keep his fall on the original side as the runner passes him. A stocky prop has a bigger effect on a leaner opponent. | 9 / 1321, Hunter Faleolo against Cruz Goalby |
| Dummy | Show the ball in both hands, withdraw it and keep running. Only a defender who bites dives into the passing lane and closes his arms on air. | 14 / 2461, Deakin Stampton against Wiremu Goalby |
| High catch | Solo and contested catches rise up to 18 world pixels above the ground shadow. A spill starts at the same palm as a clean catch. | 1 / 1566 and 9 / 6641 |
| Tackle break | A wrestle has already begun when the release is awarded. Defenders hang on through the drive, lose their grip in turn, drop to their knees and settle chest down. Keep them grounded through recovery. | 49 / 4014 |
| Try | The scorer extends with the ball, grounds it on tick eight and slides to a stop by tick thirteen. The existing celebration starts at twenty. The landscape try banner sits beside the score. | 12 / 2108, Xavier Stampton |

**Playtest follow-up.** In the 9 / 1321 replay the defender spun back under the prop’s boots. In 49 / 4014 the tackler appeared to fly away. Record the carrier’s heading and release point on each beaten defender’s 16-tick slide. The body and shadow follow the same fall through the change from the shared contact picture to individual players, even if a second tackle starts.

**Verification.** Run the seeded examples at normal speed, pause at contact and seek through the release. Mirror both ends and watch the oval through the handoff between individual and shared player pictures. Reduced motion keeps the quieter poses and suppresses the added spray, dive travel and extra jump height. Check crowded contacts and the try banner at phone size before release.

### Exceptional match moments

**18 December 2026 · Approved for normal play.** Career matches and standalone finals use all six highlights alongside the regular moves above. No setting or special URL is required. Additional variants can follow after playtesting. The renderer uses the action tick, player slot and team to make the same choice after a seek. Reduced motion skips the highlights. The rates live in `src/labs/art/trial/highlights.ts` and are starting points for phone testing.

| Action | Highlight | Chance per action | Reapers v Wolves, revision 41 (seed / tick) |
| --- | --- | ---: | --- |
| Big hit | A fork of lightning strikes behind the tackler and a shockwave spreads along the turf. | 10% | 1 / 3322 |
| Bump-off | The beaten player loses both boots. They spin away on separate arcs as he falls clear of the runner. | 12% | 2 / 6038 |
| Sold dummy | A tackle bag pops up in the passing lane and springs upright after the defender hits it. | 16% of bites | 8 / 220 |
| High ball | Wings unfold on the receiving player at takeoff and shed feathers on landing. The catch or spill still follows the ball. | 3% solo, 16% contested | 2 / 2098 solo, 1 / 1209 contested |
| Wrestle escape | The first defender hits the turf face first and three birds circle his head. Other tacklers finish their own falls. | 45% of won wrestles | 50 / 1083 |
| Try dive | A higher leap trails fire. The ball touches down at the usual time and the scorched slide cools to embers. | 9% | 1 / 5172 |

**Frequency check.** Reapers v Wolves in clear weather, seeds 1–14 and 49, up to tick 9500 each. The selection rule picked 45 of 480 opportunities across those 15 samples. These are selection counts. A change of possession or new contact can still interrupt an animation. The wrestle example above comes from a separate search. The comparison reel forces each variant for the same play. Check the natural frequency at ×1 and ×2, especially with the existing sidestep and fend highlights.

### Sidesteps and fends

**17 December 2026 · Selected for live play.** The gameplay comparison favoured C as the regular reaction, with B for variety and the flying boot and E for exceptional moments. In both sidestep studies, a chasing defender could turn the wrong way to tackle. Capture his approach before the contest stops him. Project that vector onto the pitch for the reach, dive and landing, including when the camera changes ends. The fend sends the defender away along the carrier’s run.

| Reaction | Sidestep | Fend |
| --- | --- | --- |
| B | Skid or drop to one knee | Stagger or sit down |
| C | Dive and bounce or stumble into a sprawl | Toss or double bounce |
| Exceptional | Lose a boot, shatter or leave a crater | Shatter or leave a crater |

The runner can cut low or stay tall, and drive the palm down or out. Keep the ball tucked and the planted foot on the pitch. The D backflip stays out. Reduced motion keeps the simpler match poses without debris or extra travel.

A trait credited on the play, a second beaten defender within two seconds on the same carry, or a speed of at least 7.75 m/s makes the play eligible. A stable draw gives the exceptional reaction to 28% of eligible plays. B takes the top 24% of the draw and C takes the rest. Replays and seeks reconstruct the same reaction from the tick and carrier. No simulation rolls, locks, possession, pace or scoring rules change.

**Local check.** Reapers against Wolves, clear weather, seeds 1–18 through tick 9500. The 172 recorded steps and fends in revision 41 produced 123 C, 33 B and 16 highlights including two flying boots, five shatters and nine craters. Check the new frequency over full fixtures on a phone. Watch the return to play after a second defender arrives and the ball crossing the shatter effect at ×1 and ×2.

### Integrated phone candidate

Start a fresh club with no query parameters. Existing save compatibility is outside this playtest’s acceptance criteria. The change adds no save migration, reset or deletion. Verify the newly created career survives a reload.

| Change | Source |
| --- | --- |
| Player portraits through recruitment, Card Week, Lineup, awards and transfers | [#1588](https://github.com/ch-leon/nrl-sim/pull/1588) |
| Front and back kit previews, home and alternate strips, opening captain | [#1590](https://github.com/ch-leon/nrl-sim/pull/1590) |
| Club buildings, staff, flags and bus | [#1601](https://github.com/ch-leon/nrl-sim/pull/1601) |
| Seven drills, new ute, equipment contact, standing video review and reduced motion | [#1602](https://github.com/ch-leon/nrl-sim/pull/1602) |
| Captain, trophies and season history | [#1603](https://github.com/ch-leon/nrl-sim/pull/1603) |
| Expressions, hairstyles, rear stride and backswing of the carrying elbow | [#1612](https://github.com/ch-leon/nrl-sim/pull/1612) |
| Turf, shadow contact, dusk, floodlights, wind and rain | [#1614](https://github.com/ch-leon/nrl-sim/pull/1614) |

The integrated build also draws Individual Challenge athletes and tackles from the match tiles and uses the same player art in the prologue final. The main game preloads both art modules together and includes them in its offline cache. The developer Match Lab keeps its reference view for repeatable comparisons.

Review [QA and open checks](../status/2026-12-chibi-art.md) before release. [Faces and headwear #1616](#squad-portrait-review) is open for review. Keep [crowds #1617](https://github.com/ch-leon/nrl-sim/issues/1617), [kicks #1618](https://github.com/ch-leon/nrl-sim/issues/1618), [the scorer camera #1568](https://github.com/ch-leon/nrl-sim/issues/1568) and [more celebrations #1615](https://github.com/ch-leon/nrl-sim/issues/1615) for later.

### Historical delivery checkpoints

**16 December checkpoint.** Five of the 31 build and verification issues are closed. The other 26 include phone, recognition and rollout checks that remain open after individual PRs merge. The [baseline review](../status/2026-12-chibi-art.md) records the earlier f9526b11 build. The delivery table below uses [main at cad07b26](https://github.com/ch-leon/nrl-sim/commit/cad07b26). Check the live tracker for later changes.

Review the lineup and icons in the respective PR’s **e2e-webkit-portrait** artifact. The images are in `chibi-lineup/` and `card-parts/skill-icons.png`. The match PR writes its 105 steps to `lab-replay/frames.json` in **e2e-webkit-match**. These files stay outside git.

### Delivery at cad07b26

| Area | On main | In review or still to check |
| --- | --- | --- |
| Match playback | The four contact, roll, kick and aerial suites exercise 88 px via [#1552](https://github.com/ch-leon/nrl-sim/pull/1552). | Retain 44 px comparison coverage. Map interruptions, substitutions, replay and fallback in #1425. |
| Running and handling | Specialist strides [#1561](https://github.com/ch-leon/nrl-sim/pull/1561), sidestep and recovery [#1564](https://github.com/ch-leon/nrl-sim/pull/1564), heel sweep and pickup [#1557](https://github.com/ch-leon/nrl-sim/pull/1557), fatigue [#1570](https://github.com/ch-leon/nrl-sim/pull/1570), build-specific strides [#1555](https://github.com/ch-leon/nrl-sim/pull/1555) and ball handling [#1562](https://github.com/ch-leon/nrl-sim/pull/1562). | Check the cuts and restart in both directions at match size. |
| Contact | [#1569](https://github.com/ch-leon/nrl-sim/pull/1569) covers the full 88 px sequence, including the first wrap, staggered joins, breaks, offloads, big hits and strips. | Check the handover at speed and crowded exits. |
| Defence and atmosphere | Existing match cues determine who reacts and when. [#1571](https://github.com/ch-leon/nrl-sim/pull/1571) keeps the set defender’s rear knee over a closer boot and lowers the moving guard at both trial sizes. [#1572](https://github.com/ch-leon/nrl-sim/pull/1572) staggers crowd reactions and softens spectator colours. [#1573](https://github.com/ch-leon/nrl-sim/pull/1573) adds match officials, seated reserves and outgoing players to the trial. [#1575](https://github.com/ch-leon/nrl-sim/pull/1575) keeps match calls and intercept sparks clear of the play. | Check the crowd, officials and bench in regular matches and on a phone. Further crowd changes are deferred. |
| Scrums, restarts and equipment | Match Lab supplies the feed, hook, quick tap and kick timing. [#1576](https://github.com/ch-leon/nrl-sim/pull/1576) adds the trial poses and is on main. | [#1577](https://github.com/ch-leon/nrl-sim/pull/1577) is also on main: it shades the posts and flags and matches the ball to the kicking tee. Review both at normal zoom. |
| High balls and tries | Contested jumps [#1566](https://github.com/ch-leon/nrl-sim/pull/1566) and four scorer reactions [#1567](https://github.com/ch-leon/nrl-sim/pull/1567). | Check award timing, rare finishes and end-of-period transitions. |
| Identity | Grounds [#1553](https://github.com/ch-leon/nrl-sim/pull/1553), training [#1554](https://github.com/ch-leon/nrl-sim/pull/1554) and the Art Lab portrait comparison [#1560](https://github.com/ch-leon/nrl-sim/pull/1560). | Follow the ten Week 5 players in motion. [#1587](https://github.com/ch-leon/nrl-sim/pull/1587) is on main and puts the portrait comparison in the actual squad screens. |
| Strips and cost | The trial keeps the existing kit resolver and drawing budget. Strip and rear number checks [#1558](https://github.com/ch-leon/nrl-sim/pull/1558) are on main. | Optional head reuse [#1559](https://github.com/ch-leon/nrl-sim/pull/1559) is on main. Review the club and kit comparison in [#1590](https://github.com/ch-leon/nrl-sim/pull/1590). Check difficult pairs in motion and measure a second fixture on a phone. |

### Review match atmosphere

**17 December · [#1613](https://github.com/ch-leon/nrl-sim/issues/1613).** Both match views share the mown pitch, worn goal mouths, cast shadows and weather. Look for a firm contact patch beneath each player, longer shadows at dusk and softer shadows under the floodlights. Check dark kits against the near touchline on a wet night.

Use Reapers v Wolves, seed 1, with the same camera and tuning on both builds. Compare tick 2194 in clear weather, tick 354 in rain and tick 165 in wind. The lab defaults to daylight. For dusk and night, use a fixture with that lighting or select the lighting in a capture harness. Keep the same time of day for each pair.

On a small phone, track the ball through the rain and check for shimmering grass during pans. Repeat with reduced motion. Splashes and leaf spin should stop, with fewer and slower airborne particles. Device performance and the wider crowd pass remain open.

**22 December.** Rechecked on main in Chromium against the same build without #1614. A pass on a wet night (ticks 356 to 364) stays readable at 568 × 320 with motion on and reduced. Panning adds no shimmer: at the normal zoom the grass moves in whole pixels, and at an in-between zoom the average brightness change between frames is 0.22 out of 255 with and without the new turf. The weather used to keep its kick-off Reduce Motion setting for the whole match; it now follows a change straight away. WebKit runs the same check on every PR (`--match-weather-only`). A pass in the rain on a real small phone is still to be watched.

### Squad portrait review

**Player identity pass · 17 December · [#1401](https://github.com/ch-leon/nrl-sim/issues/1401).** Compare Deakin Bumpus and Rocco Wolstenby, then Kade Ngatoro and Mitch Haumate in the same strip. The first pair share a shaved head and stubble. The second wear the same colour scrum cap. Watch for the smirk, the contrasting cap panels and the change of expression on a call or a celebration. Check a ponytail and a mullet on a replay seek. The loose ends follow the stride, including when the renderer reuses a head.

**Rear view · [#1612](https://github.com/ch-leon/nrl-sim/pull/1612).** Watch a carrier and a support runner turn upfield. The advancing knee should shorten under the shorts, the lifted sole should face the camera and the arms should clear the shirt number. From behind, the carrying elbow should come into view as the free hand drives up. It slips behind the ribs on the opposite step. The swing shortens at a jog and with fatigue. Keep the ball and hand hidden against the chest throughout the stride. Check that the ball comes into view on the turn and during a dummy pass, then disappears again as the runner tucks it away. Check both directions and seek back through the plant. Confirm the heel stays on the same patch of turf.

**Faces, hair and headwear · [#1616](https://github.com/ch-leon/nrl-sim/issues/1616) · open for review.** Each haircut family has gained one to three finer cuts: crop, side part and curtains (short), bleached (buzz), perm (mullet), afro and curl fade (curls), locs and cornrows (braids), curly mohawk, balding with sides, topknot (ponytail) and slanted flat top. Eyes, noses, moustaches and part beards vary, and a few players have freckles, a scar, a missing tooth or a swollen ear. Scrum caps have five panel layouts, and some let long hair out at the back.

**Looks from outside the usual rugby gear · [#1768](https://github.com/ch-leon/nrl-sim/pull/1768) · open for review.** Leon asked on 23 December for hats, glasses, piercings and face paint alongside more hair, beards and eyes, then picked 51 of 57 trial looks and asked for heaps of players to wear them. [`flair.ts`](../../src/art/prototype/flair.ts) lists the looks and gives one to about eight players in ten, with an occasional piercing on top; `FLAIR_SHARE` sets the number. A player gets one loud thing at most, and a scrum cap, headband or beard he already has rules some out. The choice comes from the art key with its own hash, so no other detail, save or match roll changes. A dye replaces his hair colour, and the bushranger beard or soul patch goes only to clean-shaven players. Hats stay on during matches, which puts one on about one player in sixteen, or one a side. Captain Mick Barrow, the officials and the coaches wear none. The match head painter draws them everywhere, and the grounds heads copy it at their own scale. The 44 px comparison figure does not draw them. See them all in the art lab: choose Chibi lineup, then Lookbook. Face paint keeps to sport, club colours and fete designs, and leaves out cultural markings. A person still needs to check a dressed match on a phone.

The [details](../../src/art/prototype/details.ts) come from a player's art key with separate hashes. Skin, hair colour, haircut family, jaw, build, saves and match rolls do not change, but players in existing careers pick up their finer cut once, on update. Captain Mick Barrow keeps the face in the title and brand captures. The original 44 px prototype renderer ignores the new details; the grounds figures show the cuts and whiskers.

Compare a full squad in the same strip at phone size with names hidden. Include matching scrum caps, both directions and the view from behind. Under a headband, a clippered nape should read as short hair and never as a blank face. Pixel uniqueness alone is a poor measure of how many different players you can recognise, so a person still needs to sign this off on a phone.

In Chromium, 816 PNG portraits in one Harbour strip remained distinct in a 28 × 32 row. Deakin and Rocco differed at 33 pixels, up from 16. Kade and Mitch differed at 85, up from 19. The closest pair now is Bodhi Ballantry and Rhys Bombscombe at 26 pixels. All 816 standing carries were distinct in each direction at 88 × 84. Check recognition with names hidden on a phone before changing the default.

In a developer build (portrait trial from [#1587](https://github.com/ch-leon/nrl-sim/pull/1587), on main), open a career, then reload it with `?portraitTrial=chibi`. Check List, Cards and a player’s details. The portrait switch works independently of `artTrial`. Removing the query restores the original art. The portrait CI shard captures six name-hidden views under `webkit/squad-cards/portraits-*.png`.

**Recommendation for [#1413](https://github.com/ch-leon/nrl-sim/issues/1413).** Keep one 80 × 80 drawing for both rows and cards. The 84 × 91 frame preserves the original aspect ratio. The eyes, brow line and headwear still read in the small row. The name matters for similar faces. Compare Deakin Bumpus with Rocco Wolstenby and Rhys Penhallow with Bodhi Ashgrove. Check a free agent’s grey training top and tall headgear too.

Chromium touch emulation at 844 × 390 and 568 × 320 preserved the ten players’ row and card rectangles and the first player's detail rectangle. In a separate Chromium canvas check in one Harbour strip, both treatments produced 816 distinct images at 28 × 32, 27 × 27, 38 × 38, 44 × 42, 56 × 54 and 36 × 39. The nearest new pair in the 28 × 32 row differed by 16 pixels. Test recognition with the names hidden on a physical phone before adoption. Keep names in the game.

### From free agent to rival

Leon agreed to carry the same portrait treatment across the career. [#1588](https://github.com/ch-leon/nrl-sim/pull/1588) builds on [#1587](https://github.com/ch-leon/nrl-sim/pull/1587), now on main. The art remains a developer preview. The badge placement works with both styles.

| Check | Evidence from the review branch |
| --- | --- |
| Sign and reload | At seed 552321272, sign Tane Sefoleva for $17,900. Let Undo expire and use Continue. Both Chromium runs retained the same player ID, 11 players and $42,100. The new image changed only on rows 69–87 of the shirt. The signed portrait matched Contracts. |
| Team sheet | At 667 × 375 and Larger text, swap the captain and kicker with the first bench seat, then restore him. The boots follow the player and all 13 tap targets retain 44 px. Coach’s Pick no longer crosses the face in Recruit. |
| Award and sale | League and Card Week tests use a staged full-time award and a funded sale to Launceston. A unique home name gets the face. An ambiguous name, a departed player or a rival gets initials. Check the buyer’s colours again after reload. |
| Card Week | Compare the first eight backs, each turn, the pack list, hand, signing review and target selection. The portrait and the player match across sizes. The CI captures are under `roguelite-opening/` and `card-play-review/`. |

On the week-start mini card, the old level stamp hid part of Sefoleva’s surname. The stamp now grows away from the lower edge. At 667 × 375, the card matched the squad portrait and the stamp cleared the name throughout its landing at normal and 130% text with both portrait styles.

Check physical phone recognition and a full match before adoption. The 390 × 844 component review did not exercise touch gameplay in portrait orientation.

### From the designer to the pitch

[Draft #1590](https://github.com/ch-leon/nrl-sim/pull/1590) builds on #1588 for [#1415](https://github.com/ch-leon/nrl-sim/issues/1415). Use `?artTrial=88&portraitTrial=chibi` on a developer build. New Club shows Mick Barrow wearing number 8. Change each colour, then check the front on the confirmation card. In Kit & colours, compare the highest-rated numbered player in both strips. At 667 × 375, Front and Back turn both figures together.

At seed 552321272, move the standout to the first bench seat. Save a navy and gold V and white hoops with blue trim. Cancel another edit and reload. All four images of number 10 matched the idle fixture frames exactly. Against another navy and gold side, the away team wore the saved hoops. The solid and dashed rings still distinguished the sides in the staged greyscale comparison.

The branch passed 154 focused tests, including five patterns on light and dark shirts, a save with no custom kit and late worker results after an edit or revert. Chromium checks reached 568 × 320. Still check a real older career and follow the two-digit shirt through a live turn on a physical phone. The clash threshold still uses the existing coverage model in [#340](https://github.com/ch-leon/nrl-sim/issues/340).

**Contact branch history.** [#1565](https://github.com/ch-leon/nrl-sim/pull/1565) merged into the joined-wraps branch. [#1556](https://github.com/ch-leon/nrl-sim/pull/1556) and [#1563](https://github.com/ch-leon/nrl-sim/pull/1563) closed without merging into main. The replacement [#1569](https://github.com/ch-leon/nrl-sim/pull/1569) landed on main and smooths the second defender’s arrival and the short low fall.

### Replay impact and defence

Use the pinned seed 1 fixture below at normal speed first. On the combined trial, compare these passages against the previous review build at `5217edf6`.

| Ticks | What to watch |
| --- | --- |
| 130–151 and 216–234 | As the gap closes, look for the guard’s lower stance and raised palm. Check the overlap near the posts. |
| 451–479 | Wade Fullbrook shifts weight between planted boots. Look for a bent knee and visible sock, with both toes facing play in profile. Check the near touch judge at 455. |
| 1820–1856 | At 1828 Toby Cobbleton stops Levi Fonoti. Watch the arm flare and shoulders recoil, then the handover into the existing fall. |
| 7126–7146 | At 7133 Xavier Stampton strips Dane Fonoti. Follow one ball to the new carrier through 7136, then two separate players. |

The combined review build passed 387 focused tests and built successfully. Stepping these windows in Chromium at 844 × 390 and 667 × 375 preserved positions, holder, shared actors and one ball in all 256 comparisons. Live playback at 844 × 390 drew one ball in each of 503 observed renders without falling back. At ×1 all 128 ticks appeared. At ×2 only 105 appeared, including three of the four strip ticks. Check whether the change of possession reads on a phone at both speeds before changing the timing.

### Replay the ball skills

Use the same pinned fixture at 88 px for [#1562](https://github.com/ch-leon/nrl-sim/pull/1562) (on main). Watch the ball first, then rewind and follow the free arm and the feet. The match supplies the outcome and possession change.

| Ticks | What to watch |
| --- | --- |
| 222–242 | Levi Fonoti reaches for the intercept at 230, secures it and turns upfield. |
| 263–286 | Xavier Stampton loads his elbow and fends at 272. The ball stays tucked. |
| 1115–1145 | Cruz Goalby sells the dummy at 1123, beats the defender and fends at 1130. |
| 1971–1998 | Dane Addison shows the ball at 1980. The defender stays with him. |
| 5736–5758 | Goalby gets both hands down at 5745. The loose oval and the first held frame meet at turf height. |

Across the five windows at 844 × 390 and 667 × 375, 254 paired steps preserved player positions and ownership with one visible ball throughout. Check the other attacking direction, mid-action seeks and phone readability before closing [#1420](https://github.com/ch-leon/nrl-sim/issues/1420).

### Watch the support runner

In [#1578](https://github.com/ch-leon/nrl-sim/pull/1578) (on main), the named receiver turns towards the dummy half and raises an open hand for the existing four ticks. Watch the runner’s feet continue in the direction of travel as the hand comes down to receive the pass.

| Seed 1 ticks | What to watch |
| --- | --- |
| 1388–1418 | Xavier Stampton calls back towards the ruck at 1395 and takes the ball at 1405. |
| 165–192 and 462–490 | Hunter Faleolo and Deakin Stampton call on opposite attacks. Seek directly to 175 and 473. |
| 326–360 and 550–581 | Cash Leggett and Dane Addison on longer passes. The receiving pose starts only when the flight enters its existing window. |
| 471–503 with `&legs=spent` | Sonny Tamihana calls from behind and takes the pass at 493. |

Across the six passages and two seeks at 88 px in Chromium, the 215 paired frames matched player positions, holder, camera, flight and action timing. Each displayed one ball. The 27 call frames matched the committed player. Check recognition at normal phone size and transitions from reactions into catches in [#1419](https://github.com/ch-leon/nrl-sim/issues/1419).

### Replay scrums, restarts and field equipment

Use the Reapers v Wolves fixture below at 88 px, changing only the seed and tick. Watch at match speed before stepping through contact. Compare the same frame on main at `aeb7df5b`.

| Seed | Ticks | What to watch |
| --- | --- | --- |
| 1 | 1534–1570, 1587–1626, 1777–1809 | See the feed, then the two hook directions. The winning half can pass on the collection tick. Watch the ball leave the pack. |
| 4 | 1323–1357 | Nate Hetaraka taps left. At 1336 the oval meets the boot. |
| 5 | 3373–3408 | Ryder Thornwell taps right at 3386. Follow the gather into his first stride. |
| 2 | 3901–3920 | Ordinary tap at 3909. The existing catch and step take priority. |
| 1 | 32–59, 681–751 | Opening kick at 43, then the tee, post pads and corner flags during the conversion. |
| 2 | 7585–7610 | Goal-line drop-out at 7596. Watch the kicker face downfield through the strike, including when he walked back to the mark. |

In the first comparison across these nine passages the combined changes in #1576 and #1577 kept one ball representation on all 326 paired frames in Chromium at 844 × 390. The participants, positions, action ticks, holder and camera matched. The 88 px corner replay retained the feed at 844 × 390 and lost it at 568 × 320. The career check paused at the scrum decision at 8× and resumed after reopening. Keep phone checks, direct seeks across release and the shared equipment review open in #1422, #1425 and #1430.

**Kick revision at [d71293fc](https://github.com/ch-leon/nrl-sim/commit/d71293fc).** Compare the opening kick at 42–46 and the drop-out at 7595–7600 with the first version in #1576. The player drops the oval to the turf, meets the bounce, then extends the leg as the ball clears. An open-play punt falls directly to the boot. The 125 paired frames for both kicks and the conversion kept the same action ticks, holder, player positions and camera. Leon accepted the crossbar as drawn. Keep the current kick and revisit the motion later if needed.

### Review the officials and bench

In [#1573](https://github.com/ch-leon/nrl-sim/pull/1573) (on main), both chibi sizes reuse the players’ stride, face and kit treatment for the referee and two touch judges. Follow the referee in pink at 1095–1141 and check the judges from 754–801, including the decision at 773. Verify the whistle, pointed finger, six-again circle and both flag signals at normal zoom. The Game setting retains the original figures.

After the stance correction and officials pass, 411 focused tests passed and the combined build bundled successfully. The 470–574 Lab replay in Chromium checked sprite positions and restored Game textures after injected failures on a player and on a judge. The 88 px trial kept one ball and the correct scale on visible officials across 161 stepped samples at 844 × 390.

For interchanges, add `&legs=spent&bench=heavy` to the fixture hash and step 1876–2010. Six exits across the two teams kept the same seat assignments and jogging positions over 135 paired steps. Each seat stays empty during the jog. Check the returning player’s number and hair against their seated view. The review recording centres on the benches because the match camera follows the ball. The match camera is unchanged.

The crowd ([#1572](https://github.com/ch-leon/nrl-sim/pull/1572)) and the earlier flag movement changes also affect regular matches and are on main. Compare both grounds and ends, two kit pairs, conversions, rain and reduced motion. Check texture reuse across matches. Repeated changes, equipment and live phone checks remain open under [#1430](https://github.com/ch-leon/nrl-sim/issues/1430).

### Replay fatigue and contact

On the pinned fixture below, add `&legs=late` to the lab settings at 110–140. Switch to `&legs=spent` at 461–490 for Goalby catching his breath, 645–675 for Fonoti carrying and 765–799 for Addison’s run. Keep the ordinary camera. Ask who looks spent before checking the legs bars. Return to fresh legs for the offload at 246–271, break at 2227–2243 and joined tackle at 3506–3528.

The combined review build passed 236 focused tests. Against the preceding combined trial, 386 stepped Chromium samples at 844 × 390 and 667 × 375 kept the same positions, holder, shared actors and fatigue cues, with one ball and no fallback. These are lab presets. Normal career frequency and recognition on a phone remain unverified.

### Earlier comparisons

The combined Chromium replay matched [697729ea](https://github.com/ch-leon/nrl-sim/commit/697729eabfd040d1d2ab05d6ec8063388820a5aa) for holder and player positions across 105 ticks at both landscape sizes. The 80 px portrait study kept all 816 profiles distinct in one strip after restoring each mouth shape. Five stepped runs per mode showed 17% less median painting time with head reuse, at a cost of 706,560 extra bytes of peak pixel data within the existing limit. Recognition, live frame pacing and touch response still need a playtest.

### Replay the new movement

Use the [pinned fixture](https://github.com/ch-leon/nrl-sim/issues/1393) with both tuning values. Change only the starting tick. These examples replace older bookmarks for this review.

| Ticks | Watch for |
| --- | --- |
| 170–214 | The Wolves throw short at 177 and long at 195. Follow both catches at 183 and 207. |
| 468–488 and 556–581 | Watch the Reapers pass at 474 and 562. Look for open hands, bent elbows and a secure tuck after 480 and 574. |
| 3501–3536 | Defenders join at 3506, 3514 and 3519. The tackle resolves at 3520 and individual drawings return at 3530. |
| 7457–7640 | Count seven pass releases, including a two-tick flight at 7633. |

The first three rows ran at 844 × 390 and 667 × 375, the last at 844 × 390. Against the preceding trial, all 440 stepped samples kept one ball, the same holder, the same shared actors and the same player positions. No sample fell back. At 844 × 390, live Chromium playback of the first three rows at ×1 and ×2 showed one ball on all 510 observed renders. The ×2 tackle displayed 34 of 36 ticks. Retain separate frame-by-frame and first-view phone checks.

### Replay the highlights

Keep the same teams and tuning values as above. Use seed 1 except for the point. These are comparisons with the immediately preceding trial. Check at normal zoom before stepping through the poses.

| Ticks | What to follow |
| --- | --- |
| 1057–1075 and 2036–2054 | Watch the cut in both directions. At 2043 Quartermaine drops his hip and Goalby reaches into the old lane. Can you see the miss at full speed? |
| 246–272 | Fonoti flicks the offload at 252. Stampton catches at 260 while the tackle is still on screen. Check the free arm and the single ball as the referee crosses. |
| 2224–2248 | Fullbrook takes the high ball at 2228 and breaks Leggett’s tackle at 2234. Follow the ball into the next contact. |
| 8334–8356 | Fonoti and Tamihana contest the kick. Faleolo gathers at 8344. Both jumpers must come down empty-handed. |
| 588–638 and 2832–2880 | Watch the scorer rise and hop from each end. Can you still find him once his teammates arrive? |
| 4546–4577 and 5353–5384 | Addison slides, then stands. In the second passage Goalby pumps his fist twice. Check for obstruction by the post and the crowd. |
| 2990–3021 · seed 2 | Hetaraka holds the point, then lowers his arm. |

At 844 × 390 and 667 × 375, all 618 stepped samples kept one ball, the same holder, player positions and shared actors. No sample fell back. Live Chromium at 844 × 390 covered 246, 588, 2036, 2224 and 8334 at ×1 and ×2. All 656 observed renders showed one ball. The ×2 sidestep showed 17 of 19 ticks. Prioritise the missed reach and the crowded scorer on a physical phone. Keep the remaining kick routines, strips, big hits and end-of-period transitions open in [#1425](https://github.com/ch-leon/nrl-sim/issues/1425).

## What the artist is drawing

- **A recognisable halfback.** Swept brown quiff, strong brows, bright eyes, cheek and wrist tape, low boots, navy jersey with a red and white V. Ball tucked inside the near elbow, fingers in front. A compact body gives the head roughly two fifths of the silhouette. Use a dark outline, hard pixel clusters and short ramps of light and shade.
- **Four roles in one strip.** Try a broad prop, a low hooker, a balanced halfback and a long-striding winger. Use the game’s three builds and stature with changes in stance and movement. Keep the same identity as the player turns. Check the back as often as the face.
- **A dressing system.** Separate the face, hair, facial hair, tape, kit, number, arms, grip, ball and boots. Keep near and far limbs in the correct order. Use the same pose in the five existing patterns. The eight example strips test variety without requiring eight new clubs. Reapply upright numerals when mirroring.
- **Portraits and small objects.** Retain the range of faces already introduced in [#1179](https://github.com/ch-leon/nrl-sim/pull/1179). Reuse the identity in a deliberate bust, small row and player card. Keep skill and equipment silhouettes distinct from each other and retain text labels. All examples use original fictional art.

### Match the display size

| Treatment | Source pixels | Foot anchor | Review question |
| --- | --- | --- | --- |
| Existing game and native comparison | 44 × 42 | 19, 37 | Does the shape read immediately at ordinary match zoom? |
| Selected pitch drawing | 88 × 84 at half scale | 38, 74 | Does more detail survive turns without shimmer, crowding or extra stalls? |
| Inspection master | 176 × 168 at quarter scale for matching the pitch | 76, 148 | Do the fingers, tape, grip and boots work up close? |
| Card bust | Current 48 × 52 against study 80 × 80 | Same visible slot | Can a coach identify the player in a short row and a full card? |

Hold the same camera, field position, depth and ground anchor. The figures can earn different levels of detail at different sizes. A rich card and a simpler pitch player can share one identity.

### What the working study proves

The [original source](https://github.com/ch-leon/nrl-sim/tree/e1dedca57dc449855e70d9da3d9446923b7e45fa/docs/design/chibi/source) draws four players, eight strips and ten actions. Each player has 316 timing samples across carry, run, idle, step, pass, catch, kick, wrap, score and cheer. Aseprite output has 22 layers and 45 colour roles. The optional import example round-trips a single player layer. Keep generated sheets and editor files as working assets outside Git. The game continues to use TypeScript pixel art.

The original seven-pass recording used `d70989b`. Its timestamps no longer describe the same play on `7b502fc`. The [rebuild instructions](https://github.com/ch-leon/nrl-sim/blob/e1dedca57dc449855e70d9da3d9446923b7e45fa/docs/design/chibi/README.md) preserve both. The refreshed open-play example covers ticks 7557–7731, with 111 held and 64 airborne samples. It compares two prepared renderings of the same 18 actors. Its inspection camera, highlighted carrier and precomputed pictures are aids for reviewing art.

**Study limits.** The study’s tackle stops at the hold. Use the live trial for falls, restarts, camera and performance evidence. A standalone clip’s 50 ms samples describe the drawing sequence. Match timing comes from the simulation.

## Try a scheduled League match

[Trial #1515](https://github.com/ch-leon/nrl-sim/issues/1515) extends the lab comparison into a regular fixture. The 88 px artwork is now the default. Only developer builds allow comparisons.

1. Run `npm run dev` or use a test build containing the change. Open its root without any options. For comparison, the smaller drawing uses `?artTrial=44`. Both occupy the same space on the pitch.
2. Continue a League career or start a Local club. Play through preseason to the first regular League round. Use **Play Week** and choose your kick-off if prompted.
3. Follow the shirt that takes the first kick, a pass into contact and the roll back to dummy half. Check which side has the ball after a strip or an offload. Try changing speed, pausing and continuing at half-time. Check the score and the recorded fixture when back at the club.
4. Use `?artTrial=game` for the old renderer in a developer build. Remove the option to return to the 88 px artwork. The choice never enters a save. Playing the match advances the club as usual. To compare the same play without advancing a career, use the lab link below.

For a repeatable comparison, open `/?artTrial=88#lab?seed=1&home=rival-reapers&away=rival-wolves&tick=470&knobs=runningLines.on%3A0%2Clive.fullbackEarlyPull%3A0.6`. In **Lab tools**, switch **Player art** between **Game**, **Chibi 44 px** and **Chibi 88 px**. Use **Frame preparation** to compare cached frames, optional background stride preparation and drawing each changed picture directly. These controls appear only when the URL requests the trial.

The drawing uses the fixture's kits and numbered roster, including the bench. The coach's squad supplies each player's usual build even when he plays out of position. Shared tackles follow the participants and grip supplied by the game. The ball belongs to the holder, the shared tackle or the flight. Unknown identities and drawing failures restore the ordinary figures for the whole scene.

Each active player and the shared contact layer have one reusable texture. The CPU cache holds at most 8,192 frames and 22,708,224 bytes of encoded pixel data, with up to 48 of those frames given to reused heads ([#1708](https://github.com/ch-leon/nrl-sim/issues/1708)). A planted boot steps on a 2 px grid so that consecutive strides reuse cached frames. It can sit up to 1 px from its exact turf point. Texture memory, staging buffers, keys and scratch space are additional. Background preparation is available only in the lab. The service worker skips the optional match renderer when downloading the game for offline play.

### Repeat the League check

Run `node scripts/e2e-league-art.mjs` with the repo's Chromium setup. Use `CHROMIUM_PATH` for another local Chromium or `E2E_URL` for a running test build. The script creates a new club in an isolated browser, skips preseason fixtures and saves a copy of the week before the first League round. It plays the scheduled fixture at 8× in three fresh browser contexts using the same inputs. It checks team sheets, kits, seed, recorded events, result, intervals, full-time return and texture cleanup. Match screenshots and reports go in `e2e-output/league-art`.

For the shorter camera comparison, `npm run e2e:webkit -- --lab-replay-only` seeks to the same pass, wrap and ruck at both sizes and exercises a texture failure.

## The first playable passage

Use the ordinary camera on `/?artTrial=88#lab?seed=1&home=rival-reapers&away=rival-wolves&tick=470&knobs=runningLines.on%3A0%2Clive.fullbackEarlyPull%3A0.6`. The link restores revision 33 running lines and early fullback positioning for the one-on-one tackle. Use clear conditions, fresh legs, default rotation and no extra coach calls. Rechecked on f9526b11. Omitting the settings gives a different passage with contact at 530. When main changes, verify the passage again and annotate any new cues with the tested SHA.

| Ticks | What happens | What to check |
| --- | --- | --- |
| 474 → 480 → 484 | Release, Deakin Stampton catches and carries | One ball, hands take it in, legs keep running |
| 495 → 523 | A defender wraps and brings him down | Two named bodies, no double image, adjacent runner stays visible |
| 541 → 552 | Play-the-ball and roll | Boot meets ball, defender releases, roll is visible |
| 556 → 562 → 574 | Taj Quartermaine gathers and passes to Dane Addison | Pickup happens once and the new receiver takes possession |

Play at ×1 before slowing down. Ask who received the pass, which side kept the ball and who picked it up. Repeat facing the other way, in a difficult strip pairing and at ×2. Run the existing view and both chibi sizes on the same real iPhone. Record answers before adding markers. WebKit at 667 × 375 and 844 × 390 complements device evidence.

Use the [#1412 first-view sheet](https://github.com/ch-leon/nrl-sim/issues/1412). Vary order, hide names and answers, and separate stalls from missed cues. Record the revision, device, browser, normal-speed answers, readable numbers, input delay and the first lost-ball tick. Repeat on Android Chrome. Keep the ordinary match default if the target fails and record the exact redraw or performance fix to retest.

## Build order

1. **Verify identity and playback in parallel.** The same ten Week 5 players now produce ten distinct drill and grounds stills in each comparison, up from seven. Check shirts 1/2, 5/6 and 8/9 in motion, including old saves, the bench and a kit change. Continue the action inventory with the 88 px playback cases on main and 44 px controls.
2. **Prove one set before expanding.** At 541–556 three shirts converge. Preserve a planted boot, shoulder compression, a visible ball under the gripping hand and grass under the roll. Tune overlap and contrast before adding cues. Repeat on the other attack, at another ruck length and in a current-rules fixture. Keep the prop’s broad drive, hooker’s low reach, halfback’s turn and winger’s extension within the same event timings.
3. **Follow the evidence.** Fix failed transitions in frequent actions first, then rare outcomes, set pieces and scoring. Measure kit separation on the actual 88 player. Compare portrait sizes in real slots. Finish club views, props, staff, grounds, touchline and celebrations. Profile bounded head reuse separately before changing cache budgets.
4. **Prove the full candidate.** Complete the inventory and physical phone checks, then test the reversible default and playtest the deployed dev revision. Production remains a separate decision.

### Issue map at 16 December

| Issues | Evidence and remaining work |
|---|---|
| [#1400](https://github.com/ch-leon/nrl-sim/issues/1400), [#1406](https://github.com/ch-leon/nrl-sim/issues/1406), [#1426](https://github.com/ch-leon/nrl-sim/issues/1426), [#1427](https://github.com/ch-leon/nrl-sim/issues/1427) | Closed. Lineup, replay bookmark, twelve symbols and integrated skill/gear art landed via [#1448](https://github.com/ch-leon/nrl-sim/pull/1448), [#1441](https://github.com/ch-leon/nrl-sim/pull/1441), [#1443](https://github.com/ch-leon/nrl-sim/pull/1443) and [#1480](https://github.com/ch-leon/nrl-sim/pull/1480). Retain as baselines. |
| [#1401](https://github.com/ch-leon/nrl-sim/issues/1401), [#1402](https://github.com/ch-leon/nrl-sim/issues/1402) | Identity, turns, numbered kits, five patterns, eight sample strips and tests exist. Finish real-size recognition, difficult strips, two-digit turns, tall head clearance, old careers, bench and kit changes. Check that the lab examples match actual career profiles. |
| [#1403](https://github.com/ch-leon/nrl-sim/issues/1403) | The study has import/export examples. Prove one layer round-trip on the live source with three recolours, rejected bad input and unchanged pivots. Keep tooling outside the runtime. |
| [#1407](https://github.com/ch-leon/nrl-sim/issues/1407), [#1515](https://github.com/ch-leon/nrl-sim/issues/1515) | [#1515 completed via #1516](https://github.com/ch-leon/nrl-sim/pull/1516), including save, exit and return with the option removed. #1407 remains open for cold and warm playback, forced eviction, stale preparation and matched costs in both directions. |
| [#1408](https://github.com/ch-leon/nrl-sim/issues/1408), [#1409](https://github.com/ch-leon/nrl-sim/issues/1409), [#1410](https://github.com/ch-leon/nrl-sim/issues/1410), [#1411](https://github.com/ch-leon/nrl-sim/issues/1411) | Hooker and halfback strides, the cut and the heel-to-pickup sequence landed. Build-specific movement ([#1555](https://github.com/ch-leon/nrl-sim/pull/1555)) and the combined wrap ([#1569](https://github.com/ch-leon/nrl-sim/pull/1569)) are on main. Pass and catch ([#1562](https://github.com/ch-leon/nrl-sim/pull/1562)) is also on main. Check both attacks, a second ruck length and a seek into contact. |
| [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) | The art direction is decided. First-view comprehension, matched performance, input and device evidence remain open. |
| [#1413](https://github.com/ch-leon/nrl-sim/issues/1413), [#1414](https://github.com/ch-leon/nrl-sim/issues/1414), [#1415](https://github.com/ch-leon/nrl-sim/issues/1415) | The shared portrait preview is on main via #1587. Review signing, team changes, award and Card Week evidence in #1588. The saved and match strips agree in #1590. Check recognition and clashes in motion on a phone. |
| [#1419](https://github.com/ch-leon/nrl-sim/issues/1419), [#1420](https://github.com/ch-leon/nrl-sim/issues/1420), [#1422](https://github.com/ch-leon/nrl-sim/issues/1422) | Fatigue and wrong-foot recovery are on main. Review the ball skills above and the ready and guard stance ([#1571](https://github.com/ch-leon/nrl-sim/pull/1571)), then review the support runner in #1578 (on main). Use the restart table above for #1576. |
| [#1421](https://github.com/ch-leon/nrl-sim/issues/1421), [#1423](https://github.com/ch-leon/nrl-sim/issues/1423), [#1424](https://github.com/ch-leon/nrl-sim/issues/1424) | Chaser and receiver jumps and four scorer reactions landed. Review the combined contact sequence in [#1569](https://github.com/ch-leon/nrl-sim/pull/1569). Check crowded finishes, rare outcomes, goal routines and replay from both ends. |
| [#1425](https://github.com/ch-leon/nrl-sim/issues/1425) | Start its action inventory now. Map each action and shared transition to a test or replay. Complete sign-off after the remaining fixes, including substitutions, interruptions, end changes and legacy fallback. |
| [#1428](https://github.com/ch-leon/nrl-sim/issues/1428), [#1429](https://github.com/ch-leon/nrl-sim/issues/1429) | Seven scenes use the selected players, contact points for balls and crates, and distinct equipment. The second pass extends each scene from 2.1 to 3.3 seconds. Compare the loaded ute, crate grip, stair contacts, Gaz’s replay, cold plunge, passes and bin strike with the same squad in the 88 trial. Include solo Hot Potato and the reduced-motion stills. Chromium passed Skip, reduced motion and reload at 667 × 375 and 844 × 390. Verify touch and WebKit on device. Review grounds routes and roles at normal zoom. |
| [#1430](https://github.com/ch-leon/nrl-sim/issues/1430), [#1431](https://github.com/ch-leon/nrl-sim/issues/1431) | Verify the officials and bench ([#1573](https://github.com/ch-leon/nrl-sim/pull/1573), on main) in the trial. Leave further crowd work for later. Review the ball, tee, flags and posts from #1577 (on main). Review the career captain, shield, lid, cup, pennant and Series banner. Compare the first Gold Laces reveal with a repeat, History and a reload. Check the short landscape layout with large text and reduced motion. The four fixed brand poses stay separate. Keep background contrast quieter than the ball carrier. Include celebration stills. |
| [#1432](https://github.com/ch-leon/nrl-sim/issues/1432), [#1433](https://github.com/ch-leon/nrl-sim/issues/1433), [#1434](https://github.com/ch-leon/nrl-sim/issues/1434) | Full candidate evidence, reversible default, then dev playtest and batched fixes. Production remains a separate decision. |

### Grounds review · #1429

Compare the manager, a player, coach, physio, groundskeeper and supporter at normal zoom. The new walks, blinks and work gestures share the old foot line. Check upgraded entrances, occlusion and reduced motion on a phone. Two Chromium cycles through home, away and finals returned to the same textures. The finals character atlases used 1,557,776 raw RGBA bytes across 35 textures, up from 1,292,560 across 40. Check that increase on device before rollout.

For the second grounds pass, compare the same developed club at overview zoom, then follow the squad through the gate to the away bus. Check the canteen, weights room and academy at all three levels. Watch the flags in front of the stand during a home fixture and the finals. The poles should stay fixed, the stadium marker should remain clear and reduced motion should stop the cloth and hide the drifting leaves. Check the grandstand roof on both sides of the press box and the rear of the bus as it departs.

## Engineering boundaries

| Area | Reuse | What must hold |
| --- | --- | --- |
| Identity | `src/data/playerAppearance.ts`, `appearanceFor`, `castLooks`, `src/art/portrait.ts` | Prefer the versioned appearance key where supplied. Keep legacy IDs, fixed profiles, generated rivals, roster and bench identity. Kit and number follow context. |
| Kits | `src/art/match/kit.ts`, `kitClash.ts`, `src/ui/screens/kit.ts` | Old two-colour designs still work. Check the actual visible shirt area, alternate and clash resolution, rings and greyscale separation. |
| Movement | `src/match/view/playerPicture.ts`, `playerMotion.ts`, `handling.ts` | Use distance, six beats per four metres and an optional half-beat. Keep a jog distinct from sprint and planted stance. Drive upper-body actions from their event ticks. |
| Contact | `contactLayout.ts`, `contactAnimation.ts`, `src/art/prototype/contact.ts`, `src/art/match/ruck.ts` | Join exactly the named players when they arrive. On the first fixture the two individual sprites return at tick 541 even while contact metadata remains. Reconstruct the view from the snapshots on seek. |
| Release | `src/match/view/liveView.ts`, `src/art/match/moments.ts` | Paint the live ball once, held under the gripping hand or independent in flight or on the ground. Carry the same point through a pass, kick, offload, intercept, drop and grounding. |
| Rendering | `src/scenes/matchPlayers.ts`, `matchArtAhead.ts`, `src/art/match/artWorker.ts` | Keep one reusable actor texture. The equality check, frame key and attachment points agree. Bound CPU storage, reject stale worker replies and keep a whole-scene fallback. |
| Game rules | Existing snapshots and match events | No extra random draws or edits to simulation time, collision, outcomes, camera, saves or roster decisions. No advance hint about an uncommitted play. |

### Cost and quality checks

A 768-frame store of raw RGBA pixels at 44 × 42 is 5.41 MiB. At 88 × 84 it is 21.66 MiB. These numbers cover only pixel payload. The study’s indexed row experiment is a candidate for profiling. Keep a lossless fallback for palette overflow. Measure warm-up, upload, frame gaps, heap, exposed GPU counters, eviction, long frames and fixture teardown on the same device and test case. Check the first load, first tackle and second fixture.

Use [the existing playback profile](../specs/646-match-playback-profile.md) and [performance budget](../../scripts/perf-budget.json). Compare the same input and speed with and without the candidate. Do not raise a budget to hide a failure. The bundle warning and enforced budgets have separate meanings. A desktop renderer benchmark cannot decide phone suitability.

### Existing work to reuse

| Owner | What stays there |
| --- | --- |
| [#626](https://github.com/ch-leon/nrl-sim/issues/626), [#627](https://github.com/ch-leon/nrl-sim/issues/627), [#632](https://github.com/ch-leon/nrl-sim/issues/632), [#672](https://github.com/ch-leon/nrl-sim/issues/672) | Match watchability, camera choices, flight and shadows, and the committed receiver call |
| [#340](https://github.com/ch-leon/nrl-sim/issues/340), [#646](https://github.com/ch-leon/nrl-sim/issues/646), [#1242](https://github.com/ch-leon/nrl-sim/issues/1242) | Kit clash behaviour, playback profiling and existing career performance investigations |
| [#1115](https://github.com/ch-leon/nrl-sim/issues/1115), [#1377](https://github.com/ch-leon/nrl-sim/issues/1377), [#1378](https://github.com/ch-leon/nrl-sim/issues/1378) | Card structure and club navigation |
| [#824](https://github.com/ch-leon/nrl-sim/issues/824), [#823](https://github.com/ch-leon/nrl-sim/issues/823) | Ground investment and Champions Series rewards |
| [#329](https://github.com/ch-leon/nrl-sim/issues/329), [#1321](https://github.com/ch-leon/nrl-sim/issues/1321) | Other event and prologue mechanics, when available |

Use the existing behaviour on the target branch. Leave the priority and ownership of these issues unchanged. The new plan supplies the drawing, motion and verification work around them.

## Review and release

- Follow [AGENTS.md](../../AGENTS.md) for one change per PR, independent checking against the issue and diff, green `check`, WebKit groups and aggregate, and QA. Keep screenshots and clips in review or CI evidence. A game change updates Recently added and relevant specs and roadmap in that PR.
- At each handoff record the version, device or browser, exact route, before and after, observed problem, test result and any open exception. Keep a dated decision for the selected drawing and fallback.
- Verify both supported career paths, old and new saves, free-agent and kit changes, bench, pause, seek, replay, normal and fast play, Skip, return and reload. Include large text, colour-independent distinctions, reduced motion and the phone controls.
- Verify the dev build SHA after merge. Ask Leon to find his halfback on the team sheet and follow him through a pass, tackle and play-the-ball. Batch observed fixes into one focused follow-up. Use [the deployment guide](../deployment.md) for rollback. A production release needs its own explicit decision.
