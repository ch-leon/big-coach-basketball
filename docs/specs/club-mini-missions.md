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

## How the week counts

[Issue #1355](https://github.com/ch-leon/nrl-sim/issues/1355) adds settlement on 13 December 2026. Even with offers off, the club now records its last two played regular-season games. The calendar identifies the club’s division, season and stage. Trials, byes, finals, Cup games, walkovers and forfeits leave both sheets alone.

The order matters. A player can miss training through injury and recover in time to play.

1. **Recovery, order 1.** Card Week uses the same calculation for the preview and the tick. A confirmed new volunteer gives up at most 10 points of the recovery he would actually get. From 50 fatigue with ordinary recovery of 20 he finishes on 40. From 6 he gives up 6. An unavailable volunteer keeps his normal recovery and the clinic pauses, even if he recovers in time to play. The coach spends a chance if nobody is booked or the chosen player is fit and has no recovery to give up. After a pause or a miss, the coach must book again. Previously credited volunteers stay on the record.
2. **Training, order 10.** When the mentor and pupil can both train, the pupil gives up that week’s normal XP. The log records the amount after modifiers. Ageing, banked points and match awards continue. An unavailable partner pauses the lesson. Injury recovery follows at order 20.
3. **Match, order 40.** Freeze the starters in their actual slots after automatic replacements, plus the bench, captain and unavailable players. A bench place counts even if the player stays there. A substitute never gets a start. Watching, skipping, resuming and fast-forwarding all use the same result check. Only an accepted result supplies evidence. The decision draw at order 58 can read a detached copy of the new sheets before settlement.
4. **Settlement.** After all match work finishes, the [reducer](../../src/systems/miniMissions/settle.ts) applies the qualifying week or game before checking deadlines, club payments and season close. Card Week runs the same check without club-loop income. The normal interval save carries the result and any earned choice together. A failed write keeps the previous checkpoint and live match for recovery. Retrying publishes the saved result once through `league:fixtures-settled`.

On a Card Week reload, the saved kick-off sheet takes priority. If a regular League match has no usable captain, player IDs or formation in that record, it restarts from kick-off with a fresh sheet and the same seed. The restart clears the saved calls and plan changes for that fixture. A valid short side resumes with its gaps intact.

A voluntary miss uses one opportunity. A forced absence pauses the count. Idle dates add no match log. The remaining dates come from the actual draw, including known bookings, recovery and suspensions. Injury recovery continues on byes. A ban counts down once after a club fixture, including a trial, Cup game or final. A pending draw cannot serve a ban. A ban counts as the agreed curfew omission only when it came from the same incident. A return from leave needs a home game after both absences. A run ends with a reason as soon as the required steps cannot fit. The last eligible date can still complete the run. Closing the season clears pending choices and invitations, keeps the outcomes and leaves the next year’s team sheets empty on entry.

The [proof checks](../../src/systems/miniMissions/facts.ts) cover all eleven stories. A booking or film session must belong to this run, player and date. A drill alone never advances a captain’s mission. Story-specific bookings, selection controls, rewards and presentation will arrive with their individual stories.

## Next steps

[Invitation and opt-in](https://github.com/ch-leon/nrl-sim/issues/1356) will connect decisions to the saved terms. Opening a preview, taking an ordinary reply or letting the decision expire must leave the coach free of any commitment. Each story stays unavailable until its terms, progress, result and recovery work together.
