# Grand Final Week

[Launch demo #1321](https://github.com/ch-leon/nrl-sim/issues/1321) · Decision of 12 December 2026

A coach gets a week at the Redcliffe Reapers and a shot at a premiership. Decisions
and incidents are guaranteed. The match result is earned. After the final Mick
offers a Local licence. The player gets to see their own ground, build a facility
and sign a player before the first paid week. The guided route aims for 8–12 minutes.

## Entry and recovery (#1323)

The commercial switch stays off by default. Use `?commercial=1` on the dev server
or build with `VITE_COMMERCIAL=1` for this path. Fresh demo players go straight
to the poster. Careers stays available for loading and importing, and owners can
start a career normally. Developer Playtest uses its own namespace.

- The title owns a versioned checkpoint under `PROLOGUE_KEY`, mirrored on iOS.
  No career or live-match slot is needed. Read it with `readPrologue()`. A failed
  read or unknown version leaves the original bytes in place.
- Each screen holds the last **confirmed** run. Call `chooseDay(run, 0 | 1)` for
  Monday through Friday in order. Rebuild the Reapers from these answers. Do
  not award rewards or mutate a career when painting a screen.
- Persist live inputs with `parkFinal` and the engine's decision with `finishFinal`.
  A level score can still have a winner. A confirmed result removes the live record.
  A failed transition leaves the choice on screen. On a stale write, return to
  Careers to read the newer checkpoint.
- `acceptLicence` makes the run eligible for ordinary Local setup. The existing
  slot picker still confirms replacement. After checking the original bytes, the
  career writer reserves a destination and verifies the new club. A separate
  browser lock serialises claims across different slots when Web Locks is available.
- The club's `prologue` field is the receipt. Only the run ID, former club ID and
  ending cross with the coach. On reload, look for that receipt before offering
  setup again. A reservation without a receipt can be retried. Unreadable reserved
  slots need recovery first. Replays write a fresh checkpoint and cannot claim a club.

## Preparing the Reapers (#1325)

The opening uses the pinned AU Reapers and Southport Stingrays squads. The
selection is rebuilt from the run ID and five ordered choices on every return.
The club, radio roll and medical test never consume the career or match RNG.

| Day | How it carries forward |
| --- | --- |
| Monday | The real `pressSpray` card supplies the answer, effects and board risk. Patience starts at two and cannot fall below one this week. The radio answer also supplies a match line. |
| Tuesday | Resting Ken Kettledrum starts Deakin Penhallow with Nash Wingfield kicking. A recovery attempt clears Ken two times in three. If cleared he kicks and starts at 74% energy with the existing fatigue injury penalty. |
| Wednesday | Academy centre Angus Rewiti or experienced Hunter Quartermaine wears the jersey. The other misses the bench. |
| Thursday | Attack Bodhi Binnington’s edge with Levi Steplock or tighten up around Tama Gallagan. The chosen preset goes on the sheet. |
| Friday | Rehearse the second-man play or cut-out for width, inside ball or block play for a tight plan. The left-edge rehearsal uses the actual nine and the catalogue’s role assignments. |

The normal lineup positions, bench, kicker, play filters and Level 3 Office calls
apply. The Saturday snapshot includes both sheets, the named matchup, the radio
response and the chosen play. Southport's preparation uses existing single-match
boosts for handling and strength (+5 each). Check the difficulty on a phone before
sign-off. The optional club views are read-only and never advance a week.

## Saturday under lights (#1326)

Play Grand Final loads one temporary stadium with its own audio, clock and
record. There is no active career during this match. The crowd, kit colours,
commentary, play verdicts, momentum, close-ups, slowdowns and coach tray use the
ordinary match presentation. The prologue never emits a career finish event.

The broadcast joins the opening kick return. Levi Steplock’s Hitman tackle
forces a loose ball. Wednesday’s centre recovers it and gets the play-the-ball
35 metres out after the first tackle. The coach can call Friday’s move on
tackle two or trust the halfback. The sim plays the actual move, including
mistakes. The coach tray stays available during open play. At half-time Mick
counts wide and middle carries, checks the legs of the most tired player on
the field and reports on the call. The coach can keep Thursday’s attack or
change it as the teams swap ends.

The second kick return brings the high shot. Reserve a bin on each side for
this incident. Select a fit playmaker and defender **after** the sheds swaps,
keeping the current kicker available. The clock waits for the scuffle and
the choice of shot or tap. The verdict does not decide the penalty. A tap
starts the attack 19 metres out. Either way the official awards one penalty,
both players serve the normal bin and the rest of the match runs normally.
The match uses golden point and the seeded final decider. Redcliffe host as
minor premiers. They take a tie only if the extra period also finishes level.

The checkpoint holds the normal calls, speed, tick and engine identity plus
the move, half-time plan, scuffle and restart choices. A resume silently runs
the same inputs to that tick. Each unanswered scene holds even at 8×. Skip
lets the sim settle any decisions left, including the seeded scuffle. A rule
change restarts Saturday only. A saved score replaces the live record before
the board speaks, and answering Mick saves the second screen of the ending.

A win earns the cup and a choice to leave. A loss earns a sacking. Neither
writes a League result or a game-over flag. Only taking the licence can open
setup, and a replay always returns to Careers.

## The Local club and unlock (#1327)

The coach keeps their name and sets the club name, ground and colours. Use
the ordinary AU Local selection and the chosen difficulty. Start with the
normal squad, budget, board and league access. The Reapers stay in Premier.
The old club's wealth, players, equipment, sanctions and trophies stay there.

The grounds open first. The coach can start with a facility or a signing.
`firstChoices` prices all unlocked starter buildings at valid sites, checks
the actual unsigned shortlist and cap, and reserves enough cash for the
cheapest viable second action. The signing goes through the same fee,
lineup, player history and books as Recruit. Construction uses an open plot
and the normal price. Each action writes and verifies the entire slot before
the UI announces it. The durable receipts are the two instance IDs. Moving
on or removing a building later cannot award another first day.

On commercial builds every advance waits for ownership. The first offer
appears after both saves, even if that means recovering on reload. Later
returns to Careers. Replay opens the isolated prologue. The existing store
rules decide which prices, links and tiers to show. A test purchase costs
nothing. Restore, login and a successful unlock keep the same club in place
and take the tutorial to Play Week. Only older demos retain the Week 3
allowance. See [coach analytics](../hub/coach-analytics.md#the-demo-and-one-off-unlock).

Mick recognises the first competitive fixture against `rival-reapers`, home
or away, in News and before live kick-off. A saved live match skips the
introduction on resume, including at tick zero. The settled result stamps
the season, competition and fixture on the career, including fast-forward.
A forfeit cannot consume the meeting. Use the current rival roster.

For a repeatable reunion from Local, enter the Open Cup in Week 6. The AU
schedule sends the new club to Redcliffe on seed 24 and brings the
Reapers to the new ground on seed 50. Both ties are Week 7. See
`tests/prologue/reunion.test.ts` for the saved-week and restart checks.

## Playing it through (#1328)

Start fresh in the commercial build. Ask the coach to play Grand Final Week,
start their own club and tell you what they want to build next. Time the trip
to the first offer, including reading and decisions. Record any extra time
spent exploring separately. Try the other selection on a free replay, then
return to the club you saved. The [playtest record](../status/2026-12-grand-final-week.md)
includes a blind prompt, automated timings, decisions and actual results.

Run `npm run e2e:webkit -- --prologue-only` for the two automated routes.
The match shard builds a separate commercial copy and leaves ordinary tests
on their usual settings. It saves screenshots and a timed `journey.json` in
`e2e-output/webkit/grand-final-week/`. The test fixes each Saturday seed and
the time used to seed club setup. The match engine and Cup draw decide the
results. The test store takes no payment.

Run `E2E_PROLOGUE_NORMAL=1 npm run e2e:webkit -- --prologue-only` for a
real-time match with touch input. Automated timings omit human reading time.
Only use `E2E_PROLOGUE_URL` with a separate commercial test server. The
ordinary `E2E_URL` continues to select the default game's server.

## Delivery

[Phase 1](https://github.com/ch-leon/nrl-sim/issues/1323) includes the first radio
choice to exercise the checkpoint. [Phase 2](https://github.com/ch-leon/nrl-sim/issues/1325)
supplies the rest of the week and team sheet. [Phase 3](https://github.com/ch-leon/nrl-sim/issues/1326)
uses the live engine and [scuffle](https://github.com/ch-leon/nrl-sim/issues/329).
[Phase 4](https://github.com/ch-leon/nrl-sim/issues/1327) owns the free first day,
one-off unlock and reunion. Keep the parent open for [phone acceptance](https://github.com/ch-leon/nrl-sim/issues/1328).
