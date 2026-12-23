# Balance experiments

Play the live match sim headless over many seeds and count what happens, with
the knobs set however an experiment wants. One match is one seed, and one seed is
luck; twenty matches a row is a measurement. Use this to check balance after a
change, and to try lots of tweaks without touching the code, then decide later
from the reports.

- **Knobs**: every tunable number has a name, e.g. `wrestle.gripBase`, listed in
  `docs/specs/BAK-208-tuning.md`. `npm run balance -- --list` prints all of them
  with their current values.
- **Plans** (`balance/plans/*.json`) list scenarios (who plays whom) and variants
  (which knobs to change). The runner plays every variant on every scenario.
- **Runs** land in `balance/runs/<date>-<plan>/` (git-ignored on main) and are kept
  on the **`balance-log`** branch, whose `INDEX.md` lists every run.
- **Agents**: the `balance-experiments` skill (`.claude/skills/balance-experiments/`)
  is the procedure for writing scenarios and running plans. Ad-hoc plans go in
  `balance/plans/experiments/` (git-ignored; each run keeps a copy of its plan).

## Running one (step by step)

These are the exact commands. They need nothing but `npm ci`.

1. Check the plan: `npm run balance -- --check --plan balance/plans/<plan>.json`.
   It prints how many cells (variants × scenarios) will run, or names each problem
   (a misspelt knob, an unknown preset) without running anything.
2. Run it: `npm run balance -- --plan balance/plans/<plan>.json --jobs 4`.
   `--jobs` is how many CPU cores to use (`nproc` tells you). It prints a line per
   finished cell with the time left. A 20-seed cell of whole matches takes about
   15 s on one core.
3. If it stops (timeout, crash, closed session), carry on where it left off:
   `npm run balance -- --resume balance/runs/<that run's folder> --jobs 4`.
   Finished cells are never run twice. A cell that throws is named, and a run with
   any cell unplayed exits 1 and lists them; its report covers only the finished cells.
4. Read `balance/runs/<run>/report.md`. To compare with an earlier run of the same
   plan, add `--previous <earlier run folder>` to step 2.
5. Keep it: `scripts/balance-log.sh publish balance/runs/<run>`. That copies the run
   to the `balance-log` branch, adds it to `INDEX.md` and pushes. It needs push
   access to the repository.
6. Report back: the run folder name, the plan, the commit (from the report's first
   line), and the report's tables as they are. Don't round or reinterpret the
   numbers; the `*` marks already say which changes are beyond luck.

Other options: `--seeds N` overrides the plan (more seeds, less luck); `--minutes M`
plays an M-minute stretch instead of whole matches; `--out <dir>` puts the run
somewhere else.

