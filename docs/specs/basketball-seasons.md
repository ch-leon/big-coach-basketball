# Basketball seasons and competitions

**24 December 2026 · Design, not built.** [Whole game plan](../plans/2026-12-basketball-whole-game.md) ·
[Competition contract](career-competitions.md). Numbers marked *(start)* are for testing.

## 1. The year

The 25-week calendar stays. The best-of-three final later makes it 27.

| Weeks | What is on | The choice |
|---|---|---|
| 1, 4 | Trials | Look at the bench |
| 2 | 3x3 tournament ([club features §8](basketball-club-features.md#8-3x3-pre-season-tournament)) | Which four go |
| 5 to 23 | 14 league rounds | Plan, rotation, calls |
| 7, 10, 13, 16, 19 | The Cup | Rest the starters or chase it |
| 16 | All-Star weekend | A star's night, or the Cup game |
| 24, 25 | Semi-final, grand final | |

Three leagues of eight: Local, Championship, Premier. Two points a win and none for a loss, then points
difference, points scored, and results among the tied clubs, as in the
[competition contract](career-competitions.md). No draws. A title opens the next league and the
coach chooses when to go up.

## 2. Rivals with a personality

**Built** ([#90](https://github.com/ch-leon/big-coach-basketball/issues/90)). How each club plays and how it was
measured is in the [club list](basketball-clubs.md).

Twenty-four clubs: the 23 on the [club list](basketball-clubs.md), and the coach's own.

- **A style that fits the club**: an offence, a defence, a rotation, and what changes when they are
  behind. Longnecks play Inside; Mozzies press when they are behind.
- **A named coach** with a line before and after the match.
- **A squad built for the style**, so a good read of it is worth something.
- **One main rival**, the club that beat you in a final or a close match. The game remembers the
  score between you and says so.

The style is fixed through a season. The Film Room's scout report shows it from level 2; before that
the coach learns it by playing them. The starting plan is already on the team sheet. What they change
to when well behind at a break shows from level 3, and the commentary says so when they do. Accept: across a simulated league no style wins more than
53% at equal ratings.

## 3. The Cup

**Built** ([#108](https://github.com/ch-leon/big-coach-basketball/issues/108)).

The existing Open Cup rules carry over, with one change: five rounds, all clubs may enter, one entry
a season, and a neutral final.

- **The change:** the lower-league club hosts, where today the draw decides. The Arena sides have to
  visit the Tin Shed. Two clubs from the same league still go by the draw. Cup money follows the host's
  league, so the change alone would have cost every league. The round prizes went up to make up for it, from
  1, 1, 2, 3 and 5 matches to 1, 2, 3, 4 and 7 *(start)*, which leaves each league's Cup money within 4% of what it was
  ([measured](../status/2026-12-cup-hosting.md)).
- A win over a club from a higher league is a **giant-killing**: 60 more supporters *(start)*, whoever does it,
  a front page over the match report and a line in News. The bracket marks each one. A walkover is not one.
- The cups a club has won stand in the far corner of its home court, up to three.
- As built: the draw saves each club's league (`leagueRanks`), so a host never changes later. A cup already
  offered or drawn under the old rule keeps it to the end of that season. `src/systems/giantKilling.ts` reads a
  giant-killing off the saved tie, and the prize is a reward policy like the others.

## 4. All-Star weekend

Agreed by the owner on 24 December 2026, for milestone 2. Week 16. Each league holds one. Two events, each about a minute.

**Who goes.** Up to one man an event, if he ranks in the league's top eight for it: dunks and
Strength with Speed for the dunk contest; threes for the shootout. If our club has a Cup game that week, he misses it.

**Dunk contest.** Four men, two rounds. For each dunk the coach picks one of three from the man's
list, easy to hard. Harder scores more and misses more; the odds are shown in words. Repeating a dunk
scores less. A miss may be tried once more for a lower score. It uses the dunks in `src/match/hoops/view/show/`.

**Three-point shootout.** Four men, five racks of five. The coach picks where the money rack goes
and how fast he shoots: quick risks form, slow risks the clock.

**Prizes.** Supporters, morale and an honour on his card. No cash and no stat gain *(start)*. Results come
from their own seed and touch no league statistic. There is nothing to bet on.

## 5. Finals

Milestone 1: top four, single games. The higher seed hosts a semi-final and the grand final is
neutral, as now. Milestone 3: a best-of-three grand final, with the higher seed at home in games 1 and 3, as
[club features §6](basketball-club-features.md#6-best-of-three-final).

## 6. The end of a career

The [Champions Series](career-competitions.md) and career score carry over: win the Premier title,
then enter the
Premier again and beat its strongest other club over three games. After it, the career carries on.

**A wall at the top.** A strong club must not cruise. In order, each switched on only if the measured
seasons need it: rivals sign in answer to a champion, and the news says so; renewals cost a champion
more; clubs bid for men in their last year. Opponents are never made stronger in secret.
Accept: in simulated careers, a well-run Premier club wins the title in 35 to 55% of seasons *(start)*.

## 7. Open

- Which five clubs are added.
