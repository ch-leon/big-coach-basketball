import { runWhatsNew } from './e2e-webkit/screens/whatsNew.mjs';
import { runRogueliteOpening } from './e2e-webkit/screens/rogueliteOpening.mjs';
import { runRoguelite } from './e2e-webkit/screens/roguelite.mjs';
import { runManagementCards } from './e2e-webkit/screens/managementCards.mjs';
import { runCardParts } from './e2e-webkit/screens/cardParts.mjs';
import { runChibiLineup } from './e2e-webkit/portrait/chibiLineup.mjs';
import { runCardPlayReview } from './e2e-webkit/screens/cardPlayReview.mjs';
import { runCardWeek } from './e2e-webkit/screens/cardWeek.mjs';
import { runCardTray } from './e2e-webkit/screens/cardTray.mjs';
import { runLastMatchImpact } from './e2e-webkit/screens/lastMatchImpact.mjs';
import { runEventOpportunities } from './e2e-webkit/screens/eventOpportunities.mjs';
import { runIndividualChallenges } from './e2e-webkit/screens/individualChallenges.mjs';
import { runPlayerAssignments } from './e2e-webkit/screens/playerAssignments.mjs';
import { runOpenCupEntry } from './e2e-webkit/screens/openCupEntry.mjs';
import { runLeagueSelection } from './e2e-webkit/screens/leagueSelection.mjs';
import { runCounterText } from './e2e-webkit/match/counterText.mjs';
import { runTrials } from './e2e-webkit/screens/trials.mjs';
import { runPlayerSales } from './e2e-webkit/screens/playerSales.mjs';
import { runExpansionIntro } from './e2e-webkit/screens/expansionIntro.mjs';
import { runGrounds } from './e2e-webkit/screens/grounds.mjs';
import { runKitBag } from './e2e-webkit/screens/kitBag.mjs';
import { runWeekStart } from './e2e-webkit/screens/weekStart.mjs';
import { runDrills } from './e2e-webkit/screens/drills.mjs';
import { runScouts } from './e2e-webkit/screens/scouts.mjs';
import { runClubOfferCards } from './e2e-webkit/screens/clubOfferCards.mjs';
import { runMissions } from './e2e-webkit/screens/missions.mjs';
import { runSupporters } from './e2e-webkit/screens/supporters.mjs';
import { runSponsorCards } from './e2e-webkit/screens/sponsorCards.mjs';
import { runSponsors } from './e2e-webkit/screens/sponsors.mjs';
// scripts/e2e-webkit.mjs — Safari-shaped checks: long DOM panels (#206, #203) and
// a phone that opens already upright (#315).
// Builds the game, serves it with `vite preview`, and in Playwright's WebKit as an
// iPhone (touch, DPR 3, iOS user agent). Landscape at 956×330 (16 Pro Max with
// Safari's address bar and tab strip) and 844×390 checks:
//   - the page pins text-size-adjust to 100% (iOS Safari's landscape text boost off);
//   - at the authored text size, every tutorial step's copy fits its bubble unscrolled (#208);
//   - the first guided tap's bubble (#370) sits inside the viewport with Skip on
//     screen and tappable; Skip works;
//   - the same with every font in the bubble boosted 2.17× (what Safari's boost did
//     on Leon's phone, issue #206; WebKit on Linux never boosts by itself): the copy
//     scrolls inside the bubble and Skip / Next stay reachable;
//   - the Guide reopened on its last page: that page's tab whole in the tab track (#611);
//   - the Guide boosted the same way: the page scrolls, Replay and the dock's CLUB
//     (a sheet's way out) reachable, and Replay brings the tutorial back with Skip
//     and Next on screen;
//   - the player page (#203) above the dock: ◂ SQUAD, Renew / Sell / Release
//     tappable, the dock's tabs uncovered; ◂ SQUAD goes back to Squad.
// Then the landscape screens (#336, #344, #347): every nav screen and the main
// popups at 844×390 with an iPhone 14's safe areas simulated and at 667×375 (see
// runScreens). --screens-only runs just those.
// Then the dock at Normal, Large and Larger text (#344, see runDockTextSize) at those
// three sizes, 568×320, and 375×667 and 320×568 with a mouse (two rows there): nothing
// overlapping or off screen, no label clipped, 44px tabs and PLAY WEEK, the open tab
// marked by its fill and a bar that reads in greyscale, and each tab's spoken name with
// its alert.
// Screenshots and report.json go to e2e-output/webkit/<WxH>/.
// Then one portrait boot (390×844): the rotate card covers the title, the menus,
// the grounds and the match, and the loop is already asleep. Turning to 844×390
// hides the card, wakes the loop and the canvas fills the screen. The same turn
// mid-match freezes the clock under the card and resumes it; a match parked at
// the club is the grounds under the card (Resume match kept), and Continue
// reopened upright stays paused under the card until the phone is sideways.
// At landscape phone sizes the corner controls stay clear of the coach tray.
// The fullest tray fits without scrolling, and COACH keeps its fill under hover.
// Both Bali choices must fit, retain 44px targets and accept taps at these same
// landscape sizes. Last, the ladder's form column after five rounds at every text size (#426,
// see runLadderForm). Then the Coach calls page, from MATCHDAY ▸ Game plan and from the Coach's Office's
// Build tile (see runCoachCalls; --coach-calls-only runs just that). Then set plays' club
// screens at phone landscape (#326: Playbook, the attack coach on Staff & Board, the
// Lineup's Plays sheet; see runPlaybook; --playbook-only runs just that). Then the match's
// coach tray with and without plays at 844×390, 667×375 and 568×320 (#326 phase 3, see
// runMatchPlays; --match-plays-only runs just that). Then Developer settings at phone landscape, its
// playtest career through a real match and back (#519, see runDevSettings), and the title-logo
// unlock that shows it (Leon, 8 Dec 2026, see runDevUnlock); --dev-settings-only runs just those. Exits 1 on any failure.
//
//   npm run e2e:webkit
//   npm run e2e:webkit -- --open-cup-entry-only    (public cup entry, draw, rewards and trophies)
//   npm run e2e:webkit -- --league-selection-only   (#574 production entry, reload and annual choices)
//   npm run e2e:webkit -- --kit-bag-only           (#1011 kit bag on a phone)
//   npm run e2e:webkit -- --drills-only            (#965 the club loop: a Paddock, two slots, a drill, reload)
//   npm run e2e:webkit -- --scouts-only            (#994 SEND THE SCOUTS on Recruit: off, on, confirm, reload)
//   npm run e2e:webkit -- --missions-only          (#999 the Missions screen: offers, reasons, send, reload, call home)
//   npm run e2e:webkit -- --sponsors-only          (#1023 Club ▸ Sponsors: no board, two sit-downs, signed, reload, match report; #1014 the two gear sponsors; #1062 taking a sign down)
//   npm run e2e:webkit -- --lab-replay-only        (#1406 seed-1 wrap and restart)
//   npm run e2e:webkit -- --grounds-only            (#1721 grandstand levels, with pictures)
//   npm run e2e:webkit -- --match-weather-only     (#1613 rain and wind, Reduce Motion on and off mid-match)
//   npm run e2e:webkit -- --try-shot-only          (#1568 the camera on a try scorer, Play on; saves a clip)
//   npm run e2e:webkit -- --full-time-beat-only    (#1728 the pitch before the full-time card: watched, tapped, skipped, closed)
//   npm run e2e:webkit -- --match-intro-only       (the cards, the run-out and the second half: watched, skipped, short, reduced motion, saves a clip)
//   npm run e2e:webkit -- --recruit-sign-bar-only (#1744, #1747 Sign whole with long player lines and a notice or the Undo up)
//   npm run e2e:webkit -- --sign-build-reload-only (#1775 sign and build at the price shown, reload, both kept)
//   npm run e2e:webkit -- --squad-dialog-only      (#1235 player-dialog ownership and focus)
//   npm run e2e:webkit -- --size 956x330           (or E2E_SIZES="956x330 844x390")
//   WEBKIT_PATH=/path/to/pw_run.sh npm run e2e:webkit
//   E2E_URL=http://localhost:5173/ npm run e2e:webkit   (against a server you started)
//   npm run e2e:webkit -- --group text              (one CI shard: match, text, screens, portrait;
//                                                    see GROUPS at the end of this file)
//
// WebKit comes from WEBKIT_PATH or playwright-core's browser registry
// (PLAYWRIGHT_BROWSERS_PATH); CI fetches it with `playwright-core install --with-deps webkit`.
import { runCardMotion } from './e2e-webkit/screens/cardMotion.mjs';
import { runFormerDerby } from './e2e-webkit/screens/derby.mjs';
import { runUnlocks } from './e2e-webkit/screens/unlocks.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit, chromium } from 'playwright-core';
import { argv, SIZES, log, startServer, stopServer } from './e2e-webkit/common.mjs';
import { runSize } from './e2e-webkit/portrait/size.mjs';
import { runPortrait } from './e2e-webkit/portrait/portrait.mjs';
import { runPauseSettings } from './e2e-webkit/match/pauseSettings.mjs';
import { runScrums } from './e2e-webkit/match/scrums.mjs';
import { runLabReplay } from './e2e-webkit/match/labReplay.mjs';
import { runMatchWeather } from './e2e-webkit/match/matchWeather.mjs';
import { runTryShot } from './e2e-webkit/match/tryShot.mjs';
import { runFullTimeBeat } from './e2e-webkit/match/fullTimeBeat.mjs';
import { runMatchIntro } from './e2e-webkit/match/matchIntro.mjs';
import { runCornerScrumLab } from './e2e-webkit/match/cornerScrumLab.mjs';
import { runRecruit, runRecruitTutorial } from './e2e-webkit/screens/recruit.mjs';
import { runBuildCards } from './e2e-webkit/screens/buildCards.mjs';
import { runSignBuildReload } from './e2e-webkit/screens/signBuildReload.mjs';
import { runRecruitCards } from './e2e-webkit/screens/recruitCards.mjs';
import { runRecruitSignBar } from './e2e-webkit/screens/recruitSignBar.mjs';
import { runSquadCards, runSquadDialog } from './e2e-webkit/screens/squadCards.mjs';
import { SCREEN_RUNS, runScreens, runLongNames } from './e2e-webkit/screens/screens.mjs';
import { WALK_RUNS, runTutorialWalk } from './e2e-webkit/match/tutorialWalk.mjs';
import { runDockTextSize } from './e2e-webkit/portrait/dockTextSize.mjs';
import { runDecisionsTraits } from './e2e-webkit/screens/decisionsTraits.mjs';
import { runPlaytest } from './e2e-webkit/match/playtest.mjs';
import { runCoachSays } from './e2e-webkit/screens/coachSays.mjs';
import { runCoachVoice } from './e2e-webkit/screens/coachVoice.mjs';
import { runOfficeUnlocks } from './e2e-webkit/screens/officeUnlocks.mjs';
import { runCoachName } from './e2e-webkit/screens/coachName.mjs';
import { runDifficulty } from './e2e-webkit/screens/difficulty.mjs';
import { runGrandFinalWeek } from './e2e-webkit/match/grandFinalWeek.mjs';
import { runClubSetup } from './e2e-webkit/screens/clubSetup.mjs';
import { FLOW_RUNS, runFlow } from './e2e-webkit/screens/flow.mjs';
import { runLargeTextTargets } from './e2e-webkit/text/largeTextTargets.mjs';
import { runLadderForm } from './e2e-webkit/text/ladderForm.mjs';
import { runLabsControls } from './e2e-webkit/match/labsControls.mjs';
import { runDevSettings } from './e2e-webkit/portrait/devSettings.mjs';
import { runDevUnlock } from './e2e-webkit/portrait/devUnlock.mjs';
import { runCoachCalls } from './e2e-webkit/match/coachCalls.mjs';
import { runStaffPlaybookCards } from './e2e-webkit/screens/staffPlaybookCards.mjs';
import { runPlaybook } from './e2e-webkit/screens/playbook.mjs';
import { runMatchPlays } from './e2e-webkit/match/plays.mjs';

