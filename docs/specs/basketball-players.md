# Basketball player management

**24 December 2026 · Design. Built so far: the rotation board's screen (§1) and the first version of promises and moods (§2).** [Whole game plan](../plans/2026-12-basketball-whole-game.md).
Promises, imports, growth and press answers are specified in
[club features](basketball-club-features.md) §3 to §5 and §7; this adds what joins them up.
Numbers marked *(start)* are for testing.

## 1. The rotation board

One screen: five positions, each with a starter and a backup, and a minutes bar for every man.

- Drag a bar in half-minute steps. The five bars at any time add up to 40 player-minutes for an
  8:00 match; the board keeps the total right by taking from the man who shares the position.
- Tight, Standard and Deep stay as one-tap presets.
- Each man shows his promise, his likely legs at full time and any foul worry.
- It warns before it hurts: "Marsh was promised 20% of the match. This gives him 12%."
- **Do it for me** fills the board from ratings, legs and promises, and is the default for a new coach.

**The engine** takes an optional minutes target for each man in place of the preset's stint and rest.
Legs, foul trouble, fouling out and the blowout rule still win over the plan. With no targets, a
match is unchanged. Accept: over 400 even matches, each man's average is within 30 seconds of his target when he does not
foul out or get hurt *(start)*. Built in [#94](https://github.com/ch-leon/big-coach-basketball/issues/94): within 29 seconds for a
starter asked for 2:00 to 7:00. Asked for more, his legs win; asked for less, he still starts and is due to finish
([live match §6.3](basketball-live-match.md#63-rotation)).

**As built (#95).** The board is Matchday ▸ Minutes ([minutes.ts](../../src/ui/screens/minutes.ts)). Each position has one bar
between its two men, so the total is right by construction. The minutes belong to the place, not the
man: swap two men and the bars stay. Tap a man then another to swap them; players outside the ten
come in through Lineup. The rules are in [match/club/minutes.ts](../../src/match/club/minutes.ts):

- A preset shows as the minutes it measures out at: 6:30, 6:00 and 4:30 for a starter. Choosing one clears the coach's own minutes.
- Likely legs is a forecast from Stamina, starting legs, minutes and plan, held to within 8 points of the match's average by a test, on the presets and on the coach's own minutes.
- "Do it for me" picks the best side, then gives a starter 5:30 plus 6 seconds for each point he is better, up to 7:00, less if his legs would not last.
- **The match plays to the board.** `hoopsSides` (`src/match/club/sheets.ts`) hands the coach's own minutes and backups to the engine; a preset is handed on as a preset, so those matches are unchanged. With nobody from the club to back a starter up, his minutes are the whole match, on the board too, and a volunteer only comes on when he has to.
- Each man's promise shows as his least share, and a change that breaks one is held until the coach confirms it (#96). Foul worry is not shown: the club keeps no foul history to base it on. A new club starts on Standard, not on "Do it for me".

## 2. Promises and moods

As [club features §3](basketball-club-features.md#3-promised-minutes-and-moods). The first version
ships with the rotation board, because the promise only bites when the coach sets the minutes.

## 3. Recruiting by need

The build spec is [basketball recruiting](basketball-recruiting.md) §4.

The Recruit screen opens on what the side lacks, worked out from the five and bench:

- **What you lack:** the weakest two of shooting, size, ball handling, defence at the rim and depth.
- **Each player:** what he fixes, whose minutes he takes, and whether that breaks a promise.
- **Fit with your plan:** a shooter for Perimeter, size for Inside, legs for Run and gun and Press.
  Shown only once the engine work has measured fit.

No hidden score. Every line names the number it came from.

## 4. How much one player matters

A 20-point gap across the squad should win 70 to 75% of matches, and measures inside that today.
Improving one stat on one man barely showed before this. By simple shares, one starter 20 points better than the
man he replaces is worth about 3 points of win share (a fifth of the minutes at 70% of the match).

**Targets:** at least 3 points for that signing, and up to 5 when he fills the side's weakest
position; the 20-point gap stays at 70 to 75%. If both cannot hold, the gap wins.

**As built (24 December 2026, [#92](https://github.com/ch-leon/big-coach-basketball/issues/92)).** A better starter clears 3 points in every
position and the 20-point gap holds. Filling a hole is worth 2.5 to 5.6, about 4.4 on average. The
target hoped it would be worth more than improving an ordinary place, and it is not (about 5.8). Win share,
2,500 matches a row with the luck of the shots taken out, 60 v 60 (even: 50.4%), ±0.8:

| | Point guard | Shooting guard | Small forward | Power forward | Centre |
|---|---|---|---|---|---|
| His starter 20 better | 55.8% | 54.7% | 55.9% | 57.3% | 57.4% |
| … is worth (±1.1) | +5.4 | +4.3 | +5.5 | +6.9 | +7.0 |
| His starter 20 worse | 44.8% | 47.9% | 45.9% | 46.5% | 45.1% |
| … so filling that hole is worth (±1.1) | +5.6 | +2.5 | +4.5 | +3.9 | +5.3 |

A squad of 70s beats a squad of 50s 73.8% of the time. The shooting guard's hole measures under 3 and
is not shown to reach it. Before, the point guard was worth about 6 and either wing 2 to 3, because the point
guard kept the ball and a good shooter did not get it often enough. Now he shares it more (`decide.lead`), and the ball
finds the better shot more surely (`decide.evPower`).

**One stat, one man.** 15 points on one stat of one starter, in his own box score, 1,500 matches a row:

| | Point guard | Centre |
|---|---|---|
| As he is | 5.10 points, 0.90 rebounds, 1.16 turnovers, 5:51 on court | 3.76 points, 3.76 rebounds, 5:59 on court |
| Shooting | **5.84 points** | **3.98 points** |
| Handling | **0.95 turnovers** | not shown |
| Strength | **1.04 rebounds** | **4.18 rebounds, 4.13 points** |
| Hoops IQ | **1.02 rebounds, 1.06 turnovers** | **4.20 rebounds** |
| Speed | 5.34 points (nearly) | **4.25 points, 60% of his shots, not 56%** |
| Stamina | **6:14 on court, 5.55 points** | not shown |

Bold is two standard errors or more. Every stat shows, or nearly, for the guard; Handling and Stamina are not shown for the centre. A match is short, so these are small numbers: a coach sees them over a season,
not in one night. Stamina showed nowhere until a fitter man was left on longer before his rest
(`rotation.perStamina`). Nobody is taken off sooner for being unfit: that hid a side's weak spot,
because he then played less.

## 5. Morale in the match

Moods must reach the court or they only change contracts. A side's average morale moves its
starting stats by up to 2% each way *(start)*, the men's own mood counting most for themselves. Accept: the
whole range is worth no more than 4 points of win share.

## 6. Records

- **This season:** games, minutes, points, rebounds, assists, steals and blocks a game; shooting
  percentages; league leaders in five categories.
- **Awards night** after the grand final: best player, best five, best defender, most improved, best
  junior, and best off the bench. Winners come from the numbers, and the card says which.
- **For ever:** club records, career totals, and a jersey hung in the rafters for a man with 100 games *(start)* or
  two titles. It hangs in the home court during matches.

Rival fixtures that nobody watches need box-score lines too, or the leaders are only our own men.
The quick score model shares its points among the men by rating, position and minutes, and is
checked against the live sim's averages.

Built to [basketball-season-stats.md](basketball-season-stats.md), all but the records kept for ever.
