# The Concrete Classic: 3x3 before the season

Issue [#109](https://github.com/ch-leon/big-coach-basketball/issues/109), from
[club features §8](basketball-club-features.md#8-3x3-pre-season-tournament). **Built.** Numbers marked *(start)* are starting
points, and live in `CLASSIC` (`src/data/classic.ts`).

## 1. What the coach decides

Which four go, and how do they play: **Inside, Outside or Fast**? Or stay home. It happens once a season, in Week 2, when
no club has a match. Entry is free, and the results come back straight away.

It is a run for the men who don't get one. Every club sends bench men, so a good bench has an even chance and a star
is a clear favourite. The star is also the man you can least afford to lose for a fortnight.

## 2. The rules

| | |
| --- | --- |
| When | Week 2. The offer closes when the week does |
| Who | Four fit men from the squad: the first three start, the fourth is the sub. Not a junior, a man who has left, an injured man or a man already booked elsewhere |
| Field | Your club and the other seven in your league. Each rival sends its 6th to 9th best men |
| Format | Eight clubs, three rounds. Win and go on. Lose and you still play for a place, so you always get three scores |
| Score | First to 21, or whoever leads after 10 minutes. Never a draw |
| Cost | The four don't train that week (a mentoring lesson waits a week), and start the club's next match 10 legs down *(start)* |
| Injury | One roll for each man for the whole day, at his ordinary chance for one match |
| XP | 30 base XP each *(start)*, plus 10 for each win *(start)*, with the usual age and trait multipliers |
| Winning it | 60 supporters *(start)* and a line in History |
| Never | Cash, cap room, a player, a ladder point, a statistic, or a roll of the career's own dice |

Going gives up 10 XP of training, so a man who loses all three games is 20 base XP ahead, and a man who wins all three is 50
ahead. Skills Camp gives 70 and costs a league match.

The club's next match is usually the Week 4 trial (Week 3 in a Champions Series year), so the tired legs cost little, and
a man hurt for a week or two is usually back for it. The price is small, and so is the prize. Over 600 seasons, always sending bench men finishes level with staying home, and always sending the
best four is 0.15 ± 0.16 wins better ([measured](../status/2026-12-classic-seasons.md)).

## 3. How a game is scored

A side's **strength** is the average of its men, with the three starters counting 0.3 each and the sub 0.1 *(start)*. A man's
number is his overall rating, plus a **fit** for the style:

| Style | Reads |
| --- | --- |
| Inside | strength and height |
| Outside | shooting and handling |
| Fast | speed and stamina |

Fit is how far the four's number for that style sits above or below their average over the three styles, times
0.35 *(start)*. Height counts 1 point for each 2 cm over
195 cm *(start)*. So the right style depends on the four you pick, and the same style is not always best. The entry card
shows each style's fit as Good, Fair or Poor.

The margin is the gap in strength times 0.35 *(start)*, plus a bell-shaped spread of 5 points *(start)*, rounded, at
least 1 and at most 15. The winner scores 21, or 13 to 20 in the three games in ten *(start)* where the clock runs out first.

Its dice come from the career's seed, the season and the club through `cyrb53`, never from `rngSeed`. So entering or staying
home leaves every later match exactly as it was, except through the men themselves.

## 4. What the coach sees

- **SEASON, Events** lists it in Week 2, like Skills Camp and the Cup, and the closing reminder names it.
- **The entry card**: the four places, the three styles with their fit, the cost and the reward in one line each, then
  Enter or Stay home.
- **The report**: three scores with who they were against, where you finished, a two-line story, and each man's XP, with
  anyone hurt named first. The same report opens from Events for the rest of the season.
- **History** gets a line for a title.

Any four fit men can go. A rival without nine signed men counts as six points under its strength.

## 5. What is saved

One record a season in `GameState.classics`, oldest first: season, `entered` or `home`, and for a day out the style, the four
men (id, name, XP and weeks hurt), the three games and the place. A season without a record was never answered, which plays the
same as staying home. The save is refused if the place does not follow from the scores. The record is
written in the same change as the XP, supporters and injuries, so a reload never pays twice.

A player gets `classicLegs` when he goes. It is cleared for everyone after the next match the club plays (a forfeit does not count),
and for a man who leaves.

## 6. Pieces

1. Rules, score model, save and their tests.
2. Entry card, report, Events row, reminder and History line.
3. Clubs that always go against clubs that never go, over whole seasons: ladder place and win share level within luck.

## 7. Not in this version

A watched game. It needs one hoop, three a side, a check-ball restart and its own knobs, which is a project the size of a match
slice.
