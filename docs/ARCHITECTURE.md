# NRL Sim — Architecture & Conventions

> Kairosoft-style pixel-art NRL rugby league management sim. Browser game.
> Stack: **Vite + TypeScript (strict) + Phaser 3**, **Vitest** for headless logic tests.
> This document covers the shared interfaces and conventions. Where it summarises a
> source file, the source file wins.

## 1. Core principles

1. **Keep simulation and domain calculations headless.** They must not depend on
   DOM/Phaser or concrete remote-service SDKs. `src/match/{core,league}/` and pure
   calculations such as `src/systems/lineup.ts` take data and return data. Existing
   orchestration, browser I/O and view bridges are intentional seams or current
   exceptions, not proof of complete separation (see §1.2). Scenes render state
   and send intents through existing exported operations.
2. **Single serialisable career state.** Persistent career data lives in the
   plain-JSON-serialisable `GameState` (see §4); no class instances in state. Save
   metadata, live-match recovery and entitlement caches have dedicated sidecars,
   not a second career store. UI owns ephemeral selection, open sheets and display
   state; persistent game-rule changes belong to existing system/core operations
   (§4.1). Presentation preferences have a bounded exception (§4.2).
3. **Typed event bus.** Systems communicate via a single typed `EventBus`
   (see §5). Scenes/UI subscribe; systems publish. No direct scene→system calls
   other than through exported system functions. A returned system patch may be
   applied by the caller under the explicit ownership contract in §4.1.
4. **Generated pixel art.** No image files for the game's art. All textures are
   painted pixel-by-pixel into a `PixelBuffer` (`src/art/pixel.ts`: palette
   sprite grids, hard-edged polygons, deterministic `noise2`/`bayer` dither) and
   uploaded once with `toTexture`. Generators are pure (unit-tested in node) and
   live under `src/art/grounds/` and `src/art/match/`. Eyeball changes with
   `npx vite-node scripts/art-preview.ts <module> <out.png> <scale>`. Art never
   uses `Math.random`. Texture keys (see §7) are the swap point if hand-drawn
   art ever replaces them.
5. **Deterministic RNG.** All randomness in sim/systems goes through the seeded
   RNG in `src/utils/rng.ts` (mulberry32). UI-only cosmetic randomness may use
   `Math.random`.
6. **DOM overlay UI.** Menus, HUD, panels and screens are HTML/CSS in a `#ui-root`
   overlay div. Phaser draws the world behind the sheets and dock. The
   [self-hosted fonts](../src/ui/fonts.css) are Oswald for labels, Inter for
   text, JetBrains Mono for figures and Archivo Black for display type.
   The [dock](../src/ui/nav.ts) holds Club, Squad, League, Build and Office.
   [Touch phones](../src/ui/orientation.ts) use landscape throughout. The
   world's art stays pixel art (`image-rendering: pixelated`). Tokens and helpers
   in `src/ui/dom.ts`.

### 1.1 Offline gameplay and remote integrations

The game loop, week hooks and match execution must work from local state without
waiting for remote services. `src/core/time.ts` runs synchronous ordered hooks;
its hold/resume mechanism coordinates local live matches and worker jobs (§5),
not login, analytics, flags, purchases or cloud availability. Do not put remote
requests in a tick, simulation step or render update.

Purchases, Restore, login and sync may await network at their UI/menu boundary.
`src/ui/screens/paywall.ts` already awaits entitlement purchase/restore operations;
it currently uses stub integration, not a shipped store SDK. A failed remote save
must leave the local career playable. Sync uses the existing storage seam and
conflict rules, outside active week/match execution (§4.3).

