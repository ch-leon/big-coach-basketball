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

## Measured (M2, 22 December 2026)

Whole games, 200 seeds a cell, with the basketball balance harness
(`npm run balance -- --plan src/match/hoops/balance/m2.json`).
Baseline is four 2:00 quarters (the default); the variant is 3:00 quarters (O1).

| Measure | Spec §12 band | Even 60 v 60, 2:00 | Red v Blue, 2:00 | Even 60 v 60, 3:00 | Red v Blue, 3:00 |
|---|---|---|---|---|---|
| Possessions, each side | 26–32 | 30.0 | 29.8 | 43.9 | 43.7 |
| Points, each side | 26–36 | 28.8 | 29.1 | 42.3 | 42.7 |
| Field goals made | 43–49% | 44.8% | 44.7% | 44.6% | 44.9% |
| Threes, share of shots | 30–40% | 35.2% | 37.4% | 34.9% | 36.5% |
| Threes made | 32–38% | 33.1% | 33.1% | 32.6% | 34.5% |
| Shot mix: rim / short + mid / three | 30–40 / 20–30 / 30–40% | 34.0 / 30.9 / 35.2 | 32.2 / 30.4 / 37.4 | 34.4 / 30.7 / 34.9 | 32.2 / 31.3 / 36.5 |
| Turnovers, share of possessions | 12–16% | 15.8% | 15.0% | 15.7% | 15.6% |
| Steals, both sides | 4–7 | 6.2 | 6.3 | 9.5 | 9.3 |
| Offensive rebounds, share of misses | 22–30% | 25.2% | 24.9% | 25.2% | 24.3% |

Before M2 tuning the same M2 engine gave 35.0% field goals, 44.6% threes and 24.4%
turnovers on even sides. What moved, and why:

- **Shots.** Open make % raised across the board (`shot.rim` 62 → 74, `shot.short` 44 → 53,
  `shot.mid` 40 → 48, `shot.three` 35 → 40, `shot.corner` 37 → 42): most shots in a game are
  contested, so the open rates sit above the real game's overall rates.
- **Shot choice.** The offence's taste for each zone (`decide.rim` 1 → 1.45, `decide.short` 1 → 0.75,
  `decide.mid` 1 → 0.7, `decide.three` 1 → 0.55) brings the three-point share down from about 45%
  into the band and lifts rim attempts.
- **Turnovers.** Passes complete more often (`pass.short` 97 → 99, `pass.medium` 93 → 98,
  `pass.long` 85 → 95, lane −8 → −4, pressure −5 → −2), and strips and handling errors are rarer
  (`drive.stripped` 6 → 4, `steal.reachRate` 6 → 3, `handle.error` 2.5 → 1.5). Lost passes were most
  of the turnovers.
- **Still out of band at 2:00:** short and mid-range shots are about 30–31% of shots
  (band 20–30), and the share of close games is a little under its band on even sides.
- **Quarter length (O1):** at 2:00 possessions and points a side sit inside the §12 bands.
  At 3:00 each side has about 44 possessions and scores about 42 points, well past both
  bands, and a match is about 12.6 minutes to watch against about 8.6. 2:00 stays the
  default; O1 stays open for Leon to decide after watching.

## Measured (M3)

### Fouls and free throws (23 December 2026)

800 seeds a cell (`npm run balance -- --plan src/match/hoops/balance/m3.json --seeds 800`).
M2 is the same plan on the code before M3.

| Measure | Spec §12 band | M2, even 60 v 60 | Even 60 v 60 | Red v Blue |
|---|---|---|---|---|
| Fouls, both sides | 9–14 | | 10.4 | 9.9 |
| Free throws attempted, both sides | 7–12 | | 9.1 | 8.8 |
| Free throws made | 68–78% | | 72.3% | 73.2% |
| Possessions, each side | 26–32 | 30.0 | 30.8 | 30.5 |
| Points, each side | 26–36 | 28.9 | 31.3 | 31.5 |
| Field goals made | 43–49% | 44.9% | 45.7% | 45.9% |
| Threes made | 32–38% | 33.2% | 33.1% | 33.5% |
| Shot mix: rim / short + mid / three | 30–40 / 20–30 / 30–40% | 33.4 / 30.8 / 35.8 | 34.4 / 29.6 / 36.0 | 32.6 / 29.2 / 38.1 |
| Turnovers, share of possessions | 12–16% | 15.5% | 15.6% | 15.0% |
| Steals, both sides | 4–7 | 6.4 | 6.6 | 6.2 |
| Offensive rebounds, share of misses | 22–30% | 24.6% | 24.2% | 24.1% |
| Makes assisted | 50–65% | 55.6% | 56.4% | 58.1% |
| Points from fast breaks | 10–18% | 10.2% | 10.6% | 10.3% |
| Margin of 5 or fewer | 45–55% | 44.8% ±1.8 | 42.4% ±1.7 | 43.8% ±1.8 |
| Level at full time | 4–7% | 4.9% ±0.8 | 2.6% ±0.6 | 4.6% ±0.7 |

The §5.8 foul rates are the spec's own and landed in the bands as they were. By contest,
both sides: 4.3 shooting, 3.7 on a drive, 1.1 charge, 0.8 on a rebound, 0.5 on a reach.
Three things moved:

- **Shot choice.** A missed shot on which he is fouled is not a shot taken, which cost the rim
  its share. `decide.rim` 1.45 → 1.7, `decide.short` 0.75 → 0.63, `decide.mid` 0.7 → 0.58 and
  `decide.three` 0.55 → 0.52 put it back, and bring short and mid-range under 30% for the first time.
- **Fast breaks.** `fastBreak.caught` 50 → 55 keeps their points in the band.
- **Bodies.** `move.untangle` 3: a man squeezed off one body could be left inside another.

**Close games are still just under their band**, as they were in M2, and level games were under
theirs on even sides in this run (a count of about twenty matches in 800). The bench (part 2) brings
both in.

### The bench, the rotation and legs (23 December 2026)

The same plan and 800 seeds a cell. Generated 60 v 60 sides, but for Red v Blue.

| Measure | Spec §12 band | Even, Standard | Red v Blue | Tight v Tight | Deep v Deep | 30 legs v fresh |
|---|---|---|---|---|---|---|
| Fouls, both sides | 9–14 | 10.9 | 10.6 | 10.9 | 10.8 | 11.1 |
| Free throws attempted, both sides | 7–12 | 9.6 | 9.6 | 9.6 | 9.3 | 9.6 |
| Free throws made | 68–78% | 72.4% | 73.1% | 73.1% | 72.1% | 72.4% |
| Men fouled out, both sides | under 0.15 | 0.11 | 0.09 | 0.13 | 0.05 | 0.09 |
| Possessions, each side | 26–32 | 30.6 | 30.5 | 30.5 | 30.6 | 30.3 |
| Points, each side | 26–36 | 30.9 | 31.3 | 30.9 | 31.4 | 30.1 |
| Field goals made | 43–49% | 45.5% | 45.8% | 45.7% | 46.0% | 45.4% |
| Threes made | 32–38% | 32.8% | 33.7% | 32.7% | 33.8% | **31.4%** |
| Shots at the rim | 30–40% | 35.8% | 34.9% | 36.1% | 36.0% | 36.2% |
| Short and mid-range | 20–30% | 28.4% | 28.2% | 29.3% | 27.4% | **31.4%** |
| Threes, share of shots | 30–40% | 35.8% | 36.8% | 34.6% | 36.6% | 32.5% |
| Turnovers, share of possessions | 12–16% | 15.5% | 15.2% | 15.5% | 15.8% | 15.9% |
| Steals, both sides | 4–7 | 6.4 | 6.2 | 6.4 | 6.5 | 6.4 |
| Offensive rebounds, share of misses | 22–30% | 24.1% | 24.2% | 24.0% | 24.8% | 24.3% |
| Makes assisted | 50–65% | 56.0% | 56.2% | 55.1% | 56.5% | 53.6% |
| Points from fast breaks | 10–18% | 11.0% | 10.8% | 10.9% | 11.0% | 11.2% |
| Margin of 5 or fewer | 45–55% | 46.0% ±1.8 | 47.8% ±1.8 | **44.5%** ±1.8 | **41.4%** ±1.7 | **39.5%** ±1.7 |
| Level at full time | 4–7% | 4.9% ±0.8 | 5.3% ±0.8 | 4.1% ±0.7 | 4.9% ±0.8 | 4.6% ±0.7 |
| Substitutions, both sides | | 27.9 | 27.7 | 21.6 | 36.7 | 34.4 |
| Starters' share of the minutes | 70–76 (Standard), 76–82 (Tight), 55–62% (Deep) | 73.0% | 72.9% | 79.3% | 58.4% | 65.7% |
| Starters' legs at full time | 70–80, 63–73, 82–92% | 75.5% | 75.6% | 68.5% | 87.6% | 75.3% |

