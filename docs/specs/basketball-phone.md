# Matches on a phone (25 December 2026)

Issues [#43](https://github.com/ch-leon/big-coach-basketball/issues/43) (how a match runs and handles on a phone) and
[#42](https://github.com/ch-leon/big-coach-basketball/issues/42) (a seed is the same match on every browser). Nothing here changes a match result.

## What counts as good enough

| | The bar | Checked by |
| --- | --- | --- |
| Smooth | On a processor slowed 6 times, 99 frames in 100 of a whole match have the game's work done inside 16.7 ms, and none takes over 100 ms | `scripts/phone-lab.mjs` |
| Fingers | Every button and field is at least 44 px each way | `scripts/phone-lab.mjs` (the lab, its cards and the coach's calls) |
| Clear | None is drawn under the notch or the home bar, at 390 × 844 and 844 × 390 with an iPhone's insets, 375 × 667 and 667 × 375 | the same |
| Less motion | With the device's setting on: no slow motion, lean, shake, flash, spark, dust or trail, no jumping crowd, no rising pop-ups | by hand, with `--calm` |
| Same match | 20 seeds, every plan and the set plays among them: every event, every tick and the last snapshot are the same to the bit in Node, Chromium and WebKit | `npm run same-match`, `fork-same-match.yml` |

A slowed computer is not a phone. These runs leave out what the graphics chip does, the heat and the battery. Whether a
match is smooth on a real phone is for the play-test, [#104](https://github.com/ch-leon/big-coach-basketball/issues/104).

## What was measured

A whole match, Red v Blue at ×1, in Chromium at 390 × 844 on a cloud computer. Milliseconds.

**In real time** (seed 1, ten minutes, before the painting change): the page kept 60 frames a second.

| Slowed | The game's work: half / 95% / 99% of frames | Everything the page did, on average | Frames over 50 ms |
| --- | --- | --- | --- |
| 4 times | 1.6 / 5.3 / 8.5 | 6.9 | 0 of 35,351 |
| 6 times | 2.3 / 7.8 / 12.7 | 9.9 | 13 of 35,183 |

**Frame by frame, before and after** painting three new pictures a frame and letting the rest wait up to two ([#179](https://github.com/ch-leon/big-coach-basketball/issues/179)), slowed 6 times:

| Seed | Frames over 16.7 ms | Worst frame |
| --- | --- | --- |
| 1 | 140 → 97 of 35,338 | 87 → 61 |
| 2 | 121 → 73 of 35,666 | 70 → 52 |

How many frames go over moves with how busy the computer is, so main and the change were played at the same time.

**The slowest causes.** Of 2.3 ms of the game's work in a frame at 4 times, dressing the players takes 1.1: reading a kept
picture, or painting a new one (0.5), then handing it to the graphics chip (0.2). Phaser's drawing takes 0.5. The match
itself takes under 0.1. Outside the game's own code the browser spends about 1.3 on styles, for the scoreboard and the panel.

**In a club match** (its first 40 seconds, 844 × 390, slowed 6 times): no frame over 50 ms, 95% of the game's work inside 13.5 ms.

## The same match on every browser

| Where | Node | Chromium | WebKit | Same 20 matches (246,210 ticks) |
| --- | --- | --- | --- | --- |
| Linux, on GitHub | 22.23 | 141 | 26.0 | yes |
| Mac (Apple chip), on GitHub | 22.24 | 141 | 26.0 | yes, and the same as Linux's |

That WebKit is Safari's engine, not Safari on an iPhone. The matches are the same although the engines round differently: on Linux Node and Chromium differ on `sin`, `cos` and `pow`, and
Node and WebKit on those and thirteen more. With `Math.sin` put back in the sim as a trial, seeds became different matches (seed 1 finished 31-36 in Node and
47-42 in Chromium, apart from tick 4,824), so the check sees what it is for. `hoops/exact.ts` is what prevents it.
Run it again when the sim's maths change: `gh workflow run "Fork same match" --ref <branch>`.
