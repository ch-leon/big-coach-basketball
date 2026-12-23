# BAK-208 — Match tuning reference

**Companion to** `BAK-208-match-rules-and-skills.md` (the *why* and the design numbers) and
`BAK-207-live-match-sim.md` (the architecture). This page is the *where*: every knob the
live match sim exposes, its current value, what moving it does, and how to check the
result. Keep it in step with the code: when a constant changes, change the row.

> **How to tune.** 1. Find the knob below and change it in its file. 2. Run the test file
> named in its section (`npx vitest run tests/match/league/<file>.test.ts`) — each mechanic
> has tests that assert the *direction* of its effect and the §7 balance bands, so a bad
> number fails before it ships. 3. Watch it in the lab (`/#lab`, see README): pick teams,
> seed, Skills and the H / A tactics; **⚑ Flag** a moment to pin it. 4. Record the new
> number in the design doc's section and here.
>
> **Try before you change.** Every knob on this page can be overridden by name for an
> experiment without touching the code: `wrestle.gripBase`, `fatigue.runCost`,
> `live.carrySpeed`, `contest.broken`, `traits.hitman`, `presets.defence.rush.lineSpeed`
> (`npm run balance -- --list` prints them all with their values). Write a plan with the
> values to try and run it over many seeds — see `balance/README.md`. The Balance workflow
> re-measures the standard suite whenever the match code changes on `main`.
>
> **Watch it on and off.** The lab takes the same names in its address:
> `#lab?seed=11&knobs=live.receiverMargin:0` (several with commas) plays that match with
> those values, shows them beside the styles line and keeps them across a restart. An
> unknown name is reported and nothing is changed.

## 1. Clock and field

