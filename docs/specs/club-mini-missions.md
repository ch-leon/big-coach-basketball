# Club mini missions

[Issue #1353](https://github.com/ch-leon/nrl-sim/issues/1353) adds the save format on 12 December 2026. Existing decisions, their ordinary replies and the four [away jobs](club-loop-stage-3a.md) still work as before.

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

[Issue #1355](https://github.com/ch-leon/nrl-sim/issues/1355) adds settlement on 13 December 2026. The club records its last two played regular-season games. The calendar identifies the club’s division, season and stage. Trials, byes, finals, Cup games, walkovers and forfeits leave both sheets alone.

The order matters. A player can miss training through injury and recover in time to play.

1. **Recovery, order 1.** Card Week uses the same calculation for the preview and the tick. A confirmed new volunteer gives up at most 10 points of the recovery he would actually get. From 50 fatigue with ordinary recovery of 20 he finishes on 40. From 6 he gives up 6. An unavailable volunteer keeps his normal recovery and the clinic pauses, even if he recovers in time to play. The coach spends a chance if nobody is booked or the chosen player is fit and has no recovery to give up. After a pause or a miss, the coach must book again. Previously credited volunteers stay on the record.
2. **Training, order 10.** When the mentor and pupil can both train, the pupil gives up that week’s normal XP. The log records the amount after modifiers. Ageing, banked points and match awards continue. An unavailable partner pauses the lesson. Injury recovery follows at order 20.
3. **Match, order 40.** Freeze the starters in their actual slots after automatic replacements, plus the bench, captain and unavailable players. A bench place counts even if the player stays there. A substitute never gets a start. Watching, skipping, resuming and fast-forwarding all use the same result check. Only an accepted result supplies evidence. The decision draw at order 58 can read a detached copy of the new sheets before settlement.
4. **Settlement.** After all match work finishes, the [reducer](../../src/systems/miniMissions/settle.ts) applies the qualifying week or game before checking deadlines, club payments and season close. Card Week runs the same check without club-loop income. The normal interval save carries the result and any earned choice together. A failed write keeps the previous checkpoint and live match for recovery. Retrying publishes the saved result once through `league:fixtures-settled`.

On a Card Week reload, the saved kick-off sheet takes priority. If a regular League match has no usable captain, player IDs or formation in that record, it restarts from kick-off with a fresh sheet and the same seed. The restart clears the saved calls and plan changes for that fixture. A valid short side resumes with its gaps intact.

A voluntary miss uses one opportunity. A forced absence pauses the count. Idle dates never supply match evidence. A story can record a separate weekly pause to explain the gap. The remaining dates come from the actual draw, including known bookings, recovery and suspensions. Injury recovery continues on byes. A ban counts down once after a club fixture, including a trial, Cup game or final. A pending draw cannot serve a ban. A ban counts as the agreed curfew omission only when it came from the same incident. A return from leave needs a home game after both absences. A run ends with a reason as soon as the required steps cannot fit. The last eligible date can still complete the run. Closing the season clears pending choices and invitations, keeps the outcomes and leaves the next year’s team sheets empty on entry.

The [proof checks](../../src/systems/miniMissions/facts.ts) cover all eleven stories. A booking or film session must belong to this run, player and date. A drill alone never advances a captain’s mission. Story-specific bookings, selection controls, rewards and presentation will arrive with their individual stories.

## Invitations and commitments

[Issue #1356](https://github.com/ch-leon/nrl-sim/issues/1356) adds the draw and save rules on 13 December 2026. The [story list](../../src/systems/miniMissions/variants.ts) enables each route when its reward is ready. The [tests](../../tests/systems/miniMissionOffers.test.ts) supply temporary stories to check the rules on real decisions.

A week must pass the usual 40% draw, two-week gap and two-pending-card limit. The card keeps its cooldown, calendar window and other requirements. Sponsor callbacks and the season trip keep their own paths. A running story or an unanswered invitation leaves the ordinary deck in control. Card Week can offer only the existing council clinic.

When an eligible story is available, a separate seeded coin toss favours one of those cards. Pre-season camp gets first preference while its window is open. A missed toss can still produce an invitation if the ordinary draw picks an eligible source. Two eligible draws without an invitation guarantee preference on the next eligible draw. Ineligible weeks do not count. Each visible offer uses one of four places for the season, even when declined. Leave at least three settled intervals between offer dates and offer each story at most once. The decision hook stages the count and invitation until the calendar settles.

The story samples from eligible players before it fills in the card. The ordinary replies and the invitation share the same subject. The discovery check uses one chance in ten per career and player, the last two played benches and the rating gap for the role. The transfer route checks the ordinary rival shortlist. The invitation keeps the original terms and, where applicable, an ordered list of alternatives for that same card. Version 64 saves with a single option remain valid. A departing pupil removes only the affected options. If none remain, the ordinary card stays open on its own.

Previewing a choice leaves the card, players and books alone. A binding preview closes an unrelated Undo offer. Confirm rechecks the save slot, namespace, career installation, current state, people, lineup, gear, balances, cap and actual dates. Only scheduled regular fixtures in the club’s current division count, starting after the drawing match. The preview and the weekly check use the same date calculation. Skills Camp, individual challenges and away jobs can run alongside a story when the player and dates allow it. A clash blocks a new booking in either direction. Cancelling the trip frees that date, and an existing booking can still depart. The ordinary replies stay available.

A successful start consumes the decision, applies its immediate effects and saves the accepted terms together. The existing transfer, stand-down and Workhorse replies retain their own effects and charges. A replacement offer pays only its quoted price. A failed write leaves the original decision and balance intact. An ordinary reply or timeout clears the invitation without starting anything. Ending a run records the outcome and releases its commitments without refunding the original price. A required player leaving does the same and names that player in the result. A previous starter, a volunteer who has already served or a prop teacher who has finished his lesson can leave without ending the run. A departing player loses any pending curfew choice while the completed result stays in history.

## Decision review and weekly progress

[Issue #1357](https://github.com/ch-leon/nrl-sim/issues/1357) adds the shared screens on 13 December 2026. The [tracker tests](../../tests/ui/miniMissionTracker.test.ts) exercise them with saved commitments and a test invitation.

An invitation counts as one Decision. **View mini mission** opens the people, alternatives, goal, dates and terms inside that decision. Back returns to the original replies and Later. Starting requires the priced confirmation. If the quote changes, the coach must check the new terms and confirm again. An active mission adds no Decision.

The first line of Events opens the current task in one tap. **View all** keeps the ordinary event deadlines and jobs available. On a small landscape phone the regular Career path goal folds into a shortcut beside Decisions. A long decision title shortens to keep the deadline visible. Finals and live Champions Series prompts keep their details. Squad → … → Missions puts the task above the away jobs. Card Week uses the same detail and log without those jobs. On short phones its card tray gives the mission sheet more room and returns on the grounds. The usual bottom tabs stay in place.

The [shared view](../../src/systems/miniMissions/view.ts) reads saved progress, the current selection, relevant players and remaining dates. Invitations and active instructions follow player renames by ID. Signed terms, earlier log entries and closed results retain the original names. Flags identify the players in Squad and Swap. A comparison on those screens and the player page updates after an edit. Opening Swap from the task selects the relevant spot and puts the requested player first. The League projection applies weekly training, automatic point spending and injury recovery in kickoff order before it fills vacant spots. It leaves the real squad and XP bank untouched. The projected total uses the same proof and progress rules as settlement. Only saved steps get a tick. Play Week indicates when a miss would use the last spare opportunity or end the mission.

A known walkover or forfeit pauses League progress. Offers, the tracker and away jobs all skip that fixture when counting available dates. The club needs one fit player after recovery. The rival must meet the competition minimum before its own recovery. Future rounds keep their places in the draw. Training and clinic weeks still use their own rules.

If a player already starts in the wrong role, the grounds name the positions that count. Swap can show **Fit by kickoff** for the mission player in the requested spot when this week's recovery will clear the injury before the scheduled League fixture. Picking him saves the lineup and leaves the injury untouched until recovery. A suspension, absence or longer injury still blocks the pick. Back from the player comparison restores the original Squad view, even if the player has since left the club.

At full time, a recorded sheet, lesson or recovery tick can show **Pending save**. The report links to the matching saved log entry after settlement, including after a failed write and successful retry. A loss still counts. From Card Week’s Last match → Report, Back returns to Last match with the same pick waiting, even after ending the mission. League’s week-start receipt and the Card Week summary combine advances into one latest total and next action. Turning summaries off leaves the task and its history available.

The detail shows the cost already paid, dated evidence and reason for the outcome. The first look at a completed run shows the change in its earned count. A successful review save clears the reminder. A failed write leaves it on the grounds. Missions and History keep the log available after review and reload. Ending early asks for confirmation and keeps the original charge.

## Give me three games

[Issue #1358](https://github.com/ch-leon/nrl-sim/issues/1358) enables the first story in standard League on 13 December 2026.

**A word in the sheds** can feature a fit player aged 21 or younger who was on the bench for the last two played regular games. His morale can be healthy. The career’s saved schedule seed and his permanent ID fix his one-in-ten chance. The [selection check](../../src/systems/miniMissions/discovery.ts) compares him with a regular who started both games and rates at least five points higher in his latest slot. When several qualify, the preview shows the smallest eligible gap and keeps the captain in on a tie. The coach can still start the youngster anywhere in the same group. After a lineup edit the preview shows who would actually give up his place or says the youngster already starts. The regular remains visible for context. The card keeps both ordinary replies and its normal default. Declining or letting it lapse uses this season’s one offer.

The coach pays no cash. Three starts in the next four available regular games unlock the reward. The original two bench games give zero credit. A loss counts. A bench appearance, a start in the wrong group or leaving him out while fit uses a chance. The second miss ends it immediately. A bye, Cup match, walkover, forfeit or forced absence explains the pause in the dated log. An injury after kick-off leaves the start intact. The tracker counts only the dates left in the actual draw. Play Week shows the last spare game inline and asks before a missed start would end the run. The multi-week advance also stops before spending the last spare. If the previous week has not saved, the club retries it before showing the warning. A persistent write failure offers **Retry save**. Saving successfully still requires a fresh decision about the missed start. A single review includes any pending decisions and closing entries. Fix line-up opens Swap. Proceeding covers only that selection and fixture.

The profile freezes at offer time. It needs room for every gain up to 100. The preview gives a clue and promises the permanent ability and potential change. The table lists the gains to ability and ceiling in order.

| Group | Valid Nines starts | +18 and +20 | +12 and +12 | +6 and +8 |
| --- | --- | --- | --- | --- |
| Forwards, including locks | Prop or second row | Footy IQ | Stamina | Strength |
| Halves | Five-eighth or halfback | Kicking | Footy IQ | Handling |
| Outside backs | Fullback, either wing or centre | Speed | Handling | Strength |
| Hookers | Hooker | Handling | Footy IQ | Stamina |

The third start applies the [upgrade](../../src/systems/potential.ts) to the player’s actual values, retaining ordinary XP, spent gains and banked points. This is the exception to fixed potential. The club keeps the offer slot, name snapshots, dated opponents and before-and-after bars. A separate receipt under `miniMissions.discoveries` stores the source run, player, season, week, comparison slot and pre-award stats and ceilings. The receipt follows the player ID across transfers, annual entry and the twelve-result history limit.

The invitation, active mission and result must each retain the two player IDs, the role group and the regular’s comparison slot. A save with a missing slot or a slot outside that group is rejected. The age limit applies in the offer season. Any invitation, run or result for this story in the current season requires both of the latest regular team sheets. The club must have played two regular games by the offer week, excluding forfeits. Annual entry clears the sheets and keeps the result. Each qualifying sheet still on file must show the youngster on the bench and the regular starting. The later of those two games fixes the comparison slot. Subsequent lineup changes leave that evidence intact. A completed discovery also requires its receipt. Version 64 careers without a completed discovery still load without receipts. Earlier formats refuse the entire mini mission record.

Only the qualifying settlement awards the upgrade. Skills Camp and individual challenge receipts replay their automatic spending with the original ceilings if the player returned before or during the breakthrough week. Returns occur before that week’s fixtures. Later returns use the new ceilings.

In the [Australian example](../../tests/systems/miniMissionDiscovery.test.ts), Ezra Goalby at second row goes from 35 to 43 and potential from 3½ to 4½ stars with no ordinary points spent. Strength rises from 40 to 46 with a 68 to 76 ceiling, Stamina from 35 to 47 with a 54 to 66 ceiling and Footy IQ from 35 to 53 with a 58 to 78 ceiling. Speed stays at 43. Cash Trylingham starts at 43 and is rated 42 by the Week 9 invitation. The next League dates are Weeks 9, 11, 12 and 14.

### What he says at renewal

[Issue #1777](https://github.com/ch-leon/nrl-sim/issues/1777) adds one line on 23 December 2026. While a player's renewal is open, he mentions his latest finished *Give me three games*. The full line sits beside **Renew** on the Deal tab with the season and week it ended. A phone held sideways at Larger text shows the short version there, so **Renew** stays on screen. Contracts has a short version under his name. The line goes once the renewal is queued, and is hidden while the renewal is shut.

| He remembers it as | When | Deal tab | Contracts |
| --- | --- | --- | --- |
| Kept | Three starts | “You gave me the three games you promised. I haven't forgotten.” | You kept your word |
| Broken | A second missed game, a missed start with no game left to make it up, or the coach ended the mission | “You promised me three games in my spot. Didn't happen.” | You broke your word |
| Cut short | Anything else: an injury, a ban or too few games | “Those three games you promised got cut short. That's footy. No hard feelings.” | Three games, cut short |

The mission's own ending decides which one applies. When a benched game leaves too few dates, the saved reason now says why. If he came out of that week hurt or banned and would otherwise have had the games, it is an enforced absence. If not, it is a missed start. Results saved before this only say that too few dates remained, so they read as cut short. A coach who ends the mission while there are still enough games left has called it off, even if the player is hurt. If an absence had already made three starts impossible, it reads as cut short. A run that ended because he left the club, a run still going and a player with no promise show nothing.

The [reader](../../src/systems/miniMissions/promises.ts) uses the twelve saved results, which carry over between seasons, so there is no new save field. At four offers a season a promise stays on file for about three seasons. This is words only: asks, morale, ratings, refusals, rewards and dice are untouched. It is a trial. If testers do not notice the line, remove it.

## Pass it on

[Issue #1359](https://github.com/ch-leon/nrl-sim/issues/1359) adds the second standard League story on 13 December 2026.

**The old head offers a hand** can feature a fit veteran aged 30 or older. A fit first-grader aged 21 or younger needs a matching position and room to learn the skill. The veteran can teach a skill he already has even if it usually suits another position. The [trait definitions](../../src/data/traits.ts) match Offload King to forwards including hookers, Big Boot to halves and Finisher to outside backs. Both ordinary replies and the default team talk stay available.

When several veterans qualify, **Switch mentor** saves the new subject for the story and its ordinary replies. The draw, expiry and price stay fixed. **View mini mission** compares that veteran’s available pupil and skill combinations. The preview shows the teacher’s actual level and the pupil’s expected weekly XP at today’s rate. It applies the two ordinary training awards in order to show whether the pupil would miss a level.

The club pays $3,000 once. The young group gives up the ordinary 20 base XP and the mentor gives up +5 morale. Both players can still play. Each training week, including pre-season, the pupil forgoes just the normal weekly award. If either partner cannot train the lesson pauses and normal training rules apply. A competing award for that same skill asks the coach to end the lesson first. Ending early or losing a participant keeps spent cash and earlier sacrifices on the record.

The second settled session grants level I once. In the [Australian example](../../tests/systems/miniMissionMentoring.test.ts), Sully Muddock has Offload King II. Toby Wexbury starts on 75 XP. Two sessions cost 15 XP each, so he learns Offload King I while still at level 1. Ordinary training would put him on 5 XP at level 2. Workhorse increases the cost. Drill gains, banked points and match XP stay intact.

**Traits** names the teacher. **Record** keeps the lesson even when a teacher retires or no match ever uses the skill. The optional `miniMissions.lessons` list keeps the two signed names and IDs, source run, skill, season, week and total XP across annual entry and beyond the twelve latest results. Earlier version 64 saves can omit the list.

### First match use

A later fixture, including a trial or Cup match, can add a single `firstUse` to the lesson. At kick-off the pupil must be on the sheet with that skill. The [match recorder](../../src/match/league/match.ts) keeps at most one play per waiting player and skill, separate from ordinary stats. The simulator supplies stable IDs at the decisive moment.

- **Offload King** needs a credited release and a catch by the intended teammate.
- **Big Boot** needs the modifier on a long kick that actually leaves the boot.
- **Finisher** needs a credited step, fend or tackle break against an identified defender.

The [accepted result](../../src/systems/miniMissions/evidence.ts) must match the competition, fixture, season, week and team. The record includes the play, tick, match clock and opponent. Missing proof leaves the credit open for a later match. Live commentary, Report and Record use the same first play. [Watching, Skip, worker playback and resuming](../../tests/match/view/miniMissionMentoring.test.ts) produce the same evidence. A resumed match reconstructs earlier plays silently from the saved inputs.

## Make me a prop

[Issue #1360](https://github.com/ch-leon/nrl-sim/issues/1360) adds a standard League option to **A rival wants out**. The [recruit](../../src/systems/miniMissions/conversion.ts) must already be on the ordinary shortlist, play lock or second row and have room for +4 Strength and +4 Stamina. Pick a fit starting forward to teach him. The current prop is first when eligible. The preview compares the players who would give up their places at prop and second row. It lists the opponents, fee, cash left, salary, expiry, queued renewal and cap commitments by season.

Rival training follows the draw. Check the same player and price after that training before publishing the invitation. Later price changes require a fresh mission quote and confirmation. Losing room for either gain before accepting removes the invitation. The original card keeps its ordinary replies and default. The mission uses the same transfer, signed agreement and single fee as an ordinary purchase at that price. Ending the experiment keeps the signing, charge and ordinary development.

### Four available League games

1. **Learn beside the teacher · 0/1.** Start the recruit in the second row and the chosen forward at prop. Putting the recruit at prop early spends a game. The teacher stays tied to his original ID through lineup changes. After the shared start he can take another job or leave the club.
2. **Start the recruit at prop · 0/2.** Two more settled starts earn the position. A bench place, omission or wrong starting role uses a game. The second miss ends the run. A forced absence for someone still needed pauses the count. A loss or Skip counts when the starting roles are right.

The grounds, detail, player links and weekly return show the current step. **Open Swap** takes the coach to the spot that needs changing. The first settled regular League start against the selling club appears in the mission history and, for a successful recruit, on **Record**. That note follows the original signing spell while the result is on file. The current and previous draws verify the fixture and opponent. After the draw rolls off, the fixture number must still belong to the right division, regular round and week.

### Earned fit

A personal point or drill that would use up part of the reward shows the smaller gain before the coach commits. With automatic spending on, [Play Week and multi-week advances](../../src/systems/miniMissions/advance.ts) warn before banked points, weekly XP or guaranteed starter or bench XP reduce the gain. Byes still include training. Each camp and veteran training reply quotes its own effect for the players who can attend. A due default counts in the advance warning only when its session would cut the bonus. Match bonuses for individual plays depend on the result. **Settings** opens the option to turn on **Spend points myself**. If selection also risks the mission, one review shows both effects and offers **Fix line-up**. Approval covers that week only.

Completion grants the remaining Strength and Stamina up to four each and full fit at prop. The player keeps his natural position, four shown stats, traits and other position fits. [Swap and auto selection](../../src/systems/lineup.ts), Fixtures, Rival Squad, stat previews and the [match sheet](../../src/systems/playerMatchSheet.ts) read the same fit. While a recruit learns prop, [scouting and rival tactics](../../src/systems/rivalRound.ts) keep the same fractional ratings as kick-off.

In the [Australian career test](../../tests/systems/miniMissionConversion.test.ts), Hunter Vaitohi signs for $15,200. As a lock learning prop his 41.75 average at 92% fit is 38.41, shown as **38**. After the second prop start, Strength 50, Stamina 41, Speed 42 and Footy IQ 42 average 43.75 at full fit, shown as **44**. Mick Barrow stays at **42**. Hunter keeps Hothead II.

The saved teacher and transfer spell must match the signed story. The transfer receipt records the signed dates and amounts, including zero salaries. Extra legacy fields stay with the player. Both prop and discovery receipts freeze the six player stats. A discovery at prop shows full fit only if the player had already earned it. Check the agreement against the management year while it is in force. At the next league choice, Contracts can replace an expired deal or promote a queued renewal and agree another season. A completed run leaves a dated `learnedProp` record on the player, including his original bars and teacher. **Record** shows the original gain alongside his current rating. The role travels with him through a sale, later seasons, declining stats and retirement. Loading never reapplies a gain. Version 64 permits the role only with evidence of a completed conversion. Older versions reject it.

## Earn the jumper back

[Issue #1361](https://github.com/ch-leon/nrl-sim/issues/1361) gives **Curfew went missing** a third option in standard League. A fit first-grader aged 21 or under must own a risky trait and lack its replacement. If several pairs qualify, choose which one to put on the line. The preview names the likely cover, explains what each trait does and lists three available regular games.

The preview uses this week’s training, recovery and booked departures to show who can cover the spot. A teammate’s trip can leave too few players for a bench and push the second step back. A trip for the youngster that clashes with a required game blocks the second booking in either order.

| Current trait | What the coach gives up | Replacement at the same level |
| --- | --- | --- |
| Hothead | More big hits, with a risk of getting beaten | Brick Wall reduces busts and offloads with support in the tackle. |
| Gambler | More interceptions, with a risk of a bad read | Last Line improves the chase and one-on-one defence. |
| Razzle Dazzle | More miracle offloads, with a risk of spills | Offload King gives a smaller, safer offload boost. |

**Start** costs no cash. It applies [Stand him down](club-decisions.md) once, including morale, supporters and any protection from a worn-in Quiet Mouthguard. The save records the incident, actual ruling and original spot. The two ordinary answers and the default still close the offer.

1. **Out of the whole side.** Serving this incident’s ban in the first regular game counts. If a trial or Cup tie used it up, or gear prevented it, use **Leave out this game** from the detail or Swap. The fit player keeps training. The saved side stays intact while this game’s starting nine, bench, auto-fill and previews leave him out. **Undo omission** restores his availability before kickoff.
2. **Bench.** Select him as a substitute. He can come on during play. If automatic cover pulls him into the nine, **Fix line-up** and **Open Swap** show the vacancy and put an available substitute first. Opening Swap keeps the saved seats intact. Confirm each cover choice until the forecast shows him on the bench. With nine or fewer fit players the bench step pauses because all must start.
3. **Start.** Compare him with the named player who covered his spot during the bench game. The [match record](../../src/systems/matchday.ts) tracks that starter’s tackles, tries and line breaks by player ID. A legacy event with only a name counts when the starter is its only match among that team’s frozen starters and bench. Starting anywhere in the nine completes the mission.

Only settled regular games count, including losses and skipped matches. Forced absences, unrelated bans and non-League dates pause the sequence. Missing a step voluntarily ends it. Ending the mission cancels a voluntary omission and leaves the original ruling in place. There is no second ban.

An active save needs a dated entry for every settled week since acceptance, including byes and forced pauses. A League game played without an accepted team sheet is logged as a pause against that game (#1535). A live match gets its entry only when it finishes. Completed saves retain their original wording. The recorded decision must agree with any pending choice and exchange receipt.

**Choose before advancing.** Completion frees the active slot. The [earned choice](../../src/systems/miniMissions/curfew.ts) remains available in the result and on the player page. Keep, departure or advancing without choosing leaves the original trait intact. Swap rechecks the exact level and replaces one trait in one saved change. An offered or active **Pass it on** lesson for the same skill blocks the exchange until resolved. A failed write leaves the choice available. The outcome names both traits. Traits and Record retain a dated exchange after the result leaves the twelve-entry history.

Brick Wall needs support. The first credited team tackle requires the modifier to apply and a second defender to join. Commentary, the match report and Record name the teammate. A solo tackle earns no credit. In the [replay test](../../tests/ui/miniMissionCurfew.test.ts), Lachie Cobbleton and Hayden Paewai make the same stop after a restart.

## Two weeks on the stairs

[Issue #1362](https://github.com/ch-leon/nrl-sim/issues/1362) adds a third reply to **A week with the fitness guru** in standard League. A fit first-grader aged 21 or under must have started the last two played regular games, have no Workhorse and have room for six points on his Stamina bar.

**Book the coach** and **Two weeks on the stairs** each cost $8,000 once and give Workhorse I immediately. **Save the cash** remains the default. The longer route names the likely cover and compares the same player’s XP before the session, after paying and after completing the block. In [Toby Wexbury’s season](../../tests/systems/miniMissionConditioning.test.ts) he earns 15, 18 and 19.8 XP per fit training week. With Workhorse I he gives up 36 XP each game he spends on the bench, earning 36 instead of 72 before match bonuses.

**Bench him twice in three available games.** The team sheet at kick-off counts, even on a loss or Skip. A substitute can stay unused or come on later. Starting by choice or leaving him out entirely uses a chance. A forced absence or a game where every fit player must start pauses the step. If the saved substitute will start as cover, **Open Swap** suggests someone else for the vacancy. Only the remaining required bench games reserve him. A missed deadline, departure or abandonment leaves the original fee and Workhorse level in place.

The second bench game grants at least Workhorse II and up to six Stamina. A higher level stays. Spending points or running a drill that cuts the remaining gain requires confirmation. If automatic spending would cut it, the weekly warning links to Settings. A selection at risk takes priority and points to the line-up.

The result separates the Stamina bar from the fit training calculation. The first later training award at the club that season records the actual XP, including Young Gun and any injury penalty before recovery. Record keeps both figures after a sale or after the result leaves the twelve-entry history.

## Next steps

[The fans pick](https://github.com/ch-leon/nrl-sim/issues/1363) follows **Cameras in the sheds**.
