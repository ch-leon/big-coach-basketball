# Club mini missions

[Issue #1353](https://github.com/ch-leon/nrl-sim/issues/1353) adds the save format on 12 December 2026. The game offers no mini missions yet. Existing decisions, their ordinary replies and the four [away jobs](club-loop-stage-3a.md) still work as before.

A mini mission is a commitment a coach can choose when answering a club decision. For example, *Give me three games* asks the coach to start a particular youngster three times in four available League games. One story can run at a time. The away job keeps its own slot in `clubLoop.missions`.

## Save format 64

Every career has a separate `miniMissions` record. New games and older saves start empty in the saved season. Migration keeps pending decisions, the Card Week hand and the original recovery copy. Previous selections and season totals give no credit. A save that claims an older version while carrying this record is refused. Version 63 belongs to the Champions Series score. Loading a scored career preserves its original result. Version 64 requires all fields, including empty lists and explicit nulls.

- **Offers.** The ordered list of distinct kinds also gives the season count. The record holds the last offer date and how many eligible draws passed. The limit is four per League season. Card Week has just the clinic story. Outside a League career the record stays empty.
- **Team sheets.** Keep the latest two settled regular games, oldest first. Forfeits leave the sheets unchanged. A migrated career can have none or just its first new sheet. Each sheet identifies the fixture and competition, the actual starters in formation order, the bench and the captain. A missing starter leaves its slot empty. A transfer cannot change an earlier sheet.
- **Invitation.** One outstanding offer links to one pending event of the same kind and season. The event ID records the source, season and week drawn. Add that week to the season’s starting interval to get the offer date. The event owns expiry. Terms freeze the participants by ID with name snapshots, the rule version, cash cost and story details such as the development profile or fan votes. A run key combines season, club and event instance.
- **Accepted run.** The invitation and pending card are gone. Keep the terms, acceptance date, successes, opportunities spent and dated log. The next goal is the first one still outstanding. A miss spends an opportunity. A pause retains both counters. A fixture key combines run, competition and fixture. A weekly key combines run, season and settled interval. Dates count settled calendar intervals across seasons.
- **History and choices.** Keep the newest twelve outcomes with reasons and review status, even when a player has left. The current season fits within that history limit. An outstanding choice links to its completed result independently of the active slot. Curfew gives the named squad member until the next advance. A departure clears that choice and preserves the result. The clinic keeps two named prospects for up to two normal picks outside the hand. Results survive annual entry, while seasonal counters and team sheets start fresh.

The [version-one definitions](../../src/data/miniMissions.ts) list all eleven sources and their ordered goals. Most use regular games. *Pass it on* uses training ticks and *Who spotted him?* uses Card Week recovery ticks. The [save checks](../../src/systems/miniMissions/validation.ts) verify identity, dates, limits and counters against the log. Reading a save never pays a reward.

## Next steps

[Settled results and selections](https://github.com/ch-leon/nrl-sim/issues/1355) will provide the evidence for progress. [Invitation and opt-in](https://github.com/ch-leon/nrl-sim/issues/1356) will connect decisions to the saved terms. Opening a preview, taking an ordinary reply or letting the decision expire must leave the coach free of any commitment. Each story stays unavailable until its terms, progress, result and recovery work together.
