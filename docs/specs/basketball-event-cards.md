# Basketball weekly event cards

**Status: written and tested, not switched on (#38).** Nothing imports the deck into the
club game. The club game still draws its own cards from `src/data/events.ts`.

The deck is `HOOPS_EVENT_CARDS` in `src/match/hoops/words/events.ts`, made of three files:

| File | About |
|---|---|
| `eventsStadium.ts` | The building: floor, roof, rims, clocks, canteen, volunteers, trips away |
| `eventsPlayers.ts` | The squad: juniors, imports, old legs, slumps, shoes, the group chat |
| `eventsTown.ts` | Everyone else: referees, sponsors, the internet, the board, the town |

## Rules the cards follow

`tests/match/hoops/events.test.ts` checks each of these.

- The shape is the club game's `EventCardDef`, imported as a type only.
- Every choice is better than each other choice on at least one currency, so none is free
  of a cost somewhere. A listed chance counts by its odds.
- No amount, chance, length of time or run of text goes beyond the furthest the club
  game's cards go.
- The answer taken when a card is ignored never spends the club's money.
- Money quoted is money moved, and money moved is quoted.
- No footy words and no betting words. Businesses are described, not named after anyone.

Written by hand and not checked by a test: the tone ([tone.md](../hub/tone.md)), and a mix of
moods, and that nothing unsuitable for children is advertised to the juniors. Most cards are light. A few are not meant to be funny first: the junior referee, the
nan in hospital, the scorer's last game, the shoes families can't afford.

## For whoever switches them on

- **Imports.** The deck can pick a star, a youngster or a veteran, but not an import, so
  the import cards are about visitors. A new subject rule would allow cards about our own.
- **Height.** A player's height is fixed when he is made (live match spec §3.1), so the
  growth-spurt cards say "a junior" and never name the one who grew.
- **Traits.** No card gives a trait: today's traits are rugby league ones.
- **Pre-season games.** Two cards mention one, because a card cannot know what happened in
  the last match.
- The club game's follow-up cards (the sponsor calls, the end-of-season trip) have no
  basketball version here. They depend on wiring that names a sponsor and an incident.
