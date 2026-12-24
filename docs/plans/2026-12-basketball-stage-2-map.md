# Basketball: the Stage 2 map

**23 December 2026 · Superseded on 24 December.** Stage 2 was built in fewer, larger steps than this map's
slices ([#85](https://github.com/ch-leon/big-coach-basketball/issues/85)). The app ids, store entries and name (S2)
are still to do ([#125](https://github.com/ch-leon/big-coach-basketball/issues/125)). The rename script was used and removed.
What follows is the map as it was written.
[Fork plan](2026-12-basketball-fork.md) · [Match design spec](../specs/basketball-live-match.md)

## The answer

- **Stage 2 is 18 slices**, about 21 pull requests ([list](#slices)). Two things must happen before the first: the
  match is signed off (M9) and the game has its exact name (O9).
- **Three changes to the plan's order.**
  - Delete `src/match/league/` (step 6) after the screens and the words (steps 7 and 8), because they import it.
  - Do the stat rename on its own first. It is the one part of step 4 that leaves the rugby league match working.
  - Change the match (step 5) before the positions (the rest of step 4), so after every slice
    a season still finishes. The cost is a small temporary mapping from nine positions to five.
- **Little of it runs side by side.** S3 to S11 go one after another.
  The room is after that: three screen slices together, then words beside season rules.
- **Deleting the rugby league match by folder would break the basketball one.** Its players and crowd are drawn
  with 38 files in `src/art/match/`, `src/art/prototype/` and `src/labs/art/` ([list](#step-6-delete-the-rugby-league-match)).
- **The old 16-club season is dead code** for anyone playing. About half of `src/systems/fixtures.ts` can go.
- **Three of the 12 facilities carry rugby league props**, the three the plan already named.
- **The rename script works.** On a copy of `src` it changed 3,557 names in 64 files and left two lines to
  fix by hand before the copy typechecked ([trial](#the-rename-script)).
- **Thirteen decisions need the owner** ([list](#decisions)). The name, the freeze and the save reset come first.

Counts are from `f7fe9e61`. The [commands](#commands) are at the end.

## Not yet known, now answered

**Is the legacy 16-club path in `src/systems/fixtures.ts` live? No, not in play.** Every new
career is a League career (`src/main.ts` calls `prepareLeagueCareer` or `startLeagueCareer`), and
`loadCareer` in `src/core/save.ts` returns `empty` for an old one. To check it, a throwaway copy threw an error
in 18 legacy-only places in the file. A two-season AU League career
(`scripts/qa-league-career.ts`) finished with exit 0 and the same output as without them.

| Keep | Remove |
|---|---|
| `PLAYER_ID`, `sortLadder`, `knockoutWinner`, `getCurrentFixture`, `cheapSimScore`, `simulateRivalRound`, `applyResult` and `stampFixtureResult` (the structural-calendar branch of each), `recordSeasonHonours`, the reputation bonuses, the rival and finals hooks | `generateFixtures`, `generateTrialFixtures`, `initLeague`, `emptyLadder`, `finalsSeeds`, the quarter, semi and grand final builders, `runFinals`, `recordPremiership`, the body of the season hook, the ladder hook, and the second half of each function on the left that has two |

What still calls the old path: the classic soak (`src/qa/soak.ts`, `npm run soak`) and its measures
(`src/qa/personas/metrics.ts` reads `finalsSeeds`), the fallback at `src/main.ts:309`,
`scripts/roguelite-controls.ts`, and many tests, which use `initLeague` as a quick way to get a league. Those tests need a
League career helper first (`tests/helpers/` has a start), so this is its own slice.

**Which facilities carry rugby league props?** All 12 recipes in `src/art/grounds/facilities.ts`
and their level 2 and 3 upgrades were read.

| Facility | Props |
|---|---|
| Training paddock | Painted pitch, goalposts with pads, scrum machine, two tackle bags |
| Video room | A pitch with two teams of dots on the outside screen |
| Sponsor board | An oval ball on the advert (`ICON.ball` in `parts.ts`) |
| The other nine | None: weights room, physio, canteen, grandstand, academy, coach's office, scout office, medical bay, team gym |

Outside the 12: the club pitch and its posts (`clubPitch.ts`), tackle bags and the ball net (`trainingKit.ts`) and scrum
caps (`playerHead.ts`).

**How many tuning knobs?** Not counted here. The fork has its own reference, `docs/specs/basketball-tuning.md`.

## Slices

One pull request each unless it says otherwise. "Beside" means the file lists below do not overlap. The one shared file is the
pinned import list (`tests/qa/sportBoundary.pinned.json`), which most slices shorten: expect small conflicts there.

| Slice | Plan step | Needs | Beside | Done when |
|---|---|---|---|---|
| **S1** Web identity | 1 | Name, last nrl-sim merge | S2 | No browser key, Flag code or engine id starts with a rugby league prefix; a career saved by nrl-sim on the same origin is not seen or changed |
| **S2** App identity | 1 | Name | S1 | Android and iPhone builds install beside the rugby league app under their own name |
| **S3** Save reset | 2 | S1 | S2 | `SAVE_VERSION` is 1, `MIGRATIONS` is empty, the old corpus is gone, and a new career saves, reloads and recovers |
| **S4** Old season out | 2 | S3 | | `initLeague` and the "Remove" list above are gone; the soak, `src/qa/personas/metrics.ts` and tests use a League career |
| **S5** UK pack out | 3 | S4 | | No `uk` pack id in `src/`; a new career starts |
| **S6** Challenges out | 3 | S5 | | No individual challenge file, screen or saved field |
| **S7** Grand Final Week and BIFF out | 3 | S6 | | No `src/prologue/`, `src/ui/prologue/` or `src/match/biff/`; the title opens a League career |
| **S8** Roguelite, then Card Week out | 3 | S7 | | Neither is offered, saved or drawn. Two pull requests if one is too big to check |
| **S9** Stat rename | 4 | S3, S8 | S2 | The script has run on `src`, `tests`, `scripts` and `balance`, with `--save-format` (it skips its own three files); both typechecks and the whole suite pass; its report is settled line by line |
| **S10** Match contract | 5 | S9, M7 | | Matchday, the worker and rival rounds play basketball without a screen; a season finishes; a parked match resumes to the same score |
| **S11** Player model | 4 | S10 | | Five positions, height, squad sizes, tallies and a new catalogue; every generated squad can fill five and a bench |
| **S12** Live match screen | 7 | S11 | S13, S14 | A fixture is watched from the club, with calls and timeouts, to full time |
| **S13** Report and box score | 7 | S11 | S12, S14 | The report shows the box score and why the match was won, with no tries or tackles |
| **S14** Lineup, tactics, player screens | 7 | S11 | S12, S13 | A coach picks five, a bench, a rotation and plays on a phone, and the match uses them |
| **S15** Words, grounds art and sound | 8, 9, 12 | S14 | S16, words only | No rugby league word, prop or sound is left in play. Three pull requests, side by side |
| **S16** Season rules and economy | 10, 11 | S13 | S15's words | No draw is possible, there is no weather, the ladder is by wins, and the soak holds the money and cap bands |
| **S17** Delete rugby league | 6 | S12 to S16 | | `src/match/league/` and the files listed in step 6 are gone and the pinned list is empty |
| **S18** Tests, workflows, documents | 13 | All | | The `full suite` check covers every test that is left, the season playthrough passes, and the agent instructions describe basketball |

Between S10 and S12 the club has no match to watch: fixtures are played without a screen. That is safe
because the public site opened the match lab only until the club had its match (#103).

S16 takes the weather out of `src/fx/atmosphere.ts`, `src/fx/audio.ts` and `src/art/grounds/parts.ts`, so S15's art and sound follow it.

S3 to S8 run in a row because they all edit `src/main.ts`, `src/core/state.ts`, `save.ts` or `saveValidation.ts`.

## Files, step by step

### Step 1: identity

| Files | Change |
|---|---|
| `src/core/storageKeys.ts`, `src/ui/announcement.ts`, `src/core/storage/capacitorFiles.ts` | New prefix for every key. Two are outside the keys file: `nrl-sim-announcement-seen`, and the phone's `nrl-sim-saves` and `nrl-sim-export` folders |
| `src/match/core/flag.ts` | `nrl1` to a new prefix, with the placeholder text in both lab panels and `tests/match/core/core.test.ts` |
| `src/systems/matchEngineIdentity.ts` | The `nrl-live-` id. Not in the plan |
| `src/brand.ts`, `src/art/appIcon.png`, `index.html`, `package.json`, `public/privacy.html` | Name, icon, privacy text |
| `capacitor.config.ts`, `android/app/`, `ios/App/` | Ids and names; the Java package folder; the iPhone widgets, app group and entitlements |
| `.github/workflows/`, analytics build variables | New projects. The accounts are the owner's to create |
| `scripts/e2e-*`, `scripts/e2e-webkit/`, `tests/core/storageKeys.test.ts` | They write the old keys by name |
| `scripts/fork-lab-only.mjs`, `docs/basketball-deployment.md` | The lab-only site can end once S1 has merged |

`storageKeys.ts` says an existing key never changes. That rule protects players' careers; the fork has none yet,
so this is the only time it is free.

### Step 2: saves

| Files | Change |
|---|---|
| `src/core/save.ts` (2,219 lines) | Empty `MIGRATIONS` (45 steps today; the plan said about 60) and the League compatibility branch |
| `src/core/saveValidation.ts` (1,084), `saveVersions.ts`, `state.ts` | Version 1; drop every "since version N" test |
| `src/core/classicSave.ts`, `src/core/groundsMigration.ts` | Delete, with their callers in `title.ts` and `audio.ts` |
| `tests/fixtures/saves/` (103 files, 20 MB) | Delete. 68 test and script files mention the folder |
| `src/systems/fixtures.ts`, `src/qa/soak.ts`, `src/qa/personas/metrics.ts`, `src/main.ts` | S4, above |

Keep the slot, recovery, writer-lock and conflict code: it has nothing to do with the sport.

### Step 3: modes left out

| Mode | Files named for it | Files in `src/` that mention it |
|---|---|---|
| Card Week | 7 (3,204 lines) | 106 |
| Roguelite | 18 (1,703 lines) | 66 |
| One-on-one challenges | 14 (3,438 lines) | 36 |
| Grand Final Week | 16 (1,928 lines) | 29 |
| BIFF, the fight minigame (newer than the plan) | 7 (1,288 lines) | 10 |
| UK pack | `src/content/uk.ts`, `ukNames.ts`, `career/uk.ts` | 17 |

They are taken out one after another because all of them reach into `state.ts`, `save.ts`,
`saveValidation.ts`, `main.ts` and `title.ts`. Roguelite is built on Card Week, so it goes first.
`src/data/cards.ts` and `src/ui/cards/` also draw recruits, staff and sponsors in the League career:
keep the card drawing, remove the deck.

### Step 4: the player model

| Files | Change |
|---|---|
| Everything the script lists | The two renames (S9) |
| `src/core/state.ts`, `src/data/player.ts` | `Position`, groups, shown stats, `heightCm`, tallies (`tries`, `tackles`, `lineBreaks`, `sinBins`) |
| `src/content/au.ts`, `src/content/pack.ts`, `src/config.ts` | `onField` 9 to 5, `squadMin`, `squadCap`; `setTackles` goes. 26 files read the size constants |
| `src/data/traits.ts` | 21 traits: 16 stay (11 with a new meaning), 5 go, 6 are new |
| `src/content/career/` | `players.v1.ts` (814 players), the intake and special recruit profiles, and three single players, from `scripts/build-opening-player-stock.ts` |
| `src/systems/`: `lineup`, `potential`, `rivals`, `youth`, `freeagency`, `aging`, `stats`, `playerCareer`, `training`, `partnerDrills`, `foundingPartnerships`, `cap` | Rules written for nine positions |
| `src/data/miniMissions.ts`, `src/data/gear.ts` | "Pass it on" teaches Offload King, Big Boot and Finisher, the missed curfew swaps one trait for Offload King, and Kev's Last Pair lends Big Boot. Removing those traits breaks all three |

### Step 5: the match contract

| Files | Change |
|---|---|
| `src/sim/events.ts` | `TeamSheet`, `MatchResult`, `MatchEvent` become the spec's [§13](../specs/basketball-live-match.md#13-contract-with-the-club-shell). 62 files import it, so it is the widest single edit |
| `src/systems/`: `matchday`, `matchJobs`, `matchWorker`, `rivalRound`, `playerMatchSheet`, `matchBoosters`, `kickoffFitness` | Build sheets, run `src/match/hoops/runMatch.ts` |
| `src/systems/`: `liveMatchRecord`, `matchEngineIdentity` | Recovery replays a seed, sheets, calls and plans |
| `src/systems/`: `matchEventStats`, `stats`, `lossReasons`, `assignmentEvidence`, `miniMissions/evidence` | Tallies, experience and awards from the box score |
| `src/systems/fixtures.ts` (`CHEAP`, `cheapSimScore`) | The quick score model, with a tie always broken |
| `src/core/events.ts` | Four league types in the event bus |

**It waits on M7.** `runMatch` returns scores, quarters, events, totals and player lines today. It has no injuries,
calls, plan changes, momentum or player of the match.

### Step 6: delete the rugby league match

| Remove | Files |
|---|---|
| `src/match/league/` | 62 (14,121 lines) |
| `src/match/view/` | 44 (8,471 lines) |
| `src/match/lab/` except `runControl.ts` | 8 |
| `src/match/balance/` except `run.ts`, `stats.ts`, `sweep.ts` | 7 |
| `src/match/preview.ts`, `fieldSettings.ts`, `core/field.ts`, `core/snapshot.ts` | 4. `core/engine.ts` names `Snapshot` as its default type; change that first |
| `src/labs/art/`, except the files below | Most of `trial/` |
| Tests that import any of the above | 275 of 786, of which 155 are in `tests/match/` |

**Keep: the basketball match is drawn with these.**

| Folder | Files |
|---|---|
| `src/art/match/` (14) | `bench`, `crowd`, `fans`, `font`, `iso3d`, `kit`, `kitClash`, `limbs`, `livePlayer`, `moments`, `players`, `ruck`, `stadium`, `surrounds` |
| `src/art/prototype/` (5) | `contact`, `details`, `head`, `player`, `tackle` |
| `src/labs/art/chibi/` (17) | `ball`, `carry`, `cuts`, `effort`, `face`, `features`, `head`, `identity`, `ink`, `jersey`, `limbs`, `mini`, `paint`, `rearHair`, `scale`, `stride`, `turns` |
| `src/labs/art/trial/` (2) | `codec`, `store` |

**Keep: the club's coach is drawn with it.** `src/labs/art/chibi/portrait.ts`, which `src/art/coachFace.ts` imports.

The club's own screens use more of `src/art/match/` than this, so check each file's other users before deleting it.

One line ties that art to the match being deleted: `src/art/prototype/contact.ts` imports
`src/match/view/contactAnimation.ts`. Cut it first.

The pinned list has 128 imports from 55 shell files, but it only covers `league/`. Counting `view/`, `lab/`, `balance/` and
`biff/` as well, 84 shell files import something that goes. 20 of those are in `src/labs/` and go too. The rest include the guide, the commentary clips and the grounds
effects, which is why S15 comes first.

### Step 7: screens

| Slice | Files |
|---|---|
| S12 | `src/scenes/MatchScene.ts` (2,263 lines), `matchField`, `matchPlayers`, `matchOfficials`, `matchArt`, `matchArtAhead`; `src/ui/screens/matchOverlay.ts` (2,429), `coachCalls.ts`; `src/ui/matchIntro.ts`, `matchIntroView.ts`, `coachCallsText.ts`; `src/native/ios.ts`, `liveMatch*.ts` and the iPhone live activity |
| S13 | `src/ui/screens/`: `matchReport.ts`, `whatWonIt`, `lastMatchImpact`, `potm`, `fullTimeLadder`, `seasonReview`, `history`; `src/ui/playerHistory.ts`, `src/native/clubWidgets.ts` |
| S14 | `src/ui/screens/`: `lineup.ts`, `playbook`, `board`, `squad`, `player`, `recruit`, `rivalSquad`, `fixtures`; `src/ui/`: `tacticsBlurbs`, `playbookText`, `planFit`, `matchupRead`, `lanes`, `recruitShortlist`; `src/data/plays.ts`, `src/systems/playbook.ts`, `staff.ts` |

`src/match/hoops/view/` already has the court, players, scoreboard and pop-ups. S12 puts them in the
club's scene and carries over what the lab has no need of: pause, speed, saving, recovery and the way back to the club.

### Steps 8 to 13

| Step | Files | Change |
|---|---|---|
| 8 Content | `src/match/view/commentary.ts` (962 lines; goes with step 6), `scripts/commentary-lines.json`, `src/fx/commentaryClips.ts`, `voiceCommentary.ts`; `src/ui/guide/`; `src/ui/tutorial.ts`; `src/data/`: `events` (28 cards), `drills`, `partnerDrills`, `miniMissions`, `missions`, `gear`, `sponsorCopy`, `specials`; `src/ui/screens/drill*.ts` | New words, and new drill scenes. 63 shell files say "footy", "rugby" or "NRL" |
| 9 Grounds art | `src/art/grounds/`: `clubPitch`, `facilities`, `trainingKit`, `parts`, `playerHead`; `src/scenes/GroundsScene.ts`, `src/world/groundsLife.ts`; `src/art/skillIcons.ts`, `gearIcons.ts` | A court for the pitch, a hoop for the posts, new icons for Shooting |
| 10 Season rules | `src/data/divisions.ts` (standings are win 2, draw 1), `competition.ts`, `openCupEntry.ts`; `src/systems/competitionCalendar.ts` (rules snapshot, golden point), `leagueSeasonView.ts`; `src/sim/weather.ts` and the 20 other shell files that mention weather, `fixtures.ts` among them | No draw, overtime, no weather |
| 11 Economy | `src/data/financeRules.ts`, `src/systems/`: `cap`, `contracts`, `economy`, `matchIncome`, `clubExpenses`; `scripts/econ-sim.ts`, `finance-inventory.ts`, `soak.ts` | Wages and cap for a squad of 12 |
| 12 Sound | `src/fx/audio.ts` (tackle, whistle, siren, boot), `atmosphere.ts`; `src/match/hoops/sound/` | The basketball sounds exist; the club's audio has to play them |
| 13 Tests and documents | `scripts/e2e-*`, 78 `scripts/e2e-webkit/` modules in two levels, `balance/`, `.github/workflows/`, `CLAUDE.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/hub/`, `.claude/rules/basketball-fork.md` | Written last |

## Decisions

| # | Decision | Recommendation | Needed by |
|---|---|---|---|
| 1 | The exact name (O9), and the app ids that follow from it | "Big Coach Basketball" unless there is a better one. An app id cannot change after release | S1 |
| 2 | The date of the last nrl-sim merge (D5) | The day M9 is signed off. After it, fixes cross as patches | S1 |
| 3 | Reset saves to version 1, with no import from the rugby league game | Yes | S3 |
| 4 | New hosting, analytics and store entries | The owner creates the accounts; one web address of its own, not shared with nrl-sim | S1, S2 |
| 5 | BIFF, added since the plan | Leave it out of v1 | S7 |
| 6 | The free demo. Grand Final Week is the launch demo behind the commercial switch, and v1 leaves it out | No demo in v1; keep the switch off | S7 |
| 7 | The sixth stat's name (O4) | Hoops IQ, `hoopsIQ` in code. The match's own sheet calls it `iq`; map it in the contract | S9 |
| 8 | Squad size | Cap 12, minimum 10 (five and a bench of five) | S11 |
| 9 | Height shown (O3), and hidden stats at 35 to 50 (O7) | Yes to both, as the spec says | S11 |
| 10 | The mini missions and the gear that use removed traits | Point them at kept traits: teach Playmaker, Brick Wall and Jets; Kev's Last Pair lends Jets | S11 |
| 11 | Specials (O8) | Not in v1 | S12 |
| 12 | Finals (O5) and the ladder | Single games. 2 points a win, none for a loss, then points difference | S16 |
| 13 | Names of the training paddock and the grounds pitch | "Outdoor Court" and "Home Court" | S15 |

The change of order at the top is an engineering choice. It goes ahead unless the owner objects.

## The rename script

`scripts/fork-stage2-rename.ts`, with its rules in `scripts/lib/stage2Rename.ts`.

```bash
npx vite-node scripts/fork-stage2-rename.ts src                   # print only
npx vite-node scripts/fork-stage2-rename.ts --patch fix.patch --write --out fixed.patch
```

`kicking` becomes `shooting` and `footyIQ` becomes `hoopsIQ`, with the labels "Kicking" and "Footy IQ".
It prints unless given `--write`, and refuses to write to a checkout of the game without
`--allow-repo-src` as well. It leaves its own rules and test alone.

`footyIQ` only ever means the stat. `kicking` also means the side kicking off, a kind of attack coach and a team rating, so it
changes only beside the other stats or when read from a stats object. In `src` today it leaves 225 uses for a person:

| Left | Uses | What to do |
|---|---|---|
| Nothing says it is the stat | 69 | Nearly all are the side kicking off, in code that step 6 deletes |
| Comments | 65 | Rewrite or delete with the code |
| Sentences a player reads | 28 | New words (step 8) |
| A side, a coach or a team rating | 27 | Leave |
| Longer names (`bootPerKicking`) | 26 | Go with step 6 |
| Checks on saved careers | 10, in 5 files | Decide the save reset, then `--save-format` |

It does not touch short column heads: `squad.ts` still says "Kck".

**Trial on a copy of `src`, 23 December 2026**

| Check | Result |
|---|---|
| Files changed | 64; 69 with `--save-format` |
| Typecheck before | Exit 0 |
| Typecheck after | Exit 2, 3 errors; with `--save-format`, 2 errors |
| The two left | `live/types.ts:293` (a default of 50) and `ui/matchupRead.ts:24`. Fixed by hand: exit 0 |
| One-season League career, `--save-format` and the two fixes | Exit 0, and the same report as before the rename |
| The same, without `--save-format` | **Exit 1, "Invalid save data: squad"** |

The last row matters: the save checks compare stat names as plain text, so most of them pass the
typecheck and fail when a career starts. Rename them in the same pull request.

**Trial on real patches.** The last 57 commits that touched either name were turned into patches and
rewritten. All 57 applied to the renamed files and gave exactly the renamed result. Without the script, 22 of them did not apply.

Not tried: the full test suite on a renamed copy, or a patch from nrl-sim newer than the last merge.

## Commands

Run from the repository root.

```bash
find src/match/league -name '*.ts' | wc -l                                    # 62; the same for other folders
find src/match/league -name '*.ts' -print0 | xargs -0 cat | wc -l             # 14,121 lines
sed -n '/^export const MIGRATIONS/,/^\];/p' src/core/save.ts | grep -oE 'from: [0-9]+' | wc -l   # 45
find tests/fixtures/saves -type f | wc -l; du -sh tests/fixtures/saves        # 103, 20M
grep -rlE 'fixtures/saves' tests scripts | wc -l                              # 68
grep -rlE 'cardWeek|CardWeek' src --include='*.ts' | wc -l                    # 106; the same for other modes
grep -oE '"cohort":"[a-z-]+"' src/content/career/players.v1.ts | wc -l        # 814
grep -rlwE 'ON_FIELD|BENCH_SIZE|SQUAD_CAP|SQUAD_MIN|MAX_BENCH' src --include='*.ts' | wc -l      # 26
grep -rlE "sim/events'" src --include='*.ts' | wc -l                          # 62
grep -rlE '[Ff]ooty|[Rr]ugby|\bNRL\b' src --include='*.ts' | grep -v '^src/match/' | wc -l       # 63
grep -c -- '->' tests/qa/sportBoundary.pinned.json                            # 128
find tests -name '*.test.ts' | wc -l                                          # 786 before this change
grep -rlE "match/(league|view|biff)(/|')|match/lab/(boot|controller|cornerScrum|panel|previewSheets|scene|sheets|stats)|match/balance/(acceptance|cardWeekDraft|kickReturns|measure|plan|report|watch)" tests --include='*.test.ts' | wc -l   # 275
npx vite-node scripts/fork-stage2-rename.ts src                               # the rename counts
```

The 38 art files and the 84 shell files came from following imports, from `src/match/hoops/` through the art
folders and into the folders that go, with a throwaway script.
