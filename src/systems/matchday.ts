import { settleOldBoysDay } from './oldBoysDay';
import { samePreparation } from '../data/roguelitePreparations';
import { recordCard, withLastMatch } from './cardWeek';
import { cardFor } from '../data/rogueliteDeck';
import { sponsorMatchFacts } from './rogueliteSponsors';
import { CARD_SPONSOR } from '../data/cards';
import { applyMatchWeeklyFatigue } from './weeklyFatigue';
import { applySheetBoosters, coachsOfficeLevel, playerMatchSheet } from './playerMatchSheet';
import { leagueFixtureView } from './leagueSeasonView';
import { freezeMatchEffects, matchIncomePatch, commitMatchState, reconcileMatchEffects } from './matchIncome';
// Orchestrator-owned: the PLAYER's match of the round (rival-vs-rival matches
// are handled by fixtures.ts's own hook). The match is played on the live sim
// (BAK-207): the week holds at kick-off, 'match:started' hands the Match scene
// the seed, and the result — what the player watched and called — lands with
// the rest of the week at 'match:finished'. Fast-forward plays it headless.
import { firstReunion, type Reunion } from '../prologue/reunion';
import { finalsStage, inFinalsTrial } from '../prologue/finalsTrial';
import { isChampionsSeries } from '../data/championsSeries';
import { spendsPointsMyself, applyMatchXp, xpBonusFacilities } from './training';
import { DEFAULT_TACTICS } from '../match/league/presets';
import type { RivalPlanContext } from '../match/league/ai';
import { bus, type LiveMatchData } from '../core/events';
import { getState, setState, type Fixture, type GameState, type RivalClub } from '../core/state';
import { miniMissionKickoff, type MiniMissionMatch } from './miniMissions/facts';
import { firstLessonUses, lessonFixture } from './miniMissions/evidence';
import { recordLeagueLessonUses, recordLeagueMatchGear, recordLeagueMiniMissionMatch, registerTickHook, weekHeld, TICK_ORDER, type WeekRelease } from '../core/time';
import { belongsToFixture, liveMatchSameRules, openLiveMatchWriter, readLiveMatch, type LiveMatchRecord } from './liveMatchRecord';
import { matchEngineIdentity } from './matchEngineIdentity';
import { NINES } from '../match/league/rules';
import { FORFEIT_SCORE, SEASON_ROUNDS, difficultyMultipliers } from '../config';
import { recordAcademyStart } from './academyClub';
import { applyResult, getCurrentFixture, isFinalsRound, PLAYER_ID } from './fixtures';
import type { MatchInjury, MatchResult, TeamSheet } from '../sim/events';
import { makeRng } from '../utils/rng';
import { runMatch } from '../match/league/match';
import { rivalEdge } from '../match/league/spread';
import { canUseWorker, MatchFallbackError, playMatchFallback, playMatchesInWorker } from './matchJobs';
import { aiCoachSides, unlockedCalls } from '../match/league/calls';
import { hasStaff } from './staff';
import { applyMatchStats, emptyTally, foldEvents, recordMatchAward } from './stats';
import { matchActors } from '../sim/matchActors';
import { injureRivalPlayers } from './rivals';
import { playerRivalContext, rivalSheet } from './rivalRound';
import { grantClubGear, readLeagueMatchGear, wornGear } from './gear';
import { longInjuryIn } from './missionOffers';
import { awayPlayerIds } from './playerAssignments';
import { curfewOmitted, lineupAbsences } from './playerAvailability';
import { autoPick, describeFills, resolveLineup } from './lineup';
import { calendarFixtureContext, calendarGoldenPoint, calendarKnockout, finaliseCalendarFixture, hasStructuralCalendar, sameFixtureIdentity } from './competitionCalendar';

/**
 * Who changes plan at the breaks. The rival always. The player's side too when
 * an Assistant Coach is hired and the match is fast-forwarded (N14). A watched
 * match, and Skip from it, stay on the plan the player set.
 */
export function breakRuleSidesFor(
  state: Pick<GameState, 'staff'>,
  rivalSide: 'home' | 'away',
  fastForward: boolean,
): ('home' | 'away')[] {
  const sides: ('home' | 'away')[] = [rivalSide];
  if (fastForward && hasStaff(state, 'assistantCoach')) sides.push(rivalSide === 'home' ? 'away' : 'home');
  return sides;
}

