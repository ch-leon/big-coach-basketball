# AI persona career playtesters (#534)

> **Basketball, 24 December 2026.** Card Week is gone, so `--card-week` and the Card Week sections below no
> longer apply. The coaches pick a match day of ten and "best nine" now means best five. The two gate careers
> are `casual-weekly` and `min-maxer`. The numbers below are the rugby league game's; the basketball
> baseline is `src/qa/personas/baseline.json`.

Measure difficulty, progression, economy and save health through the existing soak
harness. This is QA tooling, with no changes to game balance or save format.
Exactly four starter configs ship: **min-maxer**, **casual-weekly**, **careless**,
**newcomer**. Leon's 10 November 2026 decision makes the long matrix **on demand
only**. There is no nightly job, workflow change or automatic issue filing.

## Smoke (PR use)

```bash
npm run soak:personas:smoke
# Included automatically in the existing unit-test command:
npx vitest run
```

`tests/qa/personas.test.ts` checks all four policy shapes and mistake-rate ranges,
real training/facilities/recruitment/staff/attack-coach/playbook/tactics decisions,
AU deterministic smoke (min-maxer, Normal, seeds 7919/15838, four weeks, repeated),
UK determinism, idle/managed compatibility, save validation/repairs/refusals,
current SAVE_VERSION, partial-season/failed-load boundaries, card expected value,
outlier flags and warning-only baseline
comparison. The focused file takes about 12 seconds on the build environment;
it does not play the long matrix.

To inspect machine and human output for a tiny run:

```bash
npm run soak -- --personas min-maxer --difficulties normal --seeds 2 --weeks 4 --seasons 1 --json work/persona-smoke.json --report work/persona-smoke.md
```

## Full matrix (manual only)

The named default starts fresh League careers with Card Week off. Use
`--card-week` to include cards. The default writes `work/league-personas.json`
and `work/league-personas.md`: League observations, not a Classic baseline
comparison. For a short League check, pass `--seasons 1 --seeds 1 --weeks 4`.

```bash
npm run soak:personas -- --seasons 5 --seeds 20 --jobs 4
```

Use the explicit Classic command for the historical matrix and its reports:

```bash
npm run soak:personas:classic -- --seasons 5 --seeds 20 --jobs 4 --json work/personas.json --report work/personas.md
# Split the same ordered case set across machines; repeat for each i in 1..4:
npm run soak:personas:classic -- --seasons 5 --seeds 20 --shard 1/4 --jobs 4 --json work/personas-1.json --report work/personas-1.md
# Same four personas × easy/normal/hard for the prepared UK pack:
npm run soak:personas:classic -- --pack uk --seasons 5 --seeds 20 --jobs 4 --json work/personas-uk.json --report work/personas-uk.md
```

Persona matches use `fullMatch()`: two halves of `rules.halfMinutes` (2.5), five
minutes of match clock. Field length is the process's frozen `FIELD_LENGTH`.
Headless Node reads it from the worker name; with no suffix it is the default 60m
(80m from 7 Dec 2026, 100m before). `NRL_SOAK_FIELD=100` (or 80) sets that name to
`match-skip--field-100` before the field module loads. `runMatch` has no
field-length argument. The report states the values the process actually used.

These are 240 careers per pack before sharding (20 seeds × four personas × three
difficulties), up to five seasons each, stopping when sacked. Seeds are `i * 7919`
for `i=1..--seeds`, as on soak. `--jobs` partitions cases across processes and
restores case order; `--shard i/n` selects unchanged cases before jobs. They can
be expensive and are **not a merge gate**. Do not run `npm run balance` for this
feature. Bare `npm run soak` still runs Classic idle/managed cases. The CLI no
longer schedules old-save cases; the save corpus and boundary tests cover them.
Persona matrices contain only selected persona careers. Direct `runSoak` callers
can still combine personas with `fromSave`/`fromVersion` and `liveRivals`.

`--personas all` discovers configs; `--personas min-maxer,newcomer` selects ids.
Without `--difficulties`, each config's defaults apply. The matrix npm script
explicitly selects all three difficulties. Classic output paths default to
`work/personas.json` and `work/personas.md`; choose distinct files for each shard.
Each Classic invocation writes JSON with raw per-run observations, per-run summaries,
rollups and comparison warnings, plus a Markdown report. Reports from partial
shards describe that shard's observations, not an unrun full matrix.

## Classic rules and measurements

