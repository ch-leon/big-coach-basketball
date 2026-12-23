// QA-only optional League harness. No code on the normal game or Classic soak path.
import { activePack, selectPack } from '../../content';
import { bus } from '../../core/events';
import { __setStorage, __unlockSaves, captureSlot, flushSaveMeta, getActiveSlot, importSave, saveIfChanged, setActiveSlot } from '../../core/save';
import { getState, loadState, setState, type GameState } from '../../core/state';
import { careerNamespace, setCareerNamespace } from '../../core/storage/local';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks, failedIntervalProblem, registerTickHook, TICK_ORDER, weekHeld } from '../../core/time';
import { BLUEPRINT_CARDS, WEEKLY_FATIGUE } from '../../data/cards';
import { FACILITY_CATALOG, type FacilityDefId } from '../../data/facility';
import { canonicalLeagueJson } from '../../data/leagueCareer';
import { overallRating } from '../../data/player';
import { ON_FIELD } from '../../config';
import { makeRng } from '../../utils/rng';
import { activeSalary } from '../../systems/cap';
import { homeGate, weeklyIncome, weeklyOverhead, weeklyUpkeep, weeklyWages } from '../../systems/economy';
import { startLeagueCareer } from '../../systems/leagueCareerSetup';
import { previewLeagueEntries, previewLeagueEntry } from '../../systems/leagueEntry';
import { confirmLeagueEntry } from '../../systems/leagueEntryCommit';
import { leagueSeasonView, nextSeasonFixture, type LeagueFixtureView } from '../../systems/leagueSeasonView';
import { isSelectable } from '../../systems/lineup';
import { captureCampAction, confirmCampAction } from '../../systems/playerAssignmentCommit';
import { currentSkillsCamp } from '../../systems/playerAssignments';
import { awayPlayerIds } from '../../systems/playerAvailability';
import { levelPointSpendMode, setSpendMode } from '../../systems/training';
import { isFacilityOpen } from '../../systems/unlocks';
import { weeklyFatigueOf } from '../../systems/weeklyFatigue';
import { addFacility } from '../../data/club';
import { advanceWeekAsTapped, buildFirstFree, checkState, firstFreeSpot, registerAllSystems, type SoakOptions } from '../soak';
import { createLeagueBonusPolicy, type BonusEventCohort, type BonusEventObservation } from './bonusEvents';
import { createFatigueObserver } from './fatigueObserver';
import { createCardPolicy, emptyCardPolicyStats, openingLineup, restAbove, type CardPolicyStats } from './cardWeek';
import { personaById } from './index';
import { clubLoopOn } from '../../systems/clubLoop';
import { supporterCount } from '../../systems/supporters';
import { createMissionPolicy, missionSeasonMarkdown, missionSeasonRow, type MissionSeasonStats } from './missions';
import { createPersonaManager } from './policy';
import type { SkippedSpend, SpendingWeek, SpendKind } from './types';

const injuryLine = WEEKLY_FATIGUE.INJURY_TIERS[1].above;
type MatchKind = 'regular' | 'final' | 'trial' | 'cup';
interface Kickoff {
  starters: {id: string; fatigue: number}[];
  benchIds?: string[];
  injuries: {playerId: string | null; weeks: number}[];
  score: {homeScore: number; awayScore: number} | null;
}
interface LeagueMatchSample extends Kickoff {
  fixtureId: string;
  kind: MatchKind;
  season: number;
  round: number;
  week: number;
  winnerId: string | null;
  decider: LeagueFixtureView['decider'];
}
interface FacilityMilestone { season: number; week: number; regularRoundsPlayed: number }
interface BlueprintProgress { unlocked?: FacilityMilestone; firstPlaced?: FacilityMilestone }
interface LeaguePersonaSeason extends CardPolicyStats {
  season: number;
  status: 'complete' | 'sacked' | 'partial';
  leagueId: string;
  cashRound7: number | null;
  /** Mean overall of the best nine, cap level bought and salaries on the books at the endpoint. */
  bestNine: number;
  capLevel: number;
  payroll: number;
  cash: number;
  wins: number;
  draws: number;
  losses: number;
  ladderPosition: number | null;
  premiership: boolean;
  strikes: number;
  patience: number;
  injuries: number;
  injuryWeeksLost: number;
  bonusEventsEntered: number;
  bonusEvents?: BonusEventObservation;
  fatigueDiagnostics?: {
    intervals: ReturnType<ReturnType<typeof createFatigueObserver>['snapshot']>;
    levelIII: ReturnType<ReturnType<typeof createCardPolicy>['progressionDiagnostics']>;
  };
  startersAtKickoff: number;
  startersAbove60: number;
  fixtures: LeagueMatchSample[];
  blueprints?: { progress: Partial<Record<FacilityDefId, BlueprintProgress>>; built: FacilityDefId[] };
  /**
   * Club loop careers only: supporters and Snags banked at the endpoint and outreach days booked
   * this season (#989); sit-downs run this season, the sponsors it signed with the week each
   * signed, and how many are signed at the endpoint (#1025).
   */
  clubLoop?: { supporters: number; snags: number; outreachDays: number; sitDowns: number; sponsors: number; signed: { sponsor: string; week: number }[] };
  /** #1769: what the coach bought each week, and why not when it bought nothing. */
  spending: SpendingWeek[];
  /** #1000: the coach's missions and scouts this season (only with `missions`). */
  missions?: MissionSeasonStats;
}
export interface LeaguePersonaResult {
  careerMode: 'league';
  cardWeek: boolean;
  bonusEvents?: BonusEventCohort;
  observeFatigue?: true;
  missions?: true;
  climb?: true;
  buildings?: NonNullable<SoakOptions['buildings']>;
  pack: 'au' | 'uk';
  persona: string;
  difficulty: NonNullable<SoakOptions['difficulty']>;
  seed: number;
  intervals: number;
  saves: string[];
  seasons: LeaguePersonaSeason[];
  problems: string[];
}

