# Club loop — Stage 3b: named sponsors

The sponsors half of Stage 3 of the club loop, approved by Leon on 2 December 2026
(work item PP-23) with the ten choices listed under Decisions. The save and list
(#1017), quests (#1018), sit-downs (#1019), match pay (#1020), the perks (#1021),
the hardware discount (#1022), the Sponsors screen with its News lines (#1023), the
News deck change (#1024) and the QA coaches with the checked season table (#1025)
are built. It follows [Stage 1](club-loop-stage-1.md) and [Stage 2](club-loop-stage-2.md);
the missions half is [Stage 3a](club-loop-stage-3a.md). Taking a sign down
([#1062](https://github.com/ch-leon/nrl-sim/issues/1062), approved 4 December 2026)
came after play-testing.

The coach courts a list of named local businesses. Each one unlocks by a supporter
milestone or a quest (the first needs only a Sponsor Board), is won over by
spending Snags on sit-downs that fill a bar, and then gives one perk and, for seven
of the eight, cash at matches. Scope is League careers with Card Week off. Nothing
touches the match engine. The numbers are playtest defaults.

Stage 3b ships in nine issues, built in order:

| Issue | Adds | Section |
| --- | --- | --- |
| [#1017](https://github.com/ch-leon/nrl-sim/issues/1017) | Saved sponsor data and the sponsor list | Save section, The list |
| [#1018](https://github.com/ch-leon/nrl-sim/issues/1018) | Quests counted and completed | Quests |
| [#1019](https://github.com/ch-leon/nrl-sim/issues/1019) | The sit-down: preview, confirm, sign | Approaching a sponsor |
| [#1020](https://github.com/ch-leon/nrl-sim/issues/1020) | Signed sponsors pay at each match | Match cash |
| [#1021](https://github.com/ch-leon/nrl-sim/issues/1021) | Perks inside the club loop | Perks |
| [#1022](https://github.com/ch-leon/nrl-sim/issues/1022) | Bolts & All's building discount | Perks |
| [#1023](https://github.com/ch-leon/nrl-sim/issues/1023) | The Sponsors screen, News lines, Build and Guide copy | On screen |
| [#1024](https://github.com/ch-leon/nrl-sim/issues/1024) | Three sponsor offer cards leave the News deck | News cards |
| [#1025](https://github.com/ch-leon/nrl-sim/issues/1025) | QA coaches court sponsors, and the season table is checked | Season table |

Every issue waits for Stage 2 to be built (#984 to #988), and #1025 also waits
for Stage 2's QA issue (#989). Stage 3a's
[#1002](https://github.com/ch-leon/nrl-sim/issues/1002) (The Long Lunch) waited
for [#1019](https://github.com/ch-leon/nrl-sim/issues/1019) and is built; this spec gives it its numbers.

## Decisions

Leon's choices on 2 December 2026. A section that depends on one cites its number.

| # | Question | Chosen |
| --- | --- | --- |
| 1 | How sponsors sit beside the Sponsor Board | The board is where the signs hang: 3, 5 or 8 sign spaces by level. Its own cash stays as it is |
| 2 | How much a full list pays | About 15% on top of a season's match income |
| 3 | How fast a sponsor can be courted | One sit-down a week, across all sponsors |
| 4 | Do sponsors stay? | Yes, until the coach takes the sign down (changed by Leon on 4 December 2026, [#1062](https://github.com/ch-leon/nrl-sim/issues/1062); see Taking a sign down). Cash and perks require annual renewal |
| 5 | Which News cards become named sponsors | The car yard, the food truck and the pizza shorts. The jumper deal and the two "sponsor's upset" cards stay |
| 6 | How a quest works | Always on, shown on the sponsor's row, no deadline and no way to fail |
| 7 | The sports store before gear exists | Ship it now, paying cash, with its gear line marked as coming. Stage 4's #1014 has since landed: the line names the boots |
| 8 | The list itself | The eight below |
| 9 | When to start | After Stage 2 is built and Leon has played it |
| 10 | What The Long Lunch does | Two steps with the sponsor that asked, for the price of one sit-down. Offered once a longer bar is half full |

## The list

`SPONSORS` in `src/data/sponsors.ts`. A sit-down is one approach: it costs Snags
and fills one step of the sponsor's bar.

| Sponsor | What it is | Unlocked by | Sit-downs | Pays | Perk |
| --- | --- | --- | --- | --- | --- |
| Dazza's Discount Utes | Car yard on the hill | Open once a Sponsor Board is placed | 2 × 15 Snags | 2% each match | Dazza lends the ute: Chase the Ute costs 6 Electrolytes, not 8 |
| The Wandering Dim Sim | Food truck | 1,350 supporters (`regulars`) | 3 × 20 Snags | 4% each home game | +2 Snags a week |
| Dummy-Half Pizza | Pizza shop | Quest: win three league or finals matches | 3 × 20 Snags | 5% each win | A feed after a win: +3 Electrolytes |
| Sheds FM | Local radio | Quest: run three outreach days | 3 × 25 Snags | No cash | Every outreach day brings 30 more supporters |
| Crackin' Backs Physio | Physio clinic | Quest: place a Physio Centre | 4 × 25 Snags | 2% each match | Ice baths cost 4 Electrolytes, not 8. Stage 4 adds Industrial Strapping Tape for the kit bag |
| Studs & Duds Sports | Sports store | 1,800 supporters (`gotASong`) | 4 × 30 Snags | 3% each match | A pair of boots for the kit bag: Sports Store Specials (Stage 4) |
| Bolts & All Hardware | Hardware store | 2,400 supporters (`awayBus`) | 5 × 40 Snags | 3% each match | Buildings and upgrades cost 10% less |
| Big Reg's Worm Farm | Front of the jumper | 3,000 supporters (`wholeTown`) | 6 × 50 Snags | 6% each match | Reg's accountant does the books: +3 Smarts a week |

- Percentages are of the league's match base ($8,000 Local, $12,000 Championship,
  $18,000 Premier), the way the Sponsor Board is paid. The screens show dollars:
  Dazza's is $160 a match in Local.
- All eight sit-down bars together cost 945 Snags.
- Ids, in the table's order: `dazzasUtes`, `wanderingDimSim`, `dummyHalfPizza`,
  `shedsFm`, `crackinBacks`, `studsAndDuds`, `boltsAndAll`, `bigRegs`. They are
  saved, and Stage 4 reads them, so they do not change once built.
- The supporter milestones (`regulars`, `gotASong`, `awayBus`, `wholeTown`) are
  Stage 2's. `SPONSORS` names each one with its supporter count so a sponsor can say
  what unlocks it; Stage 2 owns the milestones themselves.
- Every business is made up. None is a real company or a play on one.

Changes from the first-draft table on the systems catalogue board, and why:

- **Pizza shop.** "Morale lift after a win" became Electrolytes. Morale feeds match
  strength, and Stage 2 kept it out of the loop for that reason.
- **Physio clinic.** "Send a player to open the clinic" would need a mission that
  Stage 3a does not have; the quest is a Physio Centre instead. "Injuries heal faster"
  became half-price Ice baths, so it does not stack with the Physio Centre and the
  Medical Bay.
- **Local radio.** "More supporters from each win" became more from each outreach
  day. An ordinary league win does not move supporters today, so there was nothing
  to add to. At nine outreach days a season this is worth up to 270 supporters.
- **Car yard.** Given a perk, so every sponsor has one.
- **Front of the jumper.** New, to use the 3,000 milestone Stage 2 left open.

## The Sponsor Board

(Decision 1.) The board is where the signs hang.

| Sponsor Board | Sign spaces | Its own cash (unchanged) |
| --- | ---: | --- |
| None | 0. The Sponsors screen says to build one | Nothing |
| Level 1 ($10,000) | 3 | 3% each match: $240 in Local |
| Level 2 (+$20,000) | 5 | 9%: $720 |
| Level 3 (+$30,000) | 8 | 18%: $1,440 |

- A sit-down needs a free sign space for the sponsor it would sign. With the
  spaces full, courting waits for the next board level.
- The first sponsors signed, in the order they signed, hold the spaces. If the
  board is removed, or rebuilt at a lower level, the sponsors past the last space
  stop paying and their perks stop, until there is space again. Nothing is lost.
- The board's own match cash, its weekly Snags and its outreach day do not change.
  `matchCashQuote` is not touched, so Card Week careers and rival clubs are as
  before.

**Why not retune the board.** On its own cash a board level takes about 42 matches
to pay for itself in Local at every level (28 in Championship, 19 in Premier), which
is three seasons. With sign spaces, level 1 and its first three sponsors bring
about $760 a match in Local once all three are signed, and pay the $10,000 back
in about 13 matches from then. The fix comes from what the board holds, not from
a new rate.

## Quests

(Decision 6.) Three sponsors want to see something first. `SPONSOR_QUESTS` in
`src/data/sponsors.ts`; the counting is in `src/systems/sponsorQuests.ts`.

| Quest (id) | For | Counts | Target |
| --- | --- | --- | ---: |
| Win three league or finals matches (`winDerby`) | Dummy-Half Pizza | A played league or finals win in the club’s own league | 3 |
| Get on the radio's good side (`outreachDays`) | Sheds FM | Outreach days run | 3 |
| Show them a treatment table (`physioCentre`) | Crackin' Backs Physio | A Physio Centre placed when a slot settles | 1 |

- **Offered.** A quest is on its sponsor's row from the first time the Sponsors
  screen opens: what the sponsor wants and how far along it is ("1 of 3 outreach
  days"). There is nothing to accept.
- **Tracked.** One saved count for each quest. Counting starts when the career
  starts, board or no board. A league or finals win is counted when the fixture's result is
  committed, an outreach day when it is confirmed, and the Physio Centre when a slot
  settles.
- **Completed.** In the same saved change as the thing that completed it. A News
  line and a toast say so, and the sponsor can be approached. A completed quest is
  kept: removing the Physio Centre later does not undo it.
- A played league or finals win in the club’s own league counts against any opponent.
  Forfeits, walkovers, trials and Cup ties do not count. [#1148](https://github.com/ch-leon/nrl-sim/issues/1148)

Built in [#1018](https://github.com/ch-leon/nrl-sim/issues/1018), in
`src/systems/sponsorQuests.ts`. The Sponsors screen shows each quest on its row, and
News says when one is done (#1023, On screen).

- `countSponsorQuestFixture` is called from `commitFixtureResult` after Card Week's
  `settleSponsorFixture`. The match commit (`commitMatchState`) saves the count with
  the result. A refused result or a failed save earns no progress.
- **Outreach.** `applyOutreach` counts the day in the candidate career saved by
  the confirmation. A refused or failed save earns no progress.
- **The Physio Centre.** `payClubLoopSlot` marks it with the slot's payout when
  any Physio Centre is placed.
- **The pizza quest's saved count runs from 0 to 3.** The same `winDerby` key
  preserves progress and completions in older careers.
- **Read models.** `sponsorQuestProgress(state, id)` gives the row its name,
  count, target and completion state. `sponsorQuestDone(state, id)` reports
  completion.
  `sponsorUnlocked(state, id)` in `src/systems/sponsors.ts` is true when the
  sponsor's milestone is reached or its quest is done, and always for Dazza's;
  needing a Sponsor Board is the sit-down's own check.
- A Card Week career counts nothing.

## Approaching a sponsor

`src/systems/sponsors.ts` holds the rules; `src/systems/sponsorCommit.ts` saves a
sit-down, built the way Stage 1's drill action and Stage 2's outreach action are.

- A sit-down costs the sponsor's price in Snags and fills one step of its bar. The
  price and the step are fixed. There is no chance of failing and no cash cost.
- **One sit-down a week** across all sponsors (decision 3): after one, the next
  can run once another League slot has settled.
- The last step signs the sponsor. It takes a sign space and pays from the next
  match that kicks off. Its perk starts at once.
- Signed sponsors stay signed (decision 4). Signing covers the current season.
  The coach can take a sign down (#1062, Taking a sign down, below).
- A part-filled bar is kept for as long as it takes.

`sponsorOptions` gives every sponsor its state, and the reason it can't be
approached, or none:

| Reason | When |
| --- | --- |
| `no-board` | No Sponsor Board is placed |
| `locked` | Its milestone isn't reached or its quest isn't done (with what is missing) |
| `no-space` | Every sign space is taken (with the board level that adds more) |
| `too-soon` | A sit-down has already run this week |
| `short` | Too few Snags (with how many more) |
| `signed` | Already signed |
| `at-lunch` | The club's player is at lunch with this sponsor (#1002) |

### Preview and confirm

`previewSitDown` is the one calculation: the price, the Snags left, the bar before
and after, and whether this step signs the sponsor (with what it then pays and
gives). `confirmSitDown` recomputes it against the live career and applies nothing
if anything changed, returning the new preview. It refuses under the same holds as
a drill. The Snags, the bar, the signing and the week's marker go into one
candidate career, saved through the active slot before it is installed. A failed
save spends nothing and changes nothing.

Built in [#1019](https://github.com/ch-leon/nrl-sim/issues/1019), in
`src/systems/sponsors.ts` and `src/systems/sponsorCommit.ts`. Office ▸ Sponsors
(#1023) is what calls it.

- **The order the reasons are checked.** `signed` first, so a signed sponsor reads
  as signed even with the board gone; then `no-board`, `locked`, `at-lunch`
  (#1002), `no-space`, `too-soon` and `short`. A sponsor gets the first that holds
  (`sponsorBlock`).
- **Each row** of `sponsorOptions` has the sponsor, whether it is signed and
  unlocked, the steps of its bar filled (the full bar once signed) and the reason.
  `locked` carries what is missing: the milestone's supporter count with how many
  are still to go, or the quest's progress (`sponsorQuestProgress`). A count
  already past a milestone that no settled slot has marked yet has none to go and
  stays locked until the slot settles. `no-space` carries the first board level
  with room for one more sign, `short` how many more Snags. Each row also carries
  `missing` on its own (#1023), whatever the reason: with no board the reason is
  `no-board`, and the greyed list still says how each sponsor unlocks.
- **Every step needs a free sign space**, the first as much as the last: there is
  one when fewer sponsors are signed than the board has spaces.
- **The week.** `lastSitDown` is the slot the career was on. Another sit-down can
  run when the career's slot is after it: a later calendar count in the same
  season, or any slot of a later season (`slotAfter`, as the weekly payout uses).
- **The preview** (`SitDownPreview`) also carries the slot, so a preview from an
  earlier week is stale. On the step that signs, `signs` holds the sponsor's cash
  rule and perk from `SPONSORS`; the screen (#1023) turns the rule into dollars.
- **Signing** adds the id to the end of `sponsors.signed` and drops its entry from
  `sponsors.steps`. Paying from the next kick-off is `payingSponsors` (#1020).
- **Confirm** (`confirmSitDown`) takes only a preview from `captureSitDownPreview`
  on the same slot and career. It refuses under the drill's holds (a settling
  slot, a parked match, an unsaved settlement). A second confirm of the same
  preview is refused as `too-soon`, or `signed` if it signed.
- A Card Week career is refused (`off`). No dice, no cash, and no stat, XP, morale
  or supporter change.

### Taking a sign down

Approved by Leon on 4 December 2026
([#1062](https://github.com/ch-leon/nrl-sim/issues/1062)), after play-testing found
Sheds FM could hold a level-1 sign space for good (For Leon, item 2). Early-season
sponsor money did not change.

- **Who.** Any signed sponsor: one with a sign space, one past the last space, and
  one whose board is gone.
- **Free, any week.** No Snags, no cash and no cooldown. It does not use the week's
  sit-down, and a sit-down the same week (before or after) is allowed: freeing a
  space for someone else is the point.
- **What changes.** The id leaves `sponsors.signed`; the rest keep their order. Its
  `sponsors.steps` entry is cleared, so its bar reads 0. Its renewal is cleared too.
- **What follows, by the rules already here.** Its cash stops from the next
  kick-off and its perk at once (`payingSponsors`, `sponsorPerkOn`). If a signed
  sponsor was waiting past the last space, the first of them, in signing order,
  now holds a space and pays and gives its perk.
- **What stays.** Gear it handed over stays in the kit bag. Its unlock stays done
  (a milestone reached or a quest done is never undone), so it can be approached
  again at once. A Long Lunch already had with it stays had (`lunched` keeps the
  id), so it never asks again. `lastSitDown`, the quests and what it paid this
  season (on the season's match receipts) are unchanged; the Sponsors screen's
  season total still counts it, and its row no longer reads "Signed".
- **Signing again.** Sit-downs fill its bar from 0 and the last step signs it as
  before, at the end of the signing order. Its gear is not handed over a second
  time: `sponsorGearOnSigning` gives null and `grantGear` adds nothing for an
  item the club owns.
- **Preview and confirm.** `previewSignDown(state, id)` in `src/systems/sponsors.ts`
  is the one calculation: the signing order and sign spaces it was taken on,
  whether the sponsor held a space, who goes up in its place (`slidesIn`), whether
  a space comes free (`freesSpace`), and the gear that stays (`gearKept`).
  `dropSponsor(state, id)` applies it. `captureSignDownPreview` and
  `confirmSignDown` in `src/systems/sponsorCommit.ts` save it the way a sit-down is
  saved: the drill holds refuse it (`held`, "Finish the current match and week
  before taking a sign down."), a preview from another order or board, or not
  captured here, comes back as `changed` with the new one, a sponsor no longer
  signed is `not-signed`, and a failed save changes nothing (`storage`). A Card
  Week career is refused (`off`).
- **No save change.** No new field and no new save version: a career with the
  sign down is a career that never signed it, apart from what stays above.

## Season renewals

Signing by sit-down or Long Lunch covers the current season. At the next
season start the coach sees “Sponsor deals are up for renewal.” A lapsed
sponsor keeps its place in signing order. The club keeps all gear. The sign
pays nothing and gives no perk until the coach renews it and it has board space.

Office ▸ Sponsors shows “Renewed for season N” or “Renew: X Snags”. With two
or more due, “Renew all” shows the combined cost. Confirming spends Snags once
and restores perks immediately. Kick-off fixes each match's payers. A renewal
never changes an earlier receipt or pays for a missed week.

Multiply the sit-down price by the number of sit-downs and the tier rate in
`src/data/economySinks.ts`. Round each deal up to a multiple of five before adding.

| Sponsor | Local | Championship | Premier |
| --- | ---: | ---: | ---: |
| Dazza's | 10 | 15 | 15 |
| Dim Sim | 15 | 25 | 30 |
| Dummy-Half | 15 | 25 | 30 |
| Sheds FM | 20 | 30 | 40 |
| Crackin' Backs | 25 | 35 | 50 |
| Studs & Duds | 30 | 45 | 60 |
| Bolts & All | 50 | 70 | 100 |
| Big Reg's | 75 | 105 | 150 |
| All eight | 240 | 350 | 475 |

Save v65 records the last covered season by signed ID in `clubLoop.sponsors.renewed`.
Older saves get the current season free for every signed sponsor. Taking a sign
down clears its renewal. Card Week deals run independently.
An older version label carrying renewal or camp fields is rejected before migration.

## The Long Lunch

(Decision 10.) [Stage 3a](club-loop-stage-3a.md) names this mission and
fixes its shape: the club's highest-rated fit player goes for one week, misses
that week's match and earns no XP for it; it is priced in Snags, needs a placed
Sponsor Board, stays on offer for three weeks and then lapses. It left three things
to this spec. Issue [#1002](https://github.com/ch-leon/nrl-sim/issues/1002) builds
it once Stage 3b's sit-downs exist.

- **Which sponsor, and how much.** The sponsor the offer is for. The lunch fills
  **two steps** of its bar when the player returns, in the same save as the settled
  week (reward kind `sponsorProgress`, with the sponsor's id and the steps on its
  receipt).
- **How the offer says which sponsor.** Stage 3a saves why an offer turned up
  (`random`, or a trigger's name), and nothing else about it. The lunch's reason is
  a trigger name for each of the four sponsors it can be for: `lunch:crackinBacks`,
  `lunch:studsAndDuds`, `lunch:boltsAndAll` and `lunch:bigRegs`. #1002 adds the
  four to the offer reasons Stage 3a's validation knows. Nothing new is saved on
  the mission: when the lunch is taken the sponsor's id goes on the end of
  `sponsors.lunched`, and while a Long Lunch is out its sponsor is the last id
  there. So Stage 3a's saved shape does not change.
- **The price** is one sit-down with that sponsor: 25 Snags for Crackin' Backs, 30
  for Studs & Duds, 40 for Bolts & All, 50 for Big Reg. Two steps for the price of
  one, and the best player misses a match.
- **What makes it turn up.** When a slot settles, a sponsor is ready for lunch if
  it is unlocked, not signed, has not had a lunch, a sign space is free, and its
  bar is at least half full with two or more steps still to go. If one is ready,
  the offer is posted for the one with the largest share of its bar filled; a tie
  goes to the one earlier in the list (`postMissionOffer`; Mick: "They want to meet
  the star"). Stage 3a's rules apply (Weeks 5 to 23, one Long Lunch open or out at
  a time), and one of this spec's own: not within four weeks of the last Long Lunch
  offer.
  - That is the four longer bars only: after the second sit-down with Crackin'
    Backs or Studs & Duds, and the third with Bolts & All or Big Reg. The three
    short bars never reach it.
  - One lunch for each sponsor. An offer that lapses comes back while the sponsor
    is still ready.
- **While the offer is open**, sit-downs with that sponsor carry on. The lunch's
  preview says how many steps it will add: two, or one if only one is left. Steps
  never run past the end of the bar. If the sponsor signs first, the lunch can't be
  taken (reason `signed`) and the offer lapses in its own time.
- **Too few Snags** is the lunch's "can't afford" reason, counted in Snags (Stage
  3a's other missions count Smarts).
- **While he is at lunch**, sit-downs with that sponsor are closed (`at-lunch`:
  "He's at lunch with them now"). Sit-downs with other sponsors run as usual, and
  the lunch does not use up the week's sit-down.
- **Coming back.** If the two steps finish the bar, the sponsor signs, as the last
  sit-down would. If every sign space has been taken in the meantime, the bar
  stops one step short and waits for space.
- **Called home early** (Stage 3a's rule): no steps, no refund, and that sponsor's
  lunch is used up.
- Taking all four lunches cuts the Snags for the full list from 945 to 800.

`addSponsorSteps(state, id, steps)` is the one rule the return uses. It was built
with the sit-down (#1019); the lunch's return calls it (#1002). It takes no Snags and
does not use the week's sit-down. A signed sponsor, a Card Week career and a step
count below one change nothing.

`sponsorReadyForLunch(state)` is the "ready for lunch" rule above, also built in
#1019: the sponsor the offer would be for, or none. It looks at
the four lunch sponsors (`LUNCH_SPONSOR_IDS`). When an offer may be posted (the
weeks, one at a time, the four-week gap) is #1002's.

Built in [#1002](https://github.com/ch-leon/nrl-sim/issues/1002) (`longLunch` in
`MISSIONS`, `missionCost` and the lunch reasons in `src/data/missions.ts`; the
rules in `src/systems/missions.ts` and `src/systems/missionOffers.ts`;
`sponsorAtLunch` and `sponsorStepsPreview` in `src/systems/sponsors.ts`):

- **The catalogue.** `MISSIONS.longLunch`: one week, `who: 'best'`, needs a
  Sponsor Board, reward `{ kind: 'sponsorProgress', steps: 2 }`. It has no price of
  its own: `missionCost('longLunch', sponsor)` is that sponsor's sit-down price in
  Snags, and `missionPrice(state, missionId)` reads the sponsor from the open offer.
- **The trigger.** `settleMissionOffers` asks `sponsorReadyForLunch` on the career
  as the slot leaves it (after a lunch that came back with the slot) and posts
  through `postMissionOffer` with the sponsor's reason. The Long Lunch never turns
  up at random: its rule is `{ chance: 0, gapWeeks: 4 }` in `MISSION_OFFER_RULES`.
  `postMissionOffer` refuses a lunch reason on any other mission, and The Long
  Lunch with any other reason. Mick's line names the sponsor: "Bolts & All Hardware
  has booked a table. They want to meet the star, and only the star."
- **Who goes.** The club's highest-rated fit, unsuspended squad player
  (`bestPlayerId`: the first of the best nine's order, so ties go to the younger,
  then squad order). Everyone else is refused `not-best` ("They asked for the star.
  He isn't it."). If he is away, booked or can't be covered, nobody can go that
  week. If he is injured or suspended he is not fit, and the next best is the one.
- **The preview** (`previewMission`) carries the sponsor, the Snags price and the
  Snags left, and what the lunch would do now by `addSponsorSteps` itself
  (`sponsorStepsPreview`): the steps added, the bar before and after, and whether
  it signs. So it reads two steps, or one when one is left or when the board is
  full and the second step would sign.
- **Why it can't be taken**, after Stage 3a's own reasons and before `short`:
  `signed` (its sponsor has signed since the offer turned up), and `no-space`: the
  bar is one step short and every sign space is taken, so a lunch would move
  nothing. `no-space` is #1002's own guard and is not in the list above: without it
  the coach could pay for a lunch whose preview adds no steps.
- **Taking it** (`applyMission`) takes the Snags, uses up the offer and puts the
  sponsor's id on the end of `sponsors.lunched`, in the same save as the mission
  out. The out record's `smartsPaid` is 0; the Snags paid are read back from the
  sponsor at lunch (`lunchSnagsPaid`) for the call-home confirm.
- **At lunch.** `sponsorAtLunch` is the last id in `lunched` while a Long Lunch is
  out. `sponsorBlock` gives that sponsor `at-lunch`, checked after `locked`.
- **The return** (`settleMissions`) calls `addSponsorSteps` with the two steps and
  writes the receipt's reward as `{ kind: 'sponsorProgress', sponsorId, steps }`,
  where `steps` is what was filled: 2, 1 (one was left, or the board filled while
  he was away) or 0. Mick posts one line ("{player} is back from lunch with a doggy
  bag and a new nickname. Bolts & All Hardware moved two steps."). If it signed,
  the sponsor's own signed line and toast follow, as after the last sit-down.
- **Called home**: `lunched` keeps the id, so that sponsor never asks again.
- **On screen.** The Missions screen shows the offer with "Your best player", the
  Snags price and the steps ("2 steps with Bolts & All Hardware (3 of 5 → 5 of 5 ·
  signs)"); the confirm counts Snags, and CALL HOME says the Snags are not
  refunded and that sponsor's lunch is used up. Office ▸ Sponsors shows "He's at
  lunch with them now" on the sponsor at lunch. The Guide's Missions section has
  the lunch.
- **QA.** No persona coach sits down with a sponsor yet (#1025), so no lunch turns
  up in the soak and none is taken.

The first-draft board also had "send a player to open the clinic" as the physio's
quest. Stage 3a has no such mission and this spec does not ask for one: the quest
is a Physio Centre (Quests, above). Staff missions are out of Stage 3a, and nothing
here leans on one.

## Match cash

- A renewed sponsor with a sign space pays at each of the club's played matches:
  league rounds, finals and Open Cup ties. Trials, byes, forfeits and cancelled
  matches pay nothing, as for the Sponsor Board.
- "Each match" pays home, away or neutral. "Each home game" pays at the club's own
  ground only. "Each win" pays on a win only.
- The amount is the sponsor's percentage of that match's match base, the same
  figure the rest of the match's cash uses.
- **Paid once, with the match's other cash.** The sponsors paying are fixed at
  kick-off and paid when the result is accepted, in the same saved change as the
  base, home and Sponsor Board cash. A reload, a held match or a retried save never
  pays twice.
- The cash goes to the season books' sponsor line. The match report lists each
  sponsor's payment by name.
- Rival clubs have no named sponsors.

This needs one saved addition outside `clubLoop`: each match's kick-off record
(`GameState.matchIncome`) keeps which sponsors were paying, and its receipt keeps
what each paid.

Built in [#1020](https://github.com/ch-leon/nrl-sim/issues/1020), in
`src/systems/matchIncome.ts` (with `payingSponsors` and `sponsorPayments` in
`src/systems/sponsors.ts`):

- **Kick-off.** `freezeMatchIncome` writes `sponsors` on the record: the ids from
  `payingSponsors` (signed, renewed, inside the sign spaces, with a cash rule, in signing
  order). Only a played match of a club loop career that the player's club is in
  gets the field; a trial, a match between two other clubs, a Card Week career and
  a career without sponsors leave it off. Sheds FM has no cash rule, so it is
  never on the list. A kick-off that is retried keeps the list it first recorded.
- **Result.** `reconcileMatchIncome` writes `receipt.sponsors`: one
  `{ id, amount }` for each sponsor that paid, in the same order, with `amount` the
  sponsor's percentage of the record's `matchBase`, whole dollars. A forfeit or a
  cancelled match pays none; a drawn or lost match pays no "each win" sponsor;
  "each home game" pays only at the club's own ground, not at a neutral one. The
  field is left off when none paid. The `home` and `away` quotes are exactly what
  `matchCashQuote` gives, so the Sponsor Board's own cash is not touched.
- **Cash.** The sponsors' total is added to the player's cash and to the season
  books' sponsor line in the change that settles the receipt, and announced with
  the match's other cash (one `sponsor` movement, so the ledger puts it on the
  sponsor line). Rival clubs' cash does not change.
- **Report.** The match report's "Ordinary match income" block lists each payment
  under the sponsor's name, and "Total received" includes them.
- **No save version.** Both fields are optional, so v58 and every older save load as
  they are: an absent field means no sponsor paid. Validation accepts them and
  refuses malformed ones: a record list that is empty, repeated, not made of the
  seven cash sponsors, on a trial, in a Card Week or unmarked career, or on a match
  the club is not in; and a receipt payment for a sponsor not on the record, repeated,
  with an amount that is not a positive whole number, with unknown keys, or (in a
  club loop career) not exactly what the rule owes for the saved result.

## Perks

One read model, `sponsorPerkOn(state, id)`: the sponsor is renewed for this season and has a sign
space. Each perk is read where its rule already lives. `sponsorSigned(state, id)`
is the plainer question, true from the moment a sponsor signs whatever happens to
the board; it is the one gear asks.

| Perk | Read by |
| --- | --- |
| Chase the Ute costs 6 Electrolytes | The drill price (`previewDrill`) |
| Ice baths cost 4 Electrolytes | The drill price |
| +2 Snags a week, +3 Smarts a week | The weekly income read model (Stage 2's `weeklyClubIncome`), as a "Sponsors" line |
| +3 Electrolytes after a win | Paid with the match's sponsor cash, on the same matches |
| +30 supporters on every outreach day | The outreach preview. The 3,300 top still holds |
| Buildings and upgrades cost 10% less | One build-price read model, `buildPrice(state, def, level)` in `src/systems/buildPrice.ts` ([#1022](https://github.com/ch-leon/nrl-sim/issues/1022)): the usual `upgradeCost`, less the percentage in `SPONSORS.boltsAndAll.perk` while `sponsorPerkOn(state, 'boltsAndAll')` holds in a club-loop career, rounded to the nearest $100. Read by the Build screen (the usual price struck through beside the new one), the facility card, the placement bar, the "can't afford" reason, the purchase (`buildFacility`) and the upgrade. The Undo is handed the price paid, so it refunds that even after the perk stops, and an upgrade records what it paid in `constructionSpend`: no new saved data. Not staff, set plays, signing fees, cap upgrades, Card Week blueprints, the move fee or the demolish refund |
| A pair of boots for the kit bag | Nothing in Stage 3b. Stage 4 ([#1014](https://github.com/ch-leon/nrl-sim/issues/1014)) hands over the sponsor's `gear` when it signs, in the same save: Sports Store Specials from Studs & Duds Sports, and Industrial Strapping Tape from Crackin' Backs Physio on top of its ice baths. The item needs no sign space, and the club keeps it whatever happens to the board ([Stage 4](club-loop-stage-4.md), Where gear comes from) |

- No perk reaches into a match, touches morale or XP, or rolls dice, so adding
  them reshuffles no seed.
- Four perks do buy more drills: cheaper Chase the Ute and Ice baths, Electrolytes
  after a win, and Smarts each week. A squad with those sponsors grows a little
  faster and gets off the injury list a little sooner, so its later matches change
  through the squad, not through the engine. For scale, at Stage 1's 8 a session
  and 1.5 stat points a full session: Big Reg's 75 Smarts a season is about nine
  sessions (14 points), the pizza shop's 21 Electrolytes under three (4 points),
  and Dazza's makes Chase the Ute a quarter cheaper. XP alone is 101 points a
  season in Stage 1's progression table. [#547](https://github.com/ch-leon/nrl-sim/issues/547) owns the tuning of growth and
  should count these.
- A perk shows where it applies: the drill's price is struck through with the new
  one, the build tile shows the discount, the outreach preview shows the extra 30.

Built in [#1021](https://github.com/ch-leon/nrl-sim/issues/1021) (all but the
building discount, which is #1022's). The reads are in `src/systems/sponsors.ts`,
and each applies only in a club loop career while `sponsorPerkOn` holds, so a perk
stops when its sponsor is past the last sign space and comes back with space:

- **Drill prices.** `sponsorDrillPrices(state)` gives the Electrolytes a perk sets
  for a drill. `drillClub` carries them (`perkPrice`), and `drillCost(drill, club)`
  is the one price: the tile, the "need more" reason, `canAfford`, `previewDrill`,
  the confirm and the debit read it. `drillPriceView` adds the usual price for the
  screens to strike through, and a preview keeps it as `usualCost`. A preview taken
  before the sponsor lost its space is refused as changed, with the new preview at
  the usual price. Gains are not touched.
- **Weekly Snags and Smarts.** `sponsorWeekly(state)` is the `sponsors` line of
  `weeklyClubIncome`, and is in its `total`, which the slot's payout
  (`payClubLoopSlot`) pays. The Supporters screen's weekly Snags line names the
  sponsors' share when there is one. No screen shows a week's Smarts total today,
  so Big Reg's 3 are on the Sponsors screen (#1023): his row, and "Each week the
  sponsors add 3 Smarts".
  Before #1023 the 3 Smarts were paid unlabelled, which Leon accepted on 3 December.
- **Electrolytes after a win.** No rule of its own: when the match's receipt has a
  payment from Dummy-Half Pizza, `reconcileMatchIncome` adds the 3 Electrolytes in
  the change that writes the receipt (`sponsorMatchElectrolytes`). So it follows
  the cash exactly: fixed at kick-off, on a played win, once. `commitMatchState`
  installs the Electrolytes of the receipts it delivers. Nothing new is saved. The
  match report shows them on the pizza shop's line ("$400 and 3 Electrolytes").
  Leon confirmed on 3 December: a sponsor that loses its sign space after kick-off
  still pays that match's Electrolytes with its cash, and the report line stays.
- **Outreach.** `outreachGain(state, day)` is the day's supporters plus
  `sponsorOutreachSupporters(state)`. `previewOutreach` reads it, so the confirm
  and the saved count do; the preview keeps the sponsor's share as
  `sponsorSupporters`. The day's tile strikes the usual gain through beside the new
  one and the confirm names Sheds FM. The top is still 3,300. The price, the waits
  and the radio's own quest count are as they were.
- **Studs & Duds Sports** has no read: its perk does nothing until Stage 4.
- A Card Week career, and a career with no sponsor signed, read every figure as
  before: no `perkPrice`, no `usualCost`, no `sponsorSupporters`, and a `sponsors`
  line of zeros.

## News cards

Six News cards are about a sponsor today (decision 5).

| Card | Today | Stage 3b |
| --- | --- | --- |
| Car yard on the hill (`billboardSponsor`) | $5,000 once | Becomes Dazza's Discount Utes. Not drawn in a club loop career |
| A feed by the gate (`foodTruck`) | $250 a week for 8 weeks | Becomes The Wandering Dim Sim. Not drawn |
| Pizza on the shorts (`shortsSponsor`) | $2,000 a win for 4 weeks | Becomes Dummy-Half Pizza. Not drawn |
| Jumpers for sale (`merchDeal`) | $7,000, or $900 a week for 12 weeks | Stays. A one-off rights sale with a real choice in it |
| The sponsor's on the phone (`sponsorJitters`) | Lunch for $2,000, or lose supporters | Stays as written |
| The sponsor got the video (`baliHangover`) | Lunch for $3,000, or lose supporters | Stays as written |

- The three cards get a mark of their own, `signedAsSponsor`, read by the same
  eligibility rule as Stage 2's `bookedAsOutreach` (#988): a marked card is never
  eligible in a club loop career. Their definitions and ids stay, so a card already
  waiting in a save
  is answered as written, a pizza or food truck payment already running finishes
  its weeks, and Card Week careers draw all three as before.
- Nothing replaces them. In a club loop career the deck goes from 26 cards (after
  Stage 2) to 23. The weekly chance of a card is unchanged.
- The two "sponsor's upset" cards never cost the club a named sponsor. Naming the
  signed sponsor in their text is left for a later copy pass; until then
  `sponsorJitters` can say "the jersey sponsor" before Big Reg has signed.
- The deck has its own dice. Taking cards out changes which News cards a career
  draws from then on. The match dice never move, but a different card can change
  morale, a ban or the cash, and so who takes the field, so a club loop career's
  later results can differ, as they did in Stage 2. #1024 re-pins one seed's match
  fingerprint for this reason (seed 577 in `tests/systems/cardWeek.test.ts`; seed
  911 did not move, and with the three cards left in, 577's old fingerprint still
  holds). Card Week careers draw the same cards on the same dice as before.
- Two other pinned figures moved with the News. The League persona check
  (`tests/qa/personas.test.ts`, seed 7919) ends on 1,320 supporters, not 1,230,
  because its News now includes two cards that lift reputation. The Skills Camp QA
  (`src/qa/playerAssignments.ts`) now draws "A week with the fitness guru" in its
  trial week, a card about the club's youngest player; a booked player is never a
  card's subject, so the card names somebody else when that player is booked. The
  QA allows that one difference before departure and checks the card is never
  about the booked player. The season tables measured in Stages 2 and 3a predate
  this deck. #1025's season table is scripted and draws no News; its real careers
  (Season table, "In real careers") were played on this deck.

Built in #1024: `signedAsSponsor` on `EventCardDef` names the sponsor that replaces
the card (`billboardSponsor` → `dazzasUtes`, `foodTruck` → `wanderingDimSim`,
`shortsSponsor` → `dummyHalfPizza`), and `isEligible` in `src/systems/events.ts`
refuses such a card while `clubLoopOn`. Tests: `tests/systems/eventsSponsors.test.ts`.

## Card Week sponsor deals

`src/systems/sponsorDeals.ts` is the Card Week version: one deal at a time, taken
from a card, with a target that can fail (win 3 of 5, win the next Cup tie, start
two players aged 21 or under for four matches) and a single cash payout.

- **Reused:** where it hooks in. A newly committed fixture already passes through
  `settleSponsorFixture` (`commitFixtureResult`, `src/systems/competitionCalendar.ts`),
  which is the one place a result is seen exactly once; the league-wins quest counts
  there. Its checks for "our fixture", "a league or finals match" and "played, not
  forfeited" are in a shared helper both use (`src/systems/sponsorFixture.ts`,
  #1018).
- **Not reused:** its saved deal (it lives in `cardWeek`, holds one deal and
  records a pass or fail) and its targets as written, because a quest here cannot
  fail.
- **Left alone:** Card Week careers. They keep their deals and never see named
  sponsors.
- **For later:** "start two young players for four matches" would make a good
  quest for a ninth sponsor.

## Save section

Stage 3b adds one part to `GameState.clubLoop`.

| Key | Holds |
| --- | --- |
| `sponsors.signed` | The ids of signed sponsors, in the order they signed. The order decides who holds a sign space |
| `sponsors.renewed` | Last season covered by signing or renewal for each signed sponsor, from v65 |
| `sponsors.steps` | For each sponsor being courted: the steps of its bar filled, from 1 to one short of its total |
| `sponsors.lastSitDown` | The slot the last sit-down ran in, as `{ season, elapsedIntervals }` like `lastPaidSlot` (the calendar count spans seasons). The key is absent until one has run |
| `sponsors.quests` | For each quest (`winDerby`, `outreachDays`, `physioCentre`), always all three: its count so far, from 0 to its target (0 to 3 for `winDerby`, one per qualifying win; see Quests). A quest at the top of its count is done and stays done |
| `sponsors.lunched` | The ids of sponsors whose Long Lunch has been taken, in the order taken. While a Long Lunch is out, the last id is the sponsor at lunch (#1002) |

And, outside `clubLoop`, the sponsors paying at each match on its kick-off record
(Match cash, above).

### Version and migration

Save v58 (`SPONSORS_SAVE_VERSION`), the next free version when
[#1017](https://github.com/ch-leon/nrl-sim/issues/1017) was built. It migrates from v57
(Stage 4's kit bag, #1006).
Built there: `SponsorsState` and `openSponsors` in `src/core/state.ts`; the eight
sponsors, three quests, the four lunch sponsors and the sign-space table in
`src/data/sponsors.ts` (`SPONSORS`, `SPONSOR_QUESTS`, `LUNCH_SPONSOR_IDS`,
`SIGN_SPACES`); and `sponsorSigned`, `signSpaces` and `sponsorPerkOn` in
`src/systems/sponsors.ts`. Nothing reads the saved data yet.

- A new career starts with no sponsor signed, no bar started and every quest at 0.
- An older save gets the same. A Physio Centre already placed completes its quest
  at the next settled slot. Outreach days run before the migration are not counted.
- Save validation refuses an unknown sponsor or quest id, a repeated signed id, a
  sponsor both signed and part-courted, a step count that is zero, fractional or
  at or past the sponsor's total, a quest count that is negative, fractional or
  past its target (past 3 for `winDerby`, from #1018), a missing quest, an unknown key, and a `lastSitDown` from a
  later season or later than the career's calendar in its own season. It refuses a
  `lunched` id that is repeated or is not one of the four lunch sponsors, and a
  Long Lunch that is out while `lunched` is empty (from #1002, which also checks
  that a lunch offer reason is on The Long Lunch and nowhere else, that a lunch
  receipt names a lunch sponsor with none to two steps, and that no save from
  before v58 names The Long Lunch). #1002 needed no new save version. It accepts more
  signed sponsors than sign spaces, because a board can be removed. Load,
  import and export use the same checks.

## On screen

- **Office ▸ Sponsors**, in club loop careers. It shows:
  - the sign spaces used and free, and what the next board level adds;
  - the Snags balance, and whether a sit-down can run this week;
  - each sponsor on a row: its name and a one-line gag, what it pays in dollars at
    the club's league, its perk, and one of: how to unlock it (a milestone with the
    supporters still to go, or a quest with its count), its bar and the price of
    the next sit-down, or "Signed";
  - what the signed sponsors have paid this season.
  - With no Sponsor Board, the list still shows, greyed, under "Build a Sponsor
    Board. Nobody signs with a club that has nowhere to hang the sign."
- **A sit-down.** Pick a sponsor, see the price, the Snags left and the bar before
  and after, then confirm or cancel. The step that signs shows what the sponsor
  pays and gives.
- **Taking a sign down** (#1062). Pick a signed sponsor and take its sign down,
  after a confirm with Cancel.
- **News lines and toasts** when a sponsor unlocks (milestone or quest), when
  one signs, and when a sign comes down.
- **Match report.** Each sponsor's payment by name, under the match's cash.
- **Supporters screen.** A milestone's "what it brings" line names its sponsor.
- **Build and the facility card.** The Sponsor Board says its sign spaces now and
  at the next level.
- **The Guide.** A Sponsors section: the board, sit-downs, quests, what pays when.
- **Phone.** iPhone Safari in landscape, at normal and large text, as the Drills
  and Supporters screens are checked.

Copy follows [tone.md](../hub/tone.md). Samples, for the voice only:

- Dazza's Discount Utes: "Every ute a bargain. Some of them start."
- The Wandering Dim Sim: "Never parked in the same spot twice. Council's still
  looking."
- Dummy-Half Pizza: "Gets it out quick. Not always to the right bloke."
- Sheds FM: "Three listeners and one of them's the coach's mum."
- Crackin' Backs Physio: "You'll walk out. Eventually."
- Studs & Duds Sports: "Half the shop's boots. The other half's regret."
- Bolts & All Hardware: "If they don't stock it, you didn't need it."
- Big Reg's Worm Farm: "Nobody asked for worms on the jumper. Reg paid anyway."
- Mick, first visit: "Sponsors, coach. You don't ask them for money. You turn up
  with a tray of snags and let them think it was their idea."
- Signed: "Dazza's sign is up on the hill. He's put the phone number on it twice."
- No space: "The board's full, coach. Either buy a bigger board or stop being so
  popular."

Built in [#1023](https://github.com/ch-leon/nrl-sim/issues/1023):

- **The screen** is `src/ui/screens/sponsors.ts`, an Office tile shown only in a
  club loop career ("1 of 3 signs up · 14 Snags"). It is laid out as Supporters
  is. The left column has Mick's line, the board (spaces used and free, any signed
  sponsor left without a space, and what the next level holds), the Snags bank,
  whether this week's sit-down can still run, what the signed sponsors have paid
  this season (in all, and by name once two have paid) and what they add each week
  (the Dim Sim's Snags and Big Reg's Smarts). The right column is the eight rows.
- **A row** has the name, the gag, the pay in dollars at the match base of the
  league the club is in ("$160 a match", "$320 a home game", "$400 a win", "No
  cash"), the perk, and its state: how it unlocks, or its bar as pips with "1 of
  2 sit-downs" and the next price, or its renewal status and what it has paid this season.
  A signed sponsor past the last sign space reads "Renewed for season N. No sign space: no cash
  and no perk until the board has room". Studs & Duds' perk read "A pair of
  boots for the kit bag. They're on their way" (decision 7) until Stage 4's #1014.
  Its row now reads "Sports Store Specials for the kit bag." with the boots'
  effect, and Crackin' Backs' row has a second line for its Industrial Strapping
  Tape.
- **Why not, in plain words.** "Opens at 1,350 supporters: 150 to go"; a count
  already there that no slot has marked, "1,350 supporters reached. Opens when
  the week settles"; a quest by its ask and count ("Get on the radio's good side:
  1 of 3 outreach days", "Show them a treatment table: place a Physio Centre (0
  of 1)", and the pizza quest as under Quests); "Need 6 more Snags"; the full
  board's line above with "A level 2 board holds 5 signs."; and, after the week's
  sit-down, "One sit-down a week, coach. Next one once this week settles", which
  is true in a week with no match too. `sponsorBlockText` keeps plain versions for
  the refusal messages.
- **No board.** The list is greyed under the line above and SIT DOWN is off. Each
  locked row still says how it unlocks; Dazza's says "Needs a Sponsor Board".
- **The sit-down.** Pick a row and SIT DOWN in the header. The bar under the header
  has the price, the Snags left and the bar before and after. The confirm repeats
  them, and on the step that signs adds "signs them", what it pays ("$160 a match,
  from the next kick-off") and what it gives. For a gear sponsor it adds a "Kit
  bag" line with the item and its effect (#1014), and a second News line and toast
  when the item arrives. Cancel spends nothing. After Confirm
  the bar, or the sign going up, shows with the sponsor's own line.
- **News and toasts.** A signing posts "Dazza's Discount Utes signed." and the
  sponsor's line, from `confirmSitDown` once the save holds. An unlock posts
  "<name> will take a sit-down now, coach. Office ▸ Sponsors, and bring a tray of
  snags." once, from wherever it happened: the slot that marks a milestone or sees
  the Physio Centre, the outreach day that reaches a milestone or is the radio's
  third, and the third qualifying league or finals win (`sponsorUnlockNotices`, which
  compares the career before and after). Dazza's opens with the board and posts
  nothing. The lines are in `src/data/sponsorCopy.ts`.
- **Taking a sign down** ([#1062](https://github.com/ch-leon/nrl-sim/issues/1062)).
  With a signed sponsor picked (with a space, without one, or with the board gone),
  TAKE SIGN DOWN stands in SIT DOWN's place in the header. Its confirm, "Take the
  Sheds FM sign down?", says "Their cash and their perk stop now. It costs nothing
  to take it down." ("Their perk stops now." for Sheds FM), "Want them back later?
  Sit-downs again, from an empty bar.", and, when they hold true, "The Sports
  Store Specials they handed over stays in the kit bag.", "<name> has been waiting
  for a space. Their sign goes up in its place.", "That frees a space on the
  board." or "Their sign had no space on the board, so no space comes free."
  Cancel changes nothing; "Take it down" saves it and the screen shows the board
  as it now is. News and a toast say "The Sheds FM sign is down. No hard feelings.
  Mostly." with " A space is free on the board." or " <name> goes up in its
  place." The season's "paid" line keeps counting what a sponsor paid before its
  sign came down. The lines are in `SIGN_DOWN_COPY` in `src/data/sponsorCopy.ts`.
- **Supporters screen.** A milestone's line ends "…, and The Wandering Dim Sim
  will take a sit-down" for the four milestones that open a sponsor.
- **Build and the facility card.** In a club loop career the Sponsor Board's tile
  reads "3 Snags a week · 3 signs, 5 at L2. +$240 a played match. One only" (its
  cash in brief, so four tiles still show whole on a phone), and each level box on its card
  "Holds 3 sponsors' signs (Office ▸ Sponsors); 5 at level 2".
- **The Guide.** The Money page gets a Sponsors section in a club loop career: the
  board and its sign spaces, sit-downs, quests, every sponsor with how it opens,
  its bar, its pay and its perk, what pays when, and what happens when the board
  goes, and taking a sign down (#1062). It says the drill prices and outreach gains quoted elsewhere in the Guide
  are the usual ones, before any perk.
- **Office.** Sponsors is the thirteenth tile in a club loop career, which is a
  fourth row. On a phone on its side the four rows sit closer (50px tiles, no
  OFFICE heading) so Save & quit still shows whole; other careers are as before.
- **Phone.** `scripts/e2e-webkit/screens/sponsors.mjs` (`--sponsors-only`, in the
  screens group) plays the issue's "done when" at 667×375 and 844×390, at normal
  and large text. Since #1062 it also takes Sheds FM's sign down from a full
  level-1 board (Cancel first, then confirm), sees the space free, finds Dazza's
  open to a sit-down, and reloads to find the board as it was left.

## Season table

Checked, not estimated ([#1025](https://github.com/ch-leon/nrl-sim/issues/1025)).
`npm run qa:sponsors` prints every table in this section
(`src/qa/sponsorSeasonTable.ts`), and `tests/systems/sponsorSeasonTable.test.ts`
checks the generated tables word for word. The scripted results below use the
[weekly Snag rates](club-loop-stage-2.md#snags) approved on 12 December 2026.
The earlier career measurements under "In real careers" retain their original dates.

**How the table is made.** Three scripted clubs play whole seasons on the game's own
rules (`matchCashQuote`, `payingSponsors`, `sponsorPayments`, `previewSitDown`,
`previewOutreach`, `payClubLoopSlot`), with no dice:

- **The coach** does what the QA coaches do (`sitDownWithCheapest` and
  `bookCheapestOutreach` in `src/qa/personas/policy.ts`): each week a sit-down with
  the cheapest sponsor one can run with, then the cheapest outreach day that can run
  on the Snags left. The sit-down goes first.
- **The season** is the 25 weeks a League career plays: trials in Weeks 1 and 4, the
  14 rounds in Weeks 5, 6, 8, 9, 11, 12, 14, 15, 17, 18, 20, 21, 22 and 23 (the test
  checks those weeks against a real career). Odd rounds are at home and the home
  side wins, so seven home games and seven wins. The third league win comes in
  Round 5 (Week 11), completing the pizza shop's quest. No finals or Open Cup ties.
- **Supporters move by outreach alone.** Results, cups, a title, News and the
  off-season are left out, as in Stage 2's table. Real careers gain supporters much
  faster; see "In real careers".
- **The clubs** never build or upgrade. A level-1 Sponsor Board only, and a Canteen
  and a Sponsor Board at level 1, both start on 1,200 supporters with no milestone
  reached. Fully built is a Canteen, a Grandstand, a Sponsor Board and a Physio
  Centre at level 3 on 2,400 supporters, with the four milestones below that
  already reached (Stage 2's built-up club, plus the Physio Centre). All start with
  no Snags.
- **The league changes only the cash.** Snags, sit-downs and signing weeks are the
  same in all three, so each cash table has a column for each league.

### The first season

| Club | Snags a week at the start | Snags made (with gifts) | On sit-downs | On outreach | Left over | Sit-downs | Outreach days | Supporters at the end | Signed (week) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| A level-1 Sponsor Board only, 1,200 supporters | 6 | 150 | 90 | 30 | 30 | 5 | 1 | 1,230 | Dazza's Discount Utes (6), Dummy-Half Pizza (21) |
| Canteen and Sponsor Board at level 1, 1,200 supporters | 10 | 250 | 140 | 90 | 20 | 7 | 3 | 1,290 | Dazza's Discount Utes (4), Dummy-Half Pizza (16) |
| Fully built, 2,400 supporters | 24 | 640 | 525 | 60 | 55 | 21 | 3 | 2,490 | Dazza's Discount Utes (3), The Wandering Dim Sim (6), Crackin' Backs Physio (10), Dummy-Half Pizza (14), Studs & Duds Sports (18), Sheds FM (23) |

A sponsor pays from the first kick-off after it signs, so the first season's cash
is part of a season's. A level-1 Sponsor Board only:

| A season pays | Local | Championship | Premier |
| --- | ---: | ---: | ---: |
| Match income (base, home games, wins, trials) | $149,600 | $224,400 | $336,600 |
| Sponsor Board | $3,360 | $5,040 | $7,560 |
| Dazza's Discount Utes (signed Week 6, paid at 13 matches) | $2,080 | $3,120 | $4,680 |
| Dummy-Half Pizza (signed Week 21, paid at 1 match) | $400 | $600 | $900 |
| **All sponsors** | **$2,480** | **$3,720** | **$5,580** |
| All sponsors, against match income | 1.7% | 1.7% | 1.7% |
| Sponsor Board and all sponsors | $5,840 (3.9%) | $8,760 (3.9%) | $13,140 (3.9%) |

Canteen and Sponsor Board at level 1:

| A season pays | Local | Championship | Premier |
| --- | ---: | ---: | ---: |
| Match income (base, home games, wins, trials) | $149,600 | $224,400 | $336,600 |
| Sponsor Board | $3,360 | $5,040 | $7,560 |
| Dazza's Discount Utes (signed Week 4, paid at 14 matches) | $2,240 | $3,360 | $5,040 |
| Dummy-Half Pizza (signed Week 16, paid at 3 matches) | $1,200 | $1,800 | $2,700 |
| **All sponsors** | **$3,440** | **$5,160** | **$7,740** |
| All sponsors, against match income | 2.3% | 2.3% | 2.3% |
| Sponsor Board and all sponsors | $6,800 (4.5%) | $10,200 (4.5%) | $15,300 (4.5%) |

Fully built:

| A season pays | Local | Championship | Premier |
| --- | ---: | ---: | ---: |
| Match income (base, home games, wins, trials) | $200,000 | $300,000 | $450,000 |
| Sponsor Board | $20,160 | $30,240 | $45,360 |
| Dazza's Discount Utes (signed Week 3, paid at 14 matches) | $2,240 | $3,360 | $5,040 |
| The Wandering Dim Sim (signed Week 6, paid at 6 matches) | $1,920 | $2,880 | $4,320 |
| Dummy-Half Pizza (signed Week 14, paid at 4 matches) | $1,600 | $2,400 | $3,600 |
| Sheds FM (signed Week 23, no cash) | $0 | $0 | $0 |
| Crackin' Backs Physio (signed Week 10, paid at 10 matches) | $1,600 | $2,400 | $3,600 |
| Studs & Duds Sports (signed Week 18, paid at 5 matches) | $1,200 | $1,800 | $2,700 |
| **All sponsors** | **$8,560** | **$12,840** | **$19,260** |
| All sponsors, against match income | 4.3% | 4.3% | 4.3% |
| Sponsor Board and all sponsors | $28,720 (14.4%) | $43,080 (14.4%) | $64,620 (14.4%) |

### Three, five and eight sponsors

When each club holds three, five and eight, the sit-downs since the last of those,
and what the weeks with no sit-down were waiting for. A week waits on Snags when a
sponsor is open and the bank is short. A week with every unsigned sponsor still
locked is counted for whatever opened the next one: supporters or a quest.

| Club | Three sponsors | Five | Eight |
| --- | --- | --- | --- |
| A level-1 Sponsor Board only | Season 2, Week 19. 8 sit-downs; waited 20 weeks on Snags, 16 weeks on a quest | Never: the board holds 3 | Never: the board holds 3 |
| Canteen and Sponsor Board at level 1 | Season 2, Week 2. 8 sit-downs; waited 10 weeks on a quest, 9 weeks on Snags | Never: the board holds 3 | Never: the board holds 3 |
| Fully built | Season 1, Week 10. 9 sit-downs; waited 1 week on Snags | Season 1, Week 18. 7 sit-downs; waited 1 week on Snags | Season 4, Week 7. 14 sit-downs; waited 46 weeks on supporters, 4 weeks on Snags |

- **Three:** Snags and quests, about evenly. The quest weeks are the wait for the
  third league win (Week 11) and then for the radio's three outreach days, which a small club
  also pays for in Snags.
- **Five and eight:** the board. A level-1 board never holds a fourth.
- **Eight sponsors.** After the fifth signing the fully built club waits 46 weeks
  for supporters and four for Snags. Big Reg signs in Week 7 of season four.
  The club finishes that season with 912 Snags.

The scripted coaches spend on sit-downs and outreach only. They let deals lapse.
These tables follow each club through the first full season after filling its board.
A level-1 Sponsor Board only:

| Season | Snags made (with gifts) | On sit-downs | On outreach | Left over | Outreach days | Supporters at the end | Signed (week) | Sponsors held | All sponsors, Local | Against match income |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 1 | 150 | 90 | 30 | 30 | 1 | 1,230 | Dazza's Discount Utes (6), Dummy-Half Pizza (21) | 2 | $2,480 | 1.7% |
| 2 | 170 (20) | 75 | 90 | 35 | 3 | 1,350 | Sheds FM (19) | 3 | $0 | 0.0% |
| 3 | 170 (20) | 0 | 162 | 43 | 5 | 1,500 | None | 3 | $0 | 0.0% |

Canteen and Sponsor Board at level 1:

| Season | Snags made (with gifts) | On sit-downs | On outreach | Left over | Outreach days | Supporters at the end | Signed (week) | Sponsors held | All sponsors, Local | Against match income |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 1 | 250 | 140 | 90 | 20 | 3 | 1,290 | Dazza's Discount Utes (4), Dummy-Half Pizza (16) | 2 | $3,440 | 2.3% |
| 2 | 296 (40) | 25 | 210 | 81 | 7 | 1,710 | Sheds FM (2) | 3 | $0 | 0.0% |
| 3 | 305 (30) | 0 | 240 | 146 | 9 | 1,980 | None | 3 | $0 | 0.0% |

Fully built:

| Season | Snags made (with gifts) | On sit-downs | On outreach | Left over | Outreach days | Supporters at the end | Signed (week) | Sponsors held | All sponsors, Local | Against match income |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| 1 | 640 | 525 | 60 | 55 | 3 | 2,490 | Dazza's Discount Utes (3), The Wandering Dim Sim (6), Crackin' Backs Physio (10), Dummy-Half Pizza (14), Studs & Duds Sports (18), Sheds FM (23) | 6 | $8,560 | 4.3% |
| 2 | 600 | 120 | 200 | 335 | 8 | 2,730 | Bolts & All Hardware (5) | 7 | $3,360 | 1.7% |
| 3 | 618 | 0 | 200 | 753 | 8 | 2,970 | None | 7 | $0 | 0.0% |
| 4 | 679 (50) | 300 | 220 | 912 | 9 | 3,240 | Big Reg's Worm Farm (7) | 8 | $5,760 | 2.9% |
| 5 | 650 | 0 | 50 | 1,512 | 2 | 3,300 | None | 8 | $0 | 0.0% |

### A whole season with the board full

The scripted clubs leave every deal lapsed in this season. Their boards still earn cash.

Level 1

| A season pays | Local | Championship | Premier |
| --- | ---: | ---: | ---: |
| Match income (base, home games, wins, trials) | $149,600 | $224,400 | $336,600 |
| Sponsor Board | $3,360 | $5,040 | $7,560 |
| **All sponsors** | **$0** | **$0** | **$0** |
| All sponsors, against match income | 0.0% | 0.0% | 0.0% |
| Sponsor Board and all sponsors | $3,360 (2.2%) | $5,040 (2.2%) | $7,560 (2.2%) |

Level 3

| A season pays | Local | Championship | Premier |
| --- | ---: | ---: | ---: |
| Match income (base, home games, wins, trials) | $200,000 | $300,000 | $450,000 |
| Sponsor Board | $20,160 | $30,240 | $45,360 |
| **All sponsors** | **$0** | **$0** | **$0** |
| All sponsors, against match income | 0.0% | 0.0% | 0.0% |
| Sponsor Board and all sponsors | $20,160 (10.1%) | $30,240 (10.1%) | $45,360 (10.1%) |

### If every sponsor renews

The following reference figures assume all signs earn from the first kick-off. With a level-1 board (both
level-1 clubs are the same; Sheds FM holds the third space and pays no cash):

| A season pays | Local | Championship | Premier |
| --- | ---: | ---: | ---: |
| Match income (base, home games, wins, trials) | $149,600 | $224,400 | $336,600 |
| Sponsor Board | $3,360 | $5,040 | $7,560 |
| Dazza's Discount Utes (paid at 14 matches) | $2,240 | $3,360 | $5,040 |
| Dummy-Half Pizza (paid at 7 matches) | $2,800 | $4,200 | $6,300 |
| **All sponsors** | **$5,040** | **$7,560** | **$11,340** |
| All sponsors, against match income | 3.4% | 3.4% | 3.4% |
| Sponsor Board and all sponsors | $8,400 (5.6%) | $12,600 (5.6%) | $18,900 (5.6%) |

Fully built, all eight renewed

| A season pays | Local | Championship | Premier |
| --- | ---: | ---: | ---: |
| Match income (base, home games, wins, trials) | $200,000 | $300,000 | $450,000 |
| Sponsor Board | $20,160 | $30,240 | $45,360 |
| Dazza's Discount Utes (paid at 14 matches) | $2,240 | $3,360 | $5,040 |
| The Wandering Dim Sim (paid at 7 matches) | $2,240 | $3,360 | $5,040 |
| Dummy-Half Pizza (paid at 7 matches) | $2,800 | $4,200 | $6,300 |
| Crackin' Backs Physio (paid at 14 matches) | $2,240 | $3,360 | $5,040 |
| Studs & Duds Sports (paid at 14 matches) | $3,360 | $5,040 | $7,560 |
| Bolts & All Hardware (paid at 14 matches) | $3,360 | $5,040 | $7,560 |
| Big Reg's Worm Farm (paid at 14 matches) | $6,720 | $10,080 | $15,120 |
| **All sponsors** | **$22,960** | **$34,440** | **$51,660** |
| All sponsors, against match income | 11.5% | 11.5% | 11.5% |
| Sponsor Board and all sponsors | $43,120 (21.6%) | $64,680 (21.6%) | $97,020 (21.6%) |

### Where the figures moved

The first version of this section was arithmetic: every sponsor signed all season,
at a ground with no Grandstand. Against it:

| Figure | Arithmetic | Checked | Why |
| --- | --- | --- | --- |
| Match income, no Grandstand | $149,600 / $224,400 / $336,600 | The same | |
| Sponsor Board's own cash, level 1 and level 3 | $3,360 and $20,160 in Local | The same | |
| Each sponsor over a whole season, and all eight | $22,960 / $34,440 / $51,660 | The same | Once all eight are renewed |
| All eight, against match income | 15% | 11.5% | The club that holds eight has a level-3 Grandstand, so its match income is $200,000 in Local. Without one it is 15.3%. The arithmetic's note said as much |
| Level-3 board and all eight | 29% | 21.6% | The same Grandstand |
| The first three at a level-1 board, with the board | About $10,600 (7%): Dazza's, the Dim Sim, the pizza shop | $8,400 (5.6%): Dazza's, the pizza shop, Sheds FM | On outreach alone the club has fewer than 1,350 supporters when it books the last sit-down, and the cheapest open sponsor is the radio, which pays no cash. Real careers signed the arithmetic's three |
| A new club's first season | "Only part of it" | $2,480 to $3,440 in Local, 1.7–2.3% of match income | Dazza's signs in Week 4 or 6. The pizza shop pays for one or three wins |
| The fully built club's first season | Not estimated | $8,560 in Local, 4.3% | Six sign in season one, one in season two and one in season four |
| Snags at a new club with a Canteen and a board | 11 a week, outreach uses about 10 | 250 made, 140 on sit-downs, 90 on outreach, 20 left | Three outreach days add 90 supporters. Stage 2's eight add 240 |
| Snags at a built-up club | 32 a week, outreach uses about 11 | 640 made, 525 on sit-downs, 60 on outreach, 55 left | Stage 2's club had 400 left. In season five the club banks another 600 Snags |
| Seasons for the whole list | About four | Season 3, Week 8 for a club already fully built on 2,400 supporters | Buying the boards and reaching 2,400 are not in this count. Real careers below |
| The wait | Snags early, supporters late | Snags and quests early, supporters late | The third league win and the radio's three outreach days delay signing alongside the Snags needed |

Bolts & All's 10% is worth $9,000 on a level-3 Grandstand and nothing to a club
that has finished building, as before. The scripted clubs never build, so it is in
no table.

### In real careers

The scripted clubs leave out what a real career adds: supporters from results, News
and a title, finals and cup ties. The following career measurements predate #1148. The
same three clubs were also played as real League careers by the min-maxer QA coach
(AU, Normal, three seasons, the buildings placed free before Week 1, all starting
on 1,200 supporters):

```bash
npm run soak -- --personas min-maxer --career-mode league --difficulties normal --seasons 3 --seeds 2 --buildings sponsorBoard:1
npm run soak -- --personas min-maxer --career-mode league --difficulties normal --seasons 3 --seeds 2 --buildings canteen:1,sponsorBoard:1
npm run soak -- --personas min-maxer --career-mode league --difficulties normal --seasons 3 --seeds 2 --buildings canteen:3,grandstand:3,sponsorBoard:3,physioCentre:3
```

These are single careers, measured on 3 December 2026 with #1024's deck. The
current regression replays seed 7919 for 75 weeks and checks the number of
sponsors, sign-space limits and signing order. A dismissal at the final board
review still leaves three full seasons of sponsor activity. [Regression test](../../tests/qa/soak.test.ts)

| Club | Seed | Sponsors held after season 1 / 2 / 3 | Signed (season, week) | Supporters after season 1 / 2 / 3 | Snags banked after season 1 / 2 / 3 |
| --- | ---: | --- | --- | --- | --- |
| A level-1 Sponsor Board only | 7919 | 3 / 3 / 3 | Dazza's (1, 6), the Dim Sim (1, 16), the pizza shop (1, 23) | 1,920 / 2,160 / 2,640 | 85 / 215 / 497 |
| | 15838 | 3 / 3 / 3 | Dazza's (1, 6), the Dim Sim (1, 16), the pizza shop (1, 23) | 1,560 / 2,010 / 2,940 | 55 / 62 / 323 |
| Canteen and Sponsor Board at level 1 | 7919 | 3 / 3 / 3 | Dazza's (1, 4), the Dim Sim (1, 18), the pizza shop (1, 21) | 2,040 / 2,400 / 2,520 | 91 / 323 / 684 |
| | 15838 | 3 / 3 / 3 | Dazza's (1, 4), the pizza shop (1, 12), the Dim Sim (1, 16) | 2,070 / 2,760 / 2,850 | 95 / 360 / 775 |
| Fully built | 7919 | 5 / 6 / 7 | Dazza's (1, 3), Crackin' Backs (1, 7), the Dim Sim (1, 14), the pizza shop (1, 17), Sheds FM (1, 20), Studs & Duds (2, 17), Bolts & All (3, 5) | 1,530 / 2,550 / 3,210 | 235 / 724 / 1,049 |
| | 15838 | 5 / 6 / 8 | Dazza's (1, 3), Crackin' Backs (1, 7), the pizza shop (1, 12), the Dim Sim (1, 17), Sheds FM (1, 18), Studs & Duds (2, 5), Bolts & All (3, 2), Big Reg (3, 8) | 1,770 / 3,000 / 3,210 | 226 / 693 / 1,127 |

- **Three sponsors: season one**, in Weeks 16 to 23, at every club. They are
  Dazza's, the Dim Sim and the pizza shop, the arithmetic's three: a real club
  passes 1,350 supporters in its first season, so the Dim Sim opens before the
  radio does.
- **Five: season one**, for a club that starts with a level-3 board. **Eight:
  season three** in one career of two; the other held seven.
- **The wait is supporters, not Snags, from the fifth sponsor on.** The fully built
  clubs ran 4 and 7 sit-downs in season two with about 700 Snags banked at its end,
  waiting for 1,800, 2,400 and then 3,000 supporters.
- A level-1 club banks Snags again from season two (215 to 775 by season three)
  with its three spaces full.

### For Leon

The updated season tables highlight these decisions.

1. **No QA coach builds a Sponsor Board.** None of the four personas has one on its
   build list, so the nightly persona soak never signs a sponsor; the careers above
   were handed their buildings. Adding a board to a build list would move the
   Classic persona baselines, so it was left.
2. **Sheds FM can take a level-1 sign space for good.** It pays no cash, sponsors
   stay signed, and a level-1 board holds three. A coach who signs it third (the
   scripted clubs do) shuts the Dim Sim out until a level-2 board: $5,040 a season
   in Local, not $7,280. Answered by
   [#1062](https://github.com/ch-leon/nrl-sim/issues/1062): the coach can take a
   sign down (Taking a sign down). The money here is unchanged until Leon has
   play-tested it.
3. **First-season sponsors** pay $2,480 to $3,440 in Local, about 2% of match income.
   The three News cards these sponsors replaced paid $5,000, $2,000 and up to
   $8,000 when they turned up.
4. **Decision 2's "about 15%" is 11.5%** for a club with a level-3 Grandstand,
   which a club with the full list will likely have.
5. **The spare Snags come back.** With all eight lapsed the fully built club makes
   650 Snags in season five and spends 50 on outreach before reaching 3,300
   supporters. Both level-1 clubs finish season two with Snags in the bank.
6. **Sit-downs first cost a small club its outreach.** The QA coach has its
   sit-down before it books a day. At 10 Snags a week the club with a Canteen
   and a level-1 board runs three outreach days in season one. With outreach
   alone it runs eight.
7. **The third played league win opens the pizza shop.** The script reaches it
   in Round 5. In play, any qualifying league or finals win can count.
8. **Big Reg is the long wait**: 3,000 supporters, with Snags to spare well before.

### The QA coaches

Built in [#1025](https://github.com/ch-leon/nrl-sim/issues/1025):

- `cheapestSitDown(state)` in `src/systems/sponsors.ts` is the sponsor with the
  lowest sit-down price among those one can run with now, ties in the list's
  order; null when none can.
- `sitDownWithCheapest()` in `src/qa/personas/policy.ts` runs it through
  `captureSitDownPreview` and `confirmSitDown`, the screen's own path, each week
  before `bookCheapestOutreach()`. It rolls no dice. A sit-down the rules said
  could run and the preview or confirm refused is a problem on the League run.
- The League persona report (`leaguePersonaMarkdown`) has three more columns: the
  season's sit-downs, the sponsors held at its end, and those signed in it with
  the week.
- `--buildings` on `npm run soak` no longer needs `--missions`: any League persona
  run with Card Week off takes it.
- Card Week careers and Classic careers are untouched.

## Not in Stage 3b

- Missions themselves (Stage 3a). The Long Lunch is specified here and was built by
  [#1002](https://github.com/ch-leon/nrl-sim/issues/1002), after #1019.
- Gear (Stage 4, `club-loop-stage-4.md`). Stage 3b only names the hook on Studs &
  Duds Sports. Stage 4's [#1014](https://github.com/ch-leon/nrl-sim/issues/1014),
  now built, has Studs & Duds hand over Sports Store Specials when it signs, and
  Crackin' Backs Physio hand over Industrial Strapping Tape on top of its
  ice-bath perk; the items and their rules belong to Stage 4. Stage 3b kept "injuries
  heal faster" off the physio so it would not stack with the Physio Centre and the
  Medical Bay. Whether Stage 4's strapping tape should is Stage 4's call. Stage 4's
  boot deal also pays cash outside the season table here.
- Losing a sponsor and sponsors that change with the league.
- Any change to the Sponsor Board's own cash, or to `matchCashQuote`.
- New art for signs on the board or the hill. [#824](https://github.com/ch-leon/nrl-sim/issues/824) owns the ground's look.
- Card Week careers, and the Card Week sponsor deals.
- The match engine. Nothing here touches it.