/**
 * The live match the player left with Save & exit (or is watching). The week
 * is already held; resuming re-emits match:started and does not hold again.
 */
interface ParkedMatch {
  release: WeekRelease;
  fixture: Fixture;
  home: TeamSheet;
  away: TeamSheet;
  live: LiveMatchData;
  record: LiveMatchRecord;
  writer: ReturnType<typeof openLiveMatchWriter>;
  restartExplained: boolean;
}
let parked: ParkedMatch | null = null;

function emitMatchStarted({ fixture, home, away, live, release }: ParkedMatch, reunion?: Reunion): void {
  bus.emit('match:started', { fixture, home, away, live, ...(reunion ? { reunion } : {}), weekStartLadder: release.weekStartLadder });
}

/**
 * True while this week's live match is still on: the club's Advance Week resumes it.
 * The in-memory match is enough. A missing or corrupt record must not hide Resume
 * and leave the held week with nothing that will release it.
 */
export function playerMatchPending(): boolean {
  return parked !== null && parked.writer.current() && weekHeld() && parked.release.current();
}

/** Said once per incompatible fixture, through the existing match toast lane. */
export const MATCH_RESTARTED_TEXT = 'An update requires this match to restart from kick-off. Your career is safe. Progress in this fixture, including coach calls and plan changes, has been reset; this can lose nearly the whole watched match.';

function explainRestart(): void {
  bus.emit('ui:notify', { text: MATCH_RESTARTED_TEXT, kind: 'info', match: true, ms: 16000 });
}

/** BIFF is on the ordinary odds, except that the launch demo's semi takes the first real opening (#1321). */
const freshScuffles = (state: GameState): NonNullable<LiveMatchData['scuffles']> =>
  ({ mode: inFinalsTrial() && finalsStage(state)?.at === 'semi' ? 'certain' : 'occasional' });

/**
 * Back at the club with the match still on: start the Match scene again from
 * the record. The week stays held (one hold, from kick-off), so the result
 * still lands once, at full time. Returns false when there is nothing to resume.
 * An incompatible record starts again at kick-off.
 */
export function resumePlayerMatch(): boolean {
  if (!parked || !playerMatchPending()) return false;
  const rec = readLiveMatch();
  const live = parked.live;
  // Prefer the stored record (a kill, or a write newer than this page). A missing
  // or other match's record keeps the calls and tick already on the parked match.
  if (rec && rec.season === parked.record.season && rec.week === parked.record.week
    && rec.round === parked.fixture.round && rec.homeId === parked.fixture.homeId
    && rec.awayId === parked.fixture.awayId && rec.seed === live.seed
    && rec.competitionId === parked.record.competitionId && rec.fixtureId === parked.record.fixtureId && rec.slot === parked.record.slot) {
    if (!liveMatchSameRules(rec) || rec.engineId !== parked.record.engineId) {
      live.calls = [];
      live.plans = [];
      delete live.controls;
      // A restart replays the match from kick-off: forget the old scuffle result on both copies.
      live.scuffles = parked.record.scuffles = freshScuffles(getState());
      delete live.resumeAt;
      delete live.playbackSpeed;
      const restarted = { ...parked.record, calls: [], plans: [], tick: 0 };
      delete restarted.controls;
      delete restarted.playbackSpeed;
      // The held week and its sheets/options already exist; no week hook reruns.
      Object.assign(parked.record, restarted);
      delete parked.record.controls;
      delete parked.record.playbackSpeed;
      parked.writer.write(restarted);
      if (!parked.restartExplained) explainRestart();
      parked.restartExplained = true;
    } else {
      live.calls = [...rec.calls];
      live.plans = rec.plans ? [...rec.plans] : [];
      if (rec.scuffles) live.scuffles = parked.record.scuffles = rec.scuffles;
      else { delete live.scuffles; delete parked.record.scuffles; }
      if (rec.controls?.length) live.controls = [...rec.controls];
      else delete live.controls;
      if (rec.tick > 0) live.resumeAt = rec.tick;
      else delete live.resumeAt;
      if (rec.playbackSpeed !== undefined) live.playbackSpeed = rec.playbackSpeed;
      else delete live.playbackSpeed;
    }
  }
  emitMatchStarted(parked);
  return true;
}

