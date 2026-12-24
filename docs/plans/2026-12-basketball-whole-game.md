# Basketball: the whole game plan

**24 December 2026 · Plan. Nothing in it is built unless it says so.**
[Grounds](../specs/basketball-grounds.md) · [Players](../specs/basketball-players.md) ·
[Seasons](../specs/basketball-seasons.md) · [Club features](../specs/basketball-club-features.md) ·
[Match](../specs/basketball-live-match.md) · [The Clipboard](../specs/basketball-clipboard.md)

## The game

Coach one small-town club. Build the place up, look after 12 players and climb three leagues of
eight. It is a club game in the Kairosoft manner, not a sim of drafts and trades.

Every feature has to pass three rules:

1. **You can see it.** A building, a signing or a promise changes something the coach notices in a
   match or that week.
2. **It costs something.** Each choice gives up another good one.
3. **It respects time.** Targets, not measured: a week in under three minutes, a season in about an
   hour, watching highlights. Highlights stop at the breaks,
   once a half for a rival's run, and for the Clipboard; at no other time.

Why these three: an AI-written [summary of Steam reviews](https://vaporlens.app/app/2102490/basketball_club_story)
of the closest game, Basketball Club Story, lists match AI (81 mentions), repetitive progress (65)
and ineffective management (37) as its main complaints. The dozen or so reviews on the first page
of Steam's own list mention the match AI and luck; they say little about facilities. Treat it as a pointer.

## Working assumptions

The owner agreed W1 to W4, and to stop merging the rugby league game, on 24 December 2026. W5 and W6
are recommendations the plan is built on, and stay **Open** until the owner answers.

| | Assumption | Status |
|---|---|---|
| W1 | The grounds are rebuilt around a home court that grows, not the rugby grounds with new art | Agreed |
| W2 | Player management is mainly about minutes: promises, two imports, growing juniors | Agreed |
| W3 | Three leagues of eight, 14 games, finals, a Cup, a 3x3; a best-of-three grand final later | Agreed |
| W4 | One fun season on a web link first, then several seasons, then the stores | Agreed |
| W5 | Working name "Big Coach Basketball"; careers restart at version 1 | Open |
| W6 | Careers may be wiped until milestone 1 is signed off, and never after it | Open |

## Milestones

| Milestone | Done when |
|---|---|
| **1. A season worth playing** | The owner plays a whole season on a phone from the web link and wants to start another |
| **2. Your players, your competitions** | Squad choices and the optional competitions make two seasons feel different |
| **3. A career** | Five seasons hold up: rivals still threaten, money still matters, there is an end to reach |
| **4. Launch** | The game can be bought and played on the web, Android and iPhone |

The foundation (basketball in the club, one season start to finish) is
[#85](https://github.com/ch-leon/big-coach-basketball/issues/85). Issues that touch the club say
"Blocked by" it.

**One engine lane at a time.** Anything that changes match results moves the same knobs and bands,
so two at once spoil each other's numbers. Engine order: plans that matter, how much stats matter,
injuries and plan changes, minute targets, timeouts and calls, matchups, morale, the Clipboard,
traits, set plays. The small home edge fits in any gap between them. This replaces the order of slices M5 to M7 in the
[match spec](../specs/basketball-live-match.md#15-delivery): what the club needs comes first.

The issues are in GitHub, one milestone each. The order is
[#129](https://github.com/ch-leon/big-coach-basketball/issues/129).

## What the plan leaves out

Card Week, Roguelite, one-on-ones, the fight game and Grand Final Week (removed by the foundation);
drafts and trades between clubs; a watched 3x3; online play. Any can come back as its own proposal.

## Not known

- How long a season takes a person. Nobody has played one.
- Whether basketball's money works with 12 players. The rugby figures do not carry over.
- Whether an hour a season is the right target.
