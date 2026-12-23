# Integrated player art · 17 December 2026

[Delivery plan](../plans/2026-12-chibi-art-and-animation.md) · [Tracker #1393](https://github.com/ch-leon/nrl-sim/issues/1393) · [Candidate 819cc1bf](https://github.com/ch-leon/nrl-sim/commit/819cc1bf)

## Startup pauses and match processing · 20 December 2026

Use `2c733176` as the baseline for this part of [PR #1671](https://github.com/ch-leon/nrl-sim/pull/1671). The loader can repaint between installing the save handlers and building the controls. The resource strip, inbox and card tray use the browser’s size reports where available. Check both dock positions, large text and a pending decision, including a resize. Check that the receipt still reserves space as soon as it appears.

A skipped match records the ball position and clock for its events without building a full player snapshot. During a pending match calculation the idle grounds draw at most once per 150 ms. The next frame can respond to a pointer or scroll, and normal drawing resumes when the job finishes or fails. Try a drag during calculation and check that a live match, an individual challenge and the weekly payout still play normally. Neither the simulation clock nor the match playback rate changes.

Run the Start-to-grounds and Week 14-to-16 checks below in alternating pairs on the same machine, one browser at a time. Compare the textures and the complete settled game state. Report total elapsed time separately from the longest task. The multi-week menu is available in the QA build only. The regular game shares the worker with Skip. See [#1626](https://github.com/ch-leon/nrl-sim/issues/1626) for the measurements and outstanding phone checks.

## Loading feedback and the Week 16 stop · 20 December 2026

Compare [PR #1671](https://github.com/ch-leon/nrl-sim/pull/1671) with `a69b2f36` for [#1626](https://github.com/ch-leon/nrl-sim/issues/1626). The Start timing includes the coach confirming a league and dismissing the welcome card. The loading screen covers only preparation. Check the moving footy, the static reduced-motion view, a rejected save returning to recovery, and an ordinary Continue showing real turf when the loader leaves.

For the stop comparison restore the same Week 14 save on each build and use the multi-week QA control to head to finals. Compare the injury stop at Week 16, the full resulting game state and the longest main-thread task. A fresh strict admission supplies the input check only for the same snapshot, runtime and active camp or challenge. The payout reads geometry before writing animation pieces and draws one level-up portrait per task during the lead-in. Check skipping still cancels the remaining work. The contract warning stays open until publication, so browser checks wait for it to close before reading the new season.

## League selection, first grounds visit and playback · 20 December 2026

Compare [PR #1671](https://github.com/ch-leon/nrl-sim/pull/1671) with its earlier build `a223099f`. Use the cold and Week 25 runs described below. Measure the whole league choice, including the expiring contracts warning, separately from the longest main-thread pause. Compare the saved league receipt as well as the first week of Season 2.

- The title gets a half-second head start to check save slots and mount the form before idle artwork preparation can begin. Starting the game during that window cancels the timer. The game prepares shared pitch, stand and tile canvases in idle time. The first scene can reuse a completed floor only if there are no saved path links. A fast start paints missing pieces as usual. The dock lays out its initial set of screens once.
- The annual chooser and expiry warning reuse the opening chooser’s slower background rendering while they cover the grounds. Closing either dialog releases its hold. The chooser can paint before calculating previews and before committing a choice. The preview keeps its exact canonical key without copying the large string into each structured clone. After preparation, another browser turn lets the coach dismiss the dialog. The save still precedes publication. The game checks for a changed career, save slot, interval, runtime or edited state before writing.
- At ×4 a conversion can leave the scoreboard on 00:25 while the simulation keeps moving. The 15-second check now compares simulation ticks with elapsed time using the engine’s tick length. It still requires more than two simulated seconds per real second, active controls, a moving runner at ×4 or faster, no pauses and a readable scoreboard that never ends behind its start. The benchmark records both clocks. Gameplay speed and performance budgets are unchanged.

## Cold start, season close and download size · 20 December 2026

Compare the [#1626](https://github.com/ch-leon/nrl-sim/issues/1626) follow-up with `50913880`, which includes [#1628](https://github.com/ch-leon/nrl-sim/pull/1628). The older measurements below used different League and match builds.

- Grounds textures upload after painting. The floor keeps its canvas for path edits. Pitch stripes use a lookup table and the pixel digest still matches.
- In a scheduled final League week the game prepares the season result, then gives the browser a turn before publishing and saving it. The week stays held during the pause. A changed career or validation setting needs a fresh check and calculation. A replacement career invalidates the callback. Synchronous callers still settle inline.
- The web build shares the simulation and the fixture and stride painters with their module workers. The regular build keeps the workers in the offline cache. Phaser still supports WebGL and Canvas. Its unused Pre FX and Post FX pipelines are excluded. Check the five PipelineManager replacements in `vite.config.ts` when upgrading Phaser.

For a local comparison use the same Chromium version at 844 × 390, DPR 2 and 4× CPU slowdown. Start each cold run in a fresh profile. For each season close restore the same Week 25 save, measure the final advance and the next league choice separately, then compare the ladder, squad, cash and Season 2 date. These focused timings are separate from the full career performance gate. For the download comparison use two ordinary production builds with the multi-week probe off. Run `node scripts/bundle-size.mjs dist` on both. Initial load counts the entry script, preloads and styles. The warning applies to all JavaScript and CSS, including optional chunks.

## Grounds, Missions and League settlement · 19 December 2026

[PR #1628](https://github.com/ch-leon/nrl-sim/pull/1628) builds on the inbox pass. Use `2aaffa66` as the comparison point after bringing the draft up to date with main. [#1626](https://github.com/ch-leon/nrl-sim/issues/1626) records the timing runs and remaining misses.

- The pitch painter fills the visible part of each row directly. Each grounds character draws 13 poses and reuses the matching pixels to populate the same 28 frames. Phaser takes the finished strip in one upload. A separate comparison against the previous painter matched every pixel of the pitch and all 28 frames for each of 96 sample looks.
- SEASON ▸ Events combines intermediate Missions changes within a frame and skips duplicate work for unchanged offers. A published Play Week result updates immediately. Changing screens cancels a queued draw. Send and Call Home check that the offer or player still matches the one shown.
- Scheduled League weeks let the browser handle input between the last match hook and settlement. The continuation checks career ownership and repeats the advance guard if state or validation rules changed. Final-week checks and the existing settlement validation, save and recovery paths stay in place.

On a phone, play at ×1 and ×2, Skip, return to the club and check the mission count, balances, squad and ladder after reload. The multi-week menu and Stop used in the performance test require a build with `VITE_E2E_ADVANCE_PROBE=1` and the end-to-end hooks enabled. Compare repeated `npm run e2e:perf -- --budget` runs of that build separately from ordinary Play Week. The phone check remains open in [#1432](https://github.com/ch-leon/nrl-sim/issues/1432).

## Slower phone investigation · 18 December 2026

[#1626](https://github.com/ch-leon/nrl-sim/issues/1626) tracks the remaining entry and advance pauses. The local reference is `67ef1d02`, Chromium 156.0.8078.79 on Linux, 844 × 390 touch viewport, DPR 2, 4× CPU slowdown. Run `npm run e2e:perf -- --budget` twice in sequence with the same browser. Compare only the same fixture and decisions. The first fixture was Broken Hill Brollys in wind, seed 441270272, and the three short advances covered 2 + 1 + 1 weeks. The two reference runs reached season 2, week 1 with 183,700 and a valid 00:00 to 00:35 sample. They measured 1,145 and 1,092 ms to enter play, 427 and 376 ms blocked at entry and 533 and 465 ms blocked advancing.

A separate CPU profile put the first player and official draw in the longest entry task. During fast-forward, a temporary away lineup could trigger another bus, travelling squad and texture rebuild while the rival round and player fixture were resolving. Toast positioning could also force layout during settlement. The candidate stages kick-off behind the hidden camera, paints legacy judge frames on demand and samples the 88 px sprites with the same colour and coverage rules. Scheduled League advances give the browser time between rival results and the player fixture when the group has no other hold. The grounds keep animating, then rebuild the settled cast on the next frame. Queue changes remain synchronous and toast positioning is batched before paint.

The next pass in [#1628](https://github.com/ch-leon/nrl-sim/pull/1628) targets the end of fast-forward. A profile of `57baa4e0` showed that the inbox could force a layout while updating its badge and the stop notice could measure the same queue several times. The inbox now reads the width reported by ResizeObserver and applies it on the next frame. First display and browsers without an observer still measure directly. Stop notices, hold changes and the final queue trim share a placement pass. Retained notices keep their DOM nodes so a focused Undo stays in place. The save and the stop decision keep their original timing.

A separate Chromium component check at 844 × 390 and 568 × 320, DPR 2, changed the decision count through 0, 1, 12, 0 and 3, including larger text. With six ordinary notices and the stop line, each simulated stop fell from one immediate inbox width read and four immediate toast rectangle reads to zero of either. The settled widths, labels and queue order matched, and taps on Undo and the inbox each fired once. These counts cover the stop handler and trim microtask only. Browser layout still runs before paint. See [#1626](https://github.com/ch-leon/nrl-sim/issues/1626) for full career timings.

Keep profiled timings separate from acceptance runs. Compare the candidate results in #1626 against 1,000 ms to enter play and 300 ms for each maximum block. On a physical phone check a fresh fixture at ×1 and ×2, then reload to compare the week, cash, squad and ladder. Device acceptance remains in [#1432](https://github.com/ch-leon/nrl-sim/issues/1432).

## Match highlights · 18 December 2026

The [approved match reactions](../plans/2026-12-chibi-art-and-animation.md#exceptional-match-moments) run in the default fixture renderer. With the revision 41 sprint changes, 15 clear-weather samples selected 45 of 480 eligible actions. A separate 18-seed check found 16 exceptional sidesteps or fends in 172 attempts. These counts measure selection, including animations cut short by the next play.

A fresh club in touch-emulated Chromium at 844 × 390 reached the first league fixture, recorded the result and restored its squad on reload. The fixture test seeks into a naturally selected dummy, checks reduced motion and recreates the same animation after a second seek. Physical phone testing at ×1 and ×2 remains open.

## Phone performance and integration · 18 December 2026

[PR #1622](https://github.com/ch-leon/nrl-sim/pull/1622) keeps the approved 88 px poses. Regular fixtures can reuse up to 46 heads within the same total cache allowance. A new canvas receives its first drawing without a separate transparent upload. The original player textures are created only on fallback. Returning to the same fallback pose restores the texture without uploading it again.

On 792 sample frames, the indexed cache retained the same bytes. Median encoding took 94 ms instead of 144 ms and decoding took 8 ms instead of 16 ms for the batch. Head reuse reduced drawing time from 934 ms to 854 ms in a separate Node comparison. These measure painting work alone. They do not predict phone frame rates.

The performance driver checks whether News is already open, follows the actual answered event ID through chains of choices and returns to the grounds for weekly notices. Keep the existing limits. Confirm the full throttled run and physical phone experience before release. See [#1620](https://github.com/ch-leon/nrl-sim/issues/1620).

The second pass draws the base diamonds and their edges into one 1952 × 976 canvas per Grounds scene. The uncompressed image is about 7.3 MiB before browser or GPU copies. It is reused on layout changes and released at shutdown. The separate entrance road remains in place. A touch Chromium comparison at 844 × 390 reduced the number of floor and road images from 992 to 26 with identical full-resolution pixels. Across 44 frame intervals the time fell from 1.40 s to 1.05 s. The throttled three-second grounds sample rose from 12 to 18 fps. Neither is a physical device result.

The opening revision 41 fixture can stop its match clock at 00:35 for a try and conversion. Separate driver taps sometimes consumed the first five seconds of play before the 15-second sample. Select the speed in one browser task. Retain the same runner speed, elapsed time, paused state and clock checks. No performance limit changes.

## Original decision and scope

The owner selected the new players and portraits as the default going forward. The integration combines #1588, #1590, #1601, #1602, #1603, #1612 and #1614 on top of main at 6ace9d0e. #1590 already includes #1588. The seven source drafts should be reviewed through the combined change to avoid applying them twice.

Use a fresh career for acceptance. Prior saves are outside this playtest’s scope. The game still needs to save and restore a new club correctly. No save schema, match rules or simulation changes are part of this pass.

## Playtest on a phone

1. Open the private playtest link in landscape and create a club. Change the strip and compare the captain’s front and back. Check Squad, Cards and Lineup for a familiar face.
2. Run Chase the Ute and one ball drill, then check the same players around the club. Try a second drill with reduced motion. At 667 × 375 scroll down in the kit designer to reach Save.
3. Play through preseason into the first league fixture. Follow a pass, a tackle and a restart at ×1 and ×2. Watch for dropped frames, ball visibility in rain and two-digit numbers on turns.
4. Return to the club. Reload and continue. Confirm the week, score and player portraits. Report the phone, browser, week, speed and play if anything looks wrong.

## Local evidence

The browser checks used Chromium touch emulation. These are separate runs, some covering the same files.

| Area | Result |
| --- | --- |
| Art and replay | 401 tests across match art, trial playback and particles. Seed 1 Match Lab at 844 × 390 covered contact, a kick, offload and try at 88 px. All 160 draws used the new renderer, including 30 paired draws. |
| Club screens | 330 tests. Checked the title, grounds, kit designer, Recruit, Squad, Lineup and Kit Bag at 667 × 375 and 844 × 390. Used seeded honours and history records. All seven drills passed at both sizes, including Skip, reduced motion and persisted gains. Signing and card targeting passed four viewport sizes at Large and Larger text. |
| Fresh career | The regular game with test hooks and no art overrides showed 88 × 84 players and 84 × 91 portraits. Two preseason matches and one regular match used Skip to full time. The 6–0 result matched the fixture, Week 5 advanced to Week 6 and Continue restored the week and portraits. |
| Individual Challenge | 24 focused tests. Chromium at 568 × 320 and double density showed the two athletes and joined tackle. A forced texture failure restored the previous art and shutdown removed the replacement textures. |
| Boot and release | 175 tests around the art switches, PWA, developer settings and fixture preparation. A further 68 tests covered prologue, boot and the four playback groups. Both TypeScript configurations and the release build passed. |
| Release smoke | Built with VITE_RELEASE=1, VITE_DEV_SETTINGS=0 and no analytics key. The clean URL and attempted developer overrides both showed two 88 × 84 kit previews. The installed service worker cached both art modules. An offline reload and Continue showed ten 84 × 91 squad portraits. |

## Recovery and remaining checks

For a developer comparison, open the same build with `?artTrial=game&portraitTrial=game`. Remove the query and reload to return to 88. The choices only affect drawing. Release builds ignore them. A failed art import keeps the base painters, and a failed match draw can restore the original scene. For a deployment rollback, redeploy the previous approved artifact. Never change a save to switch a renderer.

Check CI, WebKit, independent review and the QA workflow before merging. The Playwright CDN returned HTTP 403 on this machine. Real iPhone Safari performance, readability and first-view recognition still need hands-on checks. The private playtest does not release the game to production.

[Faces #1616](../plans/2026-12-chibi-art-and-animation.md#squad-portrait-review) is open for review. Deferred work sits in [crowd #1617](https://github.com/ch-leon/nrl-sim/issues/1617), [kick polish #1618](https://github.com/ch-leon/nrl-sim/issues/1618), [scorer close-up #1568](https://github.com/ch-leon/nrl-sim/issues/1568) and [celebrations #1615](https://github.com/ch-leon/nrl-sim/issues/1615).

---


## Historical player art baseline · 16 December 2026

[Delivery plan](../plans/2026-12-chibi-art-and-animation.md) · [Tracker #1393](https://github.com/ch-leon/nrl-sim/issues/1393) · [Tested revision f9526b11](https://github.com/ch-leon/nrl-sim/commit/f9526b119c29b29d12de20d6c4b463c5a14c7197)

**Use 88 × 84 for ongoing work.** The scheduled fixture agrees across all three renderers. The most visible gaps are profile consistency away from the pitch and the crowded restart. Live device performance remains open.

## Changes since this baseline

At [cad07b26](https://github.com/ch-leon/nrl-sim/commit/cad07b26), the four playback suites select 88 px. Training uses the selected players’ profiles and grounds players use squad identity and club colours. The ten-player comparison produced ten distinct stills in each updated view. Test recognition in motion. The heel sweep and pickup, role strides, sidestep, aerial contest, portrait study and scorer reactions are also on main. See the [delivery table](../plans/2026-12-chibi-art-and-animation.md#delivery-at-cad07b26) for open work.

## Player identity before #1552–#1567

The comparison uses ten Cavehole players from the Week 5 team sheet in one home kit. All ten had distinct portraits and 88 px front carries. The drill and grounds painters each returned just seven distinct stills. The same three pairs looked identical in both places.

| Shirts | Players | What disappears |
|---|---|---|
| 1 and 2 | Ollie Whakarua and Tama Yeomans | Brown mullet versus maroon cap |
| 5 and 6 | Hayden Chargeworth and Brodie Trylingham | Cropped hair versus grey ponytail |
| 8 and 9 | Mick Barrow and Lachie Cobbleton | Braids and ear tape versus mullet |

[Drills](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/ui/screens/drillAnimation.ts#L20-L27) map a career ID into [twelve older looks](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/art/match/players.ts#L116-L141). [Grounds](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/art/grounds/people.ts#L35-L48) use just the old skin and hair colours on a common walker. The [portrait](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/art/portrait.ts#L95-L106) and [trial](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/labs/art/trial/frame.ts#L29-L50) already respect fixed profile keys. Keep the game ID for gameplay, pathing and selections. Resolve a separate drawing identity from the existing appearance key, legacy ID or generated name and natural position. Apply number, club colours and equipment in the relevant context.

Share the identity and palette. Let each size have its own drawing. The grounds walker needs a distinctive crown, headwear and skin tones in 16 × 28. Drills can reuse match poses with a deliberate silhouette. Keep the manager, physio and staff visually different. No new saved attributes are needed.

## The hard part is reading the restart in a crowd

In the pinned replay, the catch at 480 and the defender’s wrap at 495 are clear. At 541–556, three red-and-gold shirts converge. The white ball is present, but the transfer from boot to dummy half is easy to lose. The small screen makes this more apparent. This is a visual judgement from stepped captures, pending first-view testing.

- Start with the plant, compression, fall, rise, heel and pickup. Let the planted foot stay still while the hips travel. Keep a continuous line from forearm to ball, and a visible patch of grass under the roll.
- Tune near and far arm order, shoulder angle, boot contrast and overlap masking before adding indicators or camera motion. Keep the spotlight on the ball by lowering competing highlights on tape, socks and trim.
- Use the same stride phase with different poses. Give the prop a broader base and heavier shoulder drive, the low hooker a deeper reach, the halfback a clearer shoulder turn and the winger a longer trailing leg. The [current stride](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/labs/art/chibi/stride.ts#L22-L56) shares one leg and arm cycle with build and stature offsets. Adjust the shapes while preserving speed, contact ticks and ball anchors. Never hint at a pass before the match commits it.

## Check the actual shirt before trusting the clash result

[Kit coverage](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/art/match/kitClash.ts#L39-L65) still samples the older prototype player. The [designer](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/ui/screens/kit.ts#L110-L117) also shows that figure. The existing resolver can pass while the visible area of a new shirt differs. This leaves a validation gap. No failing fixture was confirmed.

Measure the live 88 drawing in a developer check first. Use front, back and side on grass, with both a carry and a run. Check numbers 6 and 10, dark/gold reversal, near-identical colours, alternate and forced clash, greyscale and solid/dashed rings. Keep the existing resolver authoritative. Send any demonstrated clash failure to [#340](https://github.com/ch-leon/nrl-sim/issues/340).

## Efficiency experiment

**Test reusing heads before increasing the whole-frame cache.** In a separate instrumented Chromium run of the 88 trial, 42,958 of 65,294 frame lookups missed (65.8%). Unchanged actor tiles bypass this lookup. The store reached its 2,048-item limit and peaked at 4,419,951 bytes of encoded pixels. This excludes keys, buffers, textures and other memory. A miss does not imply a dropped frame.

For the pinned lab passage, the review hashed the new single-player images painted after the opening tick, grouping by player, slot and action. Of 1,430 different keys, 1,403 produced distinct combinations of group and pixels. Just 27 were duplicates. Those same requests used only **55 combinations of player, slot, head direction and blink**. The [painter](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/src/labs/art/chibi/carry.ts#L190) redraws the 60 × 64 head on a new body pose.

A temporary in-memory experiment used head reuse on eight fixed players, three views and twelve stride phases in one strip. After warm-up, 12 runs per version in Node 22 gave a median **237.9 ms per 288 drawings normally and 201.3 ms with head reuse**, about 15% less time. The pixel checksums matched. This measures the isolated painter on a shared desktop CPU. It cannot predict frame rate, phone heat or battery use.

Try a bounded cache scoped to one fixture and keyed by the complete appearance, relevant palette, view, expression, blink and brace. Include the extra memory in the budget, dispose it after the match, and verify identical pixels. Test cached, direct and prewarmed paths on the same phone. Keep the change only if live frame gaps or responsiveness improve. Preserve the existing limits and avoid prebuilding every player × action × kit combination.

## Verification record before #1552–#1567

| Check on f9526b11 | Result |
|---|---|
| Targeted Vitest run covering art, labs and match view | 1,006 tests passed across 122 files. |
| Four trial playback suites | The contact, roll, aerial and kick playback tests selected 44 at this revision. All seven passed with those selections changed to 88 in memory. |
| Action inventory | The trial accepts all 41 named live actions in a basic pose check. The existing moment test also paints a sample of each at both sizes. Rare combinations, shared actions, transitions and first-view comprehension still need coverage. |
| Catalogue | All 816 opening profiles returned distinct 48 × 52 portrait buffers. In one Harbour strip, all 816 returned distinct 88 × 84 standing carry buffers in each of front, side and back, without jersey numbers. Pixel uniqueness alone cannot establish recognition. |
| Strip comparison | 384 images across four players, eight strips, three views, two directions and numbers 6 and 10 at one stride pose. Anchors held across eight visually distinct pixel buffers per pose. Changing the number affected only rear views. Readability remains a visual check. |
| Browser | Headless Chromium Canvas. The lineup check passed both directions and three sizes. The 105-tick lab check passed with pause, rewind, cold seek, sampled 44/88 handovers and forced texture failure. The comparison used Game and 88 at 844 × 390 and 667 × 375. |
| League | Fresh isolated Week 5 career, Bundaberg Cane Cutters v Cavehole Crushers, seed 1621301299. The three runs used the same pre-match save, 8× selected and the same choices. The score was 4–18 at tick 9046, with 113 identical ordered events and the same saved fixture. The stock League check recorded 6,510 of 6,510 trial draws at 44 and 9,173 of 9,173 at 88. No unexpected fallback or surviving trial textures. |

### Reproduce the play

On a test build, use this path for the recorded one-on-one tackle. The two settings are important.

```text
/?artTrial=88#lab?seed=1&home=rival-reapers&away=rival-wolves&tick=470&knobs=runningLines.on%3A0%2Clive.fullbackEarlyPull%3A0.6
```

Stampton catches at 480, Fonoti wraps at 495, Stampton goes down at 523 and plays the ball at 541. The roll starts at 552. Quartermaine collects at 556 and Addison catches at 574. Without the two settings, f9526b11 produced Tamihana at 478 and Cobbleton at 502, with contact at 530. Keep both cases labelled. The lab route avoids career progression. Playing a scheduled League art trial advances the test save.

The recorded commands for the targeted suites and scheduled check use the repository dependencies and Chromium path for this environment.

```sh
npx vitest run tests/labs tests/art tests/match/view
CHROMIUM_PATH=/usr/bin/chromium node scripts/e2e-league-art.mjs
```

### Evidence still needed

Use [#1412](https://github.com/ch-leon/nrl-sim/issues/1412) for the blind, first-view comparison. Vary order, hide names and answers, record who caught, who played the ball, which side kept it, which numbers were legible and when anyone lost sight of it. Separate playback interruptions from missed cues. Repeat with the other attack and a difficult strip pairing.

Compare the same build on a physical iPhone in Safari and a supported Android phone in Chrome. Check ×1, ×2, a tap during play, cold start, first contact, warm play and the second fixture. Record p95/p99 gaps, stalls over 100 ms, uploads, memory and cleanup using [the #646 method](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/docs/specs/646-match-playback-profile.md). Keep the [existing budgets](https://github.com/ch-leon/nrl-sim/blob/f9526b119c29b29d12de20d6c4b463c5a14c7197/scripts/perf-budget.json) separate from observational playback numbers. Verify large type, portrait return, non-colour cues, reduced motion, League and Card Week. Physical-device checks, full WebKit, complete CI and the QA matrix remain outstanding.
