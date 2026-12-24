import { gearDef, type GearId } from './data/gear';
import { applyTuning } from './match/league/tuning';
import { grantGear } from './systems/gear';
import { handOverSignedSponsorGear } from './systems/sponsors';
import Phaser from 'phaser';
import { preparePack } from './content';
import './ui/fonts';
import { BRAND } from './brand';
import { BootScene } from './scenes/BootScene';
import { GroundsScene } from './scenes/GroundsScene';
import { matchSimulationPending } from './systems/matchJobs';
import { warmInitialGroundsArt } from './art/grounds/initialArt';
import { MatchScene } from './scenes/MatchScene';
import { IndividualChallengeScene, bindIndividualChallengeGame } from './scenes/IndividualChallengeScene';
import { bus, type Events } from './core/events';
import { getState, loadState, setState, stateInstallation, type GameState } from './core/state';
import {
  captureSlot, classicSlots, enableAutosave, firstRunSlotSummaries, getActiveSlot, hasSave, loadCareer, save, setActiveSlot, slotHasLeagueData, writeSlot,
} from './core/save';
import { openRogueliteOpening } from './ui/screens/rogueliteOpening';
import { showLeagueLoading, showPlaytestRetry, showTitleFlow, type TitleChoice } from './ui/title';
import { setTitleArt } from './ui/titleArt';
import { mountTitleScene } from './scenes/titleScene';
import { EXPANSION_INTRO_HINT, showExpansionIntro } from './ui/expansionIntro';
import { expansionIntroLines, expansionIntroMood } from './ui/expansionCopy';
import { generateObjectives } from './systems/board';
import { advanceWeek, weekHeld } from './core/time';
import { advanceInProgress, advanceUntil, nextFrame } from './core/advance';
import { openEvents } from './ui/eventOpportunities';
import { openTrainingScreen } from './ui/screens/training';
import { openKitBagScreen } from './ui/screens/kitBag';
import { advanceFromClub, createHud } from './ui/hud';
import { createWeekStart } from './ui/weekStart';
import { initWeekSummary } from './ui/weekSummary';
import { initMatchArtAhead, warmMatchArt } from './scenes/matchArtAhead';
import { installBack, reloadApp } from './ui/back';
import { registerSaveAndQuit } from './ui/saveAndQuit';
import { createNav, TAB_HOLDS } from './ui/nav';
import { button, closeModal, closeScreen, dialogOpen } from './ui/dom';
import { showAssignmentRecovery } from './ui/assignmentRecovery';
import { initToasts } from './ui/toasts';
import { noticeSettled } from './systems/noticeSubjects';
import { getCurrentFixture, initLeague } from './systems/fixtures';
import { registerGameSystems } from './systems/registerGameSystems';
import { uiScreenLockReason } from './labs/screenOverride';
import { playersWithSpendablePoints } from './systems/training';
import { playerMatchPending } from './systems/matchday';
import { plantPending } from './systems/events';
import { pickBlocked, plantCard } from './systems/cardWeek';
import { initCardWeekPick, openCardPick } from './ui/cardWeek';
import { createCardWeekTray } from './ui/cardTray';
import { openCardHand } from './ui/screens/cardHand';
import { contractsEndingSoon, endingSoonLabel } from './systems/contracts';
import { initBoardUi, openStaffScreen, STAFF_SCREEN_TITLE } from './ui/screens/board';
import { FEATURES } from './config';
import { fmtMoney } from './ui/hud';
import { initMatchReport } from './ui/screens/matchReport';
import { setMatchSettingsOpener } from './ui/screens/matchOverlay';
import { openBuildScreen } from './ui/screens/build';
import { COACH_CALLS_TITLE, openCoachCallsScreen } from './ui/screens/coachCalls';
import { PLAYBOOK_TITLE, openPlaybookScreen } from './ui/screens/playbook';
import { clubLoopOn } from './systems/clubLoop';
import { SUPPORTERS_TITLE, openSupportersScreen, supportersStatus } from './ui/screens/supporters';
import { SPONSORS_TITLE, openSponsorsScreen, sponsorsStatus } from './ui/screens/sponsors';
import { initPlacementBar } from './ui/placementBar';
import { openKitDesigner, syncKitDesign } from './ui/screens/kit';
import { openSquadScreen } from './ui/screens/squad';
import { openLineupScreen, openPlanScreen, openPlaysScreen } from './ui/screens/lineup';
import { openRecruitScreen } from './ui/screens/recruit';
import { leagueChoiceRequired } from './systems/leagueSeasonView';
import { firstClubBackdrop, onFirstGroundsFrame } from './ui/firstClubBackdrop';
import { openLeagueSelection } from './ui/screens/leagueSelection';
import { openFixturesScreen, openLadderScreen } from './ui/screens/fixtures';
import { initSeasonEndFeedback, openHistoryScreen } from './ui/screens/history';
import { initMinorPremiershipCelebration } from './ui/seasonCelebration';
import { financeSummary, initFinanceLedger, openFinanceScreen } from './ui/screens/finance';
import { runwayWeeks } from './systems/runway';
import { openContractsScreen } from './ui/screens/contracts';
import { initNewsInbox, openInboxScreen } from './ui/inbox';
import { seasonDotLabel } from './ui/seasonStatus';
import { staffTileStatus } from './ui/boardGoals';
import { trackedMiniMissionView } from './ui/miniMission';
import { advanceUntilAsked, askBeforeAdvance, pendingDecisionCount, playWeekDue } from './ui/decisions';
import { initAudio, initAudioUi } from './fx/audio';
import { textSizeSync } from './ui/textSize';
import { wireHaptics } from './ui/haptics';
import { captureInstallPrompt, initPwa } from './fx/pwa';
import { initLandscapeGuard, sleepLoopIfPortrait } from './ui/orientation';
import { densityScaleConfig, trackDensity } from './world/density';
import { initFirstVisitHints, setTutorialScreens, startTutorial, whenTutorialDone, STEPS as TUTORIAL_STEPS } from './ui/tutorial';
import { afterGuidance } from './ui/whatsNew';
import { commitUndo, initUndo } from './systems/undo';
import { closeLoading, lazyOpener, screenDeps } from './ui/lazyScreen';
import { clearLiveMatch, readLiveMatch } from './systems/liveMatchRecord';
import { isLabHash } from './match/lab/controller';
import { COMMERCIAL_AVAILABLE, commercialEnabled } from './commercial/flags';
import { demoBlocked, initCommercial, recordFirstRun } from './commercial/demo';
import { followReunionNews } from './prologue/reunion';
import { introduceReunion } from './ui/prologue/reunion';
import { showFirstDay } from './ui/prologue/firstDay';
import { inFinalsTrial, openFinalsCareer, trialOver } from './prologue/finalsTrial';
import { initFinalsGuide, openTrialOver } from './ui/prologue/finalsGuide';
import { openPaywall } from './ui/screens/paywall';
import { announcePlaytest, applyPlaytestPreset, bootCareerNamespace, freshPlaytestLeagueStart, markPlaytestBuilt, setMatchSceneProbe } from './labs/devCareer';
import { currentCareerMode } from './labs/coordinateSwitch';
import { syncDevMarker } from './labs/marker';
import { devBootTarget, e2eHooksOn } from './labs/flags';
import { loadPlayerArt, loadPortraitArt } from './labs/playerArt';
import { reportHandledFailure, startAnalytics, startErrorReporting, track } from './analytics';
import { dockTab } from './analytics/events';
import { initGameAnalytics } from './analytics/gameEvents';
import { bootNativeMirror } from './core/storage/native';
import { isIosNative } from './core/storage/platform';
import { careerNamespace, setCareerNamespace } from './core/storage/local';
import { acquireSlotWriterSession, releaseAllSlotWriterLeases, releaseSlotWriterSession, slotWriterLocksSupported } from './core/storage/writerSession';

