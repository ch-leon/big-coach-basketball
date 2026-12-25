# Club loop — Stage 3a: missions

Stage 3a of the club loop, approved by Leon on 2 December 2026 with the choices
listed under Decisions. Work item PP-23 (Stage 3: missions and sponsors) covers this
and the sponsors spec (Stage 3b), which is written separately. Built so far: the save
([#992](https://github.com/ch-leon/nrl-sim/issues/992)), the scouts' rules
([#993](https://github.com/ch-leon/nrl-sim/issues/993)), the Send the Scouts button
([#994](https://github.com/ch-leon/nrl-sim/issues/994)), the mission rules
([#995](https://github.com/ch-leon/nrl-sim/issues/995)), offers
([#996](https://github.com/ch-leon/nrl-sim/issues/996)), send and return
([#997](https://github.com/ch-leon/nrl-sim/issues/997)), the Bush Bus with its
recruit ([#998](https://github.com/ch-leon/nrl-sim/issues/998)), the Missions screen
([#999](https://github.com/ch-leon/nrl-sim/issues/999)), the QA coaches' missions with
the checked season table ([#1000](https://github.com/ch-leon/nrl-sim/issues/1000)), Show and
Tell ([#1001](https://github.com/ch-leon/nrl-sim/issues/1001)) and The Long Lunch
([#1002](https://github.com/ch-leon/nrl-sim/issues/1002)).

Stage 3a is missions and the scouts' mid-season list. Now and then a job turns up
for one of the players: a ribbon to cut, a bus tour of the bush clubs. The coach can
send someone for a week or two, and he comes back with something. The cost is going
without him. Separately, the coach can spend Smarts to send the scouts out for a new
recruit list mid-season, and it costs more each time in a season.

It follows [Stage 1](club-loop-stage-1.md) and needs only Stage 1's currencies. Two
more missions are named here that waited for [Stage 2](club-loop-stage-2.md)
(supporters) and Stage 3b (sponsors); this spec names their hooks and leaves what
they pay to those stages. Both are now built. Scope is League careers with Card Week off (`clubLoopOn`).
Nothing here touches the match engine. The numbers are playtest defaults;
[#547](https://github.com/ch-leon/nrl-sim/issues/547) owns tuning.

Stage 3a ships in eleven issues, built in order. Each waits for the one it names.

| Issue | Adds | Section | Waits for |
| --- | --- | --- | --- |
| [#992](https://github.com/ch-leon/nrl-sim/issues/992) | Saved missions and the scouts' count | Save section | Nothing |
| [#993](https://github.com/ch-leon/nrl-sim/issues/993) | The scouts' rules and the action that sends them | Send the scouts | [#992](https://github.com/ch-leon/nrl-sim/issues/992) |
| [#994](https://github.com/ch-leon/nrl-sim/issues/994) | Send the scouts on the Recruit screen | On screen | [#993](https://github.com/ch-leon/nrl-sim/issues/993) |
| [#995](https://github.com/ch-leon/nrl-sim/issues/995) | Mission rules: the catalogue, who can go, the preview | Missions, Who can go, Time away | [#992](https://github.com/ch-leon/nrl-sim/issues/992) |
| [#996](https://github.com/ch-leon/nrl-sim/issues/996) | Mission offers turn up and lapse | How a mission turns up | [#995](https://github.com/ch-leon/nrl-sim/issues/995) |
| [#997](https://github.com/ch-leon/nrl-sim/issues/997) | Send and return, with Open the New Roundabout end to end | Send and return, Cover and guards | [#996](https://github.com/ch-leon/nrl-sim/issues/996) |
| [#998](https://github.com/ch-leon/nrl-sim/issues/998) | Two Weeks on the Bush Bus and its recruit | The first set | [#997](https://github.com/ch-leon/nrl-sim/issues/997) |
| [#999](https://github.com/ch-leon/nrl-sim/issues/999) | The Missions screen, labels, Build and Guide copy | On screen | [#998](https://github.com/ch-leon/nrl-sim/issues/998) |
| [#1000](https://github.com/ch-leon/nrl-sim/issues/1000) | QA coaches take missions, and the season table is checked | Season table | [#999](https://github.com/ch-leon/nrl-sim/issues/999) |
| [#1001](https://github.com/ch-leon/nrl-sim/issues/1001) | Show and Tell (school visit) | Hooks for other stages | [#999](https://github.com/ch-leon/nrl-sim/issues/999) and Stage 2 |
| [#1002](https://github.com/ch-leon/nrl-sim/issues/1002) | The Long Lunch (sponsor lunch) | Hooks for other stages | [#999](https://github.com/ch-leon/nrl-sim/issues/999) and Stage 3b |

## Decisions

Leon's choices on 2 December 2026. A section that depends on one cites its number.

| # | Question | Chosen |
| --- | --- | --- |
| 1 | The first set of missions | The drafted set, less the staff ones (decision 4): two built now, two named and waiting on Stage 2 and sponsors |
| 2 | Who can go on a player mission | One of the club's best five players |
| 3 | Do missions add growth? | No, unless XP or a stat is the mission's stated reward. The away player earns no XP for the weeks he misses |
| 4 | Staff missions | Left out for now: a staff member's absence costs nothing real today |
| 5 | How missions are limited | They are not always open. A mission turns up at random, or because something happened, and lapses if it isn't taken |
| 6 | The scouts' price | 40 Smarts, then 40 more each time in a season |
| 7 | What the Scout Office does for the scouts | Needs one. Level sets the new faces: 4, 6 or 8 |
| 8 | When to build | Start now on everything that can be built. The rest is filed and marked as waiting |
| 9 | How time away is counted | In weeks, not league matches |
| 10 | Calling a mission home early | Yes. No reward and no refund |
| 11 | Where missions sit | Squad ▸ ⋯ ▸ Missions, beside Drills, for now |

## Missions

A mission sends one player away and brings something back.

- **The cost is his absence.** Whoever goes is away from the club for a week or two.
  Some missions also cost a little Smarts for the bus fare. None costs cash.
- **Missions turn up; they are not a menu** (decision 5). See How a mission turns up.
- **Nothing the coach pays for is left to chance.** Which mission turns up, and when,
  is the game's doing and costs nothing. Once one is on offer, the preview says what
  comes back before the coach confirms. The one surprise is who the Bush Bus recruit
  turns out to be; his position group, rating range and age range are in the
  preview.
- **Skills Camp and Big Mick's two contests are missions.** Their rules, dates and
  rewards do not change ([player assignments](player-assignments.md),
  [individual challenges](individual-challenges.md)). They are listed on the
  Missions screen.
- Missions change no match input other than who is available, and stay out of the
  match engine.

### The first set

The catalogue is `MISSIONS` in `src/data/missions.ts`.

| Mission | Who goes | Away | Price | Brings back | Needs | Built in |
| --- | --- | --- | --- | --- | --- | --- |
| Skills Camp (built) | One player | Week 5 | Free | 70 base XP | Nothing | Shipped |
| Big Mick's Break the Line (built) | One player | Week 6 | Free | XP, and cash and an honour for a win | Nothing | Shipped |
| Mick's Invitational (built) | One player | Week 14 | Free | XP, and cash and an honour for a win | Win Break the Line once | Shipped |
| Open the New Roundabout | One player | 1 week | Free | $3,000 | Nothing | 3a |
| Two Weeks on the Bush Bus | One player | 2 weeks | 16 Smarts | A recruit you can sign, in the position group you ask for | Scout Office | 3a |
| Show and Tell (school visit) | One player | 1 week | 45 Snags | 90 supporters | Canteen | [#1001](https://github.com/ch-leon/nrl-sim/issues/1001) (Stage 2's numbers) |
| Kev's Specialist Session | One player | 1 week | 60 Snags | Kev's Last Pair (a kit-bag item that lends Marksman II) | Nothing | [#1583](https://github.com/ch-leon/nrl-sim/issues/1583) (Specials 4/6) |
| The Long Lunch (sponsor lunch) | The club's best player | 1 week | The Snags of one sit-down with that sponsor (25, 30, 40 or 50) | Two steps of that sponsor's bar | Sponsor Board | [#1002](https://github.com/ch-leon/nrl-sim/issues/1002) (Stage 3b's numbers) |

- A mission that needs a building can turn up only while a copy of the building is
  placed, at any level.
- **Open the New Roundabout.** The council wants a starter to cut a ribbon. The
  $3,000 is the same in every league and on every difficulty, and is booked once as
  income (`mission: roundabout`). It is the starter mission: no building, no price.
- **Two Weeks on the Bush Bus.** The coach asks for a position group: guards,
  forwards or a centre (`POSITION_GROUPS`, `MISSION_ASKS`). The player comes back with one recruit in that group, rated the
  way the yearly list is (`poolTarget`, so each Scout Office level is worth about 3
  rating points) and, at Scout Office level 3, aged 21 or under. The recruit stays on
  the Recruit list, marked "Found by" the player, until the next yearly list. Signing
  him costs the usual fee and cap room. If nobody signs him he joins the open pool
  and a rival may take him at the season's end.

### How a mission turns up

A mission is on offer only when it has turned up (decision 5). The check runs once
for every League slot that settles, in the same change as the weekly pay.

| Mission | Turns up |
| --- | --- |
| Open the New Roundabout | At random: 1 chance in 4 each week, and not within four weeks of the last one |
| Two Weeks on the Bush Bus | When a squad player picks up an injury of three weeks or more ("a bush club heard you're short"), or at random, 1 chance in 8 each week. Not within six weeks of the last one |
| Kev's Specialist Session | At random: 1 chance in 10 each week, and not within six weeks of the last one. Never while the club owns Kev's Last Pair ([Specials](specials.md), Gear lends a trait) |
| Show and Tell | The week after an outreach day ([Stage 2](club-loop-stage-2.md), Show and Tell). Never at random, and no gap of its own. Not at 3,300 supporters |
| The Long Lunch | When a sponsor with a longer bar is at least half won over, with two or more steps to go ([Stage 3b](club-loop-stage-3b-sponsors.md), The Long Lunch). Never at random, and not within four weeks of the last one |

- **An offer stays open for three weeks:** the week it turns up and the next two.
  If nobody is sent by then it lapses, with a News line. It will turn up again.
- **The season.** Offers turn up from Week 5 (Round 1). No offer turns up that could
  not be finished before the finals: the last week a one-week mission can leave is
  Week 23, and a two-week mission Week 22. An open offer lapses at that point.
- **One of each.** A mission is not offered again while its offer is open or while
  it is out.
- **A warning before it lapses.** The existing reminder for closing events
  (`closingEventOpportunities`) covers an offer in its last week: an advance that
  would let it lapse offers a look or an explicit carry-on, and fast-forward stops
  the same way. Nothing is ever taken for the coach. Since #100 (basketball) Play Week no longer stops for it: the
  offer is on SEASON's dot and in News while it stands. A run of several weeks still does.
- **The dice.** The random chance for a week is worked out from the career's seed,
  the season, the week and the mission, and nothing else. It never reads or moves
  the shared dice (`rngSeed`), so no match changes, and a reload gets the same
  offers.
- **Other stages add triggers** by posting an offer: `postMissionOffer(state,
  missionId, why)`. The offer then follows every rule above.

Built in [#996](https://github.com/ch-leon/nrl-sim/issues/996) (`src/systems/missionOffers.ts`):

- **When it runs.** `settleMissionOffers` runs in `finishLeagueInterval` for the slot
  that has just settled, beside `payClubLoopSlot` and under the same marker
  (`clubLoopSlotDue`), on the career as it moves to the next week. So "the week" an
  offer turns up in is the week the club is now on: an offer posted as Week 4 settles
  is open from Week 5. It first lapses the offers past their time, then rolls for each
  mission. Run twice on one slot it changes nothing more.
- **The window.** An offer records the calendar count it turned up at (`offeredAt`)
  and the last count it is open (`lapsesAfter`, two more), and lapses as the next
  slot settles. Near the finals the window is cut to the last week the mission can
  leave (Week 23, or Week 22 for the Bush Bus), so `lapsesAfter` is always the real
  last week. The season's final slot lapses anything still open, so no offer carries
  into the next season.
- **The gaps** count from the slot it last turned up in (`lastOffered`), in the same
  season only. (In a League career the calendar count carries on into the next
  season while the week starts again at 1; save validation reads counts season by
  season, so the gap does too.)
- **The dice** are `missionOfferRoll`: mulberry32 seeded with a hash of the career's
  `scheduleSeed` (set once when the League career starts, and kept every season), the
  season, the week and the mission.
- **A long injury** is a squad player whose injury count went up during the slot to
  three weeks or more (recovery only takes weeks off, so a rise is a new knock). It is
  read from the week's checkpoint and the settled career; nothing new is saved. The
  Bush Bus still needs its Scout Office and its gap.
- **The numbers** sit beside the catalogue in `src/data/missions.ts`:
  `MISSION_OFFER_RULES` (each mission's chance and gap), `MISSION_OFFER_WEEKS` (3)
  and `MISSION_LONG_INJURY_WEEKS` (3).
- **The reminder.** `closingEventOpportunities` adds a row for each open offer that
  would lapse before the advance ends and could be taken now (no `missionOptionBlock`:
  an offer blocked by a mission already out, or by too little Smarts, is not named).
  Its key names the offer, so acknowledging it once covers that offer only. A
  fast-forward stops with "Open the New Roundabout: the offer lapses this week." The
  reminder's Review button opens the Events list, which lists the open offers and
  whoever is out, each with a button to the Missions screen (since
  [#999](https://github.com/ch-leon/nrl-sim/issues/999)).
- **News and toasts.** Each offer that turns up posts one line from Mick, naming the
  mission, what it is and the last week to take it ("Take it by Week 9."). Each lapse
  posts one line naming the week the offer turned up ("Open the New Roundabout,
  offered in Week 21, has lapsed. The roundabout opened itself. Nobody noticed."), so
  two lapses of one mission in a season don't read the same
  ([#1669](https://github.com/ch-leon/nrl-sim/issues/1669)). They are posted after
  the slot is saved.

For scale, as measured in [#1000](https://github.com/ch-leon/nrl-sim/issues/1000)
(Season table): the Roundabout turns up about 2.8 times a season, and the Bush Bus
about 1.5 times for a club with a Scout Office, a few of those after a long injury.

### Who can go

A mission on offer takes a squad player who is:

- fit and not suspended now, and with the club (not away, and not booked on a camp
  or contest in any week the mission covers);
- **one of the club's best five** by overall rating among fit, unsuspended squad
  players (`overallRating`; decision 2). A reserve nobody would miss cannot be sent:
  the absence has to cost something. Ties go to the younger player, then squad order;
- covered: see Cover and guards.

`missionOptions` gives every open offer the reason it can't be taken, and
`missionCandidates` gives every player the reason he can't go, or none
(`src/systems/missions.ts`, built in [#995](https://github.com/ch-leon/nrl-sim/issues/995)):

| Reason | When |
| --- | --- |
| `closed` | Not a League career with the club loop on, or the season is not running |
| `out` | A mission is already out |
| `too-early` | Before Week 5 (Round 1) |
| `too-late` | It could not be back before the finals |
| `locked` | The mission needs a building that is not placed (the Bush Bus's Scout Office) |
| `signed`, `no-space` | The Long Lunch only (#1002): its sponsor has signed since the offer turned up, or its bar is one step short with every sign space taken, so the lunch would move nothing |
| `full` | Show and Tell only (#1001): supporters are at 3,300, so the visit would bring nobody |
| `short` | Too little Smarts (with how much more). The Long Lunch and Show and Tell count Snags |
| `away`, `injured`, `suspended`, `booked` | The player (with what he is away at or booked on, and that week) |
| `not-first-grade` | The player is not one of the best five |
| `not-best` | The Long Lunch only: the player is not the club's highest-rated fit player |
| ~~`no-cover`~~ | Removed 4 Dec 2026: there is no minimum squad, so a mission never refuses for cover; a short side plays a man down |

`previewMission` also refuses `not-offered` (no open offer for the mission),
`selection` (the player is not in the squad) and `ask` (the Bush Bus needs a position
group; the Roundabout takes none).

### Time away and the calendar

The season's fixed dates do not move. Skills Camp is away in Week 5, Break the Line
in Week 6 and the Invitational in Week 14, as now.

- **Time away is counted in weeks** (decision 9). A mission leaves when the coach
  confirms it. A one-week mission is away for the current week and back when it has
  settled; a two-week mission is away for the current week and the next. The
  preview names every match missed and the week he is back for.
- So what a trip costs depends on the weeks it lands on. A week with a league match
  costs that match. A cup week costs the tie if the club is still in the cup, and
  nothing if it is not. Any two weeks in a row from Week 5 hold at least one league
  match.
- **The cup's first round** is drawn as Week 6 settles. A two-week mission leaving in
  Week 6 reads the club's Week 7 tie from that same draw, worked out from the saved
  entry; a bye is no match. Later rounds are drawn before any mission could cover
  them.
- **The camp leaves with Week 5's match**, so through Week 5 the camper is booked,
  not yet away. Either way he can't go on a mission that covers Week 5.
- **No clash with the camp and contests.** A player booked for the camp or a contest
  can't go on a mission that covers that week, and the camp and contest booking
  screens refuse a player who is away. Different players can be away in the same
  week if the cover is there.
- **One out at a time.** One of the new missions can be out at once. The camp and
  the contests do not use its place.
- **Call home** (decision 10). Between matches the coach can call a mission off.
  The player is back for the next match and brings nothing; the Smarts are not
  refunded. This is the way out if injuries leave the club short while someone is
  away.

### Cover and guards

- **Cover.** There is no cover rule (changed 4 Dec 2026, when the minimum squad went).
  A mission is never refused because it leaves the club short: a short club plays a
  man down. The player must still be fit, unsuspended, not away or booked.
- **Lineup.** The away player stays in the squad and keeps his saved seat, captaincy
  and kicking; temporary cover fills in, as it does for a camp.
- **Sale, release and Undo.** A player on a mission can't be sold or released
  (`campDisposalProblem`, widened). Nobody else is held back: there is no cover rule.
- **Drills.** An away player can't be drilled (the existing `away` reason).
- **Injuries and bans.** A mission rolls no injury or ban. The one recovery and
  discipline clock keeps running for an away player as it does today.

### Growth

A mission adds growth only when XP or a stat is its stated reward (decision 3).

- Of the missions here, only the three already built give XP: the camp and the two
  contests. They keep it. Their size is #547's to tune.
- None of the new missions gives XP, a stat, a ceiling, a trait or a currency that
  buys drills. A later mission may, if that is what it says it brings back.
- The away player earns no weekly training XP and no match XP for the weeks he
  misses, as an away camper earns none today. A starter who misses one league match
  gives up about 50 base XP (10 training, 40 match); two is about 100, close to one
  level for a prime-age player.
- So a new mission always takes a little growth away. Stage 1's test run showed
  drills can more than double squad growth; missions pull the other way.

### Send and return

Built the way Stage 1's drill action is. The rules are in `src/systems/missions.ts`
and the action in `src/systems/missionCommit.ts`.

- `previewMission` is the one calculation: who goes, every match missed, the week he
  is back for, the price and the Smarts left, and what comes back. It refuses with
  the reasons above, and when the mission is not on offer. For the Bush Bus, #995's
  preview names the group asked for and the age cap (21 at Scout Office level 3);
  [#998](https://github.com/ch-leon/nrl-sim/issues/998) adds the rating range with
  the recruit's rules. It never says who he is.
- `confirmMission` recomputes the preview against the live career and applies
  nothing if anything changed, returning the new preview. It refuses under the same
  holds as a drill (a settling slot, a parked match, a failed or unsaved settlement:
  `drillHeldProblem`). The debit, the mission and the used-up offer go into one
  candidate career, saved through the active slot before it is installed. A failed
  save spends nothing and sends nobody.
- **Leaving.** The player is away from the moment the confirm saves. There is no
  booked-but-not-left state.
- **Coming back.** `settleMissions` runs in `finishLeagueInterval`, beside
  `payClubLoopSlot`, on the slot that has just settled. It counts the week; when the
  last one is counted the reward, the receipt and the player's return go into the
  same state change, and the same save, as the slot. A failed settlement or a failed
  save never returns the player without the reward or pays the reward twice.
- **Offers** are posted and lapsed in the same step, after returns.
- **Fast-forward** settles missions the same way. A return posts a News line and a
  toast, and so does a new offer.
- **Call home** is a confirm of its own, under the same holds.
- **The Bush Bus recruit** is made when the mission returns, from a seed of the
  career's seed, the mission and the slot it left in. It never touches the shared
  dice, so no match changes, and a reload gets the same recruit.

Built in [#997](https://github.com/ch-leon/nrl-sim/issues/997) (`applyMission`,
`settleMissions`, `callMissionHome` and the News lines in `src/systems/missions.ts`;
`captureMissionPreview`, `confirmMission`, `captureCallHomePreview` and
`confirmCallHome` in `src/systems/missionCommit.ts`):

- **Sending.** `confirmMission` reruns `previewMission` and compares it whole with the
  preview the coach saw; anything different hands back the new preview (`changed`).
  The out record's `leftAt` is the calendar count the career is on when he leaves (the
  count after the last settled slot, as #996 counts `offeredAt`), with all the
  mission's weeks to go. The lineup is not touched: he keeps his seat and cover fills
  in at kick-off.
- **The weekly count.** `settleMissions` runs on the career as it moves to the next
  week, under the same marker as the pay (`clubLoopSlotDue`), and before
  `settleMissionOffers`. It takes one off `weeksToGo`; when the last week settles, the
  receipt's `backAt` is the count after that slot (so a one-week trip has
  `backAt = leftAt + 1`). The reward goes on the money and on the season's books in
  the same change, and after the slot saves a `money:changed` (reason
  `mission: roundabout`, already booked, stamped with the week that settled) feeds the
  weekly ledger. That reason falls on the books' Other line.
- **Calling home.** The receipt's `backAt` is the count the career is on, so one
  called home in the week he left has `backAt = leftAt`. Refused (`none`) when nobody
  is out. Mick posts one line ("{player} is back before the ribbon's cut. The council
  keeps its fee and its sausage roll.").
- **The Bush Bus couldn't be sent yet.** Its reward is a recruit, which
  [#998](https://github.com/ch-leon/nrl-sim/issues/998) builds, so `confirmMission`
  refused it (`not-built`) and nothing was spent. #998 removed the refusal.
- **Guards.** `campDisposalProblem` now checks cover in every week a trip covers (one
  for the camp and contests, one or two for a mission), whether or not that week has a
  match.
- **No screen.** Until [#999](https://github.com/ch-leon/nrl-sim/issues/999), the
  `?e2e` build exposed `window.__nrlMissions` (`missionDevHook`), which ran the same
  preview and confirm in one step. #999 removed it: the Missions screen sends and
  calls home, and the tests use a helper of their own (`tests/helpers/missionSend.ts`).

Built in [#998](https://github.com/ch-leon/nrl-sim/issues/998) (`bushBusRecruit`,
`bushBusSeed` and `bushBusMaxAge` in `src/systems/missions.ts`; `missionFinds` in
`src/systems/playerCareer.ts`; the pin on `src/ui/screens/recruit.ts`):

- **The ask.** Three groups: guards, forwards and centres
  (`MISSION_ASKS`, one per `POSITION_GROUPS` value), as #995 built the preview. The
  out record keeps it (`ask`).
- **The preview** says, for the recruit, the group asked for, the rating range and the
  age cap, never who. The range is `{ target, low, high }`: `target` is `poolTarget`
  rounded, and `low`–`high` is every overall a yearly-list free agent can land on
  around it (two ±8 rolls, then each stat ±6: target ±22, clamped to the stat range;
  `freeAgentRange`). Most land within about 8 of the target. The range and the age
  cap are worked out as the club stands at the preview; the recruit is made at the
  return, from the club as it stands then (a Scout Office upgraded or sold while he is
  away moves both).
- **The recruit** is made as the last week settles, inside `settleMissions`'s state
  change, so the slot's save carries the receipt and the recruit together. One player:
  a position drawn from the group asked for, the yearly list's quality
  (`generateFreeAgent` around `poolTarget`), and, with a level-3 Scout Office, an age
  from 17 to 21 (otherwise the generator's usual 17–36). He takes the next career id
  (`admitGeneratedPeople`) and joins the open pool, off the shortlist. The receipt's
  reward is `{ kind: 'recruit', playerId, playerName }`.
- **The seed** is a hash of the career's `scheduleSeed`, the mission id, and the season
  and calendar count it left in (`out.season`, `out.leftAt`). `rngSeed` is never read
  or moved, so a career sends the bus and plays the same matches as one that doesn't;
  a reload or a retried save makes the same man once.
- **Pinned.** `missionFinds` lists the recruits a receipt from the career's season
  names. While he is in the open pool he is on the Recruit list (`discoveredFreeAgents`
  counts him as pinned, beside juniors, released players and old boys) and at the top of
  it, above the shortlist and on the whole list, marked "Found by" with the finder's
  surname (the full name is in the tooltip), so the player's own name keeps its room on
  a phone. Signed, or gone to a rival, he is not in the pool and not listed. At the
  next yearly list the season has turned over, the receipt is last season's and he is
  an ordinary pool player: listed only if that list draws him.
- **The return line** names the recruit's group with its article ("a half", "an
  outside back").

### Hooks for other stages

A mission's reward has a kind. 3a builds `cash` and `recruit`. Two kinds were named
and left empty; both are now built: `sponsorProgress`
([#1002](https://github.com/ch-leon/nrl-sim/issues/1002)) and `supporters`
([#1001](https://github.com/ch-leon/nrl-sim/issues/1001)).

| Hook | Used by | The other stage decides |
| --- | --- | --- |
| Reward kind `supporters` | Show and Tell | How many supporters, the Snags price, and what makes it turn up ([Stage 2](club-loop-stage-2.md), Show and Tell: 45 Snags, 90 supporters, the week after an outreach day) |
| Reward kind `sponsorProgress` | The Long Lunch | Which sponsor, how much progress, the Snags price, and what makes it turn up (Stage 3b) |
| `postMissionOffer(state, missionId, why)` | Any stage | When its own events put a mission on offer |
| A returned mission's receipt (`missionId`, who went) | Gear found on a mission (Stage 4) | What drops and when |

Neither waiting mission needed a new part of the save: each added its mission id to
`MISSION_IDS` and its reward kind to the receipt and its check, with no new save
version. Stage 2 names its 2,400-supporter milestone (`awayBus`) for "a supporter
mission"; Show and Tell turns up after an outreach day instead, so that hook is still
free.

**Show and Tell** is built ([#1001](https://github.com/ch-leon/nrl-sim/issues/1001));
its numbers are in [Stage 2](club-loop-stage-2.md), Show and Tell. What it changed
here:

- `MISSION_IDS` has `showAndTell`, the offer reasons have `afterOutreach` (only Show
  and Tell's, and Show and Tell's only), and the reward kinds have `supporters` (on a
  receipt: `{ kind: 'supporters', amount }`, the supporters added, 0 to 90). No new
  save version: the saved shape is the same, and a save from before outreach days
  (v59) can't name it.
- Its offer is posted through `postMissionOffer` as the slot settles, when an
  outreach day ran in the slot just settled (`outreachDayLastWeek`, read off
  `outreach.lastRun`), never by the dice.
- One of the best five goes for one week for 45 Snags. The preview names the
  supporters before and after and any milestone they reach. On return the 90 land
  by Stage 2's rule, as an outreach day's do (`supporterGain`, then
  `settleMilestones`), in the slot's own change, so a milestone's News line comes
  with it. At 3,300 an open offer can't be taken (`full`).
- No mission has a cover rule (Cover and guards). Called home, the Snags stay spent; the
  call-home confirm shows them, as for a lunch.

**Kev's Specialist Session** is built ([#1583](https://github.com/ch-leon/nrl-sim/issues/1583),
[Specials](specials.md), Gear lends a trait). What it changed here:

- `MISSION_IDS` has `kevSession`, and the reward kinds have `gear` (on a receipt:
  `{ kind: 'gear', gearId }`, and only Kev's Last Pair). No new save version: the saved
  shape is the same, as Show and Tell's was. Save validation ties a `gear` receipt to this
  mission and to that one item.
- It turns up at random under the ordinary rules (`MISSION_OFFER_RULES.kevSession`: 1 chance in
  10 a week, six weeks apart), and `missionOfferProblem` refuses it as `owned` once the club has the
  boots. It needs no building.
- One of the best five goes for one week for 60 Snags. The preview names the shoes and what they
  lend. On return the shoes go in the kit bag unworn, in the slot's own change (`grantGear`), with the
  receipt and a News line. A call home brings nothing and the Snags stay spent.

**The Long Lunch** is built ([#1002](https://github.com/ch-leon/nrl-sim/issues/1002));
its rules and numbers are in [Stage 3b](club-loop-stage-3b-sponsors.md), The Long
Lunch. What it changed here:

- `MISSION_IDS` has `longLunch`, the offer reasons have `lunch:crackinBacks`,
  `lunch:dunksAndDuds`, `lunch:boltsAndAll` and `lunch:bigRegs`, and the reward
  kinds have `sponsorProgress` (on a receipt: `{ kind: 'sponsorProgress',
  sponsorId, steps }`). No new save version: the saved shape is the same.
- A mission says who can go (`who` in `MISSIONS`): `first-grade` for the best five,
  `best` for The Long Lunch, which takes only the club's highest-rated fit player
  (`bestPlayerId`) and refuses anyone else as `not-best`.
- A mission's price can depend on its offer: `missionPrice(state, missionId)` is
  the catalogue's price, or for The Long Lunch one sit-down with the sponsor its
  offer's reason names. Its "can't afford" reason counts Snags.
- Its offer is posted through `postMissionOffer` by a sponsor that is ready, never
  by the dice, and follows every rule in How a mission turns up.
- The away player misses the week's match and earns no XP for it, as on any
  mission. The mission out saves nothing new: its sponsor is the last id in
  `clubLoop.sponsors.lunched`.

## Send the scouts

Today the Recruit list changes once a year, when the coach picks next season's
league. Mid-season nothing new arrives. Stage 3a adds one paid action on the Recruit
screen: SEND THE SCOUTS.

- **Needs a Scout Office** (decision 7). Without one the button says so.
- **Price** (decision 6): 40 Smarts the first time in a season, 80 the second, 120
  the third, and so on. The count goes back to zero when the season rolls over.
  There is no other limit.
- **Who turns up.** New players are made and join the open pool for good, then the
  shortlist of 12 is rebuilt: the new faces first, the rest filled from players
  already in the pool.

  | Scout Office | New faces | How good |
  | --- | ---: | --- |
  | Level 1 | 4 | The yearly list's target, about 3 rating points above no office |
  | Level 2 | 6 | About 3 more |
  | Level 3 | 8 | About 3 more again |

  Quality is the yearly rule unchanged (`poolTarget`): the Scout Office, the Academy
  and supporters all count as they stand on the day. Juniors, players the club
  released and old boys stay on the list as now.
- **Signing** is unchanged: the fee, cap room, a squad under 30, the five-second
  undo, and a deal to the end of this season.
- **Rivals** sign only at the season's end, as now, so a new face the coach passes
  on may turn up at a rival next year.
- **Dice.** The new faces come from a seed of the career (its League schedule seed,
  `competitions.leagueCareer.scheduleSeed`), the season and the count of refreshes
  so far. It never touches the shared dice, so no match changes, and the
  same refresh on a reload gives the same players.
- **Preview and confirm** as a drill: the price, the Smarts left, how many new
  faces, then confirm or cancel. The same holds apply. A failed save spends nothing.
- **Wording.** In code and copy this is a refresh or "the scouts", never a "paid
  reroll": Smarts are earned on the grounds and are never sold, which is what
  [tone.md](../hub/tone.md) and the ratings guardrail
  (`tests/commercial/ratingsGuardrail.test.ts`) allow.

A refresh adds no stat growth. It can lift a squad's rating by signing better
players, limited as always by cash, the cap and squad size; #547 should watch it.

Built in [#993](https://github.com/ch-leon/nrl-sim/issues/993): the rules are in
`src/systems/recruitRefresh.ts` (`previewRefresh`, `applyRefresh`, the price and
new-face tables) and the action in `src/systems/recruitRefreshCommit.ts`
(`captureRefreshPreview`, `confirmRefresh`). The preview carries the new players
themselves and the rebuilt list, so a confirm installs exactly what was previewed;
if the Smarts, the Scout Office or the pool moved in between, confirm hands back the
new preview instead. The count is not reset by a hook at the rollover: a saved
`recruitRefresh.season` older than the career's season reads as none used, and the
next refresh writes the new season. The scouts' seed hashes `scheduleSeed`, the season and
the count. `scheduleSeed` is set once when the League career starts (from the clock,
unless a seed is chosen), is saved and validated, and does not change when the
season rolls over; `clubId` could not be used, since it is `'player'` in every
career. The new players take the next free
`career-person` ids, as the yearly intake's do; if those ever ran out the scouts
would be refused and nothing spent. Refused outside a League career with Card Week
off, without a Scout Office, with too little Smarts, while a week is settling or a
match is parked, or when the save fails.

## Save section

Stage 3a adds two parts to `GameState.clubLoop`.

| Key | Holds |
| --- | --- |
| `missions.offers` | The offers open now: for each, the mission's id, the calendar count (`elapsedIntervals`, counted as `lastPaidSlot` counts it) it turned up at, the count it lapses after, and why it turned up (`random`, or a trigger's name) |
| `missions.lastOffered` | For each mission that has ever turned up: the slot it last turned up in, as `{ season, elapsedIntervals }` (save validation reads calendar counts season by season) |
| `missions.out` | The mission that is away now, or `null`: the mission's id, the player's id and name, the season, the calendar count it left at, the weeks still to go (1 or 2), what was asked for (a position group, or `null`), and the Smarts paid |
| `missions.log` | A receipt for each mission that has ended: the mission, who went (id and the name at the time), the season, the counts it left and came back at, whether it was called home, and what it brought (`{ kind: 'cash', amount }`; `{ kind: 'recruit', playerId, playerName }`; `{ kind: 'sponsorProgress', sponsorId, steps }` for The Long Lunch; `{ kind: 'supporters', amount }` for Show and Tell; `null` when called home) |
| `recruitRefresh` | `{ season, used }`: how many times the scouts have gone out in that season |

Built in [#992](https://github.com/ch-leon/nrl-sim/issues/992): the types are `MissionsState` and its parts in
`src/core/state.ts`, and the ids the save accepts are in `src/data/missions.ts`
(`MISSION_IDS`: `roundabout`, `bushBus`; offer reasons `random`, `longInjury`;
reward kinds `cash`, `recruit`; #1002 added `longLunch`, the four `lunch:` reasons
and `sponsorProgress`, and #1001 added `showAndTell`, `afterOutreach` and `supporters`,
each with no new save version). Offers are this season's: [#996](https://github.com/ch-leon/nrl-sim/issues/996)
lapses every open offer as the season's final slot settles, before the rollover.

The Bush Bus recruit is an ordinary player in the open pool. He is pinned to the
Recruit list while a receipt from the current season names him; no new field goes on
the player.

Player absence is read through the one existing place: `clubReservations` and
`awayPlayerIds` (`src/systems/playerAvailability.ts`) gain missions as a third
source, and a reservation covers a run of weeks, not one. Everything that already
asks who is away (match day, training, lineup, drills, sales) then follows.

Built in [#995](https://github.com/ch-leon/nrl-sim/issues/995): a reservation runs
from `week` to `lastWeek`, both counted (`reservationCovers`); the camp and the
contests cover one week. The mission that is out is listed from the current week to
the last of its weeks to go, always away. The cover projection
(`projectCampDeparture`), the match boosters and the fatigue preview count everyone
whose reservation covers the week. Save validation compares a mission out only with
the camp and contests, never with its own reservation.

### Version and migration

Save v56 (`MISSIONS_SAVE_VERSION`), the next free version when [#992](https://github.com/ch-leon/nrl-sim/issues/992) was built.
It migrates from v55.

- A new career starts with no offers, nothing out, an empty log, and
  `recruitRefresh` at season 1, none used.
- An older save gets the same, with `recruitRefresh.season` at its current season.
  Nobody is sent anywhere, nothing is offered until its next slot settles, and
  nothing is paid.
- Save validation refuses: an unknown mission id, reward kind or offer reason; two
  offers for one mission, or an offer for the mission that is out; a mission out for
  a player not in the squad, or one also away at a camp or contest or booked on one
  in a week the mission covers; a mission out from another season, or one that could
  not be back before the finals (still away after Week 23); a
  weeks-to-go that is not 1 or 2; any calendar count that is negative, fractional or
  later than the career's calendar (an offer's lapse is the one count in the future,
  and it can't come before the offer); a `used` that is negative or fractional, or a
  `season` later than the career's; and any of these keys in a save that claims an
  older format. Load, import and export use the same checks.

## How it is built

The existing assignment flow can't carry the new missions as it stands, and
shouldn't be stretched to.

- The camp and the contests are each wired to one fixed week and one named fixture,
  and their save checks pin those weeks. "Away" for the camp exists only while its
  week is running; it is never saved between weeks. A mission that turns up on any
  week and lasts two fits neither.
- What is reused: the one list of who is away (`awayPlayerIds`), which match day,
  training, lineup and drills already read; the cover projection
  (`projectCampDeparture`, which already takes the week); the sale and release
  guard; the closing-events reminder; and Stage 1's preview, confirm and
  verified-save pattern.
- What is new: the mission record under `clubLoop` (above), offers, reservations
  that cover more than one week, and the return step at slot settlement.

The camp and contest code is not rewritten. They join the Missions screen as rows
that open their existing booking screens.

## On screen

- **Squad ▸ ⋯ ▸ Missions**, beside Drills (decision 11). The screen lists, in order:
  who is away now and the week he is back for; the offers open now, each with who
  goes, the weeks away, the price, what comes back and the weeks left to take it;
  the camp and the two contests with their dates and state, each opening its
  existing screen; what else can turn up and how ("Turns up now and then", "Turns up
  when someone's out for three weeks. Needs a Scout Office"); and the last few
  receipts.
- **Sending one.** Pick the offer, pick the player (each shows why he can't go:
  "Not a starter", "Booked for Skills Camp"; since 4 Dec 2026 there is no
  "leaves you one short" refusal), make the ask (a position group), then a confirm with every match missed, the
  week he is back for, the price and the Smarts left. Cancel spends nothing.
- **An offer turning up, or lapsing.** A News line and a toast. The grounds' Events
  list shows open offers with the weeks left, and whoever is out.
- **While he is away.** Lineup, Squad and the player page name the mission and the
  week he is back for, where they name a camp today.
- **Coming back.** A News line and a toast, and the receipt on the Missions screen.
- **Recruit.** SEND THE SCOUTS sits in the Recruit header beside Sort, with its
  price. The line under the header says how many times they have gone this season.
  A Bush Bus recruit is marked "Found by" the player (built in #998: the surname on
  the chip, the full name in its tooltip).
  Built in [#994](https://github.com/ch-leon/nrl-sim/issues/994): the button's second
  line is the price, or why it can't go ("Needs a Scout Office", "Need 12 more
  Smarts", "Finish the week first" while a week is settling or a match is parked,
  "Last week not saved" when the last week's save failed). The confirm is the
  Drills dialog: the price, the Smarts left and how many new faces, never who. A
  `changed` result shows the new preview and asks again; a hold or a failed save
  closes it with its message and spends nothing. After a confirm the Recruit list
  shows everyone, the new faces first and marked New until the screen closes, and a
  toast says they're back. The count ends the line under the header ("scouts sent
  2"), after the bank, so the cap room and the bank keep their place on a phone;
  its tooltip says it in full. The Sort button shows only once the whole list does, so
  on the shortlist SEND THE SCOUTS sits at the header's right on its own.
- **Build, the facility card and the Guide.** The Scout Office says the Bush Bus can
  turn up and that it sends the scouts, as buildings do for drills. The Guide gains
  missions on its Squad page and the scouts in that page's Recruiting section (the
  Guide has no Recruit page of its own). [#994](https://github.com/ch-leon/nrl-sim/issues/994)
  adds the scouts' lines (the Build tile, the facility card, Recruiting and the
  Grounds page's Scout Office line); the Bush Bus line comes with the missions.
- **Phone.** iPhone Safari in landscape, at normal and large text, as the Drills
  screen is checked.

Built in [#999](https://github.com/ch-leon/nrl-sim/issues/999) (`src/ui/screens/missions.ts`;
the trip labels in `src/ui/playerReservations.ts`; the Events rows in
`src/ui/eventOpportunities.ts`):

- **Where.** Squad ▸ ⋯ ▸ Missions, under Drills, with how many offers are open ("2 on
  offer"). Only when `clubLoopOn`: a Card Week career has no entry, no screen and no
  mission rows in the Events list. ◂ Squad goes back.
- **Layout.** Two columns on a phone on its side: away and the offers on the left; the
  camp and contests, what else can turn up and the receipts on the right. The body
  scrolls; the header (the bank) holds still. Every term wraps rather than cuts.
- **An offer** shows Mick's line from its News line (`missionOfferLine`), then Who (one
  of your best five), Away, Price, Brings back (the Roundabout's fee; for the Bush Bus
  "A recruit in the position you pick", and ", 21 or under" with a level-3 Scout Office)
  and Take it by ("Week 8 · 3 weeks left", or "This week · last chance"). An offer that
  can't be taken says why in red (`missionBlockText`), or the hold's message while a
  week is settling or a match is parked, and SEND SOMEONE is off.
- **Sending** is three dialogs on the Drills dialog: who goes (every squad player, those
  who can go first; each who can't shows his reason and does nothing when tapped), the
  ask (three buttons: guards, forwards, centres; the Bush Bus only), and
  the confirm, which is the preview `captureMissionPreview` took: the job, each match
  missed ("Week 5 · Round 1 v …"), the week he is back for, the price, the Smarts left,
  and what comes back. The Bush Bus recruit is "An outside back, about ★★★½, give or
  take", plus "21 or under" with the age cap: the stars are `starsForOverall` of the
  preview's `rating.target`, as the Recruit list draws them. The range (`low`–`high`,
  target ±22) is not shown. `changed` shows the new preview with its message and asks
  again; a hold, a failed save or a refusal closes the dialog and puts its message
  under the header. Nothing is spent until Confirm saves.
- **Away.** The player's name with CALL HOME, then the mission and "Back for Week N".
  CALL HOME opens its own confirm from `captureCallHomePreview`: back for Week N (this
  one), brings back nothing, and the Smarts paid "not refunded".
- **The camp and contests** are the Events list's own rows (`eventOpportunities`) for
  the Skills Camp and the two contests, each with its state, and OPEN calls the same
  `openSkillsCamp` / `openIndividualChallenge` the Events list calls.
- **Could turn up** lists each mission not on offer and not out: "Turns up now and
  then." (the Roundabout), "Turns up now and then, or when someone's out for three
  weeks or more." (the Bush Bus), its terms, and "Needs a Scout Office." in red while
  none is placed.
- **Receipts.** The last five, newest first: "{mission} · {player} · Week N · came back
  with $3,000" (or "with a recruit, {name}", or "called home, came back with nothing").
  A receipt from an earlier season says the season instead of the week.
- **Labels.** Lineup, Squad and the player page name a mission and the week he is back
  for. The Lineup's swap list reads "Open the New Roundabout · back Week 6"; Squad's list,
  where the full name has no room beside a long name at large text, uses the mission's
  short name under his name ("Roundabout · back Wk 6", "Bush Bus · back Wk 7"; the row
  grows to hold it, and its tooltip and aria label keep the full name); the player page reads "… · Away now · Back Week 6"; the
  narrow In side cell and the swap list's pill say "Away". Rows away on a mission are
  marked `data-mission-absence`. As before, a player away on a mission spends his level
  points when he is back, as a contest player does.
- **Events list.** Below the events, one row per open offer ("On offer · take it by
  Week 8 · 3 weeks left", and its reason when it can't be taken) and one for whoever is
  out ("{player} is away · back Week 7"), each with a MISSIONS button.
- **Build and Guide.** The Scout Office's tile ends "· the Bush Bus"; its card adds
  "Lets the Bush Bus turn up: a player away 2 weeks for 16 Smarts, home with a
  recruit"; the Grounds page's Scout Office line adds "lets the Bush Bus turn up"; the
  Squad page gains a Missions section.
- **The developer hook** (`missionDevHook`, `window.__nrlMissions`) is gone. The webkit
  check (`npm run e2e:webkit -- --missions-only`, in the `screens` shard) puts offers
  on the live career and drives the screen itself.

Copy follows [tone.md](../hub/tone.md). Samples, for the voice only:

- Mick, first offer: "Job's come up for one of the boys, coach. He'll be gone a
  week and come back with something. Usually it's useful."
- Roundabout, on offer: "The council's built a roundabout and wants a starter
  to open it. There's a fee, a sash and a sausage roll in it."
- Not a starter: "They asked for a starter, not the bloke who carries the
  cones."
- Roundabout, back: "{player} cut the ribbon, shook the mayor's hand and went round
  four times looking for the exit. The council paid up: $3,000."
- Bush Bus, on offer: "A bush club heard we're short. They'll put one of ours on the
  bus for a fortnight and reckon he won't come home alone."
- Bush Bus, back: "{player} is home with a sunburn, a casserole dish and a {group}
  called {recruit}, who just kept getting on the bus. He's on the Recruit list."
- Lapsed: "The roundabout opened itself. Nobody noticed."
- The scouts, back: "Six new names, coach. One of them can apparently catch."

## Season table

Measured, not estimated ([#1000](https://github.com/ch-leon/nrl-sim/issues/1000)). The
figures come from the test "measures the season table" in `tests/qa/soak.test.ts`
(the CI part for slow QA tests), which prints this table: one season each of eight
League careers per club (AU, Normal, the casual-weekly QA coach, each club its own
eight seeds), with the buildings placed free before Week 1 and the coach taking every
offer it can and sending the scouts as `src/qa/personas/missions.ts` says (the Bush
Bus first when both are open; the scouts only while the bus fare is left over, until
Week 22; never a drill, never a call home). Every figure is a mean per season. A change
that reshuffles the careers moves a figure a little (this is the run on main after
[#988](https://github.com/ch-leon/nrl-sim/issues/988)); the test checks the ranges below.

| Club | Smarts a week | Smarts a season | Roundabout turns up / taken | Roundabout cash | Bush Bus turns up (after an injury) / taken | Smarts on the bus | Scouts sent | Smarts on the scouts | Smarts left |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A level-1 Scout Office only | 3 | 75 | 2.8 / 2.8 | $8,250 | 1.4 (0.3) / 1.4 | 22 | 1.0 | 40 | 13 |
| All four Smarts buildings, level 1 | 16 | 400 | 2.9 / 2.9 | $8,625 | 1.6 (0.1) / 1.6 | 26 | 3.0 | 240 | 134 |
| All four, level 3 | 32 | 800 | 2.8 / 2.6 | $7,875 | 1.3 (0.3) / 1.3 | 20 | 5.0 | 600 | 180 |

- The test checks every career against the rules (Smarts made are 25 paid slots of
  the buildings' rate; $3,000 for each Roundabout, 16 Smarts for each bus, 40, 80,
  120 … for the scouts; nobody away at the end) and the means against ranges: the
  Roundabout 2.2 to 3.3 offers a season and the Bush Bus 1.1 to 1.9 over all 24
  seasons, each taken at least nine times in ten; the scouts 0.75 to 1 times with the
  Scout Office alone, and exactly 3 and 5 times for the built-up clubs. The ranges are
  about three standard errors around 40-seed runs (2.8 and 1.5 a season), so a new
  seed set stays inside while halving or doubling a chance or a gap moves outside.
- The Roundabout turns up nearly three times a season, not twice: $7,900 to $8,600.
  The Bush Bus turns up about one and a half times, a long injury adding about one in
  seven of those, and with a Scout Office alone its fare is always found in time.
- With every Smart spent on the scouts and the bus, a club with all four level-1
  buildings sends the scouts three times (240) and keeps about 134 for drills; at level
  3, five times (600) and about 180. A Scout Office alone pays for one refresh and the
  bus.
- A mission taken in a league week costs the club a starter for that match.
  `npm run qa:progression` measures the growth that costs (Built in #1000, below).

Built in [#1000](https://github.com/ch-leon/nrl-sim/issues/1000) (`src/qa/personas/missions.ts`;
`missions` and `buildings` on the League persona soak, `src/qa/personas/league.ts`; the
Missions section of `src/qa/progressionReport.ts`):

- **The QA coaches** take offers and send the scouts through the screens' own preview
  and confirm (`captureMissionPreview` → `confirmMission`, `captureRefreshPreview` →
  `confirmRefresh`), only in a League persona run with `--missions` (`npm run soak --
  --personas all --career-mode league --missions`) and only while `clubLoopOn`. Each
  week, before the lineup: the Bush Bus if it is open and anyone can go, else the
  Roundabout. Who goes follows the persona's style: the min-maxer sends the
  lowest-rated starter who can go, the casual and newcomer coaches the first one
  listed, the careless coach any of them (from a stream of its own, never `rngSeed`).
  The bus asks for the position group the squad is thinnest in (the careless coach
  asks for any). The scouts go once a week at most, when the Smarts cover the price
  and leave the 16-Smart bus fare while a bus could still leave (to Week 22). Nobody is
  called home. Without `--missions` every coach plays exactly the careers it did.
- **The report.** The persona soak adds a Missions table (offers turned up, taken and
  lapsed, cash, recruits found and signed, the scouts, Smarts made, spent and left).
  `--buildings scoutOffice:1,videoRoom:3` places a club's buildings free before season
  1, for a fixed setup.
- **Nobody away at a season's end.** The League persona soak records a problem if
  anyone is still away when a season ends; the save is validated and reloaded at every
  season's end as before. `tests/qa/soak.test.ts` plays three seasons of the min-maxer
  with missions in play (Roundabouts every season, the bus and the scouts once its
  Scout Office is up).
- **Growth.** `npm run qa:progression` adds a Missions section: the four drill setups
  and the same tape for a squad of 17 (the matchday 13 and four reserves), without and
  with missions. Offers come from the game's own `settleMissionOffers` and
  `missionOptionBlock` on a club holding just what they read (the tape has no injuries,
  so the bus turns up only at random). The coach takes each offer the week it turns
  up, the bus first and paid before the drills, sending the lowest-rated of the best
  five; the man away trains no XP, plays no match and can't be drilled, and a
  reserve of his group stands in on the sheet and takes that place's XP. Seed 541,
  shown-stat points over three seasons: none 345.0 without, 344.0 with (−1.0);
  paddock 400.5 / 399.5 (−1.0); level 1 715.2 / 705.5 (−9.7); level 3 906.7 / 901.6
  (−5.1). Single seasons move by −6.7 to +1.2 (a man away can't be drilled, so the
  sessions go to players with more room). The test checks the three-season totals are
  no higher with missions.
- **What it found.** The stand-in takes the match XP, so a week away costs the squad
  mainly the away man's training XP; the Bush Bus also costs two Smarts drills.
  Missions take a little growth away, as Growth above says. Nothing was tuned
  ([#547](https://github.com/ch-leon/nrl-sim/issues/547) has the figures).

## Not in Stage 3a

- **Staff missions** (decision 4). Staff are a role and a one-off fee with no wage,
  and nothing a staff member does week to week would be missed much. Two drafted
  missions are parked until staff have a job worth missing: Certificate III in
  Pointing (the Assistant Coach on a coaching course, back with a set play) and Pub
  Trivia Night (the Welfare Manager, back with supporters and some Smarts).
- Sponsors, and what the sponsor lunch pays (Stage 3b; the lunch itself is built, #1002). What Show
  and Tell pays (Stage 2; the mission itself is built, #1001). Gear found on a mission (Stage 4).
- Any change to the Skills Camp or Big Mick's contests, their dates or their XP.
- New fixed dates on the calendar, or new contest formats.
- Longer recruitment talks or persuading a recruit with Snags.
- Anything that speeds player growth, and any tuning of drills or XP (#547).
- Card Week careers.
- The match engine. Nothing here touches it.
