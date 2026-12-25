# Club dock: five tabs, an inbox, and clear grounds

Replaces the dock CLUB · SQUAD · LEAGUE · BUILD · OFFICE and the chips pinned on the grounds. Status: shipped (all three issues). Decided by Leon, 12 December 2026, after clicking through the prototype. Issues: [#1377](https://github.com/ch-leon/nrl-sim/issues/1377), [#1378](https://github.com/ch-leon/nrl-sim/issues/1378), [#1379](https://github.com/ch-leon/nrl-sim/issues/1379), in that order.

**Before you start:** read `AGENTS.md`, `CLAUDE.md` and `docs/hub/`. Branch from the latest `main`.

**Design reference:** `docs/design/dock/prototype.html`. Open it in a browser. It is a clickable mock-up of the 844×390 landscape screen with a task list beside it; each task shows its route in today's game. Treat where things live, and what each tab holds, as the spec. The markup, class names, sample club and numbers are mock-up only. The prototype's portrait view does not apply: the game is landscape-only on touch devices (`src/ui/orientation.ts`).

## Why

Leon, December 2026: "Some items are hard to find (Drills). And in some places we have too many menus and options (Squad)." Also: "events sits on the top left of the screen, which I hate. It does not need to always be in your face."

Today:

- Drills, Missions, Kit bag, Plan, Plays and the weekly training focus all sit in Squad's ⋯ tray (`squadMoreControl`, `src/ui/screens/squad.ts:112`). Drills has a second door in Squad's Training button and a third in a Build popup.
- OFFICE holds up to fifteen tiles that mix the business (Finance, Sponsors, Supporters, Staff & Board), match prep (Coach calls, Playbook), records (News, History) and system options (Guide, Settings, Save & quit).
- The grounds carry a column of chips at top left (`.nrl-hub-chips`, `src/ui/hud.ts:450`): decisions, events, the board's worst objective, finals and, in Roguelite, the academy goal.

In the prototype the same nine tasks took 27 taps, and every one was found from the dock or the top bar.


## The new layout

```
top left:  resource strip, as today          top right:  [✉]  [⚙]
grounds:   (nothing pinned)
dock:      week · SQUAD · TRAINING · MATCHDAY · SEASON · CLUB      [PLAY WEEK ▸]
```

There is no new top bar. The resource strip stays top left (`src/ui/resourceStrip.ts`) and the week stays in the dock's status block; only the ✉ and ⚙ buttons are added, top right. The prototype's club name and week line in the top bar are mock-up only.

There is no home tab. The grounds are home: tapping the open tab again closes its sheet, as tapping the owning tab does today (`pick()`, `src/ui/nav.ts:328`). Back or Escape closes the current sheet. If the ⚙ menu or a Sort menu is open, the first Back or Escape closes that menu and returns focus to its opener. Tab, Shift+Tab and the arrow keys stay within the open menu. [#1692](https://github.com/ch-leon/nrl-sim/issues/1692)

| Tab | Segments at the top of the sheet | Comes from today |
|---|---|---|
| **SQUAD** | Players · Recruit | Squad list and Recruit. The ⋯ tray and the Training button go. The view switch (Pitch / Cards / List) loses Pitch, which is now MATCHDAY ▸ Lineup. The stat-points number badge on the tab stays. |
| **TRAINING** | Drills · Kit bag | Drills is a new screen that opens in every mode. The weekly focus buttons (from the ⋯ tray and the Training dialog) are at its top. Below them, only when the club loop is on, is the Drills screen's content. `openDrillsScreen` and `openKitBagScreen` open nothing outside the club loop (`drills.ts:70`, `kitBag.ts:32`), so neither can be the tab's screen on its own. The Kit bag segment shows only when the club loop is on. |
| **MATCHDAY** | Lineup · Game plan · Plays | Lineup (today Squad's pitch view). Game plan and Plays are today pop-ups (`openPlanSheet`, `openPlaysSheet`, `src/ui/screens/lineup.ts:768`, `:826`) and become screens. Game plan gets a "Coach calls ▸" link (new; it opens the Coach calls screen); Plays keeps its "Playbook ▸" link. |
| **SEASON** | Events · Fixtures · Ladder · History | Events is a new screen that opens in every mode. The event list (`src/ui/eventOpportunities.ts`: skills camp, contests, Open Cup; today a pop-up from the grounds) is at its top. Below it, only when the club loop is on, are the Missions screen's sections (`src/ui/screens/missions.ts`: who's away, offers, receipts). `openMissionsScreen` opens nothing outside the club loop (`missions.ts:243`), so it can't be the tab's screen on its own. Fixtures and Ladder (today LEAGUE). History (today an Office tile). |
| **CLUB** | A tile sheet like today's Office: Build · Sponsors · Supporters · Finance · Staff & Board · Contracts · Kit & colours | Build (today a tab) plus the business tiles that are already in OFFICE. Status lines, locks, `shown` rules and the `FEATURES.cosmeticKits` flag on Kit & colours carry over. |

OFFICE's other tiles leave it: Coach calls and Playbook go behind their MATCHDAY links, History to SEASON, News to the ✉ inbox, and Guide, Settings and Save & quit to the ⚙ menu.

Top right:

- **✉ Inbox** opens News with the decisions waiting at its top ("Needs you", then the news list). It replaces the News tile. While a decision is pending, the button becomes a red pill reading `✉ 1 TO ANSWER`; otherwise it is a plain ✉. Unread news alone shows no badge.
- **⚙** opens a small menu: Guide, Settings, Save & quit. Save & quit returns to the title after the current career
  is safely stored. If saving is blocked or fails, the career stays open with **Retry save & quit**
  and **Keep playing**. A held week must finish before it can be saved. If a failed interval can
  only recover from the last saved checkpoint, the player can confirm **Reopen saved career**
  and discard unsaved changes.
  [#1680](https://github.com/ch-leon/nrl-sim/issues/1680)

Each tab can show the existing dot (`setDot`) when something there wants a look: SQUAD for contracts ending (as today), MATCHDAY when fewer plays are picked than allowed, SEASON when an event or mission is on offer or finals start, CLUB when a sponsor is ready to sign. Dots don't roll up into counts.

## Rules

1. **Nothing is pinned to the grounds.** `.nrl-hub-chips` goes, and each chip moves:
   - Decisions card → the ✉ pill and the PLAY WEEK state (rule 2).
   - Events · View all → SEASON ▸ Events, with SEASON's dot.
   - Board chip → the goals block (rule 3).
   - Finals / Minor premiers card → the top of SEASON ▸ Fixtures, with SEASON's dot.
   - Roguelite academy goal → the goals block, under the board's goals.
   The resource strip, the week-start motion and the Card Week hand tray stay; they are not chips.
2. **A decision that falls due turns PLAY WEEK red.** The red state is for decisions whose default this advance would take (`advanceAsk(...).due > 0`, `src/ui/decisions.ts:184`). Then the button reads `ANSWER 1 FIRST ▸` (or `ANSWER 2 FIRST ▸`), with the first due decision's title as its sub-line, and one tap opens the decisions popup (`openDecisions`), skipping today's "A decision is waiting" dialog. The popup's `then` button reads "Play week ▸", and it gets a second button with today's proceed wording ("Take the default and advance" / "Take the defaults and advance") so the defaults stay a choice.
   - A decision with weeks left does not turn the button red. The button keeps today's small red count and the ✉ pill shows it. The tap plays the week: the old ask ("Advance, answer later") came up every week until he answered, and went with #100. A run of several weeks still asks.
   - Contests and the derby are not decisions here: RESUME MATCH, CHOOSE LEAGUE and CONTEST keep priority over the red state and behave as today. The closing-events reminder still runs first, for the entries that come once a season (Skills Camp, All-Star weekend, Open Cup).
   - The prototype opens the Inbox from the red button. The game opens the decisions popup instead, because it is the existing answer screen and saves a tap.
3. **The board's goals sit where you'd look for them.** A "The board wants" block lists every objective that `boardChip` draws from, with its state (On track / At risk / Off track) and its detail line on tap. It sits at the top of SEASON ▸ Ladder, behind the Board chip of the line over the ladder since #1651 (the chip says the worst state and shows patience as pips), and in CLUB ▸ Staff & Board. Card Week strikes and patience, and the Roguelite academy goal, go in the same block. The Staff & Board tile's status line names the worst goal ("Top 4 · at risk", attention style when at risk or off track) instead of board patience. While Staff & Board is locked (until round 4, `src/systems/screenUnlocks.ts:10`), the tile shows its lock reason as today, and the Ladder is the place to see the goals.
4. **Every screen gets its own key, and one home.**
   - Drills, Kit bag and Missions open today under the key `'squad'` (`drills.ts:245`, `kitBag.ts:175`, `missions.ts:533`). They get their own hidden keys, `drills`, `kitbag` and `missions`, so TRAINING and SEASON can claim them with `holds`. Game plan and Plays get `plan` and `plays`, SEASON ▸ Events gets `events`, and TRAINING ▸ Drills, the screen that opens in every mode, gets `training`.
   - Each tab registers under its first segment's key and holds the rest: `squad` (holds `recruit`), `training` (holds `drills`, `kitbag`), `lineup` labelled MATCHDAY (holds `plan`, `plays`), `events` labelled SEASON (holds `missions`, `fixtures`, `ladder`, `history`), and the tile sheet `office` labelled CLUB.
   - Shortcuts stay but land on the new home: a player's Gear row opens TRAINING ▸ Kit bag; a Build facility's "Open Drills" opens TRAINING ▸ Drills; the money slot opens CLUB ▸ Finance; a mission in News opens SEASON ▸ Events.
   - `nav.open(id)` and `ui:openScreen` keep working for every key, old and new.
   - Internal ids: the CLUB tile sheet keeps the internal id `office` (and `[data-nav-more]`), because `club` is `HOME_ID`, the grounds. The tab's label is CLUB.
5. **Every mode gets the same dock.**
   - In Card Week and in careers without the club loop (`clubLoopOn` false), TRAINING shows only the focus buttons and a one-line note, with no Kit bag segment. SEASON ▸ Events shows only the event list. CLUB hides Sponsors and Supporters as today.
   - The Card Week tray shows where it shows today: on the grounds and on the Squad and Lineup screens (`nav.ts:357`). Lineup now sits under MATCHDAY, so the tray follows it there.
   - Roguelite keeps its opening flow on CHOOSE LEAGUE.
6. **Analytics.** `DOCK_TABS` (`src/analytics/events.ts:12`) becomes `squad, training, matchday, season, club`. `club` now means the CLUB tile sheet (today it means the grounds), and going back to the grounds no longer sends `tab_viewed`. `dockTab()` (`events.ts:130`) maps every key to its tab: `squad`/`recruit` → squad, `training`/`drills`/`kitbag` → training, `lineup`/`plan`/`plays` → matchday, `events`/`missions`/`fixtures`/`ladder`/`history` → season, `office` → club. Note the change in the PR so dashboards aren't misread.
7. **Copy.** Game text that names a path follows the move:
   - "Office ▸ Sponsors" becomes "Club ▸ Sponsors".
   - "Squad ▸ ⋯ ▸ Missions" becomes "Season ▸ Events".
   - Check the Guide (`src/ui/guide/pages.ts`), the tutorial (`src/ui/tutorial.ts`: `TUTORIAL_END_TEXT`), News lines, Build copy, and the Developer settings wording ("Open every Office screen").

## Build order

Three PRs, one per issue, in order. Each keeps every route working and leaves the game shippable.

**[#1377](https://github.com/ch-leon/nrl-sim/issues/1377) · Dock tabs and their segments.**
- Register SQUAD, TRAINING, MATCHDAY, SEASON and CLUB (the tile sheet, internal id `office`). Drop the CLUB home button and the BUILD and LEAGUE tabs.
- Add the keys in rule 4, turn the Plan and Plays pop-ups into screens, and add the segmented header to each tab's sheet, using the Squad / Recruit control (`squadTabs`) as the pattern. Set `holds` so the right tab is marked for every key.
- Build the SEASON ▸ Events screen (`events`): the event list at the top in every mode, then the Missions sections when the club loop is on. The grounds Events chip stays until #1378 but opens this screen instead of the pop-up.
- Remove the ⋯ tray and the Training button from Squad and Lineup. Build the TRAINING screen (`training`): the focus buttons at the top in every mode, then the Drills content when the club loop is on.
- In CLUB, Build becomes the first tile. Take Coach calls, Playbook and History out of OFFICE (rule 4's links and SEASON ▸ History replace them). Guide, Settings and Save & quit move to ⚙. News stays a tile until #1378.
- Make the tutorial's Build step open CLUB and point at the Build tile (`tutorial.ts:72`, `:94`), and change its copy.
- Analytics as in rule 6.
- Update the tests and e2e scripts that find tabs, tiles or tray items by selector:
  - selectors `[data-nav-home]`, `[data-nav-more]`, `[data-squad-more]`, `.nrl-squad-more-tray`, `[data-squad-training]`, `[data-plan]`, `[data-plays]`;
  - `common.mjs` (`squadMenu`, `SHEET_EXIT`, the `'club'` helper);
  - `e2e-season.mjs`, `e2e-analytics.mjs`, `tests/ui/nav.test.ts`, `tests/analytics/analytics.test.ts`.
- Update `docs/specs/ui-broadcast-quiet.md`: the dock bullet (line 29) and sections 3c, 3d, 3e, 3h, 3i, 3k and 3l where they name the old tabs.
- Done when:
  - every screen that opened from the old dock or the ⋯ tray opens from the new dock;
  - SEASON ▸ Events opens in every mode: in a club-loop career it shows the Missions sections with nothing on offer, and in a Card Week career it shows the camp, contests and Open Cup;
  - TRAINING opens in every mode, and the weekly focus can be changed from it in a Card Week career;
  - `tab_viewed` fires for each of the five tabs;
  - the tutorial reaches its end;
  - no test or e2e script uses a removed selector;
  - `check`, the webkit shards and QA are green.

**[#1378](https://github.com/ch-leon/nrl-sim/issues/1378) · Clear grounds and the inbox.**
- Remove `.nrl-hub-chips` and move each chip as in rule 1: finals onto Fixtures, the dots on SEASON. (The event list is already in SEASON ▸ Events from #1377.)
- Add the ✉ inbox (News with "Needs you" on top) and retire the News tile.
- Add the PLAY WEEK decision state (rule 2).
- Update the tests and e2e scripts that tap `[data-decisions-chip]`, `[data-open-events]`, `[data-home-events]`, `[data-home-finals]` and `[data-academy-progress]`, and update `ui-broadcast-quiet.md` 3a and `ui-supercooked.md` 20-club-home.
- Done when:
  - the grounds show no chip in any mode;
  - with a decision due this advance, PLAY WEEK is red, reads ANSWER n FIRST, opens the decision in one tap, and taking the defaults still advances;
  - with a decision that has weeks left, PLAY WEEK is not red;
  - events, missions, contests and finals are all reachable from SEASON, in club-loop and Card Week careers;
  - checks are green.

**[#1379](https://github.com/ch-leon/nrl-sim/issues/1379) · Board goals block.**
- Add the "The board wants" block on SEASON ▸ Ladder and CLUB ▸ Staff & Board (rule 3), with Card Week strikes and the Roguelite academy goal in it.
- Change the Staff & Board tile's status line.
- Done when:
  - every objective `boardChip` could show is on SEASON ▸ Ladder from round 1, with the same state;
  - the same block is in Staff & Board once it unlocks;
  - the unlocked tile names the worst goal;
  - checks are green.

Each PR updates `docs/hub/features.md` under **Recently added**, fills in its row of the delivery table below, and puts landscape screenshots of the changed screens in the PR description (not in a commit).

## Delivery

| Issue | What | PR | State |
|---|---|---|---|
| [#1377](https://github.com/ch-leon/nrl-sim/issues/1377) | Dock tabs and segments | [#1549](https://github.com/ch-leon/nrl-sim/pull/1549) | Shipped |
| [#1378](https://github.com/ch-leon/nrl-sim/issues/1378) | Clear grounds and the inbox | [#1550](https://github.com/ch-leon/nrl-sim/pull/1550) | Shipped |
| [#1379](https://github.com/ch-leon/nrl-sim/issues/1379) | Board goals block | [#1593](https://github.com/ch-leon/nrl-sim/pull/1593) | Shipped |

## Calls made without Leon

None of these block the build, and each is easy to change after a play-test:

- **Contracts stays a CLUB tile.** In the prototype, contracts were only a "Contract ending" filter on SQUAD ▸ Players. That filter should come too.
- **Only a decision that falls due turns PLAY WEEK red.** A decision with weeks left only shows on the ✉ pill and the small count, so a long deadline doesn't cost two taps every week.
- **The red button opens the decisions popup, not the Inbox.**
- **#1379: one block, `src/ui/boardGoals.ts`.** "The board wants" replaced #1378's holding rows atop SEASON ▸ Ladder and is the whole of Staff & Board's Board segment (under BOARD · SEASON N). Each goal's state is `objectiveRisk`'s, the read `boardChip` takes its worst from, and its short detail is the chip's (`boardObjectiveLine`), so the block, the tile and the week summary agree.
- **#1379: a goal row reads its objective without the bracket** ("Finish in the top 8") over the chip's short detail ("You're 11th"), then the state chip and ▸. A tap opens the detail in place: the ladder points and rounds left, the cash and how long it lasts, or the facilities built; a finals goal adds that the grand final or the title counts. An opened goal stays open while the block redraws.
- **#1379: Staff & Board shows On track before a ball is kicked**, as the Ladder does, where it used to say Pending; a judged goal reads Met or Missed.
- **#1379: patience is in the block as pips, with Card Week's strikes under it** ("1 strike this season · last: lost by 24", or "No strikes this season") and the Roguelite academy goal last.
- **#1379: the Ladder links to Staff & Board ("Staff & Board ▸") only once it is open.** While it is locked the tile keeps its lock reason and the Ladder is the place for the goals, so there is no door to a locked screen. Staff & Board still opens on its Staff segment.
- **#1651: on the Ladder the block opens from a chip.** A line over the ladder holds the league's name and a chip each for the board ("On track", "1 at risk" or "1 off track", then patience as pips, red at two or less), the career path, and the season's cups and camps. A tap opens that block under the line and another closes it; one is open at a time and it stays open between visits. At 914×411 the ladder's rows now show without scrolling. A league still to choose keeps its heading and Choose button in view.
- **#1379: the tile's wording.** The worst goal at risk or worse reads "Top 4 · at risk" (also "Rival", "Cash", "Build") in the attention style. With every goal on track it reads "Top 8 · on track" for one goal or "All goals on track", and with no goals yet it keeps "Board patience 3/5".
- **#1378: the career path and the mini mission each have one home.** The career path was the grounds' finals card before the season ended; it is already on SEASON's league sheet beside the ladder (`buildCareerPath`), so the card goes without a copy. The mini mission on the go (the grounds' mission card) heads SEASON ▸ Events, in the club loop and Card Week, above the event list; its detail's Back returns there.
- **#1378: the finals card heads SEASON ▸ Fixtures only once the regular season is over,** as the grounds card did (finals, missed finals, eliminated, or minor premiers). SEASON's dot lights for finals only while a final is still to play.
- **#1378: SEASON's dot also lights for a mini mission on the go,** since its card moved there; its spoken label names what is open ("Season, 1 event open, 2 missions on offer").
- **#1378: in the decisions popup opened from the red PLAY WEEK, "Take the default(s) and advance" stands where "Later" was** on each card, and the cards due this advance come first. If a mini mission's last chance is also at risk, the old combined "A decision is waiting" dialog still shows, so both warnings are read together.
- **#1378: the inbox is titled "Inbox".** Its header reads Inbox (with the news filters), then the "Needs you" row (or "Nothing waiting."), then the news feed. The screen key stays `news`.