**Cached entitlement policy is existing policy, not a new offline purchase rule.**
`src/commercial/entitlements.ts` exposes synchronous `snapshot()` for gameplay.
`EntitlementService` starts from an explicit provider initial answer, otherwise the
persisted last-good cache, otherwise demo; failed provider calls keep the last
answer, while a successful changed answer (including a refund) replaces it. The
currently wired `LocalStubProvider` supplies its own synchronous initial answer.
`src/commercial/demo.ts` uses the snapshot (or the existing slot-grandfathering
rule), and `advanceWeek` checks the gate after the held-week guard, so an active
match finishes. Preserve the current tier/platform, demo and grandfathering rules;
this contract adds no grace period, purchase bypass or new entitlement grant.
See [commercial entitlements](specs/commercial-entitlements.md#the-service) and
its [decision switches](specs/commercial-entitlements.md#decision-leon-switches).

Remote presentation flags may select copy, announcements or presentation variants.
They must not alter match outcomes, RNG draws/order, tuning, save format/validation,
storage ownership or purchase entitlements. The build-time `commercial` gate in
`src/commercial/flags.ts` and ownership rules in `entitlements.ts` are not remote
presentation flags. Launch integration [#456](https://github.com/ch-leon/nrl-sim/issues/456)
and remote flags [#452](https://github.com/ch-leon/nrl-sim/issues/452) must follow
these boundaries; neither is a prerequisite or implemented by this contract.

### 1.2 Dependency seams and current exceptions

- Domain calculations consume explicit data: `resolveLineup` in
  `src/systems/lineup.ts`, `runMatch` in `src/match/league/match.ts`, and
  `resolveSaveConflict` in `src/core/storage/conflict.ts` do not need a scene or SDK.
  Keep concrete provider clients at integration boundaries; for example,
  `src/commercial/revenuecat.ts` maps an injected `RcPurchasesClient` into the
  entitlement model. It is a seam, not a wired RevenueCat SDK.
- System orchestration is not necessarily pure: `src/systems/freeagency.ts` reads
  and updates the store, emits events and registers week hooks. `src/core/time.ts`
  intentionally consults the local commercial gate. Neither should acquire a
  concrete service SDK or await a remote answer.
- `src/core/save.ts` combines save/migration logic with browser download, file-picker
  and page-lifecycle helpers. `src/commercial/entitlements.ts` accesses browser
  storage and exposes a dev-only window hook. Do not describe all core/commercial
  modules as DOM-free or all persistence as already routed through one adapter.
- `src/world/placement.ts` owns the placement controls, scene registry and player
  build command. It and `src/systems/undo.ts` use the site validation and demolition
  operations in `src/world/facilityOperations.ts`. Undo owns the open offer.
- `src/match/view/livePlayback.ts` currently drives `LiveSim`, records events and
  publishes completion as well as drawing (§6.1). These are real orchestration
  responsibilities in a view module; drawing itself is never result authority.

Retain the current folders and exported operations. Do not introduce a parallel
application/service framework or wrappers that only rename an existing API.
The state ownership inventory and intentional presentation/lifecycle exceptions
from [#526](https://github.com/ch-leon/nrl-sim/issues/526) are recorded in §4.1.
Deferred overlay decomposition
[#527](https://github.com/ch-leon/nrl-sim/issues/527) and the later Preact decision
[#528](https://github.com/ch-leon/nrl-sim/issues/528) must preserve these contracts;
this document does not start their implementation.

### 1.3 The sport boundary

Other sports will be forks of this repository
([decision](project/records/decision-log/other-sports-are-forks-rugby-league-imports-are-pinned.md),
[#1586](https://github.com/ch-leon/nrl-sim/issues/1586)). The sport is
`src/match/`: the rugby league rules in `league/`, and the view, lab, balance and
preview code built on them. The club shell is everything in `src/` outside
`src/match/`. The shell may import `src/match/core/` freely.

Ten files in `src/match/` are shared: a second sport uses them unchanged
([#1595](https://github.com/ch-leon/nrl-sim/issues/1595) to
[#1598](https://github.com/ch-leon/nrl-sim/issues/1598),
[#1609](https://github.com/ch-leon/nrl-sim/issues/1609)).

- In `core/`: `engine.ts` (`Runner`, `replayTo` and `replayRange`, generic over the
  snapshot type), `flag.ts`, `vec.ts`, `body.ts`, `ball.ts` and `knobs.ts` (the knob
  registry).
- `lab/runControl.ts`: `RunControl` drives a `Runner` for any snapshot type and
  reads and writes the seed, tick and Flag code.
- In `balance/`: `sweep.ts`, `stats.ts` and `run.ts` (plan expansion, statistics and
  the run loop, which takes the sport's plan check, measure, report and knob list).

`tests/qa/sportNeutral.test.ts` lists them and fails if one imports anything but
another of them or a Node built-in. Importing nothing from the sport is not the same
as holding nothing of it: Flag codes start `nrl1`, and `ball.ts` has kick and grubber
flights beside the general ones. The rest of `core/` is rugby league: `snapshot.ts`
(the snapshot's types, which the engine's type parameter defaults to) and `field.ts`
(a field with in-goals).

The shell's existing imports of `src/match/league/` are pinned, one line per file
and module, in `tests/qa/sportBoundary.pinned.json`, and
`tests/qa/sportBoundary.test.ts` fails on any new one. Do not add one: take what
you need as data (a parameter, `GameState`, the content pack) or put the code under
`src/match/`. If there is no other way, add the line to the pinned file and say why
in the PR. When an import goes, delete its line; the list only shrinks. Tests,
`scripts/` and `balance/` are exempt.

The pinned file lists every direct import of `league/`, so it is where a fork for
another sport starts. It is not the whole list. The test guards `league/` only: the
shell's imports of `src/match/view/`, `lab/`, `balance/`, `preview.ts` and
`fieldSettings.ts` are not pinned, and a re-export through them is not caught
(`src/match/view/counterRead.ts` passes on the league's counter matrix). A fork
replaces those folders too, apart from the shared files above. It also changes what
no import shows: positions and stats typed in `src/core/state.ts`, the content pack
(`src/content/`), the match art in `src/art/match/`, the save keys in
`src/core/storageKeys.ts` and the app id in `capacitor.config.ts`.

## 2. Directory layout

```
src/
  main.ts                  # boot Phaser, register scenes and systems, wire the UI
  config.ts                # game constants (§3); league values come from the content pack
  brand.ts, brandBuild.ts  # the game's name, colours and logo; what the build writes (#363)
  platform.ts              # web, Android app or iPhone app, fixed at build time (docs/specs/ios.md)
  content/                 # the league/locale content pack (pack.ts, au.ts; #361)
  commercial/              # demo gate, entitlements, paywall rules; behind the off-by-default
                           #   `commercial` flag (flags.ts, #362)
  labs/                    # Labs: browser-local experiments, hidden and off by default
  core/
    state.ts               # GameState, SAVE_VERSION, createNewGame, the store (§4)
    save.ts                # SaveManager and MIGRATIONS
    storage/               # SaveStore seam: local, memory, save meta, conflict rules (#360)
    storageKeys.ts         # every browser-storage key
    events.ts              # the typed EventBus (§5)
    time.ts                # week/season tick pipeline (§5)
    advance.ts, advanceRules.ts  # the multi-week advance and its stop rules
  data/                    # player, facility, club, league, names, events (cards), traits,
                           #   cards (the card week's deck, #846)
  systems/                 # headless game systems: economy, training, fixtures, league,
                           #   matchday, lineup, rivals, rivalRound, matchJobs/matchWorker,
                           #   freeagency, contracts, aging, youth, morale, board, staff,
                           #   events, cardWeek (#846), suspension, undo, liveMatchRecord, …
  match/                   # the match sim (BAK-207), §6
    core/                  # fixed-step engine (generic over the snapshot), bodies, ball, Flag codes,
                           #   field and snapshots (rugby league),
                           #   knobs.ts (the knob registry: path, check, apply, restore, list)
    league/                # rugby league (Nines): rules, roles, tactics, traits, fatigue,
                           #   sheets.ts, match.ts (runMatch), tuning.ts (the league's knob tables)
      live.ts              # entry: LiveSim, the per-tick step over the modules below
      live/                # LiveSim's layers, each extending the one before:
        types.ts           #   player, phase and option types, shared text
        knobs.ts           #   LIVE, the live sim's tuning knobs
        base.ts            #   LiveBase: state, construction, kick-off set-up, helpers
        calls.ts           #   coach calls, plan changes at the breaks, the AI coach
        clock.ts           #   match clock, halves, golden point, interchanges
        kicks.ts           #   kicks in flight, landings, contests, kick-off restarts
        play.ts            #   the carrier's choices: run, pass, kick; the tackle
        restarts.ts        #   play-the-ball, tries, touch and dead ball, set pieces
        penalties.ts       #   penalties, sin bins, goal kicks and field goals
        contact.ts         #   passing, the tackle contest, the wrestle, scoring
        positioning.ts     #   attack options, defensive targets, movement, legs
    view/                  # LivePlayback and the drawn layers (§6), commentary, replay
    lab/                   # /#lab dev page: teams/seed, play/pause/step/scrub, Flag;
                           #   runControl.ts is the sport-neutral part (Runner, seed, tick, Flag code)
    balance/               # balance harness: plans, measures, reports (balance/README.md);
                           #   sweep.ts, stats.ts and run.ts are sport-neutral (plan expansion, statistics, run loop)
  sim/                     # MatchEvent / MatchResult types, weather
  scenes/                  # BootScene, GroundsScene, MatchScene (+ art and life helpers)
  world/                   # iso math, camera, A* paths, placement, build feedback, readability
  art/                     # pixel generators: grounds/, match/, portraits, app icon
  ui/                      # DOM UI: dom, tokens, hud, nav, title, toasts, tutorial, guide/,
                           #   decisions, weekSummary, cardWeek (the card week's pick, #846),
                           #   layoutPref (a screen's saved Cards / List / Pitch view and its switch; guarded by tests/layoutPrefGuard.test.ts),
                           #   screens/ (squad, lineup, recruit, contracts, finance, …)
  fx/                      # audio, particles, atmosphere, PWA
  qa/soak.ts               # headless multi-season soak (npm run soak)
  utils/                   # rng, hash, money (fmtMoney, fmtMoneyShort; the only place a "$" is glued to a number, guarded by tests/moneyGuard.test.ts), ordinal (1st, 2nd, 11th; one copy, guarded by tests/ordinalGuard.test.ts), …
  vendor/phaser-slim.js    # the Phaser the production build ships (#400)
scripts/
  e2e-season.mjs           # Chromium playthrough of a season (dumps the save corpus)
  e2e-perf.mjs             # phone performance budget (perf-budget.json); --native: the app build's match playback
  android-device-perf.mjs  # live-match frame times of the test APK on a USB Android phone (npm run device:perf)
  e2e-webkit.mjs           # WebKit layout/portrait checks; GROUPS maps sections to CI shards
  e2e-webkit/              # the sections, by shard: match/, text/, screens/, portrait/
                           #   (common.mjs: sizes, server, logging)
  balance.ts               # the balance harness's rugby league entry (npm run balance)
tests/                     # Vitest specs mirroring src/; tests/qa/ (corpus, soak);
                           #   tests/fixtures/saves/ (the save corpus, §4)
docs/specs/                # per-ticket technical specs
docs/hub/                  # project hub: overview, features, roadmap
android/, ios/             # the Capacitor app shells (capacitor.config.ts): the Android test
                           #   APK and the iPhone app (docs/android-test-build.md, ios-test-build.md)
```

## 3. Constants (src/config.ts)

League-shaped values come from the active content pack (`src/content/au.ts`); these
are the AU pack's.

```ts
export const GRID_W = 36;            // club grounds grid (tiles)
export const GRID_H = 21;
export const TILE_W = 64;            // iso tile screen width (2:1 diamond)
export const TILE_H = 32;
export const SEASON_ROUNDS = 24;     // home & away vs 15 rivals + repeats
export const FINALS_WEEKS = 3;       // weeks 25-27 if qualified
export const WEEKS_PER_SEASON = SEASON_ROUNDS + FINALS_WEEKS;
export const SQUAD_CAP = 30;
export const SQUAD_MIN = 13;         // a full match-day side (9 + bench 4); not enforced on the player's club. Only nobody fit forfeits
export const FORFEIT_SCORE = 24;     // forfeit scoreline is 0–24 to the opponent
export const RETIRE_SOFT_AGE = 34;   // retirement chance ramps 20%/yr from here…
export const RETIRE_HARD_AGE = 38;   // …to certain retirement at this age
export const ON_FIELD = 9;           // Nines trial (BAK-206 / GitHub #1)
export const SET_TACKLES = 5;        // tackles per set before last-tackle kick
export const STARTING_MONEY = 200_000;
export const STAT_MAX = 100;
```

## 4. GameState (src/core/state.ts)

`src/core/state.ts` is the source for every type below; read it for the fields'
shapes and comments. `GameState`'s fields:

| Field | What it holds |
|---|---|
| `version` | `SAVE_VERSION` |
| `clubId`, `clubName` | always `'player'`; the club's name |
| `money`, `reputation` | balance; 1–100, drives crowds and sponsors |
| `week`, `season` | 1..`WEEKS_PER_SEASON`; from 1 |
| `squad`, `freeAgents` | `Player[]` (stats, traits, wage, contract, injuries, career tallies) |
| `facilities` | placed facilities (`defId`, level 1–3, grid origin) |
| `league` | rival clubs (each with its own `squad`), fixtures, ladder |
| `weather?` | this round's weather |
| `settings` | sound, tutorial, difficulty, coach calls, live rivals, speed, key moments, week summary, hints, text size, team letters |
| `history` | one `SeasonRecord` per finished season (with its review) |
| `boardPatience`, `objectives`, `sacked?` | the board (#47) |
| `eventDeck` | random event cards, cooldowns, modifiers, own RNG stream (#75) |
| `kit?` | the player's kit design (#79) |
| `finance` | the books by season and line (#172) |
| `lineup` | the nine by slot, bench, rotation, tactics, kicker, captain (#69, N11) |
| `training` | the squad's training focus (N11) |
| `boardLoan` | renewals the board advanced in debt (N14.3) |
| `staff` | hires, one per role at most (N14.5) |
| `potmTally?` | player-of-the-match awards this season (#190) |
| `rngSeed` | advanced state of the seeded RNG |

Store API: `getState()`, `setState(patch)` (publishes `state:changed`),
`createNewGame(clubName, seed?, { difficulty? })`, `resetForNewSeason()`.

League parity (N5, #140): a new game on Normal starts the player's best nine level
with the rival mean (`LEAGUE.MEAN`, 55 in the AU pack), not above it.

**Career compatibility.** Start with [`SAVE_VERSION`](../src/core/state.ts)
and [the format constants](../src/core/saveVersions.ts). [The loader](../src/core/save.ts)
refuses pre-finance saves through v27 and future saves. Being in range does
not guarantee the content is valid or that the title offers Continue.
The regular player flow opens League careers. The [Classic classifier](../src/core/classicSave.ts)
also recognises retired saves that the compatibility tests can still read.

When a persistent change needs a new format, update the relevant version
constant, state type and initialisation. Preserve the original on migration.
Follow the actual dispatch in `migrateChecked`. A League career follows its
own compatibility branch and [League validation](../src/systems/leagueEntryValidation.ts).
The general path validates the declared input and follows the explicit
`from` and `to` values in `MIGRATIONS`. Version 51 advances directly to 53.
Version 52 was never issued.

Add tests for the prior format, the current state and the next playable action
after reload. [Historical fixtures](../tests/fixtures/saves/README.md) are
immutable. Add new captures alongside them. Some prove refusal and byte
preservation, others exercise supported loads, advancement, decisions or
[parked matches](../src/systems/liveMatchRecord.ts). See the [validation
and recovery rules](specs/save-validation.md) before editing any of these paths.

### 4.1 Mutation ownership and operation effects

UI owns a selected row/slot, a name or kit draft, an open modal, sorting and display
state. Confirming a persistent change must use the existing system/core operation
that owns validation and game rules. A shared calculation alone does not make a
screen the owner of the resulting gameplay mutation.

Two existing contracts are valid: an operation commits to the store, or a pure
operation returns a patch for the caller to apply. `setState` is a shallow merge
and publishes `state:changed`; it does not validate rules, deep-merge nested objects,
persist a save, book finance, or offer Undo. Applying a returned patch is permitted;
rebuilding its rules or reapplying a committed operation's effects in UI is not.

For each operation, keep its effect ownership explicit. Current examples:

| Operation | State/rule owner | Persistence owner | Notifications, finance and Undo |
|---|---|---|---|
| Player rename | `renamePlayer` in `src/systems/rename.ts` validates and returns a patch or no change; the player page applies that patch with `setState` | `src/ui/screens/player.ts` calls `save(getState())` after a changed patch | Player page deliberately redraws without a toast; no money movement or Undo is part of rename |
| Club rename | `renameClub` in `src/systems/rename.ts` returns the coordinated club/league patch; the kit screen applies it | `src/ui/screens/kit.ts` calls `saveGame(getState())` (its imported save alias) | Kit screen emits the success toast only for a changed patch; no finance effect or Undo |
| Signing from Recruit/player page | Existing `signWithUndo` in `src/systems/undo.ts` calls `signPlayer` in `src/systems/freeagency.ts`; the latter checks funds/capacity, spends the fee and commits squad/pool/optional lineup changes | Neither operation directly saves; existing autosave owns persistence (§4.3) | `signPlayer` emits `player:signed` and money effects; `toast: false` suppresses its ordinary toast so `signWithUndo` offers one Undo toast. Undo restores eligible state and books a reversing money movement |

`spendMoney`/`earnMoney` in `src/data/club.ts` emit `money:changed`;
`registerFinanceSystem` in `src/systems/economy.ts`, installed once by `main.ts`,
books that movement. A caller must not also deduct the fee, emit the same money
event or update the finance ledger. `src/systems/undo.ts` owns eligibility, expiry
and reversal for its supported operations; the toast only invokes it. Undo offers
are in memory, expire after five seconds, and end on advance, match start or reload.
Do not add Undo to an operation that has no such contract merely to match a screen.

A changed patch must be applied once, with the operation's assigned save and
notification path; a refused/no-change result must not charge, announce success or
create an Undo offer. Preserve existing persistence timing, including held-week
protection, rather than adding a second generic save/notification layer.

The remaining gameplay gaps inventoried for [#526](https://github.com/ch-leon/nrl-sim/issues/526)
now use these existing owners. Pure calculations (`autoPick`, `resolveLineup`,
`placeAt`, `swapSpots`, `setKicker`, `setCaptain`, `setTactics`, `togglePlay`,
`addPotm` and the season-review builders) remain pure. Their existing exports are
retained, including re-exports of moved builders from the season-review screen
and `isValidDesign` from the kit screen.

| Operation | State/rule owner | Persistence owner | Other effects |
|---|---|---|---|
| Coach lineup edits from Lineup/player, including render-time reconciliation | Pure rules in `systems/lineup.ts`; `setRotation` and `autoPickKeepingPlan` now own the formerly hand-built rotation/auto-pick rules. `commitLineup` commits a changed result once | `commitLineup` calls the existing guarded `save` immediately after the write; an identical result neither writes nor saves | No money, notification or new Undo; auto pick keeps the existing roles, tactics, rotation and plays |
| Take/leave a set play, from either screen | `takePlay` in `systems/playbook.ts` uses pure `togglePlay` and `ownedPlays` | Successful picks use `commitLineup`; refused picks do not save | One existing info toast on refusal; no success toast, spending or Undo. Buying still uses `buyPlay` and the Playbook screen's one immediate save |
| Confirm kit draft | Pure `changeKit` in the club identity/colours owner, `systems/rename.ts`, validates with the moved `isValidDesign` and returns the kit patch using the designer's displayed primary colour | Existing autosave; no new immediate save despite the button's wording | UI applies the returned patch once, emits the unchanged success toast and closes; draft/preview and registry sync remain presentation |
| Upgrade facility | `upgradeFacility` in `world/placement.ts` reads the live facility, checks level/funds, uses `upgradeCost` and `spendMoney`, and writes the level | Existing autosave; no immediate save | One money event/finance booking and success toast. No upgrade Undo; an existing build Undo remains subject to its unchanged eligibility check |
| Full-time award | `recordMatchAward` in `systems/stats.ts` computes the award and counts it for the player's club | Existing settled-week autosave | No new listener, toast or save. The report invokes it at its original listener position, before downstream result/rollover handling |
| Season review | `registerSeasonReview` in `systems/stats.ts` owns pure builders and history write; the screen's existing init entry registers it | Existing rollover/autosave | Named hooks remain at orders 1 and 15. UI still owns the season-ended toast/modal and its unsubscribe |
| Match-affecting settings | Narrow `setMatchSettings` core operation merges `coachCalls`/`liveRivals`, preserving other settings | Settings UI retains its one immediate guarded save per change | No new rules, notification, spending or Undo |
| Settings opt-out from staged unlocks | `openAllUnlocks` in `systems/unlocks.ts` | Existing autosave | Same confirmation UI; no new notification or immediate save |

#### UI/presentation mutation inventory (#526)

This inventory was taken against `origin/main` **8de9cb3** before the cleanup;
`file:line` entries below refer to that revision so moved/deleted sites remain
reviewable. It covers `ui/`, scenes, match views, FX and the boot/developer
lifecycle. Returned rename patches already met §4.1 and were retained. The
settings sheet's two gameplay toggles and unlock opt-out were additional gaps;
the six initially reviewed screens were not assumed exhaustive.

| Original call site (`src/` prefix) | Classification | Result / intentional exception |
|---|---|---|
| `ui/screens/lineup.ts:347` | gameplay | Coach edits/reconciliation now commit through lineup; inline rotation (`388`) and auto-pick preservation (`657`) moved into pure lineup operations |
| `ui/screens/player.ts:518` | gameplay | Roles now use lineup's shared commit/save owner |
| `ui/screens/player.ts:617` | gameplay | Intentional application of `renamePlayer`'s returned patch; UI keeps the one immediate save and redraw, no toast |
| `ui/screens/playbook.ts:144` | gameplay | Both play-pick screens use `takePlay`; pure ownership/limit checks retained |
| `ui/screens/kit.ts:103` | gameplay | Intentional application of `renameClub`'s returned patch; UI keeps one save and changed-only toast |
| `ui/screens/kit.ts:167` | persistent preference | Cosmetic career kit applies the validated club identity operation patch; no immediate save added |
| `ui/screens/build.ts:299` | gameplay | Upgrade rule, spending and notification moved to placement owner |
| `ui/screens/matchReport.ts:461` | gameplay | Award decision/tally moved to stats, called at same event position |
| `ui/screens/seasonReview.ts:180` | gameplay | Review builders and rollover history write moved to stats |
| `ui/screens/rivalSquad.ts:261` | gameplay | Intentional application of pure `renameClub` patch; same immediate save and changed-only toast |
| `fx/audio.ts:414`, `:420` | persistent preference | Audio engine's volume/mute boundary; state write only, same autosave timing |
| `fx/audio.ts:707` | gameplay / persistent preference | Gameplay toggles now use core operation; UI helper narrowed to key moments, weekly summary, team letters and text size; each retains immediate save |
| `fx/audio.ts:812` | gameplay | Unlock opt-out moved to unlock system, preserving autosave timing |
| `ui/tutorial.ts:265`, `:329`, `:665`; `ui/expansionIntro.ts:14` | persistent preference | Tutorial completion/seen hints/replay reset stay in their presentation boundary, preserving nested settings and existing autosave |
| `scenes/MatchScene.ts:1217` | persistent preference | Playback speed only; state write and existing autosave, no sim speed/RNG change |
| `main.ts:157`, `:163`, `:169`; `ui/title.ts:256` (lifecycle entry) | lifecycle | Existing load/new-career/slot flow, intentionally unchanged and outside this cleanup |
| `labs/devCareer.ts:249`, `:255` | lifecycle | Developer preset's tutorial/playback preference and system-produced lineup result, intentionally unchanged under #519 and parallel save/lifecycle ownership |
| `ui/screens/matchOverlay.ts:109`, `:154`, `:159` | ephemeral UI | Reducer/score/tackle updates affect copied or overlay-local `LiveState`, not `GameState`; retained for #527 |
| `ui/screens/lineup.ts:333`, `:451`; `ui/screens/kit.ts:82`, `:89`; `ui/screens/playbook.ts:162`; `ui/screens/player.ts:577` | ephemeral UI | Local selected slot, roles, kit/name drafts, folded sections and rename mode; retained in UI |

The direct-assignment and mutating-array audit found no additional direct nested
career writes in these presentation paths: render models, copied sort/filter
arrays, match-view popup/particle objects and in-memory finance summaries are
presentation data. Match playback's existing engine/recorder/result authority is
the separate §6.1 seam (#524), and the overlay's LiveSim calls remain in #527's
owned file; neither is moved here. Lifecycle import/export and names-file calls
continue through existing save APIs (§4.3), with no edits to save/title/boot or
developer-career code. No new storage adapter, schema or save version is needed.

### 4.2 Persistent preferences

Small presentation-only preferences may remain in their dedicated settings
boundary. For example, `src/fx/audio.ts` owns audio controls and the settings sheet:
volume/mute use `setState`, and the sheet's settings patch helper also calls `save`;
`src/ui/textSize.ts` translates the saved text-size choice into presentation.
These use the same save/held-week rules as other callers; they are persistent
preferences, not ephemeral UI state.

This exception is limited by meaning, not by the field name `settings`. Difficulty,
lineup, training, match rules, money, ownership and save data are not presentation
preferences. The settings sheet routes its match-affecting choices (coach calls and live
rivals) through the narrow core operation in §4.1; its presentation patch helper
accepts only presentation fields. Keep rule changes with the existing system/core
owner and its validation/effect contract. Preserve other settings fields when
applying a presentation preference, because `setState` replaces nested objects.

### 4.3 Local persistence and asynchronous storage

`src/core/save.ts` owns serialisation, migration/validation and the synchronous
`save`/`load` contract. `LocalSaveStore` in `src/core/storage/local.ts` writes the
local payload synchronously; metadata is a sidecar coalesced in a microtask, not a
promise that callers must await before the career is saved. `setState` alone is
not a disk save. Existing `enableAutosave` wiring saves settled weeks, changes
before the next week's hooks, and on page hide/visibility loss. Callers with an
explicit immediate-save contract, such as rename above, retain it.

`save` refuses a held week, an imported-over active slot and locked career writes;
never bypass it to write a half-ticked state. Preserve the week-start save plus
live-match sidecar contract (§5). Preserve normal/developer career namespace
isolation (`setCareerNamespace` in `storage/local.ts`, selected by the existing
Labs career flow), stable keys in `src/core/storageKeys.ts`, and existing save
bytes/schema. Keys are historical identifiers, not branding or folder names.

The title can inspect slots without authorising a save. On browsers with
Web Locks, [one writer](../src/core/storage/writerSession.ts) holds each
open career by namespace and slot. Another tab stays on the title with a
retry message and can still open a different slot. Continue re-reads the
source with `loadCareer`. The exact-byte guard still applies whether Web
Locks are available or not. See [the title flow](../src/ui/title.ts).

On visibility loss the game checkpoints match progress before attempting
the career save. A trusted `pagehide` also flushes metadata and releases
ownership. Returning from the browser's page cache reloads the document
after release. On iOS the [native mirror](../src/core/storage/nativeMirror.ts)
keeps a second copy of selected keys. Operations needing durable confirmation
use a [separate checkpoint](../src/core/storage/nativeCheckpoint.ts).

`SaveStore` in `src/core/storage/types.ts` allows `MaybePromise` results for future
adapters, but current save callers require `SyncSaveStore`. That interface does
not automatically make `save`, `load`, title flows or week hooks async. Remote or
native storage requires an explicitly designed caller boundary; replacing the
local store with a promise-returning adapter is not a transparent substitution.
Keep local saves available without a remote service. `RemoteSaveStore` is currently
an interface: future menu-driven sync must use conditional writes and the pure
conflict resolver, preserving unknown/newer payloads rather than overwriting them.
See [commercial saves](specs/commercial-saves.md#what-shipped) and its
[conflict rules](specs/commercial-saves.md#conflict-rules--resolvesaveconflictlocal-remote).
No storage migration or new adapter is introduced by this contract.

## 5. EventBus (src/core/events.ts)

`export const bus = new EventEmitter()` (tiny custom typed emitter, no Phaser import).

```ts
export interface Events {
  'state:changed': GameState;
  'week:advanced': { week: number; season: number };
  'season:ended': { season: number; ladderPosition: number; premiership: boolean };
  'money:changed': { delta: number; reason: string; balance: number };
  'facility:placed': PlacedFacility;
  'facility:removed': { facility: PlacedFacility; undo: boolean }; // a build taken back by the Undo (#370)
  'player:signed': Player;
  'player:unsigned': { player: Player }; // a signing taken back by the Undo (#370)
  'match:started': { fixture: Fixture; home: TeamSheet; away: TeamSheet; live: LiveMatchData }; // no result until full time
  'match:event': MatchEvent;          // re-emitted during playback pacing
  'match:finished': { fixture: Fixture; result: MatchResult };
  'match:parked': { tick: number }; // Save & exit: the week stays held; Resume match continues play
  'board:sacked': { season: number; reason: string };
  'bankruptcy:warning': { balance: number; forcedSales?: string[] }; // after the week's forced sales (N12.5)
  'ui:notify': { text: string; kind: 'info' | 'success' | 'danger'; quiet?: boolean; match?: boolean; ms?: number;
                 action?: { label: string; run: () => void; enabled?: () => boolean } }; // action: the 5s Undo (#370)
  'commercial:demoEnded': { season: number; week: number }; // commercial flag on only (#362)
}
```

Week tick pipeline order (`core/time.ts`, fixed): 0) a change made since the last save
is saved (never a held week; QA finding 21) → 1) training gains → 2) injuries tick →
3) economy (wages, income) → 4) match of the round (headless on fast-forward, else
hand off to MatchScene) → 5) ladder update → 6) free agent pool refresh (every 4 weeks) →
7) autosave → 8) emit `week:advanced`.

### Held weeks and match recovery

The player's match holds the week at step 4: matchday calls
`ctx.hold()`, the later hooks wait, and at `match:finished` matchday applies the live
sim's result and calls `resumeWeek()`, so the ladder, finals and season end see the
match the player watched. Every hold needs its own `resumeWeek()`. With *Rival matches
played out* on (`settings.liveRivals`), the rival round plays in a Web Worker
(`systems/rivalRound.ts`, `systems/matchWorker.ts`) and holds the week too. A small
record beside the save slot (`systems/liveMatchRecord.ts`: seed, calls, plan changes,
tick) lets a match killed mid-way resume within 2 seconds of match time; Save & exit
parks the match. Tap [**Resume match**](../src/ui/hud.ts) to continue. A held week is never written to the save.
Export during a hold writes this week's week-start save plus the live-match record,
never the half-ticked week, and refuses when that save is missing or from another week
(`downloadSave`). Deleting the slot or starting a new game in it drops the record.
A successful import installs the file's record or clears the slot's record when
the file has no match. The outgoing career loses permission to write to that slot,
including during a queued kick-off. The page keeps its slot lease until it exits.

Live-match compatibility (#524) is separate from career `SAVE_VERSION`
and the build SHA. `systems/matchEngineIdentity.ts` owns the explicit revision:
bump it whenever simulation code, RNG consumption/order, default tuning, rule
interpretation, relevant sheet/input derivation, AI or result recording can change
reconstruction. Visual-only changes do not bump it. The identity also fingerprints
the selected content-pack id, actual `NINES` rules and configured field/set size;
display words, colours and art are excluded. Keep this rule when changing match code.

Only matching engine identity, half length, season/week, fixture teams/round and
seed allow persisted calls, plans, controls and tick to resume. Missing, malformed
or mismatched identities restart only that fixture at kick-off using the existing
week-start path. The match toast explains once that an update may discard nearly
the whole watched fixture; the two-second checkpoint bound applies only to
compatible recovery. Save & exit uses the already-held week without rerunning
training/wages; reload and imported exports reconstruct from the saved week start.
Sidecars are replaced only after the fixture's sheets/options and held-week
continuation exist. Export/import carries identity and accepts historical missing
identities via that fallback, using the existing save preservation/validation path.
All record reads/writes retain normal/developer namespace isolation. Invalid
record inputs cannot cross the boundary; they are never replayed.

### Week advance

Play Week advances one week. [Boot](../src/main.ts) also
exposes the multi-week controls to test builds with `VITE_E2E_ADVANCE_PROBE=1`
and the E2E hooks enabled. [Fast-forward](../src/core/advance.ts) calls
`advanceWeek()` once per week, yields for painting and **Stop**, and checks
[the stop rules](../src/core/advanceRules.ts) after each week.
In a browser a fast-forwarded match plays headless in the Worker
(`systems/matchJobs.ts`); Node, tests and the soak play in place with the same result.

**AU Classic finals** (weeks 25–27). After the ladder step of week 24/25/26 the fixtures system
appends the next knockout round (QF 1v8/2v7/3v6/4v5, SF re-seeded, GF). A final level
at full time goes to golden point (N9.4); still level, the higher seed goes through. A
league round level at full time plays the same golden point; still level, it is a draw.
Finals stamp the fixture only; the ladder stays the regular-season finish.

## 6. Match simulation contract (src/match/, types in src/sim/events.ts)

Every match the player's club plays is played on the live match sim (BAK-207,
`docs/specs/BAK-207-live-match-sim.md`): eighteen bodies on a 20 Hz fixed-step
clock, rugby league Nines rules, the tackle contest, tactics, traits, fatigue,
weather and coach calls (rules and every knob: BAK-208 and
`docs/specs/BAK-208-tuning.md`). The sim is `LiveSim` in `src/match/league/live.ts`,
built in layers under `live/` (§2). Rival-vs-rival fixtures use the cheap score model
in `systems/fixtures.ts` unless `settings.liveRivals` is on (off by default, N9.2);
a fast-forwarded week keeps the cheap model either way.

```ts
// src/match/league/sheets.ts — what a side takes onto the field
export function teamSheetFromSquad(players: Player[], clubId: string, name: string,
  colors: [string, string], selection?: Selection): TeamSheet; // the coach's lineup (#69), else best fit nine + a bench
export function teamSheetFromRival(club: RivalClub): TeamSheet;

// src/match/league/match.ts — a whole match, headless
export function runMatch(home: TeamSheet, away: TeamSheet, opts: RunMatchOptions): MatchResult;
// RunMatchOptions: seed, weather, injuryRate, length, calls (#73), controls (Labs),
// aiCoach (N9.6), goldenPoint (N9.4), plans (N11), breakRuleSides (N13.5),
// difficultyEdge (N12.2)

// src/sim/events.ts — the result every system reads (season, ladder, stats, overlay)
export interface MatchResult {
  homeScore: number; awayScore: number;
  events: MatchEvent[];                       // t = match minute off the sim clock
  stats: { possession: [number, number]; tackles: [number, number];
           errors: [number, number]; tries: [number, number] };
  weather: WeatherKind;
  momentumTimeline: { t: number; value: number }[]; // -100 (away) .. +100 (home)
  injuries: MatchInjury[];                    // matchday applies them at full time
  calls?: { made: [number, number]; paid: [number, number] };
}
```

- **Deterministic:** a match is `{ seed, sheets, calls[], plans[] }` plus the options on
  `runMatch`. The same inputs give the same match, tick for tick. Any new dice roll
  reshuffles every seed's match, so changes are judged on averages over many seeds
  (the balance harness, `balance/README.md`).
- **One sim, two drivers:** `runMatch` plays to full time headless (fast-forward, the
  balance harness, tests). `LivePlayback` (`src/match/view/`) runs the same `LiveSim` as
  the player watches, takes the coach's calls, and builds the result with the same
  recorder, so the match on screen is exactly the match that counts.
- **The view's layers** are told the frame and draw; none of them is the sim:
  `liveView` (bodies, ball), `popupLayer`, `kickLayer`, `traitLayer`, `contestLayer`,
  `zoneLayer`, `wrestleBar`, `sprintLayer`, `controlsLayer`, and `legsLayer` (the lab's).
  `commentary` writes the match's commentary lines (spoken-commentary and match-report text; there is no on-screen strip). The instant replay (`replay.ts`) re-plays the seed
  with `replayRange` in the Worker; nothing it draws is read back by the sim. The DOM
  overlay (`ui/screens/matchOverlay.ts`) is the scoreboard, controls and full-time
  actions; while it is up only toasts flagged `match: true` show (`src/ui/toasts.ts`).
- **Cost:** a 2 × 9:00 match is 21,600 ticks, about 300 ms headless in Node. In a
  browser none of it runs inside a tap: fast-forward, Skip and live rival rounds play
  in a Worker, and the match art is painted ahead in another.
- Callers' sheets are never mutated. The sim only reports injuries; matchday applies
  them at full time.

### 6.1 Worker inputs and result authority

Workers receive explicit serialisable (structured-cloneable) inputs, not a live
store, DOM nodes, Phaser objects, callbacks or service clients.
`MatchJob` in `src/systems/matchJobs.ts` carries `home`, `away` and `opts` (including
seed); `src/systems/matchWorker.ts` runs `runMatch` and returns `MatchResult[]` in
request order without reading `GameState`. Replay requests likewise supply sheets,
options, seed and tick range. The existing worker failure/timeout path runs the
same jobs locally; remote availability never decides whether a fixture can finish.

The official result comes from simulation and its recorder, never pixels, frame
rate, animation completion, DOM scores or a replay. Headless `runMatch` and live
`LivePlayback` use `LiveSim`/`MatchRecorder`; live playback currently drives that
sim and emits `match:finished` from the recorded result (or the headless Skip
result). `src/systems/matchday.ts` owns applying the player result and resuming the
held week. Draw layers and instant replays cannot overwrite the fixture or apply
season/finance effects a second time. Coach calls and plan changes are explicit
simulation inputs; cosmetic presentation choices must not consume its RNG.

## 7. Rendering conventions

- Phaser config (`main.ts`): `pixelArt: true`, `roundPixels: true`, background `#0e1630` (`BRAND.colors.app`).
  The game disables Phaser's unused Pre FX pipeline to avoid allocating its render targets
  and compiling its shaders at startup. Enable the pipeline before using a Phaser Pre FX effect.
- Pixel density (#627, `src/world/density.ts`): the canvas renders at the screen's
  `devicePixelRatio` (at most 2; a 3× screen at 1.5) in `Scale.NONE`, a backing store of CSS size × density shown
  at CSS size. Game units are canvas px: pointer x/y, camera width/height and camera zoom.
  A camera's zoom in CSS terms is `cssZoom(cam)` (`src/world/viewport.ts`); anything kept
  screen-sized (pop-ups, name tags, bars) scales by `1 / cssZoom`, CSS px from the DOM are ×
  `screenDensity()`, and `CameraController` zoom ranges and drag threshold are CSS values it
  multiplies by the density. The match camera only sits at whole numbers of canvas px per art px.
- Iso projection (`src/world/iso.ts`): `screenX = (gx - gy) * TILE_W/2`,
  `screenY = (gx + gy) * TILE_H/2`; depth = `screenY` (+1 for objects on tile).
- Grounds textures (BootScene → `registerGroundsArt`, `src/art/grounds/`): tiles
  (`tile-grass*`, `tile-dirt`, `tile-path`, `tile-highlight-ok|bad`), edge overlays,
  the surround, the manager (`char-idle-<dir>`, `char-walk-<dir>-<frame>`),
  `facility-<defId>-<level>` for levels 1–3, and decor. Boot paints only the placed
  facilities; any other is painted on first show (`ensureFacilityTexture`) or in idle
  slices (`paintFacilitiesWhenIdle`). Grounds canvases are painted before Phaser
  registers them. The floor keeps its canvas and updates the texture when paths change.
- Building uses `src/world/placement.ts` for build, move and upgrade commands.
  `src/world/facilityOperations.ts` handles footprint checks, demolition and refunds.
  `buildFeedback.ts`, `ghostPreview.ts` and `buildFx.ts` handle the tinted ghost,
  scaffolding and pop-in. The animations respect `prefers-reduced-motion`.
- Grounds life (`src/world/groundsLife.ts` plans, `src/scenes/groundsLife.ts` draws):
  a capped, seeded cast of players, staff and fans walking the grounds. Presentation only.
- Kits (`src/art/match/kit.ts`, `kitClash.ts`): `GameState.kit` registers with
  `setKitDesign`, so everything that dresses a player wears it; the away side switches
  strip on a clash. Behind `FEATURES.cosmeticKits`.
- Match textures (`src/art/match/`): generated per match and freed on shutdown. The
  kit-dependent art (`fixtureArt.ts`) is painted ahead for the next fixture by the art
  worker (`artWorker.ts`, scheduled from `scenes/matchArtAhead.ts`) and uploaded a
  texture per idle slice.
- Title picture (`src/scenes/titleScene.ts`, installed through `src/ui/titleArt.ts`): the art
  worker paints the ground (`src/art/match/titleGround.ts`), the players are drawn in idle
  slices, and both fade in once ready. The title never waits for it and works without it.
- Match atmosphere (`src/fx/atmosphere.ts`, pure `src/art/match/atmosphere.ts`):
  per-fixture lighting and the result's weather drive the light map, haze, glows and
  rain/wind emitters. The weather follows a Reduce Motion change during the match.
- Match readability (`src/world/readability.ts`): situational zoom, carrier ring, name
  tag, ball trail. Presentation only.
- Scene keys: `'Boot'`, `'Grounds'`, `'Match'`. Only one world scene active at a time;
  switch via `this.scene.start(...)`. UI overlay is DOM and persists across scenes.

## 8. Testing & quality gates

- Vitest: `npx vitest run` runs every spec under `tests/`. Pure logic (data models,
  systems, sim, art generators) must have unit tests; Phaser-bound code is covered by
  the browser runs below.
- `npm run build` (tsc + vite build) must pass with zero TS errors, strict mode.
- No `any` unless interfacing with Phaser types that require it; justify with comment.

CI (`.github/workflows/`):

| Job | When | What |
|---|---|---|
| `check` | every PR, `main` | verdict over `check (typecheck, build)` (tsc, build, bundle size) and `check (unit qa / edge race / 1/3 / 2/3 / 3/3)` (vitest, sharded) |
| `webkit (<group>)`, `webkit` | every PR, `main` | `npm run e2e:webkit -- --group <group>` for match, text, screens, portrait; `webkit` is their verdict. Screenshots: the `e2e-webkit-<group>` artifact, 7 days |
| `apk` | PRs touching the Android side only (`android/**`, `capacitor.config.ts`, the two Android workflows), `main` | Android test APK (`android-apk.yml`), plus an unsigned Play bundle check on PRs; publishes the release only from `main` or a manual run |
| `aab` | manual run or a `vX.Y.Z` tag only | signed Play Store bundle (`android-aab.yml`), the `nrl-sim-play-aab` artifact |
| [QA](../.github/workflows/qa.yml) `qa`, `career-agency`, `perf` | nightly and on demand | simulations and browser playthroughs, paired career checks and the [phone budget](../scripts/perf-budget.json) (the web build, then the native app build's match playback) |

`balance.yml` re-runs the standard balance plan on match-code changes to `main`;
`pages.yml` deploys `main` to GitHub Pages; `deploy-dev.yml` deploys `main` to the
Cloudflare Pages dev site and `deploy-prod.yml` deploys a `vX.Y.Z` tag to prod with
Developer settings switched off (`docs/deployment.md`).

## 9. Known constraints

- The design docs the early tickets cite were never in the repo; where a ticket defers
  to them, this document and the ticket's spec in `docs/specs/` are authoritative.
- BAK-170 duplicates BAK-172 — BAK-172 is canonical.
- Monetisation: see `docs/specs/commercial-entitlements.md` and
  `docs/specs/commercial-saves.md`. Everything commercial is behind the `commercial`
  flag, off unless the build sets it.
