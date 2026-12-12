# Club loop — Stage 2

Stage 2 of the club loop, approved by Leon on 2 December 2026 (work item PP-22) with
the eight choices listed under Decisions. Nothing here is built yet.

Stage 2 is supporters and outreach. It follows
[Stage 1](club-loop-stage-1.md) and turns on the third currency, Snags. The coach
sees a supporter count in place of the reputation number, spends Snags on outreach
days that grow it, and reaches supporter milestones that later stages hang
sponsors, missions and gear on. Scope is League careers with Card Week off, except
the wording change in **Supporters**, which is for every career. Stage 2 ships in
seven issues, built in order:

| Issue | Adds | Section |
| --- | --- | --- |
| [#983](https://github.com/ch-leon/nrl-sim/issues/983) | Supporters shown in place of reputation, on every screen | Supporters |
| [#984](https://github.com/ch-leon/nrl-sim/issues/984) | Saved milestones and outreach markers, and the milestone ladder | Save section, Milestones |
| [#985](https://github.com/ch-leon/nrl-sim/issues/985) | Outreach rules and the action that runs a day | Outreach |
| [#986](https://github.com/ch-leon/nrl-sim/issues/986) | Snags paid each week, milestones settled | Snags, Milestones |
| [#987](https://github.com/ch-leon/nrl-sim/issues/987) | The Supporters screen, Snags on screen, Build and Guide copy | On screen |
| [#988](https://github.com/ch-leon/nrl-sim/issues/988) | Fan day and Junior clinics leave the News deck | News cards |
| [#989](https://github.com/ch-leon/nrl-sim/issues/989) | QA coaches book outreach, and the season table is checked | Season table |

#983 changes wording only and can be built at any time. #984 onward wait for Stage
1's one-season playtest to be recorded on
[#547](https://github.com/ch-leon/nrl-sim/issues/547), or for Leon to say go. The
numbers are playtest defaults.

## Decisions

Leon's choices on 2 December 2026. A section that depends on one cites its number.

| # | Question | Chosen |
| --- | --- | --- |
| 1 | What the supporter number looks like | A head count, 1,200 to 3,300, in place of the word "reputation" in every career |
| 2 | Do milestones stick? | Yes, kept once reached |
| 3 | Which News cards become outreach | The fan day and junior clinics cards. The charity gala and TV crew cards stay |
| 4 | What happens to the moved cards | Not drawn in a club loop career. Nothing replaces them |
| 5 | How outreach is limited | One day every three weeks, and each day rests six |
| 6 | What a day gives | Supporters only. Snags buy nothing else in Stage 2 |
| 7 | A bigger crowd makes the board ask for more | Kept, and shown on the Supporters screen |
| 8 | When to start | #983 any time. The rest after the Stage 1 playtest |

## Supporters

Supporters are reputation with a face on it. There is still one number in the save,
`GameState.reputation` (1 to 100, starting at 30), and every rule that reads it
keeps reading it. The coach never sees that number again. He sees a head count:

**supporters = 300 + 30 × reputation**

A new club has 1,200. The top is 3,300. One reputation point is 30 supporters. These
are the same two numbers the crowd already uses (`ECON.ATTEND_BASE`,
`ECON.ATTEND_PER_REP`), so the count is the crowd a home game draws on ordinary
form, before the stand's seats cap it. `supporterCount` in
`src/systems/supporters.ts` is the one read model; `homeGate` and every screen use
it.

### What moves it

Nothing here is a new rule except the last row. Each is today's reputation change,
shown as supporters.

| What happens | Supporters |
| --- | ---: |
| Win the league title | +450 (+210 in a league below your highest) |
| Finish first to fourth on the ladder | +120, +90, +60, +30 |
| Finish in the bottom four | −30 to −120 |
| Win a final before the decider | +30 each |
| Lose the decider | +90 |
| Meet a board objective | +60 each |
| Win an Open Cup tie | +30, and +60 more for the cup |
| A News choice | −90 to +120 |
| The off-season | A tenth of the way back toward 1,200 |
| **An outreach day (new)** | **+30 or +60** |

### What it already does

These exist on main and do not change. The Supporters screen says each in a line.

- **The crowd.** Home crowds on match day and the fans walking the grounds follow the
  count. Cash does not: venue and sponsor payments are fixed quotes.
- **Recruits.** The free-agent list is about one rating point better for every 300
  supporters above 1,200, when it refreshes each year.
- **The board.** A bigger crowd expects more. In an eight-club league the board asks
  for top five up to 1,350 supporters, top four from 1,380, top three from 1,980 and
  top two from 2,580 (Normal difficulty; set when the season starts). (Decision 7.)
- **Gates.** The Grandstand and the Razzle coach (see Milestones).

### Wording

Every place that says "reputation" says supporters, with the number as a head count
(decision 1). That covers the Guide, the season review ("Supporters 1,200 → 1,530"),
the match report and Open Cup entry ("+30 supporters"), News choice buttons and
outcome lines, the Grandstand and Razzle coach lock reasons ("Needs 1,800
supporters. You have 1,590."), the season news line and the sacked summary. Code,
saves and reward receipts keep the name `reputation`.

## Save section

Stage 2 adds two parts to `GameState.clubLoop`. The Snags balance and
`lastPaidSlot` are already there from Stage 1.

| Key | Holds |
| --- | --- |
| `supporters.reached` | The ids of the milestones reached, in ladder order. A milestone stays reached if the count later falls |
| `supporters.seasonStart` | The supporter count when this season started, for "up 180 this season" |
| `outreach.lastRun` | For each outreach day that has run: the calendar count (`elapsedIntervals`, counted as `lastPaidSlot` counts it) of the slot it last ran in |

### Version and migration

Save v59 (`SUPPORTERS_SAVE_VERSION`), the next free version when
[#984](https://github.com/ch-leon/nrl-sim/issues/984) was built. It migrates from v58
(Stage 3b's sponsors). Built there: `SupportersState`, `OutreachState`,
`openSupporters` and `openOutreach` in `src/core/state.ts`; the ladder
(`SUPPORTER_MILESTONES`, `milestonesPassed`) in `src/data/supporters.ts`; the
outreach day ids (`chaosHour`, `sausageSizzle`, `autographs`, `nanDay`, `karaoke`)
in `src/data/outreach.ts`; and `supporterMilestoneReached` and
`savedSupporterCount` in `src/systems/supporters.ts`. `seasonStart` is set when the
coach confirms a league: the first season's choice and each next season's. Nothing in
play reads them yet. The calendar count carries on across seasons
([Stage 1](club-loop-stage-1.md)), so #985's three- and six-slot waits are a plain
subtraction, across a season change too.

- A new career starts with no milestones reached, `seasonStart` at 1,200 and no
  outreach run.
- An older save gets every milestone its count already passes marked as reached,
  with no gift paid. `seasonStart` is its count now. No outreach has run. Its Snags
  balance stays as saved, which is zero.
- Save validation refuses an unknown milestone or outreach id, a repeated or
  out-of-order milestone, a `seasonStart` that is not a possible count (330 to
  3,300 in steps of 30), and a `lastRun` count that is negative, fractional or later
  than the career's calendar. It accepts a count that has passed a milestone not yet
  marked, because milestones are marked when a slot settles. Load, import and export
  use the same checks.

## Snags

Stage 1 saved a Snags balance and paid nothing (`SNAGS_PAY` is `false`). Stage 2
pays it with the other two currencies, once for every settled League slot, under
the same rules: no double pay, no back-pay, saved with the paid-slot marker.

| Makes Snags | Each week |
| --- | ---: |
| Canteen | 4, 5 or 6 by level |
| Grandstand | 5, 6 or 7 by level |
| Sponsor Board | 3, 4 or 5 by level |
| Supporters | 1 for every 400, rounded down |

The building rates are Stage 1's. The supporters' share is 3 a week for a new club,
3 at 1,500, 4 at 1,800, 6 at 2,400 and 8 at the top. It reads the count when the
slot settles. `weeklyClubIncome(state)` is the read model payout and the screens
share: `weeklyProduction` for the buildings plus the supporters' Snags. It returns
the buildings, the supporters' share and the total, so a screen can show either part.

Built in #986: `SNAGS_PAY` is now `true`, and `payClubLoopSlot` in
`src/systems/clubLoop.ts` pays `weeklyClubIncome(state).total`. Card Week careers pay
nothing, as before.

In Stage 2 Snags buy outreach days and nothing else (decision 6). Sponsor
approaches are Stage 3.

## Milestones

Five head counts. A milestone is reached when a settled slot, or an outreach day,
leaves the count at or above it. Once reached it is kept (decision 2). Each pays a
one-off Snags gift from the supporters' club, and each has an id that Stage 3 and
Stage 4 hang their own unlocks on. The ladder is `SUPPORTER_MILESTONES` in
`src/data/supporters.ts`.

| Id | Supporters | Name | In Stage 2 | Hook for later stages |
| --- | ---: | --- | --- | --- |
| `regulars` | 1,350 | The Hill Has Regulars | +20 Snags | First supporter sponsor (Stage 3) |
| `standingRoom` | 1,500 | Standing Room Only | +20 Snags. The Grandstand opens | Buildings |
| `gotASong` | 1,800 | They've Got a Song Now | +30 Snags. The Razzle coach will take the job. Club Song Karaoke Night opens | Second supporter sponsor, and gear through it (Stages 3 and 4) |
| `awayBus` | 2,400 | The Away Bus Is Full | +40 Snags | Third supporter sponsor (Stage 3); still free for a supporter mission (Show and Tell turns up after an outreach day instead) |
| `wholeTown` | 3,000 | The Whole Town's Here | +50 Snags | Open |

The hook column names where a later stage may attach. What it attaches is that
stage's to decide; `supporterMilestoneReached(state, id)` is what it reads.

- **Grandstand.** Today it opens at the league's last regular round or reputation
  40. Reputation 40 is 1,500 supporters, so nothing changes but the words. The
  round rule stays.
- **Razzle coach.** Today the hire checks reputation 50 at that moment. In a club
  loop career it checks the `gotASong` milestone instead, so a coach who reached
  1,800 and slipped back can still hire him. Card Week careers keep today's check.
- **Checking.** Milestones are checked with the weekly payout and after an outreach
  day, on the count as it then stands. A title's supporters and the off-season
  drift land in the same season close, so that check sees the count after both.
- **Gifts** are paid in the same change that marks the milestone, once.

Built in #986: `settleMilestones(state)` in `src/systems/clubLoop.ts` marks every
milestone the count has reached, in ladder order, and adds the gifts. The payout runs
it in the same change as the slot's pay; the final slot runs it again after the season
closes. The Razzle coach's check is `razzleCoachOpen(state)` in `src/systems/staff.ts`.
Outreach days mark milestones in `applyOutreach` (#985).

## Outreach

An outreach day spends Snags and brings supporters in. The catalogue is
`OUTREACH_DAYS` in `src/data/outreach.ts`; the rules are in
`src/systems/outreach.ts` and the action that saves a day is
`src/systems/outreachCommit.ts`, built the way Stage 1's drill action is. Built in
[#985](https://github.com/ch-leon/nrl-sim/issues/985). A day moves
`GameState.reputation` by its supporters ÷ 30 (one or two points), capped at 100.
The waits count calendar slots (`elapsedIntervals`), which carry on across seasons.

| Unlocked by | Outreach day | Cost | Supporters | Also needs |
| --- | --- | ---: | ---: | --- |
| Always open | Under-9s Chaos Hour | 36 Snags | +30 | |
| Canteen | Sausage Sizzle Open Day | 30 Snags | +30 | |
| Sponsor Board | Autographs at the Servo | 30 Snags | +30 | |
| Grandstand | Bring Your Nan Day | 45 Snags | +60 | A home game this week |
| 1,800 supporters | Club Song Karaoke Night | 20 Snags | +30 | |

- A building's day unlocks while any copy of the building is placed, at any level,
  and locks again when the last copy goes. Price and gain are the same at every
  level.
- **One day every three weeks.** After any outreach day, the next can run once
  three more League slots have settled (decision 5).
- **Each day rests six weeks** before the same one runs again. A club with one day
  unlocked runs one every six weeks; a club with two can alternate every three.
- **A home game this week** means the club's fixture in the current slot is at its
  own ground. A trial counts.
- An outreach day gives supporters and nothing else: no cash, no morale, no XP, and
  no player leaves the club (decision 6). Morale feeds match strength, so it stays
  out.
- At 3,300 supporters no day can run. The whole town already comes.
- Outreach rolls no dice and stays out of the match engine, so no seed's match
  changes. It adds nothing to player growth.

`outreachOptions` gives every day the reason it can't run, or none:

| Reason | When |
| --- | --- |
| `locked` | Its building isn't placed, or its milestone isn't reached |
| `too-soon` | Fewer than three slots since the last outreach day (with the weeks left) |
| `resting` | Fewer than six slots since this day last ran (with the weeks left) |
| `no-home-game` | Bring Your Nan Day, and there is no home game this week |
| `short` | Too few Snags (with how many more) |
| `full` | Supporters are at 3,300 |

### Preview and confirm

`previewOutreach` is the one calculation: the price, the Snags left, the count
before and after, and any milestone the day reaches with its gift.
`confirmOutreach` recomputes it against the live career and applies nothing if
anything changed, returning the new preview. It refuses under the same holds as a
drill (a settling slot, a parked match, a failed or unsaved settlement). The debit,
the supporters, the milestone, the gift and the day's marker go into one candidate
career, saved through the active slot before it is installed. A failed save spends
nothing and changes nothing.

### Show and Tell

The school visit, Stage 3a's supporter mission
([#1001](https://github.com/ch-leon/nrl-sim/issues/1001); the mission rules are in
[Stage 3a](club-loop-stage-3a.md)). Numbers set by Leon on 4 December 2026, inside
the range outreach days give (20 to 45 Snags for +30 or +60).

| Price | Brings back | Who goes | Away | Needs | Turns up |
| ---: | ---: | --- | --- | --- | --- |
| 45 Snags | +90 supporters | One of the best nine | 1 week | A placed Canteen | The week after an outreach day |

- **Turns up** when an outreach day ran in the slot that has just settled, so the
  week after the day. Never at random, and no gap of its own (`MISSION_OFFER_RULES`
  has `chance: 0, gapWeeks: 0`): outreach days are already three weeks apart, so
  every one can bring an offer. It follows every other offer rule (from Week 5, last
  leave Week 23, a Canteen placed, not while one is open or out, three weeks open).
  At 3,300 supporters it does not turn up; an open offer at 3,300 can't be taken
  (`full`). The trigger reads the outreach days' markers (`outreach.lastRun`), which
  already name the slot each day ran in, so nothing new is saved.
- **The supporters land on his return** by the same rule as an outreach day:
  reputation moves by 90 ÷ 30 = 3 points, capped at 100, and every milestone the new
  count reaches is marked, with its gift, in that same change. Its News line and
  toast come with the slot, as the weekly payout's do. The preview names the count
  before and after and any milestone it reaches; the receipt keeps the supporters it
  added (90, or fewer only at the top).
- **Small squads.** No mission has a cover rule (there is no minimum squad): a
  squad with fewer than 13 fit can still send one of its best nine (all of them, with
  fewer than nine fit), and play the week's match short. Managing that is the
  coach's job; nobody is filled in. Only a squad with nobody fit can't send anyone.
- Called home early, he brings nothing and the 45 Snags stay spent.
- Sheds FM's outreach perk does not apply: Show and Tell is a mission, not an
  outreach day, and it does not count toward the radio's outreach quest.

## News cards

Four News cards touch supporters today. Two become outreach days; two stay
(decisions 3 and 4).

| Card | Stage 2 |
| --- | --- |
| Put the snags on (`fanDay`, the fan day) | Becomes Sausage Sizzle Open Day. Not drawn in a club loop career |
| Juniors on the paddock (`councilClinics`, the junior clinics) | Becomes Under-9s Chaos Hour. Not drawn in a club loop career |
| A night for the hospital (`charityGala`) | Stays a News card. A hospital asks for a player; the coach can't book that |
| Cameras in the sheds (`tvFeature`) | Stays a News card. A TV crew turns up when it likes |

- A card marked `bookedAsOutreach` in `src/data/events.ts` is never eligible in a
  club loop career. Its definition and id stay, so either card
  already waiting in a save is answered as written, and Card Week careers draw both
  as before.
- Nothing replaces them. The deck goes from 28 cards to 26 in these careers, and
  the weekly chance of a card is unchanged, so News turns up as often.
- The old cards' cash and morale do not move to the outreach days: the fan day
  cost $5,000 and lifted morale, the junior clinics paid $3,000 and cost a little
  morale.
- The deck has its own dice. Taking two cards out changes which News cards a career
  draws from then on. The match dice never move, but a different card can change
  morale, a ban or the cash, and so who takes the field, so a career's later
  results can differ (#988 re-pins one seed's match fingerprint for this reason).
- The deck's voice was rewritten in
  [#980](https://github.com/ch-leon/nrl-sim/pull/980). Stage 2 changes which cards
  are drawn and how a supporter change is written ("+30 supporters"), not the
  voice.

Built in #988: `bookedAsOutreach` on `EventCardDef` names the outreach day that
replaces the card (`fanDay` → `sausageSizzle`, `councilClinics` → `chaosHour`), and
`isEligible` in `src/systems/events.ts` refuses such a card while `clubLoopOn`.

## On screen

- **Office ▸ Supporters.** A new Office screen, listed with its count and the Snags
  balance. It shows:
  - the head count, and how far up or down it is since the season started;
  - the next milestone, how many supporters short, and what it brings; the
    milestones already reached;
  - Snags: the balance, and what is made each week, split into buildings and
    supporters;
  - the five outreach days, each with its price, its gain and, when it can't run,
    why and for how long ("Needs a Canteen", "Resting 4 more weeks", "Need 12 more
    Snags", "Needs a home game this week");
  - what moves the count, from the table above, and the three things it already
    does (crowd, recruits, the board's ask for this season and the next step up).
- **Booking a day.** Pick a day, see the price, the Snags left and the count before
  and after, then confirm or cancel. After a confirm the screen shows what was
  gained and any milestone reached, with its gift.
- **Snags** get a label and a pixel icon drawn in code, a sausage in bread, beside
  Stage 1's two. The Squad ⋯ menu keeps showing only Electrolytes and Smarts,
  because that is what drills spend.
- **Milestones.** Reaching one posts a News line and a toast, with its name and
  gift. "1,350 supporters. The Hill Has Regulars. The supporters' club passed the
  hat: 20 Snags."
- **Build and the facility card.** The Canteen, Grandstand and Sponsor Board say
  what they make a week on the Build tile and the facility card, and the card names
  the outreach day they unlock. The tile leaves the day off so the Build list keeps
  four whole rows on a phone (#987).
- **The Guide.** "Reputation and the board" becomes "Supporters and the board", and
  gains outreach, milestones and Snags. The Grounds page gains the three Snags
  buildings.
- **Phone.** iPhone Safari in landscape, at normal and large text, as the Drills
  screen is checked.

Built in #987: `src/ui/screens/supporters.ts` (Office ▸ Supporters, listed only in club
loop careers through the Office tile's `shown` check), the Snags icon in
`src/ui/clubLoop.ts`, milestone notices from `milestoneNotices` in
`src/systems/clubLoop.ts` (posted by the weekly payout in `time.ts` and by
`confirmOutreach`), the Build and facility card lines in `src/ui/screens/build.ts`
and the Guide's club loop sections in `src/ui/guide/pages.ts`. In a League career the
ladder page's "Supporters and the board" is the club loop's own section. The board line
reads the season's saved finals objective, and the next step up from
`leagueAskStepUp` in `src/systems/board.ts`, for the club's current field.

Copy follows [tone.md](../hub/tone.md). Samples, for the voice only:

- Mick, first visit: "That's the hill, coach. Twelve hundred of them, and most
  can name the starting nine. Feed them and they multiply."
- Bring Your Nan Day, done: "Sixty new faces and one pitch invasion by a woman
  with a thermos."
- Resting: "The town's had enough karaoke for now. Give it four weeks."

## Season table

Figures from `tests/systems/outreachSeasonTable.test.ts` (#989), for a club that opens
the season with no Snags banked, books the cheapest day that can run as soon as it can
(what the QA coaches did before #1025; with a Sponsor Board they now have a sit-down first,
see the Stage 3b Season table) and collects each slot's Snags when the slot settles.
Supporters from results, cups and News are left out. A season is 25 slots.

| Club | Snags a week | Days run | Supporters from outreach | Snags left over |
| --- | ---: | ---: | ---: | ---: |
| No Snags buildings, 1,200 supporters | 3 | 2 | +60 | 3 |
| Canteen and Sponsor Board at level 1, 1,200 supporters | 10 | 8 | +240 | 30 |
| All three at level 3, 2,400 supporters, Karaoke open | 24 | 8 | +240 | 400 |

The 30 includes The Hill Has Regulars' 20 Snags. The built-up club's milestones were
reached before the season, so their gifts are not in its 400.

For scale, a league title is +450 (+210 in a league below your highest).

- With two level-1 buildings, The Hill Has Regulars arrives in slot 16 of the first
  season on outreach alone (the fifth day), sooner with a cup win.
- A built-up club with no Snags banked can't book in slot 1, so its first day comes once a
  week's Snags cover it, and it runs eight days. One that opens the season with enough
  Snags banked runs the ninth in slot 1 (the test checks +270). Past two level-1
  buildings, the wait between days is the limit, not Snags.
- The cheapest day is never Bring Your Nan Day, so the built-up club's eight days
  are four Karaoke Nights and four Sausage Sizzles at +30 each. Booking Nan Day for
  the four Sizzles instead, home games allowing, would make it +360 with 340 Snags
  left. The count stays below 2,800 so supporters still pay 6 Snags a week.
- **Known gap.** A built-up club banks far more Snags than Stage 2 can spend, and
  levels 2 and 3 of the Snags buildings add little until Stage 3's sponsor
  approaches arrive.

## Not in Stage 2

- A home-ground lift in matches. Set aside by Leon on 1 December 2026.
- Sponsors, missions and persuading a recruit (Stage 3), and gear (Stage 4). Stage 2
  only names the milestone hooks, and sets what Show and Tell pays (Show and Tell).
- Anything that speeds player growth, and any tuning of drills or XP
  ([#547](https://github.com/ch-leon/nrl-sim/issues/547)).
- New crowd art for milestones (flags, banners). The crowd already grows with the
  count; [#824](https://github.com/ch-leon/nrl-sim/issues/824) owns the ground's
  look.
- Card Week careers, apart from the wording.
- The match engine. Nothing here touches it.
