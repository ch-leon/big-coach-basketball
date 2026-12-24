# Finance prototype contract — FIN v1

For [#556](https://github.com/ch-leon/nrl-sim/issues/556), part of
[#555](https://github.com/ch-leon/nrl-sim/issues/555). Product intent:
[finance](../project/records/product-documents/simplified-finances-and-salary-cap-progression.md) and
[career competitions](../project/records/product-documents/career-progression-competitions-and-rewards.md).

Leon accepted the model for **initial testing on 11 November 2026**. These are
starting rules and adjustable coefficients, not measured balance or launch
sign-off. Source audited: `8b5e34a7fed4d39b1ab57cf03825d64804755524`
(merged competition foundation). Its save version is 27. This contract does
not reserve the next save version.

This slice publishes executable quotes in
[`financeRules.ts`](../../src/data/financeRules.ts), an opening-inventory audit
and this delivery contract. #557 now separates cash from the annual cap for
new careers: salaries are season commitments, weekly wage/upkeep/overhead
deductions are retired, and saves from before that format are rejected rather
than converted. #558 now charges the signing fee, queues a fee-free
renewal and pays the release payout, and refuses a signing that does not fit
the cash and the cap. Receipt-backed match income and upfront investments now implement #559;
Finance now sells cap upgrades. The full presentation remains #561. End-to-end balance is #562. A funded
sale between clubs subsequently shipped through [#716](https://github.com/ch-leon/nrl-sim/pull/716) for #572.

## League integration delivered — 18 November 2026

[PR #719](https://github.com/ch-leon/nrl-sim/pull/719) delivered normal opt-in League
careers and annual confirmation. Player and AI clubs retain their highest attained
base-cap tier when choosing or being allocated to an easier league. Purchased and
earned additions and lawful exact-term protection survive; downward movement creates
no new protection. New contracts still require ordinary room. Match income uses the
sporting division, not retained financial capacity. The [release record](../status/2026-11-league-selection.md)
links independent approval, CI/full QA and deployment proof. Wider finance balance
remains #562; optional competition prizes remain with #576/#577.

## 1. Decisions and units

| Decision | Initial testing rule |
| --- | --- |
| D1 — Cash/cap and entry | Cash is spendable money; annual player salaries consume registration capacity and never cash. Fresh careers only; no legacy conversion or parallel old-finance career support. |
| D2 — Contracts | One-, two- or three-season fixed-salary deals; no renewal fee; new agreements start after existing promises end. Sign/release prices below are cash, not salary deductions. |
| D3 — Income | Ordinary income belongs to an actually played fixture. Losses receive a guaranteed base, homes add income, performance adds a small bonus. |
| D4 — Investment | Recruitment, facilities, staff and plays cost cash upfront. Retire weekly cash deductions, finance-driven forced sales/bankruptcy and new board borrowing. |
| D5 — Cap growth | Ordinary club cash buys three permanent +5% levels; earned bonuses add against the same tier base. No payment currency/provider is introduced. |

Use integer game-currency units, safe integer balances and explicit rounding.
Cash cannot be spent below zero. Annual salary is a price per **season**, not
per fixture or elapsed interval. Additional events never create salary bills or
extend a contract past its published expiry season. Retuning the prototype must
explicitly version its rules/save boundary; it cannot silently alter saved
promises or promised event rewards.

### Initial profile

| Tier | Annual base cap | Match base M | Bare home extra |
| --- | ---: | ---: | ---: |
| Local | 350,000 | 8,000 | 4,000 |
| Championship | 450,000 | 12,000 | 6,000 |
| Premier | 600,000 | 18,000 | 9,000 |

Player starting cash: Easy 120,000; Normal 90,000; Hard 70,000 (raised for basketball, #102, from
90,000, 60,000 and 45,000). These retain the
existing starting-cash multipliers against a new Normal base. Caps, salaries,
fees, payouts, income and cap-upgrade prices do not acquire hidden difficulty
multipliers. Existing football difficulty rules remain owned by their current
systems; this work does not retune the match engine.

## 2. Salary and contract quotes

**Basketball, 24 December 2026 ([#102](https://github.com/ch-leon/big-coach-basketball/issues/102)).** The caps above were
set for a 30-man rugby squad, and an opening squad of 10 used about half of its cap. Salaries are now 1.6 times the rugby
ones (`SALARY_RATE`), and a signing fee is half a season's salary (`SIGNING_FEE_RATE`), so a signing costs 80% of what it
did. The caps, match pay, gate takings and building prices did not move: a saved career checks its caps and match pay
against this table, so changing them would stop careers from opening. Salaries already signed stay as they are.
[What it did to the money](../status/2026-12-basketball-money.md).

A player's yearly worth (`annualWorthQuote`) is 20 times the single existing
`wageForOverall(rating)` curve, and his salary is 1.6 times that. These are fixed unit choices, **not** a conversion
of an existing save or a count of matches. Prices round to the nearest 100.
For illustration, an age-25 player with ordinary potential demands 22,400 at
rating 40, 51,200 at 70 and 124,800 at 90.

Implementation coefficients chosen for this testing profile:

- Age factor: 1.02 through 21, 1.00 through 29, 0.98 through 33, then 0.95.
- Potential headroom is mean ceiling minus mean ability over the position's
  four shown stats. Premium is `clamp((headroom - 10) × 0.002, 0, 0.05)`.
- Welfare's old 10% salary reduction becomes a maximum 3% reduction on a **new
  agreement**. Retain its football/morale effects. No old contract is repriced.
- Retire reputation/season salary inflation and the old morale pricing swing.
  A changed demand should have an ability/age/potential/staff explanation.

Active signed salaries are immutable during their term. Generation creates
actual offers before a fresh world is installed: every starting club must fit
its cap, have legal unique people and use the agreed position/ceiling model.
`openingSalaryOffers` permits at most 5% off each initial market quote, rounding
to whole units, only at this fresh construction boundary. It returns `null` if
that cannot fit. The constructor must reject/rebuild an uninstalled candidate
or correct its authored inputs; it cannot raise the cap or reprice a live team.
Do not call this opening function on promotion, transfer, rollover or import.

### Transactions and timing

- A signing pays half of one annual market demand upfront, or 25% of that for a genuine Academy
  prospect. Existing Scout Office discounts apply to this fee only, 10% per
  level up to 30%. The Academy discount is consumed at first signing; it cannot
  reappear whenever the person returns to a shortlist.
- A proposed sale offer is 60% of the undiscounted signing fee (30% of annual market demand).
  That stays below even the maximum ordinary scouting discount's purchase
  price, preventing immediate ordinary sign/sell profit. Academy development
  returns remain possible from finite annual intake, not refresh generation.
- #572 must find a real buyer with cash, roster and cap room. Debit the buyer,
  credit the seller and move the same player/contract/history atomically. The
  quote alone is not a sale, and no-buyer/cancelled/stale offers change nothing.
- A release costs `min(annual salary, 0.25 × unexpired salary commitment)`.
  Count the unplayed fraction of the current saved calendar plus full remaining
  contract seasons, including a queued renewal. When a renewal is queued, the
  annual salary in that cap is the larger of the current deal and the renewal.
  No signing-fee refund. Insufficient cash or a squad-minimum
  breach refuses the action without changing anything.
- A season deal expires at an explicit season end, after every actual final or
  series. An in-season one-season deal covers the rest of that season; show
  that expiry before signing. Two/three-season deals add one/two full seasons.
- A renewal is queued during the final contract season, costs no cash and starts
  at expiry. It is a new promise and must fit that season's published cap.
  Display next-season commitments. Review expiring deals before the
  next season starts; do not automatically replace cheap deals mid-season or
  finance an unaffordable ask with a loan. Unrenewed players become unsigned.
  The signing screen offers one season, the rest of this season. Choosing two
  or three seasons when signing is not in #558; that choice stays with the
  finance presentation ([#561](https://github.com/ch-leon/nrl-sim/issues/561)).

## 3. Cash settlement

Freeze tier M and eligibility in the event/fixture rules. In a cross-tier home
tie use the host tier; in a neutral tie use the lower entrant tier. Both clubs
use that published M. Snapshot applicable facility levels at kickoff, before
any result is accepted.

In selectable League careers, the sporting tier is the club's current saved
division, not its retained salary-cap tier. Retaining capacity after a downward
move does not upgrade lower-division match payments. Existing kickoff promises
and settled receipts keep their frozen amounts.

| Actual fixture | Base per club | Venue extra | Performance | Facility extras |
| --- | --- | --- | --- | --- |
| League, cup or final | 1M | Host 0.5M; away zero | Winner 0.1M; draw 0.05M each | As below |
| Neutral played tie | 1M | 0.25M each, an equal share of the 0.5M pool | Same result bonus | Sponsor only |
| Trial | 0.25M | Zero | Zero | Zero |
| Bye, cancellation, unplayed walkover, idle slot | Zero | Zero | Zero | Zero |

The [Champions Series](career-competitions.md#champions-series) preserves the Premier trial amount ($4,500 per club) for each of played Games 1 and 2. The first pays in Week 1 and the second in Week 4, the original trial weeks. Its decider, forfeits and cancellations pay zero. Its title has no prize cash, sponsorship, cap or reputation payment.

A golden-point game counts as one played fixture. A seeded decider preserves
the actual drawn score; use its saved sporting winner for a knockout win bonus.
Unplayed progression does not create ordinary cash, XP or a win payment. A
separate published title award may recognise a valid completed event; #576 owns
that policy, not a fictitious final gate. Fewer than two entrants is no event.

Ordinary income, sporting prizes, reputation, honours and next-season cap
entitlements have distinct stable receipt identities. Extend the common result/
reward boundary, never pay from a report or view. Accepting a sporting result
and committing its receipt should be one state update. Settlement must also be
independently idempotent: an accepted saved result missing its settlement can
be reconciled without replaying stats/XP. Receipt and cash effects commit
together; duplicates, re-open, reload, skip and repeated worker deliveries do
not credit twice. Existing unpaid v27 prototypes do not gain retroactive claims.

## 4. Investments and recurring effects

Retain the twelve-facility catalogue, level-three ceiling and existing football/
progression effects. Keep current non-grandstand construction/upgrade prices for
the first comparison. New upfront grandstand prices are 30,000/60,000/90,000
to enter levels 1/2/3, replacing 120,000/240,000/360,000.

| Income facility | L1 | L2 | L3 | Eligibility |
| --- | ---: | ---: | ---: | --- |
| Sponsor Board | +0.03M | +0.09M | +0.18M | Each actual eligible non-trial fixture |
| Grandstand | +0.15M | +0.45M | +0.90M | Host's actual non-trial fixture, on top of bare 0.5M |

No income is earned merely by waiting. Neutral gate shares do not use either
club's stand. Keep capacity/crowd presentation consistent with the new cash
quote; the old attendance-times-ticket formula is not an additional payment.

Staff appointment prices: Assistant 16,000; Analyst 12,000; Welfare 14,000;
Direct attack 16,000; Width 19,000; Kicking 18,000; Razzle 25,000. Existing
availability, one-role restrictions and play unlocks remain. Releasing a staff
member pays no refund; a replacement costs its appointment fee. There is no
weekly staff wage or staff charge against player cap.

Retain move/demolition mechanics: moving costs 10% of the **new profile's** L1
build price, demolition refunds 30% of actual recorded construction/upgrade
spend. Reusing old catalogue prices could otherwise refund more than was paid.
Undo must atomically restore cash, ownership and all affected commitments once;
the existing offer ends at a match/advance boundary. Cap-upgrade purchases have
a preview/confirmation, not an unrestricted refundable capacity loan.

## 5. Purchased and earned capacity

`cap = current division base × (1 + 0.05 × purchased level + earned allowance)`.
For selectable League careers, the 18 November 2026 decision replaces the current
division base with the club's highest attained base-cap tier. Higher entry can
raise it; easier entry/allocation never reduces it, for player and AI clubs.
Preserve the existing percentages and lawful exact-term protection; downward
movement itself grants no new protection. Existing legacy careers retain their
current rules. Ordinary fixture income still uses the sporting division above.
No compounding. Three bought levels mean +15%. The proposed first-Shield
entitlement adds +5%; reserve a second +5% for a separately designed later
achievement. That proposal would allow +20% initially and +25% at the future
combined ceiling. League selection does not activate either earned prize.

Finance sells one salary cap level per season once the club reaches the
Championship. The retained cap tier sets the price for levels 1, 2 and 3.
Championship charges $60,000, $120,000 and $240,000. Premier charges
$90,000, $180,000 and $360,000. Local cap accounts cannot buy a level.
Card Week boosts share the three levels. Each held boost reserves one.

The confirmation shows the new cap and cash balance. It checks the offer
again and saves the debit under Other with the level and purchase season.
Each level adds 5% of the base immediately and survives promotion and
relegation. Signed salaries stay unchanged.

The planned Sponsor Shield rule is a permanent +5% from the next season after
the first title, once per club career. Repeats would grant only their published
cash/honours. This is a design rule for later reward integration, not an active
League-career prize. Use the
same entitlement for AI; no second cap system in competition code. For example,
one bought level plus Shield means a Local cap of 385,000, not 385,875.

AI clubs use the same price, salary/cap and entitlement rules, with one minimal
cash/transfer wallet each. Start that wallet at 60,000; credit actual eligible
ordinary receipts/awards and debit signings, releases and cap purchases. Unspent
funds carry. This is the bounded cash operation needed for real transfers, not a
second facilities/business simulation. Initially AI uses no hidden facility
bonuses. It may buy one level after a completed season when cap usage is at
least 85% and cash covers its price plus a 2M reserve. Validate buyer funds and
future commitments on every deal; cash-rich AI cannot exceed its published cap.

#559 credits rival wallets from the same fixture receipts as the player and
charges ordinary free-agent signings plus any voluntary release payout. AI has
no hidden facility income. Real funded inter-club moves remain #572.

Before confirming a new League season, the coach sees the players whose deals
will lapse and the count who would remain under contract. **Review contracts**
opens the existing renewal screen while the completed season is still intact.
The coach can instead confirm the rollover and let those deals lapse.

### Relegation and minimum squads

Relegation is not permission to break a signed contract. Preserve pre-movement
deals and give their exact remaining excess a contract-bound temporary allowance.
That allowance shrinks when protected contracts end or depart; it cannot be
spent on stronger new deals. A renewal is a new promise and must fit the base
plus normal purchased/earned allowances. Display protected excess separately.

**Superseded 4 Dec 2026:** the player's club has no registration minimum and gets
no emergency scholarships (a short club plays a man down; see
`docs/hub/features.md`). Rivals are still topped up to 13 so they stay playable.
The text below is kept as the history of the old rule.

Maintain the current 13-player registration minimum and pack squad cap (currently
30), not a newly assumed limit. If unavoidable retirement/expiry leaves fewer
than 13, permit only enough low-grade one-season Academy/emergency deals to
reach 13. Waive their signing fee so a cash-empty club can resume playing; their
normal annual salary still counts, with temporary cap protection only where
required by surviving protected deals. These scholarships create no cash refund
or resale proceeds; a later ordinary renewal ends the scholarship restriction.
Display the exception. Emergency ceiling: no higher than the current pack's
ordinary starting depth target, with ordinary depth-level potential. No free
top-class replacement and no voluntary sale/release that deliberately creates
an emergency slot. Injury/bans still use normal match eligibility/forfeit rules.
On departure/expiry of all protected deals the temporary cap exception ends;
never convert it to a permanent earned prize. #574 owns applying movement from
the frozen completed season. This also supplies a bounded recovery path after
unaffordable expiries without allowing infinite player/fee generation.

## 6. Fresh saves, state ownership and rollover

The new finance career starts fresh. Bump the actual format when #557 changes
state, reject earlier formats explicitly and reuse existing original export/
restart handling. Do not construct an adapter for old cash, wages, contracts,
facilities, debt or over-cap saves. Do not overwrite a rejected source or an
existing destination when an import is invalid. Preserve normal/developer
namespace isolation and interval-start/live-match recovery.

`GameState.money` remains the player's canonical cash. Rival wallets live with
the canonical rival club records, not copies of rosters. Per-player contracts
own signed salary, start/end season and an optional queued renewal; the market
quote is not another signed salary. Account metadata owns purchased level,
last-purchase season and earned entitlements. Persist a versioned profile and
receipt identities alongside the existing competition/fixture identities. Never
let screens own commitments or turn `money:changed` notifications into cash.

Use the existing tick/season registry; do not add a second season manager.
The audited legacy hooks are aging 5, youth 6, fixtures 10, tenure 12, review 15,
board 20, derby 21 and events 25. #574 reconciled their owners for selectable
League play: freeze sporting outcomes and review, pause for deliberate league
choice, then validate and persist one detached annual candidate with age/retirement,
intake, contract transitions, goals and saved next-season schedules. Preserve the
existing entitlement owners without enabling unimplemented prizes. Failed or stale
confirmation leaves the completed career intact. The Champions Series begins after rollover and contract transitions. Salaries never tick down as cash costs.

Hold financial mutations during an unresolved interval/advance transaction or
revalidate against its canonical state boundary. Atomic sign/release/sale/upgrade
operations validate the whole cash/cap/roster/season precondition before writing
anything. Cancellation and repeat/stale intents leave all wallets and ownership
unchanged. Receipt-backed payouts can recover independently from sporting stats.

## 7. Current-source impact map

| Current owner/effect | Disposition and delivery |
| --- | --- |
| [state factory](../../src/core/state.ts), 200k Normal cash | #557 replaces with 60k and initializes the new profile/accounts/contracts. |
| [player generation](../../src/data/player.ts), weekly `wage`, interval `contractWeeks` | #557/#558 add explicit annual signed commitments and season expiry. Do not reinterpret an old persisted object. |
| [economy](../../src/systems/economy.ts), wages/upkeep/overhead at tick 30 | Retire deductions and staff cash drain; retain interval ownership. No advance can lower cash just for time passing. |
| Economy weekly sponsor, reputation grants, pre-match gate | #559 replaces with receipt-backed played-fixture base/facility/venue income. No old source remains as a second credit. |
| Economy auto-renewal, board-loan fallback, forced sales | Retire; #558 uses queued fee-free renewals and explicit choices. No financial auto-departure mid-match. |
| [contracts](../../src/systems/contracts.ts), early fee and destructive sell | #558 removes renewal fee; #572 replaces sell with funded real-club movement. Disable destructive sale until that path exists. |
| [free agency](../../src/systems/freeagency.ts), fee-only sign, cash-negative release | #558 requires both cash/cap and atomic release affordability. #572 owns persistent unsigned population; refresh is a shortlist, not replacement generation. |
| [staff](../../src/systems/staff.ts), free hire/weekly wage, 10% ask cut | Upfront prices; 3% new-deal ask benefit; no wage drain. Keep football unlocks/morale effects. |
| [facilities](../../src/data/facility.ts), [placement](../../src/world/placement.ts) | #559 retains levels/effects, replaces specified prices/returns, retires upkeep and records actual spend for refunds. |
| [playbook](../../src/systems/playbook.ts) | Retain finite upfront play purchases and football unlock rules; no passive income or cap effect. |
| [undo](../../src/systems/undo.ts), build/sign/demolish refunds | Preserve bounded undo; add canonical contract/cash restoration. Never refund catalogue prices different from paid prices. |
| [events](../../src/systems/events.ts), money/modifiers and `playerWage` | Audit each card before enabling it. Retire automatic weekly money modifiers and active salary edits. Keep affordable optional one-off choices and nonfinancial football effects; defaults cannot create debt. |
| [board](../../src/systems/board.ts), cash solvency/burn, grants, prize/loan repayment | Retire finance-driven failure/borrowing and duplicate grants/prizes. Sporting/development goals remain; #576 owns published cash honours, #574 owns new-season objectives. Keep #483 parked. |
| [competition calendar](../../src/systems/competitionCalendar.ts), [matchday](../../src/systems/matchday.ts) | Reuse guarded result ownership and holds; #559/#576 settle distinct saved ordinary/prize receipts. Current structural suppressions are not a delivered finance system. |
| [finance](../../src/ui/screens/finance.ts), [contracts](../../src/ui/screens/contracts.ts), [recruit](../../src/ui/screens/recruit.ts) | #561 shows cash, annual cap, next-season commitments, actual upfront prices and post-match receipt. Remove weekly/reserve-eight-wages/runway advice. |
| [title](../../src/ui/title.ts), [guide](../../src/ui/guide/pages.ts), [expansion copy](../../src/ui/expansionCopy.ts), [HUD](../../src/ui/hud.ts) | #561 updates difficulty/onboarding and financial warnings; integrate #489 and preserve #551 portrait checks. |
| [save](../../src/core/save.ts), [validation](../../src/core/saveValidation.ts) | #557 rejects pre-finance versions with retained originals, validates all new nested fields and preserves import destinations. |
| [soak](../../src/qa/soak.ts), [persona policies](../../src/qa/personas/policy.ts) | #562 replaces weekly-wage reserves and bankruptcy success criteria with explicit finance targets; retain seed/difficulty/strategy coverage. |

## 8. Evidence, targets and release gates

Reproduce the static audit with:

```sh
npx vite-node scripts/finance-inventory.ts -- --seeds 20 --out docs/status/2026-11-finance-inventory.json
npx vitest run tests/data/financeRules.test.ts
```

The [inventory](../status/2026-11-finance-inventory.json) quotes 120 opening
worlds and 2,880 club bills (20 seeds × two packs × three difficulties). It runs
**no matches**. One AU Premier roster, Reapers at seed 17, has a 607,200 market
bill against 600,000, repeated across three difficulties. The bounded opening
offer fits it; #557 must actually integrate the construction guard. No player
opening bill is over cap in this sample. These are not 2,880 independent seeds,
and neither opening quotes nor passing unit checks establish multi-season balance.

Initial acceptance targets for the existing #562 harness:

- 100% legal initial club rosters and unique player ownership over at least
  100 seeds per pack/difficulty; deterministic generation/reload parity.
- A 14-round bare Local all-loss season earns 140,000, excluding trials/prizes,
  and can make at least two useful recruitment/development purchases without
  entering an optional competition. No passive cash drain, mandatory cup win or
  finance-driven forced player sale.
- Normal starting player commitments generally use 80–95% of base cap; report
  Easy/Hard separately. Do not silently change targets to hide failures.
- Run five seasons for losing/average/winning and recruitment/development/cap
  strategies in both packs/difficulties. Track money, legal squads, cap usage,
  transfer destinations, contracts, earned/purchased levels and upgrade timing.
- No strategy's mandatory first purchase should dominate the others; report
  first-purchase choice and season-three strength/progression/cash. Training
  retains #547's agreed progression targets; do not retune the match sim.
- No duplicate cash/award, increased cap beyond the ceiling, negative wallet,
  broken signed promise, lost player or unpaid/duplicated played fixture in
  save/import/resume/skip/recovery/rollover cases.
- Financial preview and actual result agree at cash/cap limits. Complete phone
  tests at 390×844, 667×375 and 844×390, plus required CI/WebKit/QA and independent review. Follow the current [repository delivery process](../../AGENTS.md).

The original FIN-v1 slice did not establish five-season balance or finance
migration. Normal regional League entry subsequently shipped in #719; its bounded
AU/UK season and phone proof does not replace the wider #562 balance acceptance. #557 accounting → #558/#559/#560 operations
→ #561 presentation → #562 acceptance remains the implementation sequence.
Competition transfers #572, league selection #574 and rewards #576/#577 reuse those
owners instead of adding parallel cash/cap/season systems.

## #559 delivery notes

Save v29 adds saved kickoff promises and both clubs' ordinary receipt breakdowns.
A v28 career keeps its cash and salary promises, starts with no match-income
claims, and receives no retroactive payout for already accepted fixtures. Older
pre-finance saves remain refused. A paid facility records its construction and
upgrade spend; authored/free facilities and pre-v29 facilities without a payment
record have a zero refund basis rather than inventing a past payment.

Income settles in the result update with cash and season books. Observers receive
already-booked notifications for weekly ledger and QA metrics, not a second
payment. Missing settlement may be reconciled without replaying stats/XP. Trial
exhibitions get quarter base; neutral ties use the lower tier; a saved knockout
winner, not an altered score, owns the win bonus. A closed-crowd event still
changes attendance and its published one-off cost, but does not replace the FIN
v1 fixed venue quote with attendance-times-ticket income.

Minimal existing previews show per-match sponsor/venue income and upfront staff
prices; a complete cap/contract/receipt screen is still #561. This slice does not
claim #562 multi-season balance sign-off, funded transfers, cap upgrades, or a
new contract-length/release policy.

## Board objectives (#692)

Solvency is not a board goal. A season has the ladder finish, and, once the club
is known enough, either a rival or a building goal.

The ladder finish is met by the table target, by reaching the grand final, or by
winning the title. In a League career the same rule uses that league’s final and
its finals title. A title season is never a sacking, in Classic or in League
career, even when another goal is missed and patience lands on zero. Patience
still moves: a miss costs one, a clean sweep returns one, and the cap stays at
five. With solvency gone a season has one or two goals, so a bad year costs one
or two points rather than three. Five points is still several poor seasons. The
next season starts from whatever patience the title season left, including zero.

The building goal asks for up to two facilities beyond the count already built
(`BOARD.BUILD_TARGET_EXTRA`). Each must be open, unbuilt and fit on an available
plot. Price the cheapest distinct options together with any active building
discount. If no purchase fits the club's cash and grounds, omit the goal.
Upgrades do not increase the count. At review, ignore legacy goals that exceed
the number of buildings possible, counting any older duplicates already on
the ground. A new target above the catalogue size records the capacity when
assigned, so demolishing a duplicate cannot cancel a valid goal. Use the new
season's sponsor renewals when pricing annual entry. The private draw that chooses rival or building is
still consumed, so later seasons stay on the same sequence. Cash itself is not
judged.

The persona report records each season’s judged objectives and, for every
sacking, which goal was missed.
