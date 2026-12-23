# Club loop — Stage 1

Stage 1 of the club loop, approved by Leon on 1 December 2026 (work item PP-21). The
wider design is recorded by [#958](https://github.com/ch-leon/nrl-sim/issues/958).
Buildings make a currency each week, and the coach spends it on training drills
between matches. Stage 1 ships in three issues, built in order:

| Issue | Adds | Section |
| --- | --- | --- |
| [#963](https://github.com/ch-leon/nrl-sim/issues/963) | Saved balances and weekly production | Save section, Production (below) |
| [#964](https://github.com/ch-leon/nrl-sim/issues/964) | Drill rules and the drill action | Drills (below) |
| [#965](https://github.com/ch-leon/nrl-sim/issues/965) | Payout at slot settlement, the Drills screen, removing the shared XP bonus | Payout, On screen, XP bonus (below) |

The loop runs in League careers with Card Week off (`clubLoopOn` in
`src/systems/clubLoop.ts`). Card Week careers, roguelite ones included, keep the
old XP bonus and see none of it. The numbers are playtest defaults;
[#547](https://github.com/ch-leon/nrl-sim/issues/547) owns tuning.

## Save section

`GameState.clubLoop` (`ClubLoopState` in `src/core/state.ts`) belongs to the career.
Later stages add their own parts to it.

| Key | Holds |
| --- | --- |
| `electrolytes` | Whole-number balance, 0 or more |
| `smarts` | Whole-number balance, 0 or more |
| `snags` | Whole-number balance, 0 or more. Saved in Stage 1, but nothing pays it until Stage 2 |
| `lastPaidSlot` | `{ season, elapsedIntervals }`: the last League slot already paid. `elapsedIntervals` is `competitions.calendar.elapsedIntervals` at that slot |

A slot is paid once. Payout (#965) pays a slot only when the career's season and
calendar counter are past `lastPaidSlot`, and moves the marker in the same change.

### Version and migration

Save version 53 (`CLUB_LOOP_SAVE_VERSION`, `src/core/saveVersions.ts`). Version 51
is the roguelite opening (#955). Version 52 is taken by open pull request #956, so
the step goes straight from 51 to 53. Whichever of the two lands second re-points
its migration step at the version before it.

- A new career starts at zero with `lastPaidSlot` at season 1, slot 0
  (`openClubLoop`).
- The v51 → v53 step starts every balance at zero and marks the career's current
  slot as paid: its season, and its calendar's `elapsedIntervals` (0 when the career
  has no calendar yet). So an old career is never paid for slots it settled before
  the club loop existed.
- Save validation (`src/core/saveValidation.ts`) refuses a v53 save without the
  section, a balance that is negative, fractional or not a number, an unknown key,
  and a marker in a later season than the career. A save older than v53 that
  already holds `clubLoop` is refused as coming from a later format. Load, import
  and export all go through the same checks.

## Production

Each building makes one currency each week. The amounts sit on `FacilityDef.production`
in `src/data/facility.ts`. From 12 December 2026 each upgrade adds one unit a week.
Protein uses the save key `electrolytes` and Electrolytes uses `smarts`.

| Building | Makes | Level 1 | Level 2 | Level 3 |
| --- | --- | ---: | ---: | ---: |
| Training Paddock | Protein | 4 | 5 | 6 |
| Weights Room | Protein | 4 | 5 | 6 |
| Team Gym | Protein | 5 | 6 | 7 |
| Video Room | Electrolytes | 4 | 5 | 6 |
| Coach's Office | Electrolytes | 4 | 5 | 6 |
| Academy | Electrolytes | 5 | 6 | 7 |
| Scout Office | Electrolytes | 3 | 4 | 5 |
| Canteen | Snags | 4 | 5 | 6 |
| Grandstand | Snags | 5 | 6 | 7 |
| Sponsor Board | Snags | 3 | 4 | 5 |

The Physio Centre and Medical Bay make nothing.

`weeklyProduction(facilities, snags = SNAGS_PAY)` is the one read model that slot
settlement and the screens both use. It returns the weekly amount of each currency:

- Each building type counts once, at its best placed level. Extra copies add nothing.
- Different building types that make the same currency add together.
- No buildings make nothing.
- `SNAGS_PAY` is `false` in Stage 1, so Snags read zero. Their rates stay in the
  table for Stage 2.

## Drills

A drill spends currency to lift one stat for up to three players. The catalogue is
`DRILLS` in `src/data/drills.ts`; the rules are in `src/systems/drills.ts` and the
action that saves a session is `src/systems/drillCommit.ts`. The Drills screen
(#965, On screen below) is the way in.

| Unlocked by | Drill | Local session cost | Each chosen player gets |
| --- | --- | --- | --- |
| Training Paddock | Chase the Ute | 8 Protein | Speed +0.50 |
| Training Paddock | Hot Potato | 4 Protein and 4 Electrolytes | Handling +0.50 |
| Weights Room | Milk Crate Max-Out | 8 Protein | Strength +0.50 |
| Team Gym | The Stairwell of Regret | 8 Protein | Stamina +0.50 |
| Video Room | Pause It There, Gaz | 8 Electrolytes | Footy IQ +0.50 |
| Coach's Office | Punt It Past the Bins | 8 Electrolytes | Kicking +0.50 |
| Physio Centre | Ice baths | 8 Protein | Back from injury one week sooner |

The playing league sets the price. Multiply each currency by 1.25 in the
Championship or 1.5 in Premier and round each up. An 8 becomes 10 or 12.
Hot Potato costs 5 or 6 of each currency. Apply the same rule to sponsor
prices. Dazza's 6 Protein becomes 8 or 9 and the Ice baths perk goes from
4 to 5 or 6. The crossed-out price is the full price in that league.
Reports without a club use Local prices.

- A drill unlocks while any copy of its building is placed, at any level, and locks
  again when the last copy goes. Price and effect are the same at every level. The
  Academy and Scout Office unlock no drill (`drillsFor`).
- A session is one drill and one to three different squad players, for one price
  whatever the number of players.

### Who can train

A stat drill takes a player who is fit (`injuredWeeks` 0), with the club (not away
at a Skills Camp or contest, `awayPlayerIds`), and has room under his ceiling on the
drill's stat, which must be one of the four shown for his position. A match
suspension does not stop training. `drillCandidates` gives every squad player the
reason he can't be picked, or none:

| Reason | When |
| --- | --- |
| `away` | Away from the club |
| `injured` | Injured (stat drills) |
| `not-shown` | The stat isn't one of his four |
| `at-ceiling` | No room left on the stat |
| `not-injured` | Ice baths, and he is fit |

### The gain

`drillGain`: base gain × `ageMod` × the smaller of 1 and (room ÷ 8), rounded to
hundredths, at least 0.01 where there is room, and never past the ceiling. Room is
the ceiling less the current stat.

| Player | Gain from +0.50 |
| --- | ---: |
| 20, eight or more points of room | +0.75 |
| 25, eight or more points of room | +0.50 |
| 25, four points of room | +0.25 |
| 29, eight or more points of room | +0.30 |
| 33, eight or more points of room | +0.13 |

Ice baths take injured players who are with the club and take one week off each
one's injury, down to zero. Age and ceilings play no part.

Drills roll no dice, award no XP or level points, and stay out of the match engine,
so no seed's match changes. A level point and a drill fill the same room under a
ceiling; #547 decides whether a player drilled to all four ceilings, who then banks
level points he can't spend, needs a fix.

### Preview and confirm

- `previewDrill` is the one calculation. It refuses an unknown or locked drill, a
  selection that isn't one to three different squad players, any player who can't
  train (naming each, with the reason), and too little of either currency. A
  preview lists each player's stat (or injury weeks) before and after, the gain, the
  price and the balance left.
- `captureDrillPreview` previews the live career. `confirmDrill` recomputes the
  preview from the live career; if the squad, balance, buildings or gains changed,
  or the preview came from another slot, it returns the new preview (`changed`)
  and applies nothing. A second confirm of a spent preview gets the new one.
- Confirm refuses while a slot is settling (a held week or a League interval in
  progress), while a parked match owns the career, and while a failed settlement or
  an unsaved settled match is waiting (`drillHeldProblem`).
- The debit and the squad changes go into one candidate career, saved through the
  active slot (`saveIfChanged`, verified) before it is installed. A failed save, or
  a refused selection, spends nothing and changes nothing.
- There is no limit on drills a week while this is tested.

### Progression report

`npm run qa:progression` adds four drill setups to the #541 report (whose matrix is
unchanged): no drills, one level-1 Training Paddock, and every building that makes a
currency at level 1 and at level 3. Each plays the matchday 13 (the nine starters and
four interchange players on bench XP, all 25 at the start) over the same three
seasons, with XP and no building bonus, as #965 leaves League careers. Each slot pays
its currency, then the coach runs sessions until no affordable drill adds anything,
each time picking the drill whose three best-placed players gain most.

Seed 541, season 1:

| Setup | Weekly Protein / Electrolytes | Sessions | Drill points (full rate) | XP points |
| --- | ---: | ---: | ---: | ---: |
| No drills | 0 / 0 | 0 | 0 | 104 |
| One level-1 Paddock | 4 / 0 | 12 | 18.00 (18) | 104 |
| Every producing building, level 1 | 13 / 16 | 90 | 135.00 (135) | 104 |
| Every producing building, level 3 | 19 / 24 | 134 | 200.34 (201) | 104 |

Full rate is sessions × three players × 0.50, giving 18, 135 and 201 points.
By season 3 at level 3 the squad has used most of its room. Drills add 55 points
and XP adds 109.

## Payout (#965)

`payClubLoopSlot` (`src/systems/clubLoop.ts`) pays one week of `weeklyProduction`
for the slot that has just settled. `finishLeagueInterval` (`src/core/time.ts`) calls
it on the settled career before it moves the week on or closes the season
(`closeLeagueSeason`), so the balance and the marker are in the same state change,
and the same save, as the slot.

- **Every slot.** Trials, rest weeks and byes pay like match weeks: every League slot
  goes through `finishLeagueInterval`. Fast-forward settles slots the same way.
- **The marker.** The slot paid is `{ season, elapsedIntervals }` with
  `elapsedIntervals` as it is once the slot has settled (one more than before it). A
  slot pays only when it comes after `lastPaidSlot` (a later season, or a later count
  in the same season), and the marker moves to it.
- **No double pay.** A held or parked match pays when its slot settles and not
  before. A blocked advance settles nothing. A failed settlement never reaches the
  payout. A settled slot whose save failed is retried as the same bytes
  (`retryPendingLeagueSave`), not settled again. A reload goes back to the saved
  slot, with its balance and marker, and settles that slot once.
- **No back-pay.** A payout is one week however far behind the marker is.
- **Buildings.** The payout reads the buildings placed when the slot settles. A
  building placed or upgraded between slots changes the next payout, never one
  already paid.
- **The final slot** pays before `closeLeagueSeason`, so the closed season carries
  its last week's pay and its marker at the season's `endingInterval`. Nothing
  settles while the next season's choice waits. The new season's first slot is past
  that marker (`elapsedIntervals` carries on across seasons) and pays as usual.
- **Snags** stay unpaid: `SNAGS_PAY` is still `false`.

## On screen (#965)

- **Squad ▸ ⋯ ▸ Drills.** The Squad header's ⋯ (pitch and list) lists Drills with
  the two balances. Protein and Electrolytes each show their label and a pixel icon,
  drawn in code (`src/ui/clubLoop.ts`): an energy drink can and a light bulb. Snags
  never show in Stage 1.
- **The Drills screen** (`src/ui/screens/drills.ts`) has the bank in its header,
  the seven drills on the left, and the squad for the drill picked on the right.
  - A drill shows its effect and its price. A locked one says which building it
    needs; one the bank can't pay says what it is short ("Need 4 more Electrolytes").
  - Each player who can train shows his stat before and after to one decimal and
    the gain (Ice baths: injury weeks). A player whose session takes him to his
    ceiling is marked "ceiling". A player who can't be picked says why
    (`drillBlockText`: away, injured, not one of his four stats, at his ceiling, not
    injured). A fourth pick is refused.
  - CLEAR and RUN DRILL sit in the header, as other sheets' controls do; the bar
    under it shows the session price and the balance left. (The week's toasts land
    at the bottom of a sheet, where a button would lose its tap to them; the lists
    there scroll clear of a toast.) RUN DRILL is off, with the reason in the bar,
    until the drill is unlocked and affordable, one to three players are picked, and
    no settling slot, parked match or unsaved settlement holds the career
    (`drillHeldProblem`).
  - The player list previews each gain and the bar shows the price and balance
    left. RUN DRILL captures the live preview and calls `confirmDrill` in the
    same tap. A refused or failed drill shows its reason in the bar. On success,
    each drill plays its selected players’ 3.3-second scene before the gains
    appear. Skip and reduced motion show the gains immediately. With reduced
    motion the results include a still chosen for that drill. The extra time is
    for the reactions after each effort. The drill commits once before playback.
- **Build and the facility card.** In a club loop career a Build tile says what the
  building makes a week and the drills it unlocks, in brief so four tiles still show
  whole on a phone on its side ("4 Protein a week · Chase the Ute, Hot Potato").
  The facility card has the long form ("Makes 4 Protein a week. Unlocks Chase
  the Ute (Speed) and Hot Potato (Handling)"), with the week's production as the big
  figure, now and at the next level. No XP bonus is shown. Card Week careers read as
  before.
- **The Guide.** In a club loop career the Squad page's training line and the
  Grounds page describe drills and each building's production and drills, in place
  of the buildings' training. The Grounds page's other building lines keep what
  those buildings still do and drop the stats they trained (the Coach's Office's
  IQ, handling and kicking; the Physio Centre's stamina; the Academy's handling,
  kicking and IQ). Card Week careers read as before.
- **WebKit.** `npm run e2e:webkit -- --drills-only` (CI shard `screens`) starts a
  Local career, builds a Paddock, plays two slots, and at 667×375 and 844×390, at
  Normal and Large text, checks the costs, gains and reasons read whole, picking
  players spends nothing, one tap runs a three-player session, and a reload keeps it.

## XP bonus (#965)

`xpBonusFacilities(state)` (`src/systems/training.ts`) is the buildings whose shared
XP bonus a career's XP uses: none in a club loop career, every placed building in a
Card Week or Classic career. Weekly XP (`applyTraining`) and match XP
(`systems/matchday.ts`) both take it, so a Card Week career earns exactly what it did
for the same players, buildings and results. Base XP, age, traits, injury effects,
veteran decline and the level-point rules are unchanged. `facilityXpMultiplier`,
`PROGRESSION.FACILITY_XP_BONUS` and `FACILITY_XP_CAP` stay for Card Week. The XP
checks in the QA harnesses (`src/qa/playerAssignments.ts`,
`src/qa/individualChallengeCareers.ts`, `src/qa/personas/metrics.ts`) expect the same
rule.

On the #541 report (seed 541), a 25-year-old starter's three-season gain is the
"no buildings" column in a club loop career, against the "each XP-producing building
at level 3" column before; drills now make up the difference (Progression report,
above). The matrix itself is unchanged: it passes its buildings to the XP code
explicitly.


## Camp week

In Squad, choose Camp week to see the price and remaining Protein before
confirming. Local costs 120 Protein, Championship 180 and Premier 240. The club
can start two camps each season and only one can be active. The header shows
how many matches remain.

The whole squad, including interchange, gains 3 speed, strength and stamina
for the club’s next two played League or finals matches. Trials, Cup ties,
byes, forfeits and cancellations do not count. The gain applies to the match
sheet after Card Week player bonuses and is capped at STAT_MAX. Saved player
stats stay unchanged.

Use the values in `src/data/economySinks.ts`. Protein uses `electrolytes`.
Save v65 adds `clubLoop.camp` with the purchase season, number used and start
slot. Older saves start unused. Count settled club receipts after that slot,
including across a season boundary. A new season refreshes the allowance.
Imports claiming an older format must not contain camp or sponsor renewal fields;
reject them before migration without changing the current career or its save.
