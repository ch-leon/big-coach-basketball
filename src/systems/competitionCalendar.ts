import { runningCampContext, runningChallengeContext } from '../core/time';
import { CompetitionRewardError } from './competitionRewards';
import { freezeMatchEffects, reconcileMatchEffects } from './matchIncome';
// Regional calendar and results for League careers and isolated competition prototypes.
import { stateInstallation, type Fixture, type GameState, type LadderRow } from '../core/state';
import { leagueCareerStateProblem } from './leagueEntryValidation';
import { careerNamespace, playerCareer } from '../core/storage/local';
import { DEV_TEST_PREFIX } from '../core/storageKeys';
import { NINES } from '../match/league/rules';
import { FORFEIT_SCORE, ON_FIELD, SQUAD_CAP, SQUAD_MIN } from '../config';
import { BENCH } from '../match/league/bench';
import { activePack } from '../content';
import { standingsOrder, completedCompetition, validateCompetitions, type CompetitionFixture, type CompetitionInstance, type CompetitionResult, type CompetitionStatus } from '../data/competition';
import type { CompetitionCalendarSlot } from '../data/competitionCalendar';
import { isOpenCupInstance, openCupProblem } from './openCup';
import { validateInput } from '../core/saveValidation';
import type { SponsorFacts } from './rogueliteSponsors';
import { expireImpossibleSponsorDeal, settleSponsorFixture } from './sponsorDeals';
import { countSponsorQuestFixture } from './sponsorQuests';
import { bus } from '../core/events';
import { nextSeasonFixture } from './leagueSeasonView';
import { grantClubGear } from './gear';

export const hasStructuralCalendar = (state: Pick<GameState, 'competitions'>): boolean => state.competitions?.calendar?.mode === 'structural';
export const structuralRuntimeAllowed = (): boolean => careerNamespace() === DEV_TEST_PREFIX;

function openCupScheduleProblem(state: GameState, instance: CompetitionInstance): string | null {
  const calendar = state.competitions?.calendar;
  if (!calendar || instance.season !== calendar.season) return null;
  const dates = instance.definition.stages[0]!.slotIds!;
  if (dates.some(id => calendar.slots[id - 1]?.kind !== 'competition')) return 'The Open Cup snapshot has an unavailable calendar date.';
  for (const other of state.competitions!.instances) {
    if (other.id === instance.id || other.season !== instance.season || other.status === 'declined' || other.status === 'withdrawn'
      || !other.entrantIds.some(id => instance.entrantIds.includes(id))) continue;
    if (other.definition.stages.some(stage => stage.slotIds?.some(id => dates.includes(id)))) return 'The Open Cup snapshot overlaps another competition date.';
  }
  if (calendar.status === 'active' && instance.season === state.season && (instance.status === 'scheduled' || instance.status === 'active')) {
    const lastRound = Math.max(...instance.fixtures.map(f => f.round));
    const current = instance.fixtures.filter(f => f.round === lastRound);
    if (lastRound < dates.length && current.every(f => f.status === 'completed') && dates[lastRound]! < state.week)
      return 'The Open Cup snapshot has missed its next round.';
  }
  return null;
}

export function competitionRulesProblem(definition: CompetitionInstance['definition']): string | null {
  if (definition.eligibility.kind !== 'open') return 'This competition eligibility policy is not enabled yet.';
  if (definition.lineup.onField !== ON_FIELD || definition.lineup.benchSize !== BENCH.size
    || definition.lineup.minSquad !== SQUAD_MIN || definition.lineup.maxSquad !== SQUAD_CAP) return 'This competition lineup policy is not enabled yet.';
  if (Object.entries(definition.matchRules).some(([key, value]) => NINES[key as keyof typeof NINES] !== value)) return 'This competition rules snapshot needs a supported match engine.';
  return null;
}

// Admission and whole-save validation depend on the current pack and rules.
// Tuning can edit and restore rule values in place, so key on their values.
export const leagueValidationRuntimeKey = (): string => JSON.stringify([activePack().id, ON_FIELD, BENCH.size, SQUAD_MIN, SQUAD_CAP, NINES]);

