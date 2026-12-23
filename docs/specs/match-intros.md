# Match intros (#1766)

A broadcast opening for each half: cards, then both sides run out of the tunnel to their spots for the
kick-off. Leon asked for it on 23 Dec 2026 ("a little cinematic intro … almost like in NBA games or NRL
games", and "2nd half needs something similar. At the moment players just appear and it starts").
Presentation only: the match sim, its dice and its results are untouched.

## What plays

| When | Cards | Run |
| --- | --- | --- |
| A big game | Matchup 3.4 s, key men 3.6 s, keys to the game 4.8 s | 3.7 s |
| Any other match | Matchup 2.6 s | 3.7 s |
| The second half | A slab with the score and one line, 2.6 s, while the break plays out | 3.2 s |
| Either half at ×4 or ×8 | Before the match as above; none at half-time | 1.5 s |

**Big games** (Leon, 23 Dec 2026: "big games only"): finals, round 1, and the first time the club meets
an opponent. A save keeps past seasons' leagues but not their draws, so having finished a season in a
league counts as having met its clubs (`metBefore`). In a first season most of the first half of the
draw is therefore new clubs, and gets the full intro.

- **Matchup:** club colours, ladder place and record, form, then round, ground and weather.
- **Key men:** each side's best-rated man on the sheet, his position, rating and top trait.
- **Keys:** the two plans off the approved counter matrix, then the weather or their danger man, then a line from Mick. They describe the plans; they never give odds.
- **Second-half line** (`halfLine`): too many errors, then no line breaks when not in front, then the score.

No intro: a match resumed part-way through (its second half still gets one), the prologue's reunion, the lab,
and golden point, which keeps its huddle. A match left before the kick-off was taken starts again from its intro.

## Getting out of it

A tap anywhere, Skip, Back, Escape, Enter or Space ends the cards and the sides run out. A tap on the
pitch during the run puts them on their spots. The first 350 ms ignore taps, so a double tap on Play Week does not skip it.

The cards also cover the "Kick-off…" wait while the ground is painted; the last one stays up if the
paint is slower than the cards.

## How it holds the match

`LivePlayback` holds the runner on the kick-off tick (`stageRunOn`), draws the sides running from the
tunnel on halfway (`runOn.ts`, a pure function of the snapshot and the time), then lets go. For the second
half `armRunOn` waits for the break to finish and holds its first tick; the coach's kick-off choice and the Plan chip
wait too. `tests/match/view/runOn.test.ts` plays a match with and without it and compares every event.

With reduced motion the cards don't slide and the players fade in on their spots.

## Music

Each intro has a cue whose band comes in as the sides run out (`hit` in `MUSIC_CUES`). The file
starts part-way through for short cards and jumps to the hit on a skip. "Scrum Call" plays before the match and
at the second half; finals keep the anthem's riff. Cuts: `scripts/music-cuts.sh`. The cut points were picked
from volume levels, not by ear.

## Automation

A browser driven by automation goes without the intros unless `localStorage['nrlsim.matchIntro']` is
`on`, so every existing walk still starts at the pitch. `npm run e2e:webkit -- --match-intro-only` turns them on and
checks the full, skipped, short and reduced-motion versions on phone sizes.
