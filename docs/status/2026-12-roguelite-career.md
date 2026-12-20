# A Roguelite career from Local to the Championship

13 December 2026 · [Expansion checks #1304](https://github.com/ch-leon/nrl-sim/issues/1304) · [Catalogue study](2026-12-roguelite-catalogue.md) · [Small phones](2026-12-roguelite-card-phones.md)

**Result.** The Cavehole Crushers lost twice in their first five League games and went on to win the Local title. Promotion kept the club, its player upgrades and its unspent cards. A separate club could use the first club's discoveries.

These were automated playthroughs in Chromium at 844 × 390 using the touch controls. The two fresh clubs started from the title, without seeding the browser's storage or forcing an offer. The coach used the game's skip controls to simulate matches. The scores describe one career. See the catalogue study for the multi-seed results. Human coaches still need to judge the choices.

## What happened

The first playthrough used the release settings at `83a1abc0e124ffedcce7f88ab9416f1daa573ff8`. New Club opened on Management. Selecting Roguelite and Local produced an eight-card pack on Normal.

| Decision or event | Observed result |
| --- | --- |
| Play the Team Gym and Scout Office blueprints, then sign Eli Cavanagh and Kye Windham | The two signings cost $16,000 each. Four opening cards remained. |
| Win the opener 15–8, go 3–2 after five League fixtures and take Lock the Gates | The opening record stayed at 3–2. The coach changed the defence from Slide to Compressed and continued the season. |
| Take the later upgrade for Kye Windham | The existing winger gained Jets II. The upgrade left his wage unchanged. |
| Finish second at 8–6 and win both finals | The Crushers beat Launceston Larrikins 16–8 in the grand final. The $40,000 title prize took cash to $232,988. |
| Check the season review | Tama Yeomans made 14 junior starts and Ollie Fonoti made 11. Academy Club unlocked and the browser recorded all eight opening discoveries, including the four unspent cards. |
| Start a second Local club | Scout Office and Pickpocket already appeared in the new pack. The other six discoveries were available. Adding a prop, Team Gym and a rare centre produced 11 opening cards. The first slot stayed byte-identical. |
| Resume the first club, renew contracts and accept promotion | Eli renewed at $18,100 and Kye at $17,800 with Jets II. The Decree expired. Season two opened in the Championship. |
| Reload in week one | The title, version 12, four unused opening cards and outstanding grand final pick survived. The five offers were Speed training, Junior Scholarship, Offload King, The Wonderkid and Ice Baths. |
| Sign Kobi Berrigan from that pick | The centre entered the starting nine on $17,200. The $12,000 fee left $220,988. The other club's save stayed byte-identical. |

## Defects found along the way

- The weekly summary could keep a spent pick. A second fresh run at local integration `ba5bf540aec049fc51eb7736a2cf1eb3505028f3` reopened a half-used pick, spent both keeps on another and passed a later offer. The summary cleared each resolved grant, including the fifth-game Fortress choice. The 3–2 record and four-card hand survived a reload. [#1386](https://github.com/ch-leon/nrl-sim/pull/1386)
- Training produced long decimal values. The later comparisons showed stamina moving from 46.1 to 56.1 and Kobi ahead of Nash Muddock by 7.125 on a rating of 39.875. The underlying fee, wage and saved ratings stayed intact. [#1404](https://github.com/ch-leon/nrl-sim/pull/1404)
- A finished club needed to show what had reached the library. In a separate test with a simulated storage failure, the review reported three saved discoveries. Retrying saved the other five without rewriting the career. The live review and History both showed all eight. [#1436](https://github.com/ch-leon/nrl-sim/pull/1436)

## A win away from the perfect start

The Cedar Creek Comets opened with four League wins, 14–10, 10–0, 8–0 and
8–0. In week 10 the coach had $48,200 and two keeps. We returned to this save
three times in the extracted `ccdc45ee` release and played the following
week's away game against the Launceston Larrikins.

| Match pick | What changed |
| --- | --- |
| Take Welfare Manager and Ice Baths | Both keeps went to support and recovery. The two player upgrades were left on the table. |
| Upgrade Kobi and Eamon | Finisher II cost $8,000 and Dancing Feet II cost $16,000. The existing players kept their wages of $17,200 and $18,000. |
| Pass | The club kept the money and the two players stayed at their original levels. |

Each replay ended 14–6. We could take the Entertaining Footy Decree and
reload with the fifth win recorded. In the last replay, playing game six
left the opening record at 5–0 and produced another five-card offer. These
three choices changed the squad or its resources. One shared fixture cannot
tell us which approach wins more often.

### Watch, skip or resume game five

At `9c2f95a9` we imported the same version 62 Comets club into three fresh
844 × 390 touch profiles. Chromium was offline. The test served just the
self-contained game page and checked for unexpected requests and page
errors. In all three runs the coach passed the pick, played through the
idle week and went to Launceston. The idle week kept the record at 4–0.

| Game five at Launceston | Full time | Saved record | Week 12 cash | Receipts for game five |
| --- | --- | --- | ---: | ---: |
| Skip from the match controls | 15–6 | Perfect start · 5–0 | $57,000 | 1 |
| Watch at 8×, kick down the middle and keep the half-time plan | 20–12 | Perfect start · 5–0 | $57,000 | 1 |
| Same choices, reload the page during the first half and continue | 20–12 | Perfect start · 5–0 | $57,000 | 1 |

The in-progress save contained four settled results. After the reload,
the fifth fixture ID and both team sheets matched. All three completed
runs kept the same five fixture IDs in order. The fifth result cleared the
live save and offered Entertaining Footy, Super Sub and Fortress. Closing
that choice and reloading preserved the results, the record, the cash,
the single receipt and the unspent choice. The win counts come from the
official results. Using Skip can produce a different score from coaching
the restarts.

## Check the release candidate

At `ccdc45ee70a7a7fd822e0a21270067eb91b3c7de`, a fresh browser imported the two real snapshots through **Import save** in the extracted static build. The first ended after the grand final. The second began after promotion. Both showed eight saved cards and the Academy unlock in **Office → History → Review**. The Championship signing produced the same starter, fee, wage and balance. A new Academy career in the third slot could bring three discoveries. Both existing saves survived unchanged. No browser exceptions or local HTTP error responses occurred.

The same revision passed the [release check](../../scripts/qa-roguelite-release.mjs) with Scout Office. Run from the project root with Node 22, a root base path and Chromium available.

```sh
VITE_RELEASE=1 npm run build
CHROMIUM_PATH=/usr/bin/chromium node scripts/qa-roguelite-release.mjs
node scripts/bundle-size.mjs dist
npx vitest run tests/ui/rogueliteWeekSummary.test.ts tests/ui/rogueliteLibraryReview.test.ts tests/systems/rogueliteCardStats.test.ts tests/ui/rogueliteSpecialists.test.ts
```

The script serves the built files on loopback, requests the developer and experimental switches, checks that the corresponding setup controls are absent and starts Local. It plays a staff or blueprint card, waits for the service worker and takes the browser offline. The cached title must load and the club must resume with the correct seven cards. Starting Management in the second slot must leave the first slot unchanged and create neither a card week nor Roguelite state. The opening draw varies.

For a longer manual check, use a fresh profile, complete Local, bring three discoveries into another club and return to the first slot. Renew a player with an upgrade, accept an available promotion and reload before spending the last match pick. Check the named player, fee, salary, remaining cards and the other slot after signing. Record a decision that changed the team and the alternative you passed up.

## Import and resume across game versions

The release at `2babfd5bd7940b1b0bcd318b34b07cba949353f2` used save version
63. The two Crushers saves, the Comets save and five partially selected
libraries all came from version 62. The title imported each in a fresh
profile. Tests used 844 × 390 and 667 × 375 touch screens.

- The Crushers kept deck 12 and all eight earned cards. Importing in either
  order worked. Starting Academy in slot three left both source slots
  byte-identical. That club resumed with 11 cards and $60,000.
- A first check assumed that every discovery outside the pack would be
  listed. The Sweeper was absent in one Academy draw. The recruit must also
  be available to the new club. The revised check requires all eligible
  non-player cards, excludes duplicates and unearned cards, and plays both
  import orders through to the League.
- The five library choices covered the edge, offloads, territory, youth and
  veterans. Taking either suggested third card in a separate playthrough
  gave ten successful starts. After reloading, each chosen card was still
  selectable, all 11 cards were present and the club still had $60,000.
  Selecting a card for the pack never paid its signing fee.
- The Comets retained the 4–0 record, five options, two keeps, cash and next
  fixture. A fresh Local club played Analyst, resumed with seven cards and
  survived a Management start in another slot.

### Weekly challenge boundary

A 7 December weekly export from the opt-in build had an unversioned Local
deck and the draw code `54DC278B`. The release at `ccdc45ee` could open it as
a personal club and replace an occupied save in Settings. The first fix in
[#1462](https://github.com/ch-leon/nrl-sim/pull/1462) refused it before any
storage or reward change. At 844 × 390 the notification was behind the
Settings panel. The follow-up put the directions in the panel itself.

At `9a9680164ce58f1ce803e390833fb541f2a4d45b`, the title refused the file
in a clean profile and again with an occupied slot and eight earned cards.
The complete storage snapshot stayed unchanged. The offline release check
also found the Settings message visible at three points down the text. At
667 × 375, the same code at `1891c12f` let the coach resume the Comets with
$48,200 and then replace that club deliberately with a standard Championship
export. The later test-only commit settled the personal club's pending
metadata before measuring import writes.

To reproduce, export a started weekly club on the
[weekly trial](https://github.com/ch-leon/nrl-sim/pull/1352) and run the
release script against the built game. Use an absolute path to the export.

```sh
CHROMIUM_PATH=/usr/bin/chromium QA_WEEKLY_EXPORT=/path/to/weekly.json node scripts/qa-roguelite-release.mjs
```

The release script also passed on a local integration of `9a968016` and
the draft trial tip `3a6dbab3`. That integration used the challenge
validator and the challenge build's empty-slot refusal. In the transfer
probe, it allowed the valid file in an empty slot with the trial switch off.
An occupied club could never be replaced by the weekly club.

### Cached updates

The release check on `9a968016` resumed with seven cards after using Analyst
and created Management separately. In another profile with the old service
worker fully active, a refresh could still show the old title. Leaving the
title open for ten seconds, closing all game tabs and returning to the same
address showed the new build and the 4–0 Comets. Exporting the original
file from the slot menu also moved the Championship club to a fresh
address. The original slot was unchanged.

## Check the two delivery branches

The same release check passed with Video Room on the local integration at `a64916d32b146b52fdd6c4b9d748c3be532c77b2`. That checkout also contained the separate trial changes through [#1354](https://github.com/ch-leon/nrl-sim/pull/1354). The experimental controls stayed hidden with release settings. The main changes through [#1436](https://github.com/ch-leon/nrl-sim/pull/1436) can be tested independently of the trial code.

Using the [catalogue harness](../../scripts/qa-roguelite.ts) on both source trees gave identical reports after excluding the revision label. The study uses an in-memory profile for each run.

| Probe | Result on each build |
| --- | --- |
| Unchanged careers | All 2,095 state comparisons matched the starting revision. The four derby lineups also matched. No unlock writes. |
| Five decisions | The same five pairs of legal alternatives, costs, starters and first-game events as the first 120-card build. |
| Three seasons | The same eight discoveries across Local, Championship and Premier. Five import and reload checks. The player population recorded 0, 50 and 87 retirements at the three season boundaries. |

The three-season probe fixes match scores to exercise promotion on demand. Only the separate Crushers playthrough above establishes its observed grand final result.

```sh
npm run qa:roguelite -- --version 12 --profile controls
npm run qa:roguelite -- --version 12 --profile contrasts
npm run qa:roguelite -- --version 12 --profile seasons
```

## Draws after setup

Four of the 106 match definitions were absent in the 500 Local starts
through game five on deck 12. The reference coach took ordinary offers,
left the goal kicker unassigned and did not equip Short-side raid. The
following checks use the real match draw without supplying a target card.
They sit outside the 500-seed totals.

```sh
npm run qa:roguelite -- --version 12 --profile prepared
```

The [setup probe](../../scripts/roguelite-setup-draws.ts) starts Normal
Local, confirms the pack and leaves all eight cards in reserve. It spends
$25,000 to hire Direct and buy Short-side raid, equips the play, assigns
the starting half as goal kicker, enters the Open Cup and passes unrelated
offers. Seeds 2 and 4 were chosen after trying seeds 1 to 4 in order.
The probe exports each five-card offer before choosing. It checks each
club on import and reload both before and after the decision, and checks
that a preparation has exactly one use on a settled match.

| Local seed | Offer | Result |
| --- | --- | --- |
| 2 | Week 7, Cup Night | Entering the Cup opened the sponsor window. The accepted deal survived reload. |
| 2 | Week 9, Pin Them Back | The named kicker kept the preparation on reload and used it in week 9. |
| 4 | Week 10, Short-Side Session | The starting halfback and hooker kept the preparation until their week 11 match. |

All eight round trips passed. The fourth absent card, **Attack Coach
(Razzle)**, needs enough supporters. In the separate controlled promotion
probe at seed 573 the Championship club drew the coach in season two,
week seven. That test controls earlier results and draws the cards normally.

The appointment was also available in a career with simulated results.
The [career probe](../../scripts/qa-roguelite.ts) can export a qualifying
offer at the moment it appears, before the coach decides. It also saves
any League grand final the player reaches before resolving the week's picks.

```sh
npm run qa:roguelite -- --profile career --version 12 --seed 4 --facilities --offer razzleAttackCoach --finals
```

In season two, weeks 10 and 16 both offered Razzle. The first save had
1,950 supporters against the 1,800 requirement. In a separate browser
playthrough, signing Bodhi Mudsworth kept cash at $141,200 through reload.
The appointment waived $25,000. Staff showed the $1,250 weekly wage. The
Playbook offered The Rambo for $16,000 and The long ball for $18,000.
The appointment did not grant either play.

At `9c2f95a9`, the four exported picks also worked through **Import save**
and **Play now** on an 844 × 390 touch screen. Each coach passed the second
keep and reloaded before advancing. The three Sprinters saves started with
$59,800, $109,600 and $101,400 respectively. None of the four cards
deducted an upfront fee.

| Pick | Result in the browser |
| --- | --- |
| Cup Night | The Open Cup win over Launceston paid the $12,000 sponsor bonus. Week eight opened with $92,600. |
| Pin Them Back | Brodie Trylingham started against Bendigo with 41 kicking and 41 handling, up five and down two. The preparation expired after the match. |
| Short-Side Session | Hayden Lefaga and Jed Leggett started against Dubbo with 36 and 86 Footy IQ. The preparation survived the rest week and expired after that game. The coach could choose a Decree. |
| Attack Coach (Razzle) | Bodhi joined on the terms above. Staff, the two available plays and the unspent cash survived the reload. |

### Four grand finals from one career

The full five-season run used the regular scripted choices throughout.
The simulator decided each match. Asking for copies of the offers and
finals left the run report and the finished club byte-for-byte unchanged.
All 24 import and reload checks passed.

| Year | Division | Regular record | Grand final | Title payment |
| --- | --- | --- | --- | ---: |
| 1 | Local | 10–4 | Beat Port Augusta Dust Devils 6–0 | $40,000 |
| 2 | Championship | 11–3 | Beat Ballarat Bushrangers 11–8 | $50,000 |
| 3 | Premier | 12–2 | Beat Redcliffe Reapers 24–16 | $75,000 |
| 4 | Premier | 10–4 | Lost to Redcliffe 4–17 | $0 |
| 5 | Premier | 9–5 | Did not reach the final | $0 |

The year-three save opens before a neutral Premier grand final with two
keeps and a five-card pick. In the browser we closed the offer, left the
side alone and skipped the match. Koa Lefaga scored the winner in golden
point, 4–0. It was a separate playthrough. The saved club had three titles,
$1,110,575 in cash and one match income receipt. Reviewing History after
reloading preserved that result. The next season still offered all three
divisions. The Champions Series and its career score stay in Management.

In a second touch playthrough on the same build, the coach used **Ice
baths** and **Footy IQ training** on Toby Bootle before the Premier final.
The halfback went from 100 to 70 fatigue and from 94 to 96 Footy IQ.
Neither pick cost cash. The Magpies won 12–4. Both saves reopened with
three titles, one receipt for the match and the same balance. A pair of
replays does not establish the cards' effect on the score.

To repeat the browser check, import an exported final into a fresh profile,
skip the introduction and return to Club. Close the pick for the unchanged
side or play the two cards above in year three. Choose **Play week →
Match menu → Skip to full time**. Open Season review, reload and check
**Office → History → Review**.

The same four files also resumed in a single-page copy of the release
build with its worker and assets embedded. Chromium ran offline with
only the initial HTML supplied by the test. Local file access was blocked
in the test environment, so this covers offline execution and reload at
an HTTP origin. Each run closed the pick, produced one match receipt
and kept the result, history and closing cash on reload.

| Season | Offline result | Title payment | Closing cash |
| --- | --- | ---: | ---: |
| 1 | Won 1–0 | $40,000 | $144,800 |
| 2 | Won 18–0 | $50,000 | $531,140 |
| 3 | Won 4–0 | $75,000 | $1,110,575 |
| 4 | Lost 7–23 | $0 | $1,349,419 |

### Importing a practice club

At `9c2f95a9`, a fresh 844 × 390 touch profile loaded each of 17 independent
practice clubs via **Back → Import save → Continue**. Eight had save
version 62 and nine had version 63. All reopened on version 63, deck 12,
with the original club, season, week, cash, eight cards, library picks,
pending offers and number of completed seasons.

The five openings displayed two selected library cards each. Ten clubs
displayed their expected five-card picks, including the four grand finals.
The Local premiers opened the league choice. The dismissed coach could
inspect eight discoveries. The separate offline practice guide reproduced
the original files byte for byte on all 51 downloads across 320 × 568,
844 × 390 and 1280 × 900. Use a fresh profile for these checks because
importing a completed club can add permanent discoveries.

We also filled all three slots with the Magpies' season two, three and
four finals. The title refused a fourth import and left all three saves
intact. Reopening slots two, one and three in that order showed their own
five cards and cash. Reading a pick marked it seen in the active club.
The two other slot files stayed byte-for-byte unchanged on each switch.

## Upgrades over a regular season

A bigger catalogue makes repeats less common in the first five games. To
check how long a coach might wait for an upgrade, we followed the same
Normal Local starts from seeds 1–100 at all four measured releases. Each
new club had an empty library. The [scripted coach](../../scripts/qa-roguelite.ts)
followed the five-game policy through the last regular League game,
playing an upgrade first when one was immediately usable. Otherwise
the coach played the first legal card, only holding one when none could
be played. The matches used the simulator. The test used the game at
`9c2f95a9` with the local QA script at `506adaa07056abc6f20dd2bfcb8460711d7b8233`.
It did not add cash, force offers or set the score.

For each club we compared the counters after the fifth and fourteenth
League choices. A play uses the level of the card face at the time of
play. A player's existing traits do not count as separate card plays.
An opportunity means a level II or III upgrade on a non-staff draw which
could be taken or played. Plays can also come from a held card or staff.
After games 3, 5 and 14, the probe saved to an in-memory slot and
checked the result through both import and reload. Only regular League
fixtures advanced the game count. Across 400 clubs there were
5,600 League games, 1,200 save checkpoints and no empty or short picks.

Every row covers 100 clubs. The first two columns of results count clubs
with at least one play at that level. The last two count total plays.

| Deck | Clubs with II, game 5 → 14 | Clubs with III, game 5 → 14 | Level II plays, game 5 → 14 | Level III plays, game 5 → 14 |
| --- | ---: | ---: | ---: | ---: |
| 55 | 100 → 100 | 59 → 100 | 317 → 864 | 74 → 517 |
| 70 | 100 → 100 | 47 → 100 | 269 → 821 | 56 → 419 |
| 90 | 92 → 100 | 29 → 100 | 200 → 725 | 31 → 298 |
| 120 | 94 → 100 | 24 → 96 | 184 → 624 | 25 → 238 |

The larger catalogue spread the upgrades across the season. With 120
cards, 24 clubs played a level III card by game five. Another 72 first
played one during games six to fourteen. All 100 played a level II card
by game fourteen. The four clubs still missing a level III play (seeds
6, 9, 16 and 80) had no eligible level III offer. Each played four to six
level II cards.

On seed 19 the coach saw two chances to upgrade a held card but played
no upgrades by game five. Weeks nine and ten each offered The Support
Runner. We tested each offer on a copy of the save. Each lifted
Tane Matangi's card from I to II at no cost. With Eli Cavanagh rated 53.5 and then 53.75
at fullback, Tane's 46 still fell short. The [regression test](../../tests/qa/rogueliteCatalogue.test.ts)
checks that keeping the upgrade does not sign him or spend the fee.
In the continuing run, the coach chose the Direct attack coach and Cash
injection in week nine, played the coach upgrade after game six and
reached Cash injection III after game eight.

These figures show how often a scripted coach prioritising upgrades can
use them. They leave a question for playtesting. Does the longer wait
for level III make a recruit worth holding, or does it make the next
upgrade feel too far away? Keep the current weights until coaches have
tried that trade-off.

Run from the repository root with Node 22. The reports in
`e2e-output/roguelite/v*-upgrades.json` include a row per seed with both
sets of cumulative counters. Add `--resume` for an interrupted run on
the same revision.

```sh
for deck in 0 3 7 12
do
  npm run qa:roguelite -- --version "$deck" --profile upgrades --runs 100
done
```

## Two decisions for the same club

The Wattle Creek Magpies started on Normal with the same eight opening
cards in both runs. The first coach made no extra purchases to meet
building targets. The second bought legal facilities until the board's
target was met, keeping a $20,000 reserve. Both used the same card
selection policy, entered the Open Cup, attempted early renewals and
took the highest division they earned. The simulator decided the scores.

| Season | First run | Run with building targets |
| --- | --- | --- |
| 1 | Local 6–8, sixth. Two goals missed | Local 5–9, eighth. Built the Training Paddock and Sponsor Board for $18,000 |
| 2 | Local 9–5, second. Won the title and $40,000 | Local 7–7, fifth. Added the Weights Room and Video Room for $33,000 |
| 3 | Championship 8–6, fourth. Dismissed with $433,191 in the bank | Local 10–4, first on the ladder. Missed the title |
| 4 | Run over | Local 13–1, premiers. Added a Physio Centre and Grandstand for $52,000. Only $800 in signing room remained |
| 5 | Run over | Championship 10–4, premiers. The $50,000 prize brought closing cash to $959,594 |

In the first run board patience hit zero in season two. Winning the title
protected that season. Missing the top three and finishing below Tumut
in season three cost the coach the job. The two careers passed 14 and
24 import and reload checks respectively. Both retained all eight
discoveries across the seasons played. One seed illustrates the decision
and its consequences. It cannot establish a generally stronger strategy.

The [career probe](../../scripts/qa-roguelite.ts) writes the final
importable club alongside each report. The first run reproduced the
dismissed save with SHA-256
`27928af18adc61d93c76c2043ebcf6bb969387c1a13d2235fa3964b9415a400e`.

```sh
npm run qa:roguelite -- --profile career --version 12 --seed 573
npm run qa:roguelite -- --profile career --version 12 --seed 573 --facilities
VITE_RELEASE=1 BASE_PATH=/ npm run build
CHROMIUM_PATH=/usr/bin/chromium \
  QA_DISMISSAL_EXPORT=e2e-output/roguelite/v12-career-573-club.json \
  node scripts/qa-roguelite-release.mjs
```

### Dismissal and another run

The original result left the library hidden behind the dismissal.
Tab could also reach Office and dismiss the result. The
[Roguelite change](https://github.com/ch-leon/nrl-sim/pull/1469)
keeps the board decision in place. The two actions remain visible while
the coach scrolls the result or reviews the eight opening cards.

The [recovery check](../../scripts/qa-roguelite-dismissal.mjs) imports
the season-three save in a fresh browser context and blocks the fourth
discovery write. The result and list showed three confirmed cards and
five outstanding. A failed retry kept those numbers. Restoring writes
and retrying confirmed all eight without changing the club file.
The test applies the game's 130% text scale directly because the final
decision blocks Settings. Both 44 px controls fit at 568 × 320. Tab
and Shift+Tab remained in the dialog and skipped the hidden retry.
New club opened on Management.

With the switch to Roguelite, a fresh Local club could carry three eligible
cards and resume with 11 cards and $60,000. The Magpies still opened
on their season-three result with the original slot unchanged.

## Size and release checks

Use Node 22, `BASE_PATH=/`, `VITE_RELEASE=1` and `node scripts/bundle-size.mjs dist`.
The figures are bytes of compressed JavaScript and CSS. Each comparison
uses the same generation of League career code.

| Release settings | All chunks | Initial load |
| --- | ---: | ---: |
| Original base `70a4b8b2` | 1,077,785 | 916,515 |
| Library review `ccdc45ee` | 1,105,893 | 944,505 |
| Career score base `9f8693aa` | 1,084,845 | 923,185 |
| Weekly import protection `2babfd5b` | 1,112,903 | 951,134 |
| In-panel warning `9a968016` | 1,112,991 | 951,222 |
| Dismissal and library recovery `9c2f95a9` | 1,113,830 | 952,062 |
| Updated dependencies on main `17aa10d9` | 1,084,833 | 923,176 |
| Local integration of `17aa10d9` and `9c2f95a9` at `970e85ca` | 1,113,813 | 952,054 |

From `9f8693aa` to `9c2f95a9` the increase was 28,985 bytes overall and
28,877 bytes on initial load. The total exceeds the project's existing
590 KB advisory by 498 KB. The budget is unchanged.

The career score base assigned 62 to a test fixture typed as the current
version, 63. TypeScript stopped the base build at
`tests/systems/normalOpenCupCareer.test.ts:106`. We ran Vite directly on that
revision for the size comparison. The [foundation PR](https://github.com/ch-leon/nrl-sim/pull/1307)
constructs the older fixture separately, keeps its original $80,000
receipt checks and passes the full build command.

The later base `17aa10d9` had the same fixture error. With that base's
lockfile installed from scratch, the local integration built successfully
and passed both the weekly import and dismissal recovery checks. Across
the 11 groups the two updated revisions and the packaged version each
matched all 2,095 state comparisons from `9f8693aa`.

When `main` gained its own version 62 migration test in `47e49691`,
the foundation branch took it in `50bb46f6`. Applying the 23 regular
game PRs in order on that base produced the same tree as merging the
game tip with the updated foundation, `86ad6c73`. The only difference
from `970e85ca` was the stronger Championship receipt test. The local
integration passed TypeScript and all 26 tests in the Open Cup career,
weekly import and deck suites.

The same comparisons passed at local integration
`f4ef9539cd1dc044b0564083754724cbe19b44c0`, combining `9c2f95a9` with
trial tip `3a6dbab3`. All 38 focused tests passed across weekly starts,
memories, the library, title selection and challenge imports. The release
build also passed the occupied-slot weekly refusal, offline resume,
separate Management slot and dismissal recovery checks.

These local results supplement the independent review, CI, WebKit and QA results on each PR. The optional recruitment studies still require human decisions. No player preference or public rollout follows from the automated checks.
