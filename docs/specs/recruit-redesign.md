# Recruit redesign: who would make your side better

Status: ready to build. Decided by Leon, Dec 2026. Design canvas: "Big Coach — Cards", page "Recruit redesign", artboards R1 to R4. That's a private claude.ai page, so agents use the HTML copies below.

**Before you start:** read `AGENTS.md`, `CLAUDE.md` and `docs/hub/`. Branch from the latest `main`.

**Depends on:** the resource strip from `docs/specs/week-start.md` (cash shown top left, not in the dock). If that hasn't merged into `main` yet, stop and say so rather than building your own strip.

**References** (open in a browser):
- `docs/design/cards/68-recruit-redesign.html`: three still frames at 844×390.
  - R1: the default view.
  - R2: a player selected.
  - R3: All.
- `docs/design/cards/69-motion-recruit-sign.html`: the signing motion (R4), which loops every 4.6 s.

Layout, copy, states and timings are the spec. The markup and class names are mock-up only, and the player and squad names are stand-ins.

### Why
Recruit today packs six controls into one header row and hides cap room and bank in a run-on line. It offers four views (Shortlist or All, times Cards or List), and only tells you you can't afford someone once you're looking at him. It never says whether a player would improve your side. The redesign answers "who would make my side better, and can I sign him now?" first.

### Scope
- This is a change to the screen only: `openRecruitScreen` in `src/ui/screens/recruit.ts`, plus its styles.
- No change to the free-agent pool, discovery, prices, wages, cap rules, scouting or special recruits. The fixed-player catalogue work in `docs/specs/one-league-world-and-fixed-players.md` owns the pool.
- No save change. No match RNG change.

### Changes

**1. Header: two short rows**
- **Row 1:**
  - The Squad / Recruit switch (`squadTabs('recruit')`).
  - The position filter (All · Halves · Hooker · Forwards · Backs, as today).
  - On the right, two small gauges:
    - **Cap room** shows the amount, with a bar. It turns amber when room is under about a quarter of the cap.
    - **Squad** shows `24/30`, with a bar.
