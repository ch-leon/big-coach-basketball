# Grand Final Week playtest

13 December 2026 AEST · [Demo decision](../specs/demo-prologue.md) · [Acceptance #1328](https://github.com/ch-leon/nrl-sim/issues/1328) · [Launch #1321](https://github.com/ch-leon/nrl-sim/issues/1321)

## Blind run

**Coach Grand Final Week, start your own club and tell us what you want to build next.**

Use an empty browser profile and the commercial test build. On a small landscape
phone time the trip from the poster to the first offer. Record the phone, OS,
browser, build, text size, playback speed, time reading and any detours. The
guided path should take 8–12 minutes. Let the coach choose when to speed up.
Save the first impression before asking for a replay.

- Where did you hesitate? What did you expect to get for free?
- Which decision changed Saturday? What would you tell a mate?
- Replay with the opposite selection. What changed? Reopen the club you saved.

Keep a physical phone run and an independent review on the issue before sign-off.
The test store takes no money. Prices, real payments and account recovery need
the storefront integration.

## Automated runs

The following contains spoilers. The commercial switch is off in normal
builds. The browser checks use touch emulation in Chromium 154 on Linux, Node
22.24, and the game's own Canvas renderer. The first eight hex digits of a
run ID supply the match seed. The club seed comes from the setup clock.
The tests leave the score, ladder and draw to the game.

| Route | Decisions | Observed result |
| --- | --- | --- |
| 844×390, normal text, seed 1 | First option each day. Call Second man. Go to ×8. Switch at half-time. Take the automatic scuffle result. Reload at the penalty and tap. | Ken kicks, Angus starts. Redcliffe lead early and win; the fast route (seed 28) loses 8–9 and sacks the coach. Build first. Test purchase. Seed 24 takes the Bandits to Redcliffe. |
| 568×320, largest text, seed 2 | Second option each day. Call Block play. Skip the rest of the match. | Deakin starts, Nash kicks, Hunter gets the shirt. The skipped route wins 20–6 (revision 38). Leave as a champion. Sign first. Restore. Seed 50 brings Redcliffe to the Bandits. |
| 568×320, largest text, seed 3 | Second option each day. Play it by ear at ×1. Stick with the plan. Use Swing and Brace. Take the shot at goal. | A 6–10 half-time deficit, a 1–2 scuffle loss and a 14–12 premiership. A test purchase gets the club through its first trial. |
| Headless, seed 72 | Second, first, second, second, second. Call the play, stick, away scuffle win, tap. | Level at 5–5 (seed 72 on revision 38). Redcliffe win 9–5 in golden point. The separate level-after-extra-time test uses the usual higher-seed rule. |

The two shorter routes enter the Open Cup in Week 6 and play their real first
Reapers fixture in Week 7. The coach sees one News item and the corresponding
pre-match line. Both careers save Week 8 and remember that game. The restart
tests also exit at tick zero and cover fast-forward.

At the poster on `50d2fbca` the first route took 3m 23s to reach the offer.
The other two ran on `ae1a0e26`. Skip took 57s and the real-time match took
6m 24s. These are elapsed browser times on a busy shared machine. They include
screenshots, detours to the grounds, squad and playbook and test reloads.
They omit human reading and thinking time. The 8–12 minute target still
needs to be timed on a phone.

### What changed during the pass

- The poster puts the free allowance and one-off charge before Start. The
  playbook opens with Friday’s move. A separate column keeps the cup off the
  score and full-time label at 568×320.
- A home-screen installation hint had forced Mick’s buttons over the pitch.
  The offline cache now starts immediately while the hint waits for the
  tutorial. Other notices wait through the reveal and the reunion.
- The reveal uses the standard motion settings. With reduced motion, the
  buttons fade in without moving. All six motion checks passed on rerun.
- On `c3daa083`, Later has its own place beside the club name. The test
  store omits the extra web price and link when no web checkout is configured.
  At 568×320 with the largest text all six controls fit in the 292 px panel.
  All 26 checkout and paywall tests passed, including the country rules.
- The commentary catalogue now covers the scuffle, decision, penalty and bin.
  All 33 commentary tests passed on rerun.

### Recovery and checkout

The browser runs reload after Wednesday, at full time, after the first free
action and at checkout. Later and free replay keep the same club, ground,
player IDs, facility ID, cash and week. The purchase screen follows both
verified saves. A second club is available directly after ownership.

The offline check used a fresh AU club, Emerald Eagles at Coalfield Oval.
After the service worker activated, the browser went offline and reloaded
at checkout. It then came online for the test purchase and went offline
again. Both loads kept the same squad, building and $39,700 balance on
`ae1a0e26`. The second load retained ownership.

The unit tests cover every weekday combination, both medical outcomes,
missing storage, occupied slots, interrupted writes, double taps, both
penalty choices, all three scuffle results and the legacy Week 3 gate.
[Coach analytics](../hub/coach-analytics.md#the-demo-and-one-off-unlock)
separate the saved-club milestone from views, attempts and verified sales.

### Outside the demo

Opening the ordinary production build with `?commercial=1` still lands on
new-club setup. There is no prologue checkpoint or offer. The build omits the
poster, preparation, Grand Final and first-day screens. The URL override is
for development. The commercial production build uses `VITE_COMMERCIAL=1`.

All 101 save-corpus checks and the 25 soak checks passed locally. The long
mission checks ran separately after a worker timed out while reporting results.

### Reproduce

```sh
npm run e2e:webkit -- --prologue-only
E2E_PROLOGUE_NORMAL=1 npm run e2e:webkit -- --prologue-only
npx vitest run tests/prologue tests/commercial tests/analytics tests/ui/paywall.test.ts tests/ui/motionTokens.test.ts tests/ui/toasts.test.ts tests/ui/tutorial.test.ts tests/ui/weekSummary.test.ts tests/fx/pwa.test.ts tests/match/view/commentary.test.ts
```

The match shard stores screenshots and timings under
`grand-final-week/` in the `e2e-webkit-match` artifact. For a local Chromium
fallback set `E2E_CHROMIUM_PATH` to the browser executable. See the PR for
native WebKit and project workflow results.