The bands are for even sides on Standard; bold is outside one. **A tired five is worse:** starting on
30 legs, the home side makes 43.3% of its shots to the fresh side's 47.4% and 29.0% of its threes,
loses by 3.3 on average and wins 35% of the time. Tight against Deep is close to even (−0.7 ±0.3).

What moved, and why:

- **Shots.** Tired men miss more, so `shot.three` 40 → 43 and `shot.corner` 42 → 45 put threes
  made back, and `decide.three` 0.52 → 0.42, `decide.short` 0.63 → 0.5, `decide.mid` 0.58 → 0.45 and
  `decide.drive` 1 → 0.93 hold the shot mix.
- **Turnovers.** Tired men reach more: `drive.stripped` 4 → 3.6.
- **Fast breaks.** `fastBreak.caught` 55 → 58 keeps them clear of the bottom of the band.
- **Close games.** `sheet.spread` 8 → 5 draws the lab's generated players nearer their side's rating, so two
  even sides are nearer even. It changes who the lab puts out, not how a contest is decided: real squads
  in Stage 2 will bring their own spread and this band has to be measured again on them. On a
  spread of 8 close games are 42.1%, still short of the band.
- **Fouling out.** `foul.careful` 40 takes it from 0.14 a match, at the top of the band, to 0.11. On five fouls
  (`foul.out` 5) it is 0.02, so nobody would see it (O2).

## Measured (believable results, 24 December 2026)

2,000 seeds a cell (`npm run balance -- --plan src/match/hoops/balance/believable.json`).
Before it, a 70 side beat a 50 in about 94% of the games not level, centres took 76% of the rebounds and
nobody blocked a shot.

| Measure | Band | Even, Standard | Red v Blue | 70 v 50 | 65 v 55 |
|---|---|---|---|---|---|
| Better side wins, of games not level | 70–75% at a 20-point gap | | | 74.9% ±1.0 | 62.2% ±1.1 |
| Its average margin, points | | | | 5.9 | 2.6 |
| Field goals made | 43–49% | 44.3% | 44.1% | 44.2% | 44.4% |
| Threes made | 32–38% | 33.9% | 33.5% | 33.6% | 34.1% |
| Shot mix: rim / short + mid / three | 30–40 / 20–30 / 30–40% | 33.8 / 29.7 / 36.4 | 33.5 / 29.5 / 36.9 | 33.4 / 30.0 / 36.6 | 33.9 / 29.7 / 36.5 |
| Turnovers, share of possessions | 12–16% | 15.2% | 14.9% | 15.2% | 15.2% |
| Blocks, both sides | 2–4 | 2.7 | 2.6 | 2.6 | 2.7 |
| Offensive rebounds, share of misses | 22–30% | 25.9% | 25.7% | 25.9% | 25.8% |
| Margin of 5 or fewer | 45–55%, even sides | 45.5% ±1.1 | **44.5%** ±1.1 | 37.0% | 42.6% |
| Level at full time | 4–7%, even sides | **3.8%** ±0.4 | 4.0% ±0.4 | 3.6% | 4.2% |

Point guards take 11.8% of their side's rebounds and centres 36.3% on even sides.

The rest of the plan was measured just before one last change to who contests at the rim, which moved no
figure above by more than its error. There, rebounds by position were 12.0 / 12.3 / 17.0 / 22.7 / 35.9% from point
guard to centre; on Tight and Deep, and for a side on 30 legs, close games and the short and mid-range share sat
up to 3 points outside their bands, as they did in M3; and a side starting on 30 legs lost by 4.0 (M3: 3.3).

**What each thing is worth.** A whole side 15 points better at one stat, or 10 cm taller, against its equal.
Margins are over the even game's (−0.4, ±0.2 on every figure):

| Shooting | Strength | Handling | Hoops IQ | 10 cm | Speed | Stamina |
|---|---|---|---|---|---|---|
| +1.3 | +1.1 | +0.9 | +0.9 | +0.9 | +0.8 | +0.3 |

Stamina is worth the least, because the bench covers for tired men.

**Open:** two even sides should split their games, and the home side wins about 48% ±1 of them. It was there
before this change and is not explained yet.

What moved, and why:

- **Favourites.** `stat.effect` 1 → 0.3 (new). One number sets how often the better side wins; no contest's
  own rule had to be flattened.