/**
 * Apply sim-emitted injuries onto the player squad (by id, then name) and
 * return the toast lines to announce. Only the player's own side is applied —
 * rivals have no GameState Player rows. The caller emits the toasts so they can
 * be held until playback reaches full-time (same no-spoiler rule as the result).
 * Does not touch forfeit / bankruptcy flows.
 */
function applyMatchInjuries(injuries: readonly MatchInjury[], sheet: TeamSheet): string[] {
  const own = injuries.filter((inj) => inj.teamId === PLAYER_ID);
  if (own.length === 0) return [];
  const state = getState();
  let squad = state.squad;
  const toasts: string[] = [];
  const actor = matchActors(sheet);
  for (const inj of own) {
    const id = actor({ teamId: inj.teamId, ...(inj.playerId === undefined ? {} : { playerId: inj.playerId }), player: inj.playerName })?.id;
    const idx = squad.findIndex(p => p.id === id);
    if (idx < 0) continue;
    const cur = squad[idx]!;
    const worn = wornGear(state, cur.id);
    const helmet = worn?.wornIn && worn.item.id === 'nogginBucket' ? worn.item : null;
    const shortened = helmet ? Math.max(1, inj.weeks - 1) : inj.weeks;
    const weeks = Math.max(cur.injuredWeeks, shortened);
    if (weeks === cur.injuredWeeks) continue;
    squad = squad.map((p, i) => (i === idx ? { ...p, injuredWeeks: weeks } : p));
    toasts.push(helmet && shortened < inj.weeks
      ? `${helmet.name} took the worst of it. ${cur.name} is out ${weeks} ${weeks === 1 ? 'week' : 'weeks'} instead of ${inj.weeks}.`
      : `${cur.name} injured — out ${weeks}w`);
  }
  if (squad !== state.squad) {
    const injured = { ...state, squad };
    const next = longInjuryIn(state, injured) ? grantClubGear(injured, 'moonBoot') : injured;
    setState({ squad, clubLoop: next.clubLoop });
  }
  return toasts;
}

/**
 * The sheet a rival plays the player's club with. Rivals with a squad (#74) field
 * their own players through the same sheet builder as the player's club: their coach
 * auto-picks his nine by slot with the same positional fit (#69), so both sides pay
 * for a man out of position. Too few fit players (or an old rival with none) falls
 * back to the strength-based sheet. Player-match callers and previews pass the same
 * habit context; omitted context retains rival-v-rival styles. The difficulty
 * edge is applied after the rating spread (N12.2, `rivalEdge`).
 */
export function rivalMatchSheet(rival: RivalClub, context?: RivalPlanContext): TeamSheet {
  return rivalSheet(rival, context);
}

/** Fit (non-injured) squad size. */
export function fitSquadCount(squad: readonly { injuredWeeks: number; suspendedWeeks?: number }[]): number {
  return squad.filter((p) => p.injuredWeeks <= 0 && (p.suspendedWeeks ?? 0) <= 0).length;
}

/**
 * Forfeit result when the player has no fit players at all.
 * Opponent is awarded FORFEIT_SCORE; player scores 0.
 */
export function forfeitResult(
  fixture: { homeId: string; awayId: string },
  playerId: string = PLAYER_ID,
): { homeScore: number; awayScore: number } {
  const playerHome = fixture.homeId === playerId;
  return playerHome
    ? { homeScore: 0, awayScore: FORFEIT_SCORE }
    : { homeScore: FORFEIT_SCORE, awayScore: 0 };
}

/** The best Coach's Office built (0 = none): it unlocks the coach's calls (N9.6). */
export { coachsOfficeLevel } from './playerMatchSheet';

export function roundLabel(round: number): string {
  if (round <= 0) return `Pre-season trial ${round + 2}`;
  if (round === SEASON_ROUNDS + 1) return 'Qualifying Final';
  if (round === SEASON_ROUNDS + 2) return 'Semi Final';
  if (round === SEASON_ROUNDS + 3) return 'Grand Final';
  return `Round ${round}`;
}

/** Saved stage/date label for League notices; legacy and DEV labels stay unchanged. */
function fixtureNoticeLabel(state: GameState, fixture: Fixture): string {
  const context = state.competitions?.leagueCareer ? calendarFixtureContext(state, fixture) : null;
  if (!context) return roundLabel(fixture.round);
  const view = leagueFixtureView(context.instance, context.fixture);
  return `${view.dateLabel} · ${view.stageLabel}`;
}