// ── Sections and CI shards ──────────────────────────────────────────────────────
// Every run* phase above, in the order a full run takes them. A full run (no flag)
// plays them all; --group <name> plays one CI shard's list (ci.yml, job webkit-shard),
// in this same order. Each section opens its own contexts and writes its own folder
// under e2e-output/webkit, so a section plays the same alone as after the others.
const SECTIONS = [
  ['runCardMotion', (b) => runCardMotion(b)],
  ['runCardParts', (b) => runCardParts(b)],
  ['runChibiLineup', (b) => runChibiLineup(b)],
  ['runDecisionsTraits', (b) => runDecisionsTraits(b)],
  ['runCardWeek', (b) => runCardWeek(b)],
  ['runCardPlayReview', (b) => runCardPlayReview(b)],
  ['runRogueliteOpening', (b) => runRogueliteOpening(b)],
  ['runCardTray', (b) => runCardTray(b)],
  ['runLastMatchImpact', (b) => runLastMatchImpact(b)],
  ['runRoguelite', (b) => runRoguelite(b)],
  ['runLeagueSelection', (b) => runLeagueSelection(b)],
  ['runOpenCupEntry', (b) => runOpenCupEntry(b)],
  ['runPlayerAssignments', (b) => runPlayerAssignments(b)],
  ['runIndividualChallenges', (b) => runIndividualChallenges(b)],
  ['runEventOpportunities', (b) => runEventOpportunities(b)],
  ['runCounterText', (b) => runCounterText(b)],
  ['runTrials', (b) => runTrials(b)],
  ['runExpansionIntro', (b) => runExpansionIntro(b)],
  ['runPlayerSales', (b) => runPlayerSales(b)],
  ['runWhatsNew', (b) => runWhatsNew(b)],
  ['runWeekStart', (b) => runWeekStart(b)],
  ['runDrills', (b) => runDrills(b)],
  ['runKitBag', (b) => runKitBag(b)],
  ['runManagementCards', (b) => runManagementCards(b)],
  ['runScouts', (b) => runScouts(b)],
  ['runClubOfferCards', (b) => runClubOfferCards(b)],
  ['runMissions', (b) => runMissions(b)],
  ['runSupporters', (b) => runSupporters(b)],
  ['runSponsorCards', (b) => runSponsorCards(b)],
  ['runSponsors', (b) => runSponsors(b)],
  ['runFormerDerby', (b) => runFormerDerby(b)],
  ['runUnlocks', (b) => runUnlocks(b)],
  ['runSize', async (b) => { let f = 0; for (const [W, H] of SIZES) f += await runSize(b, W, H); return f; }],
  ['runPortrait', (b) => runPortrait(b)],
  ['runGrounds', (b) => runGrounds(b)],
  ['runPlaytest', async (b) => (await runPlaytest(b)) + (await runPlaytest(b, 844, 390))],
  ['runPauseSettings', (b) => runPauseSettings(b)],
  ['runScrums', (b) => runScrums(b)],
  ['runLabReplay', (b) => runLabReplay(b)],
  ['runMatchWeather', (b) => runMatchWeather(b)],
  ['runTryShot', (b) => runTryShot(b)],
  ['runFullTimeBeat', (b) => runFullTimeBeat(b)],
  ['runMatchIntro', (b) => runMatchIntro(b)],
  ['runCornerScrumLab', (b) => runCornerScrumLab(b)],
  ['runTutorialWalk', async (b) => { let f = 0; for (const run of WALK_RUNS) f += await runTutorialWalk(b, run); return f; }],
  ['runRecruit', (b) => runRecruit(b)],
  ['runRecruitTutorial', (b) => runRecruitTutorial(b)],
  ['runRecruitCards', (b) => runRecruitCards(b)],
  ['runRecruitSignBar', (b) => runRecruitSignBar(b)],
  ['runSquadCards', (b) => runSquadCards(b)],
  ['runSquadDialog', (b) => runSquadDialog(b)],
  ['runBuildCards', (b) => runBuildCards(b)],
  ['runSignBuildReload', (b) => runSignBuildReload(b)],
  ['runScreens', async (b) => { let f = 0; for (const run of SCREEN_RUNS) f += await runScreens(b, run); return f; }],
  ['runDockTextSize', (b) => runDockTextSize(b)],
  ['runClubSetup', (b) => runClubSetup(b)],
  ['runFlow', async (b) => { let f = 0; for (const run of FLOW_RUNS) f += await runFlow(b, run); return f; }],
  ['runCoachName', (b) => runCoachName(b)],
  ['runOfficeUnlocks', (b) => runOfficeUnlocks(b)],
  ['runDifficulty', (b) => runDifficulty(b)],
  ['runCoachSays', (b) => runCoachSays(b)],
  ['runCoachVoice', (b) => runCoachVoice(b)],
  ['runLargeTextTargets', (b) => runLargeTextTargets(b)],
  ['runLadderForm', (b) => runLadderForm(b)],
  ['runCoachCalls', (b) => runCoachCalls(b, [[844, 390]])],
  ['runLabsControls', (b) => runLabsControls(b)],
  ['runDevSettings', (b) => runDevSettings(b)],
  ['runDevUnlock', (b) => runDevUnlock(b)],
  ['runStaffPlaybookCards', (b) => runStaffPlaybookCards(b)],
  ['runPlaybook', (b) => runPlaybook(b, [[667, 375], [844, 390]])],
  ['runMatchPlays', (b) => runMatchPlays(b, [[844, 390], [667, 375], [568, 320]])],
  ['runLongNames', (b) => runLongNames(b)],
  ['runGrandFinalWeek', b => runGrandFinalWeek(b)],
];
/**
 * CI groups share the browser work by measured section time (#1269). The
 * group names are also the artifact suffixes. Keep runWeekStart in screens
 * because only that job installs the recording encoder.
 * Every section is in exactly one group; the guard below fails the run otherwise.
 */
