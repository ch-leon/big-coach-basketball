# The All-Star weekend

Last updated: 2026-12-25. Status: built, [#110](https://github.com/ch-leon/big-coach-basketball/issues/110).

Agreed by the owner on 24 December 2026 as part of [seasons §4](basketball-seasons.md#4-all-star-weekend).
Every number here is in the [tuning reference](basketball-tuning.md#the-all-star-weekend-allstar).

The dunks are the best thing to look at in the game. This gives them a night of their own, and gives
the coach something to decide while he watches.

## 1. When, and who goes

- Week 16 of every season. No league round falls in it; a Cup round can.
- Two contests. We may send one man to each, and the same man may do both.
- He must be **fit** and in our **league's top eight** for it: Strength with Speed, half each, for the dunks;
  Shooting for the shootout. Men who are hurt, banned or away are left out of the ranking.
- The other three places go to the best three men at the other clubs in the league.
- Entry is on Season, Events. It is final. It joins the other entries in the reminder that comes before the week is played.
- **What it costs.** He misses a game that week: the entry says which. The lineup covers for him, and says where he is. He trains as usual.
- When nobody qualifies, the row says so.

## 2. The dunk contest

Four men, two rounds. In round two whoever is last goes first.

Each time our man is up, the coach picks one of three dunks:

| | Goes down | Judges give, of 50 |
|---|---|---|
| Safe | 95 in 100 | about 41 |
| Solid | 76 | about 44 |
| Showtime | 46 | about 47 |

These are for a man of 70. A better dunker lands more and scores a little more, and has more big dunks on his list. The odds are in
words ("Should land it", "Mick can't watch"), never as a percentage.

- A miss may be tried **once more**, for 6 fewer. A second miss scores about 20.
- A dunk he has **already landed** tonight scores 5 fewer.
- Level on points: the better single dunk wins, then a coin toss.
- Rivals pick for themselves: big when they are behind, safer when they are ahead.

**The choice must be a real one.** In an even field one man in four wins. Made blind, safe twice wins about 3 in 100,
one safe round 16 to 20, and solid or showtime in both 22 to 26. In round two the score decides it: ahead, safe is right; level or behind, showtime is.

## 3. The three-point shootout

Four men, five racks of five balls, 60 seconds. Our man shoots last. Before he starts, the coach picks:

- **Where the money rack goes.** Every ball on it counts 2, as the last ball on each other rack does. The first rack is shot cold, every man has a favourite spot, and arms tire on the last two racks when Stamina is low.
- **How fast he shoots.** Quick costs a little form. Slow is his best form, but the clock may beat him. Steady is between.

Speed carries him from rack to rack, so quick suits slow men and steady or slow suits the rest. Words say what each choice comes to for him.

## 4. Prizes

| Place | Supporters | Morale | Honour |
|---|---|---|---|
| 1st | 90 | 8 | a line on his record |
| 2nd | 30 | 4 | |
| 3rd, 4th | | 2 | |

No cash, no stat gain, and nothing to bet on. His season figures, the league's and the match engine are untouched.

## 5. Watching it

- On the match's own court, in the match's own dunks, with the slow motion, the judges' cards, racks that empty and the crowd.
- A minute to a minute and a half. **Skip** finishes it at once with the picks he has made; his man picks the rest himself.
- **Save and exit** leaves it. Each pick is saved as it is made, so it is picked up at the same place with the same luck.
- A contest nobody goes back to is finished the same way when the week is played.
- To watch one without a career: `/#hooplab?star=dunk` or `/#hooplab?star=threes`; `&seed=` picks the night.

## 6. How it is made

- `src/match/hoops/allstar/` holds the contests and knows nothing of the club. The rules (`dunks.ts`, `threes.ts`) are pure: a seed, a field and the picks give the
  result. The show (`show.ts`) plays that result; it decides nothing.
- Each contest has its own seed, made from the career's without rolling it. A rival's luck in round one does not move with our picks.
- The numbers are `ALLSTAR`, a table apart from the match's, so nothing here can change a match.
- `src/systems/allStar.ts` says who may go and what he wins; `allStarCommit.ts` applies it to the career. `src/scenes/allStar.ts` joins the two.
- The save gains two optional parts: `allStar` (the latest weekend) and `allStarWins` on a man. A career without them opens as before.

## 7. Delivery

| Piece | Issue |
|---|---|
| The dunk contest | [#170](https://github.com/ch-leon/big-coach-basketball/issues/170) |
| The three-point shootout | [#171](https://github.com/ch-leon/big-coach-basketball/issues/171) |
| The weekend in the club's season | [#172](https://github.com/ch-leon/big-coach-basketball/issues/172) |

## 8. Not in it

An All-Star match, a skills challenge, fan votes, and rivals' results in the news.
