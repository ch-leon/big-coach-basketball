# Eight League sponsor deals

12 December 2026 · Implemented for testing · [#1300](https://github.com/ch-leon/nrl-sim/issues/1300) · [Deck boundary](https://github.com/ch-leon/nrl-sim/issues/1290)

New Local and Academy Roguelite saves with deck version 9 or later can draw these in a match pick. The existing one-deal limit applies. Holding a card reserves no dates. Playing it locks in the current League match base, payout and the next qualifying fixture IDs in official order. The offer lists the dates, venues and opponents. In Play shows progress, the next fixture and the payout.

| Deal | How to earn it | Match base |
| --- | --- | ---: |
| Clean Sheet | Concede zero once in three League games | 2.5× |
| Travelling Fans | Win once in two away games | 1.5× |
| Packed Hill | Win both of the next two home games | 2× |
| Keep Them Quiet | Concede at most 12 in each of two games | 1.5× |
| Across the Park | Three distinct try scorers in a single game within three | 2× |
| Bench Spark | A bench player comes on and scores within three games | 2× |
| The Local Derby | Win the next scheduled League match against Broken Hill Brollys | 1.5× |
| Steady Hands | Start the same halfback and five-eighth in the same positions three games running | 1.5× |

The Brollys are the existing authored derby opponent. Ordinary Local and Academy clubs can meet them in the Australian Local division. The card requires an actual scheduled fixture against that side. Silver City itself keeps its pinned deck. Neutral games never count as home or away. A forfeit uses a date and earns no progress. A deal ends as soon as it pays or can no longer be met.

The result commit reads the frozen starting sheet, the substitute IDs that actually played and try events for our side. Ambiguous or absent names prove no scorer. Only the first pair of halves or the best count of different scorers needs to survive a save alongside the fixture window. The existing calendar records the scores.

[Unit coverage](../../tests/systems/rogueliteSponsors.test.ts) exercises every offer through signing, save, refusal and resolution. It compares a watched match with a skipped one through the three-game deal, including reload, replay, ledger, news and payout. [Phone coverage](../../scripts/e2e-webkit/screens/roguelite.mjs) checks each offer and the active display at 667 × 375 with larger text. The WebKit run captures `sponsor-terms.png` and `sponsor-progress.png` in the Roguelite artifact folder. Payouts and draw weights remain tuning candidates.
