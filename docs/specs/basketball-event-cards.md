# Basketball weekly event cards

**Status: switched on, 24 December 2026 (#98).** Written in #38. The club game's weekly draw deals
these cards and no others, apart from mini mission invitations.

The deck is `HOOPS_EVENT_CARDS` in `src/match/hoops/words/events.ts`, made of three files:

| File | About |
|---|---|
| `eventsStadium.ts` | The building: floor, roof, rims, clocks, canteen, volunteers, trips away |
| `eventsPlayers.ts` | The squad: juniors, imports, old legs, slumps, shoes, the group chat |
| `eventsTown.ts` | Everyone else: referees, sponsors, the internet, the board, the town |

## How they are dealt

- The draw keeps the club game's rules (`EVENTS` in `src/config.ts`): two weeks between cards, then a
  40% chance a week, and never more than two waiting. That is a card about every four weeks.
- A card drawn this season or last waits while a fresher one can be drawn, so none repeats in a season.
- **Mini missions** still arrive on the older cards in `src/data/events.ts` ("A word in the locker room",
  "Curfew went missing" and the like). Such a card is dealt only when it carries a mission: half of the
  draws where a man is eligible, and always the third. The end-of-season trip is still offered once a year.
- The other older cards are never dealt. They stay in the file so one waiting in a save is answered as written.
- The Welfare Manager halves the odds of three cards: the first one out, the loud shoes and the nan in hospital.
- Mick has a line for each card, in `src/ui/hoopsEventLines.ts`.

**Money, measured** over 48 simulated seasons of cards (six careers, eight seasons each,
`tests/systems/eventsBasketballDeck.test.ts`). Always taking the cash, with every win bonus paid, earns $3,500 to
$5,100 a season on average and $17,000 in the best season. Always paying costs $5,200 to $9,400 on average
and $27,000 in the dearest. These are the cards' own sums: a mini mission's fee or reward is not in them.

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

## Not covered yet

- **Imports.** The deck can pick a star, a youngster or a veteran, but not an import, so
  the import cards are about visitors. A new subject rule would allow cards about our own.
- **Height.** A player's height is fixed when he is made (live match spec §3.1), so the
  growth-spurt cards say "a junior" and never name the one who grew.
- **Traits.** No card gives a trait: today's traits are rugby league ones.
- **Pre-season games.** Two cards mention one, because a card cannot know what happened in
  the last match.
- The club game's follow-up cards (the sponsor calls, the end-of-season trip) have no
  basketball version here. They depend on wiring that names a sponsor and an incident.
