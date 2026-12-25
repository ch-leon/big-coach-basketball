# Career competitions: execution contract

Version 1 structural contract, 11 November 2026; product reconciliation added
16 November 2026. Implements the contract deliverable in
[#569](https://github.com/ch-leon/nrl-sim/issues/569), under
[#323](https://github.com/ch-leon/nrl-sim/issues/323). Product intent and the open
event catalogue live in the
[career design record](../project/records/product-documents/career-progression-competitions-and-rewards.md).
This file owns the implementation boundaries and prototype configuration. The
selectable League career shipped on 18 November through [PR #719](https://github.com/ch-leon/nrl-sim/pull/719).
See the [league release evidence](../status/2026-11-league-selection.md). The normal
optional Open Cup is implemented in [PR #736](https://github.com/ch-leon/nrl-sim/pull/736);
[its evidence record](../status/2026-11-open-cup.md) separates local verification
from the PR release gates. Other events and wider balance remain open.

The user authorised execution on 11 November. The numerical settings below are
the initial prototype, not measured balance or a promise about the final game.
Changing them requires updating their definition version and recording why.

## 0. Product revision — 16 November 2026

The approved [career opportunities design v0.2](career-opportunities.md) now
governs player-facing behaviour. It replaces forced player-club promotion and
relegation with title-earned league unlocks and a choice of eligible main league
each season. It adds seasonal entry windows, overlapping player assignments,
watched/coached individual challenges, playful small-sided events and connected
rewards. Gear remains a later expansion. The [plan](../plans/2026-11-career-competitions.md)
records the revised delivery sequence.

The 16 November amendment defined product intent. The league-selection portion
subsequently shipped in #719, followed by the optional Open Cup in #736. The
current implementation slice is [Skills Camp](player-assignments.md), #708:
bookings in Week 4, away for Week 5 and returned before Week 6. Its approved
starting rules and [implementation plan](../plans/2026-11-19-player-assignments.md)
retain the gates below. Other assignment families and special events remain later work.
The audited baseline and structural configuration below remain historical evidence
of v1. Existing stable identities, snapshots, once-only results/rewards, persistent
people, finite outcomes and calendar ownership remain required.

Before extending the runtime:

- Reuse the delivered #574 earned-access, explicit-entry and two-phase rollover
  owners. Preserve the saved AI allocation policy below; never force the player
  to change leagues after a title or loss.
- Keep at most one main-team fixture per slot. Permit a simultaneous assignment
  only through separate player reservations and a legal remaining main-team squad;
  never disable the club collision guard indiscriminately.
- Add typed assignment lifecycle, away/return phases, eligibility, stored coaching
  choices, contest identities and recovery boundaries. Individual results are not
  league fixtures or league statistics. Every activity shares one calendar clock.
- Extend #576/#577 with explicit recipient/type/first-win reward policies while
  retaining the finance/progression owners. Traits, sponsors and later gear need
  their own supported effects, not arbitrary unvalidated reward payloads.
- Expand #578/#582 for choice, assignments, special-event playback and longer-term
  goals. New assignment/event slices need their own scoped tickets; this document
  does not edit the existing GitHub issues or imply those features are implemented.

The detailed design gates and acceptance criteria are in the v0.2 design §§10–11.
Older finance/save observations below are dated audits; reconcile with current
approved finance and progression policy before implementation.

## 1. Audited baseline

Source: [9985b290](https://github.com/ch-leon/nrl-sim/tree/9985b290181bbff2080305638963a3b1dfda72a3),
11 November 2026. Recheck current main before each implementation PR.

| Surface | Actual baseline | Implementation consequence |
| --- | --- | --- |
| Player/schema | Six stats, stars, potential ceilings, XP and academy potential are merged; `SAVE_VERSION = 24`. #536/#537/#538/#539/#545 are closed. | Do not rebuild these features or introduce v23 player migration. Preserve IDs, ceilings and XP. |
| Cash/cap | Player `wage` and `contractWeeks` still represent the old weekly economy. #555–#562 are open; finance D1–D5 remain unresolved. | Annual cap is the intended contract, not current runtime. Do not claim paid rewards or salary-cap prizes are complete before their finance prerequisites. |
| Time | `core/time.ts` runs one ordered interval pipeline, including grouped player/rival match holds. | A competition round never starts another training, recovery, contract or event tick. |
| Results | `systems/fixtures.ts:applyResult` changes the ladder without its own duplicate guard; `rivalRound.ts` has a separate result guard. | One fixture finalisation owner must replace these separate acceptance paths before multi-competition playback is active. |
| Live saves | `core/save.ts` refuses held-state writes; exports use the interval-start snapshot plus a live-match sidecar. | Preserve that boundary. A partially applied result/award/XP state cannot become the recovery snapshot. |
| Match identity | Recovery matches season/week/round/home/away; the completion listener compares a smaller subset. | Propagate canonical instance/fixture identity through every completion, skip, worker and recovery path. |
| Knockout | Bounded golden point, then the existing final advances home/higher seed. No shootout exists. | New cups need an explicit finite decider; store advancement separately from the actual score. Legacy finals retain their behaviour until adapted. |
| Events | `events.ts:absWeek` derives elapsed time from season × current season length. | Variable calendars need a monotonic elapsed-interval count; changing template length must not rewrite cooldowns. |
| Validation | `saveValidation.ts` independently bounds the career week and legacy fixture rounds at AU 27 / UK 25. | Keep both checks for legacy/dormant careers; validate active-career slots and competition rounds against their saved definitions. |
| Rival selection | The cheap rival path can generate a strength-based sheet for an unfieldable side. | This cannot silently supply an eligible youth team or a new tournament player. |

The open match-art PR #584 changes presentation/orchestration and QA helpers,
but not core state/save/time at the audit date. Rebase its changes when relevant;
do not rewrite its artwork or duplicate its QA fixes in a career PR.

## 2. Ownership and dependency gates

Keep the existing folders, single JSON-serialisable `GameState`, exported system
operations, ordered hooks, deterministic RNG and offline game loop. There is no
second career store, remote service dependency or generic application framework.

| Owner | Responsibility | Prerequisites / limits |
| --- | --- | --- |
| #570 | Optional competition state, definition snapshots, stable IDs, boundary validation | #536 is merged. Metadata remains dormant until calendar/match integration can run it. |
| #571 | Calendar, monotonic interval time, guarded fixture completion and recovery integration | #570; no new cash policy or next-season league selection implementation. |
| #573 | Regional division definitions and deterministic club/squad setup | #570; #537/#538 are merged. No annual budget guessed from legacy weekly wages. |
| #575 | Open Cup draw, byes, ties and advancement | #571/#573. Emit sporting outcomes; finance settlement is #576. |
| #572 | Real sale destination, ownership, market continuity | #570/#538 and finance #558. No imaginary buyer cash or free sale payout. |
| #574 | Frozen season review, league unlock/selection and integrated rollover (issue scope reconciled 17 November) | #571/#572/#573 plus #557/#558/#545. No second ageing/board cycle. |
| #576/#577 | Reward ledger, earned-cap entitlement | #559 for fixture cash; #557/#560 for the shared annual cap. |
| #578 | Competition/history views | Its recorded sporting/finance dependencies; follow existing UI conventions and supplied mockups. |
| #579/#580 | Shield and youth festival | Separate proposals with their own prerequisites. |
| #581 | Champions Series | Premier title and Premier re-entry with Card Week off. |
| #582 | Foundation release proof | Progression #547, finance #562 and the foundation implementation. |

Structural work may proceed while financial tuning is pending. Money, contract
and cap mechanics that depend on it remain disabled rather than approximating
the new rules through the old weekly wage calculation. The existing game remains
playable during this sequence. One focused issue per PR; sequence shared
state/save/time changes even if their functional dependencies differ.

## 3. State, definitions and identity (#570)

Add optional `GameState.competitions` metadata with an internal schema version
and season instances. Its absence means the supported existing single-league
career. Presence alone must not activate a calendar or enable an unsupported
format. Runtime activation belongs to #571/#573 and the local new-career rollout,
not a remote presentation flag.

`src/data/competition.ts` owns pure types and definition/snapshot construction.
The content pack may expose a competition catalogue. Definitions contain:

- Stable ID, definition version, regional pack and display name.
- A discriminated format: league, knockout, group, series or exhibition.
- Explicit stage IDs, round bounds, entrant bounds and calendar-slot bounds.
- Match/venue/eligibility and finite tiebreak policies needed by that format.
- Typed reward declarations. Cash may refer to a named match-base multiplier;
  unspecified finance values cannot become effective amounts.

An instance copies the applicable definition: a catalogue update cannot change
an entered event's match rules, eligibility or promised prize. It records a
stable instance ID, season, entrant club IDs, lifecycle/stage and fixture records.
An optional schedule assignment can be filled later. Lifecycle transitions are
validated operations, not screen-owned object edits. Offered/qualified events
can be entered or declined. Open Cup choices can change while registration is
open; the deadline freezes participation. After its draw, withdrawal queues a
forfeit of the next actual tie, leaving the rest of the competition active.
Completed, eliminated or withdrawn participation cannot restart that season.

A fixture records its own immutable ID, parent competition-instance ID, stage,
round, home/away club IDs, optional assigned calendar slot and status. Store the
actual score separately from `winnerId`/decider. A drawn knockout score with a
published tie-draw winner is legitimate; inventing an extra point is not.
Cancelled/byes do not masquerade as completed played matches.

Generate instance IDs from stable definition/season/ordinal identity, and fixture
IDs from the parent instance plus fixture ordinal. IDs never derive from a club
name, score or assigned date. Use isolated seeded streams for draws and frozen
ordering; metadata factories do not advance the live match RNG.

Club IDs reference the existing canonical career club registry; competition
entrants never copy player objects or become another roster owner. A live player
must remain in exactly one squad or unsigned pool. The future division model
expands that registry rather than generating a fresh squad per competition.

Boundary validation rejects duplicate IDs, unknown/mismatched club references,
self-matches, wrong pack/season, invalid format/stage/round/slot, non-finite
numbers, invalid result/decider/winner combinations and impossible entrant counts.
Validate typed snapshot fields; an arbitrary JSON object is not a rules contract.
Never repair a corrupted bracket by silently rerolling its entrants or results.

### Supported-save transition

Read the actual version when starting #570. At this audit it is v24, so the next
narrow metadata migration is v24 → v25, retaining every existing player and
competition absence. It does not convert a legacy league into a pyramid, change
cash/contracts or construct a new career. Preserve its original through the
current recovery mechanism before writing the upgraded slot. A concurrent merged
schema change requires renumbering and rebasing, never reusing its version.

The approved pre-v24 restart/export boundary stays intact: no v23 → v24 player
migration is added. Corrupted/future imports leave the occupied career unchanged;
normal/developer namespaces remain isolated. AU and UK each need round-trip and
failed-import coverage. Changing dormant metadata does not weaken the live-match
held-save boundary or enable an unsupported loaded format.

## 4. Calendar and exactly-once completion (#571)

Each calendar interval has a slot ID independent of competition round numbers.
One club has at most one fixture in an interval. League and cup may overlap in
the season, but the initial implementation has no same-slot doubleheaders.

The calendar owner selects the slot, runs interval hooks once in their existing
order, holds for player/rival match work, accepts all valid results and completes
the interval once. Reuse the current hold/resume pipeline; do not call
`advanceWeek()` inside a cup or dispatch a second entire hook pipeline for a tie.

Use a monotonic elapsed-interval counter for event cooldowns and expiry. Its
meaning survives season/template changes; do not recalculate old elapsed time as
`(season - 1) × newSeasonLength`. This counter is a #571 schema change, not a
reason for #570 to invent an active second clock.

One guarded finalisation operation accepts canonical instance/fixture identity
and match output. Before any effects, reject stale, cancelled, already completed
or mismatched fixtures. It commits actual result, advancement and once-only
effect identities. Stats, XP, injuries and ladder totals run only through this
operation. Financial effects have a separate idempotent settlement owner (#576):
it consumes the immutable sporting outcome and saved reward policy, writes its
own award receipt, and never replays match finalisation to pay a pending award.
Rejecting a duplicate match result therefore does not prevent a legitimate
unsettled award from being settled once.

Structural developer fixtures may precede finance delivery, but they explicitly
carry no effective financial award. They cannot be offered as a normal paid
competition, fall back to legacy money rules or become retroactive prize claims
after a finance update. Normal entry requires a resolved snapshotted reward
policy and its settlement implementation. If a real award is pending, its saved
intent/identity survives reload and is consumed once by #576, independently of
the completed fixture's duplicate-result guard.

UI callbacks, rival workers, watched matches, skip, fast-forward, forfeits and
recovery use that same operation. The existing unguarded `applyResult` cannot
remain an alternate multi-competition completion route. Store a committed result
or effect receipt before exposing repeatable presentation callbacks.

At a held match, keep saving/exporting the interval-start state plus sidecar.
Extend sidecar matching and snapshot equality with the instance/fixture identity
and slot; include the existing seed, engine identity and match rules. A restart
after an incompatible engine update replays the same fixture from the retained
interval start, not a partially paid/levelled career. Test repeated completion as
well as reload before and after the final committed interval.

Byes, rests, declined events, abandoned/cancelled ties and a series' unused games
produce no appearance income, gate, match XP or invented statistics. Automatic
advance over quiet slots must still honour required interval/event stops.
Preseason slots have explicit hook eligibility: do not accidentally reuse the
legacy `inTrials` filter to suppress all new-career interval work.

## 5. Prototype configuration and structural calibration

Profile `career-3x8-v1`: three divisions within each regional pack, eight clubs per
division, 14 home-and-away rounds. Every division has semi-finals 1 v 4 / 2 v 3
and a grand final. Higher seed hosts a semi-final; grand finals are neutral.
The original one-champion-up/one-last-place-down proposal is superseded for the
player club: titles unlock harder leagues and the coach chooses an eligible league
next season. Finishing first earns a distinct minor-premiership honour. The shipped selectable world preserves persistent clubs and legal fields. Staying
leaves fields unchanged. Moving up shifts the lowest-ranked AI from each crossed
higher field down the vacancy chain; moving down shifts the highest-ranked AI
from each crossed lower field up. Selection uses the original completed regular
standings and their saved tiebreak order, and previews disclose these administrative
moves. Every club belongs to exactly one field. No club disappears on a poor finish.
Initial and annual entry are deliberate gates; annual people work occurs only on
accepted next-season entry. Saved rules and schedules cannot be rerolled by previewing.
The [implementation plan](../plans/2026-11-17-league-selection.md) records the
exact allocation, cap and persistence invariants.

| Slots | Role | Fixtures per participating club |
| --- | --- | --- |
| 1, 4 | Trials, or Champions Series Game 1 and conditional Game 3 for its entrants | Normal trial field or Series draw |
| 2, 3 | Preparation/rest, with Champions Series Game 2 in Week 3 | Series entrants only in Week 3 |
| 5, 6, 8, 9, 11, 12, 14, 15, 17, 18, 20, 21, 22, 23 | League rounds 1–14 | 14 |
| 7, 10, 13, 16, 19 | Open Cup opening round through final | 0–5 |
| 24, 25 | Division semi-finals, grand final | 0–2 |

The normal Open Cup implementation uses these saved cup windows for both player
and AI participation. Declining or missing registration leaves the player free
on those dates while the AI bracket continues. Release verification is tracked
in the [Open Cup evidence record](../status/2026-11-open-cup.md). No capacity prize
is introduced.

Every slot 1–25 appears once in the initial template. A finalist without an
opening cup bye can play 14 + 2 + 5 + 2 = **23 matches across 25 intervals**.
Three eight-club divisions have 3 × (8 × 7) = **168 league fixtures**, nine
division finals, 23 ties in a 24-entrant cup and 24 trial fixtures: **224 world
fixtures** if all enter. This is structural arithmetic, not measured playtime or
evidence of good balance. Reduced cup fields right-align their stages to cup
dates, leaving unused early dates as rest.

Data validation must also accept other legal field/round counts; the arithmetic
above is not a licence to embed 8, 14, 25 or 28 in screen logic. Schedules retain
explicit round/stage/slot bounds in their saved profile. Author additional
fictional regional clubs rather than treating AU and UK as ladder ranks.

Standings: points (win 2/draw 1), points difference, points scored, then a
head-to-head points from all regular fixtures between members of the frozen
still-tied group. If still tied, use a seeded ordering frozen before the season.
Do not recursively re-form that cohort or implement head-to-head as a pairwise
sort comparator: three-way ties can otherwise be non-transitive.

For new knockout ties, use the existing bounded golden point, then a seeded
tie-draw ordering fixed at draw creation. Store its winner separately from the
drawn score and label it before entry. No shootout is claimed or added; the
competition policy never changes the match's goals/tries. Record this policy
change when adapting legacy league finals.

## 6. Event eligibility, withdrawal and prizes

The normal League career books a separate club-cash prize when an official
player title closes. A first title pays $40,000 Local, $50,000 Championship or
$75,000 Premier. A title the club won in an earlier season pays 25%. A title below
one the club has already won pays 50% (a repeat counts as a repeat). A title can unlock the
next league without costing its own prize. The award is dated to the closing
season and frozen into its history and books before review. Receipts from before
12 December 2026 keep their original $80,000 Championship or $150,000 Premier
rates and the same shares. Validation checks the booked amount against the
closing books and review under either schedule. Save format 50 does
not award cash for earlier closes. Neither this prize nor standard match income
increases the salary cap. This does not change the Open Cup rules below.

Each accepted League season offers free Open Cup registration in Week 6.
Change enter/decline during that week. Missing the deadline
means sitting out that year. The deterministic draw includes all 23 other regional
clubs and adds the player only if entered. A 24-club field uses a 32-slot bracket
with eight byes and no bye-v-bye tie; the 23-AI field has 22 actual ties. The saved
draw is revealed only after closure. Cup dates are Weeks 7/10/13/16/19.

After draw, withdrawal queues a forfeit of the next actual player tie on its date,
including after an opening bye. It does not immediately play that future fixture.
The AI bracket continues; prior results and earned rewards stand. The forfeit
adds no match XP, ordinary income or cup prize. Entry returns as a fresh unanswered
offer after next season's league acceptance.

Leon approved 1M/1M/2M/3M/5M for actual played round wins, +1 reputation per played
win and +2 more for a played-final title, subject to existing reputation bounds.
These are initial test values, not accepted long-term balance. M is the saved
FIN-04 match base from the host's sporting division; a neutral final uses the lower
entrant base. In the basketball game the lower-league club hosts, the rounds pay
1M/2M/3M/4M/7M and a giant-killing pays +2 reputation more
([seasons §3](basketball-seasons.md#3-the-cup)). Retained salary-cap capacity does not affect M. For a Local-based
tie, the cash values are $8k/$16k/$24k/$32k/$56k, separate from ordinary income.
Byes, cancellations and forfeits earn no cup prize. A played final records a title
honour with the entire registered squad at that final, including reserves; later
transfers and retirement do not rewrite it. A forfeited final still decides the
sporting champion but grants no title cash, reputation or honour.

Save version 33 stores the offer, activation and atomic reward receipts. Existing
saves before the deadline can receive an offer; those already past it, or with an
inert current-season cup, wait until next year without retroactive draws or prizes.
The [entry plan](../plans/2026-11-18-open-cup-entry.md),
[reward plan](../plans/2026-11-18-open-cup-rewards.md) and
[evidence record](../status/2026-11-open-cup.md) track implementation and release.
Future rebalancing must preserve supported saved prize-table versions.

### Champions Series

Approved 11 December 2026 in [#581](https://github.com/ch-leon/nrl-sim/issues/581). A Premier finals title in a League career with Card Week off earns an invitation for the next preseason. Name the strongest other club in the title-season Premier field using its saved squad rating at entry preview. Use the finished regular ladder to break a rating tie. Confirming Premier in the annual chooser accepts the invitation and freezes that matchup before ageing or transfers. Stepping down declines it and keeps permanent Premier access. A later Premier title earns another try.

After the normal rollover, play Game 1 at home in Week 1, Game 2 away in Week 3 and Game 3 at home in Week 4 if the series is level. Week 2 is free and Week 4 is free after a sweep. All other Premier clubs retain two trials and the other divisions retain their draws. The regular season opens in Week 5 and the year closes at Week 25. Use bounded golden point and the saved seeded draw order if still level.

Played Games 1 and 2 earn the normal trial payment for both clubs, in Weeks 1 and 4 respectively. Game 2's kickoff promise and result persist while payment is deferred to Week 4 settlement. The decider pays zero, adds no match XP and leaves the usual injury rules in play. Forfeits and cancellations pay zero. The title adds the Champions Series banner in History. The result is available immediately from the Series instance and remains in Season Review after old fixtures are pruned. There is no additional cash, reputation, capacity or recruitment award.

### Career completion and score

Approved 12 December 2026 in [#823](https://github.com/ch-leon/nrl-sim/issues/823). The first official Series win completes the scored career. Save the opponent, Series result, season, week and score breakdown in the same verified write as the winning week's settlement. Show the result once after full time and stop a multi-week advance at that week. The earliest finish is Season 4, Week 3. A Series loss leaves the club free to qualify again.

| Component | Points |
| --- | ---: |
| Season 5 par | 10,000 |
| Per season earlier or later | +1,000 or −1,000 |
| 2–0 sweep | +50 |
| Each finals title at a new highest league | +50, up to +150 |
| First Open Cup win | +100 |
| First Break the Line win | +50 |
| First Invitational win | +100 |
| Starting difficulty | Easy +0, Normal +100, Hard +200 |

Bonuses total at most 650 points, so an earlier season always scores higher. League titles and optional honours use saved evidence from seasons before the finish. Repeat and lower-league titles still appear in History. The time score has no floor. A Season 4 sweep on Normal with three league titles and no optional honours scores 11,300.

Keep Playing resumes the ordinary career in Week 4 after a sweep or Week 5 after a decider. Game 2's existing Week 4 payment remains due after a sweep. Back to Title returns to the same slot and saved score. History and the save-slot card show the first score even after more titles or a later sacking. Recruitment, trial payouts and board rules follow their existing contracts. Save v63 backfills the earliest official Series win from validated older saves. It shows the migrated score in History and on the slot without reopening the celebration.

The first cut retains existing Nines lineup/injury rules. Reject ineligible
rosters before match construction; do not use the cheap rival generator to
manufacture missing actual players. The later Rising Stars event registers 13 fit
players with at least seven aged ≤21, five youth starters and two youth bench
players. Voluntary replacements preserve five youth on field; injury/sin-bin
exceptions and free withdrawal are explicit. An all-youth squad is legal.

| Event | Extra reward policy or proposal | Activation / prerequisite |
| --- | --- | --- |
| Open Cup | Initial test policy: played wins 1M / 1M / 2M / 3M / 5M; +1 reputation per win, +2 more and the registered-squad honour for a played-final title | Normal entry, atomic #576 settlement and receipt-backed presentation implemented in PR #736; release gates in the evidence record. No cap entitlement or special XP reward. |
| Sponsor Shield | First title +5% annual base-cap capacity; repeated titles cash/honours | #557/#560/#577; next-season activation, unique club-career reward key. Proposed earned limit 10%; no automatic second 5%. |
| Rising Stars | Academy-labelled cash, scout report on a real unsigned prospect | #539/#544/#545 and #580; no gifted superstar or raised ceiling. |
| Champions Series | Winner banner in History | [#581](https://github.com/ch-leon/nrl-sim/issues/581) uses the two existing ordinary trial payments. |

Ordinary fixture income and extra prize income are different award kinds.
Neutral gate allocation and the division basis of M use the saved FIN-04 promise;
neither club receives a duplicated full gate. Reward IDs
include instance, season, recipient, stage and kind. A first-title entitlement
uses an additional persistent career-wide key, so changing division/name cannot
grant it again. Effect receipts and entitlement activation are replay-safe.

Use the finance owner's annual cap and season-indexed commitments. Purchased and
earned percentages are additive against the same division base only if D5
adopts that proposal. Recheck the finance owner's current decisions on combined
limits, currency, lower-budget league transitions and AI rules; the v1 audit is
not their current approval status. No competition operation charges annual salary to
cash, reprices an active contract or quietly releases a player to fit a limit.

For the selectable League career, the 18 November 2026 product decision supersedes
the draft lower-budget transition question: player and AI clubs retain their
highest attained base-cap tier. Higher-tier entry can raise capacity; entry or
allocation into an easier league never reduces it. Preserve existing purchased
and earned capacity, receipts, cash and lawful exact-term protection. Do not grant
new protection for downward movement. New deals must fit ordinary cap room. The
selected competition rank and the club's retained finance tier are distinct.

### Following the career path

Club shows the next career action and opens the existing League screen. League shows the current tier, permanent access and the finals title required for each locked tier. It reads the current title prize and named reward from the existing award rules. The Open Cup remains an optional event alongside the league calendar.

In standard careers, the last step is the Champions Series. Season Review sends the coach to the existing annual chooser. Confirming Premier accepts the named invitation. Confirming a lower league passes up that preseason's Series and preserves Premier access. The live Series shows the opponent, series tally and next game. Game 3 needs a 1–1 split. A Series loss points to winning Premier again. The path links to the first Series banner in History, where #823 supplies the saved score. Recruitment, prizes, trial payments and fixture schedules use their existing rules. [#578](https://github.com/ch-leon/nrl-sim/issues/578)

## 7. Integrated rollover

The audited legacy baseline order increments counters first, then review snapshot (1),
player/free-agent ageing (5), youth intake (6), sporting/board and rival rollover
(10), tenure (12), final review (15), new goals (20), trip events (25).
This already has owners; adding another rollover pipeline is forbidden.

#574 now freezes the completed season's sporting state, records honours/review
and earned league access once, then pauses for the coach's next-season choice.
Acceptance validates the chosen field and cap commitments, invokes existing annual
owners on a detached candidate, transitions contracts and creates the next schedule
and goals. It persists the validated candidate before installation; failures and
replays cannot repeat annual effects. Existing entitlement ownership is preserved,
but no new prize entitlement is enabled. AI allocations use the saved policy above.
Classic and isolated unmarked developer careers retain their separate paths. Every later hook reads a documented completed-season or
new-season view; do not rely on whichever state a previous hook happened to
overwrite. The Champions Series is drawn after the normal rollover when the coach accepts the Premier invitation.

Keep player IDs and history across club moves. A cancelled/failed sale changes
nothing; an actual sale needs a recorded buyer, fee, available funds and cap
validation from #558. Releasing is the separate finance payout operation and
returns the same person to the durable unsigned population. Market refresh is a
visibility change, not deletion of people or regeneration of their potential.

## 8. Calibration inputs and release evidence

| Input / experiment | Owner | Required evidence |
| --- | --- | --- |
| Annual caps, start cash, fees, release, retained costs and old-career finance treatment | #556–#558 | Recorded D1/D2 decisions and validated accounting; no conversion from guessed wage multipliers. |
| Base match payment M, neutral/byes/trials eligibility, facility mapping | #556/#559 | Published eligibility and income table, losing-club viability and once-only awards. |
| Purchased + earned capacity and lower-budget league commitments | #556/#560/#577 | Combined limits, season timing and player/AI rules; first/repeat-win cases. |
| XP rates and seasonal development | #541/#547, then #582 | Current targets: +3–4 mid-career / +6–8 young high-potential overall under agreed setups, no ceiling breaches. |
| Optional-fixture XP | #547/#582 | Compare no events versus full participation; ≤20% extra baseline match XP is a hypothesis, not an implemented cap or proven value. |
| Shorter schedule and tier strength | #569/#573/#582 | Existing season/progression reports, phone duration and credible progress after a season without a new league unlock. |

Use the existing soak, personas, QA/save corpus and progression reporting seams.
No throwaway match-sim measurement harness and no retuning live match rules just
to make a new league harder. Report results against a pinned source revision and
separate proposed inputs from measured outputs. At this baseline finance has no
annual-cap implementation and #541/#547 are open, so full career-economy/XP
calibration cannot truthfully be claimed by #569.

The minimum structural checks are template coverage/no club double-booking,
complete home-and-away pairing, 23 decided cup ties, legitimate byes, stable
IDs/snapshots, corrupt-import preservation, one-time finalisation and finite ties.
The foundation release adds actual watch/skip/worker/recovery equivalence,
league unlock/selection/rollover and multi-season finance/XP evidence for AU/UK on all supported
difficulties. Test losing/average/recruitment-first/academy-first/cap-first clubs,
with entrants and decliners. Add youth substitution and early-series termination
checks when those formats are enabled.

Run repository-required TypeScript/Vitest/build, PR CI/WebKit and QA gates. An
independent checker reviews the issue's completion criteria and diff under
[AGENTS.md](../../AGENTS.md#development-process).
Observe losing seasons, cup runs, league unlocks and deliberate next-season choices
on a phone. Initial Open Cup release proof does not replace wider #582 balance
acceptance or enable overlapping player assignments. Merge follows AGENTS.md.

## 9. Extension rule

The [v0.2 catalogue](career-opportunities.md#7-working-event-catalogue-and-connected-opportunities)
adds individual challenges, player assignments, beach/fives and playful recurring
opponents to the earlier Community Shield, derby trophy, salary challenge,
homegrown cup and other design seeds. No five-event limit is imposed.
Before enabling another event, define its decision, entrants, dates, eligibility,
finite results, reward policy, seasonal XP/load cost and regression proof. Reuse
the shared lifecycle; extra match rules or a wider international world require a
separate scoped specification.