/** Loaded active snapshots must pass the same support gate as fresh activation. */
export function structuralPolicyProblem(state: GameState): string | null {
  for (const instance of state.competitions?.instances ?? []) {
    if (isOpenCupInstance(instance)) {
      const problem = openCupProblem(instance);
      if (problem) return problem;
      if (instance.status === 'entered' || instance.status === 'offered' || instance.status === 'qualified') return 'The Open Cup entry has not been drawn.';
      const schedule = openCupScheduleProblem(state, instance);
      if (schedule) return schedule;
    }
    if (instance.season !== state.season || !['entered', 'scheduled', 'active'].includes(instance.status)) continue;
    const problem = competitionRulesProblem(instance.definition);
    if (problem) return problem;
  }
  return null;
}

// A new installation or entry receipt must prove its complete saved world once.
// Match hooks keep that receipt while applying individual results to the calendar.
const admitted = new WeakMap<object, {installation: number; world: unknown}>();

function normalLeagueProblem(state: GameState, wholeSave: boolean): string | null {
  const progress = state.competitions?.leagueCareer;
  if (!progress || typeof progress !== 'object' || !playerCareer()) return 'This League career is unsupported.';
  const cached = admitted.get(progress);
  if (cached?.installation === stateInstallation() && cached.world === state.competitions!.world) return null;
  const camp = runningCampContext(state), challenge = runningChallengeContext(state);
  const problem = leagueCareerStateProblem(state, camp, challenge, wholeSave ? (runtime => {
    // A fresh strict admission already ran validateInput for this exact evidence.
    saveChecked.set(state, {camp, challenge, runtime, ok: true});
  }) : undefined);
  if (problem) return problem.message;
  admitted.set(progress, {installation: stateInstallation(), world: state.competitions!.world});
  return null;
}

export function structuralAdvanceProblem(state: GameState): string | null {
  return advanceProblem(state, true);
}

/** `wholeSave` false skips only the whole-save pass, for a round that checks it before and after. */
function advanceProblem(state: GameState, wholeSave: boolean): string | null {
  if (state.competitions && 'leagueCareer' in state.competitions) {
    if (!structuralRuntimeAllowed()) {
      const problem = normalLeagueProblem(state, wholeSave);
      if (problem) return problem;
    }
    if (!leagueShape(state) || (wholeSave && !savePasses(state))) return 'The League career progression snapshot is invalid or unsupported.';
    if (state.competitions.leagueCareer!.phase !== 'active') return 'A league choice is required before time can advance.';
  }
  if (!hasStructuralCalendar(state)) return null;
  if (!state.competitions?.leagueCareer && !structuralRuntimeAllowed()) return 'Competition prototypes require the isolated developer career.';
  if (state.competitions!.calendar!.status !== 'active') return 'The competition prototype is waiting for next-season setup.';
  const policy = structuralPolicyProblem(state); if (policy) return policy;
  if (state.competitions!.instances.some(i => i.season === state.season && i.fixtures.some(f => f.slot === state.week && f.status === 'pending')))
    return 'The competition prototype is waiting for this stage or selection.';
  return null;
}

/** Check the live lifecycle shape during interval settlement. */
export function isPlayableLeagueCareer(state: GameState): boolean {
  return leagueShape(state) && savePasses(state);
}

const leagueShape = (state: GameState): boolean => !!state.competitions?.leagueCareer && state.boardLoan?.owed === 0;

// Several guards check the same state during a week. Reuse the whole-save pass
// while the running interval's evidence and validation runtime still match.
const saveChecked = new WeakMap<GameState, {camp: unknown; challenge: unknown; runtime: string; ok: boolean}>();

function savePasses(state: GameState): boolean {
  const camp = runningCampContext(state), challenge = runningChallengeContext(state);
  const runtime = leagueValidationRuntimeKey();
  const seen = saveChecked.get(state);
  if (seen && seen.camp === camp && seen.challenge === challenge && seen.runtime === runtime) return seen.ok;
  const ok = !validateInput(state as unknown as Record<string, unknown>, state.version, camp, challenge);
  saveChecked.set(state, {camp, challenge, runtime, ok});
  return ok;
}