Configs under `src/qa/personas/configs/` specify every decision domain, reserves,
default difficulties and mistake rates (3%, 20%, 60%, 15%). Discovery is automatic:
adding a later persona is a new config file using existing policy primitives,
not another `if (persona.id)` code branch. This build adds no extra personas.
Policies use a private seeded RNG for slips/inaction and random choices. Only
real game actions advance the game's RNG. There are no LLM or API calls.

Weekly and match-prep hooks call real game operations, using the soak manager's
existing build placement helper and weekly budget calculation. Min-maxer uses
weakest-stat training on the best nine, reserve-limited improvements/renewals,
training buildings (they raise the XP rate), the Scout Office, the Coach's Office,
the Academy and a grandstand when the hill is sold out, counter-table tactics with
squad fit breaking ties, and executable coach-family plays ranked by current fit,
failure odds and contact bonuses. It spends every banked stat point on the
highest-weighted shown stat for that position (Offload King also leans on strength
and handling) and lets the match AI call for its side. Event utility is a
transparent estimate of visible effects, including probabilities and modifier
duration. Casual stays shallow, builds only the first cheap training facility,
renews stars, signs for shortages, hires Welfare late, and spends points with the
game's spend-by-focus rule. Careless buys stars without wage reserves, trains
randomly, chooses mismatches and may release a depth player; each week it either
spends that player's points on random shown stats or leaves them unspent.
Facilities are neglected (there is no upkeep toggle). Newcomer keeps defaults,
first-button cards and Balanced training, skipping decisions through inaction;
it signs only below the playable minimum, never opens coach/playbook menus, and
spends half of each player's banked points. Potential is visible on every player.
There is no scout-fog concealment; the Scout Office changes the free-agent pool
and the signing fee.

Persona weeks use `advanceWeekAsTapped`, the existing headless tapped-week driver,
so actual kickoff sheets and results are observable. Rivals keep the normal cheap
round model unless `--live-rivals` is requested. As with a real tapped week,
Assistant Coach break changes apply only to fast-forwarded matches, not this path.
The old idle/managed fast-forward path is retained.

- **Wins:** regular wins/games, finals wins/games and finals-appearance share of
  completed seasons. Trials are retained separately and excluded from win rates.
  Forfeits count as losses; the strategy tables exclude them. Draws count as zero
  wins in win rates and half a win in outlier win share.
- **Progression:** elapsed weeks, including trials, for the best-nine mean to first
  reach 70/80/90 (0 if already there). This includes recruitment and is not an
  individual training curve. Null means unreached/censored; rollups show both the
  reached mean and reached/censored counts.
- **Money:** weekly cash series, transaction-level minimum cash, completed-season
  closing cash and P&L using the existing finance lines (gate, sponsor, grant,
  prize, wages, upkeep, overhead, events, transfers, contracts, facilities, other).
  The #595 salary and cap quotes are not the live cash loop. Partial and sacked seasons
  remain visible and marked incomplete; completed-season averages exclude them.
  A week ending below zero counts as a debt week. Broke is defined once, under Broke.
- **Diary:** one row per played week, per career: what the persona did (focus,
  points spent and on which stats, signings, releases, facilities, staff, events,
  tactics, set plays, whether the AI called), the result, end cash and the week's
  income and spend by finance line, XP from training and matches, level-ups,
  stars gained, and squad overall. CSV files hold the lowest seed and the average
  across seeds for each persona and difficulty. The Markdown report prints both
  as compact weekly tables.
- **Progression detail:** total XP, level and stars per player at each season
  rollover; weeks for an opening-squad player to gain a star or reach their
  potential stars; how many of the squad are at their stat ceiling at the end of
  seasons 1, 3 and 5. Balance flags (warnings only) mark cash that looks too easy
  or too hard, a weekly climb above $5,000, ceilings in season 1, and a star
  curve that is under 8 weeks or reaches fewer than a quarter of opening players.
  The hard-money flag is an average completed season ending below zero, or a
  solvency sacking in at least a quarter of careers.
- **Broke:** the career received a bankruptcy warning (the balance went below zero;
  a forced sale is counted on that same warning) or was sacked with a missed
  solvency objective. A debt week is separate: a week that ended below zero, which
  is what raises the warning. Counts and the career-level rate are separate.
- **Board:** each season that reaches a board review records the judged objectives
  (the words, the kind when the review was observed, and whether it was met) and
  whether that season sacked the club. The Markdown report names every missed
  objective for a sacking. A premiership season that is also a sacking is called
  out on its own line.