/**
 * Apply the player's match result: ladder, player stats, injuries (ours and the
 * rival's). Returns the toast to show when the player sees the final score.
 */
function applyPlayerResult(fixture: Fixture, home: TeamSheet, away: TeamSheet, sim: MatchResult, missionMatch: MiniMissionMatch | undefined, presentation = false): () => void {
  // Finals draws still stamp as-is; knockoutWinner favours home (higher seed).
  const ownSheet = fixture.homeId === PLAYER_ID ? home : away;
  const playedIds = (ownSheet.roster ?? []).flatMap((r) => (r.id ? [r.id] : []));
  const before = getState();
  const accepted = fixture.competitionId
    ? before.competitions?.instances.find(i => i.id === fixture.competitionId)?.fixtures.find(f => f.id === fixture.id)?.result
    : before.league.fixtures.find(f => sameFixtureIdentity(f, fixture))?.result;
  if (accepted) { commitMatchState(reconcileMatchEffects(before)); return () => {}; }
  const structural = hasStructuralCalendar(before);
  const knockout = structural ? calendarKnockout(before, fixture) : isFinalsRound(fixture.round);
  const context = structural ? calendarFixtureContext(before, fixture) : undefined;
  // Players cannot change clubs during a live interval. The frozen nine decides who started.
  const youngStarters = before.cardWeek?.sponsorDeal?.cardId === 'youngGuns'
    ? before.squad.filter(p => p.age <= CARD_SPONSOR.youngGuns.maxAge && playedIds.includes(p.id)).length : undefined;
  const applied = applyResult(before, fixture, {
    homeScore: sim.homeScore,
    awayScore: sim.awayScore,
  }, youngStarters, sponsorMatchFacts(before, fixture, ownSheet, sim));
  if (applied === before) return () => {};
  if (missionMatch) {
    const id = ownSheet.mission?.coverId;
    const cover = id && ownSheet.roster?.find(p => p.id === id);
    if (id && cover) {
      const {tries,tackles,lineBreaks} = foldEvents(sim.events, ownSheet).get(id) ?? emptyTally();
      missionMatch = {...missionMatch,replacement:{id,name:cover.name,tries,tackles,lineBreaks}};
    }
    recordLeagueMiniMissionMatch(applied, missionMatch);
  }
  if (ownSheet.mission) recordLeagueLessonUses(applied, firstLessonUses(applied, fixture, ownSheet, ownSheet === home ? away : home, sim.missionEvidence));
  if (context?.instance.definition.format.kind === 'league') {
    const gear = readLeagueMatchGear(before, ownSheet, sim.events, fixture.homeId === before.clubId && !context.fixture.neutral);
    if (gear.bootDeal || gear.whiteBoots) recordLeagueMatchGear(fixture, gear);
  }
  const withAcademy = recordAcademyStart(before, applied, fixture, playedIds);
  const squad = applyMatchStats(before.squad, sim.events, ownSheet, before.season);
  const seriesDecider = isChampionsSeries(context?.instance) && fixture.round === 3;
  // The first actual result carries the receipt through the normal interval
  // checkpoint. A rollback, walkover or forfeit doesn't spend the reunion.
  const reunion = firstReunion(before, fixture);
  const withGrant = settleOldBoysDay(withAcademy, fixture, playedIds);
  commitMatchState(withGrant, {
    ...(reunion ? { prologue: { ...before.prologue!, reunion: reunion.id } } : {}),
    ...(withAcademy.roguelite !== before.roguelite ? { roguelite: withAcademy.roguelite! } : {}),
    ...((structural ? context?.instance.definition.stages.find(s => s.id === fixture.stageId)?.kind === 'league' : fixture.round > 0) ? { recentPlans: [{ ...(ownSheet.tactics ?? DEFAULT_TACTICS) }, ...getState().recentPlans].slice(0, 3) } : {}),
    squad: seriesDecider ? squad : applyMatchXp(squad,
      ownSheet, sim, fixture.homeId, fixture.awayId, xpBonusFacilities(before), before.training.focus, spendsPointsMyself(before), ownSheet === home ? away : home),
  });
  if (withGrant.money !== withAcademy.money) bus.emit('money:changed', {
    delta: withGrant.money - withAcademy.money, reason: 'Old Boys’ Day wage grant', booked: true, balance: withGrant.money,
    stamp: { season: before.season, week: before.week },
  });
  if (getState().cardWeek) {
    const used = new Set(sim.benchPlayed);
    const interchange = (ownSheet.bench ?? []).flatMap(p => p.id && used.has(p.id) ? [p.id] : []);
    const league = context?.instance.definition.format.kind === 'league';
    const preparation = ownSheet.rogueliteCards?.preparation;
    const fatigued = applyMatchWeeklyFatigue(getState(), league, playedIds, interchange, preparation);
    // Track actual appearances only once the result has landed. A walkover never comes through this path.
    const cardWeek = withLastMatch(fatigued, fixture, sim.events, ownSheet, { season: before.season, week: before.week }).cardWeek!;
    if (preparation && preparation.season === before.season && cardFor(before, preparation.cardId)
      && samePreparation(preparation, cardWeek.preparation)) {
      cardWeek.history = recordCard(cardWeek, before, preparation.cardId, 'play');
      delete cardWeek.preparation;
    }
    if (league && context && cardFor(before, 'freshLegs')) {
      cardWeek.lastLeagueBench = { season: before.season, competitionId: context.instance.id, fixtureId: context.fixture.id, playerIds: interchange };
    }
    setState({ cardWeek });
  }

  // GitHub #7: engine emits injuries; matchday owns squad mutation + notify.
  const injuryToasts = applyMatchInjuries(sim.injuries, ownSheet);
  // The rival's injuries land on its own squad (#74), silently.
  const rivalHurt = sim.injuries.filter((i) => i.teamId !== PLAYER_ID && i.playerId);
  if (rivalHurt.length > 0) {
    const lg = getState().league;
    setState({ league: { ...lg, clubs: injureRivalPlayers(lg.clubs, rivalHurt) } });
  }
  if (structural) {
    recordMatchAward(sim, home, away);
    if (presentation) bus.emit('match:committed', { fixture, result: sim });
  }

  const playerHome = fixture.homeId === PLAYER_ID;
  const [us, them] = playerHome
    ? [sim.homeScore, sim.awayScore]
    : [sim.awayScore, sim.homeScore];
  // A match level at full time goes to golden point (N9.4); a final still level after it is decided on
  // seeding (home = higher seed advances), so say
  // which way it went rather than leaving the player guessing.
  const savedResult = before.competitions?.leagueCareer ? applied.competitions!.instances.find(i => i.id === fixture.competitionId)!.fixtures.find(f => f.id === fixture.id)!.result : undefined;
  const verdict = savedResult?.winnerId ? savedResult.winnerId === PLAYER_ID ? 'WIN' : 'LOSS' : us > them ? 'WIN' : us < them ? 'LOSS' : 'DRAW';
  const goldenPoint = sim.events.some((e) => e.kind === 'full-time' && e.detail === 'golden-point');
  const decidedWinner = structural ? applied.competitions!.instances.find(i => i.id === fixture.competitionId)!.fixtures.find(f => f.id === fixture.id)!.result!.winnerId : undefined;
  const seedingNote = us === them && knockout
    ? (savedResult && isChampionsSeries(context?.instance) ? ' on the published tie draw'
      : savedResult ? ` — ${savedResult.winnerId === PLAYER_ID ? 'through' : 'out'} on ${savedResult.decider.replace(/-/g, ' ')}` : structural ? (decidedWinner === PLAYER_ID ? ' — through on the published tie draw' : ' — out on the published tie draw') : playerHome ? ' — through on seeding' : ' — out on seeding')
    : goldenPoint ? ' in golden point'
    // A league round still level after golden point (its whistle is the second half-time) stands as a draw.
    : us === them && sim.events.filter((e) => e.kind === 'half-time').length > 1 ? ' after golden point' : '';
  return (): void => {
    bus.emit('ui:notify', {
      text: `${before.competitions?.leagueCareer ? fixtureNoticeLabel(before, fixture) : context ? `${context.instance.definition.name}, ${context.fixture.round}` : roundLabel(fixture.round)}: ${verdict} ${us}–${them}${seedingNote}`,
      // A loss is news, not a problem (#339): red is kept for injuries, debt and errors.
      kind: verdict === 'WIN' ? 'success' : 'info',
    });
    for (const text of injuryToasts) bus.emit('ui:notify', { text, kind: 'danger' });
  };
}

