# Basketball — match tuning reference

**Companion to** [`basketball-live-match.md`](basketball-live-match.md) (the design and its
starting numbers). This page is the *where*: every knob the basketball match sim has,
its current value, and what moving it does. It starts with slice M1 (issue #1) and
grows with each slice. Keep it in step with the code: when a number changes, change
its row, and the spec section it came from.

Every knob lives in one table, `HOOPS` in `src/match/hoops/knobs.ts`, and is registered
by name with the shared registry (`src/match/core/knobs.ts`): `checkHoops`,
`applyHoops` and `listHoops`. Percentages are written as the spec writes them (35 is
35%), distances in metres, times in seconds. `tests/match/hoops/knobs.test.ts` fails if
a knob is missing from this page or its value here is stale.

> **Watch it on and off.** The lab takes knob names in its address:
> `#hooplab?seed=11&knobs=shot.three:40,rebound.offence:30` plays that match with those
> values and keeps them across a restart. An unknown name is reported and nothing changes.

## Measured (M1, 17 December 2026)

Red v Blue, both rated 60, 20 seeds × 20 possessions (`tests/match/hoops/sim.test.ts`
prints these):

| Measure | M1 | Spec §12 band |
|---|---|---|
| Field goals made | 34.6% | 43–49% |
| Offensive rebounds, share of misses | 25.5% | 22–30% |
| Shot mix: rim / short + mid / three (corner included) | 12.5% / 25.4% / 61.8% | 30–40% / 20–30% / 30–40% |
| Seconds of sim per possession | about 10.7 | (no clock in M1) |

The make rate and the three-point share are outside the bands. M1 has no screens, cuts,
post-ups or fast breaks, which are where open looks and rim attempts come from (spec §5.4,
§5.5, §5.9, M2 and M4), so nearly every shot is taken against a defender within 2 m and
the offence's best option is usually a contested three. The spec's contest numbers are
unchanged; the bands are for M8 to hold. Three M1-only numbers were set while building, as
obvious mistakes rather than tuning: `defence.offBall` 1.8 → 3 (an off-ball defender at
1.8 m was inside the 2 m contest radius, so every catch was contested before the ball
arrived), `decide.firstLook` 0.5 → 0.15 (every close-out landed before the shot), and
`decide.drive` 0.45 → 1 (drives were too rare to produce any rim attempts).

## What M1 folds

The spec's contests are played with all their outcomes; where M1 does not have an
outcome yet, the sim shows the nearest one it has.

| Contest | Outcome M1 lacks | Shown as | Comes in |
|---|---|---|---|
| Drive (§5.2) | Stripped 6%, foul on the defender 7%, charge 2% | Contained (so contained is 68% at 60 v 60) | M2, M3 |
| Pass (§5.3) | Every failed pass: deflected, intercepted, thrown away | Tipped: the pass reaches its man `pass.tipDelay` late, and the feed says "tipped" | M2 |
| Shot at the rim (§5.1) | Blocked, fouled, and-one | Folded into make or miss as rolled | M3, M6 |
| Inbound and outlet passes | The pass contest | Always completed (no pressure in the back court in M1) | M2 |
| Shot clock | Running out | `decide.forceShot`: after that long in the half court the handler shoots, with the late-clock penalty | M2 |
| Tip-off | | Home inbounds from its own baseline | M2 |

## The stat baseline and the length of a lab match

| Knob | Value | Effect |
|---|---|---|
| `stat.baseline` | 60 | The stat every "± per point" is measured from: the spec's numbers are for two 60s. |
| `match.possessions` | 20 | The M1 lab match stops after this many possessions (ten a side). More gives longer watches and steadier rates. |

## Court (§2)

| Knob | Value | Effect |
|---|---|---|
| `court.length` | 28 | Court length, m. x runs along it; home attacks +x. |
| `court.width` | 15 | Court width, m. |
| `court.hoopIn` | 1.575 | Hoop centre in from the baseline, m. |
| `court.threeArc` | 6.75 | Three-point arc radius from the hoop, m. |
| `court.threeCorner` | 6.6 | The straight corner line's distance across from the hoop, m. Where it meets the arc sets the corner-three zone. |
| `court.keyWidth` | 4.9 | Key width (drawn). |
| `court.freeThrowLine` | 5.8 | Free-throw line from the baseline (drawn). |
| `court.rimHeight` | 3.05 | Rim height, m: where a shot's flight ends. |
| `court.centreCircle` | 1.8 | Centre circle radius (drawn). |
| `court.outside` | 1 | How far out of bounds a body may stand (the inbounder). |

## Shot zones (§5.1)

| Knob | Value | Effect |
|---|---|---|
| `zones.rim` | 1.5 | Inside this distance from the hoop is "at the rim". |
| `zones.short` | 4 | Inside this is short range; beyond it to the line is mid-range. |
| `zones.heave` | 9 | Beyond this is a heave. |

## Bodies

| Knob | Value | Effect |
|---|---|---|
| `move.slowest` | 5.5 | Top speed of a Speed-1 player, m/s. |
| `move.fastest` | 7.5 | Top speed of a Speed-100 player, m/s. |
| `move.accel` | 10 | Acceleration cap, m/s². Lower: slower first steps and close-outs. |
| `move.jog` | 0.55 | Fraction of top speed for spacing, inbounding and getting back. |
| `move.dribble` | 0.6 | Bringing the ball up, and a drive before it is decided. |
| `move.guard` | 0.85 | Defenders staying with their men and closing out. Higher: fewer open looks. |
| `move.drive` | 0.95 | A blow-by to the rim. |
| `move.crash` | 0.9 | Crashing the glass and chasing a loose ball. |
| `move.bodyRadius` | 0.8 | Two bodies closer than this are pushed apart. Also keeps markers apart on screen. |

## Lab sheets (§3)

| Knob | Value | Effect |
|---|---|---|
| `sheet.spread` | 8 | A shown stat is the side's rating ± up to this. |
| `sheet.hiddenLow` | 35 | Hidden stats are rolled from this … |
| `sheet.hiddenHigh` | 50 | … to this (open decision O7's recommendation). |
| `sheet.numberPool` | 55 | Shirt numbers are drawn from 1 to this. The away side never takes a number the home side wears, so all ten on court differ. |
| `heights.pg.low` | 178 | Point guard height band, cm (§3.1) … |
| `heights.pg.high` | 191 | … to this. |
| `heights.sg.low` | 185 | Shooting guard. |
| `heights.sg.high` | 198 | |
| `heights.sf.low` | 193 | Small forward. |
| `heights.sf.high` | 203 | |
| `heights.pf.low` | 198 | Power forward. |
| `heights.pf.high` | 208 | |
| `heights.c.low` | 203 | Centre. |
| `heights.c.high` | 216 | |
| `height.pointsPer5cm` | 4 | Each 5 cm of height edge in a contest is worth this many stat points (§3.2). |
| `height.reference` | 200 | The height a rebounder's height edge is counted from (it cancels between two men). |

## The shot (§5.1)

| Knob | Value | Effect |
|---|---|---|
| `shot.rim` | 62 | Open make %, at the rim, for a 60. |
| `shot.short` | 44 | Short range. |
| `shot.mid` | 40 | Mid-range. |
| `shot.three` | 35 | Three. |
| `shot.corner` | 37 | Corner three. |
| `shot.heave` | 12 | Heave. |
| `shot.perSkill` | 0.4 | Points of make % per point of Shooting (Finish at the rim) from 60; also the rate a contesting defender's height edge is taken at. |
| `shot.near` | 2 | A defender within this many m contests the shot … |
| `shot.nearPenalty` | 8 | … for −8. |
| `shot.tight` | 1 | Within this and set, he smothers it … |
| `shot.tightPenalty` | 16 | … for −16. |
| `shot.setSpeed` | 1.5 | A defender moving slower than this (m/s) is set. |
| `shot.catchBonus` | 3 | Catch and shoot (within `shot.catchWindow` of the catch, no drive). |
| `shot.dribblePenalty` | 3 | Off the dribble (a pull-up). A layup after a blow-by takes neither. |
| `shot.latePenalty` | 5 | Late in the clock (M1: the forced shot). |
| `shot.catchWindow` | 1.2 | Seconds after a catch that still count as catch and shoot. |
| `shot.floor` | 2 | No shot is below this make %. |
| `shot.ceiling` | 95 | No shot is above it. |
| `shot.gather` | 0.35 | Seconds from the decision to the release: a defender has this long to close out. |
| `shot.flightBase` | 0.55 | A shot's time in the air: this … |
| `shot.flightPerM` | 0.06 | … plus this per metre. |
| `shot.releaseLift` | 2.4 | Release height, m (drawn). |
| `shot.arcBase` | 0.8 | Arc above the straight line to the rim, m: this … |
| `shot.arcPerM` | 0.18 | … plus this per metre (drawn). |

## The drive (§5.2)

| Knob | Value | Effect |
|---|---|---|
| `drive.blowBy` | 22 | Blow-by share at 60 v 60, %. |
| `drive.contained` | 53 | Contained. |
| `drive.pullUp` | 10 | Pull-up jumper off the dribble. |
| `drive.stripped` | 6 | Stripped (M1 shows contained). |
| `drive.foul` | 7 | Foul on the defender (M1 shows contained). |
| `drive.charge` | 2 | Charge (M1 shows contained). |
| `drive.perPoint` | 0.5 | Points of blow-by share per point of Drive over Perimeter defence, taken from contained. |
| `drive.reveal` | 0.6 | Seconds from the first step to the outcome showing (and the feed line). |
| `drive.containedStep` | 1.5 | How far a contained drive gets, m. |
| `drive.stall` | 0.7 | The stall after a contained drive before the next look. |
| `drive.arrive` | 0.5 | A contained drive has stalled once this close to where it was going. |
| `drive.finishAt` | 1.4 | A blow-by finishes this close to the hoop … |
| `drive.finishBy` | 1.6 | … or after this long. |
| `drive.layupAt` | 0.9 | A blow-by heads for a point this far from the hoop. |
| `drive.helpAt` | 1.3 | A help defender steps up this far out from the hoop. |
| `drive.helpBase` | 60 | On a blow-by the nearest other defender leaves his man this often, % … |
| `drive.helpPerIq` | 0.5 | … plus this per point of his Hoops IQ from 60. |
| `drive.kickBase` | 55 | With help come, the driver kicks it out to the man left open this often, % … |
| `drive.kickPerPassing` | 0.5 | … plus this per point of Passing from 60. Otherwise he finishes through the help. |

## The pass (§5.3)

| Knob | Value | Effect |
|---|---|---|
| `pass.short` | 97 | Completion %, under `pass.shortM`. |
| `pass.medium` | 93 | Up to `pass.longM`. |
| `pass.long` | 85 | Over it. |
| `pass.shortM` | 5 | Short pass length, m. |
| `pass.longM` | 10 | Long pass length, m. |
| `pass.laneM` | 1 | A defender this close to the line of the pass (and away from both ends) is in the lane … |
| `pass.lanePenalty` | 8 | … for −8. |
| `pass.pressureM` | 1.2 | The passer's man this close pressures him … |
| `pass.pressurePenalty` | 5 | … for −5. |
| `pass.perPassing` | 0.2 | Points of completion per point of Passing from 60. |
| `pass.deflected` | 50 | A failed pass's split: deflected … |
| `pass.intercepted` | 35 | … intercepted … |
| `pass.thrownAway` | 15 | … thrown away. M1 shows all three as tipped. |
| `pass.speed` | 12 | Ball speed, m/s. |
| `pass.arc` | 0.5 | Arc of a pass, m (drawn). |
| `pass.tipDelay` | 0.5 | A tipped pass arrives this much later; it also loses the catch's timing. |

## The rebound (§5.6)

| Knob | Value | Effect |
|---|---|---|
| `rebound.offence` | 26 | Offence's share at even claims, %. |
| `rebound.perPoint` | 0.3 | Points of offence share per point of claim between the best man each side. |
| `rebound.perMetre` | 4 | A man's claim falls this much per metre from where the ball comes down. |
| `rebound.inside` | 5 | Inside position (nearer the hoop than his opposite number) adds this. |
| `rebound.falloff` | 6 | Within the winning side, a man's weight falls by e for each this many points behind the best claim. |
| `rebound.minShare` | 3 | The offence's share never falls below this, % … |
| `rebound.maxShare` | 85 | … or rises above this. |
| `rebound.caromBase` | 1 | A miss comes off this far past the rim, m … |
| `rebound.caromPerM` | 0.25 | … plus this per metre of shot (long shots miss long) … |
| `rebound.caromMax` | 5 | … at most this. |
| `rebound.caromSpread` | 50 | The carom's direction is spread up to this many degrees either side. |
| `rebound.caromTime` | 0.7 | Seconds from the rim to the floor. |
| `rebound.reach` | 1 | The winner gathers it within this reach of where it lands … |
| `rebound.gatherBy` | 1.5 | … or this long after it lands at most. |
| `rebound.boxOut` | 0.7 | A defender boxing out stands this far from his man, hoop side. |
| `rebound.crashAt` | 1.8 | Crashers head for a point this far from the hoop. |
| `rebound.inBounds` | 0.3 | A carom never lands nearer a line than this. |

## The ball handler's choice

Weights, not shares: each option's weight is its knob times what it is worth now, then
one roll. A shot is worth its make chance × points, to the power `decide.evPower`; a pass
is the best teammate's shot worth from where he stands, times the pass's completion.

| Knob | Value | Effect |
|---|---|---|
| `decide.firstLook` | 0.15 | Seconds after a catch before he decides: lower gives more catch-and-shoot looks before the close-out lands. |
| `decide.putBackLook` | 0.35 | After an offensive rebound. |
| `decide.shoot` | 1 | Weight on shooting. |
| `decide.pass` | 1 | Weight on passing. |
| `decide.drive` | 1 | Weight on driving (times Drive / 60). Higher: more rim attempts and pull-ups. |
| `decide.passesWanted` | 2 | Passes the offence wants before a shot … |
| `decide.early` | 0.35 | … before then, shooting's weight is scaled by this. |
| `decide.evPower` | 3 | How sharply a better shot is preferred. |
| `decide.driveFrom` | 4 | No drive from within this far of the hoop. |
| `decide.forceShot` | 10 | M1's stand-in for the shot clock: after this long in the half court he shoots, late. When no option has any weight he holds the ball and looks again until then. |

## Spots and defence

| Knob | Value | Effect |
|---|---|---|
| `spots.pg.depth` | 8.8 | The point guard's spot: metres in from the attacked baseline … |
| `spots.pg.across` | 0 | … and across from the middle (the top of the key). |
| `spots.sg.depth` | 6.4 | Shooting guard: the right wing … |
| `spots.sg.across` | 5 | |
| `spots.sf.depth` | 0.9 | Small forward: the left corner … |
| `spots.sf.across` | -6.9 | |
| `spots.pf.depth` | 6.4 | Power forward: the left wing … |
| `spots.pf.across` | -5 | |
| `spots.c.depth` | 2.6 | Centre: the right block. |
| `spots.c.across` | 2.6 | |
| `spots.getBack` | 2.5 | On a shot, those who do not crash drop this much further out. |
| `defence.onBall` | 1 | The ball handler's man stands this far off him, between him and the hoop. |
| `defence.offBall` | 3 | Off the ball, this far off his man toward the hoop (was 1.8: inside the contest radius). |
| `defence.sagPerM` | 0.05 | He sags toward the hoop by this fraction per metre his man is from the ball … |
| `defence.sagMax` | 0.45 | … up to this. |
| `defence.pickUp` | 3 | In the back court the ball handler is picked up this far off. |
| `defence.halfWay` | 0.5 | Off the ball, never more than this fraction of the way from his man to the hoop. |

## Ball, bring-up, inbound and the start

| Knob | Value | Effect |
|---|---|---|
| `ball.handReach` | 0.35 | A held ball sits this far in front of the body (drawn) … |
| `ball.carry` | 1 | … this high. |
| `ball.catchLift` | 1.2 | A pass is thrown and caught this high. |
| `ball.floor` | 0.12 | A ball on the floor. |
| `ball.hop` | 0.6 | The hop of a ball coming off the rim. |
| `bringUp.arrive` | 1.5 | The half-court set starts when the point guard is this close to his spot … |
| `bringUp.maxTime` | 7 | … or after this long, once over half-way. |
| `bringUp.outletAfter` | 0.6 | After a defensive rebound the outlet goes this long later … |
| `bringUp.outletM` | 5 | … to the point guard, who comes this far back toward half-way for it. |
| `inbound.netDrop` | 0.4 | A make drops through the net in this long. |
| `inbound.passAfter` | 0.4 | Both on their spots, the inbound goes this long later … |
| `inbound.setBy` | 2.5 | … or this long after the ball is picked up at most. |
| `inbound.reach` | 0.6 | The inbounder picks the ball up within this. |
| `inbound.arrive` | 0.5 | On a spot within this. |
| `inbound.outDepth` | -0.6 | The inbounder stands this far behind the baseline … |
| `inbound.outAcross` | 1.5 | … this far across. |
| `inbound.receiveDepth` | 4 | The point guard meets it this far in … |
| `inbound.receiveAcross` | -1.5 | … this far across. |
| `start.depth` | 6 | The first possession: the offence spread up its back court from this depth … |
| `start.step` | 2 | … this far apart … |
| `start.across` | 3 | … alternating this far either side … |
| `start.markGap` | 2 | … each defender this far goal-side of his man. |

## The view (not knobs)

The lab's framing and sizes are presentation, in `src/match/hoops/view/layout.ts`, tested
by `tests/match/hoops/layout.test.ts`: upright the court's width fills the phone's width
(about 22 px a metre at 390 px) and the window shows about 24 m of length, travelling with
the ball; on its side the whole court is shown (about 19 px a metre at 844 × 390) with the
panel beside it. Markers are drawn at least 10 px in radius, numbers at least 12 px.