/** Activation is an explicit local developer operation, never an imported flag. */
export function activateStructuralCalendar(state: GameState, slots: readonly CompetitionCalendarSlot[]): GameState {
  if (!structuralRuntimeAllowed()) throw new Error('Competition prototypes require the isolated developer career.');
  if (!state.competitions || state.week !== 1 || state.history.length || state.season !== 1) throw new Error('Start a new developer career for the competition prototype.');
  const unsupported = structuralPolicyProblem(state); if (unsupported) throw new Error(unsupported);
  const next: GameState = { ...state, preseason: 0, competitions: { ...state.competitions,
    calendar: { mode: 'structural', status: 'active', season: state.season, elapsedIntervals: 0, slots: slots.map(s => ({ ...s })) } } };
  const problem = validateCompetitions(next.competitions, { pack: next.pack ?? 'au', season: next.season, week: next.week, clubIds: next.league.clubs.map(c => c.id) });
  if (problem) throw new Error(`Invalid structural calendar: ${problem}`);
  const scheduled = structuralPolicyProblem(next); if (scheduled) throw new Error(scheduled);
  return next;
}

export interface CalendarFixture { instance: CompetitionInstance; fixture: CompetitionFixture }

export function currentCalendarFixtures(state: GameState): CalendarFixture[] {
  const calendar = state.competitions?.calendar;
  if (!calendar || calendar.status !== 'active' || calendar.season !== state.season) return [];
  return state.competitions!.instances.filter(i => i.season === state.season && (i.status === 'scheduled' || i.status === 'active'))
    .flatMap(instance => instance.fixtures.filter(f => f.slot === state.week && f.status === 'scheduled').map(fixture => ({ instance, fixture })));
}

export function fixtureBridge({ instance, fixture }: CalendarFixture): Fixture {
  return { id: fixture.id, competitionId: instance.id, stageId: fixture.stageId, slot: fixture.slot!,
    round: fixture.round, homeId: fixture.homeId, awayId: fixture.awayId, ...(fixture.result ? { result: fixture.result } : {}) };
}

export function sameFixtureIdentity(a: Fixture, b: Fixture): boolean {
  if (a.id !== undefined || b.id !== undefined || a.competitionId !== undefined || b.competitionId !== undefined) {
    return a.id !== undefined && a.id === b.id && a.competitionId !== undefined && a.competitionId === b.competitionId
      && a.stageId === b.stageId && a.slot === b.slot && a.round === b.round && a.homeId === b.homeId && a.awayId === b.awayId;
  }
  return a.round === b.round && a.homeId === b.homeId && a.awayId === b.awayId;
}

export function calendarFixtureContext(state: GameState, fixture: Fixture): CalendarFixture | undefined {
  return currentCalendarFixtures(state).find(ref => sameFixtureIdentity(fixtureBridge(ref), fixture));
}

export function calendarKnockout(state: GameState, fixture: Fixture): boolean {
  const context = calendarFixtureContext(state, fixture);
  const kind = context?.instance.definition.stages.find(s => s.id === fixture.stageId)?.kind;
  return kind === 'knockout' || kind === 'series';
}

/** Golden point if level at full time (N9.4): every league round and every knockout. A trial can still end level. */
export function calendarGoldenPoint(state: GameState, fixture: Fixture): boolean {
  const context = calendarFixtureContext(state, fixture);
  const kind = context?.instance.definition.stages.find(s => s.id === fixture.stageId)?.kind;
  return kind === 'league' || kind === 'knockout' || kind === 'series';
}

function resolvedResult(instance: CompetitionInstance, fixture: CompetitionFixture, score: { homeScore: number; awayScore: number }, forfeit: boolean): CompetitionResult {
  const kind = instance.definition.stages.find(s => s.id === fixture.stageId)!.kind;
  if (score.homeScore !== score.awayScore) return { ...score, winnerId: score.homeScore > score.awayScore ? fixture.homeId : fixture.awayId, decider: forfeit ? 'forfeit' : 'score' };
  if (kind !== 'knockout' && kind !== 'series') return { ...score, decider: 'draw' };
  return { ...score, winnerId: instance.tieOrder.indexOf(fixture.homeId) < instance.tieOrder.indexOf(fixture.awayId) ? fixture.homeId : fixture.awayId, decider: instance.definition.drawnKnockout };
}