- **Outliers:** attack × opposing defence and each taken play's win share versus
  games without that cell. Flag ≥15 percentage points difference only with at
  least 10 games in both groups. Tables show sample sizes and null comparisons.
  These are observational, affected by strength, persona, difficulty and plays
  selected together. They do not establish causality or justify an automatic retune.
  Kickoff plans are recorded; in-match rival switches are not attributed to new cells.
- **Saves:** initial loaded inputs record validation outcomes; every season serialises then uses the production import parser,
  migrations (when needed), `saveValidation` and `loadState`, continuing the loaded
  career. Repairs include field-level details; failed loads are counted. Existing
  soak reload-equality and `checkState` checks remain active.
- **Stability:** crashes/thrown ticks, invariant failures and non-finite number
  counts. The raw `problems` list remains the soak's hard-error exit condition.

## Classic baselines (warnings only)

`src/qa/personas/baseline.json` contains measured AU season-one endpoints for all
four personas and three difficulties, seed 7919. Reproduce it with:

```bash
npm run soak:personas:classic -- --seasons 1 --seeds 1 --jobs 3 --json work/baseline-check.json --report work/baseline-check.md
```

A longer run compares its matching first-season endpoints too. Config contents,
seed, difficulty, pack, live-rivals mode, synthetic save version and endpoint must match; unrelated packs, changed configs,
or a four-week smoke never silently compare to a full season. Arbitrary loaded
saves are excluded from fresh-career baseline comparison. Reports state the
number of matching endpoints; no coverage produces an explicit warning.

To record a broader local baseline, then compare another run against it:

```bash
npm run soak:personas:classic -- --seasons 5 --seeds 20 --jobs 4 --write-baseline work/persona-baseline.json --json work/reference.json --report work/reference.md
npm run soak:personas:classic -- --seasons 5 --seeds 20 --jobs 4 --baseline work/persona-baseline.json --json work/candidate.json --report work/candidate.md
```

Baseline warnings cover regular win rate falling more than 10 percentage points,
minimum/end cash falling over 25% (at least $10,000), new broke careers, more
crashes/invariants/unloadable saves or repairs, and previously reached progression
thresholds delayed over four weeks or no longer reached. No warning fails CI.
Only real soak problems retain its existing nonzero exit. Do not refresh a
checked baseline to conceal a regression; inspect the report and leave balance
retunes to follow-up work. This baseline is measurement evidence, not a target
for how strong each persona should be.


## Normal League and Card Week (#857)

Use `soak:personas:classic` for the previous default behaviour, including
`--baseline`, `--write-baseline` and `--diary`. For a matched League
comparison use both of these commands with the same seeds, packs and difficulties:

```bash
npm run soak -- --personas all --career-mode league --pack au --difficulties normal --seasons 1 --seeds 1 --jobs 2 --json work/league-off.json
npm run soak -- --personas all --card-week --pack au --difficulties normal --seasons 1 --seeds 1 --jobs 2 --json work/league-on.json
```

Both arms use the same normal slot, initial division, calendar and ordinary
persona decisions. Annual choices retain the starting division to avoid comparing
different grades after promotion, unless `--climb` is given (see **Spending diary
and climbing**). Each season starts and ends with a production
slot save/import that must reload without repairs. These commands have their own
JSON and Markdown outputs; Classic baselines and diary options do not apply.

- Bots resolve opening picks (one keep), match picks (two) and Decrees (one),
  using real pick and hand actions, skipping refused choices and passing only
  when no suitable action can be taken. Decrees take effect on selection. The
  min-maxer ranks visible player improvements, useful recovery, liquidity,
  suitable traits, set plays and staff. Casual and newcomer prefer the first
  available card. Careless evaluates visible value on a good roll and shuffles
  on a slip. All slips use the existing persona mistake rates on a separate
  seeded stream, so more card choices do not reshuffle the ordinary policy.
- Before a match, min-maxer benches tired starters above 40, casual above 60,
  newcomer above 80, and careless never rests anyone. A starter rests only
  when there is a fit, fresher replacement; the bot can miss a change at its
  usual mistake rate. If a legal fatigue recovery card can help a starter
  above 60, it is played; a legal injury repair is used on the longest injury.
  A card not immediately useful can be held. A full hand can be cleared to
  leave room for the next pick.