const GROUPS = {
  match: [
    'runDecisionsTraits', 'runCardTray', 'runExpansionIntro', 'runSponsorCards', 'runPlaytest',
    'runPauseSettings', 'runScrums', 'runLabReplay', 'runMatchWeather', 'runTryShot', 'runFullTimeBeat', 'runMatchIntro', 'runCornerScrumLab', 'runTutorialWalk', 'runSquadDialog',
    'runBuildCards', 'runClubSetup', 'runCoachName', 'runCoachCalls', 'runLabsControls',
    'runPlaybook', 'runMatchPlays', 'runGrandFinalWeek',
  ],
  text: [
    'runLastMatchImpact', 'runRoguelite', 'runEventOpportunities', 'runCounterText', 'runTrials',
    'runPlayerSales', 'runManagementCards', 'runScouts', 'runClubOfferCards', 'runMissions',
    'runUnlocks', 'runScreens', 'runLargeTextTargets', 'runLadderForm',
  ],
  screens: [
    'runWhatsNew',
    'runCardMotion', 'runCardWeek', 'runCardPlayReview', 'runRogueliteOpening', 'runLeagueSelection',
    'runOpenCupEntry', 'runWeekStart', 'runDrills', 'runKitBag', 'runSupporters',
    'runSponsors', 'runRecruit', 'runRecruitTutorial', 'runRecruitCards', 'runRecruitSignBar', 'runFlow',
    'runDifficulty',
  ],
  portrait: [
    'runCardParts', 'runChibiLineup', 'runPlayerAssignments', 'runIndividualChallenges', 'runFormerDerby', 'runSize',
    'runPortrait', 'runGrounds', 'runSquadCards', 'runDockTextSize', 'runOfficeUnlocks', 'runCoachSays',
    'runCoachVoice', 'runDevSettings', 'runDevUnlock', 'runStaffPlaybookCards', 'runLongNames',
    'runSignBuildReload',
  ],
};