function kindOf(view: NonNullable<ReturnType<typeof leagueSeasonView>>, row: LeagueFixtureView): MatchKind {
  if (row.stageKind === 'exhibition') return 'trial';
  if (row.instance.id !== view.instance.id) return 'cup';
  return row.stageKind === 'league' ? 'regular' : 'final';
}

/** A common bonus-event policy in both arms. Card careers may exclude tired participants. */
function bookCamp(limit: number): void {
  const s = getState();
  if (currentSkillsCamp(s)?.status !== 'available') return;
  const away = awayPlayerIds(s);
  const starters = new Set(openingLineup(s).starters.map(p => p?.id));
  const eligible = s.squad.filter(p => isSelectable(p, away) && weeklyFatigueOf(s, p.id) <= limit)
    .sort((a,b) => Number(starters.has(b.id)) - Number(starters.has(a.id)) || overallRating(b) - overallRating(a) || a.id.localeCompare(b.id));
  for (const player of eligible) {
    const offer = captureCampAction({kind:'book', participantId:player.id, focus:null});
    if (!offer.ok) continue;
    const book = confirmCampAction(offer.selection);
    if (!book.ok) throw new Error(book.message);
    return;
  }
}

export async function runLeaguePersona(options: SoakOptions): Promise<LeaguePersonaResult> {
  const config = typeof options.persona === 'string' ? personaById(options.persona) : options.persona;
  if (options.mode !== 'persona' || !config || options.fromSave !== undefined || options.fromVersion !== undefined) {
    throw new Error('A League persona case must use a fresh, normal League career');
  }
  const result: LeaguePersonaResult = {
    careerMode: 'league', cardWeek: options.cardWeek ?? false, pack: options.pack ?? 'au',
    ...(options.bonusEvents ? { bonusEvents: options.bonusEvents } : {}),
    ...(options.observeFatigue ? { observeFatigue:true as const } : {}),
    ...(options.missions ? { missions:true as const } : {}),
    ...(options.climb ? { climb:true as const } : {}),
    ...(options.buildings?.length ? { buildings:options.buildings } : {}),
    persona: config.id, difficulty: options.difficulty ?? 'normal', seed: options.seed,
    intervals: 0, saves: [], seasons: [], problems: [],
  };
  const bytes = new Map<string, string>();
  const storage = {
    getItem: (key: string) => bytes.get(key) ?? null,
    setItem: (key: string, value: string) => { bytes.set(key, value); },
    removeItem: (key: string) => { bytes.delete(key); },
  };
  const priorStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const priorNamespace = careerNamespace();
  const priorSlot = getActiveSlot();
  const priorPack = activePack().id;
  const priorSpendMode = levelPointSpendMode();
  flushSaveMeta(); bus.clear(); clearHeldWeek(); clearTickHooks(); clearSeasonHooks();
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:storage});
  setCareerNamespace(null); __setStorage(storage); __unlockSaves(); setActiveSlot(1);
  let stage = 'start';
  let injuryWeeksLost = 0;
  let spending: SpendingWeek[] = [];
  let cashRound7: number | null = null;
  let outreachDays = 0;
  let sitDowns = 0;
  let signed: { sponsor: string; week: number }[] = [];
  const kickoffs = new Map<string,Kickoff>();
  function check(label: string): void {
    const errors = checkState(getState());
    if (errors.length) throw new Error(`${label}: ${errors.join('; ')}`);
    const intervalError = failedIntervalProblem();
    if (intervalError) throw new Error(intervalError);
    if (weekHeld()) throw new Error('the interval is still held after playing');
  }
  function roundTrip(label: string): void {
    const before = getState();
    if (!saveIfChanged(before)) throw new Error(`${label}: normal save refused`);
    const save = captureSlot(1);
    if (save.result.status !== 'ok' || save.raw === null) throw new Error(`${label}: normal saved slot refused`);
    const imported = importSave(save.raw);
    if (!imported.ok || save.result.repairs.length || imported.repairs.length) throw new Error(`${label}: normal save repaired/refused`);
    if (canonicalLeagueJson(save.result.state) !== canonicalLeagueJson(before) || canonicalLeagueJson(imported.state) !== canonicalLeagueJson(before)) {
      throw new Error(`${label}: normal save changed during reload`);
    }
    loadState(save.result.state);
    result.saves.push(label);
  }
  function chooseLeague(leagueId: string): void {
    const quote = previewLeagueEntry(getState(), leagueId);
    if (!quote.ok) throw new Error(quote.message);
    const accepted = confirmLeagueEntry(quote.preview);
    if (!accepted.ok) throw new Error(accepted.message);
  }
  /** The highest league the club has earned its way into. */
  function highestOpenLeague(): string {
    const s = getState();
    const quotes = previewLeagueEntries(s, s.competitions!.world!.divisions.map(d => d.id));
    const open = [...quotes.values()].flatMap(q => (q.ok && q.preview.eligible ? [q.preview] : [])).sort((a, b) => b.rank - a.rank);
    if (!open[0]) throw new Error('no league is open to enter');
    return open[0].leagueId;
  }
  const nextHome = (s: GameState) => leagueSeasonView(s)?.fixtures.find(f => f.status === 'scheduled'
    && f.slot !== null && f.slot >= s.week && f.fixture.homeId === s.clubId && f.stageKind === 'league')?.bridge;
  const manager = createPersonaManager(config, options.seed, {
    buildFirstFree,
    nextMatch: (s, homeOnly) => homeOnly ? nextHome(s) : nextSeasonFixture(s),
    weeklyNet(s) {
      const view = leagueSeasonView(s);
      const fixture = nextHome(s);
      const gate = view && fixture ? homeGate(s, fixture).receipts * (view.regularRounds / 2) / view.calendar.slots.length : 0;
      return weeklyIncome(s) + gate - weeklyWages(s) - weeklyUpkeep(s) - weeklyOverhead(s);
    },
  });
  const fatigueObserver = options.observeFatigue ? createFatigueObserver() : null;
  const cardPolicy = result.cardWeek ? createCardPolicy(config, options.seed, fatigueObserver ?? undefined) : null;
  const bonusPolicy = options.bonusEvents ? createLeagueBonusPolicy(options.bonusEvents, restAbove(config)) : null;
  const missionPolicy = options.missions ? createMissionPolicy(config, options.seed) : null;
  const blueprintProgress: Partial<Record<FacilityDefId, BlueprintProgress>> = {};
  function observeBlueprints(state: GameState): void {
    let point: FacilityMilestone | undefined;
    const now = (): FacilityMilestone => {
      if (!point) {
        const view = leagueSeasonView(state);
        const played = view?.fixtures.filter(f => f.instance.id === view.instance.id && f.stageKind === 'league'
          && f.status === 'completed' && (f.fixture.homeId === state.clubId || f.fixture.awayId === state.clubId)).length ?? 0;
        point = { season: state.season, week: state.week, regularRoundsPlayed: played };
      }
      return point;
    };
    for (const { facility } of BLUEPRINT_CARDS) {
      if (!isFacilityOpen(state, facility)) continue;
      const progress = blueprintProgress[facility] ??= {};
      progress.unlocked ??= now();
      if (!progress.firstPlaced && state.facilities.some(f => f.defId === facility)) progress.firstPlaced = now();
    }
  }
  function sample(state: GameState, status: LeaguePersonaSeason['status']): LeaguePersonaSeason {
    const view = leagueSeasonView(state);
    if (!view) throw new Error('no real League is available to read');
    const history = state.history.find(h => h.season === state.season);
    const fixtures = view.fixtures.filter(f => f.status === 'completed' && f.fixture.result
      && [f.fixture.homeId,f.fixture.awayId].includes(state.clubId)).map(row => {
      const observation = kickoffs.get(row.fixture.id);
      const score = row.fixture.result!;
      if (row.decider === 'forfeit' && observation) throw new Error(`forfeit had a kick-off: ${row.fixture.id}`);
      if (row.decider !== 'forfeit' && (!observation?.score || observation.score.homeScore !== score.homeScore
        || observation.score.awayScore !== score.awayScore)) throw new Error(`cannot match real kick-off/full time: ${row.fixture.id}`);
      if (row.slot === null) throw new Error(`completed fixture has no slot: ${row.fixture.id}`);
      return {
        ...(observation ?? { starters: [], injuries: [] }),
        score: { homeScore: score.homeScore, awayScore: score.awayScore },
        fixtureId: row.fixture.id, kind: kindOf(view, row), season: state.season,
        week: row.slot, round: row.fixture.round, winnerId: row.winnerId ?? null, decider: row.decider,
      };
    });
    const matched = new Set(fixtures.map(f => f.fixtureId));
    if ([...kickoffs.keys()].some(id => !matched.has(id))) throw new Error('a kick-off did not resolve in the saved fixture list');
    const regular = fixtures.filter(f => f.kind === 'regular');
    const wins = regular.filter(f => f.winnerId === state.clubId).length;
    const draws = regular.filter(f => !f.winnerId).length;
    const losses = regular.length - wins - draws;
    if (history && (history.wins !== wins || history.losses !== losses || history.draws !== draws)) {
      throw new Error('structural League record does not reconcile to saved season history');
    }
    const club = view.ladder.findIndex(row => row.clubId === state.clubId);
    const starters = fixtures.filter(f => f.kind === 'regular' || f.kind === 'final').flatMap(f => f.starters);
    const cupTiesPlayed = fixtures.filter(f => f.kind === 'cup' && f.decider !== 'forfeit').length;
    const bonus = bonusPolicy?.snapshot(cupTiesPlayed);
    return {
      ...(cardPolicy?.snapshot() ?? emptyCardPolicyStats()), season: state.season, status, leagueId: view.division.id,
      bestNine: bestNineOf(state), capLevel: state.capAccount.purchasedLevel,
      payroll: state.squad.reduce((n, p) => n + activeSalary(p, state.season), 0),
      cash: state.money, cashRound7, wins, draws, losses, ladderPosition: club === -1 ? null : club + 1,
      premiership: history?.premiership ?? false, strikes: state.cardWeek?.strikes.season === state.season ? state.cardWeek.strikes.count : 0,
      patience: state.boardPatience, injuries: fixtures.reduce((sum,f) => sum + f.injuries.length,0), injuryWeeksLost,
      bonusEventsEntered: Number(currentSkillsCamp(state)?.status === 'completed') + cupTiesPlayed
        + Number(bonus?.showground.outcome === 'completed'),
      ...(bonus ? { bonusEvents: bonus } : {}),
      ...(fatigueObserver ? { fatigueDiagnostics:{
        intervals:fatigueObserver.snapshot(),
        levelIII:cardPolicy?.progressionDiagnostics() ?? {held:[],activated:[]},
      }} : {}),
      ...(clubLoopOn(state) ? { clubLoop: { supporters: supporterCount(state.reputation), snags: state.clubLoop.snags, outreachDays,
        sitDowns, sponsors: state.clubLoop.sponsors.signed.length, signed } } : {}),
      ...(cardPolicy ? { blueprints: { progress: structuredClone(blueprintProgress),
        built: BLUEPRINT_CARDS.map(c => c.facility).filter(id => state.facilities.some(f => f.defId === id)) } } : {}),
      startersAtKickoff: starters.length, startersAbove60: starters.filter(p => p.fatigue > injuryLine).length, fixtures, spending,
      ...(missionPolicy ? { missions: missionPolicy.finish(state) } : {}),
    };
  }
  try {
    const started = await startLeagueCareer({clubName: `Soak ${options.seed}`, seed: options.seed, pack: result.pack,
      difficulty: result.difficulty, cardWeek: result.cardWeek}, {slot: 1, expectedOriginal: null});
    if (!started.ok) throw new Error(started.message);
    registerAllSystems();
    if (options.liveRivals) setState({settings:{...getState().settings,liveRivals:true}});
    setSpendMode('manual');
    // A fixed club setup (#1000): placed free, as the progression report places its buildings.
    for (const { defId, level } of options.buildings ?? []) {
      const spot = firstFreeSpot(getState(), defId);
      if (!spot || !addFacility(defId, spot.x, spot.y, level)) throw new Error(`could not place ${defId}`);
    }
    roundTrip('initial-choice');
    const startingDivision = getState().competitions!.world!.profile.startingDivisionId;
    chooseLeague(startingDivision);
    roundTrip('season-1-entry');
    registerTickHook('persona-injury-observer', TICK_ORDER.injuries + 1, () => {
      injuryWeeksLost += getState().squad.filter(p => p.injuredWeeks > 0).length;
    }, {trials:true});
    // Observe the exact production kick-off, after weekly recovery has run.
    bus.on('match:started', event => {
      const {fixture,home,away} = event;
      const s = getState();
      fatigueObserver?.kickoff(s,event);
      const own = home.clubId === s.clubId ? home : away;
      if (own.clubId !== s.clubId) return;
      if (!fixture.id || kickoffs.has(fixture.id)) throw new Error('missing or repeated structural kick-off id');
      const starters = (own.roster ?? []).map(p => {
        if (!p.id) throw new Error('kick-off starter without squad identity');
        return { id: p.id, fatigue: weeklyFatigueOf(s, p.id) };
      });
      if (new Set(starters.map(p => p.id)).size !== starters.length) throw new Error('kick-off starter repeated');
      const benchIds = bonusPolicy ? (own.bench ?? []).flatMap(p => p.id ? [p.id] : []) : undefined;
      kickoffs.set(fixture.id, { starters, injuries: [], score: null, ...(benchIds ? {benchIds} : {}) });
    });
    bus.on('match:finished', ({fixture, result: score}) => {
      if (!fixture.id) throw new Error('full time missing structural fixture id');
      const kickoff = kickoffs.get(fixture.id);
      if (!kickoff || kickoff.score) throw new Error('unpaired or repeated structural full time');
      const club = getState().clubId;
      kickoff.score = {homeScore: score.homeScore, awayScore: score.awayScore};
      kickoff.injuries = score.injuries.filter(i => i.teamId === club).map(i => ({playerId:i.playerId ?? null,weeks:i.weeks}));
    });
    for (let season = 1; season <= options.seasons; season++) {
      injuryWeeksLost = 0;
      spending = [];
      cashRound7 = null;
      outreachDays = 0;
      sitDowns = 0;
      signed = [];
      kickoffs.clear();
      cardPolicy?.newSeason();
      bonusPolicy?.newSeason();
      fatigueObserver?.newSeason();
      missionPolicy?.newSeason();
      while (!getState().sacked && getState().competitions!.leagueCareer!.phase === 'active'
        && (options.weeks === undefined || result.intervals < options.weeks)) {
        const before = getState();
        stage = `season ${season}, week ${before.week}`;
        fatigueObserver?.begin(before);
        fatigueObserver?.capture('beforeOffers',before);
        cardPolicy?.settleOffers();
        const afterOffers = getState();
        if (cardPolicy && afterOffers.unlocks?.facilities !== before.unlocks?.facilities) observeBlueprints(afterOffers);
        fatigueObserver?.capture('afterOffers',afterOffers);
        manager.weekly();
        const week = manager.takeLog();
        if (week.outreach) outreachDays++;
        if (week.outreachRefused) result.problems.push(`${stage}: outreach refused (${week.outreachRefused})`);
        if (week.sitDown) sitDowns++;
        if (week.sponsorSigned) signed.push({ sponsor: week.sponsorSigned, week: before.week });
        if (week.sitDownRefused) result.problems.push(`${stage}: sit-down refused (${week.sitDownRefused})`);
        if (cardPolicy && getState().facilities !== afterOffers.facilities) observeBlueprints(getState());
        missionPolicy?.weekly();
        const next = leagueSeasonView(getState())?.next;
        if (next?.slot === before.week) manager.prepareMatch();
        const spent = manager.takeSpending();
        const cardCost = cardPolicy?.spent() ?? 0;
        spent.cashBefore = before.money;
        if (cardCost > 0) spent.bought.unshift({ kind: 'card', name: 'cards', cost: cardCost });
        spending.push(spent);
        fatigueObserver?.capture('beforeRotation',getState());
        if (next?.slot === before.week) cardPolicy?.rest();
        fatigueObserver?.capture('afterRotation',getState());
        bookCamp(restAbove(config)); // Off arm fatigue is always zero.
        if (bonusPolicy) await bonusPolicy.beforeInterval();
        fatigueObserver?.capture('final',getState());
        advanceWeekAsTapped({playerAiCoach: next?.slot === before.week && manager.wantsLiveCalls()});
        check('after advancing');
        const after = getState();
        if (after.competitions!.calendar!.elapsedIntervals !== before.competitions!.calendar!.elapsedIntervals + 1) {
          throw new Error('calendar interval did not advance exactly once');
        }
        bonusPolicy?.afterInterval();
        manager.spendPoints();
        result.intervals++;
        if (next?.slot === before.week && next.stageKind === 'league' && next.fixture.round === 7) cashRound7 = getState().money;
      }
      const state = getState();
      const status = state.sacked ? 'sacked' : state.competitions!.leagueCareer!.phase === 'next-season-choice' ? 'complete' : 'partial';
      const ended = sample(state, status);
      result.seasons.push(ended);
      // No player is left away at a season's end (#1000), and the coach's confirms all went through.
      // A 'partial' season was cut short by `weeks` mid-season, where a man can fairly still be out.
      const away = status === 'partial' ? null : state.clubLoop?.missions?.out;
      if (away) throw new Error(`${away.playerName} is still away on ${away.missionId} at the season's end`);
      if (ended.missions?.failures.length) throw new Error(`mission policy: ${ended.missions.failures.join('; ')}`);
      roundTrip(`season-${season}-${status}`);
      if (status !== 'complete' || season === options.seasons || (options.weeks !== undefined && result.intervals >= options.weeks)) break;
      chooseLeague(options.climb ? highestOpenLeague() : startingDivision);
      roundTrip(`season-${season + 1}-entry`);
    }
  } catch (error) { result.problems.push(`${stage}: ${error instanceof Error ? error.message : String(error)}`); }
  finally {
    setSpendMode(priorSpendMode);
    flushSaveMeta(); clearHeldWeek(); clearTickHooks(); clearSeasonHooks(); bus.clear();
    __setStorage(null); __unlockSaves(); setCareerNamespace(priorNamespace); setActiveSlot(priorSlot);
    if (priorStorage) Object.defineProperty(globalThis, 'localStorage', priorStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    selectPack(priorPack);
  }
  return result;
}