- Both arms try Skills Camp using the same preferred order; Card Week skips
  anyone above that persona's rest threshold. They do not enter Open Cup or
  the individual challenge editions in this baseline, so this is not evidence
  about a calendar with all optional events switched on.
- Saved fixture IDs pair kick-off and full-time observations; trials, League
  rounds, League finals, other tournaments and forfeits remain separate.
  Forfeits count in the saved League record, but never in the kick-off fatigue
  denominator. Starter fatigue is measured after passive recovery, at the real
  kick-off. Injuries are in-game own-player match injuries; hurt player-weeks
  count squad members still injured after weekly treatment, not the sum of
  estimated absence at the time the injuries happened. Cash at round 7 is after
  that League fixture settles, not calendar week 7. Round-7 cash is null if
  the career did not reach it.
- The season row reports League wins/draws/losses, ladder, strikes, board
  patience, injuries, hurt player-weeks, bonus entries, cards kept and played
  by kind, recoveries, and distinct card IDs first reaching level III. Raw
  rows include the calendar week and regular League rounds already completed
  at each level III transition, to distinguish mid-season from a late upgrade.
  Partial and sacked careers are visibly separate endpoints. The report does
  not change any tuning or claim balance from a one-seed smoke run.

### Spending diary and climbing (#1769)

Every League run records what the coach bought each week and, when a week passed
with no building, signing or staff hire, why. The JSON has one row a week per season
(`seasons[].spending`: cash before and after, `bought`, `skipped`) and the report has a
Spending table. The diary only observes: no decision reads it and it rolls no dice.

- `cannot afford` is a price above the cash in hand. `saving` is one the club could
  pay, but not without breaking the coach's own reserve. `over the cap` is the salary
  cap. `locked`, `no room` and `hill not full` are buildings that cannot go up yet.
  `missed` is the coach's mistake rate. `never buys` is the coach's character.
- `--climb` enters the highest league the club has opened each season. Without it a
  career replays its first league every season, which is what the matched Card Week
  comparison above needs. **Use `--climb` for any question about Championship or
  Premier**, or about the economy across a whole career.
- The nightly Standard and Card Week careers climb. `scripts/check-league-soak.mjs`
  fails a career that signs nobody or builds nothing over its two seasons.

- Each week gives one reason a kind. A cash reason wins over `locked`, `no room` and `hill not full`,
  which show only when nothing else was left to buy. `waits for match day` is a coach who
  only has an attack coach left to hire, which happens in match preparation.
- Card costs are added up card by card, so cash another card pays in is not netted off.

Coach rules changed on 23 December 2026, so min-maxer results from before then do not
compare with later ones. Casual can differ too, because it hires Welfare sooner (last
rule below): 2 of 4 two-season careers did. Careless and newcomer play as before:

- A building that is locked, has no room or is waiting for a full hill no longer stops
  the coach trying the next one on its list.
- Min-maxer builds one of everything on its list before it upgrades, then upgrades the
  lowest level first. It used to take the first building to level 3 before moving on.
