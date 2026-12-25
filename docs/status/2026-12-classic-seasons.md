# Does going to the Concrete Classic win matches? (25 December 2026)

Issue [#175](https://github.com/ch-leon/big-coach-basketball/issues/175). **No. A club that sends its bench men finishes
level with one that stays home. A club that sends its best four may be a shade better off: 0.15 more wins in 14, which is
still inside the luck.**

600 careers, each played three times to the end of its first regular season in the Local League. Only the answer in Week 2
differs. Our matches are the real match, rivals play each other on the quick score, and level points are spent as they come.
The number after ± is the 95% interval of the difference from staying home.

| | Wins of 14 | Margin a match | Ladder place | Classic games won of 3 | Classic titles | Men hurt a trip |
| --- | --- | --- | --- | --- | --- | --- |
| Stays home | 7.68 | 0.94 | 3.81 | | | |
| Sends the 6th to 9th men | 7.67 (-0.01 ± 0.15) | 1.05 (+0.11 ± 0.18) | 3.74 (-0.07 ± 0.17) | 1.30 | 6.7% | 0.10 |
| Sends the best four | 7.83 (+0.15 ± 0.16) | 1.26 (+0.33 ± 0.20) | 3.54 (-0.27 ± 0.18) | 2.39 | 48.7% | 0.10 |

- **The best four are not quite free.** Their margin and ladder place are better than luck allows, by a third of a point a match
  and a quarter of a place. The wins are not.
- **XP is not the lever it looks like.** With 20 XP and 5 a win in place of 30 and 10, the first 300 careers gave the same result
  (+0.18 ± 0.19 wins for the bench, +0.20 ± 0.21 for the best four), so the numbers stayed as the spec has them. That sample's
  clubs that stayed home were a little unlucky: on 300 fresh careers the gaps were -0.08 and +0.10.
- **Bench men win less than half their games** (1.30 of 3) for a new Local club, whose bench is thin. A four worth sending gets
  better as the squad does.
- It was measured before the home crowd (#87), imports (#105), growing juniors (#106) and set plays (#123) were in the game.
- The lineup was never picked again, so extra XP could not win a bench man a starting place.
- It covers one season from the opening squad. What five seasons of going adds up to was not measured.

Run it again, a few at once: `npx vite-node scripts/classic-seasons.ts -- 75 0 > a.jsonl`, then
`npx vite-node scripts/classic-seasons.ts -- --read a.jsonl b.jsonl`. A season takes about four seconds.