/** web, android or ios: vite.config.ts's define (src/platform.ts). Absent under vite-node. */
declare const __NRL_PLATFORM__: string | undefined;

// Phaser rendering conventions per ARCHITECTURE.md §7.
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  audio: { noAudio: true }, // The game's audio engine owns sound, including in dev.
  backgroundColor: BRAND.colors.app, // the page's navy (#622)
  pixelArt: true,
  roundPixels: true,
  // The game draws its own effects. The slim production build also leaves these
  // Phaser shaders out, while these options keep them disabled during development.
  disablePreFX: true,
  disablePostFX: true,
  // #18: the canvas fills the viewport (no letterboxing); scenes re-clamp
  // their cameras on the 'resize' event. #627: at the screen's pixel density
  // (world/density.ts), so zooms are whole device px, not whole CSS px.
  scale: densityScaleConfig(),
  scene: [BootScene, GroundsScene, MatchScene, IndividualChallengeScene],
};

const uiRoot = document.getElementById('ui-root') as HTMLElement;

// Upright on a phone the rotate card covers the game and the Phaser loop sleeps
// until the phone is turned sideways (src/ui/orientation.ts).
let game: Phaser.Game | null = null;
let portraitBlocked = false;

async function boot(): Promise<void> {
  // The iOS app (docs/specs/ios.md Phase 2): put back any save the web view lost from
  // its native copy, and mirror every write from here on, before anything reads a save.
  // Not awaited on the web or Android, where boot runs exactly as before.
  if (isIosNative()) await bootNativeMirror();
  // A release build (VITE_RELEASE) boots neither: the normal game boots instead.
  const devTool = devBootTarget(location.hash, isLabHash);
  // Basketball fork: `/#hooplab` opens the basketball match lab, in its own chunk.
  if (devBootTarget(location.hash, (h) => h === '#hooplab' || h.startsWith('#hooplab?')) === 'lab') {
    const { bootHoopLab } = await import('./match/hoops/lab/boot');
    bootHoopLab();
    return;
  }
  // Isolated visual rehearsal: boot before any career reads or autosave hooks.
  if (devTool === 'artlab') {
    const { bootArtLab } = await import('./labs/art/boot');
    bootArtLab();
    return;
  }
  // Start both artwork chunks together before the title draws its first player.
  const [playerArt] = await Promise.all([
    loadPlayerArt(location.search, devTool === 'lab'),
    devTool === 'lab' ? undefined : loadPortraitArt(location.search),
  ]);
  // BAK-207: `/#lab` opens the live match sim lab instead of the club game.
  // Its own chunk (#400): a player's first load never fetches it.
  if (devTool === 'lab') {
    const { bootLab } = await import('./match/lab/boot');
    bootLab(playerArt);
    return;
  }
  captureInstallPrompt();
  initLandscapeGuard({
    onBlock: () => {
      portraitBlocked = true;
      game?.loop.sleep();
    },
    onUnblock: () => {
      portraitBlocked = false;
      game?.loop.wake();
      // Turned back to landscape, the scale manager can refresh from the old
      // bounds while the rotation is still settling and then read the new bounds
      // as "no change", leaving the canvas at the portrait size with every tap
      // landing beside the camera (found by the playthrough's portrait step).
      // Refresh once the next frame has laid out.
      requestAnimationFrame(() => game?.scale.refresh());
    },
  });
  installBack();
  const holdClubNotices = initToasts(uiRoot, { advancing: advanceInProgress, settled: (about) => noticeSettled(getState(), about) });
  initUndo(); // a match starting ends the 5-second Undo (#370)
  initSeasonEndFeedback({onChooseLeague});
  initMinorPremiershipCelebration();
  initFinanceLedger();
  initNewsInbox();
  setTitleArt(mountTitleScene);
  warmMatchArt(); // the match ground painted in the art worker while the title is up (N10.5)
  // Developer settings' playtest career (#519): its keys under their own prefix
  // before any save is read, and straight into it, past the title.
  const playtest = bootCareerNamespace();
  // Until autosave takes over, discard pending title actions when navigating
  // away and re-read the career list if the browser restores the old page.
  const leaveTitle = (event: PageTransitionEvent) => { if (event.isTrusted) releaseAllSlotWriterLeases(); };
  const restoreTitle = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
  window.addEventListener('pagehide', leaveTitle);
  window.addEventListener('pageshow', restoreTitle);
  syncDevMarker();
  // #362: the careers already here before the first commercial run keep the full game.
  // A playtest career's slots are not those careers, so it records nothing.
  // A Classic career reads as an empty slot (#819), but the first-run record keeps what main records.
  if (commercialEnabled() && !playtest) recordFirstRun(firstRunSlotSummaries());
  if (playtest) {
    setActiveSlot(1);
    if (slotWriterLocksSupported()) {
      const lock = await acquireSlotWriterSession(1, careerNamespace());
      if (lock !== 'acquired' || !currentCareerMode()) {
        if (lock === 'acquired') releaseSlotWriterSession();
        showPlaytestRetry(uiRoot, lock === 'busy');
        return;
      }
    }
    // Its save gone (site data cleared), or only a Classic career there (#819, which reads
    // as empty and is overwritten by the new League career): build a League career.
    if (!hasSave(1) || (classicSlots().includes(1) && !slotHasLeagueData(1))) playtest.fresh = true;
  }
  const firstTitle = playtest ? null : showTitleFlow(uiRoot);
  const stopGroundsWarmup = firstTitle ? warmInitialGroundsArt() : undefined;
  // #1663: the title is up, so errors and handled failures from here (the title and slot
  // screens too) reach Error Tracking without waiting for a career, behind the same guard
  // as analytics. Curated events still wait for startAnalytics() below.
  void startErrorReporting();
  let choice: TitleChoice = firstTitle
    ? await firstTitle
    : (playtest?.fresh ? { mode: 'new', careerMode: 'league', ...freshPlaytestLeagueStart(captureSlot(1).raw) } : { mode: 'continue' });
  const playtestOpening = playtest?.fresh ? choice : undefined;
  // Rejection is not an empty career: stay at recovery instead of installing defaults.
  let freshGame = false;
  let loading: ReturnType<typeof showLeagueLoading>;
  for (;;) {
    loading = showLeagueLoading(uiRoot, choice.mode === 'new' ? 'new' : 'continue');
    // Let the status paint before reading the save or building the new career.
    if (!document.hidden) await nextFrame();
    if (choice.mode === 'finals') {
      // The launch demo's two club weeks (#1321): the same boot, on a save of their own.
      const club = COMMERCIAL_AVAILABLE ? await openFinalsCareer(choice.prologue) : undefined;
      if (club?.ok) { loadState(club.state); break; }
      loading.remove();
      releaseSlotWriterSession();
      setCareerNamespace(null);
      choice = await showTitleFlow(uiRoot, club?.message);
      continue;
    }
    const loaded = loadCareer();
    if ((choice.mode === 'continue' || playtest?.fresh) && loaded.status !== 'ok' && loaded.status !== 'empty') {
      loading.remove();
      releaseSlotWriterSession();
      choice = await showTitleFlow(uiRoot, loaded.message);
      continue;
    }
    if (choice.mode === 'continue' && loaded.status === 'ok') {
      if (loaded.state.pack === 'uk') {
        try { await preparePack('uk'); }
        catch {
          loading.remove();
          releaseSlotWriterSession();
          choice = await showTitleFlow(uiRoot, {
            retrySlot: getActiveSlot(),
            message: 'The UK league pack could not load. Reconnect to the internet, reload, then choose this career again.',
          });
          continue;
        }
      }
      // #1014: a gear sponsor signed before its item existed hands it over now, with a News line.
      const kitted = handOverSignedSponsorGear(loaded.state);
      loadState(kitted.state);
      for (const notice of kitted.notices) bus.emit('ui:notify', notice);
      break;
    }
    if (choice.mode !== 'new') {
      loading.remove();
      releaseSlotWriterSession();
      choice = await showTitleFlow(uiRoot);
      continue;
    }
    freshGame = !playtest;
    const clubName = choice.clubName ?? 'Cavehole Crushers';
    let failure: string | undefined;
    try {
      const seed = choice.seed ?? (Date.now() >>> 0);
      if (playtest) {
        // startLeagueCareer refuses the playtest namespace. Prepare the same League
        // career and write it through the prefixed store, which never touches a normal slot.
        const { prepareLeagueCareer } = await import('./systems/leagueCareerSetup');
        const state = await prepareLeagueCareer({ ...choice, clubName, seed, pinnedPlaytest: choice === playtestOpening });
        if (!writeSlot(choice.destination.slot, state, choice.destination.expectedOriginal)) {
          failure = 'The new League career could not be saved. Check your storage and try again.';
        } else {
          commitUndo();
          clearLiveMatch(choice.destination.slot);
          loadState(state);
        }
      } else {
        const { startLeagueCareer } = await import('./systems/leagueCareerSetup');
        const result = await startLeagueCareer({ ...choice, clubName, seed }, choice.destination);
        if (!result.ok) failure = result.message;
      }
    } catch {
      failure = 'The League career could not be opened. Check your storage and try again.';
    }
    if (!failure) break;
    loading.remove();
    releaseSlotWriterSession();
    choice = await showTitleFlow(uiRoot, failure);
  }
  loading.grounds();
  if (getState().league.clubs.length === 0) initLeague(getState(), choice.colors);
  if (playtest?.fresh) {
    // The preset through the game's own routes; a reload from here resumes it, not a new one.
    const problems = applyPlaytestPreset();
    if (problems.length) console.warn('nrl-sim: playtest preset', problems);
    save(getState());
    markPlaytestBuilt();
  }
  if (playtest) announcePlaytest();
  // #450: anonymous analytics, from here on (never before the title is done). Off without
  // a token and in dev, tests, the lab and Labs (the guard is read again here); the SDK
  // comes in its own chunk once the page is idle (usually already, from the title), and
  // any failure leaves the game as it was (src/analytics/index.ts).
  void startAnalytics();
  initGameAnalytics(getState(), freshGame);
  if (getState().prologue) followReunionNews();
  if (freshGame && !getState().competitions?.leagueCareer) {
    for (const [i, text] of expansionIntroLines(getState(), generateObjectives(getState())).slice(0, 2).entries()) {
      bus.emit('ui:notify', { text, kind: 'info', quiet: true, from: 'coach', ...expansionIntroMood(i) });
    }
    loading.remove();
    await showExpansionIntro();
  }
  // The demo gate's slot (#362), and the paywall at the demo's end (#364).
  if (commercialEnabled()) initCommercial(getActiveSlot(), () => {
    // The Local overlay owns its offer and keeps it behind both saved choices.
    if (!getState().prologue) openPaywall({ reason: 'demo' });
  });
  // The player's kit design (#79) feeds every kit drawn from here on.
  syncKitDesign(getState());
  bus.on('state:changed', (s) => syncKitDesign(s));
  // #371: the save's text size on <html>, on load and whenever Settings (or an import) changes it.
  const syncTextSize = textSizeSync();
  syncTextSize(getState().settings);
  bus.on('state:changed', (s) => syncTextSize(s.settings));
  wireHaptics(bus, getState().settings);
  window.removeEventListener('pagehide', leaveTitle);
  window.removeEventListener('pageshow', restoreTitle);
  enableAutosave();

  // Finish installing the career and its save handlers as one operation. Let
  // the new loading stage paint before Phaser, the dock and the league picker
  // start competing for the same frame. No controls are live during the gap.
  if (loading.element.isConnected && !document.hidden) await nextFrame();

  registerGameSystems();
  initMatchReport({ onReason: (screen) => nav.open(screen) }); // "Why did I lose?" (#368)
  initBoardUi();
  // The next fixture's match art, painted in a Worker during the week and uploaded in idle slices (N10.5).
  initMatchArtAhead({ textures: () => game?.textures ?? null, busy: () => game?.scene.isActive('Match') ?? false });

  stopGroundsWarmup?.();
  const g = new Phaser.Game(config);
  game = g;
  const holdFirstClubBackdrop = firstClubBackdrop(g, matchSimulationPending);
  bindIndividualChallengeGame(g);
  // The iPhone app's lock-screen match ticker (docs/specs/ios.md §3). The build folds the
  // test to false for the web and Android, so their bundles carry none of it.
  // A chunk that fails to load only loses the ticker; the game plays on.
  if (typeof __NRL_PLATFORM__ !== 'undefined' && __NRL_PLATFORM__ === 'ios') {
    import('./native/ios')
      .then((m) => m.startIosNative(g))
      .catch((err: unknown) => console.error('nrl-sim: the iPhone lock-screen ticker did not load', err));
  }
  trackDensity(g);
  setMatchSceneProbe(() => g.scene.isActive('Match')); // Developer settings waits for the match (#519)
  // `?e2e` exposes the game to the end-to-end playthrough (scripts/e2e-season.mjs),
  // which checks what the grounds actually draw and dumps the live state for the
  // save corpus (tests/fixtures/saves) before the first autosave. Nothing else reads these.
  // Never in a release build (VITE_RELEASE).
  if (e2eHooksOn(location.search)) {
    const w = window as unknown as {
      __nrlGame?: Phaser.Game; __nrlState?: () => GameState; __nrlTutorialText?: string[];
      __nrlShowCard?: (cardId: string) => boolean; __nrlNotify?: (n: Events['ui:notify']) => void;
      __nrlGrantGear?: (id: GearId) => void; __nrlTune?: (knobs: Record<string, number>) => void;
      __nrlShowCardWeek?: (cardId: string) => string | null;
    };
    w.__nrlGame = g;
    // Replays a recorded run on the tuning it was recorded under (the webkit playtest's seeded scenes).
    w.__nrlTune = knobs => { applyTuning(knobs); };
    w.__nrlState = () => getState();
    w.__nrlShowCard = plantPending;
    // Plant gear for the Kit bag journey until its rewards are wired (#1012).
    w.__nrlGrantGear = (id) => {
      const { state } = grantGear(getState(), id, gearDef(id).source);
      setState({ clubLoop: state.clubLoop });
    };
    // #846: put a card-week card first in the pick on show and open it; the refusal when it can't be.
    w.__nrlShowCardWeek = (cardId) => {
      const next = plantCard(getState(), cardId);
      if (typeof next === 'string') return next;
      setState({ cardWeek: next.cardWeek! });
      closeModal();
      openCardPick(next.cardWeek!.offers[0]?.grant);
      return null;
    };
    // scripts/e2e-webkit.mjs fires a burst of toasts at the lane (#339).
    w.__nrlNotify = (n) => bus.emit('ui:notify', n);
    // Every tutorial step's copy, for scripts/e2e-webkit.mjs's fit check (#208).
    w.__nrlTutorialText = TUTORIAL_STEPS.map((st) => st.text);
  }
  // Opened upright, the rotate card is already up but the game did not exist
  // when it first asked for a pause. Sleep once the loop has actually started
  // (#315). A later turn to portrait still sleeps from onBlock, above.
  sleepLoopIfPortrait(g, () => portraitBlocked);
  // #338: neither advance takes a pending card's default unasked.
  // #370: each first keeps whatever an open Undo would take back, so the decisions confirm is unchanged.
  const scheduleTickTask = (resume: () => void): void => { setTimeout(resume, 0); };
  const advanceOneWeek = (): void => {
    commitUndo();
    if (trialOver(getState())) { openTrialOver(); return; }
    askBeforeAdvance(1, () => advanceWeek(scheduleTickTask));
  };
  const hud = createHud({
    onChooseLeague,
    onAdvanceWeek: advanceOneWeek,
    // The older timing and soak probes can opt in during their own builds.
    ...(import.meta.env.VITE_E2E_ADVANCE_PROBE === '1' && e2eHooksOn(location.search) ? { onAdvanceUntil: (t: import('./core/advanceRules').AdvanceTarget) => {
      commitUndo();
      advanceUntilAsked(t, (target, acknowledged, risk) => advanceUntil(target, undefined, acknowledged, scheduleTickTask, risk));
    } } : {}),
    onMoney: () => nav.open('finance'),
    // A decision this week would default turns PLAY WEEK red (#1378, club-dock.md rule 2).
    decisionDue: playWeekDue,
    runwayWeeks,
  });
  // #368: the weekly summary, from the club as it stands now; its Play Week is the dock's.
  const weekSummary = initWeekSummary({
    onAdvance: () => advanceFromClub(advanceOneWeek, onChooseLeague), runwayWeeks, onPick: () => { openCardPick(); },
    onClubWeek: createWeekStart(hud.resources, hud.finishPayout, hold => holdClubNotices('receipt', hold)),
    onClubWeekDeferred: hud.syncDeferredPayout,
    holdClubNotices: hold => holdClubNotices('settlement', hold),
  });
  // #846: the card week's pick opens by itself behind the summary and any decision. Other careers have none.
  initCardWeekPick(weekSummary.pending);

  // Grounds → Match handoff: for the classic engine state/ladder are already
  // applied by the matchday tick hook before this fires and the Match scene is
  // pure playback; a live match (coach calls #73) holds the week and its result
  // comes back with 'match:finished'. The scene's own Back-to-Club button
  // returns to Grounds at full-time.
  bus.on('match:started', ({ fixture, home, away, live, reunion }) => {
    // Screens stay usable alongside the HUD (Advance Week is reachable with one
    // open), so clear any screen/dialog before the match takes over the view.
    closeScreen();
    closeModal();
    g.scene.stop('IndividualChallenge');
    const play = () => {
      g.scene.stop('Grounds');
      g.scene.start('Match', { home, away, fixture, live, intro: !reunion, ...(playerArt ? { playerArt } : {}) });
    };
    if (reunion) {
      holdClubNotices('prologue', true);
      introduceReunion(reunion, play, () => holdClubNotices('prologue', false));
    } else play();
  });

  initPlacementBar(); // build/move instructions + Cancel (#78)

  // The dock (#1377, docs/specs/club-dock.md): SQUAD · TRAINING · MATCHDAY · SEASON · CLUB.
  // Each tab registers under its first segment's key and holds the rest; CLUB is the tile
  // sheet (internal id 'office'; 'club' is the grounds). Guide, Settings and Save & quit
  // are the ⚙ menu, top right.
  initAudio();
  const openSettings = initAudioUi();
  setMatchSettingsOpener(openSettings); // the pause sheet's Settings
  const nav = createNav({
    tray: createCardWeekTray(),
    onTabView: (id) => {
      const tab = dockTab(id);
      if (tab) track('tab_viewed', { tab });
    },
  }, nav => {
    nav.registerScreen('squad', 'Squad', () => openSquadScreen(), { holds: [...TAB_HOLDS.squad], showPoints: true,
      badgeLabel: n => `${n} player${n === 1 ? '' : 's'} with stat points to spend`,
    });
    // TRAINING ▸ Drills opens in every mode (the weekly focus, then the drills with the club loop on).
    nav.registerScreen('training', 'Training', () => { openTrainingScreen(); }, { holds: [...TAB_HOLDS.training] });
    // MATCHDAY ▸ Lineup · Game plan · Plays; Coach calls and the Playbook sit behind their links.
    nav.registerScreen('lineup', 'Matchday', () => openLineupScreen(), { holds: [...TAB_HOLDS.lineup] }); // the coach's nine (#69)
    // SEASON ▸ Events · Fixtures · Ladder · History; Missions under Events.
    nav.registerScreen('events', 'Season', () => { openEvents(); }, { holds: [...TAB_HOLDS.events] });
    if (getState().cardWeek) {
      // Portrait stays blocked on a touch phone (#690): the Club hub is not reachable upright, only the
      // pick (when one is waiting) and the hand, from this one shortcut.
      const portraitCards = button('Cards', () => {
        if (dialogOpen() || weekHeld() || advanceInProgress() || g.scene.isActive('Match')) return;
        if (getState().cardWeek?.offers.length && !pickBlocked(getState())) openCardPick();
        else openCardHand();
      }, { class: 'nrl-btn-outline' });
      portraitCards.setAttribute('data-portrait-cards', '');
      document.querySelector('.nrl-rotate-card')?.append(portraitCards);
    }
    nav.registerScreen('recruit', 'Recruit', () => openRecruitScreen(), { hidden: true });
    nav.registerScreen('drills', 'Drills', () => { openTrainingScreen(); }, { hidden: true });
    nav.registerScreen('kitbag', 'Kit bag', () => { if (!openKitBagScreen()) openTrainingScreen(); }, { hidden: true });
    nav.registerScreen('plan', 'Game plan', () => { openPlanScreen(); }, { hidden: true });
    nav.registerScreen('plays', 'Plays', () => { openPlaysScreen(); }, { hidden: true });
    nav.registerScreen('missions', 'Missions', () => { openEvents(); }, { hidden: true });
    nav.registerScreen('fixtures', 'Fixtures', () => openFixturesScreen({onChooseLeague}), { hidden: true });
    nav.registerScreen('ladder', 'Ladder', () => openLadderScreen({onChooseLeague}), { hidden: true });
    nav.registerScreen('history', 'History', () => openHistoryScreen(), { hidden: true });
    // CLUB's tiles: Build first, then the business (club-dock.md).
    nav.registerScreen('build', 'Build', () => openBuildScreen(), {
      more: true,
      status: () => {
        const n = getState().facilities.length;
        return { text: n === 0 ? 'Nothing built yet' : `${n} on the grounds` };
      },
    });
    // CLUB ▸ Sponsors (#1023): sign spaces, sit-downs and the eight named sponsors, club loop careers only.
    nav.registerScreen('sponsors', SPONSORS_TITLE, () => { openSponsorsScreen(); }, {
      more: true,
      shown: () => clubLoopOn(getState()),
      status: () => ({ text: sponsorsStatus(getState()) }),
    });
    // CLUB ▸ Supporters (#987): the count, milestones, Snags and outreach days, club loop careers only.
    nav.registerScreen('supporters', SUPPORTERS_TITLE, () => { openSupportersScreen(); }, {
      more: true,
      shown: () => clubLoopOn(getState()),
      status: () => ({ text: supportersStatus(getState()) }),
    });
    nav.registerScreen('finance', 'Finance', () => openFinanceScreen(), {
      more: true,
      status: () => {
        const net = Math.round(financeSummary(getState()).netWeekly);
        return { text: `${net >= 0 ? '+' : '−'}${fmtMoney(Math.abs(net))} / week`, attn: net < 0 };
      },
    });
    nav.registerScreen('staff', STAFF_SCREEN_TITLE, () => openStaffScreen(), {
      more: true,
      locked: () => uiScreenLockReason(getState(), 'staff'),
      // The worst board goal ("Top 4 · at risk"), from the goals block (#1379, club-dock.md rule 3).
      status: () => staffTileStatus(getState()),
    });
    nav.registerScreen('contracts', 'Contracts', () => openContractsScreen(), { more: true }); // also from Finance's VIEW ▸
    // Kit designer (#79), behind the cosmetic-kits flag.
    if (FEATURES.cosmeticKits) nav.registerScreen('kit', 'Kit & colours', () => openKitDesigner(), { more: true, status: () => ({ text: 'Home / away' }) });
    // The ✉ inbox beside ⚙ (#1378): News, with the decisions waiting on top. No tile.
    nav.registerScreen('news', 'News', () => openInboxScreen(), { inbox: true });
    // Every coach call and what unlocks it (the Coach's Office): MATCHDAY ▸ Game plan's Coach calls ▸.
    nav.registerScreen('calls', COACH_CALLS_TITLE, () => openCoachCallsScreen(), { hidden: true });
    // Set plays (#326): your attack coach's plays to buy, MATCHDAY ▸ Plays' Playbook ▸.
    nav.registerScreen('playbook', PLAYBOOK_TITLE, () => openPlaybookScreen(), { hidden: true });
    // The Guide (#188); Replay tutorial is in its footer. Its own chunk (#400), fetched on the first open.
    let guideAttempts = 0;
    const loadGuide = (): Promise<typeof import('./ui/guide/guide')> => {
      if (guideAttempts++ > 0) {
        // WebKit caches a failed module import for this document. Vite's preload
        // link names the hashed chunk. Retry only that sibling on a fresh URL.
        const dir = import.meta.url.slice(0, import.meta.url.lastIndexOf('/') + 1);
        const links = document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]');
        const chunk = Array.from(links).find(({ href }) =>
          href.startsWith(dir) && /^guide-[\w-]+\.js$/.test(href.slice(dir.length)));
        if (chunk) return import(/* @vite-ignore */ `${chunk.href}?retry=${guideAttempts}`);
      }
      return import('./ui/guide/guide');
    };
    const openGuide = lazyOpener(
      loadGuide,
      (m) => void m.openGuideScreen(),
      screenDeps('Guide', { key: 'help', class: 'nrl-guide-modal', generation: () => nav.generation() }),
      () => {
        closeLoading('help');
        bus.emit('ui:notify', { text: "Couldn't load the Guide. Check the connection and try again.", kind: 'danger' });
      },
    );
    // The ⚙ menu, top right (#1377).
    nav.registerScreen('help', 'Guide', () => void openGuide(), { gear: true });
    nav.registerScreen('settings', 'Settings', openSettings, { gear: true });
    registerSaveAndQuit(nav);
  });
  // The ✉ pill: the decisions waiting (#1378). Unread news alone shows no badge.
  const refreshNewsBadge = (): void => nav.setBadge('news', pendingDecisionCount(getState()));
  bus.on('ui:openScreen', ({ id }) => nav.open(id));

  // Squad's number counts players ready to spend points. The red dot flags expiring contracts (#369).
  const refreshSquadBadges = (): void => {
    const state = getState();
    const n = contractsEndingSoon(state).length;
    nav.setBadge('squad', playersWithSpendablePoints(state).length);
    nav.setDot('squad', n > 0, endingSoonLabel(n));
  };
  // SEASON's dot (#1378): an event or mission on offer, a mini mission on the go, or finals on.
  const refreshSeasonDot = (): void => {
    const state = getState();
    const label = seasonDotLabel(state, !!trackedMiniMissionView(state));
    nav.setDot('events', label !== null, label ?? undefined);
  };
  // As with the HUD, read the latest snapshot once per painted frame during
  // fast-forward. The final synchronous notification also cancels a pending draw.
  let badgeFrame: number | undefined;
  const refreshBadges = (): void => {
    badgeFrame = undefined;
    refreshNewsBadge();
    refreshSquadBadges();
    refreshSeasonDot();
  };
  bus.on('state:changed', () => {
    if (advanceInProgress()) {
      badgeFrame ??= requestAnimationFrame(refreshBadges);
    } else {
      if (badgeFrame !== undefined) cancelAnimationFrame(badgeFrame);
      refreshBadges();
    }
  });
  refreshBadges();

  if (COMMERCIAL_AVAILABLE && inFinalsTrial()) initFinalsGuide(id => nav.open(id));
  setTutorialScreens((id) => nav.open(id)); // each step opens its own screen (#337)
  if (!getState().competitions?.leagueCareer) startTutorial();
  initFirstVisitHints(); // a line atop Lineup, News, Finance and Contracts the first time each opens (#370)
  // Register the offline cache immediately. On the free first day Mick's
  // tutorial only begins after unlock, so hold the install hint until then.
  let firstDayHint: (() => void) | undefined;
  initPwa({ holdIosHint: show => {
    if (inFinalsTrial()) return; // The club to install the game for comes after the finals.
    if (getState().prologue && demoBlocked()) firstDayHint = show;
    else whenTutorialDone(show);
  } });

  // A live match in progress when the app was closed (#73): the save is from the
  // week before it, so advancing again rebuilds the same match, which picks up
  // the record and plays on from where it was, calls and all.
  const pending = readLiveMatch();
  const fixture = getCurrentFixture(getState(), getState().clubId);
  // Identity is deliberately checked by matchday after the week-start path can
  // rebuild the fixture. Do not discard an incompatible sidecar during boot.
  // Hand off immediately to an interactive dialog. An ordinary Continue
  // keeps the loader over the empty dock until the first grounds render.
  if (trialOver(getState())) { loading.remove(); openTrialOver(); return; }
  if (getState().sacked) { loading.remove(); return; }
  if (leagueChoiceRequired(getState())) {
    loading.remove();
    onChooseLeague();
    return;
  }
  if (pending && fixture && !fixture.result && pending.season === getState().season
    && pending.week === getState().week && pending.round === fixture.round
    && pending.homeId === fixture.homeId && pending.awayId === fixture.awayId) {
    loading.remove();
    const recover = showAssignmentRecovery(reloadApp);
    // Resuming skips league guidance, so arm the release notes for after this match.
    if (getState().competitions?.leagueCareer) {
      const off = bus.on('match:finished', () => { off(); afterGuidance(); });
    }
    const resume = (): void => void setTimeout(recover ?? advanceWeek, 0);
    if (g.isBooted) resume();
    else g.events.once(Phaser.Core.Events.READY, resume);
  } else {
    if (pending) clearLiveMatch();
    onFirstGroundsFrame(g, loading.remove);
    if (getState().competitions?.leagueCareer) void startLeagueGuidance();
  }

  function onChooseLeague(invitationLeagueId?: string): HTMLElement {
    const state = getState();
    if (trialOver(state)) { openTrialOver(); return uiRoot; }
    if (state.sacked || weekHeld() || playerMatchPending() || !leagueChoiceRequired(state)) return uiRoot;
    if (state.roguelite && !state.roguelite.opening.confirmed) return openRogueliteOpening(onChooseLeague);
    // The chooser and its contracts warning both cover the animated grounds.
    return openLeagueSelection({
      invitationLeagueId,
      onOpen: holdFirstClubBackdrop,
      onConfirmed: () => { void startLeagueGuidance(); },
    });
  }

  async function startLeagueGuidance(): Promise<void> {
    const state = getState();
    if (state.sacked || weekHeld() || playerMatchPending() || leagueChoiceRequired(state)) return;
    if (COMMERCIAL_AVAILABLE && state.prologue && demoBlocked(state)) {
      const release = holdFirstClubBackdrop();
      holdClubNotices('prologue', true);
      try { await showFirstDay(); } finally { release(); holdClubNotices('prologue', false); }
      if (getState().prologue?.runId === state.prologue.runId && !demoBlocked()) {
        startTutorial();
        if (firstDayHint) whenTutorialDone(firstDayHint);
        firstDayHint = undefined;
      }
      return;
    }
    const installation = stateInstallation();
    // The hint is what gates it, including Continue of a career that has not seen it yet.
    if (!state.prologue && state.season === 1 && !state.settings.hintsSeen?.includes(EXPANSION_INTRO_HINT)) {
      for (const [i, text] of expansionIntroLines(state, state.objectives).entries())
        bus.emit('ui:notify', { text, kind: 'info', quiet: true, from: 'coach', ...expansionIntroMood(i) });
      const release = holdFirstClubBackdrop();
      try { await showExpansionIntro(); } finally { release(); }
    }
    if (stateInstallation() === installation && !getState().sacked && !weekHeld()) startTutorial();
  }
}

void boot().catch((err: unknown) => {
  uiRoot.querySelector('[data-nrl-league-loading]')?.remove();
  // #1663: the game did not start. A fixed code only, behind the analytics guard; the
  // rejection still goes on as before (the unhandled-error report, the console).
  try {
    void startErrorReporting();
    reportHandledFailure('startup', 'failed');
  } catch { /* Reporting never adds a second failure. */ }
  throw err;
});
