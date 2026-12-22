# Overview

Last updated 12 December 2026

## The pitch

A Kairosoft-style rugby league club management sim. Build your grounds, recruit and
train a squad, and watch Nines matches play out. Phaser 3 + TypeScript, with every
pixel of art generated in code. (From the [README](../../README.md).)

## Who it's for

Fans of Kairosoft-style management games and rugby league fans. The plan is a
premium game with a free demo and a one-off unlock
([issue](https://github.com/ch-leon/nrl-sim/issues/362)). See
[marketing.md](marketing.md) for what is still **Open**.

## Play it

Open the [Cloudflare dev build](https://nrl-sim-dev.pages.dev/) or the
[GitHub Pages playtest](https://ch-leon.github.io/nrl-sim/). Both build from
`main`. Check the title-screen revision before comparing results. Saves are
local to each site, so switching addresses can show different clubs. See
[deployment](../deployment.md) for the separate production release process
and [Android test builds](../android-test-build.md) for the sideloadable APK.

1. Turn the phone sideways. On a fresh device, **New club** opens straight
   away. If you see the slot list, choose **New club** in a free slot. Complete
   the club details and select **Next**, then **Start season**.
2. Review the eligible League entry and choose **Confirm league**. The regular
   new career starts in Local. Select **Carry on** at the expansion introduction
   to reach the grounds. The dock has SQUAD, TRAINING, MATCHDAY, SEASON and
   CLUB (Build and the club's business); ✉ News and ⚙ (Guide, Settings, Save &
   quit) sit top right.
3. Use **Continue** on the same site to reopen a career. With browser locking,
   a second tab stays at the title for an occupied career. Close the owning
   tab and retry, or open another slot. Retired Classic careers do not offer
   Continue. See [save compatibility and recovery](../specs/save-validation.md).

On a touch phone the [rotation prompt](../../src/ui/orientation.ts) also covers
the title and menus. In a Card Week career the [Cards shortcut](../../src/main.ts)
can open a waiting pick or the hand while upright when play permits it.

## Development checks

- On a dev build, select **Back** from the first **New club** step to reach the
  slots. Tap the BIG COACH logo five times quickly or visit the site with
  `?labs=1`. Then choose **Settings → Developer settings**. The
  [build flags](../../src/labs/flags.ts) disable these entry points for release.
  The [setup screen](../../src/ui/title.ts) controls which test options appear.
  With the Card Week experiment enabled, try a separate club with Card Week
  selected to check the post-match card pick.
- The [match lab](https://ch-leon.github.io/nrl-sim/#lab) lets you select the
  teams and seed, then watch, pause, step and scrub the match.
- Follow the [local commands](../../AGENTS.md#checks), [PR workflow](../../.github/workflows/ci.yml)
  and [nightly or manual QA](../../.github/workflows/qa.yml). Compare both
  required CI verdicts and the full QA jobs on the revision under review.

## Where things stood (7 Nov 2026)

These are historical notes. Use the [roadmap](roadmap.md) for the current plan and the [deployment guide](../deployment.md) for hosting.

- **UI cleanup:** done, in five chunks
  ([PR](https://github.com/ch-leon/nrl-sim/pull/353) to
  [PR](https://github.com/ch-leon/nrl-sim/pull/359)).
- **Leon's 12 gameplay and UX tasks:** complete; the tracker is closed (source: [issue #372](https://github.com/ch-leon/nrl-sim/issues/372)).
- **Commercial foundations:** built
  ([issue](https://github.com/ch-leon/nrl-sim/issues/365)). The storage adapter,
  content packs and brand config are in use in today's game. Only the demo gate,
  paywall and login sit behind the commercial switch, which is off on the live build.
- The save format at that point was 23. Check [the current constant](../../src/core/state.ts) before using a fixture.
- **Repo maintenance:** the live-sim and WebKit module split is merged
  ([PR #443](https://github.com/ch-leon/nrl-sim/pull/443)); the repo slim is also
  merged ([PR #447](https://github.com/ch-leon/nrl-sim/pull/447)).
- **Strategy counters:** on in the live game
  ([PR #506](https://github.com/ch-leon/nrl-sim/pull/506)), with plan fit, matchup
  scouting, half-time readouts, counter commentary and rivals that counter your recent
  plans by difficulty. The tracker is closed
  ([#470](https://github.com/ch-leon/nrl-sim/issues/470)).
- **New game experience:** phases 1 to 4 have shipped, including the curated offline
  Australia and New Zealand town list
  ([PR #496](https://github.com/ch-leon/nrl-sim/pull/496)), the nearest club as derby
  rival ([PR #505](https://github.com/ch-leon/nrl-sim/pull/505)), expansion-club
  framing ([PR #504](https://github.com/ch-leon/nrl-sim/pull/504)) and an English-style
  league for UK home towns ([PR #509](https://github.com/ch-leon/nrl-sim/pull/509)).
  The tracker stays open ([#489](https://github.com/ch-leon/nrl-sim/issues/489)); the
  board grant is parked ([#483](https://github.com/ch-leon/nrl-sim/issues/483)).
- **Match balance:** Expansive is still under par, at about 41% of level-rating games
  ([#322](https://github.com/ch-leon/nrl-sim/issues/322), open). The Speed levers in
  [PR #514](https://github.com/ch-leon/nrl-sim/pull/514) are merged but all off, so no
  match changed.
- **Set plays:** phase 1, set plays in the match engine, is merged
  ([PR #515](https://github.com/ch-leon/nrl-sim/pull/515)); matches without plays are
  unchanged. Phase 2, the club screens, is merged too
  ([PR #516](https://github.com/ch-leon/nrl-sim/pull/516)): hire an attack coach, buy
  plays in the Office Playbook and take up to three into a match from Lineup. This took
  the save to version 23. A side runs plays only if it took some in, and rivals take
  none yet. The live tray and pop-ups, rival plays and the balance pass are still open
  ([#326](https://github.com/ch-leon/nrl-sim/issues/326)).
- **Labs shorter matches** ([#513](https://github.com/ch-leon/nrl-sim/issues/513)):
  planned and awaiting Leon's go.
- **Launch plumbing:** decided and documented
  ([PR #457](https://github.com/ch-leon/nrl-sim/pull/457)). The original proposal
  in [#456](https://github.com/ch-leon/nrl-sim/issues/456) included Firebase hosting.
  The [deployment guide](../deployment.md) now records the Cloudflare setup.

## How work moves

The [development process](../../AGENTS.md) covers issues, building, independent
review, CI, QA, playtesting and merging. For implementation conventions, see
[CLAUDE.md](../../CLAUDE.md) and [the architecture guide](../ARCHITECTURE.md).
