# What the Cup pays when the smaller club hosts (25 December 2026)

Issue [#108](https://github.com/ch-leon/big-coach-basketball/issues/108). **Each league's clubs make about what they did
before from the Cup, prizes and match pay together: 3.6% less for a Local club, 2.2% more for a Championship club and 0.5%
less for a Premier club.** Who wins it does not change.

Cup pay follows the host's league ($8,000, $12,000 or $18,000 a match). The lower-league club now hosts, where the draw used
to decide, so a tie between two leagues always pays at the lower rate. On its own that cost every league, so the round prizes
went up, from 1, 1, 2, 3 and 5 times a match to 1, 2, 3, 4 and 7.

5,000 cups under each rule, all 24 clubs in, on the opening clubs' strengths and the quick score rival ties use. The money is
the mean a club a season, and ± is the 95% interval.

| | Before: prize + match pay | Hosting changed, old prizes | Now: prize + match pay | Home ties, before and now | Titles, before and now |
| --- | --- | --- | --- | --- | --- |
| Local | $5,360 ± 107 + $18,972 = $24,332 | $21,512 | $6,303 ± 121 + $17,149 = $23,452 | 0.72, 1.26 | 1.7%, 1.7% |
| Championship | $13,433 ± 209 + $29,371 = $42,804 | $38,363 | $16,974 ± 269 + $26,789 = $43,763 | 0.88, 1.02 | 11.8%, 11.1% |
| Premier | $42,651 ± 311 + $52,790 = $95,441 | $78,097 | $54,027 ± 406 + $40,921 = $94,948 | 1.15, 0.47 | 86.5%, 87.2% |

- **Match pay** is the ordinary pay for the ties, with no home court or Sponsor Board built. A Local club with a bigger home
  court does better than this, because it hosts nearly twice as often.
- **There are 4.1 giant-killings a cup** among 23 ties, so the front page is not rare across the leagues. A club sees its own
  far less often.
- No home edge is in the match yet ([#87](https://github.com/ch-leon/big-coach-basketball/issues/87)). When it lands, small
  clubs should win a few more of these ties, so run this again.

A Cup already offered or drawn under the old hosting rule keeps its old prizes. Both sets are `CUP_PRIZES` in
`src/data/openCupEntry.ts`.

The middle column is the new hosting rule paid at the old prizes, which the script no longer prints: set the new rule's
`CUP_PRIZES` to the old ones to see it.

Run it again: `npx vite-node scripts/cup-hosting.ts -- 5000` (about 20 seconds).