function progressInstance(instance: CompetitionInstance): CompetitionInstance {
  const def = instance.definition;
  let next = instance;
  const played = next.fixtures.filter(f => f.status === 'completed');
  let winnerId: string | undefined;
  if (def.format.kind === 'series') {
    const winsRequired = def.format.winsRequired;
    winnerId = next.entrantIds.find(id => played.filter(f => f.result?.winnerId === id).length === winsRequired);
    if (winnerId) next = { ...next, fixtures: next.fixtures.map(f => f.status === 'pending' || f.status === 'scheduled' ? { ...f, status: 'cancelled' } : f) };
  } else if (def.format.kind === 'exhibition') winnerId = played[0]?.result?.winnerId;
  else if (def.format.kind === 'league' && def.format.finalsSize === 0) {
    winnerId = standingsOrder(next.entrantIds, played, def.standings!, next.tieOrder)[0];
  } else {
    const last = [...def.stages].reverse().find(s => s.kind === 'knockout');
    winnerId = played.find(f => f.stageId === last?.id && f.round === last?.rounds)?.result?.winnerId;
  }
  const candidate = { ...next, status: 'completed' as const, ...(winnerId ? { winnerId } : {}) };
  return completedCompetition(candidate) === null ? candidate : { ...next, status: 'active' };
}

/** Test hook: result commits throw, the way an invalid transition fails in the background. */
let blockCalendarResults = false;
export function __blockCalendarResults(block: boolean): void {
  blockCalendarResults = block;
}

/** The sole structural result commit. Duplicate/stale/cancelled deliveries are no-ops. */
export function finaliseCalendarFixture(state: GameState, bridge: Fixture, score: { homeScore: number; awayScore: number }, forfeit = false, fulfilment?: {kind: 'open-cup-withdrawal'; offerId: string}, youngStarters?: number, sponsorFacts?: SponsorFacts): GameState {
  if (blockCalendarResults) throw new Error('Invalid result transition: result commit failed');
  if (!hasStructuralCalendar(state) || structuralAdvanceProblem(state)) return state;
  return commitFixtureResult(state, bridge, score, forfeit, fulfilment, youngStarters, sponsorFacts);
}

export interface RoundResult { bridge: Fixture; score: { homeScore: number; awayScore: number } }

/**
 * A round of results with the whole save checked before the round and once after
 * it, not before each result. Each result still passes every other gate of
 * `finaliseCalendarFixture` and its own competition check; the states between
 * results are never installed or saved. If the round ends invalid, it is played
 * again result by result, so a refusal lands exactly where it always did.
 */
export function finaliseCalendarRound(state: GameState, results: readonly RoundResult[]): GameState {
  if (!results.length) return state;
  if (blockCalendarResults) throw new Error('Invalid result transition: result commit failed');
  if (!hasStructuralCalendar(state) || structuralAdvanceProblem(state)) return state;
  let next = state;
  for (const { bridge, score } of results) {
    if (advanceProblem(next, false)) break;
    next = commitFixtureResult(next, bridge, score, false);
  }
  if (next === state || !next.competitions?.leagueCareer || savePasses(next)) return next;
  return results.reduce((s, { bridge, score }) => finaliseCalendarFixture(s, bridge, score), state);
}

