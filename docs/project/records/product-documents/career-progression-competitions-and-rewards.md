# Career progression, competitions and rewards

[Project library](../../README.md) · [Product Documents](README.md)

> Project record imported on 10 December 2026. See the project hub for current scope and the relevant spec for current rules.

The [approved Champions Series rules](../../../specs/career-competitions.md#champions-series) supersede the Weeks 26–28 draft below. Confirming Premier after a Premier title schedules a preseason best-of-three inside the 25-week calendar, with original trial payments and a winner's banner. [#581](https://github.com/ch-leon/nrl-sim/issues/581)

The [approved career completion rules](../../../specs/career-competitions.md#career-completion-and-score) lock a score at the first Series win. Keep Playing resumes the next week in the same save, with later titles going into History. [#823](https://github.com/ch-leon/nrl-sim/issues/823)

## Event discovery — live and verified

Requested on 2026-11-20 after Leon missed Showground registration. [PR #752](https://github.com/ch-leon/nrl-sim/pull/752) is merged and deployed in <b>build 8f487ee</b>. Open <b>Club → Events · View all</b> for direct access to the current opportunities. The main card shows their nearest deadline/status; the full list explains booked, completed, locked, cancelled and missed entries. League still has the original event cards.

Last entry weeks: <b>Skills Camp 4, Showground 5, Open Cup 6, qualified Invitational 13</b> (Invitational opens Week 9). Play Week and fast-forward warn before closing an unentered opportunity; a later-opening Invitational stops the run while entry is still possible. <b>Review events</b> leaves the clock unchanged. <b>Continue without entering</b> deliberately skips for that advance/run, without permanently suppressing reminders. Booked, declined and completed entries do not prompt. A missed window stays closed this season and shows its next seasonal opportunity. Dates, rewards and saves are unchanged.

On short phones, the home cards scroll clear of the dock and install hint so Events, decisions and board warnings remain reachable. Building placement hides the cards. Independent Claude review, required CI (5,445 tests; 264 screens checks) and full QA (74 phone and 74 desktop steps, zero errors/layout failures) passed. All nine public journeys passed: six event-reminder journeys plus three genuine challenge journeys, with zero errors. Three fresh title checks confirmed build 8f487ee before and after testing. [Release approval and evidence](https://github.com/ch-leon/nrl-sim/pull/752#issuecomment-7022080481). Full mechanics: [Big Mick’s Break the Line — rules, coaching and rewards](big-micks-break-the-line-rules-coaching-and-rewards.md).

## League Career path

Follow the [career path](../../../specs/career-competitions.md#following-the-career-path) from Club to League for the current goal, permanent league access, the annual Series invitation and the first Series result in History. [#578](https://github.com/ch-leon/nrl-sim/issues/578)

## Individual challenges — delivered and verified

2026-11-19: Leon approved <b>Big Mick’s Break the Line</b>, combining a three-opponent gauntlet with carrying and defending against each rival. The first event is Week 6, with a harder playable Week 14 Invitational unlocked by winning. Starting rewards are 60 + 60 winner base XP/\$8k and 80 + 80 winner base XP/\$16k, plus personal champion honours. Each edition is free, once per season, and replaces that week’s training while a reserve covers the club fixture.

The complete readable guide is [Big Mick’s Break the Line — rules, coaching and rewards](big-micks-break-the-line-rules-coaching-and-rewards.md). It records scoring, the finite tie-break, every attacking/defensive choice, energy and trait rules, named rival ratings, exact starting formulas, registration/return dates, awards, repeat policy, permanent club qualification, auto-coach/skip, saves and recovery. <b>Original challenge release: feb1534. Event discovery and reminders are live in 8f487ee.</b> [PR #745](https://github.com/ch-leon/nrl-sim/pull/745) delivered the game and repository plan; [PR #750](https://github.com/ch-leon/nrl-sim/pull/750) completed stable controls throughout booking, coaching and results. Both merged after independent Claude approval and green required CI/full QA. All three deployed challenge journeys passed, including both event returns and saved rewards. [Play NRL Sim](https://ch-leon.github.io/nrl-sim/) → <b>League → Big Mick’s Break the Line</b>. Detailed evidence and retained limits are in the guide.

## Player assignments — Skills Camp delivered

2026-11-19<br />Leon chose <b>Skills Camp</b> as the first player assignment and asked for early-season access. <b>Book in Weeks 1–4; away for the opening league match in Week 5; return before Week 6 selection.</b> One free place per club per season, for one real fit and unbanned squad player. A reserve covers while the club continues playing.<br />The accepted starting reward is <b>70 base XP replacing normal weekly training</b>, with existing age/trait modifiers, ceilings and automatic/manual point spending; no home-facility XP bonus. Choose a supported focus in automatic mode. Cancel before departure; no recall during the one committed week. Cancel the booking before selling the participant or removing necessary cover. Recheck eligibility and cover at departure; failed departure cancels with a reason and no camp reward.<br />The same player and ownership survive the trip. Return, development and the report must save together exactly once. These are approved starting values for testing, not final balance acceptance. <b>Live and verified.</b> [PR #742](https://github.com/ch-leon/nrl-sim/pull/742) merged at <code>bb5fecb2</code>, including booking/cover UI, saved development reports, save v34 migration and protected paused-match recovery. [Claude approved the exact integrated commit](https://github.com/ch-leon/nrl-sim/pull/742#issuecomment-6994768216). [CI](https://github.com/ch-leon/nrl-sim/actions/runs/44420651504) passed 5,166 tests, type checking, build, all four WebKit groups and both required aggregates; screens passed 255/255, including all five camp journeys. [Full QA](https://github.com/ch-leon/nrl-sim/actions/runs/44420679885) passed 20 actual paired camp/stay careers, the three-season soak, phone and desktop season playthroughs, two-season career comparisons and enforced performance limits on its first run. [Deployment](https://github.com/ch-leon/nrl-sim/actions/runs/44423507445) succeeded; the public build identifier was verified as <code>bb5fecb</code>, and all five camp journeys passed against that live build with zero browser errors. The iPhone-configured bundle also passed the camp browser journeys; physical-device play remains Leon’s play-test. [Play the live game](https://ch-leon.github.io/nrl-sim/): open <b>League → Skills Camp</b> during Weeks 1–4, book a player, and play through the Week 5 opener to see the return before Week 6. [Repository evidence and limitations](https://github.com/ch-leon/nrl-sim/blob/main/docs/status/2026-11-player-assignments.md). [Delivery issue #708](https://github.com/ch-leon/nrl-sim/issues/708) is closed. Broader #582 balance remains open. Big Mick’s coached individual event is tracked in the current release update above. Community appearances, gear and sponsor rewards remain later slices.

## Optional Open Cup delivered — 2026-11-19

The first optional cup is live in normal AU/UK League careers through [PR #736](https://github.com/ch-leon/nrl-sim/pull/736), merged at <code>6b1cfa76</code> and [deployed to the public game](https://github.com/ch-leon/nrl-sim/actions/runs/44331460746). [Play the live build](https://ch-leon.github.io/nrl-sim/): open <b>League → Open Cup</b> before Week 7.

- Entry is free and optional through Week 6. Enter, decline or change the choice before the draw closes; missing the deadline means sitting out that year while 23 other clubs continue their cup. Cup dates are Weeks 7, 10, 13, 16 and 19.
- Played wins pay the saved extra cash policy of 1M/1M/2M/3M/5M, +1 reputation per win and +2 more for a played-final title, within existing reputation bounds. Ordinary match income is separate. A played final records the full registered squad, including reserves, in a lasting trophy.
- Byes, forfeits and cancellations grant no cup prize. After the draw, withdrawal forfeits the next actual tie on its date; an opening bye waits for that tie. Earlier earnings remain. Club salary-cap capacity and main-league unlock rules are unchanged.
- The League screen shows the choice, terms and bracket. Match reports show saved income and prize receipts; History keeps the registered squad after transfers or retirement. Save version 33 preserves genuine older careers without retroactive awards.

<b>Release proof:</b> [Claude approved the final reviewed head](https://github.com/ch-leon/nrl-sim/pull/736#issuecomment-6981852878). [CI](https://github.com/ch-leon/nrl-sim/actions/runs/44326978534) passed 5,083 tests, type checking, build and all WebKit checks; screens passed 250/250 including all 10 Open Cup cases. [Full QA](https://github.com/ch-leon/nrl-sim/actions/runs/44327001881/attempts/2) passed career agency, the three-season soak, both phone/desktop playthroughs and all enforced performance limits. The performance check required one unchanged retry; [#739](https://github.com/ch-leon/nrl-sim/issues/739) retains the unresolved timing investigation. Existing long-opponent dock clipping remains [#738](https://github.com/ch-leon/nrl-sim/issues/738).

The public build identifier was verified as <code>6b1cfa7</code>; all 10 Cup journeys also passed against that deployed build with zero browser errors, including an actual simulated win and its saved prize. Controlled-score title/rollover scenarios are labelled separately; they are functional proof, not balance evidence. Repository specs, plans, hub and delivery status are updated and linked from the PR.

<b>Still open:</b> these prizes are approved starting values for testing, not #582 balance acceptance. Skills Camp assignments subsequently shipped in #742; Big Mick’s watched/coached challenge has its current release status above. Future cap entitlements, fives/beach events, new traits, sponsors and gear remain separate delivery work. The wider #576/#578 scope is not closed by this cup release.

## Open Cup choices confirmed — 2026-11-18

Leon confirmed free entry from the start of the season until just before Week 7, with cup matches in Weeks 7, 10, 13, 16 and 19. Missing registration means sitting out that year's cup. The coach may change the entry choice before the deadline; the draw is fixed when registration closes.

Use the planned extra win prizes of 1M, 1M, 2M, 3M and 5M, plus reputation and a trophy, as <b>initial values to test and balance</b>. These prizes are separate from ordinary match income. With a Local match base of \$8,000, the cash amounts are \$8,000 / \$8,000 / \$16,000 / \$24,000 / \$40,000. This is approval to test the values, not a balance sign-off.

Optional Open Cup entry, saved cash/reputation/honours and receipt-backed presentation were implemented together in [PR #736](https://github.com/ch-leon/nrl-sim/pull/736), using save version 33. The release update above records independent review, CI/full QA and public-build verification. This covers the Open Cup part of #576/#578; future cap entitlements, wider opportunity views and #582 balance remain separate. Club salary-cap capacity remains governed by the retained-capacity decision below.

## League capacity decision — 2026-11-18

Leon confirmed: <b>keep the club’s salary-cap capacity; choosing an easier league does not reduce it.</b> This resolves the voluntary lower-league entry question in the earlier design. Player and AI clubs retain their highest attained base capacity; entering a higher tier can increase it. Purchased and earned additions survive, as does lawful protection attached to exact existing signed terms. Moving down creates no new protection. Signings and renewals must still fit the club’s ordinary available room. No forced releases, salary rewrites or recurring salary cash charge follow from choosing an easier league. Match income follows the chosen sporting division.

[League selection PR #719](https://github.com/ch-leon/nrl-sim/pull/719) implements this rule alongside explicit New Game entry, permanent title unlocks and annual confirmation. It merged at <code>a448210c</code> and is deployed. The public game showed build <code>a448210</code>; a fresh League career confirmed Local and retained the accepted league after reload with no browser errors. [Play the live build](https://ch-leon.github.io/nrl-sim/). [Issue #574](https://github.com/ch-leon/nrl-sim/issues/574) is complete.

[Claude approved the reviewed head](https://github.com/ch-leon/nrl-sim/pull/719#issuecomment-6970835927), every [CI/WebKit check and aggregate passed](https://github.com/ch-leon/nrl-sim/actions/runs/44249628663), and [full QA passed](https://github.com/ch-leon/nrl-sim/actions/runs/44249683785), including career-agency, soak, phone/desktop playthroughs and performance. The screen suite passed all 240 checks, including 22 League cases; its first hosted attempt timed out during a dependency-heavy run and the unchanged retry passed. [Deployment succeeded](https://github.com/ch-leon/nrl-sim/actions/runs/44255624603).

Real AU and UK simulation completed two seasons per region and accepted Season 3. Those runs did not win titles; separately labelled controlled fixtures verified title unlocks, staying, moving up, retained capacity on moving down, and returning after losses. Open Cup entry and Skills Camp assignments subsequently shipped; Big Mick’s watched challenge has its current release status above. Other special-event formats and gear remain later slices. [Current implementation evidence](https://github.com/ch-leon/nrl-sim/blob/main/docs/status/2026-11-league-selection.md).

## Historical execution coordination — 2026-11-17

Leon authorised orchestrated implementation with subagents and independent review. [Design PR #709](https://github.com/ch-leon/nrl-sim/pull/709) is merged at <code>5ed3daf9</code>, with the approved direction, reconciled repository plan and concrete player-continuity implementation plan. Claude approved its final <code>d7a87b0a</code> head; every CI/WebKit check and full QA passed. This publishes the design and plan, not the later league-choice or special-event gameplay.

- [Tracker #323](https://github.com/ch-leon/nrl-sim/issues/323), [annual league choice #574](https://github.com/ch-leon/nrl-sim/issues/574), [presentation #578](https://github.com/ch-leon/nrl-sim/issues/578) and [foundation validation #582](https://github.com/ch-leon/nrl-sim/issues/582) are reconciled to v0.2.
- Delivery slices: [player assignments #708](https://github.com/ch-leon/nrl-sim/issues/708) shipped as Skills Camp in PR #742. [Watched/coached individual challenge #710](https://github.com/ch-leon/nrl-sim/issues/710) shipped in [PR #745](https://github.com/ch-leon/nrl-sim/pull/745), with the dialog follow-up delivered in [PR #750](https://github.com/ch-leon/nrl-sim/pull/750); all three public challenge journeys are verified. [Distinct small-sided event and invitation chain #711](https://github.com/ch-leon/nrl-sim/issues/711) remains planned; gear and sponsors stay later.
- First implementation delivered: [persistent players and funded sales #572](https://github.com/ch-leon/nrl-sim/issues/572) is complete through merged [PR #716](https://github.com/ch-leon/nrl-sim/pull/716), at <code>03812a16</code>. Players persist across discovery and seasons, transfers have an actual funded buyer, club spells and retirees remain readable, and sale terms require confirmation. [Claude approved](https://github.com/ch-leon/nrl-sim/pull/716#issuecomment-6941417666) final head <code>6144f108</code>; every [CI/WebKit check](https://github.com/ch-leon/nrl-sim/actions/runs/44036288907) and [full QA gate](https://github.com/ch-leon/nrl-sim/actions/runs/44036425669) passed, including the soak, career-agency comparison, performance and phone/desktop playthroughs. The half-time harness gap was repaired separately in merged [PR #718](https://github.com/ch-leon/nrl-sim/pull/718). [Deployment succeeded](https://github.com/ch-leon/nrl-sim/actions/runs/44038855633), and the public bundle was verified to contain build <code>03812a1</code>. [Play the live build](https://ch-leon.github.io/nrl-sim/): reload, review and sell a player, then find him at the named buying club and inspect his club history. League choice, unlocks, Open Cup entry and Skills Camp subsequently shipped, and Big Mick’s challenge is tracked above; [#574's readiness note](https://github.com/ch-leon/nrl-sim/issues/574#issuecomment-6941013171) records the next entry/rollover decisions.
- Different-tool review uses Claude Code after Leon's explicit permission to send the source/diffs for these read-only reviews. A launched review is not a checker verdict. Local Codex reviews, CI/QA and final independent approval remain separate evidence.

The earlier execution notes below are historical. Current issue/PR evidence governs implementation and release status.

## Approved career direction — v0.2

> Leon approved this direction and requested a proper design specification on 2026-11-16. Main leagues stay believable; the surrounding events, opponents and rewards are playful and Kairosoft-inspired. The detailed event names, numbers and delivery slices remain working designs. This is a product-design update, not a claim of runtime delivery.

This revision supersedes the earlier automatic player-club promotion/relegation, Nines-only event scope, whole-club-only scheduling and delivery sequence. The earlier technical detail and execution evidence are preserved below as historical v0.1 context; their state, save, finance and result protections still apply unless explicitly revised here. Use the latest finance/progression decisions when implementing.

Project: [NRL Sim](../project-snapshot/nrl-sim.md). Existing delivery tracker: [#323](https://github.com/ch-leon/nrl-sim/issues/323). Repository design copy: <code>docs/specs/career-opportunities.md</code>; revised plan: <code>docs/plans/2026-11-career-competitions.md</code>. The repository design is published through merged [PR #709](https://github.com/ch-leon/nrl-sim/pull/709). The execution section above records the reconciled issue bodies and current implementation status.

## 1. Experience and agreed decisions

A believable rugby club lives in a playful Kairosoft-style sporting world.<br />Build a squad, earn access to harder leagues, choose what to enter each season,<br />and send players on smaller adventures around the main competition. There is<br />always something useful or delightful to pursue, without needing to enter everything.

The agreed direction is:

- The coach chooses an eligible main league each season. Winning unlocks harder<br />leagues; it does not automatically move the player club into one.
- Main leagues stay believable. Optional cups, unusual formats, eccentric<br />opponents and rewards make the wider world playful.
- Competitions open during particular parts of the in-game year. Deadlines and<br />overlapping commitments create choices and can mean missing an event that year.
- Send an individual, a selected group or the team to events or training. Players<br />away on assignments can miss club matches, creating opportunities for reserves.
- Individual challenges include watching and coaching. Direct-control minigames<br />are not the chosen direction.
- Rewards can develop a player and the club: XP, traits, badges, sponsors,<br />salary-cap opportunities, honours and access to further events.
- Boots, headgear and other gear with boosts are a later expansion.
- Recurring events, connected invitations, familiar opponents and personal goals<br />should keep careers interesting after the first top-league title.

Example: send a reserve prop to Big Mick's Showground challenge, cover his absence at home,<br />coach him through the carrying and defending rounds, then bring back XP, a personal<br />champion honour and a club cash prize. The club permanently qualifies for the harder<br />Invitational, starting later in that same season, and may send any eligible player.<br />Sponsors and gear remain future expansions.

## 2. What changes from the previous plan

| Previous assumption | Revised requirement |
| --- | --- |
| A title automatically promotes the player; finishing last relegates them | A title grants a lasting league unlock. The coach selects next season's eligible main league. Poor results do not erase earned access. |
| A linear three-division climb defines the career | Three strength tiers remain useful prototype content; the catalogue can branch into other leagues and invitations. |
| Every event is a full-club Nines competition | Keep Nines for main leagues and the Open Cup; introduce individual contests, training assignments and small-sided formats through their own scoped rules. |
| The club can never have simultaneous competitive commitments | Its main team still cannot play two fixtures at once. Separate, disjoint player groups may attend an assignment while a legal main team plays. |
| The first five competition families define delivery | Retain those events, and add assignments, a watched individual challenge and a genuinely different team event as planned capabilities. |
| Rewards mainly mean club cash/cap/honours | Include player development, traits, personal badges, sponsors and invitation chains; equipment follows later. |

The v0.1 automatic promotion/relegation rules remain historical prototype context. Selectable league fields and AI allocation shipped in [PR #719](https://github.com/ch-leon/nrl-sim/pull/719): staying preserves membership; moving up displaces the lowest-ranked AI in each crossed higher field down a vacancy chain, and moving down moves the highest-ranked AI in each crossed lower field up. Allocation uses original completed standings and saved tiebreak order, preserves persistent clubs and unique field membership, and is shown before confirmation. Existing finance, player continuity, deterministic results and recovery requirements continue to apply.

## 3. Choosing leagues and earning access

Working structure: one main league per club per season, plus optional cups and<br />assignments. Local, Championship and Premier remain starting labels, not a final<br />catalogue or fixed league count. AU and UK remain regional identities, not difficulty tiers.

At season planning, show all currently available league choices and discoverable<br />future leagues. Each entry explains its strength, format, dates, eligibility,<br />budget basis, rewards and what winning unlocks. Strength and eligibility are<br />different: the coach may enter an unlocked league even when the squad is an underdog.

League access is permanent within that club career once earned. A time-limited<br />invitation is separate and may require a recent result. An expired registration<br />window closes this year's entry, not the lasting unlock. Requirements must name<br />the exact achievement, such as a finals title; a minor premiership is a separate honour.

The coach may stay in an easier league to rebuild or pursue another ambition.<br />Its published rewards remain appropriate to that level; easier titles cannot<br />repeatedly grant a first-win upgrade. Do not silently scale opponents up to match<br />the squad or force a harder league because the club won.

Before confirming, preview the club’s retained annual salary-cap capacity and all covered signed commitments using the finance system. As agreed on 2026-11-18, choosing an easier league never reduces capacity. Higher entry can raise it; purchased and earned additions and lawful exact-term protection survive. Player and AI clubs use the same rule. New deals still need ordinary cap room, downward movement grants no new protection, and match income uses the chosen sporting division. No entry silently releases players or rewrites contracts.

Keep at least one accessible entry route each season. Time cannot advance past<br />the initial league-choice gate without a deliberate valid selection. Once confirmed,<br />snapshot the field and rules; no mid-season league shopping or rerolled opponents.

## 4. A calendar with meaningful trade-offs

Use game time, not real-world dates, login streaks or waiting timers. A calendar<br />interval is independent of a league round. The existing 25-slot structural<br />prototype is an input to pacing tests, not a promise about final year length.

| Seasonal window | Example opportunity |
| --- | --- |
| Planning/preseason | Choose the main league, trials, youth festival, beach trip or a training camp |
| Main season | League fixtures, cup dates and short individual assignments |
| Midseason festival | Forward challenge, kicking contest or a small-sided tournament |
| Run-in/finals | Main sporting targets; deliberately costly opportunities to send a star away |
| Season end | Champions invitation, touring event, awards and next-year unlock preview |

Each offer has a registration window, start and return boundary, participant<br />requirements and an explicit commitment. Show known windows early enough to plan.<br />Discoverable locked events show their requirements; a mystery invitation may hide<br />its opponent or flavour until discovery, but never its rules or costs at acceptance.

Three conflicts have different treatment:

1. Two main-team fixtures clash: block entry or offer an explicit legal alternative.
2. The same player is assigned twice: block that selection; name the conflict.
3. An assignment overlaps a club fixture: allow it if the remaining squad can<br />meet known lineup requirements, and list the affected fixtures and absentees.

Reserve the full published commitment, including possible later rounds, so an<br />unexpected cup run does not create an invisible scheduling conflict. Event-specific<br />early return after elimination must be stated. Registration rechecks availability<br />atomically; a preview is not a reservation.

Repeat major opportunities in later years. Missing this year's beach event should<br />create a plan for next season, not permanently remove a large part of the game.<br />Rest and declining remain valid choices. No obligatory stream of event pop-ups.

## 5. Sending players on assignments

An assignment belongs to real player IDs in the existing squad. It does not<br />create a second copy, transfer their club ownership or generate a replacement star.<br />Its saved record owns its participants, dates, rules, progress, coaching choices,<br />return state and reward outcomes.

The player-facing loop is:

1. Discover an opportunity and inspect its requirements, risks and rewards.
2. Choose eligible participants and see who covers their club places.
3. Confirm the commitment after checking fixture clashes and return timing.
4. Continue managing the club; stop at meaningful event/coaching moments.
5. Watch and coach a contest, or receive a concise training progress report.
6. Welcome the players back with a factual result, development and saved honours.

Assignments may last one interval or several. Initial ideas include a specialist<br />kicking camp, community coaching tour, elite training invitation and sponsor<br />exhibition alongside competitive events. Exact durations and effects belong to<br />the event's definition, not to the flavour of a news message.

Away players are unavailable to club selection and other assignments. Enforce this<br />in manual lineup, auto-pick, bench, training, skip and background result paths.<br />An assignment's training/recovery policy substitutes for ordinary activity where<br />applicable; it never gives an extra global weekly tick or duplicate training reward.<br />Define return timing as an explicit calendar phase before or after fixture selection.

Before departure, cancellation follows the disclosed entry policy. After departure,<br />each event declares whether recall is possible, when the player returns, and what<br />is forfeited. Injuries or bans after registration trigger a legal replacement or<br />withdrawal policy, never a generated stand-in. Protect pending assignment ownership<br />during a sale/release; the transfer slice must define and enforce the handoff before<br />allowing it. Terminal failures must return affected players and explain the outcome.

The initial small-sided events use selected groups from the existing squad. A<br />separate reserve-team simulation is not required.

## 6. Watching and coaching special events

Individual contests must contain short animated action and meaningful coaching<br />decisions with visible consequences. They are not just a result card or a direct-control<br />action game. Use skippable introductions, readable opponents and a quick rematch rhythm.

Working example — <b>Big Mick's Break the Line</b>:

- Select one player using relevant abilities, traits and current condition.
- Inspect the next opponent and choose an approach such as power, footwork or<br />conserving energy. These are proposed choices; the event rules must give each<br />a distinct, explainable trade-off rather than a universally best button.
- Watch a short carrying/tackling round; read why it succeeded or failed.
- Coach between rounds in response to the opponent and remaining stamina.
- Complete a finite final/decider and return with the published rewards.

Kicking events use attempt choice and confidence; beach/fives events use lineup,<br />rotation and combinations. Each format earns its own decisions and presentation.<br />Sand, crowd, floodlights, eccentric hosts and a podium distinguish events visually.

At a coaching checkpoint, game advancement pauses until the coach chooses or<br />explicitly selects auto-coach. Fast-forward must not silently miss decisions.<br />Skipping presentation uses the saved auto-coach policy and the same simulation;<br />watching and skipping with identical seeds and choices produce identical outcomes.<br />Automatic coaching must be viable, without an exclusive watch-only prize.

Save event identity, progress, random state and choices at supported boundaries.<br />Reloading or replaying a celebration cannot reroll a completed round or award its<br />prize again. On an incompatible event-engine update, use an explicit recovery<br />boundary and retain already committed rewards; do not leave a player away forever.

## 7. Working event catalogue and connected opportunities

The Open Cup uses the initial test policy recorded in the release update and implementation contract. The remaining names, formats and rewards below are design candidates: a broad catalogue, not a promise that every row ships together. Each new event needs authored rules, eligibility, calendar load, finite outcomes and tested rewards before activation.

| Event | Entry and distinctive decision | Reward direction / next ambition |
| --- | --- | --- |
| Open Cup | Full club; cross-league knockout and giant-killing opportunities | Round cash, reputation, trophy |
| Sponsor Shield | Short comparable-strength invitational | Sponsor opportunity and a bounded first-title cap entitlement |
| Rising Stars Festival | Youth participation and guaranteed group matches | Player development, academy-labelled cash, real prospect scouting |
| Champions Series | Earned qualification; adapt across a short series | Prestige, honours, a club display |
| Budget Cup / Salary Challenge | Restricted registered squad budget | Recruitment/tactical achievement and prize cash |
| Homegrown Trophy | Club-trained participation | Academy identity and honours |
| Big Mick's Break the Line | One player; three country-show carry/defend duels and a finite bonus if tied | Completion/title XP, personal champion honour, club cash prize and permanent access to the playable Invitational; sponsors and gear are later |
| Sunset Beach Fives | Selected group; sand, short games, limited kicking, lifeguard opponents | Team development, beach trophy, island-circuit invitation |
| Floodlit Fives / Floodlight Cup | Small squad; open space and quick turnarounds under lights | Cash, development, neon trophy, elite edition |
| Golden Boot Island | One kicker; limited attempts, wind and awkward angles | Kicking development, specialist coaching; distinctive boots only after gear ships |
| Fastest on the Field | One runner; heats and an agility final | Development, personal honour, boot-sponsor opportunity |
| Club Skills Relay | Passing, kicking and running roles shared by a group | Shared development and a balanced-squad achievement |
| Legends Invitational / Old Boys' Last Stand | Skilled veterans with limited stamina | Mentor opportunity, classic kit and club history |
| Big Blokes Invitational | Forward-only small-sided eligibility | Forward development and a distinctive sponsor |
| Underdog Express | Travelling event for overlooked/developing players | Reserve-player breakthroughs and invitations |
| Mystery Invitational | Discovered through prior achievements; rules revealed before accepting | Rare opponents, decoration or personal title |
| Training and community assignments | Individual/group development or local appearances | Specialist progress, local support and sponsor relationships |

Community Shield, Derby Trophy, Weekend Festival, Giantkillers Cup, Anniversary<br />Exhibition and an international invitational remain additional seeds from the<br />earlier plan. Travel can initially be a stated time commitment and setting;<br />an international simulated league world is a separate scope decision.

Example chain: local beach festival → island invitation → island circuit →<br />reigning beach champions. Define the qualifying achievement for each link. Entry<br />can be a milestone without winning every event; harder main-league unlocks still<br />follow their explicitly published title requirements.

Recurring named opponents and hosts retain stable identities and honest results.<br />Never rig a draw, invent a previous win or alter a rival's outcome to force a story.<br />After completing a chain, retain its history and offer replay, alternate squad,<br />collection or title-defence goals instead of endlessly inflating enemy stats.

## 8. Rewards, progression and later gear

| Reward | Purpose and boundary |
| --- | --- |
| XP | Develop the recipient through existing progression and fixed potential ceilings. A substantial event award is visible and earned, not unbounded stat growth. |
| Trait | A defined gameplay speciality with prerequisites, compatibility/stacking rules and a documented effect; no arbitrary new stat system. |
| Badge/title | Visible personal or team achievement; cosmetic by default. Any gameplay effect must be declared separately as a trait/effect. |
| Sponsor | A concrete offer or unlock with disclosed terms; accepting an opportunity and receiving money are distinct outcomes. |
| Cash | Existing club currency and reward ledger; no new mandatory event currency. |
| Cap entitlement | Existing annual-cap system, disclosed activation season and duration, career-wide first-win identity and shared earned limits. |
| Honour/display/kit | Lasting club identity in history, grounds or presentation. |
| Invitation/access | Opens a next goal, with permanent unlocks distinct from annual qualification. |
| Gear — later | Boots/headgear with visible, preferably situational boosts. Requires a separate equipment, effect and balance design. |

One event may reward both player and club: the prop gets XP and a badge while<br />the club receives a sponsor opportunity. Do not promise every type for every event.<br />Specify first-win and repeat-win rewards before entry. Repeated titles can award<br />cash, bounded XP and honours, but not stack the same permanent club upgrade.

Reconcile large challenge awards and specialist training with the existing XP<br />targets and non-league allowance experiment. The previous 20% suggestion is a<br />hypothesis, not a settled cap that silently cancels an advertised prize. Publish<br />any limit before entry and measure whether the payout feels worthwhile.

Cap rewards remain capacity, not cash, and use the same finance owner as purchased<br />upgrades. Reconcile all event sources against a single earned-cap limit rather than<br />letting each event add its own unlimited allowance. Neither loss nor an expired<br />sponsor may silently rewrite signed contracts.

The game must remain viable for clubs declining optional events. Novelty prizes<br />must not make participation compulsory or turn easy repeat events into the best<br />route to unlimited XP, cash or cap. Gear is not granted as an unusable inventory<br />item before that feature exists; use an implemented reward or hold that offer back.

## 9. Finding the next fun thing

Extend the existing club and competition screens with an opportunities catalogue,<br />integrated calendar, assignment details and personal/club histories. Avoid a second<br />unrelated navigation system. Follow the current supported phone orientation<br />(landscape since #690), with the existing text-size settings; statuses use words<br />as well as colour. Career work does not reintroduce portrait gameplay.

Show four useful horizons without presenting four mandatory chores:

- Soon: a challenge or assignment whose entry window is approaching.
- This season: the selected league ambition and optional cup target.
- Longer term: a harder league, invitation chain or trophy collection.
- Personal: a favourite player's badge, speciality or development goal.

An opportunity card shows availability, requirement, dates, participants, expected<br />opposition, rewards and commitment. Before confirmation, show the concrete squad<br />and fixture consequences. The calendar and lineup name away players and return dates.<br />Result screens explain what happened and what it opened; history preserves the<br />person's achievement through rename, sale and retirement.

Use restrained notifications for registration decisions, coaching moments, returns<br />and material unlocks. Routine assignment progress belongs on the club screen.<br />Training reports can be concise; major contests get the spectacle. Let players<br />browse the catalogue without hiding essential details behind surprise pop-ups.

<b>League Career history, shipped 8 Dec 2026.</b> History → Seasons shows the league played and the title cash recorded for each completed season. The display reads saved history, including seasons whose competition fixtures have been pruned. [PR #1177](https://github.com/ch-leon/nrl-sim/pull/1177) · [Presentation issue #578](https://github.com/ch-leon/nrl-sim/issues/578)

## 10. Implementation boundaries and unresolved design gates

The original source audit at <code>85dcd195</code> described developer-only regional worlds and Open Cup flow. Normal opt-in League entry, lasting title unlocks, annual choice and rollover subsequently shipped in [#719](https://github.com/ch-leon/nrl-sim/pull/719). Normal optional Open Cup registration, supported prizes and receipt-backed views shipped in [#736](https://github.com/ch-leon/nrl-sim/pull/736), and Skills Camp assignments shipped in [#742](https://github.com/ch-leon/nrl-sim/pull/742). Big Mick’s event coaching is tracked in [#745](https://github.com/ch-leon/nrl-sim/pull/745) with current release evidence above. Other formats and wider balance remain later work. The release evidence at the top records current implementation; the older audit remains historical.

Reuse the single GameState, persistent club/player registry, versioned definition<br />snapshots, stable IDs, guarded result finalisation and separate idempotent reward<br />settlement. Add typed eligibility, unlock and assignment records through the<br />existing save owner. Individual rounds need stable contest identities; do not fake<br />them as league fixtures or let them change league statistics.

Main-team fixtures keep their existing collision invariant. Assignment scheduling<br />adds participant-level reservations, separate event stages and per-player availability.<br />Do not simply remove the club-level guard to permit overlap. Both flows use one<br />calendar clock and explicit phases; action at a coaching checkpoint does not age<br />the world or run training again. Validate IDs, phase order, ownership, dates,<br />eligibility, choices and award receipts on load/import.

Content defines events; targeted resolvers implement the different formats. Nines<br />can serve existing cups, but beach/fives and individual contests need their own<br />specified rules and playback. Do not assume changing on-field player count alone<br />makes the current match engine support them. No generic plugin framework is required.

The first selectable League world’s allocation, choice phases and retained-cap policy are resolved below. Remaining event details require their own scoped implementation designs:

| Gate | Required decision before enabling dependent behaviour |
| --- | --- |
| Selectable-league world | Delivered in #719: deterministic vacancy-chain allocation from original completed fields, persistent clubs/players, unique membership, stable opponents and an accessible player entry route. |
| Calendar profiles | Initial and annual deliberate choice gates and saved 25-interval AU/UK League calendars are delivered. The Open Cup adds free registration through Week 6, closing before Week 7, with ties in Weeks 7/10/13/16/19. Skills Camp now books in Weeks 1–4, takes one player away in Week 5 and returns before Week 6. Big Mick’s Week 6 and Week 14 commitments are documented in its guide and current release update above; other event windows remain separate designs. |
| Finance transition | Resolved for League entry: player and AI clubs retain highest attained capacity, preserve additions and lawful exact signed-term protection, and create no new protection when moving down. Income follows sporting division. New event rewards and broader balance remain separate. |
| Assignment operations | Recall/withdrawal, injuries, training substitution, return phases and sale/release handling per assignment family. |
| Individual challenge | Round count, abilities, coaching trade-offs, finite decider, auto-coach, recovery and result presentation. |
| Beach/fives | Team size, field/rules, substitutions, fatigue, scheduling and presentation; validate match-engine support before offering entry. |
| Rewards | The Open Cup has an initial test policy for played-win cash, reputation and a played-final full registered-squad honour. Further XP/cap effects, traits, sponsor terms, first/repeat entitlements and cross-event limits need scoped designs and balance evidence. |
| Gear | Later equipment slots, effects, acquisition, display and interactions; excluded from the first delivery. |

These are explicit delivery gates, not missing approval for the agreed direction.<br />Existing finance and progression specifications own their mechanics. Recheck their<br />current approved contracts when implementing; older audit tables are not current policy.

## 11. Delivery slices and acceptance

Deliver as focused issues/PRs under #323, with the existing different-tool checker, CI/WebKit, QA and phone playtest process. League selection #574 is delivered in #719; normal Open Cup entry, prizes and receipt-backed views are implemented in #736. Wider integrated balance and the rest of the opportunities catalogue remain open. No delivery dates or owners are invented.

| Slice | Scope | Done when |
| --- | --- | --- |
| A — Choose a league and a cup | League selection, unlocks and rollover in #719; optional Open Cup entry, prizes and receipt-backed views in #736. Wider integrated balance remains #582. | Win an entry league, unlock a harder one, deliberately stay or move next year, and complete or decline a cup without breaking finances, people or history. |
| B — Send players away | Assignment reservations, absence/return, lineup integration and one training/community opportunity | A player leaves, a reserve covers an overlapping club fixture, the player returns once with the correct result, and reload/skip cannot duplicate effects. |
| C — Watch and coach a challenge | Big Mick's-style individual event, distinct venue, coaching decisions, personal award and a supported club reward | Complete a meaningful animated contest, see the effect of coaching, return with earned rewards and unlock a further goal; auto-coach and recovery work. |
| D — Play a different team event | Beach or floodlit fives, selected travelling group, dedicated rules, recurring opponents and a short invitation chain | The event plays visibly differently from Nines, its absence/calendar costs matter, and success opens a correctly saved next opportunity. |
| E — Broaden the career | Shield/youth/Champions Series, other catalogue events, traits/sponsors/collections | Each added event offers a distinct decision and tested rewards without making every event mandatory. |
| Later — Equip the squad | Separate gear specification and release | Equipment is visible, understandable and balanced against the established trait/progression systems. |

Existing #570/#571/#573/#575 foundations remain reusable. #574 is delivered through #719; extend the existing entry, rollover and saved-calendar owners for later work. #578 presentation and #582 broader validation remain scoped separately. #576/#577 retain reward/finance ownership; #579–#581 remain relevant event content. Assignments and bespoke event engines are tracked in #708/#710/#711.

For every slice, verify appropriate state transitions and measured player outcomes:

- Permanent league unlocks survive losing, renaming and reload; expired invitations<br />do not erase them, and no invalid league choice consumes the season.
- Known overlapping assignments cannot double-book a player or leave an illegal<br />main lineup at confirmation. Later injuries and withdrawals have an explained route.
- Watch, skip, auto-coach, save/resume and duplicate delivery preserve results,<br />people, time, rewards and ownership; invalid imports preserve the current career.
- First/repeat rewards, simultaneous completions and season rollover settle once.<br />Assignment failure/cancellation never traps a player away or pays an unearned title.
- A club declining all optional offers can still play and improve; compare with<br />event-heavy, youth-first and easier-league-repeat careers using existing harnesses.
- On a phone, Leon can name a near-term, seasonal and longer-term goal, understand<br />an entry trade-off, coach a challenge and find the returning player's achievement.

The revised whole experience is not complete when only the league and Open Cup<br />work. At least one real assignment, one watched/coached individual contest and<br />one distinct small-sided event must demonstrate the broader approved direction.

## Historical v0.1 specification and execution record

> The following is the preserved 2026-11-11 specification and execution history. Its automatic player movement, Nines-only scope, blanket simultaneous-activity restriction and original delivery order are superseded by v0.2 above. Numerical proposals and dated source/PR evidence are not current balance or deployment claims. The finance update at the end remains relevant; consult its owning specification for current decisions.

Project: [NRL Sim](../project-snapshot/nrl-sim.md). Home: [NRL Sim HQ](../project-snapshot/nrl-sim-hq.md) → [Specs & Decisions](../workspace-pages/specs-decisions.md). GitHub delivery tracker: [#323](https://github.com/ch-leon/nrl-sim/issues/323).

Related specifications: [NRL Sim — Simplified finances and salary-cap progression](simplified-finances-and-salary-cap-progression.md) ([#555](https://github.com/ch-leon/nrl-sim/issues/555)) and [Player progression: stars, potential and XP](player-progression-stars-potential-and-xp.md) ([#535](https://github.com/ch-leon/nrl-sim/issues/535)). These existing directions take precedence over the original concept's weekly salary examples and old-save migration suggestion.

## 1. Player experience and scope

Build a small club into a champion through leagues, with a shared population of players who move between clubs, develop and retire. Each season offers a primary league ambition, an achievable secondary target and a player worth following. Promotion is a milestone; a cup run can rescue an otherwise ordinary season; a former teammate's return makes a fixture personal.

Leon explicitly wants more competitions than the first catalogue. The five named competition families below are the first specified delivery sequence, not a permanent limit. More events must change a decision, field, format or reward. Repeated names with identical rules do not count as meaningful variety.

### Delivery outcomes

| Outcome | Included | Observable completion |
| --- | --- | --- |
| A — Playable career foundation | Shared player continuity; configurable divisions; promotion/relegation; unified calendar; Open Cup; cash/reputation/trophy rewards; essential competition views | A new regional career completes a league and cup season, retains its people and results, and starts the next season correctly |
| B — Different reasons to compete | Sponsor Shield and earned cap allowance; Rising Stars group tournament; event choice and youth eligibility | A player can choose commercial growth or youth development in an optional event window, with meaningful, explained consequences |
| C — Champion endgame | Best-of-three Champions Series | Qualified clubs contest and retain a series without disrupting rollover or paying for unplayed games |
| Expansion | The further-event catalogue in section 11 | Later events are designed and prioritised separately; no promise to build every idea |

The actual match remains Nines. Reuse existing match rules, selection, tactics, coach calls and playback. No international football pyramid, reserve-team simulation, new business-management system, payment provider or new application framework is required here. Preserve offline play and current product presentation conventions.

## 2. Baseline and changes to the original plan

Source inspection: checked-out revision [abb51c8](https://github.com/ch-leon/nrl-sim/tree/abb51c8e09477e2022541c82828d063722657461), reviewed 2026-11-11. This is source evidence, not a current deployment or gameplay test.

- [Current state](https://github.com/ch-leon/nrl-sim/blob/abb51c8e09477e2022541c82828d063722657461/src/core/state.ts) has one league, fixtures keyed by round/home/away and save version 23. Recheck main before implementation; progression work owns a later schema change.
- [Time](https://github.com/ch-leon/nrl-sim/blob/abb51c8e09477e2022541c82828d063722657461/src/core/time.ts) currently couples weekly hooks, league rounds and rollover. Multiple competitions must not invoke those hooks again for the same calendar interval.
- [Rivals](https://github.com/ch-leon/nrl-sim/blob/abb51c8e09477e2022541c82828d063722657461/src/systems/rivals.ts) already retain squads, recruit, age and develop. Extend them instead of recreating all players every season.
- [Sale](https://github.com/ch-leon/nrl-sim/blob/abb51c8e09477e2022541c82828d063722657461/src/systems/contracts.ts) currently removes a sold player without assigning a destination. [Market refresh](https://github.com/ch-leon/nrl-sim/blob/abb51c8e09477e2022541c82828d063722657461/src/systems/freeagency.ts) regenerates ordinary unsigned players. These are continuity gaps.
- AU and UK are separate regional content packs, not ranks in a league climb. Both need valid division definitions and their own fictional names/vocabulary.
- The finance direction replaces weekly salary cash deductions with annual salary commitments. Cup income is one-off cash; a cap reward is extra annual capacity, never cash or a recurring wage bill.
- The approved progression direction supports new careers and a friendly older-save restart/export path, rather than migrating version-23 player data. This specification does not reverse that decision or reserve a save-version number.
- The original three-division/short-season idea remains a prototype default. The original recommendation of one league and cup is a first delivery slice; later competitions are explicitly included in the roadmap.

## 3. CPP-01 — Competition and career contract

Extend the existing state and system operations with plain serialisable records. A competition definition needs a stable ID, regional pack, format, entrants/qualification, eligible squad policy, schedule template, result/tiebreak policy and reward policy. A season instance snapshots the selected definition version, entrants, stage, fixtures and awarded outcomes, so later catalogue edits cannot rewrite a saved bracket or prize promise.

Supported format families are league plus finals, knockout, group stage plus finals, best-of series and exhibition. Build only the format logic needed by each delivery outcome. Share the fixture/result/reward lifecycle; avoid a generic plugin framework or a second career store.

Every fixture has a stable ID independent of score, calendar slot and display names, plus competition instance ID, stage, round, home/away IDs, venue policy and status. Competition instances progress from offered/qualified to entered or declined, then scheduled, active, completed or withdrawn. A completed/withdrawn instance cannot be re-entered that season.

<b>Acceptance:</b> IDs and definition snapshots survive reload; invalid entrants, self-matches, duplicate ownership and impossible brackets are rejected; a renamed club or player keeps the same identity; the same seed and recorded choices produce the same schedule, draw and outcomes.

## 4. CPP-02 — One calendar, several competitions

Calendar slots are independent of a competition's round number. A club has at most one fixture in a slot. The first delivery uses separate league and cup dates, with no same-slot doubleheaders. The model can support overlapping competitions across a season, subject to the earlier #323 playtest/rollout requirement; simultaneous participation is not a reason to run multiple time ticks.

Working prototype template:

| Slots | Use |
| --- | --- |
| 1–4 | Preseason window. Foundation: trials in slots 1 and 4, preparation/rest in 2 and 3. Later: select one Shield or youth festival instead of trials |
| 5, 6, 8, 9, 11, 12, 14, 15, 17, 18, 20, 21, 22, 23 | League rounds 1–14 |
| 7, 10, 13, 16, 19 | Open Cup opening round, round of 16, quarter-final, semi-final and final |
| 24, 25 | League semi-finals and grand final |
| 26–28, outcome C only | Up to three Champions Series games; stop after a club has two wins |

This is a candidate pacing template. Counts and dates are data, not constants baked into screens. The foundation has up to 23 played fixtures per club including trials, with 25 time slots. Youth/series expansion can increase actual matches; its balance must be tested before enabling those offers. Rest slots must not require repetitive taps.

Training/recovery/event/contract hooks run once per calendar interval; match results, player match XP and fixture cash run once per played fixture. No gate, appearance reward, participation XP or cup progression payment is paid for a bye. A rest or eliminated-cup slot can be advanced automatically without inventing a match. Trials affect neither league ladder nor cup standings.

Saving during a held match must retain the exact competition/fixture identity. Resume, skip, fast-forward and restart after an engine update must route their final result through the same once-only finalisation operation. The season ends only after all scheduled competitions that season are resolved or explicitly abandoned by their rules. Ageing, board review, annual commitments and the season trip occur once.

<b>Acceptance:</b> no club is double-booked; no duplicate hook or reward runs after resume; cup elimination leaves league progress intact; watch and skip resolve the same fixture; a declined event leaves a valid calendar; a terminal knockout result is always obtained without an endless replay.

## 5. CPP-03/04 — Divisions and promotion

Working prototype: Local → Championship → Premier; eight clubs per division; 14 home-and-away rounds; top four contest single-match semi-finals (1 v 4 and 2 v 3) and a grand final. Higher seed hosts; the grand final is neutral. A finals winner promotes one level and the last regular-season club in the division above relegates one level. At Premier, winning earns the top title. No club moves more than one division per rollover. Bottom-tier clubs remain in the world.

League points start at 2 for a win, 1 for a draw, 0 for a loss. Ties resolve by points difference, points scored, head-to-head points, then a seeded ordering fixed before the season. Knockout deciders use the policy below. Finishing first earns a separate minor-premiership honour and cash award; the finals winner gets promotion. Display both rules before the season.

Divisions keep stable club and player identities through movement. Existing AU/UK clubs stay recognisable; additional fictional clubs are authored in the pack. Club IDs are globally unique in a career. Difficulty changes challenge through the existing agreed difficulty policy, never the published promotion rule. Every club uses the same sporting rules.

Budgets and attractiveness are tier-aware. Provisional strength bands and annual base caps must be derived against the revised stars/potential and finance contracts, not copied from the old overall/wage numbers. Promotion must allow some original players to remain useful. Start promoted clubs with survival objectives and a disclosed cash grant, not an immediate championship requirement or mandatory facility gate.

Rollover order: finalise sporting results and due prizes; capture season review/honours; compute all promotions/relegations from that frozen season; activate next-season cap entitlements; age/retire and introduce rookies once; apply contract transitions; set new board objectives; generate the next season. Integrate this with the current hook ownership rather than executing a separate second rollover. Show next-season commitments before movement takes effect.

<b>Acceptance:</b> division counts remain valid after simultaneous movement; champion/bottom calculations use the completed season; player and AI clubs follow the same rules; no club or squad is regenerated on promotion; the next year's calendar, cap and goals agree with the new division.

## 6. CPP-05 — Persistent players and transfer consequences

At any instant a live player belongs to exactly one club or the unsigned population. Retirement leaves an archive record and removes eligibility. A market refresh changes the visible shortlist rather than deleting real unsigned people. Players do not disappear because they were sold, omitted from the shortlist or moved out of the player's division.

The initial club-to-club sale is a simple confirmed offer, not a negotiation simulator. Find an interested club with room, the permitted transfer funds and cap capacity under the finance contract; preview destination, fee and cap effect; revalidate and commit atomically. With no buyer, explain that there is no offer and retain the player. Release is the separate cash-payout action from FIN-03 and places the player into free agency. AI club-to-club moves can initially use release/sign paths; do not fabricate fully simulated rival bank balances.

Record origin, destination, season/slot and move kind. Retain existing stats, potential ceilings, XP and player ID; joining a new club changes the club spell, not the player's career. Scout fog and the recruit screen's visible shortlist still apply. Youth intake and replacement generation need bounded population rules and unique IDs, with no automatic top-class replacement every time the player opens recruitment.

Background clubs use the existing cheap simulation where appropriate. Their recorded results, eligibility and transfer consequences must remain consistent with the actual squad; they do not need full live playback for every match. Reconcile league anchoring with potential ceilings: division movement cannot re-roll a veteran's potential or turn a favourite into a new generic player.

<b>Acceptance:</b> a sold star can be located at his buyer and later selected against the player's club; failed/cancelled offers mutate nothing; no duplicate player exists; market refresh and season rollover retain identity/history; rookies and retirees reconcile with world population.

## 7. CPP-06 — Open Cup

Annual knockout event across all three divisions; entry can be declined before the draw without a fine. AI clubs enter by default. With 24 entrants use a 32-slot bracket: eight opening-round byes distributed by a seeded draw, with no bye-v-bye match. Fewer entrants use the next power-of-two bracket; unused early cup slots are rest dates. A bracket with fewer than two entrants is not held and pays no title prize. Draw and home/away allocation are stored before play. No redraw after an upset and no rigged former-player meeting.

One match per tie. Pre-final first-named club hosts; final is neutral with a published equal revenue share under the finance income policy. Existing golden point is attempted first. If still level at its configured limit, use a finite existing penalty/goal contest if available; otherwise a clearly labelled seeded tie draw is the prototype fallback. No fabricated match goals or tries from that fallback. Publish the selected policy before entry.

Actual played Open Cup wins pay extra prizes immediately: opening round 1M, round of 16 1M, quarter-final 2M, semi-final 3M and final 5M, plus +1 reputation per win and +2 more for a played-final title, subject to the existing reputation bound. M is the saved host sporting-division match base; a neutral final uses the lower entrant base. Ordinary FIN-04 income remains separate. Byes, cancellations and forfeits earn no cup prize. A played final retains the winner’s full registered squad, including reserves, in a lasting trophy receipt. These are initial test values, not balance acceptance. Future prize-table versions must preserve existing saved promises and honours.

Candidate reputation: +1 for an actual win, +2 additional for the title, within the current reputation bounds. The champion gets a cup honour and the squad list at the final. Every entrant sees the same published rules and prize table. A poor league season remains financially playable without entering or winning the cup.

<b>Acceptance:</b> 24 entrants produce 23 decided ties and one champion; the eight byes never pay appearance/win prizes; a non-bye champion plays at most five matches; early elimination preserves the league; a saved bracket and promised rewards remain stable after reload.

## 8. CPP-07/08 — Rewards and cap progression

One-off cash, reputation, permanent honours and next-season entitlements are distinct reward types. Each award has a stable identity built from season, competition instance, recipient club, stage and reward kind. Applying an outcome records that identity together with its effects. Reports and screens read the saved award rather than crediting it again. Repeated result delivery, load/resume and re-opening a report cannot duplicate it.

Salaries are annual commitments. A cap reward changes registration capacity, not club cash, salary demands, player stats or signed contract prices. Reuse the finance system's cap calculation; do not introduce another cap in competition code.

Proposed composition, subject to finance decision D5: division annual base cap × (1 + purchased allowance + earned allowance). Both allowances are additive percentages of the same base, not multiplicative. The proposed earned allowance ceiling is 10%; the purchased allowance and the combined final ceiling remain owned by [#556](https://github.com/ch-leon/nrl-sim/issues/556) and [#560](https://github.com/ch-leon/nrl-sim/issues/560). They must be reconciled before earned cap prizes ship. A +5% Shield award is not authority to permit unlimited purchases.

The Shield's first title proposes +5% of the division base from the next season. Its unique reward key is career-wide for that club: changing division, renaming, reload or winning again cannot grant it again. Subsequent titles pay the published cash prize and record honours. The allowance scales with the club's current division base and applies to AI winners too. The second possible 5% is reserved for a later designed achievement, not silently awarded for another Shield win.

Preview next-season cap during entry, victory and contracts. Relegation and a reduced base use the existing finance transition/grace rule; do not silently release players, retrospectively charge salaries to cash or restart their contracts. Existing commitments, renewals and emergency squad eligibility must have explicit treatment in the finance contract before this integration is activated.

<b>Acceptance:</b> the reward ledger reconciles to cash/cap/honours; first and repeat wins differ as advertised; earned and purchased upgrades compose exactly once; promotion/relegation uses the right base; no bonus is granted for a cancelled event; player and AI receive the same event benefits.

## 9. CPP-09/10/11 — Next competition formats

### Sponsor Shield — outcome B

Four clubs from the same division, single-match semi-finals and final across the preseason window. Use slots 1 and 4; entrants have recovery/preparation in 2 and 3. Invite the player only after one completed career season. Select the remaining field deterministically from willing same-division clubs; no club accepts two simultaneous preseason events. Do not offer an event if four eligible clubs cannot be scheduled. Higher reputation earns the invitation, not an invisible match advantage.

The player chooses the Shield, a youth festival if eligible, or ordinary trials. Explain the choice and replace those trial fixtures. Use neutral venues with the published base-payment policy and no fictitious home gate. Candidate champion cash prize: 2M, runner-up 1M. First title also awards the proposed next-season 5% cap allowance; no cap claim appears before CPP-08 and the finance prerequisites are implemented. Losing does not damage normal league eligibility.

<b>Acceptance:</b> four legal entrants yield three decided matches; the final is scheduled only after both semi-finals; trial replacement avoids duplicates; first/repeat rewards and activation timing survive reload; entry remains optional.

### Rising Stars Festival — outcome B

Four invited clubs, one group playing everyone once in preseason slots 1–3. The top two play a final in slot 4; the others have a preparation date. Group scoring/tiebreaks follow the published league policy. Offer only where four clubs can field eligible squads without generating instant strong prospects to fill the event.

Working youth rule: at entry, at least 13 fit available players, including at least seven aged 21 or under. A matchday squad has at most six over-age players; an entirely young squad is legal. Each match's nine starters must include at least five youth players and the bench at least two. At every substitution, retain at least five youth players on field. Age is snapshotted at entry; injuries and bans are checked on each match date.

The lineup/auto-selection and substitution policies must enforce that rule for player and AI. If a safe substitution cannot be made, retain the lawful eligible player rather than silently breaching the minimum. In-match injury or sin-bin can temporarily reduce the youth count; allow a lawful eligible replacement where the existing rules permit, with no punitive mid-match forfeit. If a club cannot field a compliant squad before kick-off after a later injury, allow a free withdrawal or the published forfeit, with an explanation. Do not hide emergency generation in this event.

Participation earns normal capped progression, not instant stat points or changed ceilings. Candidate champion prize: 3M cash labelled academy grant, available for ordinary investment rather than a new restricted currency; runner-up 1M. Add one accurate scouting report on an existing unsigned youth prospect, expiring as information when ability changes. A report narrows scouting uncertainty under #544; it does not promise a free signing or create a stronger player. Skip the report with an explanation if no prospect exists.

<b>Acceptance:</b> group ties and the final resolve deterministically; no club is offered two preseason events; actual on-field participation respects eligibility; injuries/withdrawal keep the league playable; youth growth respects #538/#539/#545 and the prize does not raise potential ceilings.

### Champions Series — outcome C

After the league grand final, the Premier champion meets the Open Cup champion in a best-of-three series. If the same club won both, the Premier grand-final runner-up qualifies; never schedule self-matches. If no valid distinct qualifier exists, omit the series and award no series prize.

Games use slots 26–28; Premier champion hosts games 1 and 3, the other finalist hosts game 2. Each game has a published knockout decider. Stop when a club has two wins; an unneeded third fixture is cancelled without match income, statistics or XP. Squads remain the same season's people until the series ends; transfer-window and rollover dates cannot split it.

Candidate champion prize: 4M at Premier level, finalist 2M, plus a series honour and ground banner. Ordinary played-fixture cash remains separate. No extra permanent cap boost is implied. Qualification itself is an achievement the player can see.

<b>Acceptance:</b> qualification handles a double winner; a 2–0 series plays two games; a 2–1 series plays three; awards and title history apply once; rollover waits for the actual series conclusion.

## 10. CPP-12/13 — Player-facing presentation and stories

Extend existing competition, club, recruitment, player and season-review screens rather than adding an unrelated navigation system. Screen requirements are specified here; any supplied design mockups and existing Broadcast Quiet conventions govern layout.

- Club home: current division, next fixture with competition, current league target and one meaningful next action.
- Competition entry: format, dates, requirements, field, first/repeat rewards, activation season and what fixtures the choice replaces. Declining confirms no fee or league penalty.
- Calendar: league, cup, trial, event, rest and finals dates together; distinguish scheduled, completed, eliminated and cancelled fixtures using words as well as colour.
- Competition view: correct ladder/group/bracket/series state; qualification/promotion rule; accessible opponent details and the published prize table.
- Contracts/finance: cash, annual cap and next-season commitments remain distinct; prizes are shown in those same units.
- Result: what changed, cash breakdown, stage advancement, earned honour and whether an allowance starts next season. Reopening is read-only.
- Player/rival: current club and dated club spells; a former player's actual destination can be opened.
- Season review/history: league finish, promotions/relegations, cup progress, trophies, winning squad, retirees and next-season goals. Preserve achievements after renaming, sale or retirement.

Prioritise factual story triggers: first academy debut, former captain return, an actual upset, meeting last year's cup conqueror and an original squad member winning the top title. One context banner per relevant fixture; deeper history is available on demand. No forced goals, rigged draws or invented personality conflict. The season's sporting facts remain the source.

<b>Acceptance:</b> on a portrait phone the player can identify the next fixture and its prize, enter or decline an offer, follow a bracket and locate a sold player. The views agree with saved state and remain usable at the repository's supported phone sizes/text settings.

## 11. CPP-14 — More competitions: expansion catalogue

The catalogue stays open. These are design seeds, not executable requirements or scheduled builds. Add them only when their decision, calendar cost, reward and prerequisites are specified.

| Idea | What would make it different | Reward direction / dependency |
| --- | --- | --- |
| Community Shield | One fixture between prior league and cup winners | Season-opening spectacle and trophy; may replace a trial or the later series, not duplicate its purpose |
| Derby Trophy | Count the two existing league derby fixtures toward a small aggregate honour | Local identity and a modest sponsor prize; no extra fixtures |
| Salary Challenge Cup | Equal event-registration budget across entrants | A chance for clever cheap squads; needs event budget accounting and legal substitutions |
| Homegrown Cup | Minimum club-trained involvement, rather than age alone | Academy identity; needs reliable club-spell and trained-at history |
| Weekend Festival | Short pools and placement games, with a guaranteed number of matches | Quick experimentation and smaller cash prizes; needs recovery/XP pacing |
| Giantkillers Cup | Lower-division entry only, with a later exhibition against a champion | A reachable trophy and an invitation, without automatic promotion |
| Anniversary Exhibition | A one-off invitation against a known club | Gate, celebration and a club-history moment; limited repetition and no farming |
| International Club Invitational | Travel and opponents from outside the domestic career | Late-game discovery; blocked on an explicit wider-world/content design |

Future expansion should reuse the shared format lifecycle. New match rules, reserve squads, regional travel simulations and event-specific economies need their own specifications. More events should create choices across careers, not an obligation to enter every tournament every year.

## 12. Progression, balance and safety requirements

Extra fixtures give useful experience but must not invalidate the approved progression targets. Use the progression report and existing season harness, not throwaway balance scripts. Propose a shared non-league match-XP allowance no greater than 20% of the regular-season match-XP baseline per player, with a small guaranteed participation component until that allowance is exhausted. The exact allowance and distribution are a test hypothesis owned jointly with #547. Training still ticks once per interval, and stats never exceed potential ceilings. Do not retune the match engine to make a new tournament feel harder.

Validate losing, average, recruitment-first, academy-first and cap-upgrade-first clubs across Easy/Normal/Hard and both regional packs. Compare cup decliners with entrants; most clubs must be able to field a legal squad and make an investment without winning optional events. Preserve the existing +3–4 mid-career and +6–8 young high-potential seasonal progression targets under the agreed setups. Report any intentional change rather than silently moving those goals.

Publish measured season duration, competition participation, cup-run cash, purchases, legal-squad failures, cap usage, time to promotion, repeat-title rate, rookie growth, retirement/replacement counts and save/recovery failures. A managed club should have a credible route after one failed promotion season. No numerical success rates are claimed before the experiments.

Use supported save/version handling and retained originals. New competition careers do not automatically convert existing supported league careers. Confirm the entry/transition contract against #536 and finance #556 before changing the loader. Match identity and recovery from #524/#533 must include competition and fixture identity. Corrupted or unsupported imports cannot overwrite an existing career; developer careers remain isolated.

<b>Acceptance:</b> meaningful checks cover IDs/ownership, bracket integrity, byes, optional entry, promotion, annual-cap composition, once-only rewards, youth substitutions, save/reload/resume/skip, early series termination and rollover. Complete required CI/QA and independent review for implementation; playtest a losing league season, cup run and promotion on a phone before expanding default event volume.

## 13. Working defaults and remaining decisions

The specification supplies behaviour to implement, while numerical hypotheses remain explicitly reviewable. The first delivery task publishes a versioned technical contract and confirms these defaults against the finance/progression contracts before dependent code changes.

| Topic | Working default / source | What must be resolved before dependent implementation |
| --- | --- | --- |
| Pyramid | Three regional divisions of eight, 14 rounds, top-four finals, one up/one down | Confirm authored clubs, ratings and pace; data-driven counts remain required |
| Shared calendar | 25-slot prototype, 28 with later series; no same-slot doubleheaders | Confirm existing hook integration, actual phone duration and XP/recovery pacing |
| Knockout ties | Existing bounded golden point, then a finite existing contest or labelled seeded tie draw | Choose the final decider and explain it in entry UI; no endless replay |
| Finance units | Annual commitments, separate cash, no salary cash drain; FIN-01–FIN-08 | Starting tier caps, match base M, sale/release and relegation rules from #556–#560 |
| Cap prizes | First Shield +5% next season; 10% proposed earned ceiling | Reconcile purchased plus earned capacity and AI access; no surprise removal of contracts |
| Youth | Entry 13 fit players including at least seven youth; five youth on field, two on bench | Verify substituting and injury handling with the current engine before offers ship |
| Prizes | Relative M-based prototype amounts and bounded reputation | Produce a multi-season balance table; no optional-event dependency for basic survival |
| Save policy | New competition careers; respect approved progression restart/export handling | Sequence actual current save version and finance transition, not an assumed migration |
| Rollout | Foundation first, Shield/youth next, Champions Series later | Keep overlap under the documented #323 experimental rollout until phone playtesting supports the default |

## 14. Delivery and traceability

Reuse #323 as the parent tracker. Create focused implementation issues for the contract, competition state/save, calendar, player continuity, division setup, promotion/rollover, Open Cup, reward ledger, earned-cap integration, competition/history UI, Sponsor Shield, Rising Stars, Champions Series and foundation validation. Each issue links its CPP requirements, dependencies and a plain <b>Done when</b> statement.

Keep owners, due dates and estimates unset unless agreed. Issues are planned work; creation is not evidence of implementation. Code/schema changes that share state, save or time ownership are sequenced even where their functional dependencies differ. The existing finance tracker owns cash/cap/contracts and purchasable upgrades; the progression tracker owns ceilings/XP/academy generation. This tracker integrates with them rather than reopening those projects under different names.

Start the contract/audit and fixture-model work from current main; do not begin the competition schema rewrite concurrently with #536 or another owner of the same save/state files. After the first outcome is proven, use its playtest results to select the next event. Standard repository review, CI/QA and merge process apply.

## Change record

- 2026-11-10: original conversation and repository draft proposed the league climb, player continuity, Open Cup and differentiated rewards.
- 2026-11-11: specification prepared for the NRL Sim Product Documents area; reconciled annual-cap finances and approved player progression; added explicit event rules, calendar, edge cases, delivery outcomes and an open expansion catalogue. Numerical settings remain prototype proposals.

## GitHub delivery map

Filed on 2026-11-11. [Parent tracker #323](https://github.com/ch-leon/nrl-sim/issues/323) is reused; no duplicate progression epic was created. All 14 child issues are planned work with scope, dependencies, validation and a <b>Done when</b> statement. No assignees or delivery dates have been invented.

| Issue | Deliverable | Prerequisites | Outcome |
| --- | --- | --- | --- |
| [#569](https://github.com/ch-leon/nrl-sim/issues/569) | publish competition contract and calibrate the prototype season | None to start | A |
| [#570](https://github.com/ch-leon/nrl-sim/issues/570) | add versioned competition instances and stable fixture identities | #569, #536 | A |
| [#571](https://github.com/ch-leon/nrl-sim/issues/571) | separate calendar time from competition rounds and finalise fixtures once | #570 | A |
| [#572](https://github.com/ch-leon/nrl-sim/issues/572) | preserve players across sales, free agency and rival squads | #570, #538, #558 | A |
| [#573](https://github.com/ch-leon/nrl-sim/issues/573) | create configurable regional divisions with persistent clubs | #570, #537, #538 | A |
| [#574](https://github.com/ch-leon/nrl-sim/issues/574) | promote and relegate clubs through one consistent season rollover | #571, #572, #573, #557, #558, #545 | A |
| [#575](https://github.com/ch-leon/nrl-sim/issues/575) | run an Open Cup across divisions with a persistent knockout draw | #571, #573 | A |
| [#576](https://github.com/ch-leon/nrl-sim/issues/576) | award cash, reputation and honours exactly once | #570, #571, #559 | A |
| [#577](https://github.com/ch-leon/nrl-sim/issues/577) | compose earned salary-cap allowances with purchased upgrades | #576, #557, #560 | B |
| [#578](https://github.com/ch-leon/nrl-sim/issues/578) | show offers, calendar, brackets and club/player history | #571, #572, #573, #574, #575, #576, #561 | A, extended in B/C |
| [#579](https://github.com/ch-leon/nrl-sim/issues/579) | add the Sponsor Shield and its first-title cap prize | #575, #577, #578 | B |
| [#580](https://github.com/ch-leon/nrl-sim/issues/580) | add a Rising Stars group tournament with enforced youth involvement | #571, #576, #578, #539, #544, #545 | B |
| [#581](https://github.com/ch-leon/nrl-sim/issues/581) | add a best-of-three Champions Series after the league finals | #574, #575, #576, #578 | C — later, after A/B playtests |
| [#582](https://github.com/ch-leon/nrl-sim/issues/582) | validate the league-and-cup foundation across seasons and phone play | #572, #574, #575, #576, #578, #547, #562 | A release gate |

### Requirement coverage

| Requirement | Delivery / verification |
| --- | --- |
| CPP-01 — definitions, state and identities | [#569](https://github.com/ch-leon/nrl-sim/issues/569), [#570](https://github.com/ch-leon/nrl-sim/issues/570) |
| CPP-02 — calendar and finalisation | [#571](https://github.com/ch-leon/nrl-sim/issues/571), [#582](https://github.com/ch-leon/nrl-sim/issues/582) |
| CPP-03 — regional division setup | [#573](https://github.com/ch-leon/nrl-sim/issues/573), [#582](https://github.com/ch-leon/nrl-sim/issues/582) |
| CPP-04 — sporting movement and rollover | [#574](https://github.com/ch-leon/nrl-sim/issues/574), [#582](https://github.com/ch-leon/nrl-sim/issues/582) |
| CPP-05 — player continuity | [#572](https://github.com/ch-leon/nrl-sim/issues/572), [#582](https://github.com/ch-leon/nrl-sim/issues/582) |
| CPP-06 — Open Cup | [#575](https://github.com/ch-leon/nrl-sim/issues/575), [#582](https://github.com/ch-leon/nrl-sim/issues/582) |
| CPP-07 — awards and honours | [#576](https://github.com/ch-leon/nrl-sim/issues/576), [#582](https://github.com/ch-leon/nrl-sim/issues/582) |
| CPP-08 — earned cap integration | [#577](https://github.com/ch-leon/nrl-sim/issues/577), [#579](https://github.com/ch-leon/nrl-sim/issues/579) |
| CPP-09 — Sponsor Shield | [#579](https://github.com/ch-leon/nrl-sim/issues/579) |
| CPP-10 — Rising Stars | [#580](https://github.com/ch-leon/nrl-sim/issues/580) |
| CPP-11 — Champions Series | [#581](https://github.com/ch-leon/nrl-sim/issues/581) |
| CPP-12/13 — presentation and history | [#578](https://github.com/ch-leon/nrl-sim/issues/578), [#572](https://github.com/ch-leon/nrl-sim/issues/572) |
| CPP-14 — expansion catalogue | [#569](https://github.com/ch-leon/nrl-sim/issues/569) |

CPP-14 is an explicit design catalogue under [#569](https://github.com/ch-leon/nrl-sim/issues/569); none of its eight new ideas is implicitly scheduled. Outcome C ([#581](https://github.com/ch-leon/nrl-sim/issues/581)) is later. Outcome A's release gate is [#582](https://github.com/ch-leon/nrl-sim/issues/582); B/C events carry their own regression and balance criteria when added.

<b>Execution starts with </b>[<b>#569</b>](https://github.com/ch-leon/nrl-sim/issues/569)<b>.</b> Schema work [#570](https://github.com/ch-leon/nrl-sim/issues/570) follows #536; player movement [#572](https://github.com/ch-leon/nrl-sim/issues/572) waits for #538/#558. Earned allowances [#577](https://github.com/ch-leon/nrl-sim/issues/577) wait for #557/#560. Youth [#580](https://github.com/ch-leon/nrl-sim/issues/580) reuses #539/#544/#545. Core validation [#582](https://github.com/ch-leon/nrl-sim/issues/582) reuses progression #547 and finance #562. Shared state/save/time edits are sequenced even when functional prerequisites permit other work.

The original concept has been developed into this specification. Current implementation truth remains in Git, product intent here, and live execution status in the linked GitHub issues. This map records creation and dependency coverage, not completion of the game feature.

## Execution status — 2026-11-11

Implementation authorised in this chat. The first structural batch is implemented in five draft PRs: [#585 — contract](https://github.com/ch-leon/nrl-sim/pull/585), [#586 — competition state/save](https://github.com/ch-leon/nrl-sim/pull/586), [#587 — calendar and finalisation](https://github.com/ch-leon/nrl-sim/pull/587), [#590 — regional divisions](https://github.com/ch-leon/nrl-sim/pull/590) and [#591 — Open Cup](https://github.com/ch-leon/nrl-sim/pull/591). These are stacked review branches, not merged or shipped features. Evidence and remaining gates follow below.

Current-source baseline is [9985b290](https://github.com/ch-leon/nrl-sim/tree/9985b290181bbff2080305638963a3b1dfda72a3). Player work #536–#539 and #545 has merged, clearing structural competition state/calendar/division work. Finance #555–#562, scouting #544 and progression tuning #547 remain open; their financial/XP-dependent acceptance criteria are not claimed as complete.

Source audit chose a concrete prototype decider: bounded golden point, then a seeded tie-draw order fixed when the bracket is created, recorded separately from the actual score. There is no existing shootout to reuse. Head-to-head ties use points from regular fixtures among the frozen still-tied cohort, then the frozen preseason order. The technical contract also separates one-time reward settlement from guarded sporting completion and requires both career-week and fixture-round validation to respect active calendar definitions.

Structural arithmetic passed: every slot 1–25 is covered once; 14 league rounds; at most 23 played fixtures per club; full-world total 168 league + 9 finals + 23 cup + 24 trials = 224 fixtures. These are consistency checks, not measured economy, XP or phone-duration results.

### First implementation slice — review and validation

[PR #585 — execution contract](https://github.com/ch-leon/nrl-sim/pull/585) has green PR build/unit checks and all WebKit shards. [PR #586 — competition state and safe save validation](https://github.com/ch-leon/nrl-sim/pull/586) contains dormant typed competition snapshots, stable identities and the narrow v24→25 upgrade. Typecheck/build and 404 focused save/corpus checks passed; the metadata review covered 89 cases plus 13 adversarial reproductions. The full unit command found one old version-assumption test, now fixed; the entire affected 19-test file then passed. Final PR CI is green, including all WebKit shards and aggregate (run 42949336820); one random-event browser job passed on a single unchanged rerun.

A real Chromium phone playthrough at 844×390 completed 73 steps with no failed steps, layout findings or console errors. It covered save/exit, app-kill recovery, midseason reload, season-two rollover, a held rival round and import. This proves supported existing-career behaviour, not a newly enabled competition career.

[PR #587 — structural calendar and guarded results](https://github.com/ch-leon/nrl-sim/pull/587) now has green PR CI, including every WebKit shard and aggregate (run 42952773983). Typecheck/build, 191 focused checks and a separate same-tool review covering 126 calendar/save/recovery cases passed. The full suite passed 3,616 tests; its sole stale parent save-version assertion passed after correction. A Chromium phone playthrough completed 71 steps without failures, layout findings or console errors. Every hard performance budget passed; the existing total-bundle warning remains at 665 KB against 590 KB.

[PR #590 — AU/UK regional worlds](https://github.com/ch-leon/nrl-sim/pull/590) installs a fresh isolated developer career with one 24-club/480-player registry, three prototype divisions, authored stage dates and per-tier rival development. Alternate six-club/ten-round top-two/top-four and eight-club/top-eight profiles use the same runtime. Format v27 validates world membership and future finals dates before import. Typecheck/build, 178 focused checks and 104 save-format checks passed; a separate same-tool review passed 159 tests. The full suite passed 3,685 tests; its two loaded old-version assertions were fixed and covered by a green 239-test rerun. PR CI is green, including every WebKit shard and aggregate (run 42955883039).

[PR #591 — integrated Open Cup](https://github.com/ch-leon/nrl-sim/pull/591) uses free authored dates, saved seeded draws/byes, neutral finals and the shared guarded result operation. Entry/decline and reduced fields retain league fixtures; known opponents advance through existing pre-match/post-results hooks. Stable sporting outcome IDs are derivable for later settlement, with no prototype financial payout. Typecheck/build and 50 dedicated tests passed; final bounded same-tool review passed all 101 combined calendar/division/cup tests. The complete integrated suite passed all 3,737 tests across 272 files. A Chromium phone smoke at 844×390 passed 11/11 checks without runtime/console errors or layout overflow: AU trials, rest, league and cup play, held automatic resume/completion, a second reload and UK boot. Canonical identity/tick, raw interval-start bytes, one training/elapsed pass and completed XP/stats/topology persisted; all normal career keys stayed untouched and cash/contracts stayed unchanged. Legacy week/27 HUD wording and the generic Labs toast remain with #578. PR CI is green, including build/unit checks, all four WebKit shards and the aggregate (run 42956519966). The final match shard passed 81 checks with no failures; screenshots are retained in its CI artifact. All five implementation PRs now have green required PR CI. They remain drafts pending review in a different tool, the separate QA workflow and merge approval.

Financially dependent tasks retain their recorded prerequisites. Required different-tool review and merge approval are still pending; remote QA workflow dispatch returned Forbidden and has not been claimed green. The structural prototype remains restricted to an actual isolated developer career. Normal entry, player transfers, promotion, rewards, cap prizes and competition views remain with their owning issues; this batch does not claim Outcome A released.

## Finance choices confirmed — 2026-11-11

Leon confirmed ordinary club cash for purchased cap upgrades and a fresh start for the new finance system: existing test saves do not need conversion or continued compatibility. Reuse the existing restart/export boundary; select its actual version during implementation. This supersedes legacy finance conversion work without changing the recorded validation of earlier foundation PRs.

[NRL Sim — Simplified finances and salary-cap progression](simplified-finances-and-salary-cap-progression.md) now records these agreed choices and a clearly labelled D1–D5 testing proposal. Leon accepted the starting caps, income, contract/cap-growth model and removal of recurring costs for initial testing. [PR #595](https://github.com/ch-leon/nrl-sim/pull/595) records FIN v1 with executable pricing quotes and an opening inventory; these are prototype coefficients, not validated balance. Relegation protection for contracts signed within a new career remains necessary. The pricing/model slice passes 15 dedicated checks and the full 3,771-test suite plus TypeScript/build. It does not activate runtime finances, conversion or player-facing controls. #556 is in review; #557–#562 remain implementation/validation work.

[Big Mick’s Break the Line — rules, coaching and rewards](big-micks-break-the-line-rules-coaching-and-rewards.md)

## Record properties

- **State.** In review
- **Document type.** Product spec
- **Canonical location.** former workspace
- **Project.** [NRL Sim](../project-snapshot/nrl-sim.md)
- **Version.** 0.2
- **Last reconciled.** 2026-11-20
