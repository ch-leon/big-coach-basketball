# Club loop — Stage 4

Stage 4 of the club loop, approved by Leon on 2 December 2026 (work item PP-24) with
the eight choices listed under Decisions. The catalogue and saved kit bag (#1006),
the wearing rules (#1007), Old Bluey's Headband at rollover (#1010),
four injury, ban and drill effects (#1008), the Kit bag screen and wearer
displays (#1011) and the shoe deal and Bright White Shoes payouts (#1009) are built.
The first five gear rewards are available through #1012, the two sponsor
items through #1014, and Nan's Scarf, the last, through #1013. All nine issues are built.

Stage 4 is gear: shoes, headgear and odder things that the club earns and the coach
gives to a player. It is the last stage of the club loop, after
[Stage 1](club-loop-stage-1.md) (currencies and drills), Stage 2 (supporters and
outreach, [approved](club-loop-stage-2.md)), Stage 3a (missions,
[approved](club-loop-stage-3a.md)) and Stage 3b (sponsors,
[approved](club-loop-stage-3b-sponsors.md)). Scope is League careers with Card
Week off (`clubLoopOn`). The numbers are playtest defaults.

Stage 4 ships in nine issues, built in order. The pull request that landed this
spec also pointed the roadmap and the two older gear specs at it.

| Issue | Adds | Section |
| --- | --- | --- |
| [#1006](https://github.com/ch-leon/nrl-sim/issues/1006) | The catalogue, the saved kit bag and the one way to hand gear out | The first set, Save section |
| [#1007](https://github.com/ch-leon/nrl-sim/issues/1007) | Wearing, swapping and taking off, and gear coming back when a player leaves | Wearing gear |
| [#1008](https://github.com/ch-leon/nrl-sim/issues/1008) | Injury, ban and drill effects | What gear does |
| [#1009](https://github.com/ch-leon/nrl-sim/issues/1009) | The shoe deal and Bright White Shoes, paid after a match | What gear does |
| [#1010](https://github.com/ch-leon/nrl-sim/issues/1010) | Old Bluey's Headband at the season rollover | What gear does |
| [#1011](https://github.com/ch-leon/nrl-sim/issues/1011) | The Kit bag screen, and gear on Squad, the player card and Lineup | On screen |
| [#1012](https://github.com/ch-leon/nrl-sim/issues/1012) | Gear handed out by things already in the game. This switches gear on | Where gear comes from |
| [#1013](https://github.com/ch-leon/nrl-sim/issues/1013) | Nan's Scarf, found on the Show and Tell mission (built, after [#1001](https://github.com/ch-leon/nrl-sim/issues/1001)) | Hooks |
| [#1014](https://github.com/ch-leon/nrl-sim/issues/1014) | Gear handed out by sponsors (built, after Stage 3b) | Hooks |

#1006 to #1012 use only what is already in the game and can be built now, in
order (decision 8). #1014 followed once Stage 3b's sponsors were built, and #1013
once Show and Tell (#1001) was.

**Sponsor names.** This spec was written before Stage 3b and called the two gear
sponsors "the Sports Store" and "the Physio Clinic", from the first-draft board.
Stage 3b named them, and its names win: the sports store is **Dunks & Duds
Sports** (`dunksAndDuds`) and the physio clinic is **Crackin' Backs Physio**
(`crackinBacks`). The item is still called Sports Store Specials. The saved source
ids `sportsStoreSponsor` and `physioClinicSponsor` keep their first-draft words,
because a save holds them.

## Decisions

Leon's choices on 2 December 2026. The reasons are in the section named.

| # | Question | Chosen |
| --- | --- | --- |
| 1 | One gear system or two, and what happens to the Card Week gear spec | One. The Card Week gear spec is not built as written, and #945 goes on hold (One gear concept) |
| 2 | How many things a player wears | One (Wearing gear) |
| 3 | Where gear comes from | Handed out as rewards only. No shop of any kind (Where gear comes from) |
| 4 | Gear that speeds player growth | None in the first set (Growth) |
| 5 | Swapping | Free between matches, and a new item takes a week to wear in (Wearing gear) |
| 6 | When a player leaves or retires | His gear goes back in the kit bag (Wearing gear) |
| 7 | Gear that changes a match | Not in Stage 4. Later, one item at a time, through the match lab (Reaching the match). **Withdrawn 16 December 2026:** gear reaches the match by lending a trait, with no kit-bag budget ([Specials](specials.md), D2) |
| 8 | When to build | #1006 to #1012 can be built before Stage 3 lands, from rewards already in the game (Where gear comes from) |

## One gear concept

Two specs describe gear two ways. [Career opportunities](career-opportunities.md)
(sections 8 and 10) has shoes and headgear with boosts. The
[Card Week plan](card-week-specs-draft.md) (D27, pinned by D34) has a trait you can
move between players, and
the [Card Week gear spec](945-roguelite-gear.md) (for
[#945](https://github.com/ch-leon/nrl-sim/issues/945), merged in
[PR #948](https://github.com/ch-leon/nrl-sim/pull/948) on 2 December) turns that
into gear cards with their own rules. This spec replaces both with one:

**Gear is a thing the club owns and one player wears.** There is one catalogue
(`GEAR`), one kit bag in the save, and one set of rules for who wears what. A
career mode can add its own way to *get* gear. It never adds a second kind of gear.

- **League career.** Stage 4, this spec.
- **Card Week (D27).** "A trait you can move between players" is what this is: an
  item with one effect that the coach moves from player to player. If Card Week
  gets gear, a gear card is a card that puts a catalogue item in the same kit bag,
  under the same rules. D34 still pins that work until Leon has played Card Week.
- **The Card Week gear spec** describes a second system: a copy is used up when it is played, it
  comes off at the end of the season, it has its own saved records, a library
  shared across careers, and two effects inside the match. None of that gets built
  as written (decision 1). Leon chose to close PR #948 unmerged; it was merged the
  same day, before that could happen, so the spec file now opens with an on-hold
  note pointing here, and #945 is on hold as "Card Week: gear cards hand out
  kit-bag items".
- **What carries over from #945.** Kev's Last Pair, and the two match effects (a
  longer clearing kick, a better first step), become the first candidates for
  Reaching the match. Kev's specialist session becomes a mission that hands out a
  catalogue item, under Stage 3a's rules: it turns up, it is not booked. The other ideas in #945's table (wet-weather boots, grip
  tape, the cup-run drink bottle) wait for the same step.

## The first set

Eight items. Each does one thing, says so on its face, rolls no dice and stays out
of the match. A club can own one of each. The catalogue is `GEAR` in
`src/data/gear.ts`.

| Gear | Kind | What it does | Comes from |
| --- | --- | --- | --- |
| The Noggin Bucket | Headgear | A match injury to the wearer is one week shorter, never less than one | Win a played Open Cup tie (a walkover earns nothing; Leon, 3 December) |
| The Quiet Mouthguard | Odd | A ban on the wearer is one week shorter. A one-week ban doesn't stick | One of your players fouls out |
| Bright White Shoes | Shoes | +30 supporters when the wearer scores 8 or more in a home League match, for the first two such matches a season | One of your players scores 15 in a League match |
| The Moon Boot | Shoes | The wearer can run stat drills while he is injured | One of your players is ruled out for three weeks, the longest a match injury runs |
| Old Bluey's Headband | Headgear | The wearer does not retire this off-season, until he is 38 | Win a League title |
| Sports Store Specials | Shoes | A shoe deal: 2.5% of the league's match base for every League match the wearer starts ($200 in Local) | Sign Dunks & Duds Sports (Stage 3b) |
| Industrial Strapping Tape | Odd | An injured wearer heals one extra week each week | Sign Crackin' Backs Physio (Stage 3b) |
| Nan's Scarf | Odd | +2 Snags a week while the wearer is fit and at the club. Nan runs the raffle | The Show and Tell mission (the school visit, [#1001](https://github.com/ch-leon/nrl-sim/issues/1001)) |

Three pairs of shoes, two headgear and three odd things. Kind is for the picture and the
shelf it sits on; it changes no rule while a player wears one item (decision 2).

What a season of each is worth, to show the scale:

| Gear | A season, at most |
| --- | --- |
| The Noggin Bucket | One week back for each two- or three-week injury the wearer takes (a match injury is one to three weeks) |
| The Quiet Mouthguard | One week back for each ban |
| Bright White Shoes | +60 supporters. An outreach day is +30; a title is +450 |
| The Moon Boot | Drill access for the weeks one player is injured. His gain per drill is unchanged |
| Old Bluey's Headband | One more season from one player aged 34 to 37 |
| Sports Store Specials | $3,200 in Local (14 rounds and two finals). A level-1 Sponsor Board pays $240 a match |
| Industrial Strapping Tape | About half the injury weeks of the one player wearing it |
| Nan's Scarf | 50 Snags. The cheapest outreach day costs 20 |

### Growth

Stage 1's report shows drills can more than double a squad's growth (101 XP points
a season against up to 258 from drills), and its one-season playtest is not yet on
[#547](https://github.com/ch-leon/nrl-sim/issues/547). So nothing in the first set
raises an XP or drill gain (decision 4). The board's first draft had two that did,
"Lucky boots" (XP a little faster) and "Kicking boots" (kicking drills give more).
Both are held back.

The Moon Boot is the one item near growth. It does not raise any gain: it lets one
injured player keep drilling at his usual rate, under his usual ceilings. For
[#547](https://github.com/ch-leon/nrl-sim/issues/547), the seed 541 progression report
(`npm run qa:progression -- --seed 541`) gives the same 25-year-old prop one
Milk Crate Max-Out attempt per week of a three-week injury. A level-3 Weights
Room funds the attempt each week. He completes **three sessions for +1.50 strength**
with the worn-in boot, versus **zero sessions and +0.00** without it. Both setups
use the same prices, ceilings and ordinary recovery.

Held back until #547 has tuned drills: any item that multiplies a drill gain or XP,
adds a fourth player to a session, cuts a drill's price, or pays Electrolytes or
Smarts.

### Not in the first set, and why

- **Morale** (the board's "Lucky mouthguard: morale never drops below a floor").
  Morale moves each player's Handling and Hoops IQ by up to 15% in a match
  ([tuning](BAK-208-tuning.md#morale-in-the-match)), so a morale item is a match item. Stage 2 left morale out for the same reason.
- **Lower injury risk** (the board's "Headgear"). Injuries are rolled inside the
  match (`injuryChance`, `src/match/league/weather.ts`). The Noggin Bucket shortens
  the injury after the match instead.
- **Anything on the salary cap.** The finance work
  ([#555](https://github.com/ch-leon/nrl-sim/issues/555)) owns the cap.

## Where gear comes from

Gear is handed out. It is never bought: not with cash, not with Snags, and never
with real money (decision 3, and [tone.md](../hub/tone.md)). There are no random
drops. Every source shows the item and its effect before the coach commits to
anything.

| Source | Gear | Built today? |
| --- | --- | --- |
| Win a played Open Cup tie | The Noggin Bucket | Yes |
| One of your players fouls out | The Quiet Mouthguard | Yes |
| One of your players scores 15 in a League match | Bright White Shoes | Yes |
| A player ruled out for three weeks | The Moon Boot | Yes |
| Win a League title | Old Bluey's Headband | Yes |
| Sign Dunks & Duds Sports | Sports Store Specials | Yes (#1014) |
| Sign Crackin' Backs Physio | Industrial Strapping Tape | Yes (#1014) |
| The Show and Tell mission comes back | Nan's Scarf | Yes (#1013) |

- A source hands its item out the next time it happens while the club does not own
  the item. Wins from before gear existed do not count, and nothing is back-paid.
- A source whose item is already owned pays what it pays today and nothing more.
- Five of the eight come from things already in the game, so gear can be built and
  played before Stage 3 lands (decision 8). The two sponsor items followed in
  #1014, and Nan's Scarf in #1013. No item in the Kit bag says "Not yet" any more.
- **The two sponsors (#1014).** The last sit-down, or a Long Lunch that finishes the
  bar, signs the sponsor and puts its item in the kit bag in the same save. The
  sponsor's row on Office ▸ Sponsors shows the item and its effect from the start,
  and the confirm for the step that signs shows them again. The item needs no sign
  space: if the board goes, or comes back smaller, the sponsor stops paying and
  its perk stops, and the club keeps the item and its wearer keeps it on.
  Crackin' Backs Physio hands the tape over on top of its ice-bath perk.
- **Nan's Scarf can't be earned on demand.** A mission turns up; it is not a menu
  (Stage 3a, decision 5). The scarf comes back with the first Show and Tell that
  returns while the club doesn't own it. A mission called home early brings
  nothing, the scarf included. Gear adds no trigger of its own: what makes Show
  and Tell turn up is Stage 2's to decide. If the playtest shows the scarf is too
  rare, Stage 2's free `awayBus` milestone can post the offer
  (`postMissionOffer`). A Show and Tell that came back before #1013 brought
  nothing; the next one back brings the scarf (#1013, built).
- The Moon Boot and Stage 3a's Bush Bus share a trigger, a player ruled out for
  three weeks. The Noggin Bucket can shorten a match injury before that check.
- The Open Cup entry and the League entry preview show
  the item and effect while it is on offer. A title invitation also names the
  Headband when that title earned it.
- [#954](https://github.com/ch-leon/nrl-sim/issues/954) (a guaranteed unlock for
  each title, on hold) may want the Headband as one of its unlocks. If #954 is
  built first, the title source moves there.

`grantGear(state, gearId, source)` in `src/systems/gear.ts` is the only way gear
enters a career. It returns the career with the item in the kit bag, or the career
unchanged and `alreadyOwned`. It runs inside the change that settles its source, so
the item and the result it came from are in the same save. Settling the same result
twice hands out nothing twice, because owning the item is the receipt.

## Wearing gear

- **One item a player** (decision 2), and one wearer an item.
- **Who can wear.** Any signed squad player who is with the club, fit or not, banned
  or not. Not an Academy junior waiting to be signed.
- **Swapping is free** (decision 5). Between matches the coach can put an item on,
  take it off, or move it to another player as often as he likes. This is D27's
  point: when a star rests, his gear can go to whoever replaces him. Moving an
  item between two wearers exchanges their gear. Giving out an item from the
  kit bag returns the new wearer's old item to the bag.
- **Wearing in.** An item put on this week starts working once the next League week
  has settled with it still on. Taking it off is immediate. Without this, an item
  that fires at one moment (a drill, an injury) would be passed around the whole
  squad and become a chore. A sample line: "New shoes. Give him a week before you
  expect miracles." Wear-in reads the club loop’s last settled slot, so
  choosing a league for next season alone does not wear an item in.
- **Away.** A player away at a camp, contest or mission keeps his gear on, and it
  can't be changed until he is back. Nan's Scarf pays only while he is at the club.
- **When a player leaves** (decision 6). Sold, released, out of contract or retired:
  his item goes back in the kit bag, unworn, with a News line ("Davo left his
  Noggin Bucket on the peg."). The club never loses gear.
- **No wear and tear.** Gear does not break, run out or expire at season's end.
- **Rivals** have no gear.

### Preview and confirm

Built the way Stage 1's drill action is. `previewGear` is the one calculation: the
item, the player, what he wears now, what moves where, and when it starts working.
`confirmGear` recomputes it against the live career and applies nothing if anything
changed, returning the new preview. It refuses under the same holds as a drill (a
settling slot, a parked match, a failed or unsaved settlement:
`drillHeldProblem`). The change is saved through the active slot before it is
installed. A failed save changes nothing.

## What gear does

`wornGear(state, playerId)` is the one read model: the item a player wears and
whether it is worn in. Every effect goes through it. Each effect sits in the club
code that already owns that rule; none is in `src/match`.

| Gear | Where it applies |
| --- | --- |
| The Noggin Bucket | `applyMatchInjuries` (`src/systems/matchday.ts`), when the match's injuries are written to the squad |
| The Quiet Mouthguard | `reviewSuspension` (`src/systems/suspension.ts`), the one place a ban's length is decided |
| The Moon Boot | `drillBlock` (`src/systems/drills.ts`, called by `drillCandidates`): the wearer is not refused as `injured` |
| Industrial Strapping Tape | `applyInjuries` (`src/systems/training.ts`), with the Physio Centre and Medical Bay |
| Bright White Shoes | After a home League match settles, from the wearer's points in that match's box score. Writes reputation +1 (30 supporters) |
| Sports Store Specials | After a League match settles, as a "Shoe deal" line in that match's income (`src/systems/matchIncome.ts`) |
| Old Bluey's Headband | `ageAndRetirePlayers` (`src/systems/aging.ts`). A worn-in headband keeps a squad player aged 34 to 37 on only when his retirement roll would have ended his career. The roll is still drawn so the season's dice stay in step. The coach gets a notice when the headband keeps a player on. At 38 he retires and the headband returns to the kit bag |
| Nan's Scarf | Stage 2's `weeklyClubIncome`, as its own line beside buildings and supporters |

- An effect that pays after a match (Bright White Shoes, the shoe deal) is paid in the
  change that settles the slot, once. A held or parked match pays when it settles. A
  retried save pays nothing extra. This is Stage 1's payout rule.
- When an effect fires, the coach is told what it did: "The Noggin Bucket took the
  worst of it. Davo's out two weeks, not three."
- The Bright White Shoes' two-a-season count is saved (Save section). At 3,300 supporters it
  pays nothing.

## Reaching the match

**16 December 2026. Leon withdrew decision 7.** [Specials](specials.md) is the way in:
an item lends its wearer a trait, so the match reads the trait and still reads no gear.
The kit-bag budget below ("less than one level of a coach call") no longer applies;
strong gear is wanted and is toned down only if a match stops being a contest. What is
below still describes Stage 4 as built, and "one item at a time, through the lab"
still holds.

**Built 18 December 2026 (#1583).** The first lent trait is Kev's Last Pair (Marksman II, from
Kev's Specialist Session, a Stage 3a mission). The two match effects #945 sketched for it were
not built. Details: [Specials](specials.md), Gear lends a trait. What follows is Stage 4 as it was
before: it is still true of the nine items it lists.

Stage 4 adds no match rule, no match input and no dice (decision 7). The team sheet
for a given squad is the same with gear on or off, and nothing under `src/match`
reads gear. #1008 tests both and compares seeded match results on those sheets.

Gear still changes who is fit, banned or drilled, as drills, Ice baths and the
Physio Centre do. That changes later matches through the squad, not through the
engine.

An effect may reach the match later, because shoes that lend a shot are the gear
people will want. Not in Stage 4, and only this way:

- One item at a time, each its own issue and PR, signed off in the match lab like
  any [BAK-208](BAK-208-match-rules-and-skills.md) mechanic.
- No new dice. An item may move a target or a threshold on a roll that already
  exists. #945's two effects are written this way: up to 2 m on an infield clearing
  kick from inside the wearer's own 20, and 3 percentage points on the first step of
  a carry.
- Every number is a named knob in `src/match/league/tuning.ts` with a row in the
  [tuning reference](BAK-208-tuning.md).
- Measured with the balance harness (`balance/README.md`): the same squads with and
  without the item over many seeds, reporting how often the effect fired, what it
  changed, and the shift in scoring and win rate.
- Rivals have no gear, so every match item is pure advantage to the coach. Agree a
  budget for the whole kit bag before the first one ships. Starting point: a full
  kit bag moves win rate by less than one level of a coach call does.
- First candidate: Kev's Last Pair, earned from a Kev's specialist session mission. Built in #1583 as a lent trait (see above), not as #945's two effects.

## Save section

Stage 4 adds one part to `GameState.clubLoop`.

| Key | Holds |
| --- | --- |
| `gear.owned` | The items the club owns, in the order they arrived. Each has its catalogue id, the season and calendar count (`elapsedIntervals`) it arrived, and the source that handed it out (`{ gearId, season, elapsedIntervals, source }`) |
| `gear.worn` | Keyed by gear id. For each worn item: the wearer's player id, and the season and calendar count when he put it on, for wearing in (`{ playerId, season, elapsedIntervals }`). The League calendar count carries across seasons. The season identifies the slot alongside that count |
| `gear.season` | The season, and for that season how many times the Bright White Shoes have paid (`{ season, whiteBootsPaid }`). A count from an earlier season reads as none |

Built in [#1006](https://github.com/ch-leon/nrl-sim/issues/1006) as save v57:
`GEAR`, `GearId` and `GearSource` in `src/data/gear.ts`, `GearState` and
`openGear` in `src/core/state.ts`, and `grantGear` in `src/systems/gear.ts`. The
source ids are `openCupTie`, `foulOut`, `bigScore`, `longInjury`,
`leagueTitle`, `sportsStoreSponsor`, `physioClinicSponsor` and `showAndTell`.

### Version and migration

Save v57 introduced the kit bag in #1006. The wearing rules and the first four effects
use those same fields.
Save v60 adds the Boot deal to the match income receipt when it pays. Earlier
receipts load as they were paid. The Bright White Shoes use the existing kit bag count.
The five rewards write the existing gear ownership receipts, so #1012 uses v60.

- A new career starts with an empty kit bag.
- An older save gets an empty kit bag. Wins and injuries from before do not count.
- From #1014, a career that has already signed a gear sponsor finds that item
  waiting in the kit bag, with a News line. A signed sponsor is a standing fact, not
  a past event. As built, this is not a save migration and the save version does
  not change: when a career is opened from the title screen,
  `handOverSignedSponsorGear` (`src/systems/sponsors.ts`) hands over the item of
  any signed gear sponsor whose item the club doesn't own, and posts the usual
  "Mick put … in the kit bag" line. Owning the item is the receipt, so it happens
  once; the item is saved with the career's next save. A Show and Tell that returned before #1013 is a past event and hands
  out nothing; the next one does.
- Save validation refuses an unknown gear id or source, an item owned twice, a worn
  item that is not owned, a wearer who is not a signed squad player, two items on
  one player, a calendar count that is negative, fractional or later than the
  career's calendar, and a Bright White Shoes count outside 0 to 2 or for the wrong season.
  Load, import and export use the same checks. A wearer is a squad player who is
  neither an Academy junior waiting to be signed nor departed. Calendar counts are
  checked against their own season, as Stage 3a's are: one from this season can be
  no later than the calendar, and none can be from a later season. A Bright White Shoes
  count from an earlier season is allowed (it reads as none), so nothing has to
  reset it at the rollover; a later season is the wrong one. Any known source may
  hand out any item, so a Card Week gear card can use the same kit bag.
- Nothing is saved on the player. A player's gear is read from the kit bag, so
  rival sheets, free agents and transfers never carry it.

## On screen

- **Squad ▸ ⋯ ▸ Kit bag.** Listed with Drills and Stage 3a's Missions, with a count
  ("Kit bag 3 of 9"). The screen (`src/ui/screens/kitBag.ts`) shows all nine
  items, including Gold Laces for the Top of the Ladder Shield. Each owned item shows
  its picture, what it does and who wears it. One the club
  doesn't own is a grey outline with how to get it ("One of your players
  fouls out of a League match"). The catalogue shows each effect and source, including for items the club
  hasn’t earned. Nan's Scarf said "Not yet" until #1013; nothing does now. The two sponsor items name
  their sponsor ("Sign Dunks & Duds Sports", "Sign Crackin' Backs Physio").
- **Giving gear out.** Pick an item, then a player. The confirm shows what he wears
  now, what moves where, and "Works from next week". Cancel changes nothing.
- **The player card** has a gear line, with the item, its effect, and CHANGE. An
  item still wearing in says so.
- **Squad and Lineup** show a small gear icon by a wearer's name.
- **Pictures.** Each item ID selects a 48 px drawing for the Kit bag and player
  page, and a 16 px badge for short rows and prize lines. Locked cards use the
  outline of the same drawing. [Icon source](../../src/art/gearIcons.ts) · [#1427](https://github.com/ch-leon/nrl-sim/issues/1427)
- **When gear arrives.** A toast and a News line with the item, its effect and
  Mick. "Kit bag's heavier, coach. Bright White Shoes. Give them to someone who can back
  it up."
- **The Guide.** The Squad page gains gear: one item a player, free to swap, a week
  to wear in, and where each comes from.
- **Phone.** iPhone Safari in landscape, at normal and large text, as the Drills
  screen is checked.
- **Not in Stage 4:** gear drawn on the player in a match. The art can do it later;
  it is a picture change, not a rule.

Copy follows [tone.md](../hub/tone.md). Samples, for the voice only:

- The Quiet Mouthguard: "Can't mouth off at a referee with this in. Tested."
- The Moon Boot: "The hospital said he could keep it. He's very proud."
- Old Bluey's Headband: "Smells like 1987. Whoever wears it goes around again."
- Nan's Scarf: "Hand-knitted. Wrong colours. Nobody's game to say."

## Hooks

What Stage 4 needs from the stages being planned in other sessions.

**Stage 2 ([spec](club-loop-stage-2.md)).**

- `supporterMilestoneReached(state, id)`, already in its spec. No first-set item
  hangs on a milestone; `gotASong` leads to gear through Dunks & Duds Sports,
  and `wholeTown` stays open for a later item.
- `weeklyClubIncome` can take a named extra line (Nan's Scarf). Built in #1013 as
  the `scarfSnags` line, from `scarfSnags` in `src/systems/gear.ts` (through `wornGear`). It is
  read when the week pays, on the career as that week settled: a wearer injured in
  that week's match, or away that week at a camp, contest or mission (the week he
  comes back included), earns nothing for it. Like every item, the scarf pays
  only once it has worn in. The Supporters screen's "Each week" line names it
  while it pays.
- One helper that changes reputation and writes the "+30 supporters" line, so White
  Shoes read like every other source.

**Stage 3a missions ([spec](club-loop-stage-3a.md), built in #1005).** Its spec already leaves the hook: a
returned mission's receipt in `clubLoop.missions.log`, with the mission and who
went. Stage 4 uses it as written and asks for nothing new.

- `settleMissions` returns a mission in the change that settles the slot. #1013 calls
  `grantGear` in that same change, for a Show and Tell that came back and was not
  called home.
- The scarf is recorded on the club's own side, in `gear.owned[].source`, not on the
  mission receipt. Since #1005 a receipt holds one `reward` of one kind and the
  save check (`saveValidation.ts`) accepts only the kinds Stage 3a lists, so #1013
  does not touch the missions save. The receipt still says what it brought:
  `missionGearBrought` reads the kit bag for an item from that mission that
  arrived in the slot the receipt came back in, so the Missions screen's receipt
  line ends "and Nan's Scarf", and the return's News line adds "Somebody's nan sent
  him home with a scarf. Hand-knitted. Wrong colours. Nobody's game to say." The
  kit bag's own toast and News line ("Mick put Nan's Scarf in the kit bag. …")
  follow, as for every item.
- #1013 adds one line to the Show and Tell preview: the scarf and what it does, while
  the club doesn't own it. After that the preview shows the supporters alone. The
  preview carries it as `gear` on the supporters reward, so a confirm whose scarf
  went to the kit bag in between asks again.
- A player away on a mission keeps his gear on, and it can't be changed until he is
  back. Stage 3a already keeps an away player out of drills.
- Only one of the club's best five can go on a mission, so the wearer of the boot
  deal or Bright White Shoes may be the one who goes. He pays nothing for a match he
  misses.

**Stage 3b sponsors ([spec](club-loop-stage-3b-sponsors.md), built in #1014).**

- A stable id for each sponsor, and one question gear can ask: is this sponsor
  signed? Stage 3b's ids are `dunksAndDuds` and `crackinBacks`, and the question
  is `sponsorSigned`.
- A sponsor can name a gear id: `gear` on its row of `SPONSORS`
  (`src/data/sponsors.ts`), beside its perk. The sponsor's row shows the item and
  its effect before the coach signs, and so does the confirm for the step that
  signs (`signs.gear` on the sit-down preview).
- Signing calls `grantGear` in the same change as the signing: a sit-down
  (`applySitDown`) and The Long Lunch (`addSponsorSteps`) both sign through one
  helper in `src/systems/sponsors.ts`, which hands the item over.
- If a deal ends, the club keeps the item. Stage 3b's sponsors stay until the
  coach takes the sign down (its decision 4, changed by #1062), so "ends" means a
  sign that has lost its space on the board or been taken down: the cash and the
  perk stop, and the item stays. Signing the sponsor again hands over nothing more.
- The catalogue board has the sports store "stocking" shoes and headgear. In this
  spec it hands over one pair on signing. A shop, even one that takes Snags, is
  decision 3.

**Both.** Gear enters a career only through `grantGear`. Use the ids in `GEAR`; do
not write `clubLoop.gear` directly.

## Not in Stage 4

- Gear that changes a match, and gear drawn on players in a match.
- Gear that speeds growth, and any tuning of drills or XP
  ([#547](https://github.com/ch-leon/nrl-sim/issues/547)).
- A gear shop, random drops, upgrades, sets, wear and tear, and selling gear.
- A second slot.
- Card Week careers, and the cross-career library in #945.
- Rivals wearing gear.
