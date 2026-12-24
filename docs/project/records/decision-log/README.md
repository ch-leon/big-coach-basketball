# Decision Log

[Project library](../../README.md)

For a new standalone decision, add a Markdown record here with its date, status, context, decision, rationale, evidence and superseded records. Add a row to this index and update the affected spec in the same PR.

## Decisions added in the repo

- **23 December 2026 · Approved for implementation.** Players wear [hats, glasses, piercings, face paint and wilder hair](../../../plans/2026-12-chibi-art-and-animation.md#squad-portrait-review) from outside the usual rugby gear. Leon kept 51 of 57 trial looks and chose "heaps", about eight players in ten. Heart sunnies, the nose and lip studs, white zinc, the chinstrap and the dyed bushranger were dropped. The looks are cosmetic and free: they are not gear, and nothing sells or unlocks them. [#1768](https://github.com/ch-leon/nrl-sim/pull/1768)

- **23 December 2026 · Approved (Leon).** [Sound effects are CC0 recordings](sound-effects-are-cc0-recordings.md), not synthesised in code. Leon has listened and is happy, with the catch of a kick redone after his first listen.
- **23 December 2026 · Approved as a trial (Leon).** Players mention a kept, broken or interrupted *Give me three games* promise [when their renewal comes up](../../../specs/club-mini-missions.md#what-he-says-at-renewal). Words only: no change to asks, morale, refusals or rewards, because [#1756](https://github.com/ch-leon/nrl-sim/pull/1756) proposes making morale count in matches and a penalty here would hit the player twice. Drop it if testers do not notice the line. [#1777](https://github.com/ch-leon/nrl-sim/issues/1777)
- **23 December 2026 · Approved (Leon).** The [season review](../../../specs/ui-supercooked.md) says in one sentence why the board feels the way it does, with no change to goals, patience, sackings, grants or money. It came from the Living League brief; board-funded grandstands and cap increases from the same brief are left for later. The sentence is read from the season's saved record, not stored, so there is no save change. [#1776](https://github.com/ch-leon/nrl-sim/issues/1776)

- **22 December 2026 · Approved (Leon); size signed off at 15% on 23 December 2026.** Morale counts on match day. Each player's own morale moves his Handling and Footy IQ, never his speed or strength, sized so a happy squad (70) wins about 3 or 4 more matches in 100 than a neutral one. It replaces a morale modifier the live sim never read. Card Week leaves it out, because its cards were balanced without it; whether it should join is open. [Tuning and evidence](../../../specs/BAK-208-tuning.md#morale-in-the-match)

- **21 December 2026 · Approved (Leon).** [Independent review when only one provider is available](independent-session-review.md).

- **20 December 2026 · Approved.** The launch demo becomes [two real club weeks](../../../specs/demo-prologue.md#two-club-weeks-1321-20-december-2026), a semi-final and an earned grand final, replacing the five scripted days of 12 December. Results are never forced and nothing is sold between the weeks. Saved five-day weeks still play out. Agreed 23 December: a coach who loses the semi can go on to the Local licence, with the free replay offered first. In 60 simulated attempts 27 lost the semi and would otherwise have stopped there. Also agreed 23 December: the demo's club event is "A fight over the tongs". Built 23 December from the 20 December decision: Big Kev's Discount Caravans buys the club and Kev takes the coach's job in both endings. The free first day at the Local club stays, and the offer opens only on Play Week 1, never by itself. [#1321](https://github.com/ch-leon/nrl-sim/issues/1321)

- **20 December 2026 · Approved.** Native closed-testing builds are cut from `main` with a build switch (`NRL_CLOSED_TEST=1`, the `closed_test` input of the Play bundle workflow). The switch keeps the game free and turns off analytics, error reporting and Developer settings, and the run fails if the analytics client is in the bundle. Normal builds are unchanged with it off. Build 8 was cut from an unmerged branch; this puts the switch on `main`. [Play bundle](../../../android-test-build.md#play-store-bundle-closed-testing)
- **20 December 2026 · Approved (Leon).** A planted boot on the [88 px players](../../../plans/2026-12-chibi-art-and-animation.md#try-a-scheduled-league-match) steps on a 2 px grid instead of locking to the exact turf pixel, so running players reuse cached frames. It can sit up to 1 px from its turf point, and the frame cache grows from 2,048 to 8,192 frames. Evidence: in a 90 s live match at ×1 the cache hit rate rose from 21% to 58% and player repaints fell from 496 to 187 a second; on the web build at CPU ×4 a live match ran at 116 fps at ×1 (was 106–109) and 111–114 fps at ×2 (was 95–96), with p95 frame times of 9 ms at ×1 (was 17 ms). [#1708](https://github.com/ch-leon/nrl-sim/issues/1708)
- **20 December 2026 · Approved.** The Android and iPhone builds ship their main-thread JavaScript with no string array; only the Worker chunks (match engine, art generator) keep a base64 string array, and every chunk keeps renamed identifiers. The string array cost about 2× main-thread CPU in a live match (36–46 fps against 83–104 fps on the same build, 998×448 at DPR 3, CPU ×4). Main-thread string literals are readable in the app bundle again; the obfuscation was only ever a deterrent. [A note on obfuscation](../../../android-test-build.md#a-note-on-obfuscation-not-real-protection) · [#1708](https://github.com/ch-leon/nrl-sim/issues/1708)

- **20 December 2026 · Approved.** [Big Coach brand: wordmark A, and video-first social](big-coach-brand-wordmark-a-and-video-first-social.md). The logo is the app icon plus the type wordmark (A); the game has two player cards (pitch and tier); every social post is a video made from real game footage. [Brand book](../../../design/big-coach/README.md)

- **19 December 2026 · Proposed, in review ([#1663](https://github.com/ch-leon/nrl-sim/issues/1663)).** PostHog's SDK now loads once the title screen is up, for error reports only: unhandled JavaScript errors and handled game failures (a save that could not be written or read, a failed start) as fixed codes with no message, stack or save data. The curated events still wait until the title is done, behind the same guard, read again then. This amends "loaded after the title screen" in [Anonymous cookieless analytics](anonymous-cookieless-analytics-and-presentation-only-flags.md). The prod smoke test happens at the first release tag. [Error reporting](../../../qa/posthog-error-reporting.md)

- **17 December 2026 · Approved.** Use [88 × 84 players and matching portraits by default](../../../plans/2026-12-chibi-art-and-animation.md#integrated-phone-candidate). The owner selected this artwork going forward after reviewing the club and match passes. [QA evidence](../../../status/2026-12-chibi-art.md) covers the integrated build. This supersedes the 16 December rollout condition. Prior saves are outside this playtest’s scope. Phone checks and release approval remain separate.

- **16 December 2026 · Approved.** [Other sports are forks](other-sports-are-forks-rugby-league-imports-are-pinned.md) of this repository, made once the club shell has settled, not a shared repository or package. Until then the shell's imports of the rugby league code are pinned and may not grow; players, stats, the save format and the content pack stay rugby league. [The sport boundary](../../../ARCHITECTURE.md#13-the-sport-boundary) · [#1586](https://github.com/ch-leon/nrl-sim/issues/1586)

- **16 December 2026 · Approved for implementation.** Use [88 × 84 chibi players at half scale](../../../specs/match-art-prototype.md#study-06-chibi-lineup) for player and kit work. Retain the ordinary match default pending [phone and rollout checks](https://github.com/ch-leon/nrl-sim/issues/1412).

- **12 December 2026 · Approved.** The first Champions Series win fixes the career score. Season 5 is the starting par, with one season worth more than all bonuses combined. Keep Playing resumes the same club under normal rules. [Career completion and score](../../../specs/career-competitions.md#career-completion-and-score) · [#823](https://github.com/ch-leon/nrl-sim/issues/823)

- **12 December 2026 · Approved for implementation.** [Grand Final Week](../../../specs/demo-prologue.md#the-local-club-and-unlock-1327) gives new coaches a Premier final and two real Local decisions before the one-off unlock. The goal is to show what a club can become before asking a coach to invest in their own. This supersedes the Week 3 limit in [#362](https://github.com/ch-leon/nrl-sim/issues/362) for new prologue careers. Price, distribution and cross-buy remain open. [#1321](https://github.com/ch-leon/nrl-sim/issues/1321) · [#1327](https://github.com/ch-leon/nrl-sim/issues/1327)

- **11 December 2026 · Approved.** Premier champions can accept a [preseason Champions Series](../../../specs/career-competitions.md#champions-series) by confirming Premier again. It reuses the two trial payments and fits inside 25 weeks. This supersedes the post-finals Weeks 26–28 and cash prize proposal. [#581](https://github.com/ch-leon/nrl-sim/issues/581)

- **12 December 2026 · Approved.** The [career path](../../../specs/career-competitions.md#following-the-career-path) lives in League and opens from Club. It shows the next action and earned access, with the invitation in the existing annual choice and the result in History. [#578](https://github.com/ch-leon/nrl-sim/issues/578)

Status and edit dates below are the values returned at import.

| Record | Source status | Source updated (UTC) |
| --- | --- | --- |
| [Android distribution app identifier](android-distribution-app-identifier.md) | Active | 2026-11-07 |
| [Anthem music plays only at the big moments](anthem-music-plays-only-at-the-big-moments.md) | Active | 2026-12-18 |
| [Anonymous cookieless analytics and presentation-only flags](anonymous-cookieless-analytics-and-presentation-only-flags.md) | Active | 2026-11-07 |
| [Club loop build order: drills, then supporters, then missions and sponsors, then gear](club-loop-build-order-drills-then-supporters-then-missions-and-sponsors-then-gear.md) | Active | 2026-12-01 |
| [Club loop Stage 1: approved rules for drills, production and the XP bonus](club-loop-stage-1-approved-rules-for-drills-production-and-the-xp-bonus.md) | Active | 2026-12-02 |
| [Club loop: currencies buy drills, not stats, and match XP stays](club-loop-currencies-buy-drills-not-stats-and-match-xp-stays.md) | Active | 2026-12-01 |
| [Club loop: three currencies, made by buildings and spent between matches](club-loop-three-currencies-made-by-buildings-and-spent-between-matches.md) | Active | 2026-12-01 |
| [Gear (boots, headgear) is unparked as Stage 4 of the club loop](gear-boots-headgear-is-unparked-as-stage-4-of-the-club-loop.md) | Active | 2026-12-01 |
| [Launch hosting and tester delivery use Firebase](launch-hosting-and-tester-delivery-use-firebase.md) | Active | 2026-11-07 |
| [Manual stat-point spending, with a 'spend by focus' button](manual-stat-point-spending-with-a-spend-by-focus-button.md) | Active | 2026-11-10 |
| [Offloads lean on Strength; Offload King is the specialist trait](offloads-lean-on-strength-offload-king-is-the-specialist-trait.md) | Active | 2026-11-11 |
| [Players have visible potential: a ceiling on each shown stat](players-have-visible-potential-a-ceiling-on-each-shown-stat.md) | Active | 2026-11-11 |
| [Progression rework supports new careers only (save format 24, no migration)](progression-rework-supports-new-careers-only-save-format-24-no-migration.md) | Active | 2026-11-11 |
| [Scout fog: rival and free-agent potential shows as a range](scout-fog-rival-and-free-agent-potential-shows-as-a-range.md) | Active | 2026-11-10 |
| [Shared opt-in email list for SuperCOOKED](shared-opt-in-email-list-for-supercooked.md) | Active | 2026-11-07 |
| [Six player stats, four shown per position group](six-player-stats-four-shown-per-position-group.md) | Active | 2026-11-11 |
| [Stats grow only through XP; facilities change the rate, not the ceiling](stats-grow-only-through-xp-facilities-change-the-rate-not-the-ceiling.md) | Active | 2026-11-11 |
| [Supporters become the visible face of reputation](supporters-become-the-visible-face-of-reputation.md) | Active | 2026-12-01 |