function commitFixtureResult(state: GameState, bridge: Fixture, score: { homeScore: number; awayScore: number }, forfeit: boolean, fulfilment?: {kind: 'open-cup-withdrawal'; offerId: string}, youngStarters?: number, sponsorFacts?: SponsorFacts): GameState {
  if (![score.homeScore, score.awayScore].every(n => Number.isSafeInteger(n) && n >= 0)) return state;
  const context = calendarFixtureContext(state, bridge);
  if (!context) {
    const instance = state.competitions!.instances.find(i => i.id === bridge.competitionId && i.season === state.season);
    const accepted = instance?.fixtures.find(f => f.id === bridge.id && (f.status === 'completed' || f.status === 'cancelled'));
    return instance && accepted && sameFixtureIdentity(bridge, fixtureBridge({instance, fixture: accepted}))
      ? reconcileMatchEffects(state) : state;
  }
  const { instance, fixture } = context;
  state = freezeMatchEffects(state, bridge);
  const result = resolvedResult(instance, fixture, score, forfeit);
  const played: CompetitionFixture = { ...fixture, status: 'completed', result };
  const updated = progressInstance({ ...instance, stageId: fixture.stageId,
    fixtures: instance.fixtures.map(f => f.id === fixture.id ? played : f) });
  const competitions = { ...state.competitions!, instances: state.competitions!.instances.map(i => i.id === instance.id ? updated : i) };
  if (fulfilment) {
    const entry = competitions.openCupEntry, offer = entry?.current;
    if (!entry || !offer || offer.offerId !== fulfilment.offerId || offer.instanceId !== instance.id || !offer.withdrawal
      || offer.withdrawal.fulfilled || offer.withdrawal.requestSlot > state.week || fixture.slot !== state.week
      || ![fixture.homeId,fixture.awayId].includes(state.clubId) || result.decider !== 'forfeit' || result.winnerId === state.clubId)
      throw Error('Invalid Open Cup withdrawal fulfilment.');
    competitions.openCupEntry = {...entry,current:{...offer,withdrawal:{...offer.withdrawal,
      fulfilled:{fixtureId:fixture.id,slot:state.week,result:{...result}}}}};
  }
  const runningCamp = runningCampContext(state);
  const problem = validateCompetitions(competitions, { pack: state.pack ?? 'au', season: state.season, week: state.week, clubIds: state.league.clubs.map(c => c.id), runningChallenge:runningChallengeContext(state), ...(runningCamp ? {runningCamp} : {}) });
  if (problem) throw new Error(`Invalid result transition: ${problem}`);
  const stage = instance.definition.stages.find(s => s.id === fixture.stageId)!;
  // A compatibility read model for the player's own league. Cup results never change it.
  const ladder = stage.kind === 'league' && instance.entrantIds.includes(state.clubId)
    ? competitionLadder(updated) : state.league.ladder;
  const cardWeek = state.cardWeek;
  const spentBoosters = cardWeek?.matchBoosters?.length && [fixture.homeId, fixture.awayId].includes(state.clubId);
  const committed = reconcileMatchEffects({ ...state, competitions, league: ladder === state.league.ladder ? state.league : { ...state.league, ladder },
    ...(spentBoosters ? { cardWeek: { ...cardWeek, matchBoosters: [] } } : {}),
  });
  // Card Week's deal or the club loop's league-wins quest (#1018): a career has one or the other.
  const sponsored = countSponsorQuestFixture(settleSponsorFixture(committed, updated, played, youngStarters, sponsorFacts), updated, played);
  // Earlier careers can still have a live Cup with no cash reward policies.
  if (forfeit || !isOpenCupInstance(instance)) return sponsored;
  const tie = result.winnerId === state.clubId ? grantClubGear(sponsored, 'nogginBucket') : sponsored;
  // The Go-Fasters (Specials, #1584): a played final won, so the Open Cup is the club's.
  return updated.status === 'completed' && updated.winnerId === state.clubId ? grantClubGear(tie, 'goFasters') : tie;
}

export function competitionLadder(instance: CompetitionInstance): LadderRow[] {
  const policy = instance.definition.standings!;
  const rows = new Map(instance.entrantIds.map(clubId => [clubId, { clubId, played: 0, wins: 0, draws: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, points: 0 }]));
  const fixtures = instance.fixtures.filter(f => f.result && instance.definition.stages.find(s => s.id === f.stageId)?.kind === 'league');
  for (const f of fixtures) for (const [id, own, against] of [[f.homeId, f.result!.homeScore, f.result!.awayScore], [f.awayId, f.result!.awayScore, f.result!.homeScore]] as const) {
    const row = rows.get(id)!; row.played++; row.pointsFor += own; row.pointsAgainst += against;
    if (own > against) { row.wins++; row.points += policy.win; } else if (own < against) { row.losses++; row.points += policy.loss; } else { row.draws++; row.points += policy.draw; }
  }
  return standingsOrder(instance.entrantIds, fixtures, policy, instance.tieOrder).map(id => rows.get(id)!);
}