const bestNineOf = (s: GameState): number => {
  const best = s.squad.map(overallRating).sort((a, b) => b - a).slice(0, ON_FIELD);
  return best.length ? best.reduce((a, b) => a + b, 0) / best.length : 0;
};
const medianOf = (values: readonly number[]): number => {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length ? (v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2) : 0;
};

/** One line a coach and season: medians over the careers still going, with the money split by what it bought. */
function comparisonMarkdown(results: readonly LeaguePersonaResult[]): string[] {
  const lines = ['## Coaches compared', '',
    'Medians over the careers that played the season; spending is the mean. A sacked career leaves the later rows.', '',
    '| Persona | Difficulty | Season | Careers | Local / Championship / Premier | Wins | Titles | Sacked | Patience | Best nine | Payroll | Cap level | Signings | Buildings | Cap | Staff and plays | Close cash |',
    '| --- | --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  const groups = new Map<string, { persona: string; difficulty: string; seasons: LeaguePersonaSeason[] }>();
  for (const r of results) for (const s of r.seasons) {
    const key = `${r.persona}|${r.difficulty}|${s.season}`;
    const group = groups.get(key) ?? { persona: r.persona, difficulty: r.difficulty, seasons: [] };
    group.seasons.push(s);
    groups.set(key, group);
  }
  for (const { persona, difficulty, seasons } of groups.values()) {
    const med = (of: (s: LeaguePersonaSeason) => number): number => medianOf(seasons.map(of));
    const spent = (...kinds: SpendKind[]): number => Math.round(seasons.reduce((n, s) => n
      + s.spending.flatMap(w => w.bought).filter(b => kinds.includes(b.kind)).reduce((m, b) => m + b.cost, 0), 0) / seasons.length);
    const inLeague = (id: string): number => seasons.filter(s => s.leagueId.endsWith(id)).length;
    lines.push(`| ${[persona, difficulty, seasons[0]!.season, seasons.length, [inLeague('local'), inLeague('championship'), inLeague('premier')].join(' / '),
      med(s => s.wins), seasons.filter(s => s.premiership).length, seasons.filter(s => s.status === 'sacked').length, med(s => s.patience),
      med(s => s.bestNine).toFixed(1), Math.round(med(s => s.payroll)), med(s => s.capLevel), spent('signing'), spent('building'), spent('cap'),
      spent('staff', 'play'), Math.round(med(s => s.cash))].join(' | ')} |`);
  }
  return [...lines, '', ...pairedMarkdown(results)];
}

const LEAGUES = ['local', 'championship', 'premier'];
/** Each coach against the others on the same seeds, over whole careers, so a lucky seed counts for everyone. */
function pairedMarkdown(results: readonly LeaguePersonaResult[]): string[] {
  const measures: [string, number, (r: LeaguePersonaResult) => number][] = [
    ['Wins', 1, r => r.seasons.reduce((n, s) => n + s.wins, 0)],
    ['Titles', 2, r => r.seasons.filter(s => s.premiership).length],
    ['Highest league (0 to 2)', 2, r => Math.max(...r.seasons.map(s => LEAGUES.findIndex(id => s.leagueId.endsWith(id))))],
    ['Sacked', 2, r => Number(r.seasons.some(s => s.status === 'sacked'))],
    ['Closing best nine', 1, r => r.seasons[r.seasons.length - 1]!.bestNine],
    ['Closing cash', 0, r => r.seasons[r.seasons.length - 1]!.cash],
  ];
  const lines = ['### Paired gaps', '',
    "Each coach's career minus the average of the others on the same seed, difficulty and pack: the mean gap, with its 95% bootstrap range. A star marks a range that leaves out zero. One in twenty would by luck alone.", '',
    `| Persona | Seeds | ${measures.map(m => m[0]).join(' | ')} |`, `| --- | ---: |${measures.map(() => ' --- |').join('')}`];
  const personas = [...new Set(results.map(r => r.persona))];
  const cases = new Map<string, LeaguePersonaResult[]>();
  for (const r of results) if (r.seasons.length) {
    const key = `${r.pack}|${r.difficulty}|${r.seed}`;
    cases.set(key, [...(cases.get(key) ?? []), r]);
  }
  // A career that broke has no fair total, so its seed sits out for everyone. A sacked career is a real result and stays.
  const complete = [...cases.values()].filter(c => c.length === personas.length && c.every(r => !r.problems.length));
  if (complete.length < 2) return [];
  const dropped = new Set(results.map(r => `${r.pack}|${r.difficulty}|${r.seed}`)).size - complete.length;
  if (dropped) lines.splice(2, 0, `**${dropped} left out**, because a career on that seed is missing or hit a problem.`, '');
  const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  for (const persona of personas) {
    const cells = measures.map(([, digits, of]) => {
      const gaps = complete.map(c => of(c.find(r => r.persona === persona)!) - mean(c.filter(r => r.persona !== persona).map(of)));
      const rng = makeRng(562);
      const draws = Array.from({ length: 4000 }, () => mean(gaps.map(() => rng.pick(gaps)))).sort((a, b) => a - b);
      const [lo, hi] = [draws[100]!, draws[3899]!];
      return `${mean(gaps).toFixed(digits)} [${lo.toFixed(digits)}, ${hi.toFixed(digits)}]${lo > 0 || hi < 0 ? ' *' : ''}`;
    });
    lines.push(`| ${persona} | ${complete.length} | ${cells.join(' | ')} |`);
  }
  return lines;
}

/** What each coach bought in a season, and how many weeks each reason stopped it (#1769). */
function spendingMarkdown(results: readonly LeaguePersonaResult[]): string[] {
  const why = (weeks: readonly SpendingWeek[], kind: SpendKind): string => {
    const counts = new Map<string, number>();
    for (const { reason, target } of weeks.flatMap(w => w.skipped).filter((x: SkippedSpend) => x.kind === kind)) {
      const label = kind === 'building' && target ? `${reason}: ${target}` : reason;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, n]) => `${label} ×${n}`).join(', ') || 'none';
  };
  const lines = ['## Spending', '',
    'What the coach bought each season, then how many weeks passed with no building or signing, by reason. "Saving" means the price would have broken the coach\'s own cash reserve. The JSON holds every week, staff included.', '',
    '| Persona | Difficulty | Seed | Season | League | Signings | Buildings and upgrades | Staff | Plays | Cards | Spent | Close cash | Weeks with no building | Weeks with no signing |',
    '| --- | --- | ---: | ---: | --- | --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |'];
  for (const r of results) for (const s of r.seasons) {
    const all = s.spending.flatMap(w => w.bought);
    const cell = (kind: SpendKind): string => {
      const rows = all.filter(b => b.kind === kind);
      return rows.length ? `${rows.length} (${rows.reduce((n, b) => n + b.cost, 0)})` : '0';
    };
    lines.push(`| ${[r.persona, r.difficulty, r.seed, s.season, s.leagueId, cell('signing'), cell('building'), cell('staff'), cell('play'),
      all.filter(b => b.kind === 'card').reduce((n, b) => n + b.cost, 0), all.reduce((n, b) => n + b.cost, 0), s.cash,
      why(s.spending, 'building'), why(s.spending, 'signing')].join(' | ')} |`);
  }
  return lines;
}