// Guard: a run* phase declared in this file or under e2e-webkit/ but missing from SECTIONS, or a section
// in no group (or two), would silently drop out of CI once it is sharded. Fail first.
{
  const dir = fileURLToPath(new URL('./e2e-webkit/', import.meta.url));
  const files = [fileURLToPath(import.meta.url), ...readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.mjs')).sort().map((f) => join(dir, f))];
  const declared = files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/^(export )?async function (run[A-Z]\w*)\(/gm)].map((m) => m[2]));
  const listed = SECTIONS.map(([name]) => name);
  const grouped = Object.values(GROUPS).flat();
  const problems = [
    ...declared.filter((n) => !listed.includes(n)).map((n) => `${n} is not in SECTIONS`),
    ...listed.filter((n) => !declared.includes(n)).map((n) => `SECTIONS lists ${n}, which is not declared`),
    ...listed.filter((n) => !grouped.includes(n)).map((n) => `${n} is in no --group`),
    ...listed.filter((n) => grouped.filter((g) => g === n).length > 1).map((n) => `${n} is in more than one --group`),
    ...grouped.filter((n) => !listed.includes(n)).map((n) => `a --group lists ${n}, which is not a section`),
  ];
  if (problems.length) {
    console.error(`e2e-webkit sections and groups disagree:\n  ${[...new Set(problems)].join('\n  ')}`);
    process.exit(2);
  }
}

