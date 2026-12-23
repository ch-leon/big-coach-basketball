# Roadmap

Last updated: 2026-12-21

Status checked against GitHub on 7 Nov 2026. Merged tooling is not the same as a
live gameplay change; work still open below has not shipped.

## Now

- **[Club mini missions](../specs/club-mini-missions.md).** [Give me three games](https://github.com/ch-leon/nrl-sim/issues/1358) is playable in standard League. Three starts in four available games can uncover a young reserve’s hidden talent. [Pass it on](https://github.com/ch-leon/nrl-sim/issues/1359) lets a veteran teach a match skill over two training weeks. [Make me a prop](https://github.com/ch-leon/nrl-sim/issues/1360) gives a new rival signing four games to learn a second position. [Earn the jumper back](https://github.com/ch-leon/nrl-sim/issues/1361) lets a youngster trade a risky trait after three team selections. [Two weeks on the stairs](https://github.com/ch-leon/nrl-sim/issues/1362) trades two bench appearances for better training and up to six Stamina. [The fans pick](https://github.com/ch-leon/nrl-sim/issues/1363) is next.
- **Club dock (shipped).** The dock is SQUAD · TRAINING · MATCHDAY · SEASON · CLUB, with an ✉ inbox and a ⚙ menu in the top bar and nothing pinned to the grounds. A waiting decision turns PLAY WEEK red, and the board's goals sit on the Ladder and under Staff & Board ([spec](../specs/club-dock.md); issues [#1377](https://github.com/ch-leon/nrl-sim/issues/1377) to [#1379](https://github.com/ch-leon/nrl-sim/issues/1379); Leon approved the prototype on 12 December).

- **[Grand Final Week](../specs/demo-prologue.md)** is the launch demo behind the commercial switch. It is being rebuilt as two real club weeks: the semi-final, the final, reload and replay are in the test build; the authored club event, BIFF and the new endings are still to come. The first Local decisions and one-off unlock follow it. The Open Cup can bring the Reapers back as early as Week 7. [Check the pacing and controls on a phone](https://github.com/ch-leon/nrl-sim/issues/1328) before launch. [Build order and acceptance](https://github.com/ch-leon/nrl-sim/issues/1321)

- **Chibi player art and animation.** The [88 × 84 artwork](../plans/2026-12-chibi-art-and-animation.md) and matching portraits are the approved default. Playtest one fresh club through a league fixture. Check [match entry and week advances](https://github.com/ch-leon/nrl-sim/issues/1626) on a slower phone. Time a fast start and a start after lingering on the title. Check the loading footy on Start and Continue, then repeat with reduced motion. On the Week 14 to 16 injury stop, check the player cards appear before they rise. Finish the final week, choose a league and check that your choice survives a reload. Try closing the warning while the season is starting. Check ×4 playback across a conversion with the scoreboard stopped. Check offline reload and the remaining download size warning. Use Play Week, Skip and Back to Club, then check SEASON ▸ Events, open the inbox with larger text and reload the settled week. Check that dragging the grounds responds while other results come in and that live matches stay at full frame rate. Test Stop separately in the multi-week QA build. Check that the badge clears the resource strip and Undo still responds while notices arrive. Check player recognition with names hidden, including the [new cuts, faces and scrum caps](../plans/2026-12-chibi-art-and-animation.md#squad-portrait-review), frame pacing at ×1 and ×2, dark kits in rain and the ball through contact. Check the ball at the top of a contested catch, a prop shrugging off a smaller player, the runner tearing free after a wrestle and the try banner on a short landscape screen. Watch a defender chasing a sidestep. Check how often the [six new highlights](../plans/2026-12-chibi-art-and-animation.md#exceptional-match-moments) appear alongside the boot, glass and crater effects over a full game. Leave additional moves and variations for a later pass. Track phone findings and deferred polish in [#1393](https://github.com/ch-leon/nrl-sim/issues/1393).

- **Club loop (current design direction; Stage 1 built).** The 1 December design session set out four stages for the League career:

  1. Currencies and drills, built ([spec](../specs/club-loop-stage-1.md); balances and weekly production in [#963](https://github.com/ch-leon/nrl-sim/issues/963), drill rules in [#964](https://github.com/ch-leon/nrl-sim/issues/964), payout, the Drills screen and no building XP bonus in [#965](https://github.com/ch-leon/nrl-sim/issues/965)). Next: playtest one season with light and heavy drill use, compare growth with the rival rating gap, and record it on [#547](https://github.com/ch-leon/nrl-sim/issues/547) before Stage 2.
  2. Supporters and outreach, built ([spec](../specs/club-loop-stage-2.md); issues [#983](https://github.com/ch-leon/nrl-sim/issues/983) to [#989](https://github.com/ch-leon/nrl-sim/issues/989), in order; Leon gave the go on 2 December). Saved milestones ([#984](https://github.com/ch-leon/nrl-sim/issues/984)), outreach rules ([#985](https://github.com/ch-leon/nrl-sim/issues/985)), weekly Snags and gifts ([#986](https://github.com/ch-leon/nrl-sim/issues/986)), CLUB ▸ Supporters ([#987](https://github.com/ch-leon/nrl-sim/issues/987)), the News deck change ([#988](https://github.com/ch-leon/nrl-sim/issues/988)) and the measured season table with QA coaches booking outreach ([#989](https://github.com/ch-leon/nrl-sim/issues/989)) are built.
  3. Missions and sponsors. Missions (Stage 3a) are built ([spec](../specs/club-loop-stage-3a.md)): a job turns up now and then for one of the players, and the scouts can be sent for a new recruit list mid-season. Issues [#992](https://github.com/ch-leon/nrl-sim/issues/992) to [#1002](https://github.com/ch-leon/nrl-sim/issues/1002); built through [#1000](https://github.com/ch-leon/nrl-sim/issues/1000): the save, the scouts and their button, the mission rules, offers, send and return, Open the New Roundabout, Two Weeks on the Bush Bus, the Missions screen (now on SEASON), and the QA coaches taking missions with the season table measured. The Long Lunch ([#1002](https://github.com/ch-leon/nrl-sim/issues/1002)) is built too: a half-won sponsor asks to meet the club's best player, who goes for a week and moves its bar two steps for the Snags of one sit-down. So is Show and Tell ([#1001](https://github.com/ch-leon/nrl-sim/issues/1001)): the week after an outreach day, one of the best nine goes to the local primary for a week and brings back 90 supporters for 45 Snags. Sponsors (Stage 3b) are approved and playable ([spec](../specs/club-loop-stage-3b-sponsors.md)): the coach spends Snags on sit-downs to sign eight named local businesses, each giving one perk and most paying a little cash at matches, with the Sponsor Board's level setting how many signs fit. Issues [#1017](https://github.com/ch-leon/nrl-sim/issues/1017) to [#1025](https://github.com/ch-leon/nrl-sim/issues/1025). All nine are built: the save and the list (#1017), the three quests counted ([#1018](https://github.com/ch-leon/nrl-sim/issues/1018)), the sit-down rules ([#1019](https://github.com/ch-leon/nrl-sim/issues/1019)), match cash (#1020), the perks ([#1021](https://github.com/ch-leon/nrl-sim/issues/1021)), the building discount (#1022) and CLUB ▸ Sponsors with its News lines, Build copy and Guide section ([#1023](https://github.com/ch-leon/nrl-sim/issues/1023)), so sponsors can be courted and signed in play, the three sponsor offer cards leaving the News deck ([#1024](https://github.com/ch-leon/nrl-sim/issues/1024)), and the QA coaches courting sponsors with the season table checked ([#1025](https://github.com/ch-leon/nrl-sim/issues/1025)). The table's "For Leon" list has eight things to look at before any tuning.
  4. Gear (boots, headgear and odder things), with the kit bag, wearing rules, Old Bluey's Scrum Cap rollover effect and the first four injury, ban and drill effects, the Kit bag screen and two post-match payouts built ([spec](../specs/club-loop-stage-4.md)): eight items the club earns and a player wears, one each, with no effect inside a match. Issues [#1006](https://github.com/ch-leon/nrl-sim/issues/1006) to [#1014](https://github.com/ch-leon/nrl-sim/issues/1014). Five gear items can now be earned through existing events in League careers with Card Week off, and two more come from signing Studs & Duds Sports and Crackin' Backs Physio (#1014, built). The eighth, Nan's Scarf, comes back with the first Show and Tell (#1013, built), so all nine gear issues are built.

  See the Kairosoft gameplay review (docs/research/kairosoft-gameplay-review.md, being added separately).

- **Roguelite careers.** [New club → Start](../specs/1313-roguelite-start.md) offers Roguelite alongside Management. Local and the unlockable Academy Club share a permanent card library. The 120 definitions include 67 possible opening cards. Regular Card Week and the two Silver City test starts remain in Labs. The [Roguelite catalogue](../specs/1290-roguelite-deck.md) pins new runs to their starting deck. [Expansion #1289](https://github.com/ch-leon/nrl-sim/issues/1289) tracks the new cards. The [draw study](../status/2026-12-roguelite-catalogue.md) compares repeat picks, partnership hints and upgrades across all four deck sizes. A starting club backed by recurring income is a follow-up. Playtest Big Mick’s two derby starts to see whether squad cover changes the coach’s choice or the permanent card outweighs it in both.

- **Card week (Labs test).** A League career option, off by default, where you keep cards after each League match. The [Card week rules](../specs/846-card-week.md) cover five-card picks with two keeps, weekly fatigue and its previews, recovery cards, cards from staff, facility blueprints, card faces with family, type, tier and play price, Cap boost, player-card fees, Training cards, one-match Boosters and Sponsor deals. The [Slice 1a balance report](https://github.com/ch-leon/nrl-sim/pull/901) covers the game before blueprints. The [player-fee balance report](https://github.com/ch-leon/nrl-sim/pull/917) measures the priced recruits. The full build order is in [the Card week specs](../specs/card-week-specs-draft.md). Card week gear waits on [club loop Stage 4](../specs/club-loop-stage-4.md#one-gear-concept), which sets one gear concept for every career.

- **League career only.** New clubs start a League career in Local. Classic saves are no longer loadable; one is overwritten when you start a League career in that slot ([#819](https://github.com/ch-leon/nrl-sim/issues/819)). Removing the Classic-only season code and moving the old test harnesses across is the follow-up.

- **A ground that grows.** The Club tab shows the training pitch, fixed facility plots and four stadium tiers. On a phone the grounds open close in, on training or the away bus ([#1727](https://github.com/ch-leon/nrl-sim/issues/1727)). The fixture changes what happens at Club, from supporters arriving to the away bus leaving and floodlights on for home finals. Home matches use the saved stadium level, Sponsor Board and Canteen, and the crowd fills with the gate. Away grounds follow the league, small in Local and full in the Premier League. [Match-day stadium PR](https://github.com/ch-leon/nrl-sim/pull/827)

- **Open-side shifts through hands.** A wide ruck can move the ball to the far winger through ordinary catches and passes. Cover, a missing link or a coach call ends it. Lab sign-off remains open. Ported from [draft PR #799](https://github.com/ch-leon/nrl-sim/pull/799).

- **Repeat one-on-ones.** A repeat win names both players and links them on the pitch. The first win keeps the commentator's own line, and a tactic counter is never replaced. Lab sign-off remains open. Ported from [draft PR #792](https://github.com/ch-leon/nrl-sim/pull/792).

- **Penalty advantage.** An ordinary offside at the ruck can play on for 3.5 seconds. Eight metres, a break or a try takes it; otherwise the penalty returns to the mark. Lab sign-off remains open. Ported from [draft PR #791](https://github.com/ch-leon/nrl-sim/pull/791).

- **Dummy-and-go.** A carrier with a runner outside can show the ball and keep it. The nearest defender may slide to the runner or stay square. Lab sign-off remains open. Ported from [draft PR #790](https://github.com/ch-leon/nrl-sim/pull/790).

- **Goal-line defence and replays.** [PR #1284](https://github.com/ch-leon/nrl-sim/pull/1284) adds a stumbling ankle tap to the fullback’s dive from [draft PR #789](https://github.com/ch-leon/nrl-sim/pull/789). The crowd rises for a second set on the line. Watch for the set count if the defence holds, then tap Replay on a save or a held-up call. Lab sign-off and a real-phone check remain open.

- **Supported kick returns.** A clean take with room lets the catcher run at the chase with up to two teammates following. Ported from [draft PR #781](https://github.com/ch-leon/nrl-sim/pull/781).

- **Dummy-half reads tired markers.** The ruck cue explains when exhausted markers tempt dummy-half to go himself. Ported from [draft PR #780](https://github.com/ch-leon/nrl-sim/pull/780).

- **A second kicker on the last.** Dummy-half can find the deeper five-eighth when the halfback is under pressure (draft PR #760). [PR #1284](https://github.com/ch-leon/nrl-sim/pull/1284) also gives a free fullback a turn, spreads bomb targets and lets a grubber chase force a drop-out. See [#650](https://github.com/ch-leon/nrl-sim/issues/650).

- **Attacking bombs to the corner.** An ordinary bomb can land in a winger's corner when that winger can chase it. Ported from draft PR #757, part of [#650](https://github.com/ch-leon/nrl-sim/issues/650).

- **Ordinary long kicks.** A territory punt can land in the open half when the fullback has shaded across. Ported from [draft PR #756](https://github.com/ch-leon/nrl-sim/pull/756), part of [#650](https://github.com/ch-leon/nrl-sim/issues/650). Explicit aims, 40/20s and touch-finders are unchanged.

- **Attacking shapes.** Forward pods and edge shifts ([PR #715](https://github.com/ch-leon/nrl-sim/pull/715)), back-door support runs ([PR #722](https://github.com/ch-leon/nrl-sim/pull/722)), the nearby defender's bounded read of that lead ([PR #762](https://github.com/ch-leon/nrl-sim/pull/762), ported from [draft PR #744](https://github.com/ch-leon/nrl-sim/pull/744)), and a centre's catch-time choice of a defender's shoulder (ported from [draft PR #755](https://github.com/ch-leon/nrl-sim/pull/755)). [Projected running lines and earlier central cover](https://github.com/ch-leon/nrl-sim/pull/1262) give wide runners more space. Monitor offloads and close finishes. Wider decoys and balance acceptance remain open. [Tracker #649](https://github.com/ch-leon/nrl-sim/issues/649)

- **Match presentation — whole-match consistency:** [PR #706](https://github.com/ch-leon/nrl-sim/pull/706), merged 17 November, fixes the binned player and detached overlays at the whistle. Officials, benches and crowd already read consistently with the merged art in the clear/rain/wind audit. Complete-match, interchange and normal/fast-playback evidence is recorded in the PR; real-phone validation remains. Follow the [implementation plan](../plans/2026-11-match-art-and-animation.md).

- **Merged animation foundation:** Leon reviewed the clip and approved the full stack, merged on 17 November 2026 through [PR #705](https://github.com/ch-leon/nrl-sim/pull/705) at `f9f1641`. It includes the art foundation (#697), movement (#699), contact (#701), handling (#703) and connected big moments. The plan records validation and remaining QA/phone performance work. Earlier receiver commitment and pre-release calls remain a separate gameplay change under #672/#649.

- **Match watchability** ([tracker #626](https://github.com/ch-leon/nrl-sim/issues/626)): a review of how the live match looks, moves, sounds and plays, filed as 49 issues. Waves 1 to 3 (phone view, pacing, facing, run cycle, impact, sound, harness telemetry; then commentary, player variety, ball and camera, coach-call payoff, match occasion, frame-time work; then referee and stadium life, a bigger crowd, body language and trait cues) merged in [PR #676](https://github.com/ch-leon/nrl-sim/pull/676); wave 4 (contact variety, the kicker's routine, walk-offs, eyes on the bomb) is in [PR #681](https://github.com/ch-leon/nrl-sim/pull/681). Still owed a phone play-test: frame rate at the new resolution and the new sounds have not been checked on a device. [PR #1284](https://github.com/ch-leon/nrl-sim/pull/1284) measures last-tackle options, goal-line defence and rare events against the same seeded fixtures. An open runner calling for the ball ([#672](https://github.com/ch-leon/nrl-sim/issues/672)) waits on attack shapes, since the sim picks its receiver only as the pass leaves.

- **Defensive retreat play-test** ([PR #677](https://github.com/ch-leon/nrl-sim/pull/677)): watch a match at ×1 and check that defenders get back 10m before rejoining play, especially on dummy-half darts.

- **[Match transition and big-moment release](../specs/match-big-moments.md)** ([issue #588](https://github.com/ch-leon/nrl-sim/issues/588)): integrate the completed catch/pass/ruck transitions and kicks/high-takes/try celebrations onto released build #584. The candidate is being checked for the next playable build; release evidence belongs in its PR.

- **Match-art phone play-test** ([release PR and verification](https://github.com/ch-leon/nrl-sim/pull/584)): play a full match in landscape at ×1 and your usual speed; check player recognition, possession and tacklers releasing into play-the-ball. The PR records the deployed build and required review/CI/QA evidence.

- **Career competitions: league selection shipped; events remain** ([tracker #323](https://github.com/ch-leon/nrl-sim/issues/323)).
  **Design expanded and approved 16 November:** [career opportunities v0.2](../specs/career-opportunities.md)
  replaces forced player promotion with winning to unlock leagues and choosing
  entry each season. Add seasonal windows, player assignments that can overlap
  club fixtures, watched/coached individual challenges, playful beach/fives events,
  recurring opponents and connected rewards. The
  [updated plan](../plans/2026-11-career-competitions.md) separates the delivery
  slices: league choice and unlocks are shipped. The first normal Open Cup adds
  seasonal registration and cash/reputation/trophies in [PR #736](https://github.com/ch-leon/nrl-sim/pull/736)
  ([evidence and release gates](../status/2026-11-open-cup.md)).
  The first assignment, [Skills Camp](../specs/player-assignments.md), is implemented in
  [PR #742](https://github.com/ch-leon/nrl-sim/pull/742): book in Week 4, miss the Week 5 opener, return
  before Week 6 with development. [Delivery evidence](../status/2026-11-player-assignments.md).
  [Big Mick's Break the Line](../specs/individual-challenges.md) now has both Showground
  and Invitational editions implemented in [PR #745](https://github.com/ch-leon/nrl-sim/pull/745), with six coached carry/defend clashes, watched
  action, real club absence, saved rewards and permanent qualification.
  [Verification and release evidence](../status/2026-11-individual-challenges.md).
  Both editions now reveal the player's and rival's moves before each clash.
  The in-game guide shows the counters and how ties are decided.
  [PR #752](https://github.com/ch-leon/nrl-sim/pull/752) surfaces optional events on the club home
  and warns before entry deadlines, including during multi-week advances, after
  Leon missed Showground registration. [Reminder behavior](../plans/2026-11-20-event-reminders.md).
  Further assignments, other challenge formats and small-sided events remain later work.
  Earlier structural execution context follows:
  [#569](https://github.com/ch-leon/nrl-sim/issues/569) publishes the
  [technical contract](../specs/career-competitions.md) against current main;
  [delivery status](../status/2026-11-career.md) records evidence and dependencies.
  #536–#539 and #545 have merged, clearing structural state/calendar/division
  work. Remaining annual-cap finance tasks #560–#562 and progression tuning
  #547 stay open. Wider balance and future capacity rewards retain their own
  prerequisites; the first cup cash uses implemented FIN-04 fixture income.
  The state/calendar foundation, isolated AU/UK regional setup and original
  isolated Open Cup sporting prototype are
  merged through [PR #591](https://github.com/ch-leon/nrl-sim/pull/591).   The finance
  model is approved for initial testing: [contract](../specs/finance-prototype.md),
  executable quotes and opening inventory ([PR #595](https://github.com/ch-leon/nrl-sim/pull/595)).
  New careers now keep cash and the annual cap apart ([#557](https://github.com/ch-leon/nrl-sim/issues/557)):
  salaries are a season commitment and do not leave the bank. Signings, renewals
  and releases now follow the cash and cap rules ([#558](https://github.com/ch-leon/nrl-sim/issues/558)):
  a signing needs the fee and cap room, a renewal is free, only in the last
  season of the current deal, and must fit the cap in the season it starts.
  A release is refused when the cash is short. Choosing two or three seasons
  at signing is not in this slice; it stays with the finance presentation
  ([#561](https://github.com/ch-leon/nrl-sim/issues/561)). Rival signings now need both cap room and cash.
  Played-match income and investment costs ([PR #695](https://github.com/ch-leon/nrl-sim/pull/695))
  replace passive weekly income with saved, once-only fixture receipts. Staff
  appointments cost cash upfront; construction records its paid cost for refunds.
  Cap upgrades ([#560](https://github.com/ch-leon/nrl-sim/issues/560)), the complete
  finance-screen cleanup ([#561](https://github.com/ch-leon/nrl-sim/issues/561)),
  and integrated multi-season balance acceptance (#562) remain open. A first comparison of
  five ways to spend on AU Normal found [no clear winner on titles, with the cautious coach
  ahead on every average](../status/2026-12-spending-strategies.md) ([#1783](https://github.com/ch-leon/nrl-sim/issues/1783)).
  Funded sales and durable player histories merged through
  [PR #716](https://github.com/ch-leon/nrl-sim/pull/716), with final
  independent-tool/CI/QA gates recorded in its
  [evidence report](../status/2026-11-player-continuity.md).
  League selection is live in AU and UK: explicit New Game entry, permanent
  title unlocks and deliberate annual choices, with club cap capacity retained
  when moving down. [Merged PR #719](https://github.com/ch-leon/nrl-sim/pull/719)
  passed independent Claude review, all CI/WebKit gates and full QA; the public
  confirmation/reload flow was verified. [Release evidence](../status/2026-11-league-selection.md)
  Optional cup registration, cash/reputation/honours and entry/report/trophy views
  are implemented in [PR #736](https://github.com/ch-leon/nrl-sim/pull/736). Its review and release gates are recorded there.
  Assignments, watched individual challenges, distinct small-sided events,
  future capacity rewards and wider career balance remain subsequent work.
  The approved product direction is recorded in
  [PR #709](https://github.com/ch-leon/nrl-sim/pull/709).
- **Expansive attack still under par** ([issue #322](https://github.com/ch-leon/nrl-sim/issues/322), open).
  The Speed diagnostic and four Speed levers merged in
  [PR #514](https://github.com/ch-leon/nrl-sim/pull/514), with every lever **off**, so
  no match changed. Expansive is still about 41% of level-rating games (−8.4 against
  strength), well under the other attacks. The next pass looks at why a rushing line
  shuts out the wide game; it is not a Speed question.

## Next

- **Cards UI (approved 6 Dec 2026):** one card design for everything a coach can sign, build, hire, buy, choose or be dealt, in both the management sim and Card Week. Spec: [ui-cards.md](../specs/ui-cards.md), mockups in `docs/design/cards/`. Tracking: [issue #1115](https://github.com/ch-leon/nrl-sim/issues/1115), with the shared card parts ([#1099](https://github.com/ch-leon/nrl-sim/issues/1099)) first, then the management sim screens and the Card Week screens. Looks only: no rule changes.

- **Receiver preparation merged ([PR #707](https://github.com/ch-leon/nrl-sim/pull/707), 17 November):** the ordinary dummy-half chooses his intended recipient during the existing hold, so that runner can call before release. This addresses #672 with explicit cancellation and unchanged interception/spill rules. Wider attack shapes remain #649. The balance comparison records existing target gaps; real-phone playtesting and separate QA remain release work.

- **Launch plumbing (decided 2 Nov 2026):** hosting, push, analytics, pop-ups, flags, email and privacy. Tracking: [issue #456](https://github.com/ch-leon/nrl-sim/issues/456), which has Leon's setup checklist. Decisions are in [marketing.md](marketing.md#engagement-and-launch-plumbing) ([PR #457](https://github.com/ch-leon/nrl-sim/pull/457), merged 6 Nov). Implementation is still open.
  - **Before launch:** Developer settings is available on every build, including GitHub Pages and the Android test APK, hidden until five quick taps on the title logo unlock it on a device. Set `VITE_DEV_SETTINGS=0`, or remove Developer settings, before launch. Seeing the page does not change a career.
  - The pop-up has an [offline test component](../specs/451-offline-announcement.md), not wired into the game. [#451](https://github.com/ch-leon/nrl-sim/issues/451) still needs its live targeting and provider integration.
  - Waiting on Leon's setup:
    - Firebase Hosting on our own domain ([issue #448](https://github.com/ch-leon/nrl-sim/issues/448))
    - push ([issue #449](https://github.com/ch-leon/nrl-sim/issues/449))
    - ~~PostHog analytics~~ done 11 Dec 2026: project and token set up, every build tagged by environment ([issue #450](https://github.com/ch-leon/nrl-sim/issues/450))
    - remote flags and A/B tests ([issue #452](https://github.com/ch-leon/nrl-sim/issues/452))
    - EmailOctopus sign-up ([issue #453](https://github.com/ch-leon/nrl-sim/issues/453))
    - Android tester build via App Distribution ([issue #454](https://github.com/ch-leon/nrl-sim/issues/454))
    - privacy policy and the children's privacy code check ([issue #455](https://github.com/ch-leon/nrl-sim/issues/455)): the policy page is drafted (`public/privacy.html`, 11 Dec 2026) and has its contact, support@straightcooked.com, and waits for Leon's review; the legal check is still open
  - The repo goes private at launch, once hosting and the tester build have moved.
    Until then the live build stays on GitHub Pages.

## Recently completed

- **Nines scrums.** Both teams can pack down from their first match. The Coach tray offers eligible moves on your feed, and career rivals use their equipped scrum plays. [Issue #327](https://github.com/ch-leon/nrl-sim/issues/327)

- **[Approved match player art and contact animations](../specs/match-art-prototype.md)** ([PR #584](https://github.com/ch-leon/nrl-sim/pull/584)): integrated into career matches and `/#lab`, including the corrected tackle-leg reach and lowered stance. `/#artlab` retains comparisons. The [original handover](../handoffs/match-art-playable-build.md) records the recovered source and historical checks; the release PR is the verification record. Transition polish and big moments remain separate work after phone feedback.

- **Set plays, phases 1 and 2** ([issue #326](https://github.com/ch-leon/nrl-sim/issues/326)):
  - Phase 1: the plays catalogue and set plays in the match engine, merged in
    [PR #515](https://github.com/ch-leon/nrl-sim/pull/515) on 7 Nov. Matches without
    plays are unchanged; the save stayed at version 22.
  - Phase 2, the club screens: attack coaches, the Office Playbook and a Plays picker
    on Lineup, merged in [PR #516](https://github.com/ch-leon/nrl-sim/pull/516) on
    7 Nov. A side runs plays only if it took some in, and rivals take none yet. This
    took the save to version 23.
  - The issue stays open for the live tray and pop-ups, rival plays and the balance
    pass.
- **Strategy counters** ([tracker #470](https://github.com/ch-leon/nrl-sim/issues/470), closed):
  - Matchup reports, derived ratings and the Grind-to-Tight rebuild
    ([PR #471](https://github.com/ch-leon/nrl-sim/pull/471),
    [PR #472](https://github.com/ch-leon/nrl-sim/pull/472),
    [PR #473](https://github.com/ch-leon/nrl-sim/pull/473)).
  - Own-style fit and the Slide, Rush and Compressed counters
    ([PR #500](https://github.com/ch-leon/nrl-sim/pull/500) to
    [PR #503](https://github.com/ch-leon/nrl-sim/pull/503)).
  - Counters switched on and validated in the live game
    ([PR #506](https://github.com/ch-leon/nrl-sim/pull/506)).
  - The Tight rename on every screen, plan fit, matchup scouting and half-time
    readouts, counter commentary and "out-schemed" reasons
    ([PR #507](https://github.com/ch-leon/nrl-sim/pull/507),
    [PR #510](https://github.com/ch-leon/nrl-sim/pull/510),
    [PR #512](https://github.com/ch-leon/nrl-sim/pull/512)).
  - Rivals counter the player's recent plans by difficulty
    ([PR #511](https://github.com/ch-leon/nrl-sim/pull/511)). This took the save to
    version 22.
- **New game experience** ([tracker #489](https://github.com/ch-leon/nrl-sim/issues/489), still open):
  - Phase 1: coach name, one guide voice and face, the "Coach says" line, a recruit
    shortlist of 4, runway in weeks, and difficulty lines
    ([PR #490](https://github.com/ch-leon/nrl-sim/pull/490) to
    [PR #494](https://github.com/ch-leon/nrl-sim/pull/494),
    [PR #499](https://github.com/ch-leon/nrl-sim/pull/499)).
  - Phase 2: the facility unlock ladder with a veteran skip, and Finance, Staff and
    Contracts opening in season one
    ([PR #497](https://github.com/ch-leon/nrl-sim/pull/497),
    [PR #498](https://github.com/ch-leon/nrl-sim/pull/498)).
  - Phase 3 and 4: expansion-club framing
    ([PR #504](https://github.com/ch-leon/nrl-sim/pull/504)), the curated offline
    Australia and New Zealand town list plus free text
    ([PR #496](https://github.com/ch-leon/nrl-sim/pull/496)), the nearest club as derby
    rival ([PR #505](https://github.com/ch-leon/nrl-sim/pull/505)), two pre-season trial
    weeks ([PR #508](https://github.com/ch-leon/nrl-sim/pull/508)) and an English-style
    league for UK home towns ([PR #509](https://github.com/ch-leon/nrl-sim/pull/509)).
  - Still open: the board grant in tranches is parked
    ([issue #483](https://github.com/ch-leon/nrl-sim/issues/483)), and Google Maps
    stays deferred.
- Module split of `live.ts` and `e2e-webkit.mjs`, without behaviour changes:
  [PR #443](https://github.com/ch-leon/nrl-sim/pull/443), merged 1 Nov.
- Repo slim: [PR #447](https://github.com/ch-leon/nrl-sim/pull/447), merged 1 Nov.
- Gameplay/UX and commercial-foundation trackers are closed:
  [#372](https://github.com/ch-leon/nrl-sim/issues/372),
  [#365](https://github.com/ch-leon/nrl-sim/issues/365). Commercial launch is still
  separate work; the live commercial switch remains off.

## Later

Open backlog checked on 7 Nov 2026; these are not newly scheduled:

- Similar kits are hard to tell apart ([issue #340](https://github.com/ch-leon/nrl-sim/issues/340))
- iOS and Android apps ([issue #335](https://github.com/ch-leon/nrl-sim/issues/335))
- Judiciary and a club lawyer ([issue #328](https://github.com/ch-leon/nrl-sim/issues/328))
- Set plays, later phases: the live tray and pop-ups, rival plays and the balance pass ([issue #326](https://github.com/ch-leon/nrl-sim/issues/326); phases 1 and 2 merged)
- League progression and seasonal competition choice ([issue #323](https://github.com/ch-leon/nrl-sim/issues/323); expanded approved design in Now)
- Expansive still under par ([issue #322](https://github.com/ch-leon/nrl-sim/issues/322); in Now)
- App store builds with Capacitor ([issue #89](https://github.com/ch-leon/nrl-sim/issues/89))
- Open questions carried over from retired plan docs ([issue #446](https://github.com/ch-leon/nrl-sim/issues/446))
- Launch plumbing implementation ([issue #456](https://github.com/ch-leon/nrl-sim/issues/456); see Next)
- New game experience tracker and the parked board grant
  ([issue #489](https://github.com/ch-leon/nrl-sim/issues/489),
  [issue #483](https://github.com/ch-leon/nrl-sim/issues/483))

## Earlier review follow-ups (status not revalidated)

Carried forward from the 1 Nov hub rather than silently dropped. Confirm before
turning these into new work:

- Whether to make the check and iPhone browser test required in branch protection.
  [AGENTS.md](../../AGENTS.md) already requires green CI in the development process;
  branch-protection enforcement is a separate question.
- Tackle count after goal-line drop-outs or a penalty to the side with the ball.
- CI coverage for locked Coach calls tiles.
- A full tray covering the key-moment banner.
- The Coach calls page's short landscape scroll area.

## Designs and ideas

Source: Leon. Approval and delivery status are stated per item; an approved
direction does not mean its implementation has shipped.

**Career opportunities (approved 16 Nov 2026; foundation execution started earlier).**
The [v0.2 design](../specs/career-opportunities.md) and
[revised plan](../plans/2026-11-career-competitions.md) govern the expanded scope:
select eligible leagues, unlock harder choices through titles, send individuals
and groups away, and choose between seasonal events. Keep main leagues believable
and make special events/opponents/rewards playful. Personal XP/traits/badges,
sponsors, bounded cap rewards and invitation chains provide goals. The proposed
club loop above covers League career sponsors and gear in Stages 3 and 4.
Design direction is agreed; named events and numerical balance are working designs.
League title cash, invitations and the named title rewards are implemented. [League title prizes](https://github.com/ch-leon/nrl-sim/issues/821) · [Named rewards](https://github.com/ch-leon/nrl-sim/issues/954)
The [career path](../specs/career-competitions.md#following-the-career-path) connects Club, League, the annual chooser and History. The rest of the [opportunity presentation](../specs/career-opportunities.md#9-finding-the-next-fun-thing) follows the features it describes.
The older implementation and filing context below is retained for traceability:
The [career design record](../project/records/product-documents/career-progression-competitions-and-rewards.md)
records the original design at **In review**.
[Tracker #323](https://github.com/ch-leon/nrl-sim/issues/323) links 14 scoped issues;
[#569](https://github.com/ch-leon/nrl-sim/issues/569) publishes the versioned
[execution contract](../specs/career-competitions.md) and prototype inputs. First deliver the league climb, persistent
players and Open Cup. [#581](https://github.com/ch-leon/nrl-sim/issues/581) adds a preseason best-of-three after a Premier title. [Career completion](../specs/career-competitions.md#career-completion-and-score) records the first Series victory, scores the run and lets the coach keep playing. [PR #1286](https://github.com/ch-leon/nrl-sim/pull/1286). Sponsor Shield, Rising Stars and the wider event catalogue remain open. Counts, prizes and cap
percentages are explicit working defaults. Reuse finance
[#555](https://github.com/ch-leon/nrl-sim/issues/555) (annual salary cap, separate
cash) and player progression [#535](https://github.com/ch-leon/nrl-sim/issues/535),
rather than duplicating their mechanisms or save policy. The
[original concept](../plans/2026-11-career-competitions.md) is retained as history
and points to the current spec.

**Specials (Leon, 16 Dec 2026; direction agreed, numbers are starting points).** The coach calls a
player's own move from the COACH tray, once a half, when his trait is Rare or Gold or
his gear lends it. His card comes up with a line from Mick, and the match report says
what won it. Gear reaches the match by lending a trait. The [spec](../specs/specials.md)
builds on Posts charge ([#663](https://github.com/ch-leon/nrl-sim/issues/663)) and has
six slices, filed as [#1580](https://github.com/ch-leon/nrl-sim/issues/1580) to [#1585](https://github.com/ch-leon/nrl-sim/issues/1585). Agreed: rivals get Gold traits and specials, an uncalled special is called
by the player himself with his card shown, and strong is the aim, so Stage 4's limit on
gear in a match is withdrawn. Tier names, the first four specials and where the Gold
boots come from are still proposals. Nothing is built.

**Recruitment talks (Leon's idea, 31 Oct 2026, not decided). Open.** Longer talks
for stars and key re-signings, and a Scout staff role. Open: how talks work, who
they apply to and what a Scout does.

**Labs controls phase 2 (source: Leon's brief for this hub, 1 Nov 2026). Open.**
More hands-on match controls in Labs. Open: which controls, and in what order.

The offline hometown picker and proximity derbies shipped in November and were
retired in [#1148](https://github.com/ch-leon/nrl-sim/issues/1148).
New clubs join the same Australian competition. The fixed opening catalogue and roster draw, later juniors and free agents, emergency scholarships and Card Week recruits are documented with their balance evidence in [One League world and fixed players](../specs/one-league-world-and-fixed-players.md).
