# What the Cup pays when the smaller club hosts (25 December 2026)

Issue [#108](https://github.com/ch-leon/big-coach-basketball/issues/108). **Every league's clubs earn less from the Cup: about
$1,000 less prize money a season for a Local club, $1,900 less for a Championship club and $5,500 less for a Premier club.**
The ordinary pay for
Cup matches falls too, by $1,800, $2,600 and $11,900. Who wins it does not change.

Cup pay follows the host's league ($8,000, $12,000 or $18,000 a match, times 1, 1, 2, 3 and 5 by round). The lower-league
club now hosts, where the draw used to decide, so a tie between two leagues always pays at the lower rate.

5,000 cups under each rule, all 24 clubs in, on the opening clubs' strengths and the quick score rival ties use. The money is
the mean a club a season, and ± is the 95% interval.

| | Prize, draw decides | Prize, lower league hosts | Match pay, before and after | Home ties, before and after | Titles, before and after |
| --- | --- | --- | --- | --- | --- |
| Local | $5,360 ± 107 | $4,363 ± 81 | $18,972, $17,149 | 0.72, 1.26 | 1.7%, 1.7% |
| Championship | $13,433 ± 209 | $11,574 ± 184 | $29,371, $26,789 | 0.88, 1.02 | 11.8%, 11.1% |
| Premier | $42,651 ± 311 | $37,176 ± 280 | $52,790, $40,921 | 1.15, 0.47 | 86.5%, 87.2% |

- **Match pay** is the ordinary pay for the ties, with no home court or Sponsor Board built. A Local club with a bigger home
  court gets back some of what it loses, because it hosts nearly twice as often.
- **Small clubs lose too.** An upset at a Premier club's court used to pay at Premier rates. It now pays at the Local rate, plus
  60 supporters for the giant-killing.
- **There are 4.1 giant-killings a cup** among 23 ties, so the front page is not rare across the leagues. A club sees its own far less often.
- No home edge is in the match yet ([#87](https://github.com/ch-leon/big-coach-basketball/issues/87)). When it lands, small
  clubs should win a few more of these ties, so run this again.

Nothing was changed to make up the difference. The prize multiples in `src/data/openCupEntry.ts` are the place to do it.

Run it again: `npx vite-node scripts/cup-hosting.ts -- 5000` (about 20 seconds).