- Buildings and upgrades cost what the Build screen shows (`buildPrice`, with Bolts &
  All's discount) and go through the game's own upgrade.
- Min-maxer signs the player who lifts its best nine most, each man rated in his slot, by at
  least 2 rating points in total. Short of numbers with nobody better to buy, it takes
  the cheapest cover. If it cannot fill a match-day 13 it shops for players first, and
  builds with what is left. It therefore builds a Scout Office, and reaches the Bush Bus,
  about a season later than it did.
- Min-maxer keeps $15,000 back from buildings, plays and staff, and $10,000 from signings
  (they were $40,000 and $50,000 on a $60,000 start, which left it with 10 to 14 men).
  Card Week player cards have their own line, $30,000: at $10,000 they took all the cash.
- Staff hires are weighed on the appointment fee, the only charge a hire makes, not on
  a season of the old weekly wage.

Casual still builds one Training Paddock and saves the rest. That is its character, so
its closing cash is not evidence that the economy pays too much.

### Spending strategies (#1783)

Five coaches in `src/qa/personas/strategies.ts` answer "does one way of spending win?". Each is
the Min-maxer with its cash reserves and salary cap buying changed, and all five also run drills
and may build a Sponsor Board (basketball, #102): recruitment first,
development first, cap upgrade first, conservative (keeps $100,000) and a balanced control
that spends straight away. They are not part of `--personas all` or the Classic baseline.

```bash
npm run soak -- --personas strategies --career-mode league --climb --pack au --difficulties normal --seasons 3 --seeds 2 --jobs 4 --json work/strategies.json --report work/strategies.md
npm run soak -- --personas strategies --career-mode league --climb --difficulties normal --seasons 5 --seeds 30 --jobs 4 --json work/strategies.json   # the full check, about two hours on four cores
```

Add `--quick-rivals` to scout a change about four times quicker: rival-v-rival games use quick scores,
as the game's own "Play out rival matches" setting allows. Publish from a run without it.

- `capUpgrade` lets a coach buy the cap upgrade through the game's own purchase. `first` holds
  its price back from signings and buildings while one is on sale; `spare` buys only from cash
  above the reserve. Coaches without it never buy one, as before.
- `coverReserve` is a lower reserve for a club that cannot fill a match-day 13, so no strategy
  forfeits just to protect its savings.
- Any League run with two or more coaches gets a "Coaches compared" table. With two or more
  seeds it also gets paired gaps: each coach against the average of the others on the same
  seeds, with a 95% range. A seed where any career hit a problem is left out and counted.

Basketball result, 25 December 2026: [money for a squad of 12](../status/2026-12-basketball-money.md).
Rugby league result, 23 December 2026: [keeping a large balance led every average, with no clear winner on
titles](../status/2026-12-spending-strategies.md).

### Optional bonus-event cohorts (#858 preparation)

Leave the ordinary Skills Camp-only comparison unchanged. To test a busier
calendar, add the **same** opt-in flag to **both** matched commands:

```bash
npm run soak -- --personas all --career-mode league --bonus-events cup-showground --pack au --difficulties normal --seasons 1 --seeds 2 --jobs 4 --json work/bonus-au-off.json
npm run soak -- --personas all --card-week --bonus-events cup-showground --pack au --difficulties normal --seasons 1 --seeds 2 --jobs 4 --json work/bonus-au-on.json
```

- `cup` accepts the real Open Cup offer at the first playable week of a season.
  Subsequent ties are earned by actual results; a knockout, forfeit or bye is
  not an extra played tie. `cup-showground` adds the first Showground
  individual challenge, not the invitation-only edition.
- At the last registration week, the Showground bot prefers a fit selected
  starter and then the strongest fit alternative. It reviews the production
  eligibility and cover first, then skips candidates above the persona's fatigue
  line. Those skipped players are recorded independently from rejected roster
  requests. At departure the bot withdraws a booked player above its line
  rather than fabricating a late substitution; otherwise it uses the normal
  start and finish commands. Production eligibility failures at departure are
  recorded separately. A completed event is verified after the actual return.
- Output additionally records entry week, played Cup ties, participant choices
  and refusals, fatigue at departure decision and after return, and the real
  match-day bench IDs. The season bonus-event count includes a completed
  Skills Camp, a completed Showground, and each Cup tie actually played.
  Don't pool these optional cohorts with the ordinary matched baseline or
  assume that offering an event means the club qualified or could field a player.
- Cup advancement and challenge awards depend on actual play. Cards can improve
  squad strength and extend the Cup run; report that exposure change, not just
  aggregate fatigue. Sampling a few Normal seeds verifies the policy path, not
  a conclusion about game balance or tuning across all difficulties.

#### Observe fatigue and card progression without changing decisions

Add `--observe-fatigue` to either League arm for raw JSON instrumentation.
The bots still choose recovery and rest from **stored fatigue before advancing**
using their existing thresholds; they do not use the new forecast as policy
input. For each interval, data shows the same production weekly recovery rule
applied to the current booked side before offers, after offers, before and after
rotation, and immediately before advancing. Starter and bench roles are recorded
separately. Fatigue for the real side is joined to the final projection by
unique saved fixture ID and player ID. A fixture not yet scheduled when the
button is pressed (such as an unmaterialised Cup draw) is identified as such.
Late formation or availability changes can change roles without changing a
player's correctly projected fatigue. Nonplaying intervals are not evidence of
a match start or an avoided exposure.

Successful fatigue wipe, ice baths and injury repair are logged separately
with each affected player's exact before/after injury, stored fatigue and
projected kickoff fatigue. The coarse before/after-offer snapshots also include
recruits and other card actions and cannot be used to attribute fatigue changes
to a single card. The raw record separately dates each card ID's first level
III in the hand and its first actual level III activation, retaining the
existing combined first-seen stat. Bench/lineup, cards, seeds and results are
otherwise unchanged. Do not read "number of actual tired starters" alone as the
number who would have started tired without recovery or team selection.
