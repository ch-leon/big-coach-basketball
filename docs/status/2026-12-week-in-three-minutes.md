# How long a week and a season take

For [#100](https://github.com/ch-leon/big-coach-basketball/issues/100). The targets are a week in under three
minutes and a season in about an hour, watching Highlights.

**Still to do:** nobody but the builder has timed a season on a phone. The table at the end is for that.
Everything above it was measured by a script in a desktop browser at a phone's size, 25 December 2026.

## Measured

| What | Time or count |
| --- | --- |
| A club match in Highlights at ×1, playing on at once at each stop | 105 s, 4 stops (one match) |
| The highlights alone, 200 matches in the lab | median 94 s ([basketball-art.md](../specs/basketball-art.md#highlights)) |
| The same match in full | median 594 s in the lab |
| Matches in season 1 (25 weeks) | 18 |
| Everything else in the season, tapped by a script with no reading | under 30 s |

So the matches of a season come to about 31 minutes at ×1. An hour leaves about 29 minutes, a bit over a
minute a week, for reading, choosing and building. That part is a coach's own time and no script can measure it.

## What stops the coach in a season

Counted by `npm run e2e:club -- --quick`, one season before and one after. Each run is a new career with its own luck.

| Stop | Before | After |
| --- | --- | --- |
| A decision due this week | 7 cards | 8 cards |
| A decision that could wait, or "take the default" | 6 | 0 |
| Entries closing (Skills Camp, Open Cup), and before, mission offers too | 5 | 2 |
| Taps to skip a match once it is on screen | 2 | 2, or 1 when Result only was the last choice |

The two entries stay because each comes once a season and does not come back.

## The slowest parts

1. The matches, about half the hour.
2. Picking the highlights plays the match out unseen: 0.2 to 0.3 s on a computer at the tip and after each
   call or change of plan. A phone will take longer; it has not been measured on one.

## Timed by a person

| Who (not the builder) | Phone | Season | A usual week | Slowest parts |
| --- | --- | --- | --- | --- |
| | | | | |