- **Rebounds.** `rebound.falloff` 6 → 17 and `height.pointsPer5cm` 4 → 0.8 (now in points as played, about 2.7 of
  the sheet's) stop height deciding every one.
- **Stats that did little.** `drive.perPoint`, `drive.strippedPerPoint` (new), `handle.perHandling`, `pass.perPassing`,
  `shot.perSkill` and `legs.perStamina` went up, so that every stat is worth points.
- **Blocks** take makes away at the rim: `shot.rim` 74 → 76.

## What M1 folded

Where M1 did not have a contest's outcome yet, the sim showed the nearest one it had. M2
and M3 played them all but the block, which came with rim protection.

| Contest | Outcome M1 lacks | Shown as | Comes in |
|---|---|---|---|
| Drive (§5.2) | Stripped 6%, foul on the defender 7%, charge 2% | Contained (so contained is 68% at 60 v 60) | M2, M3 |
| Pass (§5.3) | Every failed pass: deflected, intercepted, thrown away | Tipped: the pass reaches its man `pass.tipDelay` late, and the feed says "tipped" | M2 |
| Shot at the rim (§5.1) | Blocked, fouled, and-one | Folded into make or miss as rolled | M3, M6 |
| Inbound and outlet passes | The pass contest | Always completed (no pressure in the back court in M1) | M2 |
| Shot clock | Running out | `decide.forceShot`: after that long in the half court the handler shoots, with the late-clock penalty | M2 |
| Tip-off | | Home inbounds from its own baseline | M2 |

## The stat baseline and the length of a match

| Knob | Value | Effect |
|---|---|---|
| `stat.baseline` | 60 | The stat every "± per point" is measured from: the spec's numbers are for two 60s. |
| `stat.effect` | 0.33 | How much of a player's distance from the baseline shows in a match: at 0.33 an 80 plays as a 66.6. Higher: the better side wins more often. |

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
| `move.run` | 0.85 | Getting up or down the court, when a man is more than move.runFrom metres from his spot. |
| `move.runFrom` | 5 | A man this far from his spot runs rather than jogs. |
| `move.drive` | 0.95 | A blow-by to the rim. |
| `move.crash` | 0.9 | Crashing the glass and chasing a loose ball. |
| `move.bodyRadius` | 0.8 | Two bodies closer than this are pushed apart. Also keeps markers apart on screen. |
| `move.untangle` | 3 | How many times a tick they are pushed apart, so a man squeezed off one is not left inside another. |

## Lab sheets (§3)

| Knob | Value | Effect |
|---|---|---|
| `sheet.spread` | 5 | A shown stat is the side's rating ± up to this. |
| `sheet.hiddenLow` | 35 | Hidden stats are rolled from this … |
| `sheet.hiddenHigh` | 50 | … to this (open decision O7's recommendation). |
| `sheet.numberPool` | 55 | Shirt numbers are drawn from 1 to this (never under 20, or two sides could not have ten numbers each: checkHoops refuses less). The away side never takes a number the home side wears, so all twenty differ. |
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
| `height.pointsPer5cm` | 0.8 | Each 5 cm of height edge in a contest is worth this many stat points as played, so `stat.effect` does not shrink it (§3.2). |
| `height.reference` | 200 | The height a rebounder's height edge is counted from (it cancels between two men). |

## The shot (§5.1)

| Knob | Value | Effect |
|---|---|---|
| `shot.rim` | 76 | Open make %, at the rim, for a 60. |
| `shot.short` | 53 | Short range. |
| `shot.mid` | 48 | Mid-range. |
| `shot.three` | 43 | Three. |
| `shot.corner` | 45 | Corner three. |
| `shot.heave` | 12 | Heave. |
| `shot.perSkill` | 0.5 | Points of make % per point of Shooting (Finish at the rim) from 60; also the rate a contesting defender's height edge is taken at. |
| `shot.near` | 2 | A defender within this many m contests the shot … |
| `shot.nearPenalty` | 8 | … for −8. |
| `shot.tight` | 1 | Within this and set, he smothers it … |
| `shot.tightPenalty` | 16 | … for −16. |
| `shot.setSpeed` | 1.5 | A defender moving slower than this (m/s) is set. |
| `shot.catchBonus` | 3 | Catch and shoot (within `shot.catchWindow` of the catch, no drive). |
| `shot.dribblePenalty` | 3 | Off the dribble (a pull-up). A layup after a blow-by takes neither. |
| `shot.latePenalty` | 5 | Late in the clock (M1: the forced shot). |
| `shot.lateUnder` | 2 | Late: released with less than this left on the shot clock (or in the quarter), s. |
| `shot.catchWindow` | 1.2 | Seconds after a catch that still count as catch and shoot. |
| `shot.floor` | 2 | No shot is below this make %. |
| `shot.ceiling` | 95 | No shot is above it. |
| `shot.gather` | 0.35 | Seconds from the decision to the release: a defender has this long to close out. |
| `shot.flightBase` | 0.55 | A shot's time in the air: this … |
| `shot.flightPerM` | 0.06 | … plus this per metre. |
| `shot.releaseLift` | 2.4 | Release height, m (drawn). |
| `shot.arcBase` | 0.8 | Arc above the straight line to the rim, m: this … |
| `shot.arcPerM` | 0.18 | … plus this per metre (drawn). |

## Rim protection and blocks (§5.7)

At the rim the man who contests is whoever within `shot.near` leaves the shooter the least chance: the best
rim protector, unless somebody else is all over him.

| Knob | Value | Effect |
|---|---|---|
| `block.rim` | 12 | A contested shot at the rim that is not fouled is blocked this often, %. |
| `block.short` | 6 | From short range. |
| `block.jumper` | 1 | Any other but a heave. |
| `block.perPoint` | 0.25 | Points of block % at the rim per point of Interior defence (and height) over the shooter's skill; the other zones move in proportion. |
| `block.max` | 45 | Nobody blocks more than this, %. |
| `block.interior` | 0.4 | Inside short range each point of the contesting man's Interior defence from 60 takes this off the make %. |
| `block.recovered` | 60 | The defence gets this share of blocked shots, %. |
| `block.outMin` | 1.5 | A blocked ball comes down this far off, m … |
| `block.outMax` | 4 | … to this … |
| `block.spread` | 70 | … up to this many degrees either side of straight back … |
| `block.time` | 0.6 | … after this long, s. |

## The drive (§5.2)

| Knob | Value | Effect |
|---|---|---|
| `drive.leaves` | 2.2 | No drive with less than this on the clock, s: it takes that long to come to anything. |
| `drive.blowBy` | 22 | Blow-by share at 60 v 60, %. |
| `drive.contained` | 53 | Contained. |
| `drive.pullUp` | 10 | Pull-up jumper off the dribble. |
| `drive.stripped` | 3.6 | Stripped: a steal. |
| `drive.foul` | 7 | Foul on the defender: the ball from the side, or free throws in the penalty. |
| `drive.charge` | 2 | Charge: an offensive foul and a turnover. |
| `drive.perPoint` | 0.7 | Points of blow-by share per point of Drive over Perimeter defence, taken from contained. |
| `drive.strippedPerPoint` | 0.15 | Points of the stripped share per point of the defender's Perimeter defence over the driver's Handling. |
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

## Fouls and free throws (§5.8)

A drive's foul and charge, and a reach's foul, are shares of those contests: `drive.foul`,
`drive.charge` and `steal.reachFoul`.

| Knob | Value | Effect |
|---|---|---|
| `foul.rim` | 18 | A contested shot at the rim is fouled this often, %. |
| `foul.jumper` | 2 | Any other contested shot. |
| `foul.andOne` | 25 | A fouled shot still goes in this often, %, and gives one free throw. |
| `foul.rebound` | 5 | On a contested rebound the side that lost it fouls the man who won it this often, %. |
| `foul.reboundM` | 3 | Contested: men of both sides within this of where it comes down, m. |
| `foul.bonusAt` | 4 | From a side's this-many-th defensive foul in a half, each one gives free throws (the penalty). A charge is not counted. |
| `foul.bonusShots` | 2 | How many. |
| `clock.shotFoul` | 7 | After a defensive foul the shot clock goes up to this if it was lower, s. |
| `home.free` | 5 | A full top home court (a sheet's `homeEdge` of 1, less in step) takes this many points off the visitors' free throws … |
| `home.shot` | 0.6 | … and puts this many on every shot of its own side. |
| `free.base` | 50 | A free throw goes in this often, % … |
| `free.perShooting` | 0.4 | … plus this per point of Shooting (74% at 60). |
| `free.clutchPerIq` | 0.2 | In the clutch, plus this per point of Hoops IQ from 60. |
| `free.clutchTime` | 60 | The clutch: this much or less left in the match, s … |
| `free.clutchMargin` | 3 | … and the scores within this. |
| `free.lineUpBy` | 5 | He shoots once everyone is on his spot, or after this long, s … |
| `free.arrive` | 0.5 | … on a spot meaning within this, m. |
| `free.settle` | 1 | He bounces it for this long before each one, s. |
| `free.returnTime` | 0.7 | Between shots the ball comes off the rim to a team-mate at the lane in this long, s … |
| `free.returnM` | 0.8 | … this far in from his spot, m, and he passes it back. |
| `free.shooterDepth` | 6 | The shooter's spot, m in from the baseline (the line is at 5.8). |
| `free.laneAcross` | 2.95 | The men along the key stand this far across from the middle … |
| `free.lowDepth` | 2.1 | … the two defenders nearest the hoop this far in … |
| `free.midDepth` | 3.5 | … two of the offence beside them … |
| `free.highDepth` | 4.9 | … and the third defender. |
| `free.backDepth` | 9.2 | The rest stand this far in, beyond the arc … |
| `free.backOffence` | 2.2 | … the offence this far either side of the middle … |
| `free.backDefence` | 4 | … the defence this far. |

## Fouling out and the rotation (§2, §6.3)

A change is made on a whistle, a trip to the line or a break, never while the clock runs, and
is decided from the state alone: no roll. Times are game clock.

| Knob | Value | Effect |
|---|---|---|
| `foul.out` | 4 | A man is out of the match on this many fouls (O2). |
| `foul.careful` | 40 | One foul short of that he plays it safe: he fouls a shot, a drive or on a reach this much less often, %. |
| `sheet.benchDrop` | 5 | A lab side's bench is rated this far below its starters. |
| `sheet.built` | 20 | A lab squad built for a plan (`red.forpress`) has this many more points of each stat the plan asks for, and as many less of others. |
| `rotation.tight.stint` | 240 | Tight: a starter's planned stint, s … |
| `rotation.tight.rest` | 30 | … and the least he then rests, s. Longer stints and shorter rests put better, more tired men on the floor. |
| `rotation.standard.stint` | 130 | Standard: stint … |
| `rotation.standard.rest` | 55 | … and rest. |
| `rotation.deep.stint` | 80 | Deep: stint … |
| `rotation.deep.rest` | 70 | … and rest. |
| `rotation.perStamina` | 0.03 | A fitter man stays on longer: each point of Stamina (as played) over `rotation.fitFrom` makes his stint this much longer (0.03 is 3%). Nobody's is shorter. |
| `rotation.fitFrom` | 54 | … counted from here: about 42 on the sheet, what a guard usually has. |
| `rotation.atOnce` | 2 | At most this many planned changes a side on one whistle, rests and returns together. A close finish, foul trouble and tired legs are on top. |
| `rotation.swing` | 20 | To a minutes plan, a place changes hands when the bench man is this many seconds behind his share of it, or ahead (less for a man with few minutes). Smaller means more changes. |
| `rotation.early` | 22 | … and he makes way this many seconds before his minutes are up, because the next whistle is a while off. |
| `rotation.off` | 45 | A man with legs below this comes off … |
| `rotation.fresher` | 15 | … when a man on the bench has this many points more. |
| `rotation.back` | 75 | A starter is back once his legs are over this and he has had his rest. |
| `rotation.halfFouls` | 2 | This many fouls in the first half sits a man until the break. One short of `foul.out` sits him until the last quarter. |
| `rotation.blowoutMargin` | 13 | This far apart … |
| `rotation.blowoutTime` | 60 | … with this long or less left, s, the bench finishes the match, on both sides. |
| `rotation.finish` | 60 | Any closer, and the starters come back for this much of the end, s. |
| `rotation.perPosition` | 6 | Choosing who covers, each position away from a man's own counts as this many points of his overall. |
| `hurt.pace` | 0.5 | Hurt, a man gets about at this share of his speed until play stops for him. |
| `subs.fromHalf` | 2.4 | The change is made at the scorer's table, this far from half-way on the side's own bench's side, m … |
| `subs.apart` | 1.1 | … this far apart when there are several … |
| `subs.out` | 0.7 | … and this far past the line. |
| `subs.reach` | 0.8 | He is there within this, m. |
| `subs.by` | 6 | If he is held up, the change is made after this long, s. |

### The rotation board's forecast (club side, #95)

These sit in [`src/match/club/minutes.ts`](../../src/match/club/minutes.ts). They change what the Minutes screen says and what "Do it
for me" picks, never what the match does. Measure `burn` again when a legs knob moves; `tests/match/club/minutes.test.ts` fails if it drifts.

| Number | Value | Effect |
|---|---|---|
| `MINUTES.preset` | 390, 360, 270 | What a starter plays on Tight, Standard and Deep, s, from the measured shares above. |
| `MINUTES.burn` | 0.20; Run and gun 0.23; Press 0.28 | Legs a man of 60 Stamina loses a second on the floor, to the coach's own minutes. Were 0.18, 0.19 and 0.22, measured before the match could play to a plan (#94). |
| `MINUTES.burn.preset` | 0.85 | × on Tight, Standard and Deep, which rest a man when his legs ask. |
| `MINUTES.burn.stamina` | 0.5 | The power his Stamina's drain counts at: a tired man runs less. Was 0.6. Over 13 plans and presets, 24 matches each, a starter's forecast is about 4 legs out, and at most 8. |
| `MINUTES.auto` | 330 + 6 a point, 240 to 420 | "Do it for me": a starter's minutes, s, by how much better he is than his backup … |
| `MINUTES.auto.legs` | 60, less 0.4 a point, down to 46 | … cut until he is likely to finish on this. |

### Promised minutes (club side, #96)

In [`src/data/promises.ts`](../../src/data/promises.ts). `npm run qa:promises` plays seasons and says how often an ordinary club keeps
them; run it again when a rotation knob moves. The measured shares are in
[club features §3](basketball-club-features.md#3-promised-minutes-and-moods).

| Number | Value | Effect |
|---|---|---|
| `PROMISES.share` | Starter 55, Rotation 20, Prospect 0 | The least share of the match promised, %. Higher is harder to keep. |
| `PROMISES.margin` | 3 | The board warns when a plan is less than this many points of share over a promise. A Starter asked for 4:30 (56%) misses his 55% in 38 to 54% of his five-match averages; at 5:00 he keeps it. |
| `PROMISES.salary` | 0.92, 1, 1.05 | The salary he asks, times this. A Prospect of 21 or less pays no more. |
| `PROMISES.window`, `least` | 5, 3 | League matches he is judged over, and how many before he is judged at all. |
| `PROMISES.kept`, `broken` | +1, −3 | Morale a week. −3 on its own settles 15 points down. |
| `PROMISES.brokenAsk` | 1.15 | A renewal ask while the promise is broken, times this. |

## Legs and gas (§9)

Both run from 0 to 100. Legs are for the match, gas for a sprint. "Tired" below is how far legs
are under `legs.fresh`: 0 at that or more, 1 with none left.

| Knob | Value | Effect |
|---|---|---|
| `legs.stand` | 0.06 | Legs a man on the floor loses in a second of game clock, whatever he does … |
| `legs.run` | 0.32 | … plus this times the square of his speed over his top speed … |
| `legs.guardBall` | 0.1 | … plus this guarding the man with the ball … |
| `legs.crash` | 0.18 | … plus this crashing the glass, boxing out or chasing a ball. |
| `legs.perStamina` | 0.05 | Each point of Stamina under 60 costs this much more (0.05 is 5%), over 60 this much less … |
| `legs.minRate` | 0.4 | … never less than this many times … |
| `legs.maxRate` | 1.8 | … nor more than this. |
| `legs.bench` | 0.5 | Legs back in a second of game clock on the bench. |
| `legs.quarterBreak` | 4 | Legs back for everyone at the end of the first and third quarters … |
| `legs.halfTime` | 10 | … and at half-time. |
| `legs.fresh` | 85 | Tired starts below this. |
| `tired.speed` | 20 | A man with no legs left loses this much of his top speed, % … |
| `tired.rim` | 7 | … this many points of make % at the rim … |
| `tired.two` | 12 | … on any other two … |
| `tired.three` | 18 | … on a three … |
| `tired.defence` | 20 | … this many points of Perimeter defence … |
| `tired.contest` | 40 | … this much of what his contest takes off a shot, % … |
| `tired.reachRate` | 6 | … and reaches this many points of % more often at each look … |
| `tired.reachFoul` | 15 | … and fouls this many points of % more of them. |
| `gas.sprintAt` | 0.75 | Running faster than this fraction of his top speed empties the tank … |
| `gas.drain` | 11 | … by this a second (times his Stamina rate). |
| `gas.refill` | 10 | Slower than that it fills by up to this a second, most standing still. The bench and a break fill it. |
| `gas.lowAt` | 40 | Below this he slows … |
| `gas.slow` | 12 | … by up to this, %, with none left. |

## The pass (§5.3)

| Knob | Value | Effect |
|---|---|---|
| `pass.short` | 99 | Completion %, under `pass.shortM`. |
| `pass.medium` | 98 | Up to `pass.longM`. |
| `pass.long` | 95 | Over it. |
| `pass.shortM` | 5 | Short pass length, m. |
| `pass.longM` | 10 | Long pass length, m. |
| `pass.laneM` | 1 | A defender this close to the line of the pass (and away from both ends) is in the lane … |
| `pass.endM` | 1.5 | The men this close to either end are guarding it, not the lane. |
| `pass.lanePenalty` | 4 | … for −8. |
| `pass.pressureM` | 1.2 | The passer's man this close pressures him … |
| `pass.pressurePenalty` | 2 | … for −5. |
| `pass.perPassing` | 0.3 | Points of completion per point of Passing from 60. |
| `pass.clear` | 99.5 | Nobody within clearM of either man and nobody in the lane (an outlet, most inbounds): completion %. |
| `pass.clearM` | 2 | See pass.clear. |
| `pass.backCourt` | 99 | An inbound or an outlet: Man does not press the back court, so it is nearly always caught, %. |
| `pass.deflected` | 50 | A failed pass's split: deflected … |
| `pass.intercepted` | 35 | … intercepted … |
| `pass.thrownAway` | 15 | … thrown away. M1 shows all three as tipped. |
| `pass.assistWithin` | 2 | A basket within this long of the catch, with no drive, is assisted, s. |
| `pass.speed` | 12 | Ball speed, m/s. |
| `pass.arc` | 0.5 | Arc of a pass, m (drawn). |
| `pass.touchFrom` | 0.35 | A deflected pass is touched this far along its way (0 to 1) ... |
| `pass.touchTo` | 0.85 | ... to this far. |
| `pass.overthrow` | 6 | A thrown-away pass flies at most this far past its man, m. |

### The alley-oop

A lob is weighed when the handler has already chosen to pass to a man cutting to the rim, or to a
runner on a break. The man who catches it at the rim shoots on that tick.

| Knob | Value | Effect |
|---|---|---|
| `lob.chance` | 71 | With a lob on, it is thrown instead of a plain pass this often, % (a 200 cm man rated 60, from a 60 passer) … |
| `lob.perCm` | 0.8 | … plus this per cm of his height over 200 … |
| `lob.perFinish` | 1 | … plus this per point of Finish from 60, as played … |
| `lob.perPassing` | 1 | … and per point of the passer's Passing. |
| `lob.within` | 1.5 | It is on only when he will meet it this close to the hoop, m … |
| `lob.from` | 3 | … at least this far from the passer, m … |
| `lob.room` | 1 | … with no defender waiting this close to there, m … |
| `lob.pace` | 0.75 | … and he can be there in time at this share of his top speed. |
| `lob.penalty` | 8 | Off the completion %, in place of the lane's penalty: it goes over them, but it is hard to throw. Nobody jumps it. |
| `lob.speed` | 8 | Its speed over the floor, m/s. |
| `lob.arc` | 1.4 | Its arc, m (drawn). |
| `lob.finish` | 8 | On the make % of the finish. |

## The rebound (§5.6)

| Knob | Value | Effect |
|---|---|---|
| `rebound.offence` | 26 | Offence's share at even claims, %. |
| `rebound.perPoint` | 0.3 | Points of offence share per point of claim between the best man each side. |
| `rebound.perMetre` | 4 | A man's claim falls this much per metre from where the ball comes down. |
| `rebound.inside` | 5 | Inside position (nearer the hoop than his opposite number) adds this. |
| `rebound.falloff` | 17 | Within the winning side, a man's weight falls by e for each this many points behind the best claim. |
| `rebound.minShare` | 3 | The offence's share never falls below this, % … |
| `rebound.maxShare` | 85 | … or rises above this. |
| `rebound.caromBase` | 1 | A miss comes off this far past the rim, m … |
| `rebound.caromPerM` | 0.25 | … plus this per metre of shot (long shots miss long) … |
| `rebound.caromMax` | 5 | … at most this. |
| `rebound.caromSpread` | 50 | The carom's direction is spread up to this many degrees either side. |
| `rebound.caromTime` | 0.7 | Seconds from the rim to the floor. |
| `rebound.reach` | 1 | The winner gathers it within this reach of where it lands … |
| `rebound.gatherBy` | 1.5 | … and if he has not got there this long after it lands, s, a team-mate who has takes it. |
| `rebound.giveUp` | 4.5 | Nobody of his side there after this long, s: the nearest of them has it anyway. |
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
| `decide.drive` | 0.93 | Weight on driving (times Drive / 60). Higher: more rim attempts and pull-ups. 1 until M3's bench. |
| `decide.lead` | 0.3 | The point guard looks for the others first: his own shots (not at the rim) and his drives are times this. |
| `decide.passesWanted` | 2 | Passes the offence wants before a shot … |
| `decide.early` | 0.35 | … before then, shooting's weight is scaled by this. |
| `decide.evPower` | 3.5 | How sharply a better shot is preferred: higher, and a good shooter gets the ball more. |
| `decide.rim` | 1.75 | The offence taste for the zone (Balanced), times the shot appeal: rim ... |
| `decide.short` | 0.44 | ... short range ... |
| `decide.mid` | 0.42 | ... mid-range ... |
| `decide.three` | 0.44 | ... and threes. Tuned in M2 so the three-point share sits in the 30-40% band. |
| `decide.driveFrom` | 4 | No drive from within this far of the hoop. |
| `decide.forceAt` | 1.4 | With this long or less on the shot clock (or in the quarter), he shoots. |
| `decide.again` | 0.3 | Set down with nothing on, he looks again after this, s. |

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
| `defence.halfWay` | 0.5 | Off the ball, never more than this fraction of the way from his man to the hoop. |

## Ball, bring-up, inbound and the start

| Knob | Value | Effect |
|---|---|---|
| `ball.handReach` | 0.35 | A held ball sits this far in front of the body (drawn) … |
| `ball.carry` | 1 | … this high. |
| `ball.catchLift` | 1.2 | A pass is thrown and caught this high. |
| `ball.floor` | 0.12 | A ball on the floor. |
| `ball.hop` | 0.6 | The hop of a ball coming off the rim. |
| `bringUp.pace` | 0.75 | The ball handler's pace bringing it up, as a fraction of his top speed. |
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
| `inbound.whistle` | 1 | After a whistle the ball goes to the sideline: the official has it there in this long, s. |
| `inbound.sideMin` | 3 | The sideline spot is never nearer a baseline than this, m ... |
| `inbound.sideOut` | 0.6 | ... and this far out ... |
| `inbound.sideIn` | 3.5 | ... the man meets it this far in. |
| `inbound.fetchBy` | 4 | Fetching the ball never takes longer than this, s. |

## The match and its clocks

| Knob | Value | Effect |
|---|---|---|
| `match.quarters` | 4 | Quarters in a match. |
| `match.possessionCap` | 30 | Safety net: a man who still holds the ball this many seconds after his side won it must shoot, whatever the clocks say. |
| `clock.quarter` | 120 | Seconds in a quarter. Open decision O1: 120 or 180; 2:00 is the default (see the spec, section 16 O1). |
| `clock.shot` | 12 | Shot clock, seconds (the spec halves the 24 s rule). |
| `clock.shotAgain` | 7 | What an offensive rebound sets the shot clock to. |
| `clock.stopLast` | 60 | In the last quarter a made basket stops the clock with this long or less to go. |
| `clock.interval` | 3 | The break between quarters, seconds. |
| `clock.overtime` | 60 | A match level after its quarters plays periods of this long, s, until one ends with a side ahead. 0: it stays level. |

## Shot luck out

Two rows of a balance report, *Home wins* and *Home margin*, also come with "shot luck out". Whether a
shot drops is luck once it is taken, and that luck is most of what separates two runs. The report adds up
each shot's points less what its chance was worth, which is nought on average, and takes out the part of
the result it explains. The answer is the same one, only surer: the error on a win share falls by about a
fifth, and on a margin by about two fifths. Compare plans and players on these rows.

## One man's worth

A lab side can have one starter better or worse than the man he replaces: `red.pg20` is 20 better at
everything, `red.c-20` worse, `red.sgshooting15` better at one stat. A balance scenario with `"man": "PG"`
adds that starter's own box score to the report. `signing.json` and `oneStat.json` ask what a signing and one
stat are worth; the answers are in the [players spec](basketball-players.md#4-how-much-one-player-matters).

## Coach calls, `call.` (§8)

| Knob | Value | Effect |
| --- | --- | --- |
| `call.timeout.lasts` | 7 | A timeout stops play this long, s, or until the changes are made. |
| `call.timeout.legs` | 3 | Legs back for each of the ten on the floor. More makes a timeout worth saving for tired men. |
| `call.timeout.overtime` | 1 | Timeouts more in each overtime. |
| `call.timeout.advanceFrom` | 24 | With this long or less left in the match, s, the ball is put in up the floor after a timeout … |
| `call.timeout.advanceTo` | 8.5 | … this far from the baseline, m. |
| `call.timeout.fromHalf` | 5 | Where a side's huddle is: along from half-way, m (the picture only) … |
| `call.timeout.inFrom` | 1.6 | … in from the sideline, m … |
| `call.timeout.ring` | 0.9 | … and how wide, m. |
| `call.inside.trips` | 1 | Go inside: how many of their trips it lasts. |
| `call.inside.rim` | 1.8 | Go inside: × the plan's own taste for a shot at the rim. |
| `call.inside.short` | 1.6 | Go inside: × the plan's own taste for a short shot. |
| `call.inside.mid` | 0.6 | Go inside: × the plan's own taste for a mid-range shot. |
| `call.inside.three` | 0.25 | Go inside: × the plan's own taste for a three. |
| `call.inside.drive` | 1.5 | Go inside: × the plan's own taste for a drive. |
| `call.inside.post` | 3 | Go inside: × the plan's own taste for a post-up. |
| `call.three.trips` | 1 | Let it fly: how many of their trips it lasts. |
| `call.three.rim` | 0.7 | Let it fly: × the plan's own taste for a shot at the rim. |
| `call.three.short` | 0.5 | Let it fly: × the plan's own taste for a short shot. |
| `call.three.mid` | 0.5 | Let it fly: × the plan's own taste for a mid-range shot. |
| `call.three.three` | 2 | Let it fly: × the plan's own taste for a three. |
| `call.three.drive` | 1 | Let it fly: × the plan's own taste for a drive. |
| `call.three.post` | 0.3 | Let it fly: × the plan's own taste for a post-up. |
| `call.pace.trips` | 3 | Push the pace: how many of their trips it lasts. |
| `call.pace.push` | 25 | … points of % more on going when a break is there … |
| `call.pace.boards` | 80 | … going off this share of ordinary rebounds, %, or the plan's if that is more … |
| `call.pace.early` | 1.6 | … × the plan's taste for an early shot … |
| `call.pace.pace` | 1.25 | … and × its pace up the floor. |
| `call.press.trips` | 2 | Press now: how many of the other side's trips it lasts. It is the Press of `cover.press`. |
| `call.double.trips` | 3 | Double him: how many of the other side's trips it lasts. |
| `call.double.drive` | 40 | While he has the ball, points against his drive … |
| `call.double.post` | 40 | … and against his post-up … |
| `call.double.reach` | 3 | … and × the reaching at him. The second man has left somebody open. |
| `call.clear.trips` | 1 | Clear out: how many of their trips it lasts. |
| `call.clear.drive` | 1.5 | The man it is for: × his taste for a drive … |
| `call.clear.space` | 40 | … points of % off the help that comes … |
| `call.clear.edge` | 30 | … points to his drive, with the floor open … |
| `call.clear.passes` | 3 | … others give him the ball until the trip has had this many passes … |
| `call.clear.pass` | 0.7 | … and × his own taste for a pass. |
| `call.hold.trips` | 1 | Hold for the last shot: this trip. |
| `call.hold.from` | 40 | It can be called with this long or less in the quarter, s … |
| `call.hold.until` | 3 | … and they wait until this is left on the lower clock, s. |
| `call.foul.trips` | 1 | Foul to stop the clock: this trip of theirs. |
| `call.foul.from` | 60 | It can be called with this long or less left in the match, s, when behind. |
| `call.coach.run` | 8 | The rival coach takes a timeout after this many points without reply … |
| `call.coach.answer` | 5 | … and after this many calls a shot: inside, or a three against a Zone. |
| `call.coach.lastTimeout` | 30 | With this long left, s, and his ball … |
| `call.coach.reach` | 3 | … he takes one when this far behind or less. |
| `call.coach.foulReach` | 8 | This far behind or less … |
| `call.coach.foulFrom` | 20 | … with this long left, s, he fouls. From 60, one match in twenty fewer ends within 5 points. |
| `call.coach.holdFrom` | 18 | With his ball and this long left in a quarter, s, he holds for the last shot … |
| `call.coach.holdBehind` | 2 | … unless he is further behind than this in the last quarter. |
| `call.coach.chase` | 8 | This far behind in the last quarter he pushes the pace, and presses. |
| `call.coach.hot` | 9 | A man with this many points in the half is doubled, or has the floor cleared for him. |

## Who guards whom (§6.2)

`src/match/hoops/matchups.ts`. They do nothing until a coach moves somebody, or keeps two men on one of theirs.

| Knob | Value | Effect |
|---|---|---|
| `matchup.bite` | 1.3 | Points of make % off a contested shot, for each point the man moved on to him defends better than the man in his own position. Below zero, on to it. Points as played, a third of those on his card. |
| `matchup.starAt` | 3 | It counts in full on a man this many points better than his own five on average, and in step below that: nothing on an ordinary one. |
| `matchup.most` | 10 | It is never more than this either way. |
| `matchup.double.drive` | 20 | Two men on him all match: while he has the ball, points against his drive … |
| `matchup.double.post` | 20 | … and against his post-up … |
| `matchup.double.reach` | 1.5 | … and × the reaching at him. Half of what the live call does. |
| `matchup.hot` | 5 | The rival coach answers a man with this many points in the half, at a break or a timeout … |
| `matchup.better` | 1 | … when a change is worth this many points, height counted … |
| `matchup.left` | 0.5 | … less this share of what is lost on the man his new minder leaves. |

## Tactics (§6)

`src/match/hoops/tactics.ts`. A knob's full name is `offence.<plan>.<knob>` or `cover.<plan>.<knob>`.
Balanced and Man lean on nothing.

| `offence.<plan>.` | inside | balanced | perimeter | gun | motion | Effect |
|---|---|---|---|---|---|---|
| `rim` | 1.35 | 1 | 0.9 | 1 | 1 | Taste for a shot at the rim, times `decide.rim`. |
| `short` | 1.3 | 1 | 0.7 | 1 | 1 | Short range. |
| `mid` | 1 | 1 | 0.7 | 1 | 1 | Mid-range. |
| `three` | 0.6 | 1 | 1.5 | 1 | 1 | Threes. |
| `drive` | 1.25 | 1 | 1 | 1 | 0.9 | How often he drives, times the usual. |
| `post` | 2 | 1 | 0.4 | 1 | 1 | Posts up, times. |
| `screen` | 1 | 1 | 1 | 0.6 | 1.3 | Calls for a screen, times. |
| `cut` | 1 | 1 | 1 | 1 | 2.3 | Somebody cuts, times. |
| `caught` | 0 | 0 | 0 | 0 | 23 | Points of % on a cutter's man losing him. |
| `passes` | 0 | 0 | 0 | 0 | 2 | More passes wanted before a shot. |
| `early` | 1 | 1 | 1 | 1.6 | 1 | How readily he shoots before that many, times. |
| `push` | 0 | 0 | 0 | 10 | 0 | Points of % on running a break that is on. |
| `boards` | 0 | 0 | 0 | 60 | 0 | An ordinary defensive rebound is run too this often, %. |
| `pace` | 0.92 | 1 | 1 | 1.25 | 1 | Pace bringing it up, times. |
| `loose` | 0 | 0 | 0 | 4 | 0 | Points of % on losing the dribble. |
| `glass` | 3 | 0 | -2 | 0 | 0 | Points of % on offensive rebounds. |
| `gaps` | 0 | 0 | 0 | 0 | 6 | Points of make % on its shots off the catch against a defence that is all zone; a Zone's `zone` (0.5) is its share of that. The ball moves until the zone does not. |
| `run` | 0 | 0 | 0 | 0.6 | 0 | Points of make % for each point of the shooter's Speed over 60 (as played), on a break or a jump shot taken before the passes the offence wants. What a quick squad gains from running. |

| `cover.<plan>.` | man | zone | press | Effect |
|---|---|---|---|---|
| `onBall` | 1 | 1 | 0.9 | How far off the ball the man on it stands, times `defence.onBall`. |
| `offBall` | 1 | 1 | 0.8 | How far off their men the rest stand, times. |
| `sag` | 1 | 1 | 0.7 | How far they sag, times. |
| `zone` | 0 | 0.5 | 0 | How far each is drawn from his man to his place in the zone (`zoneSpots`), 0 to 1. |
| `drive` | 0 | 22 | 0 | Points for the man on the ball against a drive. |
| `help` | 0 | 35 | 0 | Points of % on help coming. |
| `caught` | 0 | -15 | -45 | Points of % on losing a cutter. |
| `pass` | 0 | -0.5 | 0 | Points of % on a pass getting there. |
| `read` | 0 | 0 | 6 | Points of % off a pass for each one the trip has already had over two. |
| `shift` | 0 | 1 | -2 | Points of make % on a shot off the catch for each of those passes: they have the zone moving. |
| `quick` | 0 | 3 | 2.5 | Points of make % on a jump shot, or any shot on a break, taken before the offence has made the passes it wants (`decide.passesWanted`): the defence is still strung out. |
| `cutter` | 0 | 5 | -2.5 | Points of make % on a shot at the rim off the catch, not on a break: a man cutting behind the zone, or into a Press that is all over him. |
| `inside` | 0 | 9 | 0 | Points of make % off a shot at the rim or from short range, not on a break. |
| `size` | 0 | 1.2 | 0 | Points more off such a shot for each point of the contesting man's Strength over 60 (as played). What a strong squad gains from packing the key. |
| `post` | 0 | 25 | 0 | Points for the man guarding a post-up. |
| `flat` | 0 | 33 | 0 | Points of % on each man being caught up the floor by a break. |
| `glass` | 0 | 1 | 0 | Points of % on the offence's rebounds. |
| `over` | 50 | 0 | 40 | On a screen, shares of 100: over … |
| `under` | 20 | 100 | 10 | … under … |
| `switch` | 20 | 0 | 10 | … switch … |
| `hedge` | 10 | 0 | 40 | … hedge. |
| `reads` | 1 | 0 | 1 | 1: Hoops IQ moves those shares (§5.4). |
| `reach` | 1 | 0.7 | 1.8 | Reaching on the ball, times. |
| `pickUp` | 3 | 3 | 1 | Where the ball is picked up in the back court, m. |
| `trap` | 0 | 0 | 1 | 1: a second man comes at it there. |
| `beaten` | 0 | 0 | 12 | How often they are run past at half-way, %. |
| `legs` | 1 | 0.85 | 2 | What running costs the defence, times. |

| Knob | Value | Effect |
|---|---|---|
| `zoneSpots.pg.depth` | 5 | The PG's place in the zone, m from the baseline … |
| `zoneSpots.pg.across` | -1.8 | … and across. |
| `zoneSpots.sg.depth` | 5 | The SG's place in the zone, m from the baseline … |
| `zoneSpots.sg.across` | 1.8 | … and across. |
| `zoneSpots.sf.depth` | 2 | The SF's place in the zone, m from the baseline … |
| `zoneSpots.sf.across` | -2.8 | … and across. |
| `zoneSpots.pf.depth` | 2 | The PF's place in the zone, m from the baseline … |
| `zoneSpots.pf.across` | 2.8 | … and across. |
| `zoneSpots.c.depth` | 2.4 | The C's place in the zone, m from the baseline … |
| `zoneSpots.c.across` | 0 | … and across. |
| `zoneSpots.slide` | 0.35 | The zone slides across by this share of how far the ball is from the middle. |
| `coverFrom.passes` | 2 | `read` and `shift` count each pass of a trip after this many. |
| `press.wait` | 2.5 | The second man waits this far off the ball until it is in play, m. |
| `press.every` | 0.8 | In the back court the press reaches for the ball this often, s. |
| `press.flat` | 1.4 | Whoever is run past stands this long, s. |
| `press.perPoint` | 0.8 | Each point of the handler's Handling over his man's defence moves `beaten` by this, %. |

## The screen (§5.4)

`src/match/hoops/phases/screen.ts`, `screenContest` in `contests.ts`. One a set at most.

| Knob | Value | Effect |
|---|---|---|
| `screen.weight` | 0.7 | How often the handler calls for one: a weight beside his shot, pass and drive. 0 is none. |
| `screen.from` | 5 | He is at least this far from the hoop, m. |
| `screen.bigs` | 3 | Places from this one up set them (0 is the point guard, 4 the centre). |
| `screen.leaves` | 2 | Clock he must have left after the longest it can take, s. |
| `screen.look` | 0.45 | He looks this long after using it, s. |
| `screen.stand` | 0.9 | The screener stands this far from the man he screens, m … |
| `screen.near` | 0.7 | … is set within this of there, m … |
| `screen.by` | 1.8 | … or after this long, s. |
| `screen.pace` | 0.9 | His pace getting there, of his top speed. |
| `screen.shooter` | 61.5 | Going under this Shooting or more is the mistake (as played, after `stat.effect`: about 65 on the sheet). |
| `screen.perIq` | 1 | Each point of the defender's Hoops IQ over 60 (as played) moves this much from under to over … |
| `screen.iqMax` | 15 | … up to this. |
| `screen.overDrive` | 12 | Over: his man is a step behind, points to the drive. |
| `screen.underM` | 2.8 | Under: he backs off this far, m … |
| `screen.underFor` | 0.7 | … for this long, s. |
| `screen.hedgeM` | 1.6 | Hedge: the big man stands this far from the ball, m … |
| `screen.hedgeFor` | 0.9 | … for this long, s, and the roller is alone. |
| `screen.rollOpen` | 25 | Over or under, the roller's man is caught watching this often, %. |

## The post-up (§5.5)

`src/match/hoops/phases/post.ts`, `postContest` in `contests.ts`. His edge is Post (Strength) and height against
Interior defence.

| Knob | Value | Effect |
|---|---|---|
| `post.weight` | 0.5 | How often a man near the basket posts up: a weight beside his other choices. 0 is never. |
| `post.from` | 5.5 | From this close, m (and outside the rim zone). |
| `post.perPoint` | 3 | Each point of edge makes him this much keener, %. |
| `post.shoots` | 45 | How it ends, shares of 100: he shoots … |
| `post.passes` | 25 | … draws a second man and passes to whoever that man left … |
| `post.resets` | 10 | … gives it back out … |
| `post.fouled` | 12 | … is fouled … |
| `post.loses` | 8 | … or loses it. |
| `post.edge` | 0.7 | Each point of edge moves this much from giving it back and losing it to shooting. |
| `post.bonus` | 6 | The shot is this much better, points of make %. |
| `post.time` | 1 | He leans on his man for this long, s … |
| `post.step` | 1 | … moves in up to this far, m … |
| `post.pace` | 0.35 | … at this share of his top speed. |
| `post.leaves` | 1 | Clock he must have left after it, s. |

## Set plays (§7)

Only a side with plays on its sheet uses these; without them no dice are rolled. The plays themselves (who,
where and in what order) are data in `src/match/hoops/plays/book.ts`.

| Knob | Value | Moving it |
|---|---|---|
| `play.call` | 35 | How often a trip that comes to a set runs a play, %, for a side with three in its book (a third as often for each one). Up: more plays, fewer free possessions |
| `play.dead` | 65 | The same from a sideline inbound |
| `play.needs` | 5.5 | Not started with less than this on either clock, s |
| `play.quit` | 2.2 | Given up with less than this, s |
| `play.line` | 0.85 | Pace into the line-up, of top speed |
| `play.pace` | 0.95 | Pace of a man running his route |
| `play.arrive` | 1 | On his spot within this, m |
| `play.setBy` | 1.4 | Lined up or not, the play goes after this, s |
| `play.stepBy` | 2 | A step that has come to nothing after this is over, s |
| `play.screened` | 32 | An off-ball screen leaves the runner's man behind, %. Up: Traffic Jam and Special Delivery work more |
| `play.again` | 9 | … less this for the second screen on the way, which his man is expecting (Traffic Jam) |
| `play.perPoint` | 0.5 | … per point of the runner's Speed and Hoops IQ over his man's Perimeter defence |
| `play.lag` | 1.1 | A man left behind stands this long, s |
| `play.offAt` | 1.5 | The runner is off the screen this near the screener, m |
| `play.cover` | 0.4 | How much of the defence plan's `caught` counts on an off-ball screen: a Press jumps them, a Zone passes them on |
| `play.popped` | 55 | Pop Shop: the big man's defender loses him, % |
| `play.sealed` | 70 | Feed the Big Fella: he seals his man, % |
| `play.perEdge` | 2 | … per point of his post edge |
| `play.sealEdge` | 14 | A sealed post-up, points of edge |
| `play.alone` | 52 | Elbow Room: points to the drive |
| `play.drawn` | 42 | Up High and Pop Shop: points to the drive off the screen, on top of `screen.overDrive` |
| `play.spread` | 40 | With a play on, points of % off help coming to a drive |
| `play.look` | 15 | A shot at the rim or from short range that a play made, not off a lob, is this much better, %. Up: Up High, Elbow Room and Feed the Big Fella are worth more |
| `play.suit` | 2.2 | How well a play suits the five: each point of what its man is picked on, over the five's average rating, is this many points of % on its screen, seal or pop … |
| `play.suitDrive` | 3 | … and points to its drive. Up: a play in the wrong side's book costs more |
| `play.suitFrom` | 1 | The best man for it is this much over the average in an ordinary side, so that side is at nought |
| `play.suitMax` | 10 | No more than this either way counts |
| `play.known` | 5 | Each time they have seen a play this match, points of % off its screen, seal or pop |
| `play.knownDrive` | 1.5 | … and points off its drive |
| `play.knownMax` | 5 | No more than this many times count |
| `play.takes` | 1.1 | Left alone by a man going under, the handler shoots a look worth this many points; otherwise he drives |
| `play.follow` | 0.45 | How far off the man the play is for, and the big man, their defenders stand, times the usual. Up: more cutters are met at the rim |
| `play.reset` | 0.3 | Broken down, they look again after this, s |

Measured with `npm run balance -- --plan src/match/hoops/balance/plays.json`; the results are in
[§7 of the match spec](basketball-live-match.md#7-set-plays).

## Playing the clock (§5.10)

`src/match/hoops/endgame.ts`. "The match" is the last quarter or an overtime.

| Knob | Value | Effect |
|---|---|---|
| `endgame.spare` | 2 | With no more on the game clock than the shot clock and this, s, the last shot is theirs and they hold the ball … |
| `endgame.lastShot` | 5 | … until this long is left, s … |
| `endgame.holdBehind` | 2 | … unless it is the end of the match and they are more than this far behind. |
| `endgame.leadFrom` | 45 | Ahead in the last this-many seconds of the match, they run the shot clock down … |
| `endgame.leadShot` | 6 | … to this, s. With less on the game clock than the shot clock they do not shoot at all. |
| `endgame.look` | 1 | Holding it, the handler looks up this often, s (his man may reach each time). |
| `endgame.hurryFrom` | 45 | Behind in the last this-many seconds, they take the first good shot … |
| `endgame.hurryPace` | 0.9 | … and bring the ball up at this share of top speed. |
| `endgame.threeFrom` | 30 | Three or more behind in the last this-many seconds … |
| `endgame.three` | 3 | … the taste for a three is times this … |
| `endgame.two` | 0.35 | … and for anything else, and for a drive, times this. |
| `endgame.foulFrom` | 24 | Behind in the last this-many seconds, the man on the ball fouls to stop the clock … |
| `endgame.foulBehind` | 8 | … if they are no more than this far behind … |
| `endgame.foulSpare` | 4 | … and would have less than this left after a full shot clock, s. Never on his last foul. |
| `endgame.foulM` | 1.6 | He has to be this close, m … |
| `endgame.foulAfter` | 0.5 | … and the ball to have been caught this long ago, s. |

## The tip-off

| Knob | Value | Effect |
|---|---|---|
| `tip.perPoint` | 0.5 | Added in M2. |
| `tip.maxShare` | 85 | Added in M2. |
| `tip.toss` | 0.9 | Added in M2. |
| `tip.peak` | 3.4 | Added in M2. |
| `tip.gap` | 0.6 | Added in M2. |
| `tip.ring` | 3.6 | Added in M2. |

## Steals and loose balls

| Knob | Value | Effect |
|---|---|---|
| `handle.error` | 1.5 | Added in M2. |
| `handle.perHandling` | 0.15 | Added in M2. |
| `steal.reachRate` | 3 | At each look the handler takes, his man reaches this often, %. |
| `steal.reachPerIq` | 0.1 | Added in M2. |
| `steal.reachM` | 1.2 | Added in M2. |
| `steal.reachWin` | 6 | Added in M2. |
| `steal.reachFoul` | 15 | A reach is a foul this often, %. |
| `steal.reachPerPoint` | 0.1 | Added in M2. |
| `steal.jumpRate` | 3 | Added in M2. |
| `steal.jumpWin` | 18 | Added in M2. |
| `steal.jumpPerPoint` | 0.2 | Added in M2. |
| `steal.outFor` | 1.2 | Added in M2. |
| `loose.tie` | 0.2 | Added in M2. |
| `loose.bounceMin` | 1 | Added in M2. |
| `loose.bounceMax` | 3 | Added in M2. |
| `loose.time` | 0.6 | Added in M2. |
| `loose.reach` | 0.8 | Added in M2. |
| `loose.gatherBy` | 1.5 | Added in M2. |

## The fast break

| Knob | Value | Effect |
|---|---|---|
| `fastBreak.longM` | 2.4 | Added in M2. |
| `fastBreak.push` | 90 | Added in M2. |
| `fastBreak.caught` | 58 | Each man who lost the ball is caught flat this often, %, less `fastBreak.perSpeed` a point of Speed over 60. 50 until M3. |
| `fastBreak.perSpeed` | 0.5 | Added in M2. |
| `fastBreak.caughtFor` | 1 | Added in M2. |
| `fastBreak.trail` | 0.8 | Added in M2. |
| `fastBreak.runners` | 3 | Added in M2. |
| `fastBreak.pace` | 0.95 | Added in M2. |
| `fastBreak.chase` | 1 | Added in M2. |
| `fastBreak.laneM` | 3.5 | Added in M2. |
| `fastBreak.dump` | 65 | Added in M2. |
| `fastBreak.giveUp` | 5 | Added in M2. |

## The basket cut

| Knob | Value | Effect |
|---|---|---|
| `cut.chance` | 45 | Added in M2. |
| `cut.caught` | 40 | Added in M2. |
| `cut.perPoint` | 0.5 | Added in M2. |
| `cut.lag` | 0.8 | Added in M2. |
| `cut.pace` | 0.95 | Added in M2. |
| `cut.toM` | 1 | Added in M2. |
| `cut.hold` | 0.5 | Added in M2. |
| `cut.wait` | 1.5 | Added in M2. |

## The All-Star weekend (`ALLSTAR`)

In `src/match/hoops/allstar/knobs.ts`, a table of its own: nothing here can move a match
([All-Star weekend](basketball-all-star.md)). In an even field one man in four wins. Over 3,000 contests, made blind,
solid or big dunks in both rounds win 22 to 26 in 100, one safe round 16 to 20, and two safe ones about 3. In
round two the lead decides it: ahead, the safe one is right; level or behind, the big one.
Quick suits a slow man in the shootout, steady or slow the others.

| Knob | Value | What moving it does |
|---|---|---|
| `field.men` | 4 | Men in each contest. |
| `dunk.rounds` | 2 | Dunks each man has, a second go after a miss aside. |
| `dunk.strength` | 0.5 | How much of his dunking is Strength; the rest is Speed. |
| `dunk.par` | 70 | A man of this dunking has the chances and scores below as written. |
| `dunk.chanceSlope` | 0.002 | Each point of dunking over par adds this to the chance. |
| `dunk.scoreSlope` | 0.06 | Each point of dunking over par adds this to the score. |
| `dunk.easy.chance` | 0.95 | The safe dunk goes down this often. |
| `dunk.easy.score` | 41 | What the judges give it, out of 50. |
| `dunk.mid.chance` | 0.76 | The solid one. |
| `dunk.mid.score` | 44 | Its score. Up, nobody goes safe or big. |
| `dunk.hard.chance` | 0.46 | The showtime one. |
| `dunk.hard.score` | 47 | Its score. Up, going big every time wins. |
| `dunk.surest` | 0.98 | No dunk is surer than this. |
| `dunk.longest` | 0.2 | No dunk is less likely than this. |
| `dunk.again` | 6 | Points off a second go after a miss. |
| `dunk.repeat` | 5 | Points off a dunk he has already landed tonight. |
| `dunk.missed` | 20 | What two misses in a row score. |
| `dunk.judge` | 0.9 | How far one judge strays from the rest. |
| `dunk.secondHard` | 64 | Dunking he needs for a second big dunk on his list. |
| `dunk.thirdHard` | 76 | And for a third. |
| `dunk.rivalHard` | 0.35 | How often a rival goes big when nothing presses him. |
| `dunk.rivalChase` | 3 | Points behind at which a rival goes big in round two. |
| `threes.racks` | 5 | Racks round the arc. |
| `threes.balls` | 5 | Balls on each. |
| `threes.clock` | 60 | Seconds. A ball still in his hands at the end does not count. |
| `threes.par` | 70 | A man of this Shooting has the chance below. |
| `threes.chance` | 0.52 | The chance of each ball for him. |
| `threes.slope` | 0.0045 | What each point of Shooting over par adds. |
| `threes.surest` | 0.92 | No ball is surer than this. |
| `threes.longest` | 0.15 | No ball is less likely than this. |
| `threes.cold` | 0.1 | Off his chance on the first rack. |
| `threes.warm` | 0.035 | Added on every rack after it. |
| `threes.favourite` | 0.1 | Added at his favourite spot. |
| `threes.tired` | 0.14 | Off the last two racks for a man of no Stamina, none at 100. |
| `threes.quick.ball` | 0.52 | Seconds to take a ball and let it go, shooting quick. |
| `threes.quick.chance` | -0.035 | What quick does to his chance. Nearer 0, quick is right for everybody. |
| `threes.steady.ball` | 0.68 | Seconds a ball, steady. |
| `threes.steady.chance` | 0 | Steady is his normal shot. |
| `threes.slow.ball` | 0.84 | Seconds a ball, slow. |
| `threes.slow.chance` | 0.04 | What slow adds to his chance. |
| `threes.fumble` | 0.1 | A ball takes up to this many seconds longer. |
| `threes.flight` | 1.15 | Seconds a shot is in the air. |
| `threes.bounce` | 0.2 | Seconds before the next ball is there to take. |
| `threes.walk` | 3.6 | Seconds between racks for a man of no Speed. |
| `threes.walkSlope` | 0.02 | What each point of Speed saves. |
| `threes.money` | 2 | What a money ball is worth. |
| `threes.plain` | 1 | What any other is worth. |

The club's side of it is `ALL_STAR` in `src/config.ts`: week 16, the league's top 8, reputation of 3, 1, 0
and 0 for first to fourth (30 supporters a point), and morale of 8, 4, 2 and 2.

## The view (not knobs)

The lab's framing and sizes are presentation, in `src/match/hoops/view/layout.ts`, tested
by `tests/match/hoops/layout.test.ts`: the isometric projection (`TILES_PER_M` 0.375,
`LIFT_PX` 16 px a metre up), the half-court window the zoom is chosen for (`SET_VIEW`), and
how the camera frames and pans (`UP_COURT_M`, `BALL_ROOM`, `PAN_RATE`).
[basketball-art.md](basketball-art.md) describes them.

The art's timings and jump heights (how long a scorer celebrates, how high a rebounder
goes, how fast a dribble bounces) are `ANIM` in `src/match/hoops/view/anim.ts`. They move
the picture only, never the match, so they are not knobs; [basketball-art.md](basketball-art.md)
describes the art.