const PROLOGUE_ONLY = argv.includes('--prologue-only');
const ROGUELITE_ONLY = argv.includes('--roguelite-only');
const CARDS_ONLY = argv.includes('--cards-only');
const EVENTS_ONLY = argv.includes('--event-opportunities-only');
const CHALLENGES_ONLY = argv.includes('--individual-challenges-only');
const ASSIGNMENTS_ONLY = argv.includes('--player-assignments-only');
const OPEN_CUP_ONLY = argv.includes('--open-cup-entry-only');
const LEAGUE_ONLY = argv.includes('--league-selection-only');
const SALES_ONLY = argv.includes('--player-sales-only');
const KIT_BAG_ONLY = argv.includes('--kit-bag-only');
const DRILLS_ONLY = argv.includes('--drills-only');
const SCOUTS_ONLY = argv.includes('--scouts-only');
const MISSIONS_ONLY = argv.includes('--missions-only');
const SUPPORTERS_ONLY = argv.includes('--supporters-only');
const SPONSORS_ONLY = argv.includes('--sponsors-only');
const SCREENS_ONLY = argv.includes('--screens-only');
const CONTROLS_ONLY = argv.includes('--controls-only');
const CALLS_ONLY = argv.includes('--coach-calls-only');
const PLAYBOOK_ONLY = argv.includes('--playbook-only');
const PLAYS_ONLY = argv.includes('--match-plays-only');
const LAB_REPLAY_ONLY = argv.includes('--lab-replay-only');
const MATCH_WEATHER_ONLY = argv.includes('--match-weather-only');
const TRY_SHOT_ONLY = argv.includes('--try-shot-only');
const FULL_TIME_BEAT_ONLY = argv.includes('--full-time-beat-only');
const MATCH_INTRO_ONLY = argv.includes('--match-intro-only');
const SCRUMS_ONLY = argv.includes('--scrums-only');
const DEV_ONLY = argv.includes('--dev-settings-only');
const SQUAD_DIALOG_ONLY = argv.includes('--squad-dialog-only');
const GROUNDS_ONLY = argv.includes('--grounds-only');
const SIGN_BAR_ONLY = argv.includes('--recruit-sign-bar-only');
const SIGN_BUILD_ONLY = argv.includes('--sign-build-reload-only');
const GROUP = argv.includes('--group') ? argv[argv.indexOf('--group') + 1] : null;
if (argv.includes('--group') && !GROUPS[GROUP]) {
  console.error(`bad --group "${GROUP ?? ''}": want one of ${Object.keys(GROUPS).join(', ')}`);
  process.exit(2);
}
if (GROUP && (PROLOGUE_ONLY || ROGUELITE_ONLY || CARDS_ONLY || EVENTS_ONLY || CHALLENGES_ONLY || ASSIGNMENTS_ONLY || OPEN_CUP_ONLY || LEAGUE_ONLY || SALES_ONLY || DRILLS_ONLY || KIT_BAG_ONLY || SCOUTS_ONLY || MISSIONS_ONLY || SUPPORTERS_ONLY || SPONSORS_ONLY || SCREENS_ONLY || CONTROLS_ONLY || CALLS_ONLY || PLAYBOOK_ONLY || PLAYS_ONLY || SCRUMS_ONLY || DEV_ONLY || SQUAD_DIALOG_ONLY || SIGN_BAR_ONLY || SIGN_BUILD_ONLY || LAB_REPLAY_ONLY || MATCH_WEATHER_ONLY || TRY_SHOT_ONLY || GROUNDS_ONLY || FULL_TIME_BEAT_ONLY || MATCH_INTRO_ONLY)) {
  console.error('--group does not combine with a dedicated --*-only option');
  process.exit(2);
}
/** [name, run] pairs this invocation plays, in the full run's order. */
const plan = PROLOGUE_ONLY
  ? SECTIONS.filter(([n]) => n === 'runGrandFinalWeek')
  : ROGUELITE_ONLY
  ? SECTIONS.filter(([n]) => n === 'runRoguelite')
  : GROUNDS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runGrounds')
  : SQUAD_DIALOG_ONLY
  ? SECTIONS.filter(([n]) => n === 'runSquadDialog')
  : SIGN_BAR_ONLY
  ? SECTIONS.filter(([n]) => n === 'runRecruitSignBar')
  : SIGN_BUILD_ONLY
  ? SECTIONS.filter(([n]) => n === 'runSignBuildReload')
  : CARDS_ONLY
  ? SECTIONS.filter(([n]) => ['runCardWeek', 'runCardTray', 'runCardPlayReview'].includes(n))
  : EVENTS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runEventOpportunities')
  : CHALLENGES_ONLY
  ? SECTIONS.filter(([n]) => n === 'runIndividualChallenges')
  : ASSIGNMENTS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runPlayerAssignments')
  : OPEN_CUP_ONLY
  ? SECTIONS.filter(([n]) => n === 'runOpenCupEntry')
  : LEAGUE_ONLY
  ? SECTIONS.filter(([n]) => n === 'runLeagueSelection')
  : SALES_ONLY
  ? SECTIONS.filter(([n]) => n === 'runPlayerSales')
  : KIT_BAG_ONLY
  ? SECTIONS.filter(([n]) => n === 'runKitBag')
  : DRILLS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runDrills')
  : SCOUTS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runScouts')
  : MISSIONS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runMissions')
  : SUPPORTERS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runSupporters')
  : SPONSORS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runSponsorCards' || n === 'runSponsors')
  : CALLS_ONLY
  ? [['runCoachCalls', (b) => runCoachCalls(b, [[667, 375], [844, 390]])]]
  : LAB_REPLAY_ONLY
  ? SECTIONS.filter(([n]) => n === 'runLabReplay')
  : MATCH_WEATHER_ONLY
  ? SECTIONS.filter(([n]) => n === 'runMatchWeather')
  : TRY_SHOT_ONLY
  ? SECTIONS.filter(([n]) => n === 'runTryShot')
  : FULL_TIME_BEAT_ONLY
  ? SECTIONS.filter(([n]) => n === 'runFullTimeBeat')
  : MATCH_INTRO_ONLY
  ? SECTIONS.filter(([n]) => n === 'runMatchIntro')
  : SCRUMS_ONLY
  ? SECTIONS.filter(([n]) => n === 'runScrums' || n === 'runCornerScrumLab')
  : DEV_ONLY
    ? SECTIONS.filter(([n]) => n === 'runDevSettings' || n === 'runDevUnlock')
  : PLAYBOOK_ONLY
    ? SECTIONS.filter(([n]) => n === 'runPlaybook' || n === 'runStaffPlaybookCards')
    : PLAYS_ONLY
    ? SECTIONS.filter(([n]) => n === 'runMatchPlays')
    : CONTROLS_ONLY
    ? SECTIONS.filter(([n]) => n === 'runLabsControls')
    : SCREENS_ONLY
      ? SECTIONS.filter(([n]) => ['runWhatsNew', 'runTutorialWalk', 'runScreens', 'runDockTextSize', 'runLargeTextTargets', 'runLongNames'].includes(n))
      : GROUP
        ? SECTIONS.filter(([n]) => GROUPS[GROUP].includes(n))
        : SECTIONS;