| Knob | File | Value | Effect |
|---|---|---|---|
| `TICK_MS` | `src/match/core/engine.ts` | 50 (20 Hz) | Sim step. Everything below in "ticks" is multiples of this. |
| `RUN_SPEEDS` | `engine.ts` | ¼ ½ 1 2 4 | Lab playback speeds. |
| `FIELD_LENGTH` / `FIELD_WIDTH` / `IN_GOAL` | `src/match/core/field.ts` | 60 (the default since 10 Dec 2026; 80 or 100 in Experiments) / 68 / 10 m | Pitch. Engine field points (0..100) map onto it. |
| `lineM(n)` | `field.ts` | n × `FIELD_LENGTH` / 100 m | The marked lines (Leon, 10 Dec 2026): every field is marked as 100 "line metres", so line n sits n × `FIELD_LENGTH` / 100 m from its try line. The 10, 20, 30, 40 and 50 are 6 m apart on 60 m, 8 m on 80 m, 10 m on 100 m. The pitch art, the 40/20 and the 20 m restart use it; physical distances (the 10 m back, kicks, runs, `zoneOf`'s zones) don't. Not a knob. |
| `SET_TACKLES` / `ON_FIELD` | `src/config.ts` | 5 / 9 | Nines: five-tackle sets, nine a side. |

## 2. Bodies and movement

| Knob | File | Value | Effect |
|---|---|---|---|
| `MIN_SPEED` / `MAX_SPEED` | `src/match/core/body.ts` | 6 / 9 m/s | Bounds on top speed from the Speed stat. |
| `pace.extraPerStat` | `body.ts` | 0.03 m/s | Added per Speed point away from 60, then clamped to 6–9 m/s. The old slope was 0.03; the middle slope is now 0.06, with Speed 60 unchanged at 7.8 m/s. |
| `ACCEL` | `body.ts` | 9 m/s² | Acceleration and braking cap. Drives the run-on lead (§5 below). |
| `BODY_RADIUS` | `body.ts` | 0.9 m | Separation radius for on-field bodies. |
| `live.separatePasses` / `live.decideEveryTicks` | `live/knobs.ts` | 2 / 1 | How many times a tick bodies are pushed apart, and how often players re-pick targets: speed knobs, §23. |
| `live.carrySpeed` | `src/match/league/live/knobs.ts` | 0.95 | Carrier's top speed multiplier. 0.92 halved the tries; keep ≥ 0.94. |
| `runningLines.on` | `src/match/league/tactics.ts` | 1 | Ordinary carriers can run straight or into a nearby seam based on projected defender movement. |
| `runningLines.lookaheadS` / `runningLines.minGainM` | `tactics.ts` | 1.2 s / 0.5 m | Forecast window and minimum improvement in closest defender clearance over the existing route. |
| `live.burstTicks` | `live/knobs.ts` | 16 | After a break, step or fend the carrier sprints (gas permitting) at least this long. The old ×1.15 burst is retired (F2, §10a); `gas.breakBurst` brings it back for experiments. |
| `live.immuneTicks` | `live/knobs.ts` | 8 | Can't be tackled this long after beating a man. |
| `live.beatenCooldown` | `live/knobs.ts` | 30 | A beaten tackler sits out before committing again. |
| `ROLES` (lane / atk / def / pull / defPull) | `src/match/league/roles.ts` | table | Where each of the nine stands in attack and defence; `pull` is how far the lane slides toward the ball. Hooker `defPull` 0.4 keeps him in the line. |

Live separation uses on-field players in their existing order, with locked players held in place. Empty lineup slots and players walking to or serving time in the sin bin stay outside separation. A returning player takes part on his first movement tick back. The ground margins apply to every body. [#1460](https://github.com/ch-leon/nrl-sim/issues/1460)

## 3. The ruck and the set

| Knob | File | Value | Effect |
|---|---|---|---|
| `live.contactTicks` / `live.downTicks` / `live.ptbTicks` / `live.rollTicks` / `live.dhHoldTicks` | `live/knobs.ts` | 9 / 10 / 11 / 4 / 6 | Tackle → down → play-the-ball → heel → dummy-half pause. Sum ≈ 2 s per ruck. `live.contactTicks` / `live.downTicks` now apply to a big hit only; a held tackle is the wrestle and its length sets "down" (§11). |
| `live.dhDecisionLeadTicks` | `live/restarts.ts` `stepRuck` | 4 ticks (200 ms) | Ordinary dummy-half receiver/dart choice is committed this many ticks before the existing release (clamped to the hold). Leaves the first two pickup ticks; adds no delay. 0 retains the legacy release-time choice and RNG order. Manual inputs and sheets with set plays retain their existing decision path; admitted later controls/calls or an invalid recipient cancel the commitment without a fresh receiver roll. Moves RNG timing and can change match results (#672); recovery engine revision 5. |
| `dhCover.on` | `src/match/league/dummyHalfCover.ts` (`readyDummyHalf`, `live/positioning.ts`) | 1 | A teammate jumps into dummy-half when the hooker has just been tackled or won't be there (#1762, revision 48). No dice. 0 is the match before it: always the hooker, wherever he is, running to the last ruck's spot until the tackle is complete. |
| `dhCover.reachM` | `dummyHalfCover.ts` | 3 m | The hooker keeps the job while he will be this close to the ruck as the ball is played. Lower hands it to a teammate more often. |
| `dhCover.halfM` / `dhCover.backM` / `dhCover.fullbackM` | `dummyHalfCover.ts` | 3 / 6 / 12 m | A half, a centre or winger, or the fullback counts as this much further away than a forward, so he fills in only when he is that much closer. |
| `dhCover.lastHalfM` | `dummyHalfCover.ts` | 12 m | The same for a half on the last tackle, when he is wanted for the kick. |
| `live.onsideM` | `live/knobs.ts` | 10 | The defensive line stands 10 m off the ruck. |
| `live.holdGoalLine` | `live/knobs.ts` | 1 | Cap the line and winger cover at their own try line on a play-the-ball and the ensuing rush. The fullback still sweeps behind. Set to 0 to replay pre-revision-44 matches (#1629; it shipped as revision 44 after #1625 took 43). |
| `live.shortLineBust` | `live/knobs.ts` (`noteShortLine`, used in `contact.ts` `contest`) | 0.6 | Caught short (#1630, revision 46). After a quick play-the-ball, each defender still short of the 10 m line as the ball is played is noted with how far short he was (a share of `live.onsideM`, 0–1). Until the next tackle, kick or restart, a tackle he makes adds `0.6 × that share` to the contest's break chance. Normal and slow rucks are untouched. 400 seeds, even 60 v 60, 60 m field: the play after a quick play-the-ball goes from 6.19 to 7.93 m and line breaks from 7.7% to 15.2% (normal 5.17 m, 9.0%); 4.15 → 4.21 tries a match. 1.0 gives 9.7 m and about 20% breaks; 0 is off and replays revision 44's matches. |
| `live.markerReleaseTicks` | `live/knobs.ts` | 14 | Markers hold at the ruck this long after the heel (× defence preset `markerHold`). Dropped marker tackles from ~50% to ~25%. |
| `live.markerStandM` / `live.markerGapM` | `live/knobs.ts` | 1.8 / 1.8 m | First marker stands this far toward the defending goal line from the mark; second stands this much farther behind him. Both stay on the mark's lateral coordinate. Each default gap is one body diameter, avoiding separation pushing a settled ruck sideways. See BAK-208 §5.2 and `tests/match/league/markers.test.ts`. |
| `live.busyAfterPtb` | `live/knobs.ts` | 24 | The tackled man isn't a pass option this long. |
| `live.passCooldown` | `live/knobs.ts` | 12 | No new pass this soon after a catch. |
| `live.restartTicks` / `live.restartMaxTicks` | `live/knobs.ts` | 40 / 280 | Kick-off waits for everyone to be set, within these bounds. |
| `live.tryTicks` | `live/knobs.ts` | 50 | Celebration before the restart. |
| `live.dartChance` | `live/restarts.ts` `chooseRuck` | 8% | Base chance the dummy-half runs with a pass option. Without a pass option he carries without rolling. Marker fatigue can add to the ordinary roll (§10). |

Tests: `tests/match/league/live.test.ts`.

## 4. The contest (§4.1)

Baselines at even stats, one-on-one, square — `src/match/league/contest.ts`:

| Knob | Value | Effect |
|---|---|---|
| `contest.bigHit / broken / fend / offload / strip` | 10 / 12 / 7 / 12 / 2 % | Even-stats outcome odds; held is the remainder. Offload 9 → 12% in Phase 3 (with `live.offloadM` 5 → 7 m: 2.5 offloads a match → about 10, §7 8–14). |
| `carrierEdge` weights | atk: Str .5 Spd .3 Skl .2 · def: Str .6 IQ .2 Spd .2; logistic ÷ 22 | How stats tilt the contest. |
| Stat swing | bust ±8, fend ±4.5, offload ±5, big hit ∓7, strip ∓1 pts | Over edge 0…1. |
| Two defenders | bust −6, fend −4, offload −3, big hit +4 | Three: −9 / −6 / −5 / +6. |
| Angle | side: fend +5, big hit −4 · behind: bust +4, fend +3, big hit −6 | From `angleFrom` (cos ±0.5). |
| `momentum.perMs` / `momentum.cap` | ±1 pt bust per m/s, cap ±4 | Carrier speed − tackler speed (`MOMENTUM`). Named knobs since #322. |
| Last tackle | big hit +3 | The defence is set. |
| `stepChance` | 10% + (footwork − defence)/`contest.stepSlope`, side +5, behind −5, cap 0.7 | Pre-contact step, one-on-one only. |
| `contest.stepSlope` | 200 | Points of footwork-v-defence edge per 1% of step chance. Named in #322, unchanged. |
| `race.on` | 0 | The edge race (#322): bust points from the carrier's Speed stat over his tackler's. Off: at strengths that move the season gap it feeds 70 v 50 (77% → 83%) and pays fast-backs Balanced more than Expansive (`balance/plans/expansive-edge.json`, #322 PR). |
| `race.perPoint` / `race.cap` | 0.008 / 0.12 | Bust points per Speed point over the tackler, capped either way. Zero at equal Speed. |
| `race.fendShare` | 0.5 | Share of the race's bust points added to the fend too. |
| `race.wide` / `race.backsOnly` / `race.single` | 1 / 1 / 1 | Gates: outside the middle 24 m (`MAX_LAT_M`); fullbacks, wingers and centres only; one-on-one only (0 also races the first tackler when two or more commit). |
| `knockOnChance` | 4% + (50 − Skill)/1000, pressured +4, rain +6, cap 0.5…40% | Catch on a pass. |
| `interceptChance` | 6% + (IQ − 50)/1000, cut-out ×2, cap 1…60% | Defender inside `live.laneM` of the pass line. |

Geometry that feeds it — `live/knobs.ts`: `live.engageM` 4.5 (carrier decides), `live.tackleReach` 1.2,
`live.stepRange` 2.6, `live.secondManM` 3.5 (two-man tackle), `live.offloadM` 7 (support in reach; 5 before Phase 3),
`live.laneM` 1.5 (intercept lane), `live.driveBack` 2.5 m (big hit), `live.stepJinkM` 1.6 over
`live.stepJinkTicks` 4. `committed` sends 2 defenders, 3 if a third is within 5 m, 4 when the
line is broken (≤ 2 ahead), + defence preset `commit`.

Tests: `tests/match/league/live.test.ts` (contest block).

## 5. Passing and the backline (§4.2)

| Knob | File | Value | Effect |
|---|---|---|---|
| `PASS_SPEED` | `src/match/core/ball.ts` | 16 m/s | Flat pass speed. |
| `pickReceiver` window | `src/match/league/tactics.ts` | depth `RECEIVER_MIN_DEPTH_M` 0.3 (also Flat chat's pass to him)–8 m, lateral 2–`MAX_LAT_M` 12 | Score −\|lat − 6\|·(1 − width) − 0.7·depth + prefer. |
| Pass vs carry (`live.passBase`) | `live/play.ts` `stepPlay` | 30% + Skill/300 (+ Playmaker, + preset) | When engaged, once per possession. |
| `live.dummyChance` | `live/knobs.ts`, `live/play.ts` | 0.18 | Fraction of eligible carries with a real receiver selected that fake a pass. 0 restores the previous carry, including the RNG stream. With it off, the event stream matches the previous engine (revision 21). |
| `live.dummyWidthM` | `live/knobs.ts`, `live/play.ts` | 3 m | Minimum across-field separation for the intended receiver, who must also be on the far side of the defender. |
| `live.dummyTicks` | `live/knobs.ts`, `live/play.ts` | 9 ticks | Pass motion and maximum time a defender who bites shades across. Contact can end either sooner. |
| `live.dummyBiteBase` / `live.dummyReadPerPoint` | `live/knobs.ts`, `live/play.ts` | 0.45 / 0.006 | Chance of biting in an even matchup, plus change per point of the carrier's mean Handling and Footy IQ over the defender's Footy IQ. |
| `live.dummyShadeM` | `live/knobs.ts`, `live/play.ts` | 3 m | Target distance toward the runner for the defender who bites. Normal acceleration, field bounds and tackle reach apply. |
| `rolePreference` | `live/positioning.ts` | halves +1.5 off the ruck (+0.5 else), forwards +1.2 on tackles 1–3, fullback −0.5 (+ preset) | Who the ball goes to. |
| `live.overlapPrefer` / `live.shiftM` | `live/knobs.ts` | 0.8 / 20 m | Receivers on the side with the numbers. |
| Weighted receiver margin (`live.receiverMargin`) | `live/knobs.ts`; `pickReceiverWeighted` in `tactics.ts` | 2 (score points; **0 = off**) | How far behind the best pass score an option may be and still get the ball (#649 step 1, BAK-208 §4.2). 0: always the best, and no roll is drawn, every seed as before #649. Higher: more men in the draw (most passes have 2–4 options, the second-best a median 0.9 behind). |
| Weighted receiver spread (`live.receiverSpread`) | `live/knobs.ts` | 2 | Each option inside the margin is weighted exp(−gap / spread), so the best stays the likeliest. Lower: the best man nearly always; higher: closer to an even pick. |
| Weighted at the ruck (`live.receiverAtRuck`) | `live/restarts.ts` `stepRuck` | 1 | 1: the dummy-half's pass to the first receiver is weighted too; 0: only the engaged carrier's pass in open play. The first receiver's variety comes almost entirely from this (harness run `weighted-receiver`, §5 note below). |
| `live.runOnM` | `live/knobs.ts` | 3 m | Receiver runs through the catch point by this much. |
| `live.ruckAdvanceM` | `live/knobs.ts` | 3 m (capped at `atk` − 3 per role) | Backline comes up as the ball is heeled. |
| `leadPoint` | `live/contact.ts` | `runOn(v0, ACCEL, vMax, t)`, never ahead of the passer | Where the pass is thrown. |
| `live.catchReach` | `live/knobs.ts` | 1.8 m | Receiver must be this close at landing. |
| `live.pressureM` | `live/knobs.ts` | 2 m | A defender this close makes the catch pressured. |

Tests: `tests/match/league/flow.test.ts` (catch speed, loose passes, carry speed),
`tests/match/league/receiver.test.ts` (the weighted receiver: the pick, off equals the
base commit, one roll per decision while on).

**The weighted receiver (#649 step 1).** One roll per pass decision while
`live.receiverMargin` > 0, drawn whether or not more than one man is inside the margin:
the engaged carrier's open-play pass (before the cut-out roll) and, with
`live.receiverAtRuck` 1, the dummy-half's pass (before the dart roll). The last-tackle
pass to the kicker, the coach's pass-left/right input, an offload out of contact and a
set play's scripted passes keep the deterministic best (or the scripted man). Chosen by
`balance/plans/weighted-receiver.json` (margin 1, 2, 3, 5 at spread 2, 60 seeds even
and 100 both ways for the six preset rows) and checked on `standard.json` on and off
(13 November 2026, 2:30 halves). Margin 2 lowers "1st receiver same man %" on even
sides from 32 to 26 and raises the slots that take a first pass from 4.7 to 5.4 a side:
slots beyond luck in every standard scenario, same man in most. The six preset rows
(points share, ±3.2) at margin 2 against off: Grind 49.3 (55.5), Expansive 48.0 (54.0),
Kick-chase 48.8 (46.0), All-out 51.0 (56.8), Rush 51.2 (51.5), Compressed 44.5 (43.8,
already under 45 off). Beyond luck in the §7 columns, only: completion in Expansive v
Grind 78.6 → 74.2% (still in band), tries in Expansive v Balanced 2.1 → 1.6 a
(5-minute) match, line breaks in Rush v Slide 4.6 → 5.3. Try origins and last-tackle
plays, pooled over the standard plan, did not move (that is for the shapes, step 2).
Margin 3 took Expansive v Balanced to 42% and margin 5 Grind and Compressed to 56–57%.
Weighting only open play (`live.receiverAtRuck` 0) leaves the first receiver as it was.

## 6. Kicks and catches (§4.3–4.4)

| Knob | File | Value | Effect |
|---|---|---|---|
| `KICK_SPEED` / `GRUBBER_SPEED` | `ball.ts` | 20 / 12 m/s | Flight speed; a kick is in the air for max(distance ÷ speed, `hangTime(peak)`). Grubber was 13; 12 gives the chase a step. |
| `hangTime` | `ball.ts` | 2√(2·peak / 9.81) | Peaks: long 12 (3.1 s), bomb 20 (4 s), cross-field 13, chip 5, kick-off 18 (16 before #397; Short and Long kick-offs 20), grubber 0.9 (ground). |
| `RUN_CLOSE_M` / `RUN_IT_ZONE_M` / `RUN_IT_CHANCE` / `ATTACK_KICK_M` | `tactics.ts` | 6 / 40 / 20% / 50 m | **Off value of the last-tackle call only** (`lastTackle.on` 0): run the last inside 6 m; 1 in 5 inside 40. With it on, the `lastTackle.*` table below owns the last and these three are not read. `ATTACK_KICK_M` (territory beyond 50) still shapes `kickWeights`, as does the 40 m line. |
| Last-tackle call on (`lastTackle.on`) | `lastTackle.ts`; `callLastPlay` in `live/play.ts` | 1 (**0 = off**) | #650 part 1. On: the kicker's last-tackle call is one roll among kick / run it / shift it wide by the weights below, then for a kick `chooseKick`'s roll as before; the second-last's early kick is called at the play-the-ball (below). 0: the call as before #650, no new roll, every seed as a65edf9. |
| `secondKicker.on` | `lastTackle.ts`, `live/positioning.ts`, `live/restarts.ts` | 1 (0 = legacy single kicker) | The halves split the ordinary last-tackle ruck. The halfback remains the usual option. The onside line can come up at its usual speed once the heel is played. The pressure read takes priority over the rotation roll. |
| `secondKicker.rotation` / `secondKicker.bootPerPoint` | `lastTackle.ts` | 0.38 / 0.006 | Chance to pass to an available alternate, adjusted per point of kicking advantage over the halfback. Big Boot contributes ten points per trait multiplier. |
| `lastTackle.ownFortyLong` / `lastTackle.repeatGrubber` | `lastTackle.ts` | 3 / 1.8 | Extra long kick weight behind the marked 40 and multiplier for grubbers when ahead within 16 m. |
| `wingBomb.openM` | `tactics.ts` | 14 m | Distance across from centre when the sweeper is at least `cornerM` off centre and no corner chase is on. |
| `secondKicker.laneM` / `secondKicker.halfbackDepthM` / `secondKicker.fiveEighthDepthM` | `lastTackle.ts`, `live/positioning.ts` | 6 / 3 / 6 m | Both halves aim for this lateral distance from dummy-half, with separate depth targets behind him. The five-eighth needs to be behind the halfback, across the dummy-half and in the ordinary receiver window at the read. |
| `secondKicker.lookAheadS` / `secondKicker.closingSpeed` | `lastTackle.ts`, `live/restarts.ts` | 0.4 s / 0.6 m/s | Project eligible non-marker defenders' current movement this far ahead. Beyond `live.sprintCloseM`, the halfback reads pressure only from a defender moving upfield toward him at this speed or faster whose projected distance is smaller. |
| `secondKicker.pressureM` / `secondKicker.extraSpaceM` | `lastTackle.ts`, `live/restarts.ts` | 17 / 3 m | The halfback is pressured if a closing or close eligible defender projects within 17 m. The five-eighth needs 3 m more projected room at equal Kicking and Big Boot. |
| `secondKicker.kickingPerPointM` / `secondKicker.bigBootM` | `lastTackle.ts`, `live/restarts.ts` | 0.06 / 1 m | The five-eighth's advantage in Kicking and Big Boot reduces the extra room needed, up to half of `extraSpaceM`. The halfback's advantage raises that threshold by the same amounts. |
| Zone weights (`lastTackle.zones.<zone>.kick / run / pass`) | `lastTackle.ts` | own 20 1 / 0.025 / 0.025 · own half 1 / 0.05 / 0.06 · midfield 1 / 0.07 / 0.11 · attacking half 1 / 0.15 / 0.15 · red zone 1 / 0.22 / 0.22 | The share of each is its weight over the three. Raise a run or pass weight for more of it in that zone. The old "1 in 5 inside 40" is folded into the attacking-half and red-zone run weights (the kicker's own run is now about 1 in 8 there, with as many passes wide; darts and a kicker not there to take it add more runs). These are the first cut's run and pass weights × 0.6: at full strength All-out won 55.8% (400 seeds both ways). |
| `lastTackle.closeM` | `lastTackle.ts` | 6 m | Inside this the kick weight is 0: run or pass only (was `RUN_CLOSE_M`, which ran every one). |
| Style lean (`lastTackle.presets.<preset>.kick / pass`) | `lastTackle.ts` | Tight 1.15 / 0.8 · Balanced 1 / 1 · Expansive 0.8 / 1.6 · Kick-chase 1.8 / 0.6 · All-out 0.6 / 1.6 | × the zone's kick and pass weights (run ×1). Kick-chase kicks the last most, All-out least; the kick type is still the preset's `kickBias`. |
| `lastTackle.lateS` / `lastTackle.trailRun` / `lastTackle.leadKick` | `lastTackle.ts` | 60 s / ×2 / ×2 | In the match's last 60 s (or golden point) a side behind doubles its run and pass weights, a side in front its kick weight. 1 / 1 neutralises these baseline weights. |
| `lastTackle.scoreClock.on` / `.chaseMargin` / `.chaseM` / `.chaseKeep` | `lastTackle.ts` | 1 / 6 points / 40 m / ×3 | #651 first slice. In the same late window on the final tackle, multiply run and pass weights again when behind by at most this margin and within this range. `on` at 0 restores the preceding last-tackle weights. |
| `lastTackle.scoreClock.leadMargin` / `.territoryM` / `.protectKick` / `.longWeight` | `lastTackle.ts`, `live/play.ts` | 2 points / 30 m / ×1.5 / +3 | With the score-and-clock slice on, a late lead up to this margin and at least this far out favours a kick. The long kick gets an additional weight before preset bias, on the existing kick-type roll. |
| Chasing late on (`chase.on`) | `chase.ts`; `chaseOf` in `live/base.ts` | **1 (on)**; 0 = off | #651, the chasing half. On since engine revision 30. Confirm run `20261210-045805-651-chasing-late-final` (1000 seeds a row, against `chase.on` 0): lead changes, within 6 a minute out, decided in the last minute and the winner's biggest deficit all within luck (even 60 v 60 0.24/77%/17%/0.7 → 0.23/76%/17%/0.8; 70 v 50 0.24/70%/12%/0.7 → 0.25/70%/13%/0.7, home win 61% → 62%; player v rival 0.23/78%/16%/0.7 → 0.23/77%/15%/0.7); kicks +0.7–0.9*, offloads +0.2–0.3*, completion +1.1–2.0*, try-kick share +1.5–2.6 points; tries and points flat or up. Standard run `20261210-050228-standard`: no §7 mark lost (completion ↓ → ✓ in four rows). Earlier sweeps: `20261210-040959-651-chasing-late`, `-041926-…-2`, `-043341-…-3`. When on, a side behind in the second half (not golden point) with `chase.windowS` or less left is chasing, at a level 0–1 (below). 0: nobody chases, no new roll, every seed as revision 29 played it. The same level reads for both sides, the player's included; a coach call or a lab control input in force comes first (spec §4.4). |
| `chase.windowS` / `chase.scorePts` / `chase.scoreS` / `chase.deepLean` | `chase.ts` | 90 s / 6 points / 30 s / 0.5 | The level: scores needed (deficit ÷ `scorePts`, rounded up) × `scoreS` ÷ seconds left, at most 1, × (1 + `deepLean` × how far into its own half the ball is: nothing from halfway on, all of it at its own line, as a share of the real field's half, so the same on 60, 80 and 100 m). 2 behind with 70 s left ≈ 0.43 at halfway (0.54 20 m out from its own line on 80 m); 10 behind with 40 s = 1; after the siren 1. Raise `scoreS` to chase harder for the same deficit; `windowS` sets when it can start. |
| `chase.chip` / `chase.chipRegather` | `chase.ts`; `chaseChip` in `live/play.ts` | 0.3 / 0.4 | A chasing halfback or five-eighth with the ball before the last tackle chips and chases on one roll a catch, `chip` × the level, from anywhere on the field (the chip's usual 10–13 m target). With a defender under it, he or the other half still takes it `chipRegather` of the time (the set play's `plays.chipRegather` path); otherwise the usual kick resolution. A coach's attack call, a lab input or a set play in force means no roll. |
| `chase.pass` / `chase.offload` / `chase.width` | `chase.ts`; `atkPlan` in `live/base.ts` | +0.1 / +0.8 / +0.25 (× the level) | Added to the plan's engaged pass chance, offload multiplier and width bias while the side with the ball chases (a Tight side's offload 0 becomes 0.8 × level). No new roll: the existing pass, receiver and contest rolls. Not added under a coach's play call. |
| `chase.lastKeep` / `chase.lastChip` | `chase.ts`; `callLastPlay` in `live/play.ts` | ×(1 + 1 × level) / +0.6 × level | On the last tackle a chasing side multiplies its run and pass weights (after the late lean above), and a kick is never the long one (its weight 0, so no touch-finder or 40/20 either): a bomb, cross-field, grubber, or the chip with `lastChip` added to its weight. The second-last's early territory kick is not taken while chasing. Same rolls. |
| `chase.shortKickoff` | `chase.ts`; `stepRestart` in `live/kicks.ts` | 1 (× the level) | A chasing side kicking off (after conceding) goes short this often, one roll only while chasing; the Short kick-off's own regather (`kickoff.short`) decides it. The coach's Short or Long call comes first. Not after the siren or in golden point. |
| `chase.quickTapM` | `chase.ts`; `readQuickTap` in `live/restarts.ts` | 2 m (× the level) | A chasing captain reads the defence as short when it is this much less far back (still at least `quickTap.minShortM`). |
| Tap over a goal that can't win it | `penalties.ts` (`choosePenalty`, `chasing`) | `penalty.goalPoints` | A chasing side that would still be behind after the two points taps and goes instead of taking the shot. A goal that levels or wins it is still taken; the coach's Take the two still overrules. |
| `lastTackle.bootPerKicking` / `lastTackle.bigBoot` | `lastTackle.ts` | 0.02 a point over 60 / 0.3 a level | The kicker's boot: × (1 + 0.02·(kicking − 60) + 0.3·Big Boot) on the kick weight (Big Boot I 1, II 1.6, III 2.2). |
| `lastTackle.pacePerSpeed` | `lastTackle.ts` | 0.03 a point | The edge's pace: × (1 + 0.03·(his centre and wingers' mean Speed − theirs)) on the run and pass weights. |
| `lastTackle.minMult` | `lastTackle.ts` | 0.25 | No boot, pace or late lean goes below this. |
| `lastTackle.earlyScale` / `lastTackle.earlyOwn20` / `lastTackle.earlyMax` | `lastTackle.ts`; `callEarlyKick` in `live/play.ts` | 1 / 0.05 / 0.9 | The early kick on the second-last, with the call on. Still the kicker's call when the ball finds him on the second-last (a half is the usual first receiver), with the same rolls in the same order; only the chance changes: the style's `earlyKick` (inside `live.earlyKickM`) or `earlyTerritory` (own 20 / own half) × `earlyScale`, + `earlyOwn20` for a territory kick from the own 20 (so a Balanced, Expansive or All-out side may go early from there too), × the boot lean (and, for territory, × `leadKick` in front late, ÷ `trailRun` behind late), at most `earlyMax`. A first cut that rolled it at the play-the-ball and had the dummy-half find the kicker for it was dropped: it changed who took the first pass on the second-last and Tight won about 58% (harness run `20261113-091649-lt-early`). |
| `kickWeights(toLine)` | `tactics.ts` | table (§4.4) | Long / bomb / cross-field / grubber / chip weights by zone, × preset `kickBias`. |
| `live.earlyKickM` + preset `earlyKick` | `live/knobs.ts` / `presets.ts` | 25 m, 35% Balanced | Early grubber / chip on the second-last tackle (× `lastTackle.earlyScale` with the call on). |
| Targets | `tactics.ts` | grubber: inside 16 m, 3 m into the in-goal, else 8 m short; aimed on a winger's lane · chip 10–13 m · cross-field 2 m short, far winger · stock bomb 22–28 m · long 32 m (× Big Boot) | Where each kick lands. |
| `longKick.on` | `tactics.ts` / `live/play.ts` | 1 (0 = legacy aim) | Applies to autonomous early and last-tackle territory punts after the 40/20 and touch branches. The usual depth, nominated fullback and single accuracy roll still apply. Recovery engine revision 10. |
| `longKick.centreM` / `longKick.laneM` | `tactics.ts` | 6 / 12 m | A fullback more than 6 m from centre opens the lane 12 m beyond centre on the other side. The same scatter (±8 m × Boot accuracy) applies to both that aim and the stock target. |
| `longKick.touchM` / `longKick.crossFieldM` / `longKick.coverM` | `tactics.ts` | 12 / 42 / 10 m | The new landing is at least 12 m inside touch and at most 42 m across from the kicker. Use the stock target if that keeps the new aim out of the opposite half or if an on-field defender is already within 10 m of the proposed landing. |
| `wingBomb.on` / `wingBomb.fromM` | `tactics.ts`, `live/kicks.ts` | 1 / 38 m | Ordinary bombs in the attacking half, at most this far from the try line, can aim to a winger's corner. 0 restores the fullback aim. The fullback reads the same aim in the wind-up and the kicker checks the chase again at the boot. Recovery engine revision 11. |
| `wingBomb.cornerM` / `wingBomb.scatterM` | `tactics.ts`, `live/kicks.ts` | 10 / 4 m | The target is 10 m short of the try line and 10 m in from touch, with ±2 m on both axes from the bomb's existing accuracy roll. A landing closer to the try line is further in from touch. |
| `wingBomb.wingM` / `wingBomb.turnS` | `tactics.ts`, `live/kicks.ts` | 18 m / 0.35 s | The winger must be within 18 m of touch, onside and free to chase. His estimated travel uses the flight time less 0.35 s and accounts for his legs, gas and acceleration. He needs to reach `kickContest.bomb.contestM` from the landing. The wider arrival margin decides if either winger can make it. |
| `wingBomb.closeWeight` | `tactics.ts`, `live/play.ts` | 0.55 | On the last tackle within 22 m, once the kicker has chosen to kick, add this weight to the bomb if a winger can chase the nominal corner. The other kick weights total 1.00 before the usual preset bias. Uses the existing kick-type roll. |
| `live.kickCatchReach` | `live/knobs.ts` | 2.5 m | Whoever is nearest within this takes a kick (nominated man −0.3 m). |
| `live.dropChance` / `live.dropPressured` | `live/knobs.ts` | 6% / 18% − (Skill − 50)/300 | Spill under a kick. |
| `kickReturn.on` / `kickReturn.burstTicks` | `live/kickReturn.ts`, `live/kicks.ts` | 1 / 20 ticks (1 s) | A clean ordinary long punt or bomb catch with room can set up the return. The burst starts after the existing catch hold, uses normal gas and grants no tackle immunity. 0 for either knob restores legacy movement and RNG. Standalone recovery engine revision 14. |
| `kickReturn.roomM` / `kickReturn.cutM` | `live/kickReturn.ts` | 5 / 4.5 m | A free chaser closer than 5 m at the catch closes the return. Compare straight ahead with cuts of up to 4.5 m either way over the ordinary 10 m carrier lookahead, inside touch. |
| `kickReturn.readS` / `kickReturn.clearanceM` | `live/kickReturn.ts` | 0.35 s / 1.8 m | Read the chase this far along each defender's current movement and pick the run with the most clearance. It needs more than 1.8 m. |
| `kickReturn.supportWideM` / `kickReturn.supportDepthM` | `live/kickReturn.ts`, `live/positioning.ts` | 4 / 2.5 m | The two nearest available players run to points this far on either flank and behind the catcher. If both start at least half the width to one side and have room, or the catcher is near touch, space them this far apart on the same side. |
| `live.fullbackDeepM` / `live.fullbackLastM` | `live/knobs.ts` | 16 / 24 m | Fullback depth behind the line; he goes to the landing spot as the kicker shapes. |
| `live.fullbackEarlyPull` | `live/knobs.ts`, `live/positioning.ts` | 0.25 | Share of the ball's lateral offset from centre that a fullback covers while holding his depth during ordinary open play (not inside a tackle or ruck) on every tackle except the last two (tackles 1–3 of a five-tackle set). Lower values hold him closer to the middle until he is committed. |
| `live.chaseThroughM` | `live/knobs.ts` | 2 m | Chasers run flat out until this close. |
| `live.restartChaseOn` | `live/knobs.ts`, `live/positioning.ts` | 1 | Switch for the kick-off and drop-out chase (coach-calls §11). 1: on every kick-off and drop-out the kicking side chases while the ball is up. 0 restores the earlier behaviour, where only a Short sent chasers and the rest waited for the catch. Recorded replays and pinned matches set 0 to keep their old match. |
| `live.restartChaseNarrow` | `live/knobs.ts`, `live/positioning.ts` | 0.3 | Kick-off and drop-out chase (coach-calls §11): while the ball is up, the kicking side (not the fullback) runs to the line `live.onsideM` short of the catch. Each man closes this share of his lane's gap to the catch by the time it lands. They cruise, and sprint only when cruise would arrive late. The catcher's two nearest teammates go to the support spots. Before → after (23 Dec; probe of 200 even 60 v 60 matches): kicking-side players still moving as a kick-off lands 0.3 → 4.8, mean distance to the catch 19.7 → 16.2 m, first-tackle metres after a kick-off 9.2 → 9.0, kick-offs scored from without a tackle 19 → 43, tries 4.1 → 4.6 a match. The standard plan's 200-match rows moved −0.3 to +0.4 tries, average about +0.1. 0.5 gave the most movement (5.9 moving) but 79 tries without a tackle per 300 matches against 33 before; 0 keeps the chase on its lanes (0.55 moving). |
| `live.grubberChaseFromM` | `live/knobs.ts` | 24 m | Inside this, the wingers start the grubber chase on the second-last tackle. The fullback joins once the kick is aimed. 28 m (25 Oct, first cut) put a try on too many of them. |
| `live.grubberChaseDepthM` | `live/knobs.ts` | 10 m | The chase does not sit closer than this to the try line until the kick is aimed. |
| `live.grubberChaseLeadM` | `live/knobs.ts` | 3 m | How far in front of the ball the chase may lead before the kick is aimed. 4 m (25 Oct, first cut) did the same. |
| Kick-off target | `tactics.ts` / `kickoff.ts` | the receivers' 15–8 m line by the kicker's Skill (#397; was their 24 m line, about 26 m from halfway, peak 16), ±12 m across | Not chased for a regather. The old kick-off is `kickoff.deepDefault` 0 (`kickoff.today`). |
| `kickoff.deepDefault` / `kickoff.deep` (#397) | `kickoff.ts` | 1 (on) · receivers' 15 m line at Skill ≤ 30 to 8 m at ≥ 90, peak 18 | The deeper default kick-off: 35–42 m from halfway (a real one goes 35–45 m), the kicker's Skill picking the depth, the same one draw across. On since 28 Oct; it re-pinned the match fingerprints. Before → after (`balance/plans/kickoff-depth.md`; runs `20261028-123504-kickoff-depth`, `20261028-124128-kickoff-depth-confirm`, `20261028-135316-kickoff-depth-gap`), even 60 v 60 over 1,000 matches: **points 25.5 → 28.6, tries 5.0 → 5.5** (+0.5 a match, beyond luck, inside 4–7), completion 69.5% → 69.7% (unchanged, the band's low edge as before), possession 50% → 50%. Every preset row gains 0.6–0.8 tries; the 45–55% preset wins hold or move in (Rush 48.5% → 51.7%, Compressed 48.5% → 54.0%, Grind 47.8% → 49.0%, All-out 39.3% → 46.0% on seeds 10001+); 70 v 50 76% → 73% (400 matches; ~70% target). |
| `kickoff.short` (#397) | `kickoff.ts` | 12 m past halfway, peak 20 · contested regather 25% + 0.5%/pt (quickest chaser in reach's Speed − the catcher's Handling), 15–40% | The three nearest available chasers run to the landing spot. The contest uses one draw. A side there alone gets first chance to catch the ball, and it bounces if nobody can reach it. The regather rate is about 25% over 1,000 even opening kicks (`kickoff.test.ts`). |
| `kickoff.long` (#397) | `kickoff.ts` | receivers' 5 m line at Skill ≤ 30 to the try line at ≥ 90, peak 20 · dead on the full 10% (3 m past the dead-ball line) · paid off inside 10 m | The Long kick-off call. One draw, only when called. Dead on the full is a penalty to the receivers at halfway (no sin bin). |

Tests: `tests/match/league/kicks.test.ts`, `tests/match/league/longKick.test.ts` (landing lanes,
cover and protected targets), `tests/match/league/wingBomb.test.ts` (either edge, chase eligibility,
the close-range kick choice and contests), `tests/match/league/lastTackle.test.ts` (the weights, the
style order, the late read, off equals a65edf9 with its roll count).

**More options on the last (#650 part 1).** One new roll per last-tackle call while
`lastTackle.on` is 1, drawn by the kicker as he makes it (`callLastPlay`), before
`chooseKick`'s roll, which follows only for a kick; it replaces the old run-it roll (drawn
only inside 40 m), so a last tackle beyond 40 m now draws two rolls where it drew one. The
second-last's early kick keeps its rolls; the own 20 adds one for styles with no
`earlyTerritory`. Shift it wide is a pass to the widest man behind the kicker within
`MAX_LAT_M` (+3 m for a wide style) once `live.passCooldown` has run, with no roll of its own
(the pass's own interception and handling odds as usual); with nobody there he takes it on.
Measured 13 November 2026, 2:30 halves. The first cut (run and pass weights 1.67× today's) was
run in `balance/plans/last-tackle.json` (`20261113-094245-last-tackle`); at 100 seeds both ways
it read Kick-chase 43.8% and All-out 55.0%. At 400 seeds both ways
(`balance/plans/last-tackle-presets.json`, `20261113-111057-last-tackle-presets`) it was
Kick-chase 46.1 (off 50.1) and All-out **55.8** (off 52.1), ±1.6. The same run swept the run and pass
weights: halving them in the own 20, own half and midfield gave 46.2 / 54.1, taking them out
there 46.5 / 54.9 (Kick-chase did not move: its loss is not the deep running), all of them ×
0.6 46.9 / 54.4, which is the default. At the default
(`balance/plans/last-tackle-presets-2.json`, `20261113-112709-last-tackle-presets-2`, 400
seeds both ways, ±1.6), points share on (off): Tight 52.8 (51.9), Expansive 46.9 (49.6),
Kick-chase 46.9 (50.1), All-out 54.3 (52.1); and from `standard.json` on
(`20261113-112350-standard`, 100 seeds both ways, ±3.2) against off
(`20261113-095318-standard-lt-off`): Rush 49.8 (51.3), Compressed 50.5 (44.5). All six inside
45–55%. Even 60 v 60 over 200 matches (`last-tackle-presets`, the × 0.6 row): last tackle
kick 69 → 62%, run 23 → 23%, pass 8 → 15% (kick and pass beyond luck), kicks 6.0 → 5.4 a
match (beyond luck), completion 74.0 → 73.5%, errors 3.6 → 3.5, tries 1.8 → 1.9. Completion
stays in its band in every standard scenario (70.4–75.2%). Kick-chase kicks the last most (66%
with Balanced) and All-out least (56%, pass 19%). The run share hardly moves because most
last-tackle runs were never the kicker's choice (a dart, or the kicker not there to take it);
his own runs and the shift wide are new. A first cut that rolled the early kick at the
play-the-ball (the dummy-half finding the kicker) put Tight near 58% and was dropped.

## 7. Traits (§3)

| Knob | File | Value | Effect |
|---|---|---|---|
| `LEVEL_MULT` | `src/data/traits.ts` | I 1.0 · II 1.6 · III 2.2 | Scales every trait's upside. |
| `TRAIT_COUNT_ODDS` | `traits.ts` | avg 55/30/12/3/0.5 · rookie 70/25/5 · star 30/35/23/9/3 % | How many traits a generated player rolls. |
| `LEVEL_TWO_CHANCE` / `FIT_WEIGHT` | `traits.ts` | 25% / ×3 | Level II at generation; position fit weighting. III is trained only. |
| `TRAIT_PTS` (`traits.*`) | `src/match/league/traits.ts` | Dancing Feet .15 · Wrecking Ball .12 · Don't Argue .12 · Offload King .12 · Razzle Dazzle .20 · Finisher .10/.05/.10 · Hitman .12 · Hothead .12 · Pickpocket .08 · Brick Wall .10 · Last Line .10 · Poacher .10 · Gambler .15 · Playmaker pass .10 · Jets speed .08 · Last Line speed .10 · Big Boot dist .10 / acc .15 | Probability points (or multipliers) at level I. |
| `EDGE_COST` (`edge.*`) | `traits.ts` | Hothead +8% busted/stepped · Razzle Dazzle +10% spill | Fixed downsides of the double-edged traits. |
| `FINISHER_M` | `traits.ts` | 20 m | Red zone where the Finisher fires. |
| `live.wreckDriveChance` / `wrestle.wreckFight` | `live/knobs.ts` / `wrestle.ts` | 30% / +30% fight per level | Wrecking Ball keeps driving in a held tackle (DRIVE!): more fight in the wrestle. |
| `live.cutOutPerLevelM` / `live.playmakerWidth` / `live.cutOutChance` | `live/knobs.ts` | 4 m / 0.25 / 15% per level | Playmaker reach, width bias and deliberate cut-out. |
| Lab `stars` mode | `src/match/lab/sheets.ts` | two level-III fit traits each | Stress test; `#lab?traits=stars`. |

**Whole matches, Phase 3** (no change made): a club's own generated traits against the same
club with none, 160 matches each both ways round (`20261019-172234-club-traits-whole-match`):
the traited side wins 54% (Reapers, 70), 61% (Mariners, 52), 47% (Larrikins, 42) — an edge,
with team strength still deciding. Every man with two level-3 traits ("stars", the lab's
showcase) wins 84% (`20261019-172010-traits-whole-match`).

Tests: `tests/data/traits.test.ts`, `tests/match/league/traits.test.ts`.

## 8. Tactics (§5)

Current Expansive engagement pass delta (`presets.attack.expansive.base.pass`):
**−0.10**, was 0. Width 0.28, edges +0.8, cut-out 0.02 (0.01 own 20),
offload ×1.3 (0.8 own 20) and early kick 0.18 stay fixed. Measurements and
remaining open items: `docs/status/2026-10-balance.md`.

All in `src/match/league/presets.ts`: `attackPlan(preset, zone)` and `defencePlan(preset)`
are plain tables (experiments: `presets.attackDefault.*`, `presets.attack.<preset>.base.*` or
`.zones.<zone>.*`, `presets.defence.<preset>.*`) (see §5.1–5.2 of the design doc for the full grid). `zoneOf(toLine)`
splits at 80 / 60 / 40 / 20 m. `rivalTactics(club)` fixes a rival's style from its id and
strength. Lab: H / A pickers, `#lab?hatk=…&hdef=…&aatk=…&adef=…`.

**Rush, Phase 3:** busts conceded `presets.defence.rush.broken` 0.05 → **0.11**. Rush beat
Slide 59% over 160 matches (and a coach calling Rush every set won 66%); swept against busts
conceded and the offside rate (`20261019-153211-rush-balance`), Rush now goes 49–50% both ways
round over 240 (`20261019-153630-rush-confirm`): more big hits, many more busts conceded, more
offside penalties. A coach's Rush or Hold call now also sets the offside rate, as the preset
does (it had kept the side's own).

**All-out, Phase 3:** at equal strength each preset against Balanced / Slide over 60 whole
matches (`20261019-165751-presets-whole-match`): Grind 53%, Expansive 47%, Kick-chase 48%,
Rush 48%, Compressed 58% (Balanced v Balanced 57%; one standard error is ~6%) — and All-out
**33%**. A third of contenders (65+) play it. Swept (`20261019-165954-all-out-sweep`): passing
and red-zone early kicks were what cost it; `presets.attack.all-out.base.pass` 0.2 → **0.15**
(Expansive's) and `.earlyKick` 0.45 → **0.3** take it to 41% over 300 matches both ways round
(`20261019-170217-all-out-confirm`) and 44% over 200 (`20261019-170618-all-out-sweep-2`, where
width, cut-outs and offloads moved nothing beyond luck). Still a little below even: the
offloads and the width cost a few balls more than they make.

**N13 (the 45–55% band):** even 60 v 60, calls and the AI coach off, 200 matches each way
(`balance/plans/presets.json`, run `20261024-063629-presets`; one standard error about 2.5
points). Before that pass Compressed won 64% and Expansive 35% (run `20261024-061333-presets-before`,
same 400 matches, on `35afd04`). After:

| Preset | Before | After | What moved |
|---|---:|---:|---|
| Grind | 49.2% | 49.2% | unchanged |
| Expansive | 35.0% | 46.2% | pass +0.15 → 0, cut-out 0.08 → 0.02 (own 20 0.03 → 0.01, so it stays under the new base), width 0.35 → 0.28, early kick 0.30 → 0.18 |
| Kick-chase | 46.5% | 46.5% | unchanged here; step 0.9 → 1 in N13.5 once the other side changes plan (§30) |
| All-out | 38.0% | 54.8% | pass +0.15 → 0, offload ×1.6 → ×1.5, cut-out 0.12 → 0.03, width 0.45 → 0.35, early kick 0.30 → 0.15. 54.8% is seeds 1–200; five blocks of 400 pool to 48.3% (see `docs/status/2026-10-balance.md`) |
| Rush | 57.2% | 49.8% | line speed 6.5 → 6.2 m/s (busts stayed at +0.11: 0.115 already fell to about 45%) |
| Compressed | 64.0% | 49.0% | pull ×1.4 → ×1.1, markers ×1.2 → ×1.05, busts −0.04 → −0.02, step-against −0.02 → +0.03 |

Styles still read as their names (Grind offloads about 6 and completes about 72%, Expansive
about 11 offloads, All-out about 13, Kick-chase kicks about 24, Rush about 34 big hits and
80 breaks, Compressed still bunches). A Grind side that switches to Expansive at half-time
offloads more (5.9 → 8.6 over 40 matches). **Assumed (needs Leon):** the band, and these
numbers. The full before/after is in `docs/status/2026-10-balance.md`.

Tests: `tests/match/league/presets.test.ts` (direction of each preset, §7 bands for Balanced).

## 9. Readability (§6)

| Knob | File | Value | Effect |
|---|---|---|---|
| `POPUP_MS` / `POPUP_BIG_MS` | `src/match/view/popups.ts` | 1200 / 1700 ms | Pop-up life. |
| `TIER1_MS` / `TIER1_FACTOR` / `TIER1_RAMP_MS` | `impact.ts` | 900 ms × 0.35, 250 ms ramps | Tier 1 slows a try, a clean line break, a diving save or ankle tap, and a 40/20 (#631, #1284). Real time, so about 0.4 s of sim time. The factor eases down over the first 250 ms and back up over the last 250 ms (`slowFactorAt`), and the camera closes in. Replaces the single 320 ms × 0.3 beat. |
| `FREEZE_MS` / `SHAKE_MS` / `SHAKE_PX` | `impact.ts` | 90 ms / 110 ms / 4 px | Tier 2 applies to a big hit, a bust, a strip, an intercept and a held-up (#631). The freeze stops the sim clock for 90 real ms on the contact tick (`Runner.freeze`); the shake throws the picture 4 screen px at any zoom (`shakeIntensity` divides out Phaser's zoom²); the contest layer puffs dust at the contact point. Every other big pop-up (regather, run-down, penalty, field goal, charge-down, sin bin) is tier 3: the pop-up alone. Under prefers-reduced-motion none of the freeze, shake or slow-motion plays. |
| `KEY_CAP_IN_MS` / `KEY_CAP_OUT_MS` | `livePlayback.ts` | 35 ms / 600 ms | Time constants of a key moment's speed cap (#631): it settles in about 100 ms, so a break is not under way before the slow-down, and is released over about 1.5 s. `PACE_BLEND_MS` still eases the ×1 / ×2 dead-time pace. |
| `WORDS` / `KICK_WORDS` / `TRAIT_COLOR` | `popups.ts` | table / `#d9a5ff` | What is shouted, and the trait line's colour. |
| `BASE_LIFT` / `DRIFT` / `POOL` | `src/match/view/popupLayer.ts` | 40 px / 12 px / 6 | Pop-up placement over the player and how many at once. |
| `TRAIT_FONT_PX` / fade | `popupLayer.ts` | 16 / 13 px (big / small shout); shout fades from 66% of its life, the trait line from 82% | The trait line under a shout ("DON'T ARGUE II"). Was 14 / 11 px, fading with its shout (#348 M9: small and faded on a phone). |
| `BANNER_MS` / `BANNER_DOCK_MS` | `src/ui/screens/matchOverlay.ts` | try 3200 / kick 2400 ms; docks after 1000 ms | The score banner pops in over the field, then docks as a strip under the scoreboard for the rest of its life (#348 M7). In the colours the side wears on the pitch. |
| `KIT_CLASH_MIN` / `RING_MIN_DELTA` | `src/art/match/kitClash.ts` | 30 / 30 (CIE76 ΔE) | A fixture's kits are compared colour by colour, each weighted by how much of the approved match player (`art/prototype/player.ts`, three builds, standing and two run strides) it covers. Under 30 the away side wears its alternate strip, or a generated clash strip when the alternate is no better (#340). Each player stands on a ring (`TEAM_RING_W` 15 px, `MatchScene.ts`) in a kit colour picked to be at least 30 from the other side's ring and clear of the grass. A test plays every club pairing, every player palette and every designer alternate. |
| `CLOSEUP_MS` | `src/match/lab/scene.ts` | 1500 ms | Camera close-up on a big moment. |
| `ZOOM_DEFAULT` / `ZOOM_CLOSE` / `ZOOM_WIDE` | `src/world/readability.ts` | 2 / 3 / 2, as authored at 1280×800 | Camera zooms. The canvas renders at the screen's pixel density (#627, `src/world/density.ts`) and the camera only sits at a whole number of device px per art px, so pixels stay crisp: a 1× screen has ×1, ×2, ×3; a 2× screen also ×1.5, ×2.5; a 3× screen (rendered at 1.5, see `MAX_DENSITY`) ×1.33, ×2.67. At 844×390 the default is ×2 at 1×, ×1.5 at 2×, ×1.33 at 3×. |
| `ZOOM_CLOSE_STEPS` / `ZOOM_STEP_MS` | `readability.ts` | 1 step / 90 ms | A big hit's or a try's close-up is one device-px step in from the screen's default (at 844×390 on a 2× phone ×1.5 → ×2), held against the beats after it until its playback lets it go (`CLOSEUP_MS`, at most 4 s, `CLOSEUP_LIMIT_MS` in `MatchScene.ts`), and moves a whole step in 90 ms, linearly, in and out. Was ×3 eased at 2.2/s, which rounded back to ×2 on a phone. |
| `MIN_VIEW_SCALE` / `MIN_PLAYER_PX` / `MAX_DENSITY` | `src/world/viewport.ts` | 0.75 / 24 CSS px / 2 | A phone's zoom is the authored one × 0.75 (×1.5), snapped to the nearest canvas-px step (a tie goes wider), never leaving a player under 24 CSS px (so a 1× phone keeps ×2). The canvas never renders denser than 2×: a denser screen renders at its ratio over the smallest whole number that brings it under (3× → 1.5, shown ×2 by the browser), so art pixels stay whole device px. At 3× in full the perf run missed seven budgets (#627). |
| Stats strip window | `src/match/lab/stats.ts` `WINDOW_TICKS` | 5 min | `last m:ss · T · Brk · Off · Err · K · Try · Skill`. |
| `BAR_W` / `BAR_H` / `BAR_LIFT` / `FIGHT_COLORS` | `src/match/view/wrestleBar.ts` | 30 / 5 screen px, 38 world px / green > 50% > yellow > 25% > red | The wrestle bar over the carrier, a pip per man on him. |
| `FRAME_MARGIN` | `src/match/view/kickLayer.ts` | 76 top / 120 bottom / 40 left / 160 right, screen px | A kick goes wide (N15.3): the band its framing holds the landing, the kicker and the top of the flight in, clear of the scoreboard, the ticker and the speed buttons and the Stats panel. The zoom is the widest whole number from the beat's down to 1 that holds them; when they cannot all fit at 1, the landing first (and `LANDING_INSET`, 40 px, in from the band's edges: room for the men under it), then the kicker, then the top as far as it goes. The zoom and the view are in canvas px and the margins scale with the density (#627), so on a 2× phone it steps 3 → 2 (×1.5 → ×1). At 844×390 nearly every kick goes to ×1; at 1280×800 most fit at ×2 and only the centre moves. On a phone a long kick holds its landing but loses the kicker about half the time. **Assumed (needs Leon)**: how far it widens. |
| `KICK_OUT_PER_S` / `KICK_BACK_PER_S` | `kickLayer.ts` | 6 / 8 per s | Zoom and pan ease out to a kick (95% in 0.5 s) and back (whole again inside `KICK_RETURN_MS`); the pan's speed cap is lifted for both (`KICK_PAN_MAX_PX_PER_MS`, 1e6). **Assumed (needs Leon)**: the return time. |
| `KICK_HOLD_MS` / `KICK_RETURN_MS` | `kickLayer.ts` | 200 / 800 ms (real) | The framing holds this long after the catch or the bounce, then has this long to get back: back within a second. **Assumed (needs Leon)**: the return time. |
| `TRAIL_FADE_MS` | `kickLayer.ts` | 900 ms (real) | The ball's trail fades out after the kick comes down. **Assumed (needs Leon)**: the trail's look. |
| `CONTEST_M` | `kickLayer.ts` | 9 m | A bomb's or cross-field kick's contest is drawn from the top of its flight: the nearest man of each side within 9 m of where it lands, a ring each in his side's colours; the one who takes it gets a white ring that grows, the others' fade. **Assumed (needs Leon)**: the contest's look. |
| Bomb reach and landing | `snapshot.ts`, `bombContest.ts` | Plant 3–5 ticks before arrival. Jump starts up to 3 ticks before arrival and peaks at 12 world px. Grounded after 3 ticks, back to travel after 6. | Presentation uses the existing 3 m contest range and 2.5 m fielding gate. The pre-jump pair can change as players close on the drop. The last part of the visible flight meets the reach at 3.5 m and a spilled ball falls back to its bounce over 4 ticks. |
| `SKID_LIFT_M` | `kickLayer.ts` | 0.12 m | A grubber's hop that comes down under this leaves a skid mark. **Assumed (needs Leon)**: the skid's look. |
| `TRAIT_MOVE_MS` | `src/match/view/traitLayer.ts` | 1000 ms (real) | How long a trait's move stays up (N15.4): the fend's arm, the step's cut, the cut-out line, the drive, the shock. It fades over the last 280 ms. At ×4 and ×8 (`TRAIT_FAST_FROM`, `TRAIT_FAST_HOLD` 2) it stays up twice as long, and the match eases for `TRAIT_SLOW_MS` 420 ms at factor `TRAIT_SLOW_FACTOR` 0.4, so the camera does not run past it. **Assumed (needs Leon)**: a second, and the longer hold at the fast speeds. |
| `CUT_NEAR_M` / `CUT_END_M` | `traitLayer.ts` | 2.5 m / 0.4 m | A Playmaker's line goes through the teammate nearest him who is within 2.5 m of the line and at least 0.4 m clear of either end. The man beside the ball, not a trailer closer to the line. |
| `OFFLOAD_REACH_M` | `traitLayer.ts` | 9 m | The Offload King's and Razzle Dazzle's arc goes to the nearest teammate within 9 m (the sim's own reach is `LIVE.offloadM` + 2); the offload event does not name the receiver. |
| `LAST_LINE_BEATEN` / `LAST_MAN_M` / `LAST_MEN_BEHIND` | `traitLayer.ts` | 4 / 1 m / 1 | A Last Line man's tackle draws his marker when no more than 1 teammate stands deeper (1 m clear) and the carrier has run past at least 4 of his defence. Presentation only; the sim's Last Line odds are `TRAIT_PTS.lastLine`. |
| `WORKHORSE_TACKLES` | `traitLayer.ts` | 3 | His third tackle of a set draws the horseshoe. A set ends on any change of possession or stoppage (`SET_ENDS`). |
| `JETS_STREAK_MULT` / `JETS_DUST_PUFFS` / `JETS_DUST_GAP` | `sprintLayer.ts` | ×3 / 4 / 10 px | A Jets sprinter's streak is 3 times the plain one, in the trait colour, with 4 dust puffs 10 screen px apart laid by his odometer. |
| `trailStyle` | `kickLayer.ts` | plain 5/3 px white; Big Boot 9/5 px `#d9a5ff` | Big Boot's trail is wider and in the trait colour. The kick is already longer in the sim. **Assumed (needs Leon)**: the look. |
| `REPLAY_SECONDS` / `REPLAY_OFFER_MS` / `REPLAY_TICKS` | `src/match/view/replay.ts` | 8 s / 8000 ms / 160 ticks | The replay button counts down eight real seconds after a try, a try-saver, a held-up, a 40/20 or a successful field goal. Cards and sheets hide the button and stop the count. Tapping re-simulates up to 160 ticks through the end of the move, including the landing after a dive. One replay per highlight at ×1 (#1284, N15.5). |
| Last-minute calls and asides | `src/match/view/highlights.ts` | final 60 s of regulation, one aside per half | The scoring cue uses Nines points and the current possession. The replay caption gives game context priority. No asides after the siren, in the last minute or in golden point. |
| `REPLAY_ZOOM` | `replay.ts` | 1 | The replay's camera, centred on the ball. Wider than the match's 2; the same floor a kick's framing uses. **Assumed (needs Leon)**: how wide. |
| `REPLAY_BLOCK_MS` | `replay.ts` | 300 ms | The re-sim on the main thread, when no Worker is there, may block the page this long. The Worker path times only the hand-off. |
| `POPUP_EDGE` / `POPUP_HALF_W` / `POPUP_LINE_H` / `POPUP_GAP` | `src/match/view/popups.ts` | 8 / 64 / 22 / 2 screen px | A pop-up is clamped inside the camera (N15.6, finding 4). The text hangs up from its anchor; at ×8 a 40 px lift over a man near the top used to leave the screen. Two shouts pulled onto the same edge drop apart by `POPUP_GAP`; a trait line stays on its shout. **Assumed (needs Leon)**: the inset. |
| `popupSafeView` | `src/match/view/popups.ts` | 100 CSS px on screens up to 450 px tall | Keeps corner calls below the score and tackle count with Larger text. The inset takes at most a third of the picture. |
| `CONTEST_MS` / `DRIVE_DUST_M` / `BREAK_SPAN_M` | `src/match/view/contestLayer.ts` | 800 ms / 1 m / 12 m | A big hit puffs dust a metre behind the carrier (the sim already drove him `LIVE.driveBack`, 2.5 m; the view does not move him again). A line break flashes across 12 m of the defensive line, on the point where it broke, not on the sprinter's feet as he runs off it. It fades over the last 280 ms. **Assumed (needs Leon)**: the look, and that the shove is the big hit rather than a new metre of wrestle. |
| `REF.offM` / `REF.ballShare` / `REF.farRoomM` / `REF.swingM` | `src/match/view/officials.ts` | 8 m / 0.15 / 6 m / 10 m | The referee (#642), placed by a pure function of the snapshot (`refereeSpot`): 8 m off the play, which is 15% the ball and 85% the middle of all eighteen bodies (so a pass or a kick moves him at a man's pace). Punts into space (#650) moved play closer to his original 6 m position more often, so the stand-off went to 7.25 m. Open-side shifts bring play back across him, and 8 m keeps the same clearance and overlap bounds. The split last-tackle ruck stands the halves either side of that spot. He stands on the far side of it (behind the ruck from the camera), and swings round to trail it along the field when play is within 6–16 m of the far touchline. Under 1.6 m a tick over seeds 1 to 84 (worst 1.37 m, a penalty restart; it was 1.71 m at the heel before #682 and 2.7 m before #680) except when the ball or the sides are put on a mark. Across a heel (#682) the ball he reads slides to the dummy half over the roll, the push off the rolling ball fades out and the push off the dummy half fades in over his hold (`LIVE.rollTicks`, `LIVE.dhHoldTicks`; read off the dummy half's `poseUntil` and `caughtTick`), so the ball's snap onto him does not step his spot. **Assumed (needs Leon)**: where he stands. |
| `REF.clearM` / `REF.fadeM` | `officials.ts` | 2.5 m / 1.5 m | He is pushed off the carrier to 2.5 m (it was 3.5 m: the ball snaps 2 to 5 m onto a new holder in a tick and the push stepped by up to its peak, which was the dart of #680); the push fades out within 1.5 m of him, so a ball running straight through his spot swings him round it instead of jumping him across (inside 2.5 m on about 2% of carried ticks). Should he stand over the carrier on screen, he is drawn behind him (`refCoversCarrier`, about 4 to 5% of carried ticks). Signals: an arm up while a try is given (a scorer has `tryTick`), pointing during a penalty. His strip is the one of `REFEREE_STRIPS` (lime, pink, cyan, orange, black) furthest from both kits worn (`refereeKit`, `src/art/match/bench.ts`). |
| `SIX_AGAIN_POSE_TICKS` | `officials.ts`, `src/art/match/bench.ts` | 3 ticks per pose, 21 ticks total (1.05 s at ×1) | On a ruck six-again call, the referee raises his near arm, circles it and lowers it over his usual footwork. The snapshot carries the call tick so replay and seeks draw the same pose. A stoppage or change of possession ends the signal. |
| `INTERCHANGE_BENCH.seatM` / `.seats` / `.fromHalfwayM` / `.backM` | `core/field.ts` | 2.4 m / 5 / 5 m / 3.1 m | The benches on the near touchline, 3.1 m back on the apron so a touch judge has a clear line in front of the seats: home short of halfway, away past it. `BENCH` in `officials.ts` uses the same figures. The reserves sit on them seen from behind, numbers on their backs; whoever is on the sheet and not on the field sits there, so an interchange changes who is sitting (`benchSeated`). An outgoing player jogs to his own seat. |
| `BENCH.binGapM` / `BENCH.arrivedM` | `officials.ts` | 3.2 m / 2.5 m | Each side's sin bin, 3.2 m past the outer end of its bench: a yellow box and stool. A binned man walks off as the sim has him; once within 2.5 m of a touchline he is drawn sitting in his side's bin, a yellow card over him (`binnedSpot`; the one line in `liveView.ts`). |
| `CROWD_FW` × `CROWD_FH` / `SEAT_STEP` | `src/art/match/crowd.ts`, `fans.ts`, `stadium.ts` | 16 × 26 px / 0.42 tiles | Spectators (#641, redrawn in the match players' style by #1617): waist-up at the players' scale and as fine as them (`FAN_PX`, 2 texels to a world pixel), with the players' own head painter shrunk to about 13 px. Twelve faces (`FANS`: hair, caps, beanies, a bucket hat, builds and two youngsters) make a `CAST` of 26 across eight shirts, mirrored per seat. Shoulder to shoulder along a row; 10% of grandstand seats, 22% of the hill and 7% of the near terraces empty at a full house: about 1,000 fans (was 1,200 at 9 × 13 px). A home gate short of capacity leaves that share of the seats bare (attendance ÷ seats, #824). Two atlases, one a view (512 × 620 and 512 × 520 texels), painted in the art worker. |
| `HUSH` / `DUST` | `src/art/match/fans.ts` | 0.15 / `#5f5a6b` | How far every spectator fades toward one dusty tone, so a full stand stays behind the play (#1617). 0 makes the stands as crisp as the players; 0.25 looks washed out. |
| Crowd reactions | `src/scenes/MatchScene.ts` `crowdReact` | try: scorers 0.95 for 3.2 s, the other side's groan 0.9 for 2.6 s; a kick at goal missed: kickers' groan 0.85 for 1.8 s; kick-off and full time: everyone up for 2.4 s / 6 s (half-time 0.6) | Moods decay on the crowd tick (220 ms). A groan is hands on a bowed head (`crowdPose` pose 5); heads go up while the loose ball is over `CROWD_HEADS_UP_M` (6 m: a bomb, a kick at goal); the six home flags (`flag` seats) fly while the home side's mood is 0.5 or more. **Assumed (needs Leon)**: the strengths and lengths. |
| `WAVE_MARGIN` / `WAVE_LULL_MS` / `WAVE_PER_TICK` / `WAVE_LAPS` / `WAVE_REST_MS` / `WAVE_BAND` | `MatchScene.ts`, `crowd.ts` | 18 pts / 9 s / 0.022 / 2 / 40 s / 0.045 | A Mexican wave round the hill and the grandstand when one side is 18 clear and nothing has stirred the crowd for 9 s: about 10 s a lap, twice, then 40 s before another; anything that stirs the crowd stops it. Never under prefers-reduced-motion. **Assumed (needs Leon)**: when it starts. |
| `BOARD_W` × `BOARD_H` / `FLASH_MS` / `FLASH_WORD_MS` / `BEAT_MS` | `src/art/match/scoreboard.ts`, `src/scenes/matchOfficials.ts` | 58 × 32 px / 3.6 s / 2.6 s / 280 ms | The ground's LED scoreboard (#673) on the grandstand roof behind halfway, or on a pole there when the ground is still a hill (#824): both tags (the score bug's) and points in the 3×5 font at double size, sheared onto the stand's line. It shows the drawn tick's score, a replay's while one plays, so it agrees with the score bug (checked 311 times through a career match at ×8: no difference). A score flashes TRY!/GOAL/POINT in the scorer's colours on 280 ms beats for 2.6 s, then the score; under reduced motion the word holds still. No player, standing or jumping anywhere on the ground, can overlap it (a test walks the whole ground). After dark an additive copy (night 0.85, dusk 0.55) keeps the LEDs lit through the grade. |
| `LIGHTS_STAGGER_MS` / `LIGHTS_FLICKER_MS` / `LIGHTS_WARM_MS` | `src/art/match/atmosphere.ts` (`floodlightRamp`) | 450 / 360 / 2200 ms | At a dusk or night fixture the floodlights come on at kick-off (#673): bank by bank 450 ms apart, each stuttering on-off-on, then warming from a third to full; the grandstand's lights with the last bank. All on 3.5 s in. Wall clock; under reduced motion, and by day, they are as they were. |

Tests: `tests/match/view/popups.test.ts`, `tests/match/view/officials.test.ts`, `tests/art/match/crowd.test.ts`, `tests/art/match/scoreboard.test.ts`, `tests/match/lab/stats.test.ts`, `tests/match/view/wrestleBar.test.ts`, `tests/match/view/kickLayer.test.ts`, `tests/match/view/traitLayer.test.ts`, `tests/match/view/replay.test.ts`, `tests/match/view/contestLayer.test.ts`.

## 10. Legs (§8)

All in `src/match/league/fatigue.ts`; the tank lives on each player in `live/types.ts`.

| Knob | Value | Effect |
|---|---|---|
| `fatigue.runCost` | 0.00015 × 9/7 per metre | Running drain. Was 0.00015 on a 9:00 half; ×9/7 keeps the same share of a 7:00 half as tired. The gas tank (seconds of a sprint) is not scaled. |
| `fatigue.contactCost` | carrier 0.006 × 9/7 · tackler 0.004 × 9/7 | Per contact, any outcome (and per joiner). Scaled with the half, 2026-10-25. |
| `fatigue.wrestleCost` | carrier 0.008 × 9/7 per man per s · tackler 0.006 × 9/7 per s | The wrestle's price. Scaled with the half. |
| `fatigue.recoverWalk` / `fatigue.walkSpeed` | 0.0002 × 9/7 per s under 1.5 m/s | Getting a breather in play. 0.001 cancelled most of the drain. Scaled with the half. |
| `fatigue.recoverStop` | 0.002 × 9/7 per s | After a try / before a restart. Scaled with the half. |
| `fatigue.drain.offset` / `.perStamina` / `.min` / `.max` | 1.5 − Stamina × 0.01, clamp 0.6…1.4 | The drain rate `drainRate`: Stamina 50 ×1, 80 ×0.7, 20 ×1.3. `perStamina` is how much Stamina matters (§25). |
| `fatigue.contest.*` | carrierBust / carrierFend / carrierOffload / tacklerBigHit 0.1 · tacklerBust 0.06 | Fatigue weights in the contest recipe (`contest.ts`): a tired carrier −0.1 × tiredness on bust, fend and offload, a tired tackler −0.1 on the big hit and +0.06 to the carrier's bust. |
| `fatigue.workhorseSave` | 0.1 × level mult | Workhorse I ×0.9, II ×0.84, III ×0.78. |
| `fatigue.tiredAt` / `fatigue.spentAt` | 40% / 20% | Tiers; `tiredness` feeds the contest 0 / 0.5 / 1. |
| `fatigue.tiredSpeed` / `fatigue.spentSpeed` | ×0.9 / ×0.8 | Top speed. |
| `fatigue.markerDartBonus` | 0.18 | Adds up to 18 percentage points to the ordinary dummy-half dart chance. The bonus scales with mean tiredness among the available markers assigned to this ruck and within `live.sprintCloseM` (8 m) of its mark. Two tired markers add 9 points, giving a 17% chance at the default base. A `tired-marker` dart cue identifies rolls inside the bonus band. 0 restores the base roll. |
| `fatigue.lineSpeedLoss` | 0.08 | Scale the advance of the defensive line by `1 − loss × mean tiredness` among eligible line defenders. A fully tired line advances 4% slower and a spent line 8% slower. 0 restores the preset's advance. |
| `fatigue.gassedReset` | 30% | COOKED! (legs under 20%) is announced again only after he gets back above this. |
| `LEGS_ENERGY` | fresh 1 · late 0.38 · spent 0.18 | Lab Legs picker (`#lab?legs=`). |

## 10a. Sprint and gas (§8.2)

`src/match/league/gas.ts` (`gas.*`) and the who-sprints rules in `live/positioning.ts` `assignTargets` (`live.*`).

| Knob | Value | Effect |
|---|---|---|
| `gas.cruise` | 0.94 | Pace when not sprinting. **The main lever on tries**: 0.88 gave 3.9 a match between even sides, 0.94 gives 5.0–5.5, 1.0 restores pre-F2 (7.2). |
| `gas.blown` / `gas.recoverAt` | 0.75 / 25% | Pace with the tank empty, until a quarter is back. |
| `gas.tankBase` / `gas.tankPerStamina` | 1.5 + Stamina/18 s | Seconds of sprint: 3.2 / 4.3 / 5.9 at Stamina 30 / 50 / 80. Base raised 0.5 → 1.5 with the line-break second wind (Leon, 18 Dec 2026; 60 matches: tries 4.22 → 4.50 a match). |
| `gas.refillBase` / `gas.refillPerStamina` / `gas.standRefill` | 12 − Stamina/25 s, ×1.5 standing | Empty to full while cruising (× 0.5 + 0.5 × legs). |
| `gas.jetsTank` | 0.4 × level mult | Jets: a bigger tank (I ×1.4, II ×1.64, III ×1.88). |
| `specials.flatChat.drain` | 0.5 | Flat chat (#1581, [Specials](#specials-1580-specialsmd)): for the rest of the set his sprint drains the tank at this × the usual rate, so a full tank lasts twice as long. Each player's `sprintDrain` is 1 otherwise; `stepGas` is given `tankS / sprintDrain`, and the bomb chase's sprint budget (`live/kicks.ts`) reads the same. |
| `gas.sprintRunCost` / `gas.cruiseRunCost` | ×1.5 / ×0.9 | Legs cost per metre × `fatigue.runCost`. ×0.9 keeps F's drain (39% at full time, F had 40%). |
| `gas.breakBurst` | 1 (off) | Sprint × this right after a break. Measured: no effect on tries. |
| `gas.breakRefill` | 1 (on) | Second wind: >0 fills the carrier's tank (`refillTank`, up to his legs, a blown tank cleared) the moment he breaks the line (`live/calls.ts` `watchLineBreak`); 0 = off. With `gas.tankBase` 1.5, 60 matches (Leon, 18 Dec 2026): breaks run down dry 25% → 8%, tries 4.22 → 4.50 a match (+7%). |
| `live.sprintLaneM` / `live.sprintLaneW` | 15 / 3 m | The carrier goes when nobody is this far ahead in his lane. At 6 m he sprinted off every play-the-ball and ran dry on a third of carries. |
| `live.sprintCloseM` | 8 m | A committed defender sprints the last stretch (all of them when the line is broken). |
| `live.supportSprintM` | 10 m | Support within this of the carrier sprints when he does. |
| `live.runDownTicks` | 120 (6 s) | Caught from behind by a sprinting man this soon after breaking: RUN DOWN!. |

Tests: `tests/match/league/gas.test.ts` (the chase: Speed 90 / Stamina 30 caught inside 35 m by Speed 70 / Stamina 80; with Stamina 70 he gets away), `tests/match/view/sprintLayer.test.ts`.

## 11. The wrestle (§8.1)

All in `src/match/league/wrestle.ts`; `live/contact.ts` `stepWrestle` runs it (and `live.joinM`).

| Knob | Value | Effect |
|---|---|---|
| `wrestle.fightBase` / `wrestle.fightSpread` / `wrestle.fightLegs` | 1.1 s / ±25% roll / −50% spent | Carrier's fight; Str /120 and Sta /240 tilt it. |
| `wrestle.gripBase` / `wrestle.joinGrip` | 1.3 s / +0.35 s per joiner | Defenders' grip; Str /150, IQ /300. Lower → more late busts (1.25 gave ~8 a match). |
| `wrestle.holdLegs` | −40% spent | A tired tackler holds and grips less. |
| `wrestle.gang` | ×1 / ×1.5 / ×2 | Drain for one / two / three men (summed holds × this). |
| `wrestle.maxMen` / `live.joinM` | 3 / 6 m | Most in a tackle; free defenders this close come in to help. |
| `wrestle.driveSpeed` | 1.5 m/s × fight left ÷ men | Metres after contact. |
| `wrestle.ruckQuickTicks` / `wrestle.ruckSlowTicks` | 5 / 18 | Ticks down before the play-the-ball … |
| `wrestle.quickS` / `wrestle.slowS` | 0.35 s / 1.2 s | … for a wrestle this short / long (linear between). QUICK PTB! / slow line at the ends. |
| `wrestle.wrestleMaxS` | 3 s | Held at the latest. |

**Held up over the line** (#652 part 1, BAK-208 §8.1). Also in `wrestle.ts` (`HELD_UP`,
`heldUpChance`); `live/contact.ts` `holdUp` draws the one roll, from `stepWrestle` (driven
over in the wrestle) and from `stepPlay`'s try check (`heldUpAtLine`, carried over in open
play). The roll is drawn only when he is in contact at the line and it is a contest.

| Knob | Value | Effect |
|---|---|---|
| `heldUp.on` | 1 (**0 = off**) | 0: no roll, every carrier over the line scores, every seed exactly as before #652. |
| `heldUp.reachM` | 2.5 m | Carried over in open play: free defenders (not down, not beaten, onside) this close are on him, three at most. Higher: more men on him at the line, more contests. |
| `heldUp.oneManFight` | 1 | A lone tackler is a contest only when the carrier's drive is at most this (the share of his fight left in the wrestle, or of his top speed in open play). At 1 the threshold is always passed: any lone tackler contests and the odds alone fall with drive (Leon, 13 Nov 2026). 0.35 is the first rule (a lone tackler only on a carrier with little drive left; with `heldUp.base` 0.6, a held-up in 3–8% of matches, measured before #650). At the default, on top of #650 (16 Nov 2026): a held-up in 20–30% of whole matches, 0.2–0.4 a match, tries 1.95 → 1.72 a match across `standard.json`'s rows (BAK-208 §8.1). |
| `heldUp.base` | 0.75 | Chance two average fresh men hold up an average fresh carrier with no drive left (0.6 under the first rule). |
| `heldUp.perMan` | 0.15 | Added for a third man, taken off for a lone one. |
| `heldUp.drive` | 0.3 | Taken off × his drive at the line (0–1). A carrier at full pace with two on him, as quick as the first man: 0.45 (0.47 if he is 1 m/s slower); one man on a carrier at 90% of his top speed: about 0.33. |
| `heldUp.momentumPerMs` / `heldUp.momentumCap` | 0.02 / ±0.06 | Taken off per m/s he is quicker than the first man (added when slower), capped. |
| `heldUp.strength` | 0.4 | × (the men's average `holdOf` − his own): Strength /120, each less the legs he has lost (`wrestle.holdLegs`). 20 Strength points ≈ 7%. |
| `heldUp.wreckingBall` / `heldUp.brickWall` | 0.1 / 0.1 per level multiplier | A Wrecking Ball carrier is held up less; a Brick Wall among two or three men more (named on the pop-up). |
| `heldUp.max` | 0.8 | Never surer. |
| `heldUp.restartM` | 10 m | The restart: a play-the-ball this far out, level with where he was held (at least `touch.restartInM` in from touch), by the man held up, the tackle counted; on the last, a handover there (the other side's play-the-ball, a fresh set). |

Tests: `tests/match/league/fatigue.test.ts`, `tests/match/league/heldUp.test.ts`.

**Corner cover tackle** (#652, BAK-208 §8.1). `cornerCover.ts` owns the odds.
`live/contact.ts` checks the open lane, makes the roll, and records the result.

| Knob | Value | Effect |
|---|---|---|
| `cornerCover.on` | 1 (**0 = off**) | 0 keeps ordinary positioning and contact, with no extra roll. With it off, the event stream matches the previous engine (revision 20). |
| `cornerCover.readFromM` / `cornerCover.touchM` | 28 / 15 m | Goal-line and touchline bounds for the fullback to read a clear run at the corner. |
| `cornerCover.fromM` / `cornerCover.reachM` | 10 / 2.7 m | A dive is eligible up to 10 m short of the line and only when the fullback is actually within 2.7 m. |
| `cornerCover.readPerPoint` | 0.003 | Extra chance per point of defence over footwork. |
| `cornerCover.tapWindow` / `cornerCover.stumbleM` | 0.22 / 2 m | The next 22 percentage points after a clean save give an ankle tap if the runner can stumble this far and stay short. |
| `cornerCover.frontCos` | 0.8 | Defenders arriving more squarely in front than this cosine use the ordinary contact contest. |
| `cornerCover.base` / `cornerCover.perMs` / `cornerCover.reachCost` | 0.61 / 0.055 / 0.20 | Start at 61%, add 5.5 percentage points per m/s the fullback is quicker, subtract 20 points at full reach scaled by the gap, and clamp to 0–100%. |

### 11.2 Goal-line stands (#657)

The knobs in `src/match/league/goalLineStand.ts` take full effect on the third straight
fresh set within 20 m and half effect on the second, when the banner appears. Only play near the line uses them.

| Knob | Value | Effect |
|---|---:|---|
| `goalLineStand.on` | 1 | 0 disables the counts, cues and adjustments. The opt-out adds no draws and restores the previous match. |
| `goalLineStand.announceSet` | 2 | Count and announce the stand at this consecutive start. The pressure still peaks on set three. |
| `goalLineStand.zoneM` | 20 m | Furthest fresh set start from the attacked line to qualify, inclusive. The same distance gates pressure during the set. |
| `goalLineStand.compression` | 0.30 | Free line defenders aim this fraction of the way from their normal lane toward the ruck. |
| `goalLineStand.defenceLegs` | 0.40 | Fractional extra cost of defensive running, contact and wrestling. |
| `goalLineStand.podWeight` / `goalLineStand.edgeWeight` | 0.55 / 1.10 | Fractional extra weight for a feasible forward pod or edge packet, using the same shape draw. |
| `goalLineStand.earlyKick` | 0.08 | Added to the natural chance of kicking on the second-last tackle. |
| `goalLineStand.cornerBombWeight` | 0.50 | Added to the natural last-tackle kick-type weight when a corner chase is already viable. |

## 12. Balance targets (§7) and how to measure

The 26 Oct tuning pass also checks the neutral 60 v 60 guardrails: about
5–6 total tries and 0.20–0.30 grubber tries a match. The report exposes
grubber outcomes and flags those tries, repeat sets at 0.05–0.30, and
drop-outs at 0–0.15. Repeat/drop-out band edges remain provisional; see
`docs/status/2026-10-balance.md`. These rare counts print to three decimals.

Historical calibration per 14-minute Nines match (two 7:00 halves), both sides combined, 60-rated teams. These bands are a reference, not approved 5-minute targets: tackles
117–163 · line breaks 10–19 · offloads 6–11 · errors 8–12 · kicks 16–25 · tries 4–7 ·
completion 70–80%; stronger team wins ~70% at a 20-point rating gap. The count bands
were the 9:00-half bands ×7/9, rounded, on 2026-10-25, so a shorter match is not marked
low just for being shorter. Completion is a rate and did not move. Measure with the
balance harness (`balance/README.md`, the `balance-experiments` skill): `npm run balance`
plays whole matches (§13) over many seeds and marks every count against these bands.
**Completion** (`completion`, a share, not scaled for a stretch) is the side's sets not ended
by its own error (knock-on, spilt kick, loose pass), an intercept or strip against it, or a
penalty against it; a kick, a try or a handover on the last completes a set, and six-again
starts a new one (`LiveSim.sets` / `setsCompleted`; counting rolls no dice). Measured
(standard plan `20261019-174119-standard`): 66–70% across the scenarios, even sides 68.2%,
a shade under the 70–80% band; left as is (errors are in their band at 12.7). After the
grubber chase, eased to a 24 m start and a 3 m lead (25 Oct,
`20261025-150020-grubber-ease-confirm`, 80 seeds) even sides complete 70.8%
and score 5.4 tries (grubber tries 0.25). The longer chase
(`20261025-140642-loose-ends`) completed 69.3% and scored 5.6, and a 70-rated
side beat a 50-rated side 69% of the time. Completion
on the eased even row is 70.8%, and tries are inside 4–7. The Balance workflow re-runs `balance/plans/standard.json`
on every match-code change to `main`; the Balanced-v-Balanced test in `presets.test.ts`
still pins the coarse bands so a tuning change that breaks them fails CI.

**Line breaks** (Phase 3) are their own count: in open play the carrier gets
`live.lineBreakM` (1 m) goal-side of every defender but the last man, once per stretch of
play until the next tackle or stoppage. The sim emits `line-break` (the contract's `break`:
season stats and Player of the Match count it). The harness column `lineBreaks` carries the
§7 band; `breaks` counts every beaten tackler (busts, fends, steps) and has no band. Measured
(standard plan, run `20261019-140935-standard`): about 19 a match between even sides
(15–27 across the plan), above the band; the count adds no dice, so no match changed.

| Knob | File | Value | Effect |
|---|---|---|---|
| `live.lineBreakM` | `src/match/league/live/knobs.ts` | 1 m | How far goal-side of all but the last man counts as a line break (a measure, not play). |

**Tackles and the band** (Phase 3): between even sides the sim made about 196 tackles a
match, a tackle every 5.5 s of game clock. A real NRL match runs at about 7.5 s a tackle of
game clock (some 640 tackles in 80 minutes) and close to 5 s of ball in play; 90–120 in 18
minutes is 9–12 s a tackle, slower than the real game. The play-the-ball was quick (tackle to
ball played about 2.2 s, NRL about 3 s). Slowed to 3 s, tackles come down to about 170 and
kicks to 20 with tries in the band, but a slower game is less tiring and the legs tuning (§8,
§10a) and the tactics tests were set on the old tempo; a 4.5 s ruck still gives 141 tackles
and drops tries to 4 (tempo sweep `20261019-141554-tempo-2`). **Assumed (needs Leon), 2026-10-19:**
the tempo stays and the bands move to it: tackles 150–210, line breaks 13–24, kicks 20–32
(the old bands scaled ×1.67 low, ×1.75 high; per tackle the sim's line breaks and kicks were
already in them). `BANDS` in `src/match/balance/report.ts` marks the new ones.

## 13. The match: clock, halves, points (BAK-207 §5.1, 2a)

Two 7:00 halves of real sim time (was 9:00; Leon, 2026-10-25, so a watched match is
shorter). The clock runs while the ball is in play (play, tackle,
ruck) and stops from a try to the restart kick. At time up the siren sounds and play goes
on until the ball is dead: a tackle completed, a try (after its celebration), a knock-on,
or a man still down from the tackle when the siren goes. Half-time swaps the ends and the
side that received the opening kick-off kicks off the second half. The measurements in
this section were taken on 9:00 halves.

The rules are the content pack's (#361): the AU pack's values are in `src/content/au.ts`,
and `NINES` in `src/match/league/rules.ts` is that same object, so the knob names are as they were.

| Knob | File | Value | Effect |
|---|---|---|---|
| `rules.halfMinutes` | `src/content/au.ts` (`NINES`, `rules.ts`) | 2.5 | Length of each half (match-clock minutes). Was 7; Leon selected 2:30 on 13 Nov 2026. Viewing time at ×1 varies with stoppages and play-on. |
| `rules.tryPoints` / `rules.conversionPoints` / `rules.fieldGoalPoints` | `au.ts` | 4 / 2 / 1 | Points for a try, a conversion and a field goal (penalty goals come with 2e). |
| `rules.halfTimeTicks` | `au.ts` | 60 (3 s) | The break on screen before the second-half kick-off. |
| `rules.halfTimeLegsBack` | `au.ts` | 0.5 | At half-time each player gets back this share of the legs he has lost (BAK-208 §8.2); his gas tank is filled to his legs. |
| `rules.playOnMaxS` | `au.ts` | 60 s | After the siren, the half ends at the next dead ball or after this long, whichever is first. |

Measured over the standard plan, 20 whole matches a row (against single 18-minute
stretches with no half-time): even sides end on 52% legs (35%); stamina 30 v 80 ends
36% / 69% (23% / 63%) and fliers v stayers 34% / 69% (19% / 59%), with the fliers
winning 10% instead of none; COOKED! goes from about 5.6 a match to almost none between
even sides. Tries, breaks, tackles and kicks barely move. With four-point tries only,
30% of even matches are drawn; conversions (2c) bring that to about 10% (§15).

Tests: `tests/match/league/match.test.ts`.

## 14. Interchanges (BAK-207 §5.1, 2b; BAK-208 §8.2)

Each side carries a bench of up to four (`TeamSheet.bench`) and a rotation policy
(`TeamSheet.rotation`: off, standard, heavy; standard by default). After a try the coach
takes off his most tired men, most tired first, each for the freshest bench man who is
fresh enough. At a live stoppage the man coming off heads for the near touchline by his team’s bench. After the handoff he finishes his jog to his seat while his replacement joins play. At half-time swaps happen in the
sheds after the break's recovery. A tired start finds the bench rested at `recoverCap`.

| Knob | File | Value | Effect |
|---|---|---|---|
| `bench.size` | `src/match/league/bench.ts` | 4 | Players a sheet's bench holds. |
| `bench.recoverPerMin` / `bench.recoverCap` | `bench.ts` | 0.05 × 9/7 / 0.9 | A benched man's legs come back this much a minute, up to 90%. Was 0.05, which reaches the cap across 18 minutes; ×9/7 reaches it across 14. |
| `bench.jogOffS` | `bench.ts` | 12 s | The man coming off gets this long to reach the touchline; after that the swap is made where he stands. |
| `bench.impact.on` | `bench.ts` | 1 | Enables the bench-side interchange and the substitute’s first two involvements. At 0 the previous nearest-touchline interchange applies. |
| `bench.impact.uses` / `.carryM` | `bench.ts` | 2 / 2 m | Total carries and tackles per stint with an edge. An uncontested carry starts after this distance with the ball. At 0 uses the route is the same and the playing edge is off. |
| `bench.impact.pace` / `.burstTicks` | `bench.ts` | 0.12 / 16 ticks | Raises the runner’s speed ceiling by 12% for up to 0.8 s of the carry. |
| `bench.impact.contestEdge` / `.grip` | `bench.ts` | 0.055 / 0.08 | Shifts the existing first-contact roll in favour of the fresh participant. The shifts cancel when both are fresh. A fresh tackler or legal assist adds 8% to his own grip. |
| `bench.standard.offBelow` / `.gain` / `.perStoppage` | `bench.ts` | 0.55 / 0.15 / 2 | Standard rotation: off under 55% legs, for a man at least 15% fresher, two at a time. |
| `bench.heavy.offBelow` / `.gain` / `.perStoppage` | `bench.ts` | 0.7 / 0.1 / 3 | Heavy rotation: off under 70%, 10% fresher, three at a time. |

Rival benches are rolled 3 points under the club's starters (`teamSheetFromRival`).

Swaps happen only at a stoppage, with one exception: the coach's Fresh legs call (#367,
§20) may swap a man where he stands at a play-the-ball. A man brought on by it counts as
already swapped at that stoppage, so the rotation's own swaps there skip him and his bench man.

Measured (20 whole matches a row, flat 60-rated squads): legs at full time 52% with no
benches, 71% on standard (about 6.5 swaps a match, both sides), 68% on heavy (about 10:
it swaps men who are only a little tired, for bench men only a little fresher); heavy
against no bench ends 71% / 52% and wins 50% of matches (20% drawn). Stamina 30 v 80 goes
from 36% / 69% legs to 60% / 71% on standard benches (still no wins, 15% drawn) and to
65% / 72% with the Stamina 30 side on heavy, which wins one in five; fliers v stayers
wins 25% (35% drawn) against 10%. COOKED! all but disappears and late busts halve.
Tackles, breaks and kicks barely move; tries between even sides 5.6 → 6.1.

Tests: `tests/match/league/bench.test.ts`.

## 15. Goal kicking (BAK-207 §5.1, 2c; BAK-208 §4.4)

Every try is followed by a conversion: a Nines drop kick by the scoring side's kicker
(slot 5), taken in line with where the try was grounded and as far back as makes the
posts widest (√(near × far upright offsets), between 10 and 35 m). The clock is stopped.
A kick at goal goes over when its sideways error, normal with a spread of `errorDeg` ×
(1 + metres × `errorPerM`) × (1 − (Skill − 60) × `errorPerSkill`) × Big Boot's accuracy
multiplier, falls inside half the angle the uprights make from the spot. Field goals: in
the last `fieldGoalLastS` of the match, with the kicker's side level or a point behind,
when he has the ball within `fieldGoalRangeM` of the posts on tackle 3 or later, he goes
for it `fieldGoalChance` of the time (decided once a set); `chargeDown` of them are
blocked. A miss is a dead ball: the defence restarts with a tap on their 20 (a stand-in
until 2d's dead-ball restarts).

| Knob | File | Value | Effect |
|---|---|---|---|
| `goals.halfPosts` | `src/match/league/goals.ts` | 2.75 m | Half the gap between the uprights. |
| `goals.errorDeg` / `goals.errorPerM` / `goals.errorPerSkill` | `goals.ts` | 5° / 1/40 per m / 1.2% per Skill point | The kick's sideways error (one standard deviation). |
| `goals.minBackM` / `goals.maxBackM` | `goals.ts` | 10 / 35 m | How far out a conversion is taken. |
| `goals.conversionTicks` / `goals.conversionMaxTicks` | `goals.ts` | 30 / 160 | Lining it up once on the spot (1.5 s); the longest the conversion waits for him. The view plays the kicker's routine across the first (#669, `goalStrikeTick` in `goals.ts`). |
| `goals.fieldGoalLastS` | `goals.ts` | 140 s | Field goals only in the last 2:20 of the match. Was 180 s, the last sixth of 18:00. |
| `goals.fieldGoalSoonExtraS` | `goals.ts` | 47 s | An AI coach holds his attack call this long before a field goal is on. Was 60; 60 × 7/9, rounded. |
| `goals.fieldGoalMargin.0` / `.1` | `goals.ts` | −1 / 0 | …with the kicker's side level or a point behind. |
| `goals.fieldGoalRangeM` / `goals.fieldGoalFromTackle` | `goals.ts` | 30 m / 3 | …within 30 m of the posts, on tackle 3 or later. |
| `goals.fieldGoalChance` | `goals.ts` | 0.7 | How often he goes for it when it is on (once a set). |
| `goals.chargeDown` | `goals.ts` | 8% | A field goal charged down: a loose ball. |
| `goals.goalTicks` | `goals.ts` | 30 | The celebration after a field goal before the restart. |
| `rules.bonusTryPoints` | `au.ts` | 5 | A try grounded in the **bonus zone**, the in-goal between the posts (Nines; the line counts). |
| `goals.bonusClearM` | `goals.ts` | 5 m | Over the line, the carrier goes round under the posts while no defender is this close; with one closer he grounds it where he is. |
| `goals.bonusMaxTicks` / `goals.bonusDeadM` | `goals.ts` | 50 (2.5 s) / 2 m | …for at most this long, and grounds it before he is this close to the dead-ball line. |

Odds from a conversion spot at Skill 60 (Skill 80 / Big Boot I): under the posts 99%;
grounded 9 m off centre 81% (92 / 88); 14 m off 55% (68 / 63); 20 m off 36% (46 / 41);
in the corner 19–25%. Field goal straight in front: 70% from 20 m, 56% from 25 m.

Measured (standard plan, 20 whole matches a row): about 53% of conversions go over
(3.5 of 6.6 tries between even sides; 7.4 of 11.1 for 70 v 50, whose tries come more
central); field goals are rare, about one match in ten, as in real Nines. Draws between
even sides fall from 30% with four-point tries only to about 10%. Nothing else moves
beyond luck except where the extra stoppages give legs back (fewer swaps in 70 v 50).

**Bonus zone** (Leon, 2026-10-19: in with 2c; current Nines rule). Measured (standard plan,
20 whole matches a row, run `20261019-111110-standard`): 0.3 bonus tries a match between
even sides (of 6.5), 1.0 for 70 v 50 (of 11.3), 0.5–0.8 elsewhere; nothing else moves
beyond luck. Sweep of `goals.bonusClearM` (run `20261019-111152-bonus`): 3 m doubles them
for the stronger side (1.9 a match); 7 m changes nothing. Overlay and banner count five
(**BONUS TRY!**); `bonusTries` report column.

Tests: `tests/match/league/goals.test.ts`.

## 16. Touch, dead ball and restarts (BAK-207 §5.1, 2d; BAK-208 §4.4)

The side that touched the ball last loses it when it leaves the field. **Touch** (a kick
bouncing out, a loose ball, a carrier bundled out): a play-the-ball for the other side,
level with where it went out, 10 m in from touch and at least 10 m off a try line.
**On the full**: the same, level with where it was kicked. **40/20**: a kick from inside the
kicker's own 40 that bounces out inside the other side's 20 — a tap for the kicking side
instead. **Dead** (over the dead-ball line or into touch-in-goal) off the attack gives the defence a tap on its 20 m line. A defender who gathers a live kick in-goal can run it out. The 40, the 20
and the 20 m restart are the marked lines (`lineM`, §1: Leon, 10 Dec 2026), so they squeeze
up with the field: on the 60 m default the 40 is 24 m and the 20 is 12 m from the try line,
and the 40/20 is on at every length (it was off on 60 m, where the unscaled zones met). Dead off the
defence, or a defender held in his own in-goal: a goal-line drop-out (kicked from the middle
of his try line, 38 ± 6 m). A set piece is a stoppage: the clock stops and the coaches can
interchange (§14). All of it is `src/match/league/touch.ts`, played out in `live/restarts.ts`.

| Knob | File | Value | Effect |
|---|---|---|---|
| `touch.findTouch.own20` / `.ownHalf` / `.midfield` / `.attackingHalf` / `.redZone` | `src/match/league/touch.ts` | 0.6 / 0.5 / 0.35 / 0.15 / 0 | How often a territory kick goes for touch, by the kicker's zone (else to the fullback as before). |
| `touch.touchInsideM` / `touch.touchScatterM` | `touch.ts` | 4 / 5 m | A touch-finder aims to land 4 m in, ± 5 m (× Big Boot accuracy): past the line is out on the full (about one in ten). |
| `touch.touchRollM` | `touch.ts` | 9 m | A touch-finder rolls on 9–13 m after it lands (other kicks 4–8 m). |
| `touch.fortyTwenty` / `touch.fortyTwentyTrait` | `touch.ts` | 0.90 / 0.2 | Attempt probability on an eligible last-tackle long kick, plus the Big Boot and Playmaker boosts. The kick must bounce into touch inside the marked 20. |
| `touch.fortyTwentyLandM` / `touch.fortyTwentyInsideM` | `touch.ts` | 23 line metres / 3 m | Aim 3 marked metres outside their 20 and 3 physical metres inside touch. The bounce determines where it crosses. |
| `touch.grubberLongM` | `touch.ts` | 6 m | A grubber runs on up to this far past its spot; past the dead-ball line it is dead. Was 9; with a spot 3 m into the in-goal, 6 keeps a close-in grubber short of the dead-ball line. |
| `touch.grubberInfield` | `touch.ts` | 0.4 | Share of the grubber's aim pulled back from the chasing winger toward the kicker (0 = on the winger). |
| `touch.grubberMissM` | `touch.ts` | 14 m | Scatter either side of that lane. |
| `touch.restartInM` / `touch.restartFromLineM` | `touch.ts` | 10 / 10 m | Restarts 10 m in from touch and at least 10 m off a try line. |
| `touch.bundleNearM` / `touch.bundle` / `touch.bundleBigHit` | `touch.ts` | 1.2 m / 0.4 / 0.7 | A carrier held (smashed) this close to the touchline is bundled into touch this often. |
| `touch.autoGround` | `touch.ts` | 0 | Set to 1 to replay the automatic grounding rules used before revision 47. |
| `touch.groundNearM` / `touch.groundDeepM` | `touch.ts` | 8 / 3 m | In legacy replays a defender grounds it if an attacker is this close or he is this deep; else he runs it out. |
| `touch.setMinTicks` / `touch.setMaxTicks` | `touch.ts` | 30 / 200 | A set piece waits 1.5–10 s for the players to set (and any interchange). |
| `quickTap.on` | `touch.ts` | 1 | At 0 all taps use the ordinary restart. |
| `quickTap.shortMen` / `quickTap.laneM` | `touch.ts` | 2 / 22 m | At least this many defenders in lanes within this distance of the tap mark must be visibly short. |
| `quickTap.shortM` / `quickTap.minShortM` | `touch.ts` | 5 / 2 m | Required depth still owed to both the defender's mark and the legal line at Footy IQ 60, with a 2 m floor after the captain adjustments. |
| `quickTap.iqPerPointM` / `quickTap.hotheadPerLevelM` | `touch.ts` | 0.06 / 1 m | Lower the required depth by this much per Footy IQ point above 60 or per Hothead level. Low IQ raises it. |
| `touch.dropOutM` / `touch.dropOutSpreadM` | `touch.ts` | 38 / 12 m | How far a goal-line drop-out goes. |

Measured (standard plan, 20 whole matches a row, run `20261019-113030-standard`), per match
between even sides: 3.0 kicks find touch, 0.45 go out on the full, 0.1 are 40/20s, 0.2
carriers are bundled out, 2.7 dead balls (20 m restarts), 0.4 drop-outs; kicks win about
640 m a match (about 26 m a kick that ends with the other side's ball). **The cost:** tries
between even sides 5.7 → 4.8 a match over 40 seeds (2 standard errors; run
`20261019-113119-2d-tries`), from grubbers that now roll dead and defenders grounding them
in-goal (each about half a try) and territory kicks pinning sides back; left for the Phase 3
balance pass (with #72, the grubber try rate). More stoppages mean more interchanges
(5 → 7 a match).

Tests: `tests/match/league/touch.test.ts`.

## 17. Penalties and six-again (BAK-207 §5.1, 2e)

### Handling advantage and scrums (#327)

| Tuning key | Default | Meaning |
|---|---:|---|
| `scrum.on` | 1 | Enable handling advantage, forward-pass rulings and scrum restarts. Zero reproduces the earlier restart rules for historical comparisons. |
| `errorAdvantage.looseTicks` / `possessionTicks` | 24 / 24 | Ticks allowed to collect after landing and to establish possession after collecting. |
| `errorAdvantage.gainM` | 4 | Ground gained from the pickup to take advantage. A second clean catch also takes it. |
| `errorAdvantage.flatM` / `flatChance` | 0.8 / 0.025 | Nearly level receiver threshold in metres and forward-release probability. |
| `errorAdvantage.hurriedChance` / `hurriedDepthM` | 0.055 / 2.5 | Full forward-release risk for hurried throws within this depth. Beyond it, divide the chance by one plus the extra depth in metres. |
| `scrum.formMaxTicks` | 190 | Maximum travel time before players settle on the mark. |
| `scrum.bindTicks` / `shoveTicks` / `heelTicks` | 22 / 44 / 14 | Bind to feed, feed to strike and strike to ball out. The 80 ticks take two real seconds at 2×. |
| `scrum.stealBase` | 0.125 | Chance of a steal with two equal, fresh packs. |
| `scrum.shovePerPoint` / `strikePerPoint` | 0.004 / 0.001 | Chance added per point of opposing shove or acting hooker IQ advantage. Mean shove weights each pack member's Strength by 0.5 plus half their remaining energy fraction. |
| `scrum.minSteal` / `maxSteal` | 0.025 / 0.36 | Lower and upper bounds on steal probability. |
| `scrum.firstReceiverDepthM` / `firstReceiverWidthM` | 7 / 6 | First receiver's depth behind the feed mark and width toward the open side. The non-feeding side uses the defensive line for depth. |

The balance report counts scrum awards by cause, retentions and steals. Elapsed seconds include stoppages at normal simulation speed. The Match Lab's corner fixture uses a knock-on directly into touch. Replay the retained feed with `#lab?scrum=corner&seed=2&home=rival-reapers&away=rival-crocs` and the steal with the same teams and seed 1.

**Six again** for ruck offences: a small chance at any play-the-ball (a defender lying in or
slow off the ruck), more after a slow wrestle (a tackler holding down). The tackle count goes
back to zero, even on the last (no handover). **Penalties**: offside as the ball is played (by
the defending side's preset: Rush most) and high shots (rare; a Hothead more). The penalty is
brought out to 10 m from the line. The captain's call (`choosePenalty`): **the shot at goal**
(a Nines drop kick, 2 points; from the mark) when it is at least 60% to go over and either the
last 233 seconds with his side no more than 6 behind and no more than 1 ahead, or the half ending
(20 s or the siren); else **tap and go** inside 25 m, or **kick for touch** (25 m × Big Boot
distance, never inside their 10) and a tap 10 m in from touch. A missed penalty goal is dead: a
20 m restart. After the siren only the shot keeps the half alive. Shown as **PENALTY!** over the
offender, the call over the taker (**GOING FOR GOAL**, **TAP AND GO**, **FOR TOUCH**), **SIX
AGAIN!** over the tackler; the commentary says why. Sin bins later (BAK-206 B7).

| Knob | File | Value | Effect |
|---|---|---|---|
| `penalty.ruckSixAgain` | `src/match/league/penalties.ts` | 0.008 | Six again at any play-the-ball. |
| `penalty.holdDown` | `penalties.ts` | 0.08 | Extra six-again chance after a slow wrestle (≥ 1.2 s). |
| `penalty.offside.slide` / `.rush` / `.compressed` | `penalties.ts` | 0.008 / 0.02 / 0.006 | Offside as the ball is played, by the defence preset. |
| `penalty.advantageTicks` | `penalties.ts` | 70 ticks (3.5 s) | Maximum play-on window after ordinary offside with the attack still in possession. Set to 0 for the immediate penalty. With it off, the event stream matches the previous engine (revision 22). |
| `penalty.advantageGainM` | `penalties.ts` | 8 m | Forward ground a carrier gains from the original mark to take the advantage. Line breaks and tries also take it. |
| `penalty.highShot` / `penalty.highShotHothead` | `penalties.ts` | 0.008 / 0.03 a level | A high shot in a made tackle. |
| `penalty.goalPoints` | `penalties.ts` | 2 | A penalty goal. |
| `penalty.shotMin` / `.shotLateS` / `.shotBehind` / `.shotAhead` / `.shotHalfEndS` | `penalties.ts` | 0.6 / 233 s / 6 / 1 / 20 s | When the captain takes the shot. `shotLateS` was 300 (the last five minutes of 18:00); 300 × 7/9, rounded. |
| `penalty.tapInsideM` | `penalties.ts` | 25 m | Else: tap inside this, kick for touch beyond. |
| `penalty.captainIq` | `penalties.ts` | 0.004 | The captain (N11, §29): the shot needs this much less likelihood per point of Footy IQ above `captainIqMid`, more below. |
| `penalty.captainIqMid` | `penalties.ts` | 60 | The Footy IQ at which the captain moves nothing (a sheet naming no captain reads as this). |
| `penalty.captainHotheadM` | `penalties.ts` | 8 m | A Hothead captain taps from this much further out, per level. |
| `penalty.touchGainM` | `penalties.ts` | 25 m | A penalty kick for touch gains this (× Big Boot distance). |
| `penalty.minTicks` / `penalty.maxTicks` | `penalties.ts` | 40 / 220 | The kick for touch is taken once the kicker is on his mark, 2–11 s. |

Measured (standard plan, 20 whole matches a row, run `20261019-124914-standard`), per match:
2.35 penalties (1.7 offside, 0.65 high shots) and 2.3 six-agains between even sides; slide v
rush 3.0 penalties, the Rush side conceding 1.85 to Slide's 1.15. Calls: mostly for touch
(1.9), some taps (0.45); shots at goal are rare (late and close only). Tries between even
sides 5.55. The extra dice reshuffle every seed; nothing else moves beyond luck.

Tests: `tests/match/league/penalties.test.ts` and `tests/match/league/penaltyAdvantage.test.ts`. The balance report's `penalties` column counts whistles including recalled offsides. `penaltiesWaived` counts advantage over.

## 18. Weather, injuries and the ball lost in contact (BAK-207 §5.1, 2f)

The match's weather (`MatchResult.weather`, rolled by matchday as today: 60% clear, 25% rain,
15% wind) now changes the play. **Rain**: every pass knock-on, every spilled kick and every
ball lost in the tackle is ×1.6. **Wind**: the match seed fixes a direction along the field
(#661). A long punt carries 14% further downwind and comes down 12% sooner. Into the wind
it lands 14% shorter and hangs 12% longer. The existing ±15% variation still applies to
distance. A side's wind benefit reverses at the break when it changes ends. `weather.windPuntOn: 0` restores the flat 12% carry and the previous hang. Penalty kicks
for touch carry 12% further and goal kicks spread 1.4× as wide. **Ball
lost in contact**: a held tackle or a big hit can jar the ball loose, a knock-on (SPILLED!;
the other side's ball), less for a skilful carrier. **Injuries**: a big hit can hurt the
carrier (the old engine's roll on injury risk and Injury Prone, × the difficulty's rate,
scaled to the live sim's 3½× big hits); he plays on at 85% pace (HURT!) until the next
stoppage, when the coach takes him off first for the freshest man on the bench, whatever the
rotation; with nobody left he plays on hampered. Injured men never come back on. `runMatch`
returns the injuries (1–3 weeks, by squad id), which matchday applies as it does today.

| Knob | File | Value | Effect |
|---|---|---|---|
| `weather.rainHandling` | `src/match/league/weather.ts` | 1.6 | Rain: knock-ons, spilled kicks, ball lost in contact ×. |
| `weather.windKick` | `weather.ts` | 1.12 | Penalty kicks for touch carry × in wind. With `windPuntOn` at 0, long punts use this flat carry again. |
| `weather.windPuntOn` | `weather.ts` | 1 | Seeded punt direction. 0 restores the flat wind carry and the previous hang. |
| `weather.windPuntCarry` / `weather.windPuntHang` | `weather.ts` | 0.14 / 0.12 | Long punts gain this share of carry and lose this share of airtime downwind, with the signs reversed upwind. |
| `weather.windJitter` | `weather.ts` | 0.15 | Long punts vary by ± this share of distance in wind after the directional adjustment. |
| `weather.windGoalSpread` | `weather.ts` | 1.4 | Wind: goal kicks' aim error ×. |
| `weather.lostHeld` / `weather.lostBigHit` | `weather.ts` | 0.006 / 0.03 | Ball lost in a made tackle / a big hit. |
| `weather.lostSkill` | `weather.ts` | 0.0001 a point | Less for each point of the carrier's Skill over 50. |
| `weather.injuryBase` / `weather.injuryPerRisk` | `weather.ts` | 0.005 / 0.036 | Injury on a big hit: base + risk/100 × perRisk (the old engine's 0.015 / 0.1, scaled). |
| `WEEKLY_FATIGUE.ENERGY_LOSS_PER_POINT` | `src/data/cards.ts`, `sheets.ts` | 0.004 | Starting energy lost per weekly fatigue point on the player club's Card-week sheet. |
| `WEEKLY_FATIGUE.INJURY_TIERS` | `src/data/cards.ts`, `sheets.ts` | >60 ×1.5, >80 ×2 | Card-week risk is scaled on the sheet so the existing big-hit injury roll applies the highest tier's chance multiplier. |
| `weather.injuryProne` | `weather.ts` | 1.4 | × for an Injury Prone carrier. |
| `weather.hurtSpeed` | `weather.ts` | 0.85 | A hurt man's top speed × until he comes off. |

Rain's break penalty in the old engine (breaks ×0.8) is not carried over: rain shows in the
handling instead.

Measured (weather plan, 60 whole matches a row, run `20261019-132027-weather`), even 60 v 60
per match: errors 13.6 clear, **20.9 rain**, 12.3 wind; balls lost in contact 1.65 / 2.8 /
1.5; conversions 55% clear, 50% rain, **44% wind**; kick metres 574 clear, **621 wind** (before directional wind)
(rain 509: fewer long kicks get away). Injuries 0.15–0.33 a match (the old engine 0.31; the
standard plan 0.1–0.55 by scenario). The standard plan (run `20261019-131950-standard`): errors
up about 2 a match (the ball lost in contact), still inside §7; nothing else beyond luck.

Tests: `tests/match/league/weather.test.ts`.

## 19. How much a rating gap counts (BAK-207 Phase 3, #87)

Every contact, sprint, step and pass leans to the better player, and over a match's two
hundred contacts the leans compound: with the sheets as written a 10-point gap won 97% and a
20-point gap every match, 70 v 35 by about 19 tries (the §7 target is about 70% at 20).
Before a match each side's stats are moved together toward the match average, keeping
`spread` of the gap between the sides: a 20-point gap plays as 4. Every player keeps his
edge over his teammates (a side's star still beats its weakest man by as much), and two
weak sides still play like weak sides (the move is toward the two sides' own average).

The opening kick-off is now a seeded coin toss: home always received it before, and between
even sides home then won only a third of matches (80 matches with away receiving: 50%).

| Knob | File | Value | Effect |
|---|---|---|---|
| `rating.spread` | `src/match/league/spread.ts` | 0.2 | Share of the gap between the sides' average stats that is kept (1: as written). |

Measured (run `20261019-135855-spread-confirm`, 80 whole matches a row; before: `20261019-134245-gaps`):

| Matchup | Stronger side wins, before → after | Tries, before → after |
|---|---|---|
| 60 v 60 | home 33% → 54% (the coin toss) | 5.5 → 5.6 |
| 70 v 50 / 50 v 70 | 100% → 74% / 81% | 11.3 → 5.7 |
| 70 v 35 | 100% → 93% | 18.5 → 5.9 |
| Stingrays (68) v Larrikins (35) | 100% → 90% | 18.2 → 6.3 |
| Wolves (71) v Crocs (60) | — → 60% | — → 5.4 |

The sweep (`20261019-135126-spread-2`, 40 a row): 0.3 gave 95% at a 20-point gap, 0.25 84%,
0.2 72%, 0.15 69%. Team-wide stat gaps all count for less, by design: in the standard plan
stamina 30 v 80 now goes 40% to the low-stamina side (was 10%), fliers v stayers 30% (was
35%), and 70 v 50 lost 6 tries a match. The legs mechanic test plays its sheets as written.

**Difficulty in the match (N12.2).** On Hard the player's rival plays with an edge, on Easy he
gives one away: `rivalEdge` rating points on every stat of every one of the rival's players,
starters and bench, added **after** the spread (`edgeSheets` in `spread.ts`, clamped to 1–100,
so each man keeps his edge over his teammates). `matchday.ts` names the rival's end and the
points (`rivalEdge`) and the live sim applies them (`LiveOptions.difficultyEdge`, carried by
the match on screen, its resume and fast-forward alike). Added before the spread the edge would
keep a fifth. Until N12.2 the difficulty multiplied the rival sheet's aggregates (×1.1 Hard,
×0.92 Easy, `scaleSheet`), which the live sim never reads: it changed no match (run
`20261020-114213-difficulty-scale`, three identical rows; a unit test in `matchday.test.ts`).
The strength-built fallback (a rival short of nine fit) gets the same edge on its generated
players. Normal has none, so its matches are exactly as they were: the standard plan's seven
cells are identical to the run before (`20261021-075107-standard` and, after the rebase onto
`main` at ea12527, `20261021-091408-standard` at f919d13, against `20261021-014058-standard`;
`git diff 6718006 ea12527` touches nothing under `src/match`, `src/sim`,
`src/systems/matchday.ts` or `src/data`, only `src/config.ts`, N12.3's overhead field and
ticket price, which no match reads). Rival-v-rival rounds (§24) have no difficulty.

| Knob | File | Value | Effect |
|---|---|---|---|
| `difficulty.hard.rivalEdge` | `src/config.ts` (`DIFFICULTY`) | +0.5 | Rating points on every stat of Hard's rival, after the spread. A point moves the player's even-rated win rate about 6 points. |
| `difficulty.easy.rivalEdge` | `src/config.ts` (`DIFFICULTY`) | −2 | The same for Easy's rival (negative: he plays weaker). |
| `difficulty.normal.rivalEdge` | `src/config.ts` (`DIFFICULTY`) | 0 | Normal: no edge, the match as before. |

**Target (Assumed, needs Leon):** against a rival level with his best nine, the player wins
about 8 points less on Hard than on Normal and about 8 more on Easy (N12, re-baselined in
`docs/status/2026-10-season.md`: the soak puts Normal at 58% within ±5 rating points, so about
50% and 66% there). Read in the harness, where Normal stands at 55%: each seed a new game's
squad on that difficulty through its opening lineup against a rival's generated squad level
with its best nine, both ways round (`balance/plans/difficulty.json`, a scenario per
difficulty; `difficulty-sweep.json` sweeps the edge).

The sweep (`20261021-042801-difficulty-sweep`, seeds 1–150, 300 matches a row, ±2.9; the
player's win rate and margin a game, a draw not a win):

| Edge (Hard +n, Easy −n) | Hard | Easy |
|---|---|---|
| none (before) | 49.7%, +0.3 | 51.0%, +1.4 |
| 0.5 | 45.3%, +0.1 | 56.3%, +3.2 |
| 1 | 41.7%, −1.3 | 56.0%, +3.6 |
| 1.5 | 40.7%, −3.4 | 59.3%, +4.7 |
| 2 | 35.7%, −3.9 | 61.0%, +6.2 |
| 3 | 31.7%, −5.4 | 66.0%, +8.3 |

With no edge, Hard's and Easy's new-game squads already win about 4 points less than
Normal's against a level rival (below), so Hard's rival needs half a point and Easy's two.
Confirmed on fresh seeds (`20261021-081159-difficulty`, seeds 1001–1200, and
`20261021-082512-difficulty-2001`, the same plan on 2001–2200; 800 matches a difficulty, ±1.8):

| Difficulty | Player win, no edge | Player win, the edge | Against Normal | Margin a game |
|---|---|---|---|---|
| Easy (−2) | 51.0% | **63.6%** | **+8.4** | +1.6 → +5.4 |
| Normal (0) | 55.2% | 55.2% | — | +2.6 |
| Hard (+0.5) | 50.9% | **47.9%** | **−7.3** | +1.9 → +0.9 |

Tests: `tests/match/league/spread.test.ts` (the spread; the edge: bench included, clamped,
every man's edge over his teammates kept, none on Normal); `tests/systems/matchday.test.ts`
(the aggregates never played; Hard's rival stronger after the spread, Easy's weaker, Normal's
untouched; the fast-forwarded match plays the same edge; the fallback sheet);
`tests/systems/difficulty.test.ts`; `tests/match/balance/balance.test.ts` (squad-built sides,
the knob by name); kick-off tests in `live.test.ts`, `match.test.ts`.

## 20. Coach calls (#73, `docs/specs/coach-calls.md` step 1)

A call is an input to the running sim at a tick (`LiveSim` option `calls`, or `call(side, c)`):
the same seed and calls give the same match, and no calls plays exactly as before (same
results, byte for byte). One call a set each way: one while the side has the ball, one while
it defends; a new set (the ball changes hands, or the count goes back) frees both. Play calls
(Hit-up, Shift) last until the next tackle; the rest last the set. Each call is announced
(`coach-call`, the call's name as a pop-up over the man it goes through). Calls refused now
say why ("not your ball", "one call a set", "tackles 3–4", "late in the set", "not in range").

| Knob | File | Value | Effect |
|---|---|---|---|
| `calls.hitUp.hitUps` / `.pass` / `.step` / `.offload` | `src/match/league/calls.ts` | +2 / −0.3 / at most 0.3 / ×0.5 | Hit-up: the forwards take it on, fewer passes, steps and offloads. |
| `calls.shift.width` / `.cutOut` / `.edges` / `.sidePrefer` | `calls.ts` | +0.4 / +0.25 / +1 / +2 | Shift left / right: width and the edges, receivers on the called side preferred (left is +y going +x). |
| `calls.kickEarlyFrom` | `calls.ts` | 2 | Kick early from this many tackles (3–4): grubber or chip inside 25 m, a long kick beyond. |
| `calls.lastFrom` | `calls.ts` | 3 | Run it / Bomb from this many tackles: the last-tackle call is run or bomb. |
| `calls.paid.hitUpM` / `.shiftM` / `.kickM` / `.rushM` / `.holdM` | `calls.ts` | 3 / 8 / 30 / 8 / 15 m | When a call paid off (the stats line, the commentary): a hit-up's play gains 3 m; a shift's 8 m (or breaks the line, or scores); a kick early or bomb gains 30 m (or is regathered, dropped, forces a drop-out, finds a 40/20, or scores); a rushed set's furthest tackle under 8 m, a held set's under 15 m (or the attack turns it over). Run it pays off on a try or a penalty to them, Field goal when it's over. Display only: the match is the same. |

Rush and Hold set the defence to Rush or Compressed for the set; Field goal is offered only
when the 2c field-goal rule is on, and then the kicker drops for goal.

**The AI coach and the Coach's Office (N9.6).** A rival coach can make his own calls (`LiveSim`
/ `runMatch` option `aiCoach`, the sides that have one; the game gives every rival coach one
when `calls.ai.on`, which is off, so a match with no calls still plays as `runMatch`). His
rules roll no dice, and the same refusals as the player's chips apply: a field goal when one is
on (and in the last minutes of a close match he saves his attack call for it); a shift toward
an overlap; Rush when defending near his own line. The player's chips are unlocked by his
Coach's Office (the best one built): none built, Hit-up and Hold; level 1 adds Shift left /
right and Rush; level 2 Kick early and Run it; level 3 Bomb and Field goal (#396 added Offload and
Gang tackle at 1, Grubber, Take the two and Tap and go at 2, 40/20 at 3: "More calls" below). The lab's `ai=1`
gives both coaches the AI; the harness's `aiCoach` scenario field names the sides (absent, both
when `calls.ai.on`).

| Knob | File | Value | Effect |
|---|---|---|---|
| `calls.ai.on` | `calls.ts` | 0 | 1 gives every rival coach (both in a rival-v-rival match, the player's opponent) his own calls. |
| `calls.ai.overlap` | `calls.ts` | 2 | Shift when the attack has this many more men than the defence on one side of the ball. |
| `calls.ai.rushOwnM` | `calls.ts` | 20 m | Rush when defending this close to his own line. |
| `CALLS.unlocks` | `calls.ts` | Hit-up, Hold, Fresh legs · +Shift ×2, Rush, Offload, Gang tackle · +Kick early, Run it, Grubber, Take the two, Tap and go · +Bomb, Field goal, 40/20 | The calls each Coach's Office level adds (index = level; #396's calls in "More calls" below). Not a number, so not a harness knob. |

Measured (`20261020-021804-ai-coach-calls`, 120 whole matches a row, one side's coach on the AI):
about 23 calls a match, 5 of them paying off; between even sides the AI side wins 51% (no AI:
50%); the 50 against a 70 holds the favourite to 70% (75% with no AI), inside about one standard
error; tries 5.9 → 5.5 a match (Rush near his own line). Overlap 1 calls 33 a match and wins 44%
(shifting at any overlap costs), overlap 3 calls 8 and changes little; Rush from 35 m concedes
more busts (26 v 23). So the AI coach is fair rather than strong at 2 / 20 m, and stays off
(`calls.ai.on` 0) until a balance pass turns it on.

**Calls that paid off** (`CallJudge` in `calls.ts`, spec §3's last column; run
`20261019-164411-calls-paid-off`, 12 whole matches a row, one side making the same call
whenever it may): Kick early 65%, Rush 65%, Hold 74%, Hit-up 29%, Shift 23%, Bomb 10%, Run it
6%. The spec's 25 m for Hold paid off 88% of the time (run `20261019-163753-calls-paid-off`;
sets in this sim gain little: the tempo question in the sprint log), so it is 15 m; Rush and
Shift had no metres in the spec. A rushed or held set the other side never ran (called as it
ended) lapses unpaid. The judging rolls no dice: in that run every count but `callsPaid` was
identical across the threshold variants.

**Is a call a free win?** (run `20261019-153804-calls-strength-3`, 100 whole matches a row, even
sides, one side making the same call whenever it may; no calls: home 51%): Rush 53%, Hold 55%,
Kick early 52%, Bomb 47%, Shift left 46%, Hit-up every play **36%** (the forwards taking every
carry costs). None wins much by being spammed; Hit-up is a call for the moment.

Measured (run `20261019-145023-coach-calls`, 20 whole matches a row, one side making the same
call whenever it may, even 60 v 60): Run it kicks 20.8 → 10.7 a match (and that side wins 25%:
never kicking costs); Kick early 20.8 → 32.4; Rush big hits 26 → 32.6 and busts conceded
22.9 → 30.9; Hold busts conceded 22.9 → 17.4 and line breaks 19.8 → 16.5; Hit-up fewer steps
and offloads and line breaks 19.8 → 17.3; Field goal is rarely available (0.1 a match).

**Fresh legs (#367).** A bench call: neither attack nor defence, made with or without the
ball, and it uses up neither of the set's calls. Once a half per side (golden point gets its
own), unlocked at level 0, never made by the AI coach. It is on offer while a man on the
field (not in the bin, not already going off) has legs under `offBelow` and an uninjured bench
man has at least `onAtLeast`; refused, it says "no one’s tired yet", "bench is spent" or "used
this half". The pick (`pickFreshLegs` in `bench.ts`), made when it lands: the man with the
fewest legs under the line (ties by slot) for the freshest bench man at or above it, from his
position group first (forwards: hooker, prop, second-row, lock; halves; outside backs), ties
by bench index. Where it lands: the next play-the-ball where that man is free (not playing the
ball, the tackler, a marker, the dummy-half, holding it or locked), swapped where he stands;
else the next stoppage, where he jogs off as a rotation swap does and the rotation's own swaps
skip him and his bench man; else in the sheds at half-time, picked on first-half legs. It pays
off when the swap is made (`interchange` with detail `fresh-legs`, then `call-paid`). If
nobody is tired any more when it could land (his man went to the bin, or got his legs back),
it lapses unpaid and the half's call comes back; a call still waiting at full time stays
unpaid. It rolls no dice, and with no call made nothing about the match changes (both
fingerprint pins hold).

| Knob | File | Value | Effect |
|---|---|---|---|
| `calls.freshLegs.offBelow` | `calls.ts` | 0.4 | On offer while a man on the field has fewer legs than this (the same line as `fatigue.tiredAt`, but its own number, so moving it leaves the contest alone). |
| `calls.freshLegs.onAtLeast` | `calls.ts` | 0.4 | …and an uninjured bench man has at least this. |
| `calls.freshLegs.perHalf` | `calls.ts` | 1 | Calls a side may make a half (0 switches it off: "used this half"). |

Measured (`balance/plans/fresh-legs.json`, run `20261027-173315-fresh-legs`, 40 whole matches
a row, even 60 v 60, the home coach calling it whenever he may; and run
`20261027-173402-fresh-legs-squads`, game-built player v rival squads). How often it is on
offer, out of two halves a match: at 0.40, **0.23 calls a match on standard rotation** (0.33
with game squads) and 0.75 with rotation off (0.85); at 0.55, about 1.45 on either (1.65).
Standard rotation already takes men off under 0.55 at every stoppage, so a man under 0.40 is
rare. Paid: 0.15 of 0.23 and 0.60 of 0.75 at 0.40, 1.38 of 1.45 at 0.55 (the rest made in
the last seconds of the match). Subs a match (both sides) 3.02 → 3.40 on rotation off, 4.78 →
4.67 on standard (it gets in ahead of a rotation swap). No starred change to tries, legs or
the home win; with no call every row is identical to its no-call twin.

The harness takes calls per scenario (`"calls": { "home": [{ "call": "rush" }] }`, optionally
`"tackle": 2`) and counts `coachCalls`; the lab shows chips for either coach with `#lab?calls=1`.
Tests: `tests/match/league/calls.test.ts`, `tests/match/league/freshLegs.test.ts`.

**More calls (#396; spec `coach-calls.md` §10).** Offload (level 1, with the ball on tackles 1–4,
the next two carries), Gang tackle (level 1, defending, the next two tackles), Grubber (level 2,
from tackle 4 inside their 25), Take the two / Tap and go (level 2, a penalty won in range, over
the captain's choice; neither of the set's calls) and 40/20 (level 3, from tackle 4 behind his own
40 and in reach of their 20). Refusals: "tackles 1–4", "not inside their 25", "not behind your
40", "out of reach of their 20", "the kick’s away", "no penalty", "one call a penalty", "too far
out", "the captain’s call", "the siren’s gone". None rolls a die it would not
roll anyway, and no state they add is read without a call: no calls plays as before (both
fingerprints unchanged). The AI coach doesn't make them.

| Knob | File | Value | Effect |
|---|---|---|---|
| `calls.offload.offload` / `.spill` | `calls.ts` | +0.5 / +0.04 | Offload: the plan's `offload` becomes at least 1 plus this (about +6 points on a 12% contest, even in a plan that tucks it, offload 0), and an offload pass is spilled this much more often. |
| `calls.offload.plays` / `.beforeTackle` | `calls.ts` | 2 / 4 | Offload lasts this many carries, and is made with fewer than this many tackles done (tackles 1–4). |
| `calls.gang.commit` | `calls.ts` | +1 | Gang tackle: one more defender commits to the carrier (the defence plan's `commit`). |
| `calls.gang.downTicks` | `calls.ts` | 6 ticks | …the ruck takes this much longer to clear (a slower play-the-ball; the tacklers lie on too). |
| `calls.gang.stepAgainst` | `calls.ts` | +0.2 | …and with a man more in the tackle the edges are thin: a carrier one-on-one steps his man this much more often (the defence plan's `stepAgainst`, as Rush). |
| `calls.gang.tackles` | `calls.ts` | 2 | Gang tackle lasts this many tackles. |
| `calls.grubberInsideM` | `calls.ts` | 25 m | Grubber is on with the ball this close to their line (from tackle 4, `calls.lastFrom`); the last-tackle kick is a grubber. |
| `calls.fortyTwentyFromM` | `calls.ts` | `FIELD_LENGTH` − `lineM(40)`: 36 m on 60 m (48 on 80, 60 on 100) | 40/20 is on with the ball at least this far from their line (behind his own marked 40), from tackle 4. |
| `calls.fortyTwenty.reachM` / `.scatter` | `calls.ts` | 35 m / 0.6 | The called 40/20 lands `lineM(touch.fortyTwentyLandM)` (13.8 m on 60 m, 23 m on 100 m) from their line, but no further from the kicker than this (× Big Boot distance × the wind); scattered this much × his accuracy (the sim's own 40/20 attempt: 0.6). It is offered only in reach: the ball no further from their line than their marked 20 (`lineM(20)`) + `touch.touchRollM` (the shortest roll on) + this, 56 m on 60 m (64 m on 100 m) for a kicker with no Big Boot in no wind; on 60 m only the last 4 m in front of his own line are out of reach. A kick the last carry took out of reach is said as a kick for touch. |
| `calls.penaltyShotMin` | `calls.ts` | 0.35 | Take the two / Tap and go are offered on a penalty won when the shot at goal from the mark is at least this likely ("too far out"). |
| `calls.paid.gangM` | `calls.ts` | 10 m | Gang tackle paid off when its two tackles give up less than this (or the defence wins the ball). Display only. |
| `CALLS.unlocks` | `calls.ts` | +Offload, Gang tackle · +Grubber, Take the two, Tap and go · +40/20 | #396's calls by Coach's Office level (1, 2, 3), in the full list in the row above. Not a number, so not a harness knob. |

With Grubber or 40/20 called, the kicker keeps the ball for the last tackle (no early kick on
tackle 4), the dummy-half gives it to him when he is free instead of rolling for a dart, and the
call sets his kick even when it comes after his own choice, until the kick is struck ("the kick’s
away"). A 40/20 pays off only on touch inside their 20 (not a regather, a drop or a drop-out off
it).

**Sized by** `balance/plans/experiments/20261028-more-calls*.json` (balance log), even sides,
200 seeds both ways round (400 matches a row), the home coach making the one call whenever he
may. First drawn, Gang tackle won **62.3%** (run `20261028-115519-more-calls`; no calls 48.3%)
and 40/20 **63.0%**. Gang tackle's strength is the extra man (without it 51.2%; one tackle
instead of two 57.5%; no slower ruck 59.3%, run `20261028-120334-more-calls-gang`), and bunching
its line (`pull` ×1.2 → 2) made it stronger, 68–70%, so "more space out wide" became the edge
step: +0.16 57.0%, +0.25 43.5% (run `20261028-121151-more-calls-gang2`). 40/20 aimed 26 m out
from anywhere behind his own 40 is a 60 m kick from deep; capped at 32 m it won 45.8% but found
the 40/20 on 2% of calls, at 38 m 54.8%, at 44 m 58.0% (runs `20261028-120027-more-calls-4020`,
`20261028-121503-more-calls-4020b`). At 35 m (run `20261028-121735-more-calls`) it won 54.8%, offered
anywhere behind his own 40 (7.3 calls a match, most of them out of reach); offered only in reach
(review of #405), it is on half as often.

At the defaults (run `20261028-133951-more-calls`; Offload, Gang tackle and the penalty pair play
exactly as in `20261028-121735-more-calls`):

| Called whenever he may | Calls a match | Paid off | His side wins | Moved (both sides, a match) |
|---|---:|---:|---:|---|
| No calls | – | – | 48.3% | – |
| Offload | 24.9 | 7.7 | 47.3% | offloads 7.4 → 8.9 |
| Gang tackle | 24.3 | 18.0 | 51.2% | line breaks 14.9 → 13.7, steps 14.3 → 21.5, tries 5.1 → 4.8 |
| Grubber | 4.1 | 1.1 | 42.3% | grubbers 2.0 → 3.3, dead balls 1.2 → 1.7 |
| 40/20 | 3.7 | 0.09 | 52.5% | touch finds 1.9 → 2.7, 40/20s 0.1 → 0.2 |
| Take the two | 0.13 | 0.06 | 46.3% | – (on offer about once in eight matches) |
| Tap and go | 0.07 | 0.01 | 48.5% | – |

None is a free win beyond Hold's 55% (above); spamming Grubber costs. The penalty pair is rarely
on: most penalties are not in range, or the captain already took the choice the coach would.
Tests: `tests/match/league/moreCalls.test.ts`.

## 21. Positional fit and the lineup (#69)

The coach picks nine starters by formation slot and a bench of four (`GameState.lineup`,
the Lineup screen); the rotation policy of §14 is part of it. A man out of position plays
below his rating: every stat on his roster entry is scaled by his fit for the slot, so the
sim sees the lesser player he is there, and the screen shows that rating. Related positions
(the small cost): fullback, winger and centre with each other; the two halves; five-eighth
and fullback; halfback and hooker; prop, second-row and lock with each other; hooker and
lock. Auto pick counts the next injury recovery step, including worn-in Strapping Tape.
Bans still apply at kickoff and away players stay unavailable.
Auto pick tries every fit man in every slot and takes the pairings best rating first,
so a natural keeps his slot ahead of a better man moved there unless the gap is wide
(a 65 lock, with no slot of his own in Nines, beats a 50 natural winger at 52). Rival
coaches auto-pick the same way, so both sides pay for a man out of position. These are
not harness knobs (`sideSheet` builds flat sheets with a natural in every slot).

| Knob | File | Value | Effect |
|---|---|---|---|
| `FIT.same` | `src/systems/lineup.ts` | 1 | Full rating in his natural position and at prop if he has learned it. |
| `FIT.related` | `lineup.ts` | 0.92 | A related position (centre ↔ winger, the two halves, prop ↔ second-row…). |
| `FIT.unrelated` | `lineup.ts` | 0.8 | Anything else (a prop at halfback). |

[Make me a prop](club-mini-missions.md#make-me-a-prop) uses `playerFit` for the
recruit's earned role. During the mission, `statsAt` keeps the exact ×0.92
on his prop sheet until the display rounds the average. Rounding every bar
first would turn Hunter’s 38.41 into 38.5 and show 39. Other players and
older parked matches keep their existing rounding.

Measured: the standard plan is unchanged by construction (flat sheets); run
`20261019-190113-standard` on this branch matched the previous run within luck.

Tests: `tests/systems/lineup.test.ts`, `tests/systems/matchday.test.ts` (the lineup is the
side that runs out), `tests/core/save.test.ts` (v10 → v11).

## 22. Sin bins and professional fouls (#71; BAK-206 B7)

### BIFF (#329)

**Approved 19 December 2026.** Leon chose the ten-second BIFF phone prototype
to replace Handbags and removed the Labs opt-in. New watched, fast-forwarded
and rival fixtures take the occasional rule. A saved fixture retains its
original rule and recorded verdict. The Grand Final prologue keeps its single
scripted incident. To play a natural encounter in the match lab, open
`#lab?seed=7` and press Play. Stampton and Fullbrook square up at tick 201.
The balance harness plays the occasional rule in every match as well, and a
plan's `scuffle.on: 0` turns it off there, as in the lab. `scuffle.on` itself
stays 0: it only decides bare simulations without a fixture log.

- `scuffle.high` 0.14, `bigHit` 0.03 and `ruck` 0.003 for a multi-defender
  wrestle. Multiply the base by 1 plus 0.55 per Hothead, 0.25 for a Hitman
  tackler and 0.25 within six points. Cap at one incident per match. Neither
  side can already be at its bin limit. No advantage, siren or golden point.
- `scuffle.settle` 40: match seconds before the launch demo's semi-final can go
  up (#1321). That one match uses the `certain` rule instead of the odds above:
  its first high shot or big hit after this, or from half-time a multi-defender
  wrestle, is the incident. Raise it to give a new coach longer to settle in. No
  career match reads it.
- The coach controls the player on the left. The fighters keep their match
  looks and strips. Lean builds use the quick-hands style, stocky builds hit
  harder and athletic builds use the all-rounder. Tap Punch to jab, hold for
  340 ms and release for a heavy, lean back to dodge, or swipe down to tug
  a jumper and break a guard. A well-timed block opens a counter. Repeated
  punches invite a parry. Stamina recovers at rest.
- The intro names whose foul set it off and what a win is worth. The first time
  a coach squares up on a device, the controls show before the clock runs. The
  intro's ? button and a paused fight open the same screen (#1764).
- The whistle goes at zero balance or after ten seconds on the fight clock.
  More balance wins and equal balance draws. The match clock remains stopped
  until the coach returns to play. Skipping uses the match seed, incident
  tick, Strength and remaining legs. A 14% draw comes first,
  then a 50% chance plus 0.004 per point of Strength difference and 0.14 per
  full bar of legs difference, clamped to 10–90%.
- The referee bins both players for the usual term. A high shot keeps its
  original mark. Otherwise the instigator gives away the penalty. A winner
  gets one big hit on the momentum line and +0.025 to the break chance on
  carries in its next attacking set. No lift on a draw.
- In `20261212-130919-handbags-contact`, 128 seeds per side pairing, a 0.03
  big-hit trigger gave 33 scuffles in even 60 v 60 games and 39 in Reapers v
  Stingrays. Check the penalty and scoring trade-off before any wider rollout.

#### The fight's own numbers (#1807)

These live in the code, not the balance harness: only the verdict enters the match,
so no knob name reaches them. Times are in seconds. Balance and
stamina are bars of 100. Everything is in `src/match/biff/fight.ts` unless the row
says `dialog.ts` (`src/match/biff/dialog.ts`). Most are written where they are used,
so the first column names the function or field to look for.

**The bout and the two fighters**

| Number | File | Value | Effect |
|---|---|---|---|
| `duration` | `fight.ts` | 10 s | Length of the fight. Longer favours whoever manages stamina and gives more time for a knockdown. |
| `player()` balance / stamina | `fight.ts` | 100 / 100 | Where both men start. More balance means fewer knockdowns; more stamina means more early swinging. |
| `profile()` lean speed / power | `fight.ts` | 1.16 / 0.89 | Quick hands. Speed divides his wind-up and recovery, power multiplies his damage. |
| `profile()` stocky speed / power | `fight.ts` | 0.91 / 1.17 | Big hitter: slower and harder. |
| `profile()` athletic speed / power | `fight.ts` | 1 / 1.04 | All-rounder. |

**Damage, stamina costs, wind-up and recovery** (`moves`)

| Move | File | Damage | Stamina cost | Wind-up | Recovery |
|---|---|---|---|---|---|
| Jab | `fight.ts` | 14 | 18 | 0.145 s | 0.27 s |
| Heavy | `fight.ts` | 30 | 31 | 0.32 s | 0.48 s |
| Tug | `fight.ts` | 7 | 20 | 0.18 s | 0.29 s |

More damage ends fights sooner. A higher cost means fewer in a row and more resting.
A longer wind-up is easier to read, block and dodge. A longer recovery leaves him open
after he swings. The costs are repeated as plain numbers in `opponent()` and in `dialog.ts`
("Catch breath" and the rest hint), so change those with them.

| Number | File | Value | Effect |
|---|---|---|---|
| `chargeTime` | `fight.ts` | 0.34 s | How long Punch is held before it becomes a heavy. Lower makes heavies easier to throw and jabs easier to spoil. |
| `attack()` counter wind-up | `fight.ts` | 0.13 s | Replaces the punch's own wind-up on a counter (still divided by speed). Lower is harder to answer. |
| `resolve()` counter bonus | `fight.ts` | ×1.35 | Damage on a counter. Higher pays more for a good block or dodge. |
| `resolve()` lean-in bonus | `fight.ts` | ×1.12 past 0.5 lean | Damage when leaning forward, if it isn't a counter. Higher rewards crowding the rival. |
| `attack()` `tugCooldown` | `fight.ts` | 1.45 s | Wait between tugs. Lower lets a tug be spammed. |
| `attack()` `repeatWindow` | `fight.ts` | 0.94 s, 1.55 s after a heavy | Throwing the same move again inside this, counted from when the last one was thrown, is a repeat the rival can read. Longer punishes mashing more. |
| `attack()` `rest` | `fight.ts` | 0.42 s | Pause after any attack before stamina starts to refill. Longer makes mashing cost more. |
| `advance()` stamina refill | `fight.ts` | 24 a second, 10 while blocking, 0 while holding a punch | Higher means less waiting between attacks. |
| `attempt()` follow-up | `dialog.ts` | last 0.24 s | After a move lands, a tug pressed this close to its end is held and thrown next. So is any move while "Open!" is up. Longer forgives early presses. |

**Stuns, dodges and blocks**

| Number | File | Value | Effect |
|---|---|---|---|
| `resolve()` `stun` | `fight.ts` | jab 0.15 s, heavy 0.35 s, tug 0.51 s | How long a man hit can't act. Longer makes follow-ups surer. A jab doesn't stun or stop a man throwing a heavy or a counter. |
| `advance()` `dodge` | `fight.ts` | 0.38 s | Leaning back makes punches miss for this long. A tug still lands. Longer makes dodging easier. |
| `attack()` dodge cancel | `fight.ts` | last 0.13 s | How early in the end of a dodge a man can attack. Higher answers sooner. |
| `advance()` `dodgeCooldown` | `fight.ts` | 0.68 s | From the start of one dodge to the next. Lower allows near-constant dodging. |
| `advance()` dodge cost | `fight.ts` | 10 stamina | Also the least needed to dodge. Higher limits how often. |
| `advance()` dodge trigger | `fight.ts` | past 0.5 back | How far the lean must go. Lower dodges on a smaller drag. |
| `advance()` lean speed | `fight.ts` | 17 | How fast the body follows the stick. Higher is snappier and reaches the lean-in bonus sooner. |
| `resolve()` late block | `fight.ts` | 0.2 s | A guard raised no longer than this before contact parries and opens a counter. Longer makes parries easier. |
| `resolve()` block cost | `fight.ts` | 16 stamina, 33 for a heavy | Taken off the blocker. Higher breaks a held guard sooner. |
| `resolve()` guard down | `fight.ts` | 0.85 s no guard, 0.35 s stun | When a block empties the stamina bar. Longer punishes turtling more. |
| `resolve()` tugged guard | `fight.ts` | 0.86 s | No guard after a tug. Longer leaves more time to cash in. |
| `opening()` `counter` | `fight.ts` | 0.74 s | How long "Open!" lasts after a parry, a dodge or tugging a guard down. Longer is easier to use. |
| `opening()` stamina | `fight.ts` | +12 | Given back with the opening. Higher rewards patience. |

**The rival**

| Number | File | Value | Effect |
|---|---|---|---|
| `createFight()` `nextAI` | `fight.ts` | 0.48 s | Before his first move. Higher gives a calmer start. |
| `opponent()` tell | `fight.ts` | 0.19 s, 0.29 s for a heavy | Added to his wind-up so it can be seen; a counter always gets 0.19 s. Not scaled by speed. Lower makes him harder to read. |
| `opponent()` gap | `fight.ts` | 0.12 s + up to 0.38 s, 0.3 s after a counter | Wait after his move ends. Lower is more pressure. |
| `opponent()` heavy chance | `fight.ts` | 0.72 with power over 1.1, 0.28 with speed over 1.1, otherwise 0.5 | Share of his punches that are heavies when he has the 31 stamina. |
| `opponent()` tug chance | `fight.ts` | 0.8 | When you're blocking, his tug is ready and he has 20 stamina. Higher makes holding block riskier. |
| `opponent()` guard chance | `fight.ts` | 0.23, or always under 18 stamina | He covers up instead of swinging. The roll only happens when you aren't blocking. Higher is more passive. |
| `opponent()` guard time | `fight.ts` | 0.38 s, next move at 0.43 s | How long that cover lasts. |
| `resolve()` read guard | `fight.ts` | 0.72 s, 0.91 s after a heavy, plus his stun | After a repeated move, or any heavy that isn't a counter, he guards for this long and parries whatever punch comes. A tug beats it. Longer punishes predictable punching more. |
| `resolve()` read stamina | `fight.ts` | over 16 | What he needs left to make that read. Higher makes a tired rival easier to mash. |
| `opponent()` second heavy | `fight.ts` | 0.42 s, 10 stamina | He leans back from a heavy he was already expecting. |
| `resolve()` counter delay | `fight.ts` | 0.055 s | From earning an opening to starting his counter, a heavy if he has 31 stamina. Higher gives you time to cover. |

**Feel** (screen and controls; these don't change a hit's damage)

| Number | File | Value | Effect |
|---|---|---|---|
| `loop()` ready | `dialog.ts` | 0.91 s | "Ready?" before the clock starts. |
| `loop()` `freeze` | `dialog.ts` | 0.045 s, 0.083 s on a counter or heavy, 0 on a miss | The fight stops on contact. Longer feels heavier and adds real time to the fight. |
| `loop()` longest frame | `dialog.ts` | 0.065 s | A slower frame counts as this much, so a hitch can't skip a wind-up. |
| `loop()` step rate | `dialog.ts` | 60 a second | Longer frames are split so contact isn't skipped. |
| `loop()` ending | `dialog.ts` | 0.57 s | From the whistle to the result. |
| `VIBRATE_PATTERNS` | `src/ui/haptics.ts` | block 12 ms, hit 24, hurt 20+20, big hit 55, big hurt 50+50, knockdown 70+130 | The phone buzz for each impact, picked by `src/match/biff/buzz.ts`. Longer feels harder. |
| `notice()` | `dialog.ts` | 0.36 s, "Biff!" 0.42 s, "Catch breath" 0.3 s, "Counter!" 0.28 s | How long a call stays up. |
| `attack()` `charged` | `fight.ts` | 0.2 s | A heavy held longer than this swings from the loaded pose. Looks only. |
| `drag()` | `dialog.ts` | full lean at 0.33 of the pad's width, tug at 0.81 of that | Drag distances. Lower the second for easier tugs and more accidental ones. |

Tests: `tests/match/biff/fight.test.ts`, `tests/match/biff/dialog.test.ts`.

### Grand Final Week only (#1326)

The live prologue subclass reserves the first return of each half for a
directed passage. The opening hit puts Redcliffe 35 m out on tackle two.
The high shot comes 19 m out and 3 m off centre after the change of ends.
The two runners converge over 26 ticks, the first recovery over 16. The first
half holds both bin places for the second return, while penalties still stand.
After the scuffle ordinary discipline applies. No scoring constants change.
See [the two passages and recovery](demo-prologue.md#saturday-under-lights-1326).

### The ordinary bin

A penalty can send the offender to the sin bin for `bin.minutes` of match clock (four: the
same share of a 14-minute match as five was of 18; not the thirteen-a-side ten; the issue's "10 sim-minutes" was written for an
80-minute match). The chance: a small one anywhere, more for a high shot, more inside the
offender's own 20 (a professional foul, the infringement that stops a try) and more again
for every earlier penalty his side conceded there (repeated infringements), plus a little
per level of Hitman and Hothead; a side never has two men off at once. He jogs to the
nearest touchline (**SIN BIN!** over him, "X is sent to the sin bin —
…" in the commentary, the lab's label reads `8 v 9`), and the picture then sits him in his side's sin bin by
the bench under a yellow card (#642, §9); his side plays a man short, and a
stand-in takes his duties (the five-eighth kicks for the halfback, the prop plays
dummy-half for the hooker, a winger drops back for the fullback). A defence a man short
is stretched: busts and steps against it are a little more likely on top of the gap in
the line. When the clock says so he runs back on (**BACK ON**, "… is back from the sin
bin"). The bin counts against him in the player stats (`sinBins`) and for Player of the
Match. The roll is made on every penalty whatever the chance, so bins turned off with
the knobs play the same match as the default until a bin would have happened.

| Knob | File | Value | Effect |
|---|---|---|---|
| `bin.minutes` | `src/match/league/sinbin.ts` | 4 | Match clock a binned man sits out (carries over half-time). Was 5; 5 × 7/9 ≈ 3.9, and 4/14 is the same share as 5/18 within a point. |
| `bin.base` | `sinbin.ts` | 0.18 | A penalty anywhere else is a bin this often… |
| `bin.redZone` / `bin.redZoneM` | `sinbin.ts` | 0.42 / 20 m | …one inside the offender's own 20 this often… |
| `bin.repeat` | `sinbin.ts` | 0.2 | …plus this per earlier penalty his side conceded in its own 20. |
| `bin.highShot` | `sinbin.ts` | 0.65 | A high shot. |
| `bin.hitman` / `bin.hothead` | `sinbin.ts` | 0.05 / 0.05 a level | More for a Hitman or a Hothead. |
| `bin.maxOut` | `sinbin.ts` | 1 | Men a side can have in the bin at once. |
| `bin.shortBroken` / `bin.shortStep` | `sinbin.ts` | 0.06 / 0.08 | Against a defence a man short: extra bust and step chance. |

Measured (`balance/plans/sin-bins.json`, 40 whole matches a row, run `20261019-194128-sin-bins`):
**0.2–0.3 bins a match** (even 60 v 60 0.3, slide v rush 0.3, 70 v 50 0.2, Stingrays v Crocs
0.3), about one match in four. The swing, taken while exactly one side is a man short
(`shortMin`, `binSwing`; spells with both sides short count for neither) on the
every-penalty-a-bin variant (1.6–2.6 bins a match, 6–8 minutes short): **4.5 points a
five-minute bin** between even sides, 4.9 slide v rush, 6.0 at 70 v 50, 5.5 Stingrays v
Crocs; at the default rate the same ratio reads 2–7 on a few bins a match (noise). Bins off
on the same dice: nothing else moves beyond luck (tries, line breaks, errors, home win
within a point or two). Standard plan: see the PR.

Tests: `tests/match/league/sinbin.test.ts`.

## 23. Headless speed (N9.1; BAK-207 §3.5)

What a match costs to play without a screen (fast-forward, the harness, and next the rival
rounds). The sim's vector maths no longer calls `Math.hypot` (the square root of the sum of
squares, several times faster), steering and separation work in plain numbers and build one
new position or velocity each, `clampToGround` hands back the same point when it is already on
the field, and the tackle commit ranks defenders on a cost list instead of a Map. Every seed
changes (the square roots differ in the last bits), so matches reshuffle; over 60 whole
matches nothing moves beyond luck (`20261019-230203-offloads-check` on main against
`20261019-230253-offloads-check`), and the standard plan holds the §7 bands
(`20261019-230121-standard` against `20261019-230040-standard`).

| Knob | File | Value | Effect |
|---|---|---|---|
| `live.decideEveryTicks` | `src/match/league/live/knobs.ts` | 1 | Players re-pick their targets every this many ticks (1 = 20 Hz). 2 is about a fifth faster but costs about a sixth of the line breaks and All-out's edge (38% v 48% against Balanced; `20261019-225416-decide-rate`), so it stays at 1. |
| `live.separatePasses` | `live/knobs.ts` | 2 | Times a tick bodies are pushed apart. 1 saves little and costs about a sixth of the points. |

| | main | N9.1 |
|---|---|---|
| A whole match headless, Node, one core (bundled) | about 485 ms | about 300 ms |
| A week's tick, phone (CPU ×4, 844×390, `npm run e2e:perf`) | 2,154 ms | 1,467 ms |
| Skip to full time, phone | 5,436 ms | 4,394 ms |

**The < 100 ms target is not met** (Assumed, needs Leon). BAK-207 set it for a match of about
7,000 ticks, some 14 µs a tick; a real 2 × 9:00 match is 21,600 ticks, and the sim now runs
at about 14 µs a tick. A 100 ms match needs a coarser sim step (10 Hz, with every tick-counted
length re-timed) or fewer men moved per tick, which changes how the game plays.

## 24. Rival rounds and the cheap rival sim (N9.2)

**One scale.** The cheap sim that plays rival-v-rival fixtures (`cheapSimScore`,
`src/systems/fixtures.ts`) now scores on the live sim's scale, so the ladder reads the same
whichever engine played a match. Between rival clubs the live sim scores about 15 a side (30 a
match), wins by about 10, has no home edge, and the stronger side wins about 65% at a 12-point
strength gap and 75% at 25 (run `20261019-235506-rival-scores`, 30 whole matches each way round
for 12 pairings, gaps 2–28; the harness now counts `points` and `margin`). The old cheap sim
scored about 18 a side, gave home 2 points, and the stronger side won nearly every time at 25.
Re-measured after N9.3's kick chase (`20261020-014111-rival-scores`): 30.6 a match and a margin
of 10.5 (were 30.2 and 10.6), so `CHEAP` stays.

**Golden point (N9.4).** In a league round (a `league` stage, or legacy rounds 1 to
`SEASON_ROUNDS`) a level cheap score goes to the side whose score was higher before rounding
(after the half-length scale), by a field goal (`rules.fieldGoalPoints`, 1), so rival rounds
draw about as rarely as the live sim's golden point leaves them. No extra dice: the same two
draws in the same order, and a non-level score is unchanged. Exactly equal scores before
rounding stay a draw. Trials can still end level, and finals and knockouts keep their scores
and their tie rule (`cheapSimScore`'s `goldenPoint` flag, off by default).

| Knob | File | Value | Effect |
|---|---|---|---|
| `CHEAP.base` | `src/systems/fixtures.ts` | 0.5 | A side's score before the dice. |
| `CHEAP.gap` | `fixtures.ts` | 0.17 | Points per point of strength over the other side (75% at a 25-point gap). |
| `CHEAP.home` | `fixtures.ts` | 0 | Home side's extra points (the live sim has none). |
| `CHEAP.spread` | `fixtures.ts` | 29 | Each side adds a whole number 0..this (mean 14.5; a margin of about 10). |

**On the live sim.** With *Rival matches on the match engine* on (`settings.liveRivals`, off by
default; Fixtures screen), an interactive week plays the seven rival fixtures with `runMatch` —
each side its own fit squad through its coach's auto-pick (#69, #74), one seed each from
`rngSeed`, the week's weather — in a Web Worker (`src/systems/rivalWorker.ts`) while the player
watches his own match. The week holds until both are in (holds now count, `core/time.ts`).
Results go through `applyResult`; the rivals' injuries land on their squads and their players'
games, tries, tackles and line breaks on their records. Fast-forward keeps the cheap sim.
**How long it takes (#216):** at phone speed (page at CPU ×4 and the Worker's own time ×4,
844×390) the round lands about 30 s after Advance Week; Skip reaches full time in about 8 s, so
the week stays held about 20 s after Back to Club. A desktop takes about 5–7 s. If the Worker
fails, can't take the jobs, answers short or not within `RIVAL_WORKER_TIMEOUT_MS` (120 s,
`rivalRound.ts`), the missing matches are played on the main thread; the round is never dropped.
Tests: `tests/systems/rivalRound.test.ts`, `tests/systems/fixtures.test.ts` (the cheap sim's
scale).

## 25. Sprint follow-ups and the stamina knobs (N9.3; BAK-208 §8, §8.2, §11)

The F2 follow-ups. The kicking side **sprints after an attacking kick** (bomb, grubber, chip,
cross-field) and **cruises after a territory kick**; the winger nearest an attacking kick's
landing joins the chase. The defensive line moves up at its preset's speed × `gas.cruise` /
`live.lineCruiseRef`, so the line slows with the runners when cruise comes down. The drain
rate's Stamina slope and the contest's fatigue weights are knobs (§10). The lab draws a
**legs bar under every player** (`src/match/view/legsLayer.ts`: green, amber under
`fatigue.tiredAt`, red under `fatigue.spentAt`). No default moved. The same two thresholds
set the body's posture in every match (#666, `playerPicture.ts` `tiredLevel`): hunched under
`tiredAt`, more so under `spentAt` or blown, and hands on knees when spent and standing still.

| Knob | File | Value | Effect |
|---|---|---|---|
| `live.territoryChaseSprint` | `src/match/league/live/knobs.ts` | 0 | 1 sends the chasers after a territory kick at a sprint too (before N9.3). |
| `live.wingerChase` | `live/knobs.ts` | 1 | The winger nearest an attacking kick joins its chase (0 = only the two nearest and the kicker). |
| `live.lineCruiseRef` | `live/knobs.ts` | 0.94 | The cruise the presets' line speeds were set at; the line moves at × `gas.cruise` / this. |
| `fatigue.drain.*`, `fatigue.contest.*` | `fatigue.ts` | §10 | The drain's Stamina slope; the contest's fatigue weights. |

**Kick chase** (`20261020-004010-kick-chase`, 120 whole matches a row, even 60 v 60, Slide v
Rush, Kick-chase v Balanced): nothing beyond luck in tries, breaks, kicks or completion
against the old chase (all sprint, no winger) or either change alone. Rush still concedes about
twice Slide's penalties (2.1 v 1.1 a match) under every variant; the 30-seed unit test had
dipped on luck and now plays 60.
The standard plan's 20-seed stars, checked over 120 matches against the old chase
(`20261020-013006-kick-chase-on-the-standard`): line breaks in Expansive v Grind and goals are
luck; **dead balls are real and small**, +0.3 a match between even sides and +0.6 in 70 v 50
(2.7 → 3.4): a territory kick chased at cruise is grounded or rolls dead before a chaser gets
there more often. Tries move by +0.4 at most (inside luck).

**Stamina sweep** (`20261020-004440-stamina-sweep`, 60 whole matches a row, `fatigue.drain.perStamina`
0.005 / 0.01 / 0.015 × `gas.cruise` 0.88 / 0.94, even 60 v 60 and Stamina 30 v 80):

| | perStamina 0.005 | 0.01 (now) | 0.015 |
|---|---|---|---|
| Legs at full time, 30 v 80 (cruise 0.94) | 67% / 68% | 73% / 74% | 75% / 82% |
| Stamina 30 side's win %, 30 v 80 (cruise 0.94) | 37% | 43% | 40% |
| Interchanges a match, even sides | 12.8 | 5.5 | 0.3 |

| Tries a match | cruise 0.88 | 0.94 (now) |
|---|---|---|
| even 60 v 60 (perStamina 0.01) | 5.3 | 5.7 |
| Stamina 30 v 80 | 5.3 | 6.4 |

- **The bench hides Stamina.** With Standard rotation the low-Stamina side is subbed back to
  the same legs at full time (73% v 74%); only a steeper slope (0.015) opens a gap (75% v 82%),
  and it does so by shrinking everyone's drain at Stamina 60 (×0.6, the floor), which nearly
  stops the bench (0.3 swaps a match). The slope and the offset move together: a steeper slope
  wants a higher offset to keep Stamina 50 at ×1. Kept at 0.01 for the Phase 3 pass.
- **Cruise can come down further now.** 0.88 cost 1.1 tries a match at F2 (5.0 → 3.9); with
  the line following cruise it costs 0.3–1.1 (5.7 → 5.3 between even sides). Kept at 0.94.

## 26. Golden point in drawn league rounds and finals (N9.4)

A league round or a final level at full time on the live sim goes to **golden
point** (finals only until December 2026; league rounds added because about one league match in
seven ended level): a short break with no legs back and no swaps, ends swapped, a kick-off by the side that
kicked off the match, and the next score wins it. A try ends it on the spot (no conversion); so
does a penalty goal or a field goal. Field goals are on from the first second (the usual last-
140-seconds rule is off) and a penalty shot reads golden point's own clock. Still level when golden
point is up, it stays a draw: a league round is a draw on the ladder (a point each), and in a final
the higher seed (or the saved tie draw) goes through, as before. A pre-season trial plays no golden
point and can end level. `runMatch` / `LiveSim` take `goldenPoint`; matchday sets it for the
player's league rounds and finals, the rival jobs for live rival league rounds and finals. The
match screen's FINAL tag and finals commentary follow a separate `knockout` flag, not
`goldenPoint`. The cheap sim (fast-forward, or rival matches off the match engine) keeps the
higher-seed rule in finals; in a league round it settles a level score by golden point too (§24).
Who kicks off after a try is unchanged (Leon's call).

| Knob | File | Value | Effect |
|---|---|---|---|
| `rules.goldenPointMinutes` | `src/content/au.ts` (`NINES`, `rules.ts`) | 4 | Length of golden point; play runs on after its siren to the next dead ball. 0 = no golden point. Was 5; 4/14 is the same share as 5/18. The "still level after 5 minutes" row below was measured on the old length. |
| `rules.goldenPointBreakTicks` | `au.ts` | 40 (2 s) | The break between full time and golden point. |

Measured (`20261020-014632-golden-point`, 120 whole finals a row; the harness's `finals`
scenario flag, counts `goldenPoint`, `goldenPointWon`, `draws`):

| | even 60 v 60 | 65 v 55 |
|---|---|---|
| Level at full time (go to golden point) | 7.5% | 4.2% |
| Still level after 5 minutes | 0.8% (1 in 120) | 0% |
| Still level after 10 minutes | 0% | 0% |
| Field goals a match, golden point off / on | 0.02 / 0.05 | 0.03 / 0.04 |

Five minutes decides about nine golden points in ten, about two in five of them by a field goal.

## 27. The coach's plan (N11)

The player picks his side's attack and defence presets (§5) on the Lineup screen
(`Lineup.tactics`, save v14; Balanced / Slide by default and for older saves) and the team
sheet carries them. In a live match he changes them at the breaks: the **half-time card**
(the score, each side's legs, the calls paid off, the two rows of presets) holds the match
until Continue, at every speed (#341, 2026-10-26: it used to go on by itself after 4.5 s,
often while the coach was still reading it); the
**Plan** chip shows from a score until the kick-off (and before the opening kick-off). A change
is an input like a call (`LiveSim.setTactics`, `plans: { tick, side, tactics }[]`), refused
outside a break ("at the breaks"; never mid-set, never at a goal-line drop-out) and in force
from the kick-off, with a line in the commentary. It is kept in the live match record, so a
resumed match and `runMatch` with the same `plans` play the same match. No change plays
exactly as before (tests). Rivals do not change plans (coach calls §6). No new match knobs:
the presets' numbers are §5's.

The screen around that card (2026-10-25; none of these change the sim):

| Knob | File | Value | Effect |
|---|---|---|---|
| Half-time card | `src/ui/screens/matchOverlay.ts` | waits for Continue | No timer (#341). It sits above every match control and the toasts (z 65, under a dialog), Continue is pinned to its foot so it stays on screen at 667×375, and the Replay try chip hides under it. Was `HALF_TIME_CARD_MS` 4500 ms; before that 8 s, only at ×4 and above. |
| `playbackPace` | `src/match/view/livePlayback.ts` | ×2 on restart, set-piece, conversion, try, penalty, goal and fast-forward rucks | Rucks play at the chosen speed at ×1 and ×2, and double at ×4 and ×8. Open play, contact, half-time and full time stay at the chosen speed. |
| `PACE_BLEND_MS` | `livePlayback.ts` | 400 ms | The pace eases between ×1 and ×2 (exponential). A 16 ms frame barely moves, so a phase change does not lurch. |
| `LIVE_DEFAULT_SPEED` / `LiveMatchRecord.playbackSpeed` | `livePlayback.ts` / `liveMatchRecord.ts` | 1× at kick-off, 1×, 2×, 4× or 8× on resume | Fresh matches start at 1×. A resume uses the speed recorded for that fixture. Older progress records fall back to the career's `settings.playbackSpeed` or 1×. |
| `CLEAN_BREAK_M` | `src/match/view/lineBreak.ts` | 16 m | View only (#638). The sim still counts every `line-break` (the §7 measure, about 16 a match). The view calls it clean when no defender still goal-side of the carrier is within this many metres; only a clean break gets the LINE BREAK! pop-up, the big call, the flash and the ×1 key-moment cap. A half break gets no pop-up. Measured over seeds 11 to 20 (even 60 v 60): 15.8 breaks and 2.8 clean a match (0 to 8). The fullback sits 13 to 15 m back when a break is counted, so lowering this towards 14 makes most breaks clean again. |

What each preset does when the player picks it (even 60 v 60, the preset side at home
against Balanced / Slide, 40 whole matches a row, `20261020-062508-presets-whole-match-n11`;
counts are both sides):

| Preset | Wins | Offloads | Kicks | Breaks | Big hits | Tackles |
|---|---|---|---|---|---|---|
| Balanced / Slide (both) | 43% (10% drawn) | 9.7 | 21.4 | 61.2 | 23.9 | 191.6 |
| Grind | 45% | **5.9** | 24.1 | 54.8 | 26.0 | **200.4** |
| Expansive | 38% | **12.8** | 21.6 | 59.3 | 25.1 | 180.6 |
| Kick-chase | 48% | 8.0 | **23.5** (609 m) | 60.5 | 26.2 | 196.1 |
| All-out | 33% | **14.4** | 20.8 | 59.5 | 24.1 | 181.4 |
| Rush (defence) | 53% | 10.1 | 22.2 | **79.8** | **32.8** | 193.4 |
| Compressed (defence) | 65% | 8.6 | 22.9 | **52.6** | 25.9 | 196.6 |

Both ways round over 160 matches a row (`20261020-062700-n11-presets-confirm`; one standard
error about 4 points): **Compressed wins about 61%** of even matches against Slide (64% at home,
60% away), **All-out about 37%**, **Expansive about 35%**. With the player picking, Compressed
is a dominant pick and Expansive and All-out are traps: raised as #241 (the plan tables are
not N11's to change). N13 retuned the tables into the 45–55% band (§8, run
`20261024-063629-presets`): Grind 49.2%, Expansive 46.2%, Kick-chase 46.5%, All-out 54.8%,
Rush 49.8%, Compressed 49.0%, each over 400 even matches both ways. The standard plan's preset rows
(`grind v balanced` and the five beside it, 100 seeds both ways) keep that reading on every
match-code change.

## 28. Rival styles from their squads (N11)

A rival's attack and defence presets follow from the nine it would field that week (its
coach's auto-pick of its fit players), each unit against the side's own average so it reads
the same at any strength (`rivalTactics`, `src/match/league/presets.ts`). In order: a half
(five-eighth or halfback) with **Big Boot** or **Playmaker** → Kick-chase; backs quicker than
the side → Expansive; a pack stronger than the side → Grind; a contender with none of those →
All-out; else Balanced. Defence: a strong pack → Rush; a nine whose stamina is above its other
stats → Compressed; else Slide. Derived, not stored: re-read from the squad as it stands, so an
injury or a signing changes it at once. The next-match card ("They play Balanced · Rush"), the rival's squad
page and the ladder's form column (`BAL·RSH`) show it. A strength-built sheet (fewer than nine
fit) keeps the old style from club identity. These are game-side mapping numbers, not match
knobs: the harness sets each scenario's tactics directly, so they are not overridable by name.

| Knob | File | Value | Effect |
|---|---|---|---|
| `RIVAL_STYLE.backsPace` | `src/match/league/presets.ts` | 1.5 | Backs' mean Speed above the nine's → Expansive. Was 0.5; that bar caught backs who were barely quicker, and those sides lost (#322). |
| `RIVAL_STYLE.packStrength` | `presets.ts` | 1.0 | Forwards' mean Strength above the nine's → Grind. Was 2.5; only a clearly heavy pack qualified, so the season record was the pack's (#322). |
| `RIVAL_STYLE.allOutFrom` | `presets.ts` | 65 | Club strength from which a side with no other mark goes All-out. |
| `RIVAL_STYLE.rushPack` | `presets.ts` | 2 | Forwards' Strength above the nine's → Rush. |
| `RIVAL_STYLE.compressedStamina` | `presets.ts` | 1 | The nine's Stamina above the mean of its other four stats → Compressed. |

The mix over eight generated leagues (120 rivals, before the Grind threshold came down from
3 to 2.5): attack Balanced 61, Kick-chase 28, Expansive 16, All-out 9, Grind 6; defence Slide
67, Rush 30, Compressed 23. Until N11 a squad-built rival played Balanced / Slide, so
every match against one changes. Soak at this change (20 seeds, `--jobs 4`): no problems; idle
Normal season 1 14.6-0.6-8.9, 5.1th, top eight 80% (13.7-1.0-9.4, 5.5th, 80% on `main` at
e713900, within seed luck).

**Over a season (#249).** `npm run soak -- --live-rivals` plays the rival rounds on the live sim
and scores each style in rival-v-rival games against what its strength gaps alone predict (the
mean score of every side with the same gap, in 2-point bands; `styleTable`, `src/qa/soak.ts`).
10 seeds × 1 season × idle, managed and idle Hard, 5,179 games (both sides of each counted):

| Attack | Sides | Score | Expected | Difference |
|---|---|---|---|---|
| Balanced | 3,443 | 49% | 48% | +1.0 |
| Kick-chase | 2,941 | 58% | 54% | **+4.4** |
| Expansive | 2,096 | 39% | 48% | **−9.6** |
| Grind | 1,528 | 52% | 46% | **+5.5** |
| All-out | 350 | 51% | 63% | **−12.8** |

| Defence | Sides | Score | Expected | Difference |
|---|---|---|---|---|
| Slide | 5,362 | 47% | 51% | **−3.8** |
| Rush | 3,102 | 50% | 48% | +2.6 |
| Compressed | 1,894 | 57% | 51% | **+6.4** |

Bold is beyond two standard errors after allowing for the runs sharing seeds (0.7–2.7 points as
printed, which assume independent games; the three runs on a seed share it, so up to √3 times
that). Rush is beyond two printed errors but not after that allowance: borderline. The errors are
still a little optimistic: a club plays many of these games, and whatever makes it good beyond
its strength carries across them. The expected score takes no account of home ground (roughly
even across styles), uses `club.strength` as the week began (not the nine after injuries), and
the games leave out the grand final (the rollover week) and any finals tie made in the week it
is played. So styles do win and lose beyond
luck over a season, the same way round as head to head (§27, #241): Compressed strong, Expansive
and All-out weak. A style here is also a squad (quick backs pick Expansive), so the difference
mixes the preset with what the squad is like beyond its strength; §27's even-rated head-to-head
is the clean measure of the preset. Raised on #241, not tuned here (the plan tables are not N11's).

**With the break rule (N14.2).** The same soak now plays those games with the rule on both
sides, counts the plan changes as each result lands (not stored on the fixture), and also
prints wins ÷ games for clubs that began the week within 2 points. A style more than 4 points
from even there, or more than 4 from the strength-adjusted mean above, is logged for N13 and
not moved. 10 seeds × 3 seasons on Normal, 10,354 games: 2.51 plan changes a
match. At a level rating Grind +5.7 and Expansive −6.9. Against strength
Expansive −5.7, Kick-chase +4.5, All-out +5.3. The full table is in
`docs/status/2026-10-living.md`.

**25 Oct (#322).** Those two were the squad, not the plan: a 0.5 pace bar made
almost any slightly quicker back line Expansive, and only a pack 2.5 stronger
than its own nine ground it out. `backsPace` is 1.5 and `packStrength` is 1.0.
The even-match preset band was not moved to chase the season (Grind and Rush
were already just under 45% on 7:00 halves, and the grubber chase brought every
preset inside 45–55% without a table change). The season measure after the
thresholds is in `docs/status/2026-10-balance.md`.

## 29. The goal-kicker and the captain (N11)

The coach names a goal-kicker and a captain on the Lineup screen (`Lineup.kicker`,
`Lineup.captain`, save v15; select a starter, then **Kicker** or **Captain**, and tap again for
the default). The team sheet carries them as roster ids (`kickerAndCaptain`, sheets.ts): his
picks when they are in the nine, else the defaults — the half with the best Skill as he plays
(any man when there is no half) and the starter with the best Footy IQ. Rivals take the same
defaults.

In the live sim the named kicker takes the **conversions and penalty goals** while he is on
the field (`goalKicker`); off it (binned, swapped off) the slot-5 kicker does, as before. A
**field goal** is his or the slot-5 kicker's, whoever has the ball when it is on. Kick-offs,
drop-outs, kicks in play and a penalty kicked for touch stay with the slot-5 kicker. The **captain**
makes the penalty call (§17): his Footy IQ shifts the shot threshold (`captainIq` per point
from `captainIqMid`: IQ 80 shoots at 52% likely, IQ 40 at 68%) and each Hothead level taps
from 8 m further out. A sheet naming neither (the balance harness, a strength-built rival)
plays exactly as before: the slot-5 kicker and a neutral captain (tested). The standard plan
is unchanged by construction; the game's matches change, since every squad-built sheet now
names its defaults.

Measured in tests (even 60 v 60, the fullback named kicker): over 40 seeds he takes nearly
every conversion and penalty goal (the rest fall to slot 5 while the interchange has him off)
and Skill 95 converts more than 10 points better than Skill 25; over 20 seeds the side kicks in
play as much as before, the fullback no more than unnamed, and field goals still come.

## 30. The break rule (N13.5, #316)

A side's plan can change at half-time and after a try. The rule lives in
`src/match/league/breaks.ts` and the sim calls it from `live/clock.ts` and `live/contact.ts` when the break
opens (`endHalf`, and `score` once the phase is the try). It does not run on a
penalty goal or a field goal. No dice of its own: a match that names no side
is the match it was. The golden even Balanced / Slide match (seed 1) is
`8-16:346:3436c830c791688a`. It was `14-16:355:a3624c324e9bb503` on the longer
grubber chase, `6-7:362:e959099a69ffd994` after halves went to 7:00, and
`8-14:495:67db8b634c5a2e73` on 9:00 halves. Easing the chase moved it; the pin
is the new match.
It moved on purpose on 2026-10-25: the siren, the rescaled legs and the rescaled
windows make seed 1 a different match. See `docs/status/2026-10-balance.md`.

The harness turns it on per side (`breakRule: ["home"]` or `["away"]` on a
scenario; `breakRuleSides` on `runMatch`). With `bothWays` the named side stays
the side as written, so `away` is the opponent of a tracked home preset. An
in-process caller can pass its own function (`LiveOptions.breakRule`); the
worker, a resume and a replay only carry the side list and use
`defaultBreakRule`. A coach's own `PlanInput` on a later tick overwrites the
rule. The golden-point break is treated as half-time.

**Assumed (needs Leon):** the thresholds, Kick-chase's neighbours (open goes to
Expansive, tighten goes to Grind), Compressed as the tight end of defence, and
that two tries conceded in a row open the plan even when the side is still ahead.

| Knob | File | Value | Effect |
|---|---|---|---|
| `breaks.downBy` | `breaks.ts` | 8 | Points behind at half-time: one step more open. |
| `breaks.concededRun` | `breaks.ts` | 2 | Tries conceded in a row, at a break: one step more open. Beats the late-lead tighten. |
| `breaks.upBy` | `breaks.ts` | 12 | Points ahead at a break: one step tighter. |
| `breaks.tightenFromShare` | `breaks.ts` | 0.85 | A lead only tightens once this share of regulation time is played: 4:15 of a 2 × 2:30 match. A share, so it holds when the halves change. Was `tightenFromMinute` 12 (the last two minutes of 2 × 7:00, 0.86), which never fired after halves went to 2:30 on 13 Nov 2026 (a33f879e). |

Attack, tight to open: Grind → Balanced → Expansive → All-out. Defence: Compressed → Slide → Rush. Already at the end of the line, the step does nothing and the plan stays.

**Even sides.** The rule on one side of an even 60 v 60, 200 seeds both ways
(`balance/plans/break-rule.json`, run `20261024-134002-break-rule`): that side
wins **50.2%** (6.5% drawn). Two standard errors of even at 400 matches is
about 5 points, so the rule alone is not an 8-point edge. N14's AI-coach
decision uses that number.

**Presets, the rule on the other side** (the rival). Same run, then Kick-chase
remeasured after its step moved (`20261024-135701-kick-chase-step-confirm` on
seeds 1–200, `20261024-135245-kick-chase-step` on seeds 10001–10200). Wins are
on points. 45–55% is the band.

| Preset | No rule (N13.1) | Rule on, step 0.9 | Rule on, after |
|---|---:|---:|---:|
| Grind | 49.2% | 48.3% | unchanged |
| Expansive | 46.2% | 45.3% | unchanged |
| Kick-chase | 46.5% | 43.0% and 41.8% | **48.8%** and **45.5%** (step 0.9 → 1) |
| All-out | 54.8% | 51.2% | unchanged |
| Rush | 49.8% | 46.8% | unchanged |
| Compressed | 49.0% | 49.0% | unchanged |

Kick-chase's two blocks with step 0.9 were both under the band (pool 42.4% over
800 matches). Sweeping its own knobs (`20261024-134815-kick-chase-sweep`, then
the step run above): early kick, territory and a pass of 0 did not move the
wins beyond luck; offload ×1.1 did, and cut the kick metres. Step 1.0 is
Balanced's step. On the low block it wins 45.5% with kicks still about 24 and
offloads still inside 8–14; on seeds 1–200 it wins 48.8%. Pool of the two
blocks, **47.2%**. Kick metres on seeds 1–200 fell 22.6, beyond luck, because
more one-on-ones are stepped instead of being carried into a long kick. The
bombs are the same bias. **Assumed (needs Leon):** that step, and leaving the
other presets on the N13.1 tables.


## 31. Kick contests (#99; BAK-208 §4.3–4.4)

The contests a kick sets up (`src/match/league/kickContest.ts`, played by
`live/kicks.ts`). One function, `chaserWins`, is the chaser's Speed against the
catcher's Skill for both the bomb and the Short kick-off's regather (#397,
`kickoff.short`, unchanged). Overridable by name (`kickContest.bomb.won.base`,
`kickContest.grubber.bounceS`, …). Plan and results:
`balance/plans/kick-contest.md` (runs `20261028-172235-kick-contest` on main,
`20261028-180218-kick-contest` after). Tests: `tests/match/league/kickContest.test.ts`.

| Knob | File | Value | Effect |
|---|---|---|---|
| `kickContest.bomb.contestM` | `kickContest.ts` | 3 m | A bomb is contested when a chaser and a catcher are both this close as it lands, whoever is nearer. With only one side under it, it is a catch (`live.dropChance` / `dropPressured`) or a regather as before. A chaser is under almost every bomb: 3, 4 and 5 m measured the same. |
| `kickContest.bomb.won` | `kickContest.ts` | 16% + 0.2%/pt (chaser's Speed − catcher's Skill), 5–25% | Won back: the chaser taps it back, a fresh set (REGATHER! / TAPS IT BACK!). |
| `kickContest.bomb.spill` | `kickContest.ts` | 19% + 0.2%/pt, 8–32%, × `weather.rainHandling` in rain | Of the rest, spilled. Forward off his hands it is a knock-on, the kicking side's ball; back or sideways a scramble. Kick-off and drop-out spills stay loose for anyone. |
| `kickContest.bomb.peak` / `bootPeakM` / `perPeakM` | `kickContest.ts` | 20 m · +2 m a level of Big Boot · +0.5% won and spilled per metre over 20 | Height of a bomb (hang 4.0 s; 4.6 s with Big Boot III): the chase is under it longer. |
| `kickContest.bomb.kickChase` | `kickContest.ts` | +3% | A Kick-chase side's chasers, won and spilled. |
| `kickContest.grubber.forceDropOut` | `kickContest.ts` | 1 | With automatic grounding enabled, when the defence wins and grounds the ball, restart with a drop-out. Set to 0 to replay the old 20 m tap. |
| `kickContest.grubber.raceM` | `kickContest.ts` | 14 m | A grubber at rest in the in-goal is raced for when the attacker quickest to it is this close; otherwise it is the defender's alone to gather. |
| `kickContest.grubber.bounceS` | `kickContest.ts` | 0.45 s | Each man's time to the ball (distance ÷ top speed) decides the race; the bounce moves the gap by up to this either way, so a man 0.45 s quicker always wins and a dead heat is a coin toss. The attacker first is a regather and the try; the defender can run it out. 0.3 and 0.6 measured the same. |
| `kickContest.grubber.kickChaseS` | `kickContest.ts` | 0.15 s | A Kick-chase side's edge in the race. |
| `kickContest.scramble.nearM` | `kickContest.ts` | 6 m | A loose ball both sides have a man this close to is a scramble: LOOSE BALL!, the winner named, counted in the report (`scrambles` in the harness). No dice. |

Before → after, even 60 v 60, 400 matches: bombs won back **4.0% → 8.2%**,
spilled **10.9% → 11.6%** (contested one in seven → **one in five**); grubber
tries 0.297 → 0.345 (within luck; inside #99's 0.2–0.4, over §12's 0.20–0.30
guardrail); tries 5.50 → 5.73, points 28.4 → 29.7, completion 69.8% → 69.6%,
penalties 1.52 → 1.47, kick metres 443 → 423 (beyond luck); 1.5 scrambles a
match. Kick-chase v Balanced: contested 13.5% → 24.1%, grubber tries 0.35 →
0.43, the Kick-chase side wins 50.5% → 48.0%. 70 v 50: 83% → 76% (200 matches).
The golden even Balanced / Slide match (seed 1) moved on purpose, from
`18-4:374:cbf9fa3d4aa0c5c7` to `10-26:350:34ab09d37c3de210`; Expansive from
`14-10:369:df1ab5c448c16159` to `8-10:377:e051c574b7fe72b5`.

**Assumed (needs Leon):** about one bomb in five contested between even sides
(won back 6–10%, spilled 10–14%), grubber tries 0.2–0.4 a match.

**Accepted 2026-12-19 (playtest feedback, revision 47).** A defensive pickup stays live. The chase must complete a tackle in-goal to force a drop-out on the return. Covered by `realism.test.ts` and `kickReturn.test.ts`.


## Labs: match controls (Leon, 30 Oct)

The experiment is off by default and has no random draws or events on the default
path. Its timed controls share the seed replay contract with coach calls.

| Name | File | Value | Meaning |
| --- | --- | --- | --- |
| `LIVE.controlsChipFromM` | `match/league/live/knobs.ts` | 12 m | Drag length at which a grubber becomes a chip. |
| `LIVE.controlsBombFromM` | `match/league/live/knobs.ts` | 24 m | Drag length at which a chip becomes a bomb inside `ATTACK_KICK_M`, or a territory kick beyond it. |
| `CONTROLS_ENGAGE_MS` | `match/view/livePlayback.ts` | 600 ms | First engagement's real-time slow beat. |
| `CONTROLS_ENGAGE_FACTOR` | `match/view/livePlayback.ts` | 0.35 | Playback factor during that beat. |
| `CONTROLS_SKIP_MAX_TICKS` | `match/view/livePlayback.ts` | 30,000 | Safety cap on one set skip; events remain connected to the recorder. |

Kick aims nudge the normal random target halfway towards the pitch point, clamped
to the same kick's existing endpoint envelope. These controls do not alter wind,
boot traits, catch rolls or contests. Nines' last tackle is `SET_TACKLES - 1`
completed tackles (four), as in the existing sim.

Controlled long drags use the existing `ATTACK_KICK_M` (50 m from the line)
threshold: a bomb in attacking range, a normal territory kick from deeper. The
aim preview uses the same choice as the sim. No default kick weights change.

The tackle chip sits beside the clock inside the existing 44 px score row, so
the fullest coach tray keeps its vertical room. The live score bug reads the completed-tackle count from playback (the same
`controlTackle` used by Labs), adding one for the current play. It hides during
ball flights, dead-ball phases, replays and full time. No snapshot or save fields
are added. The Nines denominator stays five.

| Gesture knob | File | Value | Meaning |
| --- | --- | --- | --- |
| `GESTURE.swipePx` | `match/view/controlsLayer.ts` | 30 px | Minimum horizontal swipe or backward kick drag. |
| `GESTURE.stepPx` | `match/view/controlsLayer.ts` | 22 px | Minimum vertical movement for a step. |
| `GESTURE.swipeMs` | `match/view/controlsLayer.ts` | 600 ms | Maximum pass/step duration; formerly 350 ms. |
| `GESTURE.cancelPx` | `match/view/controlsLayer.ts` | 15 px | Below this, treat release as a tap, without rejection feedback. |
| `GESTURE.kickAlignment` | `match/view/controlsLayer.ts` | 0.6 | Backward alignment; formerly 0.75 and a 180 ms hold. |

The larger screen axis wins (horizontal wins exact ties); the former 1.25 ratio
and diagonal rejection band are removed. Vertical-dominant swipes stay steps even
inside the backward alignment cone.
Only horizontal-dominant backward drags take kick priority on every tackle, with
a restriction label before the last. The smoke pins career seed 1 during new-game
creation, restores wall time before play, and still waits for our possession.
Kicks have no duration limit.
Every recognised input flashes its screen direction for 500 ms near the ball;
unrecognised pitch swipes flash `?`. Kick aim bands and scatter are unchanged.

A manual step starts its directional jink on the next unlocked held-ball play,
before AI passing/kicking; beating a nearby defender retains the normal success
roll. Inputs survive ruck stage changes and catches. Possession changes, new sets
and dead-ball phases clear unused inputs. A last-tackle kick waits through the
ruck or catch lock and applies on the next movable carry. A manual input also
replaces an AI kick already winding up, including on its launch tick; an already completed
last tackle still hands over normally (a queued input cannot undo contact).

## 29. Squad fit descriptions (#459)

`src/match/league/fit.ts` exports pure derived ratings, `styleFit(roster)` and
`archetype(player)`. These describe fixed team-sheet inputs only; no saved fields,
RNG or stored changes. Tight reads its kickoff fit only behind the switch in §30. Tests: `tests/match/league/fit.test.ts`.
All paths below appear under `fit` in `npm run balance -- --list`.

| Knob | Value | Effect |
|---|---|---|
| `fit.leagueAverage` / `fit.pointsPerFit` / `fit.maxFit` | 60 / 50 / 1.5 | Fit = 1 + (style rating − 60)/50, clamped to 0–1.5. Missing stats or role groups use 60. |
| `fit.archetypeThreshold` | 80 | Below this top derived rating, no UI label. Ties use Carry, Offload, Ball-play, Footwork, Edge D, Contact D order. |
| `fit.carry.strength` / `fit.carry.speed` / `fit.carry.wreckingBall` | 3 / 1 / 8 | Weighted mean of Strength and Speed, plus Wrecking Ball. |
| `fit.offload.handling` / `fit.offload.strength` / `fit.offload.offloadKing` / `fit.offload.razzleDazzle` | 1 / 2 / 8 / 6 | Weighted mean: one-third Handling, two-thirds Strength (#543), plus each named trait. Feeds Tight/All-out fit and their contact offload odds; no extra roll. |
| `fit.ballPlay.skill` / `fit.ballPlay.footyIQ` / `fit.ballPlay.playmaker` | 1 / 1 / 8 | Weighted mean of Skill and IQ, plus Playmaker. |
| `fit.footwork.speed` / `fit.footwork.skill` / `fit.footwork.dancingFeet` | 1 / 1 / 8 | Weighted mean of Speed and Skill, plus Dancing Feet. |
| `fit.edgeD.speed` / `fit.edgeD.footyIQ` / `fit.edgeD.lastLine` / `fit.edgeD.poacher` | 1 / 1 / 8 / 6 | Weighted mean of Speed and IQ, plus each named trait. |
| `fit.contactD.strength` / `fit.contactD.footyIQ` / `fit.contactD.brickWall` / `fit.contactD.hitman` | 1 / 1 / 8 / 6 | Weighted mean of Strength and IQ, plus each named trait. |
| `fit.tight.carry` / `fit.tight.offload` | 1 / 1 | Pack Carry and Offload weights for Tight (internal `grind`). |
| `fit.expansive.speed` / `fit.expansive.footwork` / `fit.expansive.ballPlay` | 2 / 1 / 1 | Backs' Speed, backs' Footwork and halves' Ball-play weights. |
| `fit.kickChase.kicker` / `fit.kickChase.chasers` / `fit.kickChase.bigBoot` | 1 / 1 / 8 | Best kicker's Skill (any role), backs' Speed weights, and Big Boot kicker bonus. |
| `fit.allOut.offload` / `fit.allOut.footwork` / `fit.allOut.stamina` | 1 / 1 / 1 | Whole-side Offload, Footwork and Stamina weights. |
| `fit.rush.stamina` / `fit.rush.contactD` / `fit.rush.hitman` | 1 / 1 / 4 | Whole-line Stamina and Contact D weights; extra Hitman bonus to Contact D for Rush. |

Balanced uses the mean of all five stats across the side. Slide uses backs' Edge D;
Compressed uses pack Contact D. All weighted means divide by the sum of their
weights, keeping a traitless flat-60 side exactly neutral. Fast backs (Speed 80)
score Expansive **1.25**; a strong pack (Strength 80) scores Tight **1.25**.
Archetypes follow the highest derived rating: Carry/Offload → Wrecking forward,
Ball-play → Ball-playing half, Footwork → Strike winger, Edge D → Sweeper for a
fullback or Edge defender otherwise, Contact D → Enforcer. They are UI labels only.

## 30. Tight pack offloads (#460; BAK-208 §5)

Grind is displayed as **Tight**; the saved preset key stays `grind`. At kickoff,
`live/base.ts` caches each selected starting roster's `styleFit(...).grind` before
rating spread and difficulty adjustments. Bench players do not rescore it. On-field
`PACK` roles (including replacements in those slots) use the cached value through
`attackPlan()`; backs and halves retain their old zone offloads. No new RNG.

| Knob | Default | Effect |
|---|---|---|
| `counters.tight.on` | 1 | Only 1 enables the rebuild. At 0 all old zone plans and match fingerprints are unchanged. |
| `counters.tight.offloadBase` | 1 | Pack offload multiplier at or below neutral fit, approximately Balanced. |
| `counters.tight.offloadPerFit` | 9.5 | Added multiplier per fit above 1: base + perFit × max(0, fit − 1), floored at 0. Strength-80 pack fit 1.25 gives ×3.375. |

Hit-ups, passes, steps, early territory kicks and kick bias stay as in the legacy
plan. `balance/plans/counters-fit.json` compares the default with `Tight on`, at
200 seeds both ways (yardsticks at 500). The switch is on by default from #465; the pre-switch measurements below remain historical evidence.

### Tight validation (#460)

Measured on the latest-main implementation, with 200 seeds both ways (400 matches
per row). Counts are per tracked side per match; points share counts a draw as ½.
Baseline switch 0 → variant switch 1:

| Tight / Slide vs flat Balanced / Slide | Offloads before → after | Busts before → after | Line breaks before → after | Points share before → after |
|---|---:|---:|---:|---:|
| Flat 60 | 0.5975 → 2.2825 | 8.5350 → 8.9225 | 5.3350 → 5.5525 | 47.250% → 50.125% |
| Strong pack (strength 80) | 0.7125 → 10.8925 | 9.4325 → 10.0975 | 5.6250 → 6.2950 | 55.875% → 63.750% |
| Fast backs (speed 80) | 0.5350 → 2.2150 | 8.0775 → 8.4500 | 6.0025 → 6.1450 | 43.375% → 45.250% |

Flat 60 Tight wins **46.750%** (points share **50.125%**), within the 45–55% band.
The strong pack's best attack against Balanced / Slide is Tight at **63.750%**
points share; Expansive is next at **63.000%**. The #460 prerequisite shipped the switch at **0**; #465 switches it on.

Evidence on `balance-log`: [full counters-fit run](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261104-061207-counters-fit/report.md),
[priority acceptance](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261104-061533-460-tight-acceptance/report.md),
[main presets](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261104-060657-presets/report.md),
and [PR presets off](https://github.com/ch-leon/nrl-sim/blob/balance-log/runs/20261104-061234-presets/report.md).
All eight preset cells match main exactly except elapsed time; both fingerprint
pins and SAVE_VERSION 21 are unchanged. Local typecheck, all 2,539 unit tests and
the production build pass. Phone play-tests at 667×375 and 844×390 reach full time;
PR #473 links the CI screenshot artifacts (screenshots are never committed).

## 31. Own-style fit bonus (#461; BAK-208 §5)

The selected starting sheets supply attack and defence fit before rating spread or
any difficulty edge. Bench, fatigue and substitutions do not rescore the sheets.
At a break, the newly applied plan selects its attack and defence fits again.

| Knob | Default | Meaning |
|---|---|---|
| `counters.fit.on` | 1 | Only 1 enables the own-style bonus. Off preserves the legacy fingerprints. |
| `counters.fit.counterResponse` | 1 | Shared unequal-fit response on all nonzero cells while own fit is enabled; formula below. |
| `counters.fit.edge` | 0.06 | Carrier-edge probability per point of fit away from 1.0. |

Each contact adds `edge × (attackFit − 1) − edge × (defenceFit − 1)`
to `carrierEdge`, clamped to 0–1 by `contestOdds`. Thus a side's attack fit
helps it carry and its defence fit helps it tackle, whoever it faces. Fit 1
adds zero. This uses the existing contest roll and outcome weights, adding no
randomness. The Tight switch stays independent; both are on by default from #465.

Tests: `tests/match/league/fit-bonus.test.ts` covers neutral/off/signed edges,
half-time reselection on the changing side, and exact neutral-match replay.

`counters.fit.counterResponse` (default 1) adds a shared
unequal-fit response to every nonzero cell while own fit is on. Cell strength is
`cell × attackFit × defenceFit × max(0, 1 + (localResponse + counterResponse) × abs(attackFit − defenceFit))`.
Equal neutral fits preserve every cell exactly. This separates the full-fit
counter target from the own-style contest edge when calibrating career parity.

## 32. Slide matchup counters (#462)

All four cells start with `cell strength × attacking style fit × defending Slide fit`,
selected from the starting-sheet fits (#459). Slide fit is the backs' derived
Edge D (Speed, footy IQ and existing traits). Plan changes select the newly played
styles. Balanced and defences other than Slide receive no cell effect.

| Knob | Default | Effect when Slide is enabled |
|---|---:|---|
| `counters.slide.on` | 1 | Only 1 enables Slide counters; 0 preserves both fingerprint pins. |
| `counters.slide.expansive` | 0.08 | Adds to lane pull and cut-out interception probability; subtracts carrier edge at contact outside the middle 24 m. |
| `counters.slide.expansiveFit` | 0.2 | Expansive cell multiplier: `max(0, 1 + (expansiveFit + fit.counterResponse) × abs(attackFit − defenceFit))`; neutral equal fits remain unchanged. With `expansiveSigned` 1 the gap is `max(0, defenceFit − attackFit)`. |
| `counters.slide.expansiveSigned` | 0 | #322, built and measured, ships off: 1 grows the Expansive response only when the Slide line out-fits the backs (fast backs, fit 1.3, into an ordinary Slide line, 1.0: 0.14 → 0.104 of carrier edge on each wide contact). Neutral fits and the 0.5 v 1.5 full-fit cell are unchanged. Off because the season soak did not move Expansive with it (−8.4 → −8.4 against strength, `docs/status/2026-11-counters.md`). |
| `counters.slide.expansiveByDefence` | 0 | #322 variant, not shipped: 1 scales the Expansive cell by defence ÷ attack fit instead of their product. |
| `counters.slide.kickChase` | 0.4 | On the last two tackles, brings the fullback toward fullbackLastM early and holds wingers up to fullbackDeepM/fullbackLastM behind the line (depth fraction capped at 1); gives back-three fielders already inside catch reach a faster read; divides bomb win/spill and ordinary kick-drop chances by 1 + effect; subtracts effect seconds from the grubber chaser's race edge. |
| `counters.slide.kickChaseFit` | 0.7 | Local unequal-fit response for kick cover; added to `fit.counterResponse` in the shared cell-strength formula. Equal neutral fits are unchanged. |
| `counters.slide.tight` | 0.025 | Adds inside bust probability and supported offload probability for pack carriers. |
| `counters.slide.allOut` | 0.50 | Adds bust probability for the offload receiver during the existing recovery window after the offload, so another defender arriving before the line resets is still exposed. A pass, kick, turnover or stoppage clears the receiver. |
| `counters.slide.allOutRecovery` | 3 | All-out/Slide recovery ticks are `round(live.beatenCooldown × (1 + allOutReset × attackFit × defenceFit + allOutRecovery × max(0, attackFit − defenceFit)))`. At current defaults neutral fits give 120 ticks; fit 1.5 v 0.5 gives 188 ticks. Uses the existing receiver marker/window; normal clearing events still apply. |
| `counters.slide.allOutReset` | 3 | Both fits scale the neutral recovery extension after an All-out offload against Slide. Uses the same receiver marker and existing window; a pass, kick, turnover or stoppage still clears it. Needed for the paired neutral +4–6pp target: raising the bust term alone saturates below it. |

No new random draws: interception, contact, catches and races use their existing
rolls. The receiver marker is transient match state; no stored stat or save change.
`balance/plans/counters-slide.json` measures Slide on with Tight and own-style
fit enabled, using the task-1 flat-60 matchups and both orientations. The archived
tuning control measures the same scenarios with Slide off.
The matrix report includes per-side bombs won and grubber tries as well as
line breaks, offloads and busts, so the mechanism is visible beside points share.


## 33. Rush matchup counters (#463)

The switch ships at 1 from #465. Rush's broken modifier is the preset's
concession plus `(Carry − fit.leagueAverage) × carry − (Rush fit − 1) × defenceFit`.
Carry uses the carrier's derived Strength/Speed/Wrecking Ball rating. Rush fit
uses the starting sheet's Stamina, Contact D and Hitman, as in §29. At neutral
Carry 60 and fit 1 the modifier is still 0.11; stronger carriers bust more and
better-fitted Rush lines concede fewer busts. Tight and Expansive have no base
cell; their own-style fit and carriers decide the contest.

| Knob | Default | Effect when Rush is enabled |
|---|---:|---|
| `counters.rush.on` | 1 | Only 1 enables the Rush mechanics; 0 keeps the legacy flat bust modifier. |
| `counters.rush.carry` | 0.0005 | Bust probability per derived Carry point above neutral (negative below). |
| `counters.rush.defenceFit` | 0.029 | Bust probability removed per Rush-fit point above 1 (added below). |
| `counters.rush.kickChase` | 0.61 | Cell × both fits. Brings fullback and wingers toward the rushing line (depth fraction capped at 1); multiplies contested bomb win/spill chances by 1 + effect; adds effect seconds to the grubber chaser's race edge. |
| `counters.rush.allOut` | 0.1 | Cell × both fits added to handling spill chance on an All-out offload, using the receiver's existing pass-catch roll. Ordinary passes and other attacks receive no spill bonus. |

No new RNG draws, stored stats, save changes or Labs/commercial flag changes.
The reproducible acceptance plan is `balance/plans/counters-rush.json`: 500 seeds
both ways per flat cell (1,000 matches), except Tight, which includes seeds
1–1,000 both ways (2,000 matches) after extending a borderline first sample.
Fit rows use task 1’s 200 seeds both ways (400 matches), with earlier counters
enabled by overrides.

## 34. Compressed matchup counters (#464)

The switch ships at 1 from #465. At 0 it retains the exact legacy Compressed preset. Enabled,
`defencePlan` selects a common contact baseline: busts 0 (legacy −0.02)
and offloads 0 (legacy −0.03). The legacy Balanced control measured 47.55%
over 1,000 matches, outside the neutral 48–52% band. The enabled baseline is
shared by every attack; only Tight and Expansive receive matchup-cell modifiers.
The additional middle contact advantage belongs to the Tight mechanic.

Tight draws one extra available committed man, capped at four, only within
`MAX_LAT_M` of the middle and when the spare man is within
`commitM × attackFit × defenceFit × max(0, 1 + commitFit × max(0, defenceFit − attackFit))`.
A better-fitted defence reads the middle help earlier; neutral reach and a strong
attacking pack against a neutral defence keep the original both-fit reach. Middle contact removes bust and supported offload probability
by cell × both fits × nearby committed defenders' mean derived Contact D /
`fit.leagueAverage`. Only men within `live.secondManM` enter that mean. Strength,
Footy IQ and Brick Wall/Hitman improve the squeeze. Unsupported offloads stay 0.

Against Expansive, non-committed line defenders move toward the middle by cell
× both fits (capped at 1) of their lane's distance from the middle. Outside
`MAX_LAT_M`, fullbacks, wingers and centres add cell × both fits × Speed / 60 to
busted-tackle odds (with `expansiveRelative` 1, #322, off: max(0, 1 + (Speed −
tackler's Speed) / 60), so a fast edge man would take it away). Forwards and halves get no edge bonus. Existing contact
rolls and the geometric line-break detector decide outcomes; no roll is added.

| Knob | Default | Effect when Compressed is enabled |
|---|---:|---|
| `counters.compressed.on` | 1 | Only 1 enables the profile and mechanics. |
| `counters.compressed.tight` | 0.06 | Middle squeeze; a positive cell also recruits nearby help. |
| `counters.compressed.tightFit` | 0.6 | Tight cell multiplier: `max(0, 1 + tightFit × abs(attackFit − defenceFit))`; neutral equal fits remain unchanged. This scales the middle contact squeeze; the separate `commitFit` knob scales helper reach. |
| `counters.compressed.expansive` | 0.09 | Inward lane pull and speed-scaled edge bust probability. |
| `counters.compressed.commitM` | 10 | Extra middle tackler's neutral-fit reach in metres, scaled by both fits. |
| `counters.compressed.commitFit` | 0.5 | Extra help-read reach per positive defending-fit advantage; multiplied by `commitM × attackFit × defenceFit`. Neutral reach is unchanged. |
| `counters.compressed.brokenBase` | 0 | Common enabled bust modifier; off preserves legacy −0.02. |
| `counters.compressed.offloadBase` | 0 | Common enabled offload modifier; off preserves legacy −0.03. |
| `counters.compressed.expansiveRelative` | 0 | #322, built and measured, ships off: 1 makes the Expansive edge bust read max(0, 1 + (Speed − tackler's Speed) / 60) instead of Speed / 60. The two agree only at Speed 60 v 60: at flat 70 v 70 the old term paid 1.17× and the relative one 1.0×, and a 70 v 50 Expansive v Compressed match changes too. |

Kick-chase, All-out and Balanced have zero matchup-cell modifiers. In the historical
#464 acceptance run (before the joint #465 retune), the selected
1,000-match Compressed column is Tight 45.45%, Expansive 54.20%, Kick-chase
50.70%, All-out 50.40% and Balanced 49.80%. Every full-matrix row and column
sum is within ±3 points; the largest absolute total is 2.65 points. Acceptance:
`balance-log/runs/20261105-015550-compressed-464-t04-matrix`.

`balance/plans/counters-compressed.json` runs the full flat-60 matrix with all
switches overridden to 1 and 500 seeds both ways per cell (1,000 matches),
except the retained 2,000-match Tight/Rush and Balanced/Rush neutral samples.
Checkpoint pools retain disjoint consecutive seed ranges and all source results.
Unchanged cells reuse controls with identical active settings; provenance and
raw inputs are preserved beside the report. That task shipped switches at 0; #465 switches them to 1. No
stored stats, randomness, save version, Labs or commercial changes.


## 35. Enabled strategy counters (#465)

All five switches in §30–34 now default to **1**. Their numeric mechanics remain
independently controllable by name; the full set is calibrated together.
Kick-chase’s base pass modifier is **+0.04** (previously −0.05), using the same
engaged passing roll. Bomb weights, early kicks and step 1 are unchanged. This
common preset adjustment constrains the fifteen-plan round robin; controls
restore the legacy modifier when comparing against dormant main. Full-fit
counter/fit comparisons hold the adjusted preset fixed and also report the
whole dormant-to-enabled change.

| Group | Tuned values |
|---|---|
| `presets.attack.kick-chase.base.pass` | `0.04` |
| `counters.tight` | `on=1`, `offloadBase=1`, `offloadPerFit=9.5` |
| `counters.fit` | `on=1`, `edge=0.06`, `counterResponse=1` |
| `counters.slide` | `on=1`, `expansive=0.08`, `expansiveFit=0.2`, `kickChase=0.4`, `kickChaseFit=0.7`, `tight=0.025`, `allOut=0.50`, `allOutRecovery=3`, `allOutReset=3` |
| `counters.rush` | `on=1`, `carry=0.0005`, `defenceFit=0.029`, `kickChase=0.61`, `allOut=0.1` |
| `counters.compressed` | `on=1`, `tight=0.06`, `tightFit=0.6`, `expansive=0.09`, `brokenBase=0`, `offloadBase=0`, `commitM=10`, `commitFit=0.5` |

The run record and acceptance tables are in
[2026-11-counters](../status/2026-11-counters.md). `SideSpec.fit` in the balance
plans is a harness fixture, not a live tuning knob: flat playing squads can test
one style fit without also changing stats or the other selected style.

Expansive / Slide is deliberately re-pinned for switch-on. Balanced / Slide
retains its fingerprint: flat fit is exactly 1 and the cell is zero. These
active defaults and the new pins become the guard for subsequent tasks.
SAVE_VERSION remains 21. Labs/commercial defaults and live RNG call sites are
unchanged.


## 36. Rival habit counters (#469)

Fixed-input choices in `match/league/ai.ts`; break reactions in `breaks.ts`.
These do not change contest rolls or match fingerprint fixtures.

| Knob | Default | Meaning |
|---|---|---|
| `counters.ai.on` | 1 | Enable player-match habit choices and break observations; 0 restores legacy rival choices |
| `counters.ai.matrix` | 5 | Expected win-share points per signed matrix cell, multiplied by both starting fits |
| `counters.ai.fit` | 5 | Expected win-share points per fit advantage, summed over attack and defence |
| `counters.ai.normalBreak` | 1 | Normal/Hard may replace a failing counter at a break, behind by `breaks.downBy` and with its key number down |
| `counters.ai.hardHalfTime` | 1 | Hard may counter the most-played observed first-half plan at half-time |
| `counters.ai.keyDeficit` | 1 | Minimum deficit versus the opponent in the attack style's key count |

Easy retains the existing squad/club-identity selector unchanged. Normal uses the joint mode of
three past kick-off plans (ties: newest first); no history means Balanced / Slide.
Hard averages all three, weighting each by the mean of the player's attack and
defence fits. All fifteen candidates use the signed matrix and both starting
fits. Exact ties favour Balanced / Slide, then preset declaration order.

Key counts are offloads for Tight, kicks for Kick-chase, line breaks for
Expansive/All-out, and fewer errors for Balanced. Observations count ticks in
first-half open play, excluding pending picks. Easy retains the existing score
rule; all difficulties retain it as fallback. Rival-v-rival matches have no
habit context. Watched, fast-forwarded and resumed matches carry identical
serialisable rival context. SAVE_VERSION 22 adds only `recentPlans` (newest first,
at most three played league kick-offs); v21 migrates to an empty history.

## 37. Set plays (#326, phase 1)

`match/league/plays.ts` (`PLAYS`, group `plays`); the catalogue and each play's
own numbers (IQ needs, success mods, reach, intercept base, price) are data in
`src/data/plays.ts`. The live sim runs a play only for a sheet that carries
`plays`: a sheet without them takes no new branch and draws no new roll, so
every existing fingerprint and acceptance share is unchanged. A play's one roll
is drawn at its launch, in place of the dummy-half's dart roll (or, off a tap,
as a new draw). Phase 5 adds the per-play table and the balance runs.

| Knob | Default | Meaning |
|---|---|---|
| `plays.on` | 1 | 0 ignores every sheet's plays (a kill switch for the harness and the soak, not a game setting) |
| `plays.failBase` | 0.12 | A play breaks down this often with every man's IQ need met |
| `plays.failPerPoint` | 0.015 | Added per footy-IQ point short, summed over the play's roles |
| `plays.failCap` | 0.65 | The fail odds never go above this |
| `plays.interceptBase` | 0.05 | Of the botches, this share is an intercept (a play may set its own: the Rambo 0.08, the long ball 0.10) |
| `plays.interceptPerPoint` | 0.005 | Added to the intercept share per IQ point short |
| `plays.interceptCap` | 0.30 | The intercept share never goes above this |
| `plays.styleFail` | −0.05 | On the fail odds when the side's attack preset is the play's style |
| `plays.counterFail.against` / `.for` | +0.05 / −0.03 | On the fail odds when their defence reads the play's style (`COUNTER_MATRIX` −1) / leaves room for it (+1) |
| `plays.bonusByFit` | 1 | 1 scales a play's success mods by the side's `planFit.attack` when it plays the play's style |
| `plays.cutOutRead` | 0.5 | The cut-out plays' scripted pass is read by the lane defender at this share (the others' are not read) |
| `plays.kickPassChase` | 0.1 | Kick-pass: the sent winger takes a cross-field kick a defender was under this often |
| `plays.chipRegather` | 0.1 | Chip and chase: the kicker or the winger regathers a chip a defender was under this often |
| `plays.shortSideM` | 20 | The short side is within this many metres of touch |
| `plays.reachM` | 14 | How far a scripted pass may go (the cut-out 22 m and the long ball 26 m say further) |
| `plays.decoyLeadM` | 2 | Decoys run at a line this far ahead of the caller |
| `plays.scriptTicks` | 60 | A play left unfinished this long is over |
| `plays.auto.cooldownSets` | 2 | The half does not call the same play again for this many sets |
| `plays.auto.perHalf` | 4 | Plays a side runs a half at most, on its half's or its AI coach's call |
| `plays.razzleRep` | 50 | Reputation the Razzle attack coach needs (phase 2) |
| `plays.takeMax` | 3 | Plays taken into a match |
| `plays.aiPlays.easy` / `.normal` / `.hard` | 0 / 1 / 3 | Plays a rival carries by difficulty (phase 4) |

A botched play is mostly a wasted tackle: its caller tucks it (no step, no
offload, no kick) and takes the tackle. The intercept band (fail × intercept)
throws the pass to the lane defender; with nobody in the lane it is a breakdown.

### Posts charge (#663)

`match/league/plays.ts` (`POSTS_CHARGE`, group `postsCharge`). Uses the normal
`plays.*` launch roll against the prop's 50 Footy IQ requirement, and can go
from the play-the-ball on tackles 1–4. Each side has one launch a half and it
takes the set's play. The ordinary short pass and catch still resolve live.

| Knob | Default | Meaning |
|---|---|---|
| `postsCharge.on` | 1 | 0 disables the signature. `plays.on:0` also disables it. |
| `postsCharge.minTraitLevel` | 2 | Minimum Wrecking Ball level for the prop on the field. |
| `postsCharge.minToLineM` / `.maxToLineM` | 3 / 14 m | Minimum and maximum distance from the dummy-half's ball to the try line. |
| `postsCharge.maxFromPostsM` | 10 m | Maximum sideways distance from the posts for both ruck and receiver. |
| `postsCharge.broken` | +0.06 | Bust probability points on the first contact after a successful script, using the normal set-play fit scaling. |
| `postsCharge.wrestleFight` | +0.18 | Multiplier added to the initial fight if that first contact turns into a wrestle. |

### Specials (#1580, [specials.md](specials.md))

`match/league/specials.ts` (`SPECIALS`, group `specials`). Slice 1 has one
special, Posts charge: its geometry and edges are still the `postsCharge` knobs
above. These knobs decide who times it. On the coach's own side in a watched
match the special waits for his call from the tray; the rule launches it for a
rival, in a skipped stretch, with calls switched off, and for a man the coach
never called in the last quarter of a half. Nothing here rolls a die.

| Knob | Default | Meaning |
|---|---|---|
| `specials.on` | 1 | 0 turns specials off: the coach gets no Specials row and Posts charge runs exactly as before (one launch a side a half, by rule). |
| `specials.perHalf` | 1 | Launches each man has a half. A coach call that lapses before it runs is not spent. |
| `specials.sheetMax` | 3 | Most specials a team sheet takes into a match: highest trait level first, then catalogue order, then sheet order. The Lineup's list uses `SHEET_SPECIALS_MAX` in `src/data/specials.ts`, which a test keeps equal to this. |
| `specials.selfCallLast` | 0.25 | The share of a half, from its end, in which a man the coach has not called calls it himself by rule. Golden point always counts as late. |
| `specials.ai.on` | 1 | 0 stops the rule calling specials for a side whose coach is not holding them (rivals, skipped play), so only a coach's call runs one. |

#### Flat chat (#1581)

The Jets special, on Jets II or III, from any shirt. Callable with the ball on
tackles 1 to 4 (in nines, anything but the last) while he is on, fit, not in a
tackle, not busy and not in the ruck (the man playing the ball or the dummy-half).
A coach's call waits for the next play-the-ball where he is ready, and fires there
before the dummy-half moves it: his tank fills to his legs at once and a blown tank
clears (`refillTank`, `gas.ts`). It takes the set's play. On that play the dummy-half's
pass goes to him, wherever he stands, as a called Grubber finds the kicker (`find`;
no dart roll). His contacts for the rest of the set bust more often, on each contest's
own roll, by tier (Leon, 17 Dec 2026): Jets II on the first, Jets III on every one
(`rare` / `gold`). Jets' own bigger tank (`gas.jetsTank`) also grows with the level. No
new dice. A pass to him that he can no longer take at the release (busy, down, or level
with the ball) becomes the dummy-half's carry, as a called kick's does: never a second draw.

| Knob | Default | Meaning |
|---|---|---|
| `specials.flatChat.drain` | 0.5 | His sprint drains the tank at this × the usual rate until the set ends (a new set, half-time or full time). 0.5 is double sprint time. Also in §10a. |
| `specials.flatChat.edge` | 2 | The next play (until the next tackle) adds this to every receiver's pick on his side of the passer, by his live `y` against the passer's, as Shift's `calls.shift.sidePrefer` (2) does. The play also takes Shift's widening (`calls.shift.width`, `.cutOut`, `.edges`) when no coach's play call is in force. |
| `specials.flatChat.carryM` | 20 m | Came off: this many metres on one carry of his, measured from where he caught it. His line break or his try also count. A break or long carry is settled when that carry ends ("Flat chat: gone, 42 m", his best carry's metres); anything else is settled at the end of the set as "no room". |
| `specials.flatChat.find` | 1 | 1: on his Flat chat's play the dummy-half's pass goes to him (`flatChatTarget`, `live/setPlays.ts`; `chooseRuck`, `live/restarts.ts`) while he is free and behind the ball, with no dart roll, as a called Grubber or 40/20 finds the kicker. 0: only his edge (`edge`), as first built. Added after the first version came off on 2% of calls; with it alone, 6%. |
| `specials.flatChat.rare.broken` | 0.8 | Jets II (Rare): added to the bust odds (`mods.broken`, `resolveContest`) on each of his first `rare.contacts` contacts in the set while Flat chat runs, as a set play's last man gets `bonus.broken` (`flatChatLift`, `live/contact.ts`). The contest's own roll; no new dice. The same lift as Gold, so the tiers differ only in reach. 27% came off and 63.5% won (called) at these values. |
| `specials.flatChat.rare.contacts` | 1 | Jets II: how many of his contacts in the set get `rare.broken`. 1 is his first only (Leon, 17 Dec 2026). The first-contact sweep: `broken` 0.15 / 0.3 / 0.5 / 1.0 came off on 12 / 16 / 21 / 29%. |
| `specials.flatChat.gold.broken` | 0.8 | Jets III (Gold): as `rare.broken`, on his first `gold.contacts` contacts. The lowest value that put the every-contact sweep in 40 to 60% (41.8% on the Jets II row it was swept on). |
| `specials.flatChat.gold.contacts` | 9 | Jets III: 9 is more than a set holds, so every contact. 42% came off and 78.2% won (called). |
| `specials.flatChat.openM` | 12 m | The rule (`pickAutoSpecial`) calls it at a play-the-ball when nobody is goal-side of him within this many metres, or his side has the overlap on his side of the ruck (`overlapSide` from the dummy-half). |

#### The big one (#1582)

The Big Boot special, on Big Boot II or III, from any shirt. Callable with the ball
from tackle 4 (`calls.lastFrom` tackles made, as 40/20) until the kick is struck,
while he is on, fit and the ball has not gone past him. A coach's call waits for the
last play-the-ball and fires there (or at once if it is already the last play and he
has the ball). The last-tackle kick is his: the dummy-half's pass finds him with no
rotation or dart roll, as a called Grubber or 40/20 finds the kicker (`bigOneKicker`,
`chooseRuck`), and the last-play choice is always a kick for him (`callLastPlay` keeps
its roll). His Big Boot counts `boot` times for that kick (`bootMult(traits, times)`,
`planKick`), and the 40/20 reach reads the same doubled boot (`lastKickBoot`,
`fortyTwentyReach`). It does not take the set's coach call, so a 40/20 call goes with
it. No new dice: a pass to him he can no longer take becomes the dummy-half's kick.

| Knob | Default | Meaning |
|---|---|---|
| `specials.bigOne.rare.boot` | 2 | Big Boot II (Rare): his Big Boot trait multiplier on the big one's kick is × this (II 1.6 → 3.2 on the kick weight's Big Boot term). Also widens a 40/20 call's reach. Coach-called against a flat side, with Leon's 18 Dec 2026 rules (calls inside 40 m refused, and a called one dropped and handed back if the last play-the-ball is inside 40 m): 63.0% of firings came off, 16.5% of calls, 51.2% won (50.2% with specials off). Before those rules: 36% of firings, 21% of calls, 53.2% won. |
| `specials.bigOne.gold.boot` | 2 | Big Boot III (Gold): as `rare.boot` (III 2.2 → 4.4). The tiers differ through the trait level. With the same 18 Dec 2026 rules, coach-called: 72.3% of firings, 18.8% of calls, 50.7% won (51.5% off). Before those rules: 38% of firings, 23% of calls, 57.8% won. Raising it barely moves the rate: most misses are short attacking kicks (#1582). |
| `specials.bigOne.touchInsideM` | 20 m | Came off: the kick finds touch with its touch point inside the defending 20 (their 20 m line). A 40/20, a regather (his side keeps it), and a drop-out won also count. |
| `specials.bigOne.gainM` | 45 m | Came off: the kick's settled ball (caught, dead or grounded) is this many metres downfield of where he struck it. Out on the full or short of this: "their ball". |
| `specials.bigOne.ruleFromM` | 40 m | The rule (`pickAutoSpecial`) calls it on the last tackle only this far from their line or further, so the rule does not spend it on a short kick a grubber or bomb would take. Since Leon's decision of 18 Dec 2026 the coach can't call it closer in than this either (the tray says "from 40 m out"), and since 9:49pm AEST the same day a called one that reaches the last play-the-ball inside 40 m is dropped and handed back, unspent. Coach-called with both: 63.0% of firings at II, 72.3% at III (with the refusal only: 42.7% and 47.6%). |

#### Line him up (#1582)

The Hitman special, on Hitman II or III, from any shirt; the first defending special.
It replaced Pick his pocket (Pickpocket) on Leon's decision, 18 Dec 2026. Callable while
defending (or before their set, at a turnover or a kick), never with the ball. A call
arms it; it fires at the start of their next set (at once if their set is at tackle 0)
and runs to the end of the half, or until he goes off. It does not take a coach call.
One live run a side at a time (a design choice, kept): while his call is waiting or his
run is live, another Hitman can't be called (his tile says "one at a time", and the live
man's says "called"; #1661). Once it has come off it is cleared, so another Hitman on
the sheet may be called or fired by the rule. Nothing fires or arms at the break, by either path
(`endHalf`, then the same tick's `expireCalls`).
While it runs and has not come off, on a square tackle where he is the tackler, his
Hitman big-hit bonus (`traits.hitman` 0.12 × his level's `LEVEL_MULT`) is added again
× (`hit` − 1) (`lineHimUpBonus`, `live/contact.ts`). The contest's own roll; no new dice.
Came off: a big hit of his, including one that knocks the ball loose or bundles the
carrier into touch; the lift stops then. Otherwise the verdict settles at the break
(half-time, full time, golden point) as "no big hit".

| Knob | Default | Meaning |
|---|---|---|
| `specials.lineHimUp.rare.hit` | 2 | Hitman II (Rare): his Hitman big-hit bonus on his own square tackles × this, to the end of the half (Leon, 18 Dec 2026). Against a flat side it comes off on 57.1% of firings for a Hitman II prop and 63.2% for a Hitman II hooker, coach-called or rule-timed. |
| `specials.lineHimUp.gold.hit` | 2 | Hitman III (Gold): as `rare.hit`. Leon, 19 Dec 2026: Gold lifts as much as Rare (it was 1.1); it runs over the 60% top, and that is accepted. Against a flat side it comes off on 64.7% of firings for a Hitman III prop and 71.3% for a Hitman III hooker, coach-called or rule-timed (the ×2 row of the sweep in run 20261218-124204-specials). Swept 1 / 1.1 / 1.25 / 1.5 / 2: prop 49.1 / 51.4 / 54.1 / 57.6 / 64.7%, hooker 57.7 / 59.7 / 61.0 / 64.7 / 71.3% (specials.md). |


## Defensive retreat correction (#625, draft)

The legal retreat distance remains 10m. At tackle completion the current ruck
records a fixed legal line, clamped to the defending goal line. Non-markers must
physically reach it before committing, reading a pass, joining contact, gathering
a loose ball or charging down a field goal. Reaching it grants eligibility for
that ruck; the moving tactical `lineX` stays unchanged. A pending player targets
one `BODY_RADIUS` beyond the line so arrival tolerance does not strand him short;
he may sprint using the existing gas rules. There are no new tuning knobs or dice.

Two available standing markers are exempt. A handover chooses the new defence’s
markers before release, excluding the grounded carrier, and retains the new
defence’s retreat history across the heel. Bin returns/substitutions invalidate
the replaced player’s eligibility. Possession changes and restarts clear the old
ruck obligation, including a launched territorial kick (the receiving side becomes
the attack). Normal tactical positioning, kick distances and fatigue costs remain
as configured. This correction is held for Leon’s play-test before merge.

## Short-match comparison (#513, draft)

`npm run build:match-preview -- <output-directory>` builds three separate bundles
and a comparison page. Build flag `NRL_MATCH_PREVIEW_LENGTH=100|80|60` selects the
physical length and 2.5-minute clock halves before modules/Workers initialise.
Omitting it uses the normal application: 2:30 halves and a 60m default (Leon,
10 Dec 2026: 60m is the default, with the marked lines scaled; it was 80m from 7 Dec and
100m before), with field choices under Experiments. Unsupported values fail the diagnostic build.
These fixed-field artifacts are for diagnostics; publish a normal build for
the runtime selector.

| Setting | Preview value | Meaning |
|---|---|---|
| Field length | 100 / 80 / 60m | Try line to try line; width stays 68m and in-goals stay 10m. |
| Half length | 2.5 clock minutes | Viewing target is 2–2.5 actual minutes at ×1 per half; measured separately. |
| Field projection | 0.24 longitudinal tiles/metre, width 18 tiles | Keep players/metre sizes and 10m markings consistent; normal legacy in-goal art stays unchanged. |
| Kick-off receiving anchor | min(28m, halfway −10m −6m) from own line | Keep the existing 6m nudge and role depths, with every receiver at least 10m on its side of halfway; the 100m formation is unchanged. |
| 40/20 availability | On at every length (10 Dec 2026) | Was off in the 60m prototype, where the unscaled own-40 and opposing-20 met. The marked lines now scale with the field (`lineM`), so on 60m the 40 is 24m and the 20 is 12m from the try line. Called and automatic kicks agree. Ordinary kicks remain unchanged. |
| Neutral fixture | Rating 60 in every stat, seed 1, four reserves, no traits | Identical starting teams in each bundle; balanced attack/slide defence and standard rotation. |

The preview lab uses career smart pace and key-moment caps at the selected ×1,
and records viewed milliseconds per half, excluding pause and half-time. It drops
the lab’s additional slow-motion beat so it does not add a second pacing layer.
Changing speed/stepping/seeking or hiding the tab invalidates comparison timing;
hiding or rotating upright also pauses. Restart clears queued coach calls and resets
the timer. Viewing time uses elapsed wall time, independently of Phaser’s
smoothed frame delta.
Normal lab playback is unchanged. Fatigue, sprint gas, substitutions and ordinary
kick distances have not been compressed with the match: these are play-test
limitations to compare rather than hidden balance tuning. PWA registration and
cache generation are disabled for the three separate preview bundles.


## 13 November revision: default short halves and runtime fields

Normal AU/UK Nines matches now use two 2.5-minute clock halves, on a 100m field
unless changed in Experiments. **Leon, 7 Dec 2026: 80m is the default** field
(`DEFAULT_FIELD_LENGTH`, `src/labs/fieldLength.ts`); 100m and 60m are the
Experiments choices. **Leon, 10 Dec 2026: 60m is the default**, for more scoring, with
the marked lines scaled to it (`lineM`, §1) so the 40/20 is on; 100m and 80m are the
Experiments choices. No knob in this reference changed with it. This supersedes the earlier separate-build-only
proposal. [PR #678](https://github.com/ch-leon/nrl-sim/pull/678) remains draft.
[Implementation contract](513-short-halves-field-experiment.md) records the
user’s request and the separate career-balance pass required before merge.

| Setting | Current value | Meaning |
|---|---|---|
| `rules.halfMinutes` | 2.5 | Normal clock default, including workers and the Guide. |
| Experiments field length | 60m default (10 Dec 2026; 80m from 7 Dec, 100m before); 100m/80m optional | Under browser-local Labs settings, never a career rule. Apply saves/readbacks/reloads between matches; live, parked, resumable and advancing states refuse changes. |
| Worker field | Validated suffix on existing match/art worker names | Freezes the same field for skip, background, replay and stadium painting before imports initialise. |
| Match identity | Revision4, includes physical field length | A different field or historical engine cannot silently replay old inputs. |
| Cheap-score calibration | Reference seven-minute half; multiply raw score by `rules.halfMinutes / 7` before rounding | Preserve the same two draws and strength inputs while keeping rival fast-sim totals on the shorter clock’s scale. At100m this is duration scaling, not an added field multiplier. |

The existing fatigue, gas, coach-call, sin-bin and golden-point windows are not
retuned by the field selector. The marked lines, the 40/20 and the 20 m restart scale with
the field (`lineM`, 10 Dec 2026; before that the 40/20 was off at 60m); ordinary kick
distances stay in metres. Legacy `build:match-preview` bundles remain fixed-field
diagnostic artifacts; the hosted candidate is the normal single application,
with no compile-time field override.

The balance harness normalises stretch counts to `MATCH_MINUTES`, which is now 5
by default. Explicit historical 7-minute mechanics fixtures remain 14-minute
experiments and must declare their units. Previous 14-minute reports in this
reference remain historical measurements. Live-match neutral 40-seed combined
points were 10.15/12.825/17.675 at 100m/80m/60m; those live-sim measurements do not
establish full-career economic or progression equivalence.

## Ordinary attacking structures (#649, first slice)

`src/match/league/attackingShapes.ts`, registered as `shapes.*`. Default on for
review. One seeded choice during actual tackle contact, transferred without a
redraw to its ordinary ruck and retained through the pass/carry; standalone PTBs
choose at the ruck. All packet members must be on the field, free, not interchanging
and within the setup reach. The nearest feasible half links the compact forward
triangle; `busyUntil` remains a pass-only restriction and does not lock movement.
Inputs/scripted sheets retain priority. The initial slice added no decoy,
back-door pass or carrier-line contest; the later back-door packet and bounded
lead read are described below. Off draws nothing and retains
main f465021's simulation; enabled preparation changes movement/RNG timing, so
match recovery engine revision is 6. Browser and standard-harness sign-off remain
required; baseline target misses are not changes caused by this slice.

| Knob | Default | Meaning |
|---|---:|---|
| `shapes.on` | 1 | 0 retains the previous simulation exactly; 1 enables ordinary structures. |
| `shapes.weights.grind.{spread,pod,edge}` | 2 / 5 / 1 | Tight favours the short forward packet. |
| `shapes.weights.balanced.{spread,pod,edge}` | 3 / 3 / 2 | Balanced mix before situation/availability weights. |
| `shapes.weights.expansive.{spread,pod,edge}` | 2 / 1 / 5 | Expansive favours its same-edge half/link/wing. |
| `shapes.weights.kick-chase.{spread,pod,edge}` | 4 / 3 / 1 | More fan/depth while preserving kick priorities. |
| `shapes.weights.all-out.{spread,pod,edge}` | 2 / 3 / 4 | More edge and short-packet options. |
| `shapes.earlyTackle` / `.earlyPod` | 2 / 1.8 | Through this upcoming tackle, multiply pod weight. |
| `shapes.lateTackle` / `.lateEdge` | 3 / 1.5 | From this tackle, multiply edge weight. |
| `shapes.deepM` / `.deepPod` | 60 / 1.4 | At least these metres to line, multiply pod weight. |
| `shapes.redM` / `.redEdge` | 25 / 1.3 | Inside this distance, multiply edge weight. |
| `shapes.marginM` / `.edgeRoomM` | 1.5 / 18 m | Touch margin; minimum near-edge room plus margin before an edge can be selected. |
| `shapes.setupReachM` / `.contactReachM` | 7 / 12 m | Maximum actual packet-member travel at standalone PTB / earlier contact setup. |
| `shapes.pod.propDepth` / `.propWidth` | 3.5 / −3 m | Prop behind the ball, on the opposite side of the pod's selected half. |
| `shapes.pod.rowDepth` / `.rowWidth` | 4.5 / 4 m | Second-row behind and beside the ball. |
| `shapes.pod.linkDepth` / `.linkWidth` | 7 / 2 m | Nearest feasible half deeper behind the two forwards; normal receiver eligibility still applies. |
| `shapes.edge.halfDepth` / `.halfWidth` | 4 / 6 m | First half in the short ordered edge chain. |
| `shapes.edge.linkDepth` / `.linkWidth` | 5.5 / 12 m | Same-edge centre (left) / second-row (right). |
| `shapes.edge.wingDepth` / `.wingWidth` | 7 / 18 m | Same-edge winger, keeping the opposite winger's existing fan. |

Depth is measured behind the real ball/receiver anchor. The existing DH run-on
advance uses the authored depth and retains its 3 m minimum. Lateral fitting
preserves packet lane order near touch; a centre-field tie alternates by tackle
and attack direction, independent of the weighted roll. Spread retains existing
support priority. Snapshot/target reads never choose or consume dice.

### Open-side shifts through hands

On a wide mark before the final two tackles, a feasible open-side line can use
the ordinary shape draw. The same setup reach caps apply to every link. With
the knob on, recovery engine revision is 24. With it off, the shape draw and
the last-tackle receiver are the preceding ones, and no extra roll is taken.

| Knob | Default | Meaning |
|---|---:|---|
| `shapes.openSide.on` | 1 | 0 restores the preceding shapes and last-tackle receiver choice. |
| `shapes.openSide.chance.{grind,balanced,expansive,kick-chase,all-out}` | .15 / .45 / .65 / .20 / .55 | Chance to prepare the shift when a reachable line is available. |
| `shapes.openSide.imbalanceM` | 12 m | How far toward either touchline the ball must be for an open-side read. |
| `shapes.openSide.spacingM` | 10.5 m | Maximum spacing of the authored support lanes. Real passes use the normal 12 m window. |
| `shapes.openSide.depthM` / `.stackM` | 3.25 / 1.25 m | Depth for the next receiver, plus extra depth per following link. |
| `shapes.openSide.ownLineM` | 16 m | Own-line margin for setting a long shift. |
| `shapes.openSide.handsTicks` / `.waitTicks` | 5 / 13 ticks | Earliest release after a catch, and maximum time to find the next link. |
| `shapes.openSide.pressureM` | 1.8 m | A committed defender this close to the passer stops the move. The receiver uses the normal catch pressure distance. |
| `shapes.openSide.lastMinWidthM` / `.lastCoverEdgeM` | 6 / 3 m | Minimum width for the open-side receiver on an already-chosen last-tackle pass, and the greatest cover advantage to concede to the blind side. |

### Back-door packet and supporting runs (#649)

The existing three weights above are unchanged. One additional kind uses the
same ordinary shape draw, with no extra receiver, completion or contest roll.
All three exact participants must pass the existing reach/availability gates;
no packet is assembled by teleporting a player. The half/lead/fullback hold a
lateral origin captured at choice time. Ordinary carrier, actual receiver,
retreat and explicit coach/script priorities win. The packet landed at engine
revision 7. The lead read below landed at engine revision 8. The centre shoulder
read further down moves live-match recovery to engine revision 9.

| Knob | Default | Meaning |
|---|---:|---|
| `shapes.backDoor.on` | 1 | 0 restores the preceding spread/pod/edge simulation and RNG exactly. |
| `shapes.weights.{grind,balanced,expansive,kick-chase,all-out}.back-door` | 1 / 1 / 2 / 0 / 1 | Additional relative weight when the compact packet is feasible; no old weight changes. |
| `shapes.backDoor.callerDepth` / `.callerWidth` | 4 / 6 m | Half behind the setup anchor and toward his own side of it. |
| `shapes.backDoor.leadDepth` / `.leadWidth` | 3 / 8 m | Forward outside the half's lane during setup. |
| `shapes.backDoor.supportDepth` / `.supportWidth` | 6 / 0 m | Fullback behind the setup anchor, inside the half. |
| `shapes.backDoor.leadAheadM` | 3 m | Lead's target ahead of the half from the heel. The target follows the first pass and half's run, then holds at second launch through the catch. |
| `shapes.backDoor.trailDepthM` | 2 m | Fullback's running target behind the half before the pass. The actual positions determine ordinary passing eligibility. |
| `shapes.backDoor.leadClearM` | 0.5 m | Real lead must be this far ahead of the backwards pass corridor for the half's pass to keep the back-door option; otherwise it ends. |
| `shapes.backDoor.sweepWidthM` | 15 m | Fullback's lateral running target relative to the setup origin, toward the packet's edge. On a marked pass he runs through the actual landing point by `live.runOnM` along his existing heading. |
| `shapes.backDoor.sweepLeadTicks` | 5 ticks | How early the fullback starts his wide run before the tackled carrier begins to play the ball. |

The actual first DH recipient remains the existing commitment. A different
recipient abandons this option, and the later pass remains an ordinary weighted
choice with its usual handling/interception risk; the option promises no catch
or successful outcome.

### Back-door lead read (#649)

During a valid back-door play, the nearest eligible free line defender within the
read radius checks toward the actual lead runner. He aims to hold his current depth
and step across toward the lead. The read ends after its duration or
when its eligibility conditions stop holding, and the same packet cannot select a
replacement reader. This changes positioning only; it adds no pass, catch or
carrier-line contest roll. `shapes.leadDecoy.on:0` keeps the revision 7 line.
Recovery engine revision 8 includes the read.

| Knob | Default | Meaning |
|---|---:|---|
| `shapes.leadDecoy.on` | 1 | 1 enables the bounded lead read; 0 leaves normal line targets. |
| `shapes.leadDecoy.reachM` | 8 m | Maximum lead-to-defender distance to begin or maintain the read. |
| `shapes.leadDecoy.shadeM` | 2 m | Maximum lateral target offset toward the lead per update; the defender holds his current depth. |
| `shapes.leadDecoy.readTicks` | 8 ticks | Maximum duration of the read before normal line targeting resumes. |

## Centre carries out wide (#649)

Defaults for the catch-time read in `src/match/league/live/centreCarry.ts`
are in `src/match/league/live/knobs.ts`. The read uses the closest eligible
defender by distance within the forward and lateral window. The projection
divides the forward gap by closing speed (floored at 1 m/s) and caps the
resulting time. Each defender in reach of the run projects using his own
closing time. This changes the run target and uses no extra random draw.
`live.centreShoulderTicks:0` keeps the previous carry. Recovery engine
revision 9 includes the read. Ported from [draft PR #755](https://github.com/ch-leon/nrl-sim/pull/755).

| Knob | Default | Meaning |
|---|---:|---|
| `live.centreShoulderTicks` | 18 ticks (0.9 s) | Maximum time from catch to use the target. Zero disables the read. |
| `live.centreEdgeM` / `live.centreTouchM` | 22 / 3 m | Catch must be 3–22 m from the nearer touchline. The target also keeps the 3 m margin. |
| `live.centreReadNearM` / `live.centreReadM` | 2.6 / 12 m | Minimum and maximum forward gap to the defender at the catch. |
| `live.centreReadWidthM` | 6 m | Maximum lateral gap to the defender at the catch. |
| `live.centreReadS` | 0.65 s | Maximum time to project a defender's movement. |
| `live.centreSlideMps` | 1.5 m/s | Minimum outward defender speed for the inside cut. |
| `live.centreOffsetM` | 0.6 m | Inside cut needs the defender projected at least this far outside. Outside run needs him at least this far inside both now and at the projected meeting point. |
| `live.centreClearanceM` | 1.7 m | Minimum lateral room at each projected defender along the run, including defenders up to this distance beyond the target. |
| `live.centreDriftM` | 3.2 m | Infield shift on the inside cut. The outside run adds only the width needed to clear the projected defender by the clearance plus half a body radius. |

## Roguelite Decrees (#1294, #1299)

Initial values from #1294 and #1299, adopted 12 December 2026 for eligible new Roguelite
careers. `STRATEGY` in `src/data/rogueliteDecrees.ts` affects the resolved Nines
sheet only. Positive changes spend the remaining `CARD_WEEK.SHEET_BONUS_CAP`
(eight per player) in printed order after levelled plays and existing buffs.
Costs grant no extra room. Sheet stats stay in 1–100. The shared match engine
and permanent player stats are unchanged.

| Rule | Trigger at kick-off | Change |
|---|---|---|
| Entertaining Footy | Expansive and Playmaker at halfback | Starting centres and wingers get +3 handling and −1 strength. |
| Youth Revolution | Three or more starters aged 21 or under | Each qualifying starter gets +2 Footy IQ. |
| Super Sub | The nominated player is on the bench | Only he gets +5 speed and +3 strength. |
| One Last Dance | The nominated player aged 30+ starts | +4 stamina and +2 Footy IQ. Add 5 weekly fatigue when that played start is committed. |
| Kick and Chase | Kick-chase with Big Boot at halfback or five-eighth | +3 kicking for one half (halfback first), +2 speed for each starting winger. |
| Lock the Gates | Compressed | +3 strength at hooker, prop and second-row. Starting wingers lose 2 speed. |
| Fresh Legs | Promote a used substitute from the last played League fixture | +3 stamina per promoted starter in the next played League fixture. Cup fixtures, byes and forfeits preserve the last appearance record. |
| Hold the Line | Slide with Last Line at fullback | +3 Footy IQ and −1 strength at fullback and centre. |

The Decree draw checks the available personnel. The coach can change the
formation and tactics afterwards. Nominations use player IDs and last to
season close even if the nominee leaves. See `tests/systems/rogueliteDecrees.test.ts`
and `tests/systems/rogueliteTactics.test.ts`.

## Roguelite preparations (#1302)

Initial values adopted 12 December 2026. `PREPARATION` in
`src/data/roguelitePreparations.ts` supplies six common Matchday cards
(weight 3 each). They enter ordinary match picks in eligible careers.
One can wait for a playable match this season. Cancel before kick-off to
put it back into a free hand slot. Only a completed game records a play.

| Card | Named players and conditions | One-game effect |
|---|---|---|
| Chase Squad | Both starting wingers | +4 speed each and 5 extra weekly fatigue after each played start. |
| Heavy Rotation | Starting prop and at least two of the original subs still on the bench | −2 stamina to the prop and +3 stamina to each remaining named sub. |
| Safe Hands | Starting fullback | +5 handling and −3 speed. |
| Pin Them Back | Coach's assigned goal-kicker in the starting side | +5 kicking and −2 handling. |
| Slide Together | Starting wingers and centre in Slide | +3 Footy IQ and −2 strength each. |
| Short-Side Session | Starting halfback and hooker with Short-side raid owned and equipped | +3 Footy IQ and −2 stamina each. The call and execution rules still apply. |

The preview and final check share the same stat limits. Ordinary boosters keep
their own gains. Preparations use what remains of the eight-point budget
after Decrees, buffs and levelled plays. A walkover, failed prerequisite or
fully capped exchange costs nothing and leaves the preparation waiting.
The frozen kick-off sheet carries the applied card through a restart.
See `tests/systems/roguelitePreparations.test.ts`.

## Card week one-match boosters (#874)

| Value | Default | Meaning |
|---|---:|---|
| `CARD_BOOSTER.GAIN` (`src/data/cards.ts`) | 10 / 15 / 20 | Level I / II / III gain to one stat on the selected player's saved team-sheet entry, up to the stat maximum. |
| `balanceFixture.wingerSpeed` | 0 | Harness-only speed gain on the first starting winger on the written home sheet. The game uses the played card's level. |

## Morale in the match

A happy player has surer hands and a sharper head; a cranky one drops it and gets caught
ball-watching. Each man's own morale at kick-off moves his Handling and Footy IQ, starters
and bench, by up to `morale.swing` at 0 and 100. Morale 50 changes nothing. Speed, Strength,
Stamina and Kicking never move. There is no new rule and no dice: the sim already reads those
two stats for knock-ons, spilt kicks, ball lost in contact, dummies, intercepts and
ball-watching.

Until this change morale moved only the team sheet's attack and defence totals (`sheets.ts`),
which the live sim never reads, so a squad at morale 1 and one at 100 played the same match on
the same seed (12 of 12). The totals are now ability alone, so a loss on low morale no longer
tells the coach to find a strike player; it says heads weren't in it (`lossReasons.ts`).

It is applied **after** the rating spread (§19), like the difficulty's edge: the spread keeps a
fifth of the gap between two sides' averages and would all but cancel a whole squad's mood.
`playerMatchSheet` writes `morale` beside each man's stats, which stay as they are, so Lineup,
style fit, set plays, the captain and the rival's read of the nine are unchanged. Rival players
sit at 50. **Card Week leaves morale out**, because its cards were balanced without it.
Engine revision 49 → 50.

The prologue's Grand Final reads it too (`src/prologue/week.ts`): going on the radio puts the
Reapers at 57, and without that choice they stay at 50 and play as before.

| Knob | File | Value | Effect |
|---|---|---|---|
| `morale.swing` | `src/data/morale.ts` | 0.15 | Share of Handling and Footy IQ gained at morale 100 and lost at 0. At 70, a 60 plays as 64; at 30, as 56. 0 turns it off. |

**Target (Leon, 22 December 2026):** a happy squad (70) wins about 3 or 4 more matches in 100
than a neutral one. 1200 matches a row, both ways round, ±1.4 on each win rate; the tracked
side's win rate, a draw not a win:

| Swing | Morale 30 | 50 | 70 | 90 |
|---|---:|---:|---:|---:|
| 0.1, flat 60 v 60 | 45.6% | 47.2% | 49.3% | 53.4% |
| **0.15**, flat 60 v 60 (fresh seeds) | 42.2% | 47.2% | 52.2% | 55.8% |
| 0.2, flat 60 v 60 | 40.8% | 47.2% | 53.4% | 57.2% |
| **0.15**, a new career's squad v a level rival | 44.6% | 50.2% | 52.2% | not run |
| **0.15 with dummy-half cover (#1762)**, flat 60 v 60 | 43.9% | 47.7% | 48.3% | 54.5% |
| **0.15 with dummy-half cover (#1762)**, career squad v a level rival | 42.1% | 46.2% | 52.0% | not run |

**The last two rows are the match as it ships.** The others were played before dummy-half cover
merged. In the shipped match 20 points of morale are worth about 3.6 wins in 100, the average of
the four steps from 50 (flat −3.8 and +0.6, career −4.1 and +5.8). One step is only good to about
±2, so 0.15 stays.

Before dummy-half cover, at 0.15 a career squad loses 5.6 points at 30 and gains 2.0 at 70, about 3.8 either way. On the
flat sides at 70 the difference is in tries (2.4 v 2.2 a match) more than errors (2.0 v 2.1).
Sizing seeds 1 to 600, fresh seeds 5001 to 5600, on 22 December 2026; the dummy-half cover rows
are seeds 5001 to 5600 on 23 December. `balance/plans/morale.json`
reruns every row.

**Watch for:** a new squad starts at morale 55 to 85, so a career opens with a small lift that
fades as morale drifts to 50, and winning feeds morale (+4 a win, a fifth of the way back to 50
each week). A long winning run settles near 68, or near 90 with a level III Canteen and Coach's
Office.

**Over whole careers**, before dummy-half cover (`npm run soak -- --managed-only --difficulties normal --seasons 3 --seeds 10`,
with and without `--tune morale.swing=0`, 720 matches each): the club won 61.5% with morale on and
61.9% with it off, ±2.6 on the difference. By season, on v off: 61.7% v 57.5%, 62.5% v 70.8%,
60.4% v 57.5%. No sign of winning feeding on itself; an edge of a point or two would not show here.

Watch it in the lab: `#lab?hmor=30&amor=70`, or the mood pickers. Tests:
`tests/match/league/morale.test.ts`, `tests/systems/lossReasons.test.ts`.

## Ball-watching (#1203)

A low footy IQ or tired line defender can be caught watching the ball when it goes
to his man (BAK-208 §5.2, spec `docs/specs/1203-ball-watching.md`). The knobs are
in `src/match/league/lapse.ts`; the sim's side is `rollLapse` / `lapseRun` /
`watchLapse` in `src/match/league/live/base.ts` (rolled at the catch in
`live/kicks.ts`). Tests: `tests/match/league/lapse.test.ts`.

When an attacker catches an ordinary pass in open play (not a kick, an offload, a
set play or a manually steered carry), his marker is the free line defender ahead
of him nearest across the field, within `markM`: on the field, not locked, not on
cooldown, not still retreating, not the fullback, not a marker still held at the
ruck. No marker, or a chance of 0, draws nothing; a new lapse can only start when
none holds. His shortfall is
`clamp((iqSafe − footyIQ) / iqSpan + tired × tiredness, 0, 1)` and his chance
`min(1, chance × shortfall ^ curve)`; one draw, `roll < chance`. While it holds (the
scaled `ticks` from the catch) he comes up with the line as normal, but shaded toward
where the pass came from (the passer's y at the catch) by the scaled `shadeM`,
never past it. The hole is where he stood at the catch. The line still counts him as
on his man, so nobody is sent across in his place: he stays in `committed()` and
takes one of its slots, but takes the drifted line target, not the intercept. He makes
no tackle until the lapse ends: `stepPlay` drops him from the tacklers (the step, the
contact and the contest's count), and he is left out of a lead read and a hold-up on
the line. The carrier's
target is the hole (`LOOKAHEAD_M` ahead, at the hole's y), sprinting, and he skips
the engaged pass/dummy decision, until he is level with the man; then the usual
carry chain resumes. It ends early when the carrier passes or loses the ball, at a
tackle or any stoppage, or when the man is locked or goes off. A carrier who gets
level with him within `channelM` of the hole catches him out (`lapse` event, detail
`caught`: BALL WATCHING!).

**On by default** (recovery engine revision 32). `lapse.on: 0` makes no draw and
changes nothing: with it off, the event stream matches the previous engine (revision
31), and `lapse.on:0` in the lab address plays the match without it. **Its own dice:** the draw comes from a second stream seeded
from the match seed (`LAPSE_SEED_MIX`), never the match's main stream, so a match
in which nobody lapses is the same match, tick for tick, as with it off.

The rating spread (§19) moves each side's stats toward the match average before
kick-off, so a footy IQ 30 side against a 60 side plays at about 42 (shortfall 0.7).

**Measured** (runs `20261210-090901-ball-watching`, 200 matches a row, and
`20261210-091918-ball-watching-confirm`, 1200 a row, on the `balance-log` branch; two
2.5-minute halves on the 60 m field with chasing late on; `*` = beyond luck). Off
against `lapse.chance` 0.35:

| Matchup | Line breaks | Tries | Points | Lapses | BALL WATCHING! |
|---|---:|---:|---:|---:|---:|
| footy IQ 30 v footy IQ 30 | 7.1 → 8.2* | 3.5 → 4.5* | 18.6 → 23.7* | 23.6 | 11.8 |
| average v footy IQ 30 line (plays at about 42) | 6.8 → 6.9 | 3.4 → 3.5 | 18.0 → 18.5 | 10.4 | 4.4 |
| even 60 v 60 | 6.2 → 6.3 | 3.0 → 3.1 | 16.2 → 16.4 | 1.8 | 0.4 |
| average v footy IQ 80 line | 5.9 → 5.9 | 2.7 → 2.7 | 14.3 → 14.3 | 0.0 | 0 |
| Normal: player v rival | 3.5 → 3.5 | 2.6 → 2.5 | 14.3 → 13.5 | 4.1 | 1.2 |

Over 1200 matches a row the 70 side beats the 50 side 62.9% off and 64.7% on, and
even sides and the Normal player's win rate stay inside luck. The Hard player's win
rate goes 46.7% to 43.9%: inside luck, but it was 2 to 3 points lower in each of
three runs, so it is worth watching. 0.5 adds a third more lapses for 0.2 more
tries in the 30 v 30 row; 0.2 gives it 4.2 tries. The full tables, the 80 m runs
and the three earlier builds that did not work are in
`docs/specs/1203-ball-watching.md`.

| Knob | Default | Meaning |
|---|---:|---|
| `lapse.on` | 1 | 0 turns the mechanic off: no draw and no change (the previous engine, revision 31). `lapse.on:0` in the lab address plays the match without it. |
| `lapse.chance` | 0.35 | Chance at full shortfall when the ball goes to his man. The main strength knob. |
| `lapse.iqSafe` | 70 | Footy IQ at or above which a fresh defender never lapses. |
| `lapse.iqSpan` | 40 | Footy IQ points below `iqSafe` for full shortfall (so 30 is full). |
| `lapse.curve` | 2 | Power on the shortfall for the chance. Higher spares average IQ more (footy IQ 60 has 1/16 of footy IQ 30's chance at 2). |
| `lapse.tired` | 0.25 | Shortfall added on spent legs (a spent man reads like one 10 footy IQ lower). |
| `lapse.ticks` | 40 (2 s) | How long a full-shortfall man is caught, from the catch. |
| `lapse.sizeFloor` | 0.5 | Share of the full time and drift at the smallest shortfall. |
| `lapse.shadeM` | 4 m | How far a full-shortfall man drifts toward where the pass came from (never past it). |
| `lapse.channelM` | 4 m | Half-width of the hole (where he stood at the catch), for "caught". |
| `lapse.markM` | 6 m | How far across the field from the catcher his marker may stand. |

The balance report shows `lapses` (starts), `lapsesCaught`, `lapseBreaks` (the
attack's line break in the same play after a caught lapse, before the next
tackle, kick or stoppage) and `lapseTries` (a try in that play) once any row has a
lapse. They have no §7 band.