export function leaguePersonaMarkdown(results: readonly LeaguePersonaResult[]): string {
  const header = 'Pack | Persona | Difficulty | Seed | Card Week | Season | Endpoint | League W-D-L | Ladder | Strikes | Patience | Injuries | Hurt player-weeks | Tired starters/total | Bonus entries | Kept by kind | Played by kind | Recoveries | New level III | Rd 7 cash | Close cash | Supporters | Snags banked | Outreach days | Sit-downs | Sponsors signed | Signed this season';
  const lines = ['# League persona soak', 'Normal-slot League starts. Classic persona baselines do not apply to this calendar.', '',
    `| ${header} |`, `| ${header.split('|').map(() => '---').join(' | ')} |`];
  const kinds = (counts: Record<string, number>) => Object.entries(counts).sort(([a],[b]) => a.localeCompare(b)).map(([kind,n]) => `${kind}: ${n}`).join(', ') || '0';
  for (const result of results) for (const s of result.seasons) {
    lines.push(`| ${[result.pack, result.persona, result.difficulty, result.seed, result.cardWeek ? 'on' : 'off', s.season, s.status,
      `${s.wins}-${s.draws}-${s.losses}`, s.ladderPosition ?? 'n/a', s.strikes, s.patience, s.injuries, s.injuryWeeksLost,
      `${s.startersAbove60}/${s.startersAtKickoff}`, s.bonusEventsEntered, kinds(s.cardsKept), kinds(s.cardsPlayed),
      s.recoveriesPlayed, s.reachedLevelIII, s.cashRound7 ?? 'n/a', s.cash,
      s.clubLoop?.supporters ?? 'n/a', s.clubLoop?.snags ?? 'n/a', s.clubLoop?.outreachDays ?? 'n/a',
      s.clubLoop?.sitDowns ?? 'n/a', s.clubLoop?.sponsors ?? 'n/a',
      s.clubLoop ? s.clubLoop.signed.map(x => `${x.sponsor} W${x.week}`).join(', ') || 'none' : 'n/a'].join(' | ')} |`);
  }
  const cohortResults = results.filter(r => r.bonusEvents);
  if (cohortResults.length) {
    lines.push('', '## Opt-in bonus events', '',
      '| Pack | Persona | Arm | Seed | Season | Cohort | Cup entered week | Cup ties played | Showground | Fatigue at decision → return | Too-tired alternatives |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const result of cohortResults) for (const s of result.seasons) if (s.bonusEvents) {
      const event = s.bonusEvents;
      lines.push(`| ${[result.pack, result.persona, result.cardWeek ? 'on' : 'off', result.seed, s.season, result.bonusEvents,
        event.cupEnteredWeek ?? 'n/a', event.openCupTiesPlayed, event.showground.outcome,
        `${event.showground.dueFatigue ?? 'n/a'} → ${event.showground.fatigueAfterReturn ?? 'n/a'}`,
        event.showground.consideredTooTired.length].join(' | ')} |`);
    }
  }
  if (results.some(r => r.seasons.some(s => s.blueprints))) {
    const header = ['Persona', 'Difficulty', 'Seed', 'Season', ...BLUEPRINT_CARDS.map(c => FACILITY_CATALOG[c.facility].name)];
    const round = (point?: FacilityMilestone) => point ? `S${point.season} R${point.regularRoundsPlayed}` : '—';
    lines.push('', '## Blueprint unlocks and first placements', '',
      'Each cell gives unlock / first placement, measured after the stated number of completed regular League rounds. Round 0 is before the first League round. A dash means the event had not happened by the endpoint.', '',
      `| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`);
    for (const result of results) for (const s of result.seasons) if (s.blueprints) {
      const values = BLUEPRINT_CARDS.map(({ facility }) => {
        const progress = s.blueprints!.progress[facility];
        return `${round(progress?.unlocked)} / ${round(progress?.firstPlaced)}`;
      });
      lines.push(`| ${[result.persona, result.difficulty, result.seed, s.season, ...values].join(' | ')} |`);
    }
    const finished = results.flatMap(r => r.seasons.filter(s => s.season === 1 && s.status === 'complete' && s.blueprints));
    const missing = (id: FacilityDefId) => finished.filter(s => !s.blueprints!.built.includes(id)).length;
    const locked = (id: FacilityDefId) => finished.filter(s => !s.blueprints!.progress[id]?.unlocked).length;
    const either = finished.filter(s => !['physioCentre', 'medicalBay'].every(id => s.blueprints!.built.includes(id as FacilityDefId))).length;
    lines.push('', `Of ${finished.length} careers that finished season one, ${missing('physioCentre')} finished without a built Physio Centre, ${missing('medicalBay')} without a built Medical Bay, and ${either} without at least one of the two. Physio Centre remained locked in ${locked('physioCentre')} careers and Medical Bay in ${locked('medicalBay')}.`);
  }
  if (results.some(r => r.missions)) {
    lines.push('', '## Missions and the scouts (#1000)', '',
      'Offers turned up (random + after a long injury), taken and lapsed; Electrolytes made, spent on the Bush Bus and on the scouts, and left at the season\'s end.', '',
      '| Persona | Difficulty | Seed | Season | Roundabout offered / taken / lapsed | Cash | Bush Bus offered / taken / lapsed | Recruits found / signed | Scouts sent | Electrolytes made | On the bus | On the scouts | Electrolytes left | Away at the end |',
      '| --- | --- | --- | --- | --- | ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |');
    for (const result of results) for (const s of result.seasons) if (s.missions) {
      const m = s.missions;
      const offered = (id: 'roundabout' | 'bushBus') => `${m.offered[id].random}${m.offered[id].longInjury ? ` + ${m.offered[id].longInjury}` : ''} / ${m.taken[id]} / ${m.lapsed[id]}`;
      lines.push(`| ${[result.persona, result.difficulty, result.seed, s.season, offered('roundabout'), m.roundaboutCash, offered('bushBus'),
        `${m.recruits} / ${m.recruitsSigned}`, m.scoutsSent, m.smartsMade, m.smartsOnBus, m.smartsOnScouts, m.smartsEnd, m.outAtEnd ? 'yes' : 'no'].join(' | ')} |`);
    }
    const all = results.flatMap(r => r.seasons.flatMap(s => (s.missions ? [s.missions] : [])));
    lines.push('', 'Per season, over every season above:', '', missionSeasonMarkdown([missionSeasonRow('All', all)]));
  }
  if (new Set(results.map(r => r.persona)).size > 1) lines.push('', ...comparisonMarkdown(results));
  lines.push('', ...spendingMarkdown(results));
  const problems = results.flatMap(r => r.problems.map(p => `- ${r.pack}/${r.persona}/${r.difficulty}/${r.seed}: ${p}`));
  return [...lines, '', '## Problems', ...(problems.length ? problems : ['None.']), ''].join('\n');
}