/** How long the Worker gets for the player's fast-forwarded match before it is played here (ms): about 1–2 s on a phone, so this only catches one that has hung. */
export const PLAYER_WORKER_TIMEOUT_MS = 30_000;

export function registerPlayerMatchSystem(): void {
  registerTickHook('matchday-player', TICK_ORDER.match, (ctx) => {
    const state = getState();
    const fixture = getCurrentFixture(state, PLAYER_ID);
    if (!fixture || fixture.result) return;

    const absent = lineupAbsences(state);
    const fit = fitSquadCount(state.squad.filter(p => !absent.has(p.id)));
    // No minimum squad (Leon, 4 Dec 2026): a short club plays short, a man down or with an empty
    // bench. Only a club with nobody fit at all cannot take the field and forfeits.
    if (fit === 0) {
      const result = forfeitResult(fixture);
      const applied = hasStructuralCalendar(state) ? finaliseCalendarFixture(getState(), fixture, result, true) : applyResult(getState(), { ...fixture, unplayed: true }, result);
      commitMatchState(applied);
      bus.emit('ui:notify', {
        text:
          `No fit players — ${fixtureNoticeLabel(state, fixture)} forfeited (${result.homeScore}–${result.awayScore}).`,
        kind: 'danger',
      });
      return;
    }

    if (hasStructuralCalendar(state)) {
      const context = calendarFixtureContext(state, fixture)!;
      const rivalId = fixture.homeId === PLAYER_ID ? fixture.awayId : fixture.homeId;
      const rival = state.league.clubs.find(c => c.id === rivalId)!;
      if (fitSquadCount(rival.squad ?? []) < context.instance.definition.lineup.minSquad) {
        const score = forfeitResult(fixture, rivalId);
        const next = finaliseCalendarFixture(state, fixture, score, true);
        commitMatchState(next);
        bus.emit('ui:notify', { text: `${rival.name} cannot field a legal squad. The fixture is a walkover; no match XP or income is awarded.`, kind: 'info' });
        return;
      }
    }

    setState(matchIncomePatch(freezeMatchEffects(getState(), fixture)));
    const rng = makeRng(state.rngSeed);
    const seed = rng.int(1, 2 ** 31);
    setState({ rngSeed: rng.state() });

    const matchState = getState();
    const awayPlayers = awayPlayerIds(matchState);
    const omitted = lineupAbsences(matchState,awayPlayers);
    const picked = resolveLineup(matchState.lineup ?? autoPick(matchState.squad), matchState.squad, omitted);
    if (picked.changed) setState({ lineup: picked.lineup });
    if (picked.fills.length) {
      const out = curfewOmitted(matchState);
      bus.emit('ui:notify', {text:describeFills(picked.fills,matchState.squad.find(p => p.id === out)?.name),kind:'info',match:true});
    }
    const player = playerMatchSheet(matchState, picked, omitted, fixture);
    const rivalId = fixture.homeId === PLAYER_ID ? fixture.awayId : fixture.homeId;
    const rival = state.league.clubs.find(c => c.id === rivalId)!;
    const opponent = rivalMatchSheet(rival, playerRivalContext(state, player.roster ?? []));
    // Rival tactics read the same pre-booster squad as before. Only our saved sheet carries the boosts.
    const waiting = applySheetBoosters(player, state, fixture, picked);
    const rivalSide = fixture.homeId === PLAYER_ID ? 'away' as const : 'home' as const;
    // The difficulty's edge to the rival, after the rating spread (N12.2); none on Normal.
    const edge = rivalEdge(rivalSide, state.settings.difficulty);
    // The rival changes plan at the breaks (N13.5, N14.1), on every difficulty.
    // An Assistant Coach adds the player's side, and only on a fast-forward.
    // Hard's rival also has an AI coach (Assumed: the break rule alone won 50.2%,
    // not the 8 points N12.2 used). Normal and Easy stay off. The global knob stays 0.
    const structural = hasStructuralCalendar(state);
    const knockout = structural ? calendarKnockout(state, fixture) : isFinalsRound(fixture.round);
    const matchOpts = {
      seed,
      scuffles: freshScuffles(state),
      injuryRate: difficultyMultipliers(state.settings.difficulty).injuryRate,
      ...(edge ? { difficultyEdge: edge } : {}),
      ...(state.weather ? { weather: state.weather } : {}),
      aiCoach: aiCoachSides([rivalSide], state.settings.difficulty === 'hard'),
      aiRival: { side: rivalSide, difficulty: state.settings.difficulty },
      breakRuleSides: breakRuleSidesFor(state, rivalSide, !!ctx.fastForward),
      // A drawn league round or final goes to golden point (N9.4); a trial can still end level.
      ...((structural ? calendarGoldenPoint(state, fixture) : fixture.round > 0) ? { goldenPoint: true } : {}),
    };
    // A live match the app was closed in the middle of (#73): this is the same match.
    const prior = readLiveMatch();
    const sameFixture = prior && belongsToFixture(prior,state,fixture) ? prior : null;
    // Older replay records can lack IDs or a captain. A regular League match
    // must be able to settle the very sheet it plays, even with offers off.
    const freshMatch = miniMissionKickoff(matchState, fixture, player, picked, awayPlayers);
    const run = matchState.miniMissions.active;
    const coverId = run?.curfew && run.won === 1 && freshMatch?.sheet.bench.includes(run.terms.people[0]!.id)
      ? freshMatch.sheet.starters[run.curfew.slot] : undefined;
    const mission = lessonFixture(matchState,fixture,player,coverId);
    if (mission) player.mission = mission;
    const recordedSheets = state.cardWeek ? sameFixture?.sheets : undefined;
    const savedMatch = recordedSheets && miniMissionKickoff(matchState, fixture,
      fixture.homeId === state.clubId ? recordedSheets.home : recordedSheets.away, picked, awayPlayers);
    // Never replay incompatible inputs, even a call queued at tick zero.
    const stale = !!sameFixture && (!liveMatchSameRules(sameFixture) || sameFixture.seed !== seed
      || (state.cardWeek ? !!freshMatch && !savedMatch : !!sameFixture.sheets));
    const resumed = stale ? null : sameFixture;
    const savedSheets = stale ? undefined : recordedSheets;
    if (waiting && !savedSheets) bus.emit('ui:notify', { text: `Preparation held over · ${waiting}`, kind: 'info', match: true });
    const home = savedSheets?.home ?? (fixture.homeId === PLAYER_ID ? player : opponent);
    const away = savedSheets?.away ?? (fixture.awayId === PLAYER_ID ? player : opponent);
    const missionMatch = savedSheets ? savedMatch : freshMatch;
    // The match on screen is the match (BAK-207; coach calls #73). The week
    // holds here; the result and the rest of the week come at full time, from
    // what the player watched (and called).
    if (!ctx.fastForward && ctx.hold) {
      const release = ctx.hold();
      const writer = openLiveMatchWriter();
      const record: LiveMatchRecord = {
        season: state.season, week: state.week, round: fixture.round, homeId: fixture.homeId, awayId: fixture.awayId, seed,
        calls: resumed ? [...resumed.calls] : [],
        ...(resumed?.controls?.length ? { controls: [...resumed.controls] } : {}),
        plans: resumed?.plans ? [...resumed.plans] : [], tick: resumed?.tick ?? 0,
        ...(resumed?.playbackSpeed !== undefined ? { playbackSpeed: resumed.playbackSpeed } : {}),
        halfMinutes: NINES.halfMinutes, engineId: matchEngineIdentity(!!state.cardWeek),
      };
      // A pre-BIFF record without a scuffle log must replay under its original rules.
      const scuffles = resumed ? resumed.scuffles : matchOpts.scuffles;
      if (scuffles) record.scuffles = structuredClone(scuffles);
      if (state.cardWeek) record.sheets = { home, away };
      if (fixture.id) { record.fixtureId = fixture.id; record.competitionId = fixture.competitionId!; record.slot = fixture.slot!; }
      if (release.checkpointed) bus.bindLeaguePlayback(fixture, writer.current);
      const off = bus.on('match:finished', ({ fixture: done, result }) => {
        if (!writer.current()) { off(); return; }
        if (!release.current()) {off(); release(); return;}
        // This is an in-process playback handoff: echo the actual kick-off
        // object. Durable IDs can repeat after a fresh same-profile career.
        if (done !== fixture || !sameFixtureIdentity(done, fixture) || getState().season !== state.season || getState().week !== state.week) return;
        off();
        parked = null;
        if (release.checkpointed) {
          try { release.applyResult(() => applyPlayerResult(fixture, home, away, result, missionMatch, true)()); }
          catch (error) { release.fail(error); return; }
          // A grouped rival hold may still fail. Retire the match only after the
          // complete interval for this installation reaches durable storage.
          release(writer.clear);
        } else {
          writer.clear();
          applyPlayerResult(fixture, home, away, result, missionMatch, true)();
          release();
        }
      });
      const live: LiveMatchData = {
        seed,
        weather: state.weather ?? 'clear',
        injuryRate: matchOpts.injuryRate,
        ...(matchOpts.difficultyEdge ? { difficultyEdge: matchOpts.difficultyEdge } : {}),
        ...(matchOpts.goldenPoint ? { goldenPoint: true } : {}),
        ...(knockout ? { knockout: true } : {}),
        calls: record.calls,
        plans: record.plans ?? [],
        ...(record.scuffles ? { scuffles:record.scuffles } : {}),
        ...(record.controls?.length ? { controls: record.controls } : {}),
        ...(record.tick > 0 ? { resumeAt: record.tick } : {}),
        ...(record.playbackSpeed !== undefined ? { playbackSpeed: record.playbackSpeed } : {}),
        planSide: fixture.homeId === PLAYER_ID ? ('home' as const) : ('away' as const),
        ...(state.settings.coachCalls !== false ? { coachSide: fixture.homeId === PLAYER_ID ? ('home' as const) : ('away' as const), unlockedCalls: unlockedCalls(coachsOfficeLevel(state)) } : {}),
        ...(matchOpts.aiCoach.length ? { aiCoach: matchOpts.aiCoach } : {}),
        breakRuleSides: matchOpts.breakRuleSides,
        aiRival: matchOpts.aiRival,
      };
      // Keep the tick on the parked match too, so Resume still has it if the
      // stored record is later missing or unreadable.
      live.onProgress = (calls, tick, plans, controls = [], playbackSpeed = live.playbackSpeed) => {
        if (!writer.current() || !release.current()) return false;
        const progress = { ...record, calls: [...calls], plans: [...plans], tick };
        if (playbackSpeed !== undefined) progress.playbackSpeed = playbackSpeed;
        if (controls.length) {
          progress.controls = [...controls];
          live.controls = progress.controls; // Keep parked inputs even if storage becomes unavailable.
        } else {
          delete progress.controls;
          delete live.controls;
        }
        const wrote = writer.write(progress);
        if (wrote) {
          if (tick > 0) live.resumeAt = tick;
          if (playbackSpeed !== undefined) live.playbackSpeed = playbackSpeed;
        }
        return wrote;
      };
      parked = { release, fixture, home, away, live, record, writer, restartExplained: stale };
      writer.write(record);
      // Replacing the sidecar is safe only after construction and the hold above.
      if (stale) explainRestart();
      // The saved live record also identifies a restart at tick zero.
      emitMatchStarted(parked, sameFixture ? undefined : firstReunion(state, fixture));
      return;
    }
    // Fast-forward in a browser, inside the async advance (N10.3): the same match,
    // headless, in the Worker; the week waits for it, so the page keeps painting.
    if (ctx.fastForward && ctx.hold && canUseWorker()) {
      const release = ctx.hold();
      const job = { home, away, opts: matchOpts };
      // The week holds one player match at a time. Keep it on the same worker
      // as Skip so switching from a watched game to fast-forward reuses the sim.
      void playMatchesInWorker([job], PLAYER_WORKER_TIMEOUT_MS, 'skip')
        .then(([result]) => release.applyResult(() => applyPlayerResult(fixture, home, away, result ?? playMatchFallback(job), missionMatch)()))
        .catch((err: unknown) => {
          // An uncheckpointed developer calendar has its own forfeit rule when
          // committing a returned score fails. A failed simulation has no score.
          if (release.checkpointed || err instanceof MatchFallbackError) release.fail(err);
          else console.error('the fast-forwarded match failed to land', err);
        })
        .finally(release);
      return;
    }
    // Fast-forward elsewhere (the soak, the tests, advanceWeeks): the same match, headless, here.
    applyPlayerResult(fixture, home, away, runMatch(home, away, matchOpts), missionMatch)();
  }, { trials: true, fastForwardTask: true });
}