export function structuralSeasonResolved(state: GameState): boolean {
  const calendar = state.competitions?.calendar;
  return !!calendar && state.competitions!.instances.filter(i => i.season === calendar.season)
    .every(i => i.status === 'completed' || i.status === 'declined' || i.status === 'withdrawn');
}

const TERMINAL: ReadonlySet<CompetitionStatus> = new Set(['completed', 'declined', 'withdrawn']);

function recoveryLog(detail: string): void {
  console.error(`structural calendar recovered: ${detail}`);
}

function cancelFixture(fixture: CompetitionFixture): CompetitionFixture {
  if (fixture.status === 'completed' || fixture.status === 'cancelled') return fixture;
  const { result: _result, ...rest } = fixture;
  return { ...rest, status: 'cancelled' };
}

function withoutWinner(instance: CompetitionInstance): CompetitionInstance {
  const { winnerId: _winner, ...rest } = instance;
  return rest;
}

function declineInstance(instance: CompetitionInstance): CompetitionInstance {
  return { ...withoutWinner(instance), status: 'declined', stageId: null, fixtures: [] };
}

function withdrawInstance(instance: CompetitionInstance): CompetitionInstance {
  return { ...withoutWinner(instance), status: 'withdrawn', fixtures: instance.fixtures.map(cancelFixture) };
}

function applyInstances(state: GameState, instances: CompetitionInstance[]): GameState | null {
  const runningCamp = runningCampContext(state);
  const competitions = { ...state.competitions!, instances };
  const problem = validateCompetitions(competitions, {
    pack: state.pack ?? 'au', season: state.season, week: state.week, clubIds: state.league.clubs.map(c => c.id), runningChallenge:runningChallengeContext(state), ...(runningCamp ? {runningCamp} : {}),
  });
  if (problem) {
    recoveryLog(`left unchanged (${problem})`);
    return null;
  }
  const next = { ...state, competitions };
  if (state.cardWeek?.matchBoosters?.length) {
    // Recovery can remove the advertised fixture without committing a result.
    const target = nextSeasonFixture(state);
    const surviving = target && instances.find(i => i.id === target.competitionId)?.fixtures.find(f => f.id === target.id);
    if (target && surviving?.status !== 'scheduled') {
      return { ...next, cardWeek: { ...state.cardWeek, matchBoosters: [] } };
    }
  }
  return next;
}

/**
 * Close competitions an active calendar can never play. Offered and qualified
 * never enter; entered fixtures are not on this calendar. A normal scheduled
 * league is left alone. A drawn Open Cup is scheduled or active, so this does
 * not close one that is still progressing.
 */
export function recoverUnfinishableCompetitions(state: GameState): GameState {
  if (!hasStructuralCalendar(state) || state.competitions!.calendar!.status !== 'active') return state;
  const season = state.competitions!.calendar!.season;
  let changed = false;
  const instances = state.competitions!.instances.map(instance => {
    if (instance.season !== season || TERMINAL.has(instance.status)) return instance;
    if (instance.status === 'offered' || instance.status === 'qualified') {
      changed = true;
      recoveryLog(`declined ${instance.id} (${instance.status})`);
      return declineInstance(instance);
    }
    if (instance.status === 'entered') {
      changed = true;
      recoveryLog(`withdrew ${instance.id} (entered)`);
      return withdrawInstance(instance);
    }
    return instance;
  });
  if (!changed) return state;
  return applyInstances(state, instances) ?? state;
}

function forfeitScore(instance: CompetitionInstance, fixture: CompetitionFixture): { homeScore: number; awayScore: number } {
  const homeWins = instance.tieOrder.indexOf(fixture.homeId) <= instance.tieOrder.indexOf(fixture.awayId);
  return homeWins ? { homeScore: FORFEIT_SCORE, awayScore: 0 } : { homeScore: 0, awayScore: FORFEIT_SCORE };
}