- **Row 2:**
  - **Which players**, a segmented switch with counts: `Upgrades 5 · Can sign 11 · All 24`.
  - The muted discovery text ("next discovery in 2 weeks", or today's league-choice text).
  - Then on the right: a small Cards / List icon switch, `Sort ▾`, and `Send the scouts` with its price (today's button, rules and confirm, unchanged).
- The run-on summary line (`sub`) goes. Its tooltip facts move to the gauges' titles. The bank is in the resource strip.

**2. Which players**
- **Upgrades** is the new default. It lists players you can sign right now (`recruitAffordable` in `src/ui/recruitShortlist.ts`) whose signing projection places them in the nine ahead of someone in your current 13. Injured, suspended and away prospects show why they are unavailable. They and bench-only signings remain discoverable in Can sign and All. For paired positions, the fit line names the player in the projected signing slot; Coach's Pick ordering keeps the original best-fit gain. Biggest gain first.
- **Can sign** lists everyone `recruitAffordable` allows.
- **All** lists the whole discovered pool, as today's full view.
- **The Shortlist view goes.** Upgrades replaces it.
  - Keep `recruitShortlist`'s Coach's pick: the biggest affordable gain.
  - Keep pinning: Bush Bus finds first, then the scouts' new faces, as today.
- **Sort** options are `Gain` (new, the default in Upgrades and Can sign), `OVR` (the default in All), `Fee` and `Age`.
- **Menu lifetime (#1252).** Squad and Recruit keep their own sort choices and menu contents, while the anchored tray shares positioning, outside-click and Escape dismissal, resize handling and idempotent listener disposal. Escape restores focus to the trigger; screen teardown disposes open menus.
- **The last tile** in Upgrades is a dashed tile that counts what's left: "6 more can sign" (switches to Can sign) and "13 out of reach in All" (switches to All).
- **Empty Upgrades:** "No upgrades you can sign today. Can sign has depth and young ones."

**3. The card's fit line**
- Every player card gets one fit line under its facts, worked out from the same `gain()` logic `recruitShortlist` uses (`resolveLineup`, `effectiveRating`, `positionFit`). Lift it into an exported helper with tests.
  - `Starts: +7 on Brady at CE` (green): he'd beat the current starter at his best-fit slot. Name the starter's surname and use the short position code.
  - `Grows to ★★★★ · depth now` (gold): 23 and under, would not start, today's `growsToText`.
  - `Depth: 4th prop` (plain): would not start; his rank at that position counting your squad.
  - `Wouldn't start: 3rd winger` (muted): would not start and adds nothing at that position.
- **The card's money is labelled:**
  - The foot says `Fee $22k`.
  - The facts say `Wage $24.5k/season`.
- **Badges** leave the portrait clear. Coach’s Pick sits beside Player in the card header. Found by, New and Academy sit with the facts. Keep the reasons and the price in the card’s accessible description ([#1414](https://github.com/ch-leon/nrl-sim/issues/1414)).
- The headline trait moves off the card face into the sign bar (below).

**4. Can't sign: say how far**
- Keep today's refusals, but add how far off he is:
  - `OVER CAP · $500 short of room`
  - `NEED $3.8k · about 2 weeks away`. Reuse today's reach maths (`weeklyIncome`). Write just `NEED $3.8k` when income can't tell.
  - `SQUAD FULL`
- These cards only appear in All.

**5. The sign bar**
When a card is selected, the bar replaces the dock (as today's Cards view does). On a landscape phone where the dock stands down the left as a rail (#1633), the rail stays and the bar is the sheet's own foot, under the cards:
- **Line 1:** `Tom Faleolo · centre · Dancing Feet I` (position label and headline trait).
- **Line 2** (green when he'd start): `Starts ahead of Brady: 62 vs 55 at centre`, or the card's fit line otherwise.
- **Two labelled amounts:**
  - `Fee · from cash` `$22,050`, with the Scout Office discount under it.
  - `Wage · on the cap` `$24,500`, with `cap room after $7,000` under it.
- **Buttons:** `Player page`, then `Sign ▸` (primary).
- **Beside the rail** the bar takes at most about a third of the sheet. The buttons stay whole on the right, whatever the text length, text size or notice at the foot. On the left the amounts come before the two lines, so at 667×375, 844×390 and 956×330 the price is on show without scrolling whenever he can be signed. At Larger text with a notice up, his name can start below them; the picked card above names him. What doesn't fit scrolls, and the box fades at its foot while there is more ([#1744](https://github.com/ch-leon/nrl-sim/issues/1744)). While the bar is up, any toast at the foot, the Undo included, lifts the sheet clear of itself ([#1747](https://github.com/ch-leon/nrl-sim/issues/1747)).

**6. The signing motion** (`docs/design/cards/69-motion-recruit-sign.html`)
- Sign ▸ rechecks and signs on the tap in every motion setting, with Undo available immediately. Leaving Recruit or reloading during the animation keeps the signing. [#1439](https://github.com/ch-leon/nrl-sim/issues/1439)
- **Press:** Sign ▸ presses (120 ms) and the card stamps `SIGNED` (200 ms, overshoot, green).
- **Cash:** the Cash slot in the resource strip counts down (450 ms) with the existing orange flash.
- **Gauges:** cap room shrinks (300 ms) and turns amber if it's now tight. Squad goes from 24/30 to 25/30.
- **The card:** it lifts (120 ms), then arcs and shrinks into the Squad dock tab (420 ms, `cubic-bezier(.2,.8,.2,1)`). The tab rings once (300 ms). **No number badge**: the Squad badge means level-up points to spend.
- **The rest of the list:** the other cards close the gap (300 ms) and the switch counts drop (`Upgrades 5 → 4`).
- **Undo:** today's Undo toast (`signWithUndo`, 5 s). Undo puts the card back and stops any signing animation still playing.
- **Taps:** nothing blocks input.
- **Reduced motion:** no travel; fades and number swaps only.
- Reuse `src/ui/cardMotion.ts` (`takeCardMotion`, `animateCardUi`) and `CARD_MOTION`.

**7. Cards by default, List kept**
- `recruitLayoutPref` defaults to `cards`. A coach who picked List on this device keeps List.
- The List view keeps its DOM and test hooks (`[data-row-player]`, `.nrl-row-action`, `[data-recruit-group]`, tutorial anchors). It gets the new header rows, the Upgrades / Can sign / All switch, and the fit line as its second line.

### Tests and checks
- Unit-test the fit-line helper: starts, grows, depth, wouldn't start, and ties.
- Unit-test the Upgrades and Can sign filters.
- Update `tests/ui/recruitScreen.test.ts` and `tests/ui/recruitShortlist.test.ts`.
- Update the WebKit screens `scripts/e2e-webkit/screens/recruit.mjs` and `recruitCards.mjs`.
- `npx tsc --noEmit`, `npx vitest run` and `npm run build` pass.

### Docs
- Update `docs/hub/features.md` "Recently added" (`AGENTS.md`).

### Out of scope
- Changes to the player page.
- Recruitment talks.
- A Scout staff role.
- Card Week's player cards.
- Any pool or balance change.

### Done when
- [ ] Recruit opens on Cards, in Upgrades, with the two-row header and the cap room and squad gauges. No run-on summary line is left.
- [ ] Every card shows a fit line that matches its player's real place in your best 13, and the fee and wage are labelled.
- [ ] Upgrades, Can sign and All show the right players with the right counts, and the Shortlist view is gone.
- [ ] Out-of-reach cards in All say how far off they are.
- [ ] Selecting a card shows the sign bar with the fee from cash and the wage on the cap, the cap room after, and who he'd start ahead of.
- [ ] Signing plays the motion in the reference file. Cash counts in the strip, the Squad tab rings with no number badge, and Undo restores everything.
- [ ] List view still works, and its tests and tutorial anchors pass.
- [ ] Reduced motion shows the end state with fades only.
- [ ] CI is green, and the PR includes a short screen recording at 844×390 of browsing, selecting and signing.