A season measure the harness can't give (each rival style's record against its
strength gap, and at a level rating) is the soak's: `npm run soak -- --live-rivals
--seasons 3 --seeds 20 --difficulties normal --jobs 4`. `--tune knob=value`
(repeatable, the same names as here) soaks a candidate value before its default
moves (#322).

## Writing a plan

```json
{
  "name": "grip and legs",
  "description": "What question this run answers.",
  "seeds": 20,
  "base": { "live.burst": 1.15 },
  "scenarios": [
    { "name": "even 60 v 60", "home": { "rating": 60 }, "away": { "rating": 60 } },
    { "name": "stamina 30 v 80", "home": { "rating": 60, "stats": { "stamina": 30 } }, "away": { "rating": 60, "stats": { "stamina": 80 } } },
    { "name": "reapers v wolves", "home": { "club": "rival-reapers", "traits": "gen" }, "away": { "club": "rival-wolves" } },
    { "name": "last 8 min", "home": { "rating": 60 }, "away": { "rating": 60 }, "legs": "late", "minutes": 8 }
  ],
  "variants": [
    { "name": "rush commits two", "tuning": { "presets.defence.rush.commit": 2 } }
  ],
  "sweep": {
    "wrestle.gripBase": [1.1, 1.2, 1.3, 1.4],
    "fatigue.runCost": [0.00012, 0.00015, 0.00018]
  }
}
```

- **seeds**: matches per cell. 20 is a fair measurement; 40+ for rare events (late
  busts, strips, intercepts). Each seed is a **whole match**: two 7:00 halves,
  half-time (legs part-restored), the siren and full time, won on points. **minutes**
  (optional) plays one stretch of that many minutes from a kick-off instead, with no
  half-time; its counts are scaled to 14 minutes.
- **Sides**: either a flat squad (`rating` for every stat, `stats` to override some)
  or a league `club`'s generated roster. `tactics` takes `attack` (grind, balanced,
  expansive, kick-chase, all-out) and `defence` (slide, rush, compressed). `traits`:
  `none` (flat squads' default), `gen` (clubs' default), `stars`. `bench` is how many
  interchange players (0–4, default 4; a flat squad's bench has its stats) and
  `rotation` how hard the coach uses them: `off`, `standard` (default), `heavy`.
- **One starter's weekly fatigue** (#854): set a side's `weeklyFatigue` to
  `{"position":"prop","points":100,"injuryRisk":100,"compareWith":"fresh prop"}`.
  The game sheet rules set the first starter at that position's energy and risk.
  The base `injuryRisk` override is optional. The report counts matches in the
  written orientation in which he is injured. Set `compareWith` to a scenario
  with the same sides and seeds, at zero fatigue, for a paired difference.
- **Morale**: `"morale": 30` puts every man on that side at that morale (1–100; 50, neutral,
  unless given), as the player's match-day sheet carries it. It moves his Handling and Footy IQ
  by `morale.swing`. Squad-built sides are neutral too unless you ask. `balance/plans/morale.json`
  measures what it is worth.
- **Exact style-fit fixtures** (#465): `"fit": { "expansive": 1.5, "slide": 0.5 }`
  overrides only those cached starting-sheet fits in the headless harness. Values
  must be finite and within 0–1.5; omitted styles keep their derived fit. Playing
  stats stay unchanged, the fixture follows its written side when swapped, and
  break-time plan changes select the corresponding cached fit. This is for
  isolating counter/own-fit effects, not a live-game or saved-sheet override.
- **Squads as the game builds them** (N12.2): `"squad": "player"` is a new game's squad
  (one star, a first-grader and a depth man a position; `difficulty` sets its start
  rating) through its opening lineup, and `"squad": "rival"` a rival club's generated
  squad of strength `rating` through its coach's auto-pick, both through the game's own
  sheet builder as `matchday.ts` builds the player's match. A new pair every seed, the
  same pair either way round; a rival with no `rating` is level with the other side's
  best nine. `traits`, `tactics`, `bench` and `rotation` override what the squad gets.
  `results*.jsonl` carries each squad's best nine (`nine`) and the home side's signed
  margin (`homeMargin`). `"rivalOf": "hard"` on a side plays it as the rival of a player
  on that difficulty: with the difficulty's edge after the spread
  (`difficulty.hard.rivalEdge`), as the game gives it. `balance/plans/difficulty.json`
  and `level-rating.json` use them. `"style": "expansive"` (any attack) on a rival
  squad draws, each seed, rival squads until one's nine reads as that attack
  under the style thresholds (tuning §28), so a style's own squads can be played
  against a level rival (#322; `expansive-speed.json`).
- **Scenario extras**: `legs` (`fresh`, `late`, `spent` or 0..1), its own `minutes`
  (a stretch instead of a whole match, e.g. the last 8 minutes on tired legs) and
  `weather` (`clear`, `rain` or `wind`; clear unless given) and `calls`, coach calls each side
  makes whenever it may (`{ "home": [{ "call": "shift-left", "tackle": 2 }] }`, #73; `fresh-legs`,
  #367, is made whenever it is on offer and `tackle` means nothing to it; `{ "call": "special",
  "special": "posts-charge" }` calls a special for the first man who can run it (`flat-chat` for
  Flat chat, #1581; `big-one` for The big one and `line-him-up` for Line him up, #1582, the
  first from tackle 4 and the second while defending, for their next set), and a side with a special
  rule holds its specials for those calls as a watched coach's side does, #1580), and
  `plans`, changes of plan at the breaks, each made once at the first break it names
  (`[{ "side": "home", "at": "half-time", "tactics": { "attack": "expansive" } }]`; `at` is
  `half-time`, `try` (the first try) or `conceded` (the first try against that side), N11),
  and `breakRule` (`["home"]`, `["away"]` or both): those sides, as written, change plan
  at the breaks by the default rule (N13.5, `breaks.*`). With `bothWays` the named side
  stays the written one, so `away` is the opponent of a tracked home preset.
- **A scenario's own matches** (`seeds`): that row plays this many matches instead of
  the plan's. `--seeds` still replaces the plan's count and leaves a row's own count
  alone, so a preset matrix stays at the size it was signed off at. With `track`
  (`home` or `away`) the report adds a **Side win** column for that side, to a tenth of a percent. `bothWays`
  also plays each seed with the sides swapped and pools the tracked side's wins
  (its `seeds` is per orientation, so the column is over twice that); it needs
  `track`. Counts, Home win and the legs stay the matchup as written, so a style
  still reads on the side that has it.
- **base**: overrides under every variant, baseline included.
- **variants**: hand-written sets of overrides. A `baseline` with no overrides is
  always run first so every row has something to compare with.
- **sweep**: every combination of the listed values becomes a variant (4 × 3 = 12
  above); crossed with `variants` when both are given. Include the current value if
  you want it as a sweep point.
- An attack preset can be given a field its table leaves out:
  `presets.attack.balanced.base.pass`, `presets.attack.grind.zones.redZone.offload`,
  `presets.attack.expansive.base.kickBias.bomb`.

`balanceFixture.wingerSpeed` adds the given points (default 0) to the first
starting winger on the written home sheet, up to the stat maximum. It follows
that winger when `bothWays` swaps ends, and uses the game's one-match sheet
adjustment. Set the knob to 0 in `base` and track the home side to report
the winger's tries and line breaks and his team's win rate against the control.

Every match plays BIFF (#329) as a career's matchday does: the occasional rule
with a fresh record each match, the fight settled the way a skip settles it.
`scuffle.on` set to 0 in `base` or a variant plays without fights, as the match lab
does. Runs before this change played without fights, so their penalties, sin bins
and scuffles are not comparable with later runs.

Sizing: cells = variants × scenarios; one core plays a whole match in about 0.75 s,
so time ≈ cells × seeds × 0.75 seconds, divided by the jobs (a stretch of M minutes
costs about M/24 of that). A 13-variant sweep on 2 scenarios at 20 seeds is about
6–7 minutes on one core, 2 on four; 100 variants on 6 scenarios is about 2½ hours on
one core, 40–50 minutes on four. There is no limit; resume makes long runs safe.

## Reading a report

One table per scenario, one row per variant. Counts are per match (a stretch is
scaled to 14 minutes), both sides together, so they read against the §7 targets: **✓** inside, **↑** above,
**↓** below. In brackets, the change from the baseline row; a **\*** means the change
is bigger than luck explains (more than two standard errors, only judged with 8+
matches a row). No star means it may be noise: run more seeds before deciding.
**Home win** is the share of matches the home side scored more tries in; **Wrestle s**
the average wrestle; **Legs end** each side's average energy at the last 3-minute
mark. **sinBins** is men sent to the bin a match, **shortMin** the minutes of clock one
side was alone a man short and **binSwing** the points the full side scored minus the
short side's over them (so binSwing / shortMin × 5 is the swing per five-minute bin). **heldUp** is
carriers held up over the line a match (#652) and **heldUpMatches** the share of matches (%) with at
least one, a share like completion (not scaled for a stretch). Every other number (strips, intercepts, quick play-the-balls, wrestles held by
1/2/3 men, legs at every mark, standard errors) is in `results*.jsonl`.

**Goal-line stands (#657)** records raw qualifying fresh set starts within the opposition
20, passages reaching at least three such starts in a row, matches with a stand and how
each passage ended. A passage reaching four sets still counts once. A held-up ball ends
the stand while preserving the tackle count. `clock` means the stand was still live when
the period ended. An unfinished passage means the harness reached its tick limit. Counts
use the matchup as written and are left unscaled for shorter or longer scenarios. The
`goalLine` field in `results*.jsonl` is absent in older runs and when the mechanic is off.

**Clean breaks** use the match viewer's definition at the moment of the break.
An unbeaten defender within 16 m makes it a half break. Set
`"matchSamples": true` in the plan to keep the raw clean breaks, line breaks,
tries and points per seed and orientation in `results*.jsonl`. The samples also
record how often the fullback was the nearby unbeaten cover (`fullbackClose`),
whether he was first to engage the runner after a line break (`fullbackFirst`),
and how often the same carrier gained another 10 m downfield before an
engagement or the end of his carry (`clearRun10`). The extra report table
combines both orientations. It shows the mean absolute final margin and the
share within six points with a minute left. Raw samples include the signed
home margin, offloads and score progression metrics. Try origins still use
the written orientation.

Run `balance/plans/carrier-cover.json` to compare the previous movement settings with projected
running lines at four early fullback settings. `balance/plans/carrier-presets.json`
checks the revision 37 defaults against those settings in six flat preset matchups.
Both plans keep ball-watching on at 0.35 and use the normal contact rules.

## Watchability (#648)

Under each scenario's table the report has a second one, for whether the matches
were worth watching. It is read off the events the sim already emits and the ball's
position and holder; nothing in the sim changes, so every seed plays the same match
with or without it. The columns (`src/match/balance/watch.ts`), in `results*.jsonl`
as a `watch` field after `ms` (older results lack it and are read as not measured,
never as zero: the table is left out, or a dash shown for that row):

- **Quick taps (#658)**: the separate tap table pools actual penalty-mark and 20 m
  taps by restart type in the written orientation. It shows the quick share and
  compares average net forward metres and clean line breaks on the first play.
  Measure from the restart mark to the last place its side held the ball, through
  passes and offloads, until the first completed tackle, kick, loss, stoppage or
  score, capped at eight seconds. The sample size is shown beside each gain. The
  same counts and total metres are in `watch.taps`. A tap after a kick for touch or
  a 40/20 is outside the comparison.
- **Lead changes**: a side taking the lead from the side that last held it. 0-0 to
  the first score is not one; level and then ahead again by the same side is not
  one. A stretch's count is scaled to 14 minutes like the other counts.
- **Within 6, 1 min out %**: matches where the points were within 6 (inclusive) when
  the last minute began (the match clock at full time, 14:00, less 60 s; a stretch's
  own end).
- **Decided last min %**: matches won by a side that was not in front when the last
  minute began, so the points that won it came in the last minute. Anything scored
  from then on counts (a conversion taken after the siren, golden point). A draw is
  decided by nobody.
- **Winner's biggest deficit**: the most points the eventual winner ever trailed by,
  0 if it never trailed or the match was drawn. Mean over matches.
- **Try kick / set play / offload / break 20 m+ / drive <5 m / other %**: how each
  try came about, as a share of tries. Rules, first that fits wins:
  1. **kick**: the scoring side's own `bomb`, `grubber`, `chip` or `cross-field`
     kick within 12 s (240 ticks) before the try, with no tackle, stoppage or loss
     of the ball by the kicking side in between. The other side regathering ends it;
     the kicker's own regather, scramble or the defender spilling it does not. A
     `long` kick is territory and is not an origin.
  2. **set play**: a `set-play` event by the scoring side within 3 s (`plays.scriptTicks`)
     before the try, with no tackle, `play-breaks-down` or stoppage since: the play
     the coach called was still running. Only sides with `plays` in their sheet have
     any.
  3. **offload**: an `offload` by the scoring side earlier in the same play (no
     tackle or stoppage since).
  4. **break 20 m+**: a `line-break` by the scoring side in the same play (none of
     the above, no tackle since) and the try scored 20 m or more further up the
     pitch than where the break was made. A break nearer the line is not counted
     here (the break happens near the line most of the time: tries after any break
     are roughly a quarter of all tries, after one of 20 m or more far fewer).
  5. **drive <5 m**: the scoring side's last tackle (its play-the-ball) was within
     5 m of the line it scored at, and nothing has stopped play since (a penalty
     tap, kick or turnover would).
  6. **other**: everything else (a long run from further out, a return off the
     other side's kick, a try off a penalty tap or a scrum-style restart, a kick
     the rules above do not own).
  Known limits: the sim emits no event for a pass, a carry, or where a set started,
  so "kick-chase" and "second-phase" tries cannot be told apart from "other", and a
  drive is judged by where the play-the-ball was, not by the carrier being driven
  back. Telling them apart would need a `pass` event (or a count of passes in the
  play) and a start-of-set marker; the harness does not change the sim to get them.
- **Last tackle kick / run / pass %**: the play on the final tackle of a set (the
  play that begins with the last-tackle flag up, after the dummy-half's heel): a
  **kick** when its side kicks (any kick, or a field-goal attempt) before the play
  ends; else a **pass** when more than one man holds the ball in the play (counting
  the dummy-half only if he runs it himself, so his heel to the first receiver is
  not a pass; an offload or cut-out is); else a **run**, including a dart.
- **1st receiver same man % / 1st receiver slots** (#649): the first receiver is the
  first man of the attacking side, other than the one who had the ball at the ruck, to
  hold it in the play after a play-the-ball (a dart, a tackle or a turnover before
  anyone else has it counts nobody; the pass to the kicker on the last tackle counts).
  **Same man %** is the chance that two first passes on the same tackle of a set, by
  the same side in the same match, found the same slot: Σ n(n−1) / Σ N(N−1) over
  slots and tackles, which small samples do not inflate the way the most-used man's
  share would (a match with no such pair reads 0). **Slots** is how many slots took a
  first pass, a side's mean. Neither is scaled for a stretch. Results from before
  #649 show a dash.
- **Eligible dart % / Fresh marker dart % / Tired marker dart %** (#656): the
  share of the dummy-half's eligible dart decisions that chose a dart, pooled
  across both sides of the matchup as written, with standard errors estimated
  over matches. An eligible
  decision has a legal receiver and takes the discretionary dart roll.
  Fresh has mean marker tiredness zero, and tired has mean marker tiredness
  at least 0.5 (fresh, tired, and spent legs contribute 0, 0.5, and 1).
  `watch.markerDarts` in the JSONL also records counts for intermediate and
  unavailable markers, with directed dart rolls in the unavailable group.
- **Early line breaks / Late line breaks** (#656): mean line breaks per
  match in the first and last three minutes of each regulation half. If the half is under six
  minutes, the windows are each half of it. Breaks after the siren while play
  continues count as late. Window counts use actual breaks in a stretch.
- **2nd-last kicks / Set start m to go** (#650): kicks in play (a `kick` event) made
  while the set is on its second-last tackle, a match (a count, scaled for a stretch);
  and the metres to go, to the line the side with the ball attacks, at the first
  play-the-ball after the ball changes hands (a kick caught, a handover, a turnover,
  a kick-off taken by the other side), the match's mean (100 is a side's own line, so
  lower is better field position for whoever won the ball). Results from before #650
  show a dash.

- **Long return m / Bomb return m** (#660): signed metres gained towards the
  opposition line from a direct open-play catch to the first tackle, score,
  stoppage or loss of possession, including any support pass completed in that
  play. A kick away ends a return at the last held ball position. The sample
  excludes kick-offs, drop-outs, deliberate touch and 40/20 kicks, loose-ball
  pickups and the kicking side's regathers. The report pools the receiving
  sides' returns, with standard errors estimated over matches. Return counts
  by kick type are in `watch.kickReturns` in the JSONL.

Origins and last-tackle plays are shares of the tries or last tackles in the row;
the `*` marks use a standard error that treats each try (or last tackle) as an
independent draw, the most such a share can claim. The percentages and the per-match
counts behind them (`watch.origins`, `watch.lastTackles`, in the same scale as the
other counts) are in `results*.jsonl`.

## Always on

`.github/workflows/balance.yml` runs `standard.json` on every push to `main` that
touches the match code or a plan, compares it with the previous standard run, shows
the report on the run's summary page and publishes it to `balance-log`. Run any plan
from the Actions tab (**Balance → Run workflow**, plan path and optional seeds); jobs
can run for up to about 5½ hours.

## Strategy counter baselines (#458)

- `counters-matrix.json`: all five current attacks (including **Grind**, whose
  later rename is outside this task), each on Slide, against Balanced on Slide,
  Rush and Compressed. Flat 60 squads, 200 seeds both ways (400 matches/cell).
  Re-run with `--seeds 500` for 1,000 matches/cell.
- `counters-fit.json`: the same matrix control, all five attacks with fast backs
  (backs speed 80), strong pack (pack strength 80), or smart opposing D (opponent
  footyIQ 75); fast-backs Expansive and every strong-pack attack also face Rush
  and Compressed. Flat 62/65 against 60 yardsticks each use 500 seeds both ways,
  regardless of `--seeds`. Other rows default to 200 seeds both ways.

`positionStats` on a side overrides stats on starters **and bench**, after `stats`.
Groups match `league/presets.ts`: `backs` = fullback/winger/centre, `halves` =
five-eighth/halfback, `pack` = hooker/prop/second-row/lock. An exact `Position`
(e.g. `"prop": { "strength": 90 }`) wins over its group. Stat values must be
finite numbers from 1 to 100. These are sheet overrides, including club and
squad-built sheets; stored players are unchanged. The existing `stats` field
keeps its flat-squad-only behavior.

`positionTraits` on a side gives traits to every man at a position or in a group,
starters **and bench**, on top of `traits` (a given trait replaces his own of the same id):
`"positionTraits": { "prop": [{ "id": "wreckingBall", "level": 2 }] }` gives every prop
Posts charge (`balance/plans/specials.json`); `"winger": [{ "id": "jets", "level": 2 }]` gives the
wingers Flat chat, `"halfback": [{ "id": "bigBoot", "level": 2 }]` The big one and
`"hooker": [{ "id": "hitman", "level": 2 }]` Line him up. Levels are 1 to 3. Where a
special fired the report adds `coachCalls`, `callsPaid`, `specials` (each firing, its card),
`specialsCameOff`.

`"report": "matrix"` opts into the compact report. Scenarios named exactly
`<attack> v <defence>` (lower-case preset ids, e.g. `grind v slide`) fill the 5 × 3
matrix; missing cells print —. Every scenario also appears in the tracked-side
and per-side tables, including squad-fit and yardstick rows. Without this flag,
the existing report is unchanged.

For `track` rows, `pointsShare` is the mean of 1 for a win, ½ for a draw and 0
for a loss. Its SE uses sample variance divided by the number of matches (zero
for a single match); `bothWays` includes both orientations. `trackedCounts` and
`opponentCounts` pool the same matches and include offloads, busts (excluding
late wrestle busts), line breaks, tries, kicks, steps, errors, points for and
against, with count SEs in JSON. Events are credited to their named side.
Stretches scale counts to 14 minutes. The legacy `counts`, Home win and legs
still describe only the written orientation, exactly as before. Thus the two
new sides sum to the legacy counts for one orientation; for bothWays they sum
to the average of the two orientations' legacy counts.

`counters-slide.json` is the Slide-column acceptance plan (#462): flat 60,
500 seeds each way (1,000 matches per cell), with Tight, own-style fit and Slide
counters enabled only as plan overrides. Targets are 53–57% for Tight/All-out,
43–47% for Expansive/Kick-chase, and Balanced within one SE of 50%. It also reports
per-side bombs, bombs won, grubbers and grubber tries from existing kick events;
these are harness counts, not new stored player stats. For a paired dormant
control, override `counters.slide.on` to 0 in an experiment copy of the plan.


`counters-rush.json` is the Rush-column acceptance plan (#463), with Tight,
own-style fit, Slide and Rush enabled only by overrides. Flat rows use 500 seeds
both ways (1,000 whole matches), except Tight: its initial 47.85% sample was
extended once with the next 500 seeds both ways, so its acceptance estimate uses
all seeds 1–1,000 (2,000 matches). Targets are Kick-chase 53–57%, All-out 43–47%,
and Tight/Expansive 48–52%. The three fit rows use task 1's 200 seeds both ways
(400 matches): pack strength 80/45 and backs speed 80. Raw chunk inputs and the
sample-variance pooling formula are preserved beside each pooled report on
`balance-log`; no seed or orientation is discarded.


`counters-compressed.json` is the task-7 full-matrix acceptance plan (#464). It
enables Tight, own-style fit, Slide, Rush and Compressed through overrides only.
Flat-60 cells use 500 seeds both ways (1,000 whole matches), except Tight v Rush
and Balanced v Rush: both retain seeds 1–1,000 in both orientations (2,000 matches).
The enabled Compressed plan uses the recorded common contact baseline
(busts -0.015, offloads -0.03); the additional Contact D-scaled middle benefit
belongs to Tight. The legacy flat profile measured Balanced v Compressed at
47.55% over 1,000 matches, so calibration controls remain separate from final
acceptance.

Compressed targets are Tight 43–47%, Expansive 53–57% and the other three 48–52%.
Sum unrounded signed swings from 50 in each row and column; each total must be
within ±3 percentage points. The report exposes per-side offloads, contact busts
and line breaks. Runs use disjoint 125-seed checkpoint blocks; pooled reports
preserve every source plan/result and the sample-variance formula. The committed
plan reruns each complete consecutive range directly. Tuned values are in §34.

`SideSpec.fit` is a **headless harness fixture** for #465: e.g.
`"home": {"rating":60,"fit":{"balanced":1.5}}`. It replaces only the named
starting-sheet style fit in `BalanceSim`, leaving playing stats and every other
fit unchanged. `"away":{"rating":60,"fit":{"slide":0.5}}` isolates the opposing
defence fit. Fixtures follow their written side when orientations swap and
remain cached when a break selects a different style. The opening positions are
reset with the existing receiver, without an RNG draw. Omitted fits replay the
live sim exactly. This field is not on `TeamSheet`, `LiveOptions` or any save;
the game cannot supply it. `fitFixtures.test.ts` guards that boundary.


### #465 switch-on acceptance (Leon, 5 Nov 2026)

The final neutral comparison is **enabled minus dormant on the same 500 seeds
in both orientations (1,000 matches)**, with signed 4–6 point win-share swings
in all eight nonzero cells. Distance from 50% does not measure that swing.
Flat preset controls versus Balanced/Slide use **42–58%** (previously 45–55%).
Full-fit counters use the exact 1.5 v 0.5 fixtures, hold Tight’s independent
rebuild on in both runs as Leon specified, hold the independent Kick-chase
preset adjustment fixed in both, and require **9 points or stronger**;
9–12 is the nominal target. The fully dormant variant also restores the legacy
Kick-chase pass weight and exposes total change. Neutral controls restore that
legacy weight too, and the guard checks all 15 against immutable dormant-main
shares; counter-off with a retuned preset is not a main baseline.

After running each committed `counters-*.json` acceptance plan, check the saved
measurements with `npx vite-node scripts/check-counters.ts -- <kind> <run-dir>`.
Kinds are `enabled`, `full-fit`, `fit-enabled`, `strong-pack`, `round-robin` and
`yardstick`. The checker rejects missing, duplicate or undersized evidence and
checks each signed counter, own-fit cap, six-offload floor and 53% plan average.
`tests/match/balance/acceptance.test.ts` guards paired swings and the revised
42–58% preset bounds. The manual acceptance workflow runs these guards.

Compare complete soak JSON with
`python3 scripts/check-counters-soak.py <main.json> <enabled.json>`: all 120
fresh careers and saves v1–20 remain included; Normal idle and managed each
must stay within three win points. Mean final money in each mode/difficulty
must remain within the baseline mean ±2 baseline standard errors, including
careers that ended early. Both six-row tables belong in the PR.

`npm run soak -- --difficulties easy,normal,hard --jobs 4 --shard i/7`
partitions the original case list across seven runners (1 ≤ i ≤ 7). It preserves
every case's seed, difficulty, mode and planned seasons, including saves v1–20.
The unsharded command is unchanged. Pool all seven JSON files and enforce the
complete 140-case guard before reporting an acceptance result; individual shards
are not a complete soak. `tests/qa/shard.test.ts` verifies exact partition coverage
and preserves case objects and their order within each shard.

### Match realism sample

Run `npm run balance -- --plan balance/plans/realism.json --jobs 3`. Repeat on the
changed engine with `--previous balance/runs/<first-run>` to print the before/after
table. When comparing to a revision without this plan, copy the plan and the
measurement files in `src/match/balance/{measure,report,watch,stats,sweep}.ts` to that checkout
first. The harness runs 500 even games and 150 each with the stronger team at home
and away. It uses the default field and match clock.

The kick, run and pass shares cover all final plays. Drop goals count as kicks.
The five `last*` kick counts exclude drop goals and early kicks. A pass requires
two different holders on the last play. Bomb left and right are flight targets
in the outer thirds of the field. `kickingPlayers` counts distinct general-play
kickers across both teams, using player keys so an interchange counts. Of the
`sidesWithTwoKicks` that kick at least twice, `multiKickerSides` counts those
using at least two players. `bothSidesShared` is the share of games where both
sides did so. Ankle taps are a subset of try-savers. `savesOrHolds`
is the fraction of games with at least one try-saver or held-up ball.

`bombDuels` and `crossFieldDuels` each count two players going up together at
take-off, including clean catches. Kick-offs are excluded. A spill or a win
for the chasing side is an outcome of a contest and is counted separately.
The goal-line table includes the number of consecutive sets needed for a stand.
Revision 33 used three and revision 34 uses two.

Run `npm run balance -- --plan balance/plans/realism-odds.json --jobs 3` to
compare sin bins, the 40/20 and forced drop-outs one at a time on fresh seeds.
Read the even sides alongside Kick-chase v Balanced and 70 v 50 with ends swapped.
The rate and points columns cover the listed home side and visitors together.
`binSwing` is the net points to the side with the extra player.
