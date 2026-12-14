# Chibi player art and animation

**December 2026 · Implementation plan.** [Live tracker #1393](https://github.com/ch-leon/nrl-sim/issues/1393) · [Rebuild the player studio](https://github.com/ch-leon/nrl-sim/tree/e1dedca57dc449855e70d9da3d9446923b7e45fa/docs/design/chibi) · [Existing match art](../specs/match-art-prototype.md)

Can a coach recognise their halfback on the team sheet, watch him turn his back and still follow the ball through the next tackle? That is the test for this change. Start with a few familiar faces, play a real passage and decide how much detail the phone can carry before expanding the match animation.

The reference study is available separately. The lab comparison, match bookmark and equipment drawings are the first three jobs. The pitch treatment, portrait resolution and career rollout remain open decisions. This plan leaves the released game and saves unchanged.

## First three builds

| Issue and PR | What a reviewer should try | Keep separate |
| --- | --- | --- |
| [#1400](https://github.com/ch-leon/nrl-sim/issues/1400) · [PR #1448](https://github.com/ch-leon/nrl-sim/pull/1448) · Player comparison | Find the prop and winger in the same strip, then flip them and compare boots against the same line. | Art lab and still poses |
| [#1406](https://github.com/ch-leon/nrl-sim/issues/1406) · [PR #1441](https://github.com/ch-leon/nrl-sim/pull/1441) · Replay bookmark | Step from a pass through contact to the next receiver, then seek into the hold. | Existing match lab and view tests |
| [#1426](https://github.com/ch-leon/nrl-sim/issues/1426) · [PR #1443](https://github.com/ch-leon/nrl-sim/pull/1443) · Skill and equipment art | Identify twelve small symbols at game size, including in muted colour. | Reusable icon code and a review sheet |

The three branches started from [7b502fc](https://github.com/ch-leon/nrl-sim/commit/7b502fc8aaa7cdc565f5a88150f7bc50fe983458). Once the appearance and kit issues land, the reference player can enter the live lab. Keep the artist handoff and the portrait comparison moving alongside it. A successful trial opens the remaining match animation work. The issue links below carry the live acceptance criteria and dependencies.

Review the lineup and icons in the respective PR’s **e2e-webkit-portrait** artifact. The images are in `chibi-lineup/` and `card-parts/skill-icons.png`. The match PR writes its 105 steps to `lab-replay/frames.json` in **e2e-webkit-match**. These files stay outside git.

## What the artist is drawing

- **A recognisable halfback.** Swept brown quiff, strong brows, bright eyes, cheek and wrist tape, low boots, navy jersey with a red and white V. Ball tucked inside the near elbow, fingers in front. A compact body gives the head roughly two fifths of the silhouette. Use a dark outline, hard pixel clusters and short ramps of light and shade.
- **Four roles in one strip.** Try a broad prop, a low hooker, a balanced halfback and a long-striding winger. Use the game’s three builds and stature with changes in stance and movement. Keep the same identity as the player turns. Check the back as often as the face.
- **A dressing system.** Separate the face, hair, facial hair, tape, kit, number, arms, grip, ball and boots. Keep near and far limbs in the correct order. Use the same pose in the five existing patterns. The eight example strips test variety without requiring eight new clubs. Reapply upright numerals when mirroring.
- **Portraits and small objects.** Retain the range of faces already introduced in [#1179](https://github.com/ch-leon/nrl-sim/pull/1179). Reuse the identity in a deliberate bust, small row and player card. Keep skill and equipment silhouettes distinct from each other and retain text labels. All examples use original fictional art.

### Match the display size

| Treatment | Source pixels | Foot anchor | Review question |
| --- | --- | --- | --- |
| Current and small candidate | 44 × 42 | 19, 37 | Does the shape read immediately at ordinary match zoom? |
| Detailed candidate | 88 × 84 at half scale | 38, 74 | Does more detail survive turns without shimmer, crowding or extra stalls? |
| Inspection master | 176 × 168 at quarter scale for matching the pitch | 76, 148 | Do the fingers, tape, grip and boots work up close? |
| Card bust | Current 48 × 52 against study 80 × 80 | Same visible slot | Can a coach identify the player in a short row and a full card? |

Hold the same camera, field position, depth and ground anchor. The figures can earn different levels of detail at different sizes. A rich card and a simpler pitch player can share one identity.

### What the working study proves

The [original source](https://github.com/ch-leon/nrl-sim/tree/e1dedca57dc449855e70d9da3d9446923b7e45fa/docs/design/chibi/source) draws four players, eight strips and ten actions. Each player has 316 timing samples across carry, run, idle, step, pass, catch, kick, wrap, score and cheer. Aseprite output has 22 layers and 45 colour roles. The optional import example round-trips a single player layer. Keep generated sheets and editor files as working assets outside Git. The game continues to use TypeScript pixel art.

The original seven-pass recording used `d70989b`. Its timestamps no longer describe the same play on `7b502fc`. The [rebuild instructions](https://github.com/ch-leon/nrl-sim/blob/e1dedca57dc449855e70d9da3d9446923b7e45fa/docs/design/chibi/README.md) preserve both. The refreshed open-play example covers ticks 7557–7731, with 111 held and 64 airborne samples. It compares two prepared renderings of the same 18 actors. Its inspection camera, highlighted carrier and precomputed pictures are aids for reviewing art.

**Still to prove in play.** The study’s tackle stops at the hold. Live contact, falls, ruck, restarts, the real camera, cache pressure, touch controls and physical-device readability need their own evidence. A standalone clip’s 50 ms samples describe the drawing sequence. Match timing comes from the simulation.

## Try a scheduled League match

[Trial #1515](https://github.com/ch-leon/nrl-sim/issues/1515) extends the lab comparison into a regular fixture. The art is opt-in on testing builds. A release build or a build with developer settings disabled ignores the option.

1. Run `npm run dev` or use a test build containing the change. Open its root with `?artTrial=88`. The smaller drawing uses `?artTrial=44`. Both occupy the same space on the pitch.
2. Continue a League career or start a Local club. Play through preseason to the first regular League round. Use **Play Week** and choose your kick-off if prompted.
3. Follow the shirt that takes the first kick, a pass into contact and the roll back to dummy half. Check which side has the ball after a strip or an offload. Try changing speed, pausing and continuing at half-time. Check the score and the recorded fixture when back at the club.
4. Remove the option and reload for the ordinary art. The choice never enters a save. Playing the match advances the club as usual. To compare the same play without advancing a career, use the lab link below.

For a repeatable comparison, open `/?artTrial#lab?seed=1&home=rival-reapers&away=rival-wolves&tick=470`. In **Lab tools**, switch **Player art** between **Game**, **Chibi 44 px** and **Chibi 88 px**. Use **Frame preparation** to compare cached frames, optional background stride preparation and drawing each changed picture directly. These controls appear only when the URL requests the trial.

The drawing uses the fixture's kits and numbered roster, including the bench. The coach's squad supplies each player's usual build even when he plays out of position. Shared tackles follow the participants and grip supplied by the game. The ball belongs to the holder, the shared tackle or the flight. Unknown identities and drawing failures restore the ordinary figures for the whole scene.

Each active player and the shared contact layer have one reusable texture. The CPU cache holds at most 2,048 frames and 5,677,056 bytes of encoded pixel data. Texture memory, staging buffers, keys and scratch space are additional. Background preparation is available only in the lab. The service worker skips the optional match renderer when downloading the game for offline play.

### Repeat the League check

Run `node scripts/e2e-league-art.mjs` with the repo's Chromium setup. Use `CHROMIUM_PATH` for another local Chromium or `E2E_URL` for a running test build. The script creates a new club in an isolated browser, skips preseason fixtures and saves a copy of the week before the first League round. It plays the scheduled fixture at 8× in three fresh browser contexts using the same inputs. It checks team sheets, kits, seed, recorded events, result, intervals, full-time return and texture cleanup. Match screenshots and reports go in `e2e-output/league-art`.

For the shorter camera comparison, `npm run e2e:webkit -- --lab-replay-only` seeks to the same pass, wrap and ruck at both sizes and exercises a texture failure.

## The first playable passage

Use the ordinary camera on `/#lab?seed=1&home=rival-reapers&away=rival-wolves&tick=470&knobs=runningLines.on%3A0%2Clive.fullbackEarlyPull%3A0.6`. The link restores revision 33 running lines and early fullback positioning for the one-on-one tackle. Use clear conditions, fresh legs, default rotation and no extra coach calls. This window was checked on [7b502fc](https://github.com/ch-leon/nrl-sim/commit/7b502fc8aaa7cdc565f5a88150f7bc50fe983458). When main changes, verify the passage again and annotate any new cues with the tested SHA.

| Ticks | What happens | What to check |
| --- | --- | --- |
| 474 → 480 → 484 | Release, Deakin Stampton catches and carries | One ball, hands take it in, legs keep running |
| 495 → 523 | A defender wraps and brings him down | Two named bodies, no double image, adjacent runner stays visible |
| 541 → 552 | Play-the-ball and roll | Boot meets ball, defender releases, roll is visible |
| 556 → 562 → 574 | Taj Quartermaine gathers and passes to Dane Addison | Pickup happens once and the new receiver takes possession |

Play at ×1 before slowing down. Ask who received the pass, which side kept the ball and who picked it up. Repeat facing the other way, in a difficult strip pairing and at ×2. Run the existing view and both candidates on the same real iPhone. Record answers before adding markers. WebKit at 667 × 375 and 844 × 390 complements device evidence.

At [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) record one decision with the device and revision. Use the small treatment, use the detailed treatment, or keep the existing wide view and name the next correction. A treatment must preserve readable sides and possession, avoid visible slipping and jumps, and meet the matched phone performance checks. If both candidates struggle, keep existing career defaults and return to the failed step. Do not expand the match drawings until the decision supports it.

## Build order

### 1. Build four recognisable players and a reusable kit · [#1394](https://github.com/ch-leon/nrl-sim/issues/1394)

Start here. Preserve the released player art as a comparison. Build the tape, hair, silhouettes and kit above that baseline before committing to a pitch resolution.

| Issue | Deliverable | Depends on |
| --- | --- | --- |
| [#1400](https://github.com/ch-leon/nrl-sim/issues/1400) | Compare four reference players at actual match size | Ready to start |
| [#1401](https://github.com/ch-leon/nrl-sim/issues/1401) | Keep each player recognisable from every angle | [#1400](https://github.com/ch-leon/nrl-sim/issues/1400) |
| [#1402](https://github.com/ch-leon/nrl-sim/issues/1402) | Dress the cast in home, alternate and clash strips | [#1401](https://github.com/ch-leon/nrl-sim/issues/1401) |
| [#1403](https://github.com/ch-leon/nrl-sim/issues/1403) | Make a hand-edited pose reusable across kits | [#1402](https://github.com/ch-leon/nrl-sim/issues/1402) |

Stand the four players in the same strip. Can someone tell the prop and the winger apart without names? Swap shirts, reverse direction and look again. Check both old careers and the newer fixed player profiles.

### 2. Play one set at phone size before scaling up · [#1395](https://github.com/ch-leon/nrl-sim/issues/1395)

Capture current play while the reference players are being made. Use the same real snapshots and usual camera for both drawings. The default career keeps the existing art. [#1515](https://github.com/ch-leon/nrl-sim/issues/1515) adds an opt-in test for a scheduled fixture.

| Issue | Deliverable | Depends on |
| --- | --- | --- |
| [#1406](https://github.com/ch-leon/nrl-sim/issues/1406) | Bookmark a real pass, tackle and restart in the match lab | Ready to start |
| [#1407](https://github.com/ch-leon/nrl-sim/issues/1407) | Draw the trial players through the real match renderer | [#1402](https://github.com/ch-leon/nrl-sim/issues/1402), [#1406](https://github.com/ch-leon/nrl-sim/issues/1406) |
| [#1408](https://github.com/ch-leon/nrl-sim/issues/1408) | Plant the boots and animate running, carrying and stepping | [#1407](https://github.com/ch-leon/nrl-sim/issues/1407) |
| [#1409](https://github.com/ch-leon/nrl-sim/issues/1409) | Animate a pass and catch with exactly one ball | [#1408](https://github.com/ch-leon/nrl-sim/issues/1408) |
| [#1410](https://github.com/ch-leon/nrl-sim/issues/1410) | Join one carrier and one tackler through contact | [#1409](https://github.com/ch-leon/nrl-sim/issues/1409) |
| [#1411](https://github.com/ch-leon/nrl-sim/issues/1411) | Animate the release, play-the-ball and dummy-half pickup | [#1410](https://github.com/ch-leon/nrl-sim/issues/1410) |
| [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) | Choose the pitch drawing on a real phone | [#1411](https://github.com/ch-leon/nrl-sim/issues/1411) |

Follow the carrier at ×1 on a real phone, with no added pointer, through both left and right movement. Repeat in a similar-colour fixture. Look for a second ball, floating boots, swapped faces, flicker, sudden body jumps and taps that stop responding.

### 3. Carry the same face and strip through the club · [#1396](https://github.com/ch-leon/nrl-sim/issues/1396)

Run the portrait comparison as soon as the identity and kit are stable. A smaller pitch drawing can still use a richer card portrait. Compare with the 48 × 52 portraits already shipped through #1179.

| Issue | Deliverable | Depends on |
| --- | --- | --- |
| [#1413](https://github.com/ch-leon/nrl-sim/issues/1413) | Compare expressive portraits with today’s squad faces | [#1402](https://github.com/ch-leon/nrl-sim/issues/1402) |
| [#1414](https://github.com/ch-leon/nrl-sim/issues/1414) | Keep player cards consistent from recruitment to the match report | [#1413](https://github.com/ch-leon/nrl-sim/issues/1413) |
| [#1415](https://github.com/ch-leon/nrl-sim/issues/1415) | Match the kit designer, club preview and real fixture | [#1402](https://github.com/ch-leon/nrl-sim/issues/1402) |

Pick a bearded prop, a taped half and a player in headgear. Follow one through a signing, change the club strip, then reload. The face stays theirs and the colours follow the job. A free agent wears the training top.

### 4. Animate every remaining match situation · [#1397](https://github.com/ch-leon/nrl-sim/issues/1397)

Use the pitch treatment that passes the phone trial. Work from the live action lists, the contact view and the big-moment specifications. Log any new action added to main while this work is open.

| Issue | Deliverable | Depends on |
| --- | --- | --- |
| [#1419](https://github.com/ch-leon/nrl-sim/issues/1419) | Show who is ready, calling, beaten or tired | [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) |
| [#1420](https://github.com/ch-leon/nrl-sim/issues/1420) | Make a dummy, intercept, fend and loose pickup read differently | [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) |
| [#1421](https://github.com/ch-leon/nrl-sim/issues/1421) | Animate joined tackles, breaks, strips and offloads | [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) |
| [#1422](https://github.com/ch-leon/nrl-sim/issues/1422) | Cover scrums, taps and restart positions | [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) |
| [#1423](https://github.com/ch-leon/nrl-sim/issues/1423) | Connect boot strikes, high takes and goal routines | [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) |
| [#1424](https://github.com/ch-leon/nrl-sim/issues/1424) | Ground the try and carry the emotion through the whistle | [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) |
| [#1425](https://github.com/ch-leon/nrl-sim/issues/1425) | Account for every live action and replay transition | [#1419](https://github.com/ch-leon/nrl-sim/issues/1419), [#1420](https://github.com/ch-leon/nrl-sim/issues/1420), [#1421](https://github.com/ch-leon/nrl-sim/issues/1421), [#1422](https://github.com/ch-leon/nrl-sim/issues/1422), [#1423](https://github.com/ch-leon/nrl-sim/issues/1423), [#1424](https://github.com/ch-leon/nrl-sim/issues/1424) |

On a normal-speed replay point to a player selling a dummy, a late-arriving defender, a high catch, a boot strike and the instant the scorer grounds the ball. Seek back into each. Check result, direction, ball and body count.

### 5. Bring equipment, training and match day into the same style · [#1398](https://github.com/ch-leon/nrl-sim/issues/1398)

Reuse the chosen character shapes, colours and motion. Small icons and props can progress as soon as the art reference exists. Use the same expressions and equipment in club and match contexts where they are already shown.

| Issue | Deliverable | Depends on |
| --- | --- | --- |
| [#1426](https://github.com/ch-leon/nrl-sim/issues/1426) | Draw the twelve skill and equipment icons at game size | Ready to start |
| [#1427](https://github.com/ch-leon/nrl-sim/issues/1427) | Use readable skill and gear art on cards and in the kit bag | [#1426](https://github.com/ch-leon/nrl-sim/issues/1426) |
| [#1428](https://github.com/ch-leon/nrl-sim/issues/1428) | Bring recognisable players and props into training drills | [#1402](https://github.com/ch-leon/nrl-sim/issues/1402), [#1426](https://github.com/ch-leon/nrl-sim/issues/1426) |
| [#1429](https://github.com/ch-leon/nrl-sim/issues/1429) | Recognise players, coaches and staff around the grounds | [#1402](https://github.com/ch-leon/nrl-sim/issues/1402) |
| [#1430](https://github.com/ch-leon/nrl-sim/issues/1430) | Match the bench, officials, crowd and pitch props to the players | [#1412](https://github.com/ch-leon/nrl-sim/issues/1412), [#1426](https://github.com/ch-leon/nrl-sim/issues/1426) |
| [#1431](https://github.com/ch-leon/nrl-sim/issues/1431) | Tie captain art, trophies and season celebrations together | [#1413](https://github.com/ch-leon/nrl-sim/issues/1413), [#1427](https://github.com/ch-leon/nrl-sim/issues/1427) |

Walk from the kit bag to training, into a game and back to the season review. Pick out a headguard, cone, tee, ball and flag. Distinguish the coach, players, officials and crowd in motion and in a still frame.

### 6. Prove the full game and roll out safely · [#1399](https://github.com/ch-leon/nrl-sim/issues/1399)

Collect evidence as each piece lands. Assemble a complete candidate only after the pitch decision and coverage review. Keep a cheap, tested way back to the prior drawing throughout.

| Issue | Deliverable | Depends on |
| --- | --- | --- |
| [#1432](https://github.com/ch-leon/nrl-sim/issues/1432) | Prove a complete candidate across careers, phones and replays | [#1414](https://github.com/ch-leon/nrl-sim/issues/1414), [#1415](https://github.com/ch-leon/nrl-sim/issues/1415), [#1425](https://github.com/ch-leon/nrl-sim/issues/1425), [#1428](https://github.com/ch-leon/nrl-sim/issues/1428), [#1429](https://github.com/ch-leon/nrl-sim/issues/1429), [#1430](https://github.com/ch-leon/nrl-sim/issues/1430), [#1431](https://github.com/ch-leon/nrl-sim/issues/1431) |
| [#1433](https://github.com/ch-leon/nrl-sim/issues/1433) | Enable the chosen artwork with a tested way back | [#1432](https://github.com/ch-leon/nrl-sim/issues/1432) |
| [#1434](https://github.com/ch-leon/nrl-sim/issues/1434) | Playtest the dev build and close the loop on findings | [#1433](https://github.com/ch-leon/nrl-sim/issues/1433) |

Load an established club, sign a player, play a fixture, pause and resume, skip another, then reload and check the squad and settled result. Repeat in each supported mode. Check the first cold load and a second fixture.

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
