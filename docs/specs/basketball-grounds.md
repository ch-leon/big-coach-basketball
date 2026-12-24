# Basketball grounds and facilities

**24 December 2026 · The home court's buildings and arenas (§1) are built
([#86](https://github.com/ch-leon/big-coach-basketball/issues/86)); the rest is design.** [Whole game plan](../plans/2026-12-basketball-whole-game.md).
Numbers marked *(start)* are for testing.

## 1. The home court

It replaces the grandstand and the club pitch. It is always there, stands at the head of the
grounds, and the club's home matches are played in it.

| Level | Name | On the grounds | In the match |
|---|---|---|---|
| 0 | Tin Shed | Corrugated iron, one door, a ute out the front | Folding chairs, one flickering light, a low roof |
| 1 | School Gym | Brick, high windows, a bike rack | Benches on the far side, a borrowed scoreboard |
| 2 | Leisure Centre | Glass front, a car park, banners | Stands on both sides, a canteen queue |
| 3 | The Arena | Full stadium, floodlights, a forecourt | Full tiers, spotlights at tip-off, sponsor boards |

- It does what the grandstand did: gate money and Snags. Prices start at the grandstand's.
- **Home edge.** A full home court is worth up to 3 points of win share *(start)* at level 3, less
  at lower levels and with empty seats. It never applies at a neutral venue. The harness measures it.
- Away matches use the host's level: league 1 clubs mostly 0 and 1, league 2 mostly 1 and 2, league 3 2 and 3.
- As built: `src/systems/homeCourt.ts` picks the level and how full it is. Your crowd is the gate; a
  rival's level is fixed by its league and name, two clubs in three having the likelier one, and its
  crowd is 45% to 95% *(start)*. The spotlights fade in the first two seconds, and the shed's light
  stays steady for anyone with reduced motion on. The home edge is not built.
- The arena art takes a level and a crowd share. It changes no roll. The home edge goes on the team sheet.
- The Stamina drill, The Stairwell of Regret, moves here from the Team Gym: they run the stands.

## 2. The other eleven

One currency or drill each, as in the [club loop](club-loop-stage-1.md), plus one effect the coach
notices. Stats still grow only through XP and drills, up to each player's ceiling.

| Place | Makes or trains | What the coach notices, by level |
|---|---|---|
| Outdoor Court (was Training Paddock) | Electrolytes; Speed, Handling | Hosts the 3x3 |
| Shooting Cage (replaces Team Gym) | Electrolytes; Shooting | The shooting drill, moved from the Coach's Office |
| Weights Room | Electrolytes; Strength | |
| Film Room (was Video Room) | Smarts; Hoops IQ | Scout report: 1 their main scorer, 2 their plan, 3 what they do when behind |
| Coach's Office | Smarts; weekly morale, as now | Live calls on offer: 2 with none, then 4, 6 and 8 |
| Physio Centre | Ice baths | Starting legs after a busy week: +3, +6, +9 *(start)* |
| Medical Bay | | Injuries heal sooner, as now |
| Canteen | Snags | Morale, as now |
| Academy | Smarts | Recruit quality, as now; the height range narrows from 10 cm to 7, 5 and 2 |
| Scout Office | Smarts; recruit quality, as now | Imports on the list: 1 with none, then 2, 3 and 4 |
| Sponsor Board | Snags | 3, 5 or 8 sign spaces; signed sponsors' boards show courtside |

**Levels have to be worth buying.** A drill trains up to 3 players today at every level. It becomes
3, 4 and 5 by the building's level *(start)*, so level 3 trains a whole five. In the rugby game a
development-first coach won 2.4 fewer games over five seasons than a balanced one
([evidence](../status/2026-12-spending-strategies.md)).

**Every Build card says one thing in plain words**, for example "Level 2: the scout report shows how
they play". If a level has nothing to say, it should not be for sale.

## 3. Layout

- The home court sits where the grandstand and pitch were, about twice the size of any other building.
- The other eleven use the existing plots.
- Players are seen where they train: shooting in the cage, running the stands.
- Matchday changes the place: cars, a queue, lights, and an away bus.

## 4. Open

- Whether each level needs new art for all eleven, or only the home court in milestone 1.
  *Recommendation:* only the home court; the others keep their three existing sizes with basketball props.
- Whether you can walk inside the home court between matches. *Recommendation:* not planned.