function abandonFixture(state: GameState, instanceId: string, fixtureId: string, err: unknown): GameState {
  const message = err instanceof Error ? err.message : 'result failed';
  recoveryLog(`abandoned ${instanceId} ${fixtureId} (${message})`);
  const cancelled = state.competitions!.instances.map(instance => instance.id !== instanceId ? instance : {
    ...instance,
    fixtures: instance.fixtures.map(fixture => fixture.id === fixtureId ? cancelFixture(fixture) : fixture),
  });
  const updated = applyInstances(state, cancelled);
  if (updated) return updated;
  recoveryLog(`withdrew ${instanceId} after ${fixtureId} could not be cancelled`);
  const closed = state.competitions!.instances.map(instance => instance.id === instanceId ? withdrawInstance(instance) : instance);
  return applyInstances(state, closed) ?? state;
}

function withdrawUnresolved(state: GameState): GameState {
  const season = state.competitions!.calendar!.season;
  let changed = false;
  const instances = state.competitions!.instances.map(instance => {
    if (instance.season !== season || TERMINAL.has(instance.status)) return instance;
    changed = true;
    recoveryLog(`withdrew ${instance.id} (${instance.status}) at the end of the calendar`);
    return withdrawInstance(instance);
  });
  if (!changed) return state;
  return applyInstances(state, instances) ?? state;
}

/**
 * After the interval's hooks: a result that never landed becomes a forfeit, or
 * the fixture is cancelled when the commit itself fails. Competitions that can
 * never finish are closed. The caller then advances; this does not hold the week.
 * Open Cup rounds are drawn by the fixture hooks before this runs, so a round
 * that is still to be played is not a leftover forfeit.
 */
export function settleStructuralCalendar(state: GameState, week: number): GameState {
  if (state.competitions?.openCupEntry && !isPlayableLeagueCareer(state))
    throw new CompetitionRewardError('The normal Cup interval contains invalid or unsettled evidence.');
  let next = recoverUnfinishableCompetitions(state);
  for (const ref of currentCalendarFixtures(next)) {
    const live = currentCalendarFixtures(next).find(item => item.instance.id === ref.instance.id && item.fixture.id === ref.fixture.id);
    if (!live) continue;
    try {
      const settled = finaliseCalendarFixture(next, fixtureBridge(live), forfeitScore(live.instance, live.fixture), true);
      if (settled === next) throw new Error('fixture result was not accepted');
      recoveryLog(`forfeited ${live.instance.id} ${live.fixture.id}`);
      next = settled;
    } catch (err) {
      if (err instanceof CompetitionRewardError) throw err;
      next = abandonFixture(next, live.instance.id, live.fixture.id, err);
      continue;
    }
    const { fixture } = live;
    if (structuralRuntimeAllowed() && (fixture.homeId === state.clubId || fixture.awayId === state.clubId)) {
      const rivalId = fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId;
      const rival = state.league.clubs.find(club => club.id === rivalId)?.name ?? rivalId;
      bus.emit('ui:notify', { text: `Week ${fixture.slot} vs ${rival}: recorded as a forfeit.`, kind: 'danger' });
    }
  }
  if (week >= next.competitions!.calendar!.slots.length && !structuralSeasonResolved(next)) next = withdrawUnresolved(next);
  return expireImpossibleSponsorDeal(reconcileMatchEffects(next, week));
}

/** Missing actual rival players produce a walkover, never a generated substitute sheet. */
export function resolveCalendarForfeits(state: GameState): GameState {
  let next = state;
  for (const { instance, fixture } of currentCalendarFixtures(state)) {
    if (fixture.homeId === state.clubId || fixture.awayId === state.clubId) continue;
    const fit = (id: string): number => (state.league.clubs.find(c => c.id === id)?.squad ?? []).filter(p => p.injuredWeeks <= 0 && (p.suspendedWeeks ?? 0) <= 0).length;
    const minimum = instance.definition.lineup.minSquad;
    const homeFit = fit(fixture.homeId) >= minimum; const awayFit = fit(fixture.awayId) >= minimum;
    if (homeFit && awayFit) continue;
    // Structural-only double-unavailability uses the published frozen order.
    const homeWins = homeFit || (!awayFit && instance.tieOrder.indexOf(fixture.homeId) < instance.tieOrder.indexOf(fixture.awayId));
    next = finaliseCalendarFixture(next, fixtureBridge({ instance, fixture }), homeWins
      ? { homeScore: FORFEIT_SCORE, awayScore: 0 } : { homeScore: 0, awayScore: FORFEIT_SCORE }, true);
  }
  return next;
}
