# Grand Final Week

[Launch demo #1321](https://github.com/ch-leon/nrl-sim/issues/1321) · Decision of 12 December 2026, rescoped 20 December 2026

A coach gets a week at the Redcliffe Reapers and a shot at a premiership. Decisions
and incidents are guaranteed. The match result is earned. After the final Mick
offers a Local licence. The player gets to see their own ground, build a facility
and sign a player before the first paid week. The guided route aims for 8–12 minutes.

## Two club weeks (#1321, 20 December 2026)

The launch demo is now two real weeks at the Reapers: a semi-final and, if it is
won, the grand final. New attempts play this. The five scripted days below stay
only so a week saved by an older version can still be finished and claimed.

| Slice | Status |
| --- | --- |
| 1. The club, the semi, the final, reload and replay | Built |
| 2. One authored club event with a real effect, and BIFF at a valid moment | Built |
| 3. The two new endings, Mick's new call, the offer only at career continuation | Built |

**The club.** `finalsCareer.ts` builds an ordinary League career in season 3, Week
24: the authored Reapers squad, nine buildings and a grandstand, two coaches,
three set plays and two titles behind them. They host Toowoomba Thunder. The other
semi is Southport against Woolloomooloo. The earlier rounds are authored scores
that produce that ladder under the real rules. No finals score exists until it is
played. The Reapers' old seat as a rival goes to a stand-in, the Wagga Wobblers,
in this save only. Everything after that is the game's own: Squad, Matchday,
Play Week, coach calls, the report, the gate and the weekly settlement.

**Its own save.** The club lives under `FINALS_PREFIX` with its own writer lock, so
no career slot, purchase or live match can be written by it. It is mirrored on iOS
and cleared by Developer settings' reset. Export, import and Replay tutorial are
hidden in it. Analytics events and the demo gate are off in it, as in any namespace.
Error reports, which start on the title, still go. A save from a newer version of the
game is left untouched and the title asks for an update. A damaged one is never
replaced quietly: the title says so, and starting again is the coach's tap.

**Where the coach is up to** is always read from that save's accepted fixtures
(`finalsStage`), never stored twice, so a reload cannot apply a result again. The
checkpoint is now version 2 and holds only the attempt's ID, name and last result.
A mid-match reload resumes the same match.

**Results.** Nothing forces either one. A win opens the final in Week 25. A lost
semi stands: Play Week stops, and the title offers a free replay with the same club
and a fresh match, or to leave it there and take Mick's call. There is no offer
between the weeks. A first-time coach can still claim a Local club after replaying
a semi or leaving a loss there; an owner's or repeat player's replay cannot.
A semi-final loser can go on to the Local licence, with the replay offered first
(agreed 23 December 2026): about a third of first attempts would otherwise stop
short of it.

**The endings.** Three beats, the same for a saved five-day week. The verdict comes
first: premiers, runners-up or knocked out. Then Big Kev's Discount Caravans buys the
club and Kev appoints himself coach. After a win the board asks for the car-park remote.
After a loss Kev shows the board his tipping spreadsheet. Then Mick rings about a
paddock, nine blokes and one working floodlight, and says what is free. A reload before
the call returns to the verdict; taking the call and the licence are saved. A replay
ends at Careers, with no licence.

**Prompts.** One line at a time above the dock points at Squad, then Matchday, then
Play Week. It never blocks a screen.

**The club event.** The rival coach's go at the captain (`pressSpray`, "A fight over
the tongs") is waiting in the inbox when the coach walks in. It is the ordinary
[club decision](club-decisions.md) with its ordinary effects: a snag for 60
supporters, or the radio for 7 squad morale and a 20% risk to board patience. No
answer by the semi takes the snag. It resolves once and cannot trail into the final.
No other card is drawn in the trial. Since [#1756](https://github.com/ch-leon/nrl-sim/issues/1756)
morale moves Handling and Footy IQ on match day, so the radio's 7 points carry into
the semi. See the difficulty note below for how little that shifts results.

**BIFF.** In the semi only, the match record's `certain` rule drops the dice. After
40 match seconds the first high shot or big hit goes up, and after half-time a gang
tackle counts too. The other limits stay: one a match, bins, sirens, advantage and golden point. The
fight, Skip, the bins, the penalty and the winner's lift are the career ones, so it
can swing momentum but never sets the result. A page closed mid-fight meets the same fight again. Once
there is a verdict, no reload offers another. The final and every career keep the
ordinary odds. In 408 simulated attempts on 23 December 2026, 401 semis had a BIFF.

**Difficulty on 23 December 2026.** With morale on match day in, the squad as it comes
and the AI coach making the calls, 408 attempts won 262 semis (64%) and 124 of those
262 finals (47%). Half the attempts had the radio's 7 morale: 130 of 204 semis won,
against 132 of 204 without it, which is no measurable difference. No test pins a seed
or a score for the two club weeks.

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

## Preparing the Reapers (#1325, older saves only)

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

## Saturday under lights (#1326, older saves only)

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

A win earns the cup and a loss doesn't, and Kev takes the job either way (see
[Two club weeks](#two-club-weeks-1321-20-december-2026)). The Local save still
records `champion` or `sacked`. Neither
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

On commercial builds every advance waits for ownership. The offer
never opens by itself. After both saves the ground shows Play Week 1, on that visit
or after a reload, and that tap opens it. Not now and Back return to the ground.
Replay opens the isolated prologue. The existing store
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

Run `npm run e2e:webkit -- --prologue-only` for the two club weeks at two phone
sizes, then the two older five-day routes from a planted version 1 checkpoint.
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