// Every step logs one `ok ` or `FAIL` line: count them per section for the closing tally.
let okLines = 0, failLines = 0;
const counted = (fn) => (...a) => {
  if (typeof a[0] === 'string') { if (a[0].startsWith('ok ')) okLines++; else if (a[0].startsWith('FAIL')) failLines++; }
  return fn(...a);
};
console.log = counted(console.log.bind(console));

let failed = 0;
const tally = [];
try {
  if (!PROLOGUE_ONLY) await startServer();
  const browser = process.env.E2E_CHROMIUM_PATH
    ? await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH, args: ['--no-sandbox'] })
    : await webkit.launch(process.env.WEBKIT_PATH ? { executablePath: process.env.WEBKIT_PATH } : {});
  log(`sections${GROUP ? ` (--group ${GROUP})` : ''}: ${plan.map(([n]) => n).join(', ')}`);
  for (const [name, run] of plan) {
    const t0 = Date.now(), ok0 = okLines, fail0 = failLines;
    let f = await run(browser);
    // A section returns how many of its checks failed. Anything else (a section that forgot its
    // return gave undefined) would make `failed` NaN, which reads as none: every later section's
    // FAIL lines were dropped and the run exited 0. Count it as a failure of the harness instead.
    if (!Number.isInteger(f) || f < 0) {
      log(`FAIL section ${name} returned ${f}, not a count of failed checks`);
      f = 1;
    }
    failed += f;
    tally.push({ name, s: Math.round((Date.now() - t0) / 1000), ok: okLines - ok0, fail: failLines - fail0, failed: f });
    log(`section ${name}: ${tally.at(-1).s}s, ${tally.at(-1).ok} ok, ${tally.at(-1).fail} FAIL`);
  }
  await browser.close();
} catch (err) {
  console.error(err);
  failed++;
} finally {
  stopServer();
}
log(`\nsection times${GROUP ? ` (--group ${GROUP})` : ''}:`);
for (const t of tally) log(`  ${t.name.padEnd(20)} ${String(t.s).padStart(4)}s  ${String(t.ok).padStart(4)} ok  ${t.fail} FAIL`);
log(`checks: ${okLines} ok, ${failLines} FAIL, ${tally.length}/${plan.length} sections played`);
log(failed ? `\n${failed} failure(s)` : `\nall ${process.env.E2E_CHROMIUM_PATH ? 'Chromium fallback' : 'WebKit'} layout checks passed`);
process.exit(failed ? 1 : 0);
