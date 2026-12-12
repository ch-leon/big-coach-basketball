// Trusted installed-state readers: saved membership, definitions and dates own
// League presentation. Admission/entry validate once at their boundaries.
import type { Fixture, GameState } from '../core/state';
import type { CompetitionFixture, CompetitionInstance } from '../data/competition';
import { CHAMPIONS_SERIES_NAME, championsSeriesResult, isChampionsSeries } from '../data/championsSeries';
import { divisionForClub } from '../data/competitionDivisions';
import { competitionLadder, fixtureBridge } from './competitionCalendar';

export type LeagueReadState = Pick<GameState, 'league'> & Partial<Pick<GameState, 'clubId' | 'week' | 'season' | 'competitions' | 'cardWeek' | 'careerCompletion'>>;
export type LeagueClockState = Partial<Pick<GameState, 'competitions'>>;

export function leagueChoiceRequired(state: LeagueClockState): boolean {
  const phase = state.competitions?.leagueCareer?.phase;
  return phase === 'initial-choice' || phase === 'next-season-choice';
}

export interface LeagueFixtureView {
  instance: CompetitionInstance;
  fixture: CompetitionFixture;
  bridge: Fixture;
  /** Null only when neither the fixture nor its saved stage supplies a date. */
  slot: number | null;
  dateLabel: string;
  stageLabel: string;
  stageKind: CompetitionInstance['definition']['stages'][number]['kind'];
  status: CompetitionFixture['status'];
  winnerId?: string;
  decider?: NonNullable<CompetitionFixture['result']>['decider'];
}

/** Only division knockout matches count towards the League premiership. */
export function leagueFinalsRound(instance: CompetitionInstance, fixture: CompetitionFixture) {
  if (instance.definition.format.kind !== 'league' || !instance.definition.format.finalsSize) return undefined;
  const stages = instance.definition.stages.filter(stage => stage.kind === 'knockout');
  const index = stages.findIndex(stage => stage.id === fixture.stageId);
  const stage = stages[index];
  if (!stage) return undefined;
  const roundsLeft = stages.slice(index).reduce((sum, next) => sum + next.rounds, 0) - fixture.round;
  const names = ['Grand Final', 'Semi Final', 'Quarter Final'];
  return { name: names[roundsLeft] ?? `Finals round ${fixture.round}`,
    next: roundsLeft > 0 ? names[roundsLeft - 1] ?? `Finals round ${fixture.round + 1}` : undefined };
}

/** Scheduled or played sporting activity; pending/cancelled rows are only records. */
export function leagueFixtureActivity(f: LeagueFixtureView): boolean {
  return ['scheduled', 'completed'].includes(f.status)
    && ['scheduled', 'active', 'completed'].includes(f.instance.status);
}

/** Pending games still affect the attainable ladder finish, even without a date. */
export function remainingLeagueFixtures(view: LeagueSeasonView): LeagueFixtureView[] {
  return view.fixtures.filter(f => f.instance.id === view.instance.id && f.stageKind === 'league'
    && ['scheduled', 'active'].includes(f.instance.status) && ['pending', 'scheduled'].includes(f.status));
}

export function leagueFixtureView(instance: CompetitionInstance, fixture: CompetitionFixture): LeagueFixtureView {
  const stage = instance.definition.stages.find(s => s.id === fixture.stageId)!;
  // Pending and cancelled fixtures may omit their date; retain the authored
  // stage date for display without restoring it to the saved sporting fixture.
  const validDate = (value: number | undefined): value is number => typeof value === 'number'
    && Number.isSafeInteger(value) && value > 0 && value <= instance.definition.slotCount;
  const savedDate = stage.slotIds?.[fixture.round - 1];
  const slot = validDate(fixture.slot) ? fixture.slot : validDate(savedDate) ? savedDate : null;
  const bridge = fixtureBridge({ instance, fixture });
  if (slot === null) delete bridge.slot; else bridge.slot = slot;
  return { instance, fixture, bridge, slot, dateLabel: slot === null ? 'Date not recorded' : `Week ${slot}`,
    stageLabel: `${stage.name}${stage.rounds > 1 ? ` · ${isChampionsSeries(instance) ? 'Game' : 'round'} ${fixture.round}` : ''}`,
    stageKind: stage.kind, status: fixture.status,
    ...(fixture.result?.winnerId ? { winnerId: fixture.result.winnerId } : {}),
    ...(fixture.result ? { decider: fixture.result.decider } : {}) };
}

/** Only actual entered fixtures appear; an offered optional cup is not a schedule. */
export function leagueSeasonView(state: LeagueReadState) {
  const competitions = state.competitions;
  if (!competitions?.leagueCareer || !competitions.world || !competitions.calendar) return null;
  const clubId = state.clubId ?? competitions.leagueCareer.clubId;
  const membership = divisionForClub(competitions.world, competitions.instances, clubId);
  if (!membership) return null;
  const { division, instance } = membership;
  const calendar = competitions.calendar;
  const seasonInstances = competitions.instances.filter(i => i.season === instance.season && i.entrantIds.includes(clubId));
  const series = seasonInstances.find(isChampionsSeries);
  const instances = seasonInstances.filter(i => {
    const replacedTrial = series && i.definition.format.kind === 'exhibition' && i.status === 'withdrawn'
      && i.entrantIds.every(id => series.entrantIds.includes(id));
    return i.id === instance.id || (!replacedTrial && ['scheduled', 'active', 'completed', 'withdrawn'].includes(i.status));
  });
  const fixtures = instances.flatMap(i => i.fixtures.map(f => leagueFixtureView(i, f)))
    .sort((a, b) => {
      if (a.slot === b.slot) return a.fixture.id.localeCompare(b.fixture.id);
      if (a.slot === null) return 1;
      if (b.slot === null) return -1;
      return a.slot - b.slot;
    });
  const choiceRequired = leagueChoiceRequired(state);
  const week = state.week ?? 1;
  const next = choiceRequired || calendar.status !== 'active' ? undefined : fixtures.find(f =>
    f.slot !== null && f.slot >= week && f.status === 'scheduled' && ['scheduled', 'active'].includes(f.instance.status) &&
    (f.fixture.homeId === clubId || f.fixture.awayId === clubId));
  const currentFixtures = fixtures.filter(f => f.slot === week);
  const currentSlot = calendar.slots.find(s => s.id === week);
  const currentLabel = currentFixtures.find(f => leagueFixtureActivity(f)
    && (f.fixture.homeId === clubId || f.fixture.awayId === clubId))?.stageLabel
    ?? (currentSlot?.kind === 'rest' ? 'Rest week' : currentSlot?.kind === 'preseason' ? 'Pre-season' : 'No club fixture');
  const seriesResult = championsSeriesResult(series, clubId);
  const finalsSize = instance.definition.format.kind === 'league' ? instance.definition.format.finalsSize : 0;
  const harder = competitions.world.divisions.find(d => d.rank === division.rank + 1);
  const goal = !finalsSize ? 'No finals this season: no finals title or new league unlock.'
    : !harder ? state.cardWeek ? `Win the ${division.name} finals title.`
      : `Win the ${division.name} finals title to earn a ${CHAMPIONS_SERIES_NAME} invitation. `
        + (state.careerCompletion ? 'Win again to add another banner to History.' : 'Win the Series to complete your career.')
    : competitions.leagueCareer.access.some(a => a.leagueId === harder.id)
      ? `Access to ${harder.name} is permanent. You can choose it next season.`
      : `Win the ${division.name} finals title to unlock ${harder.name} permanently. League choice follows the season.`;
  return { division, instance, clubId, calendar, goal, phase: competitions.leagueCareer.phase, choiceRequired,
    clubs: state.league.clubs.filter(c => instance.entrantIds.includes(c.id)),
    ladder: competitionLadder(instance), fixtures, next, currentFixtures, currentSlot, currentLabel, series, seriesResult,
    regularRounds: instance.definition.stages.filter(s => s.kind === 'league').reduce((n, s) => n + s.rounds, 0),
    finalsSize,
    fieldSize: instance.entrantIds.length,
  };
}
export type LeagueSeasonView = NonNullable<ReturnType<typeof leagueSeasonView>>;

/** A bridge is for existing match/gate APIs, never a second saved fixture list. */
export function nextSeasonFixture(state: LeagueReadState, clubId: string = state.clubId ?? 'player'): Fixture | undefined {
  const view = leagueSeasonView(state);
  if (view) {
    if (view.choiceRequired || view.calendar.status !== 'active') return undefined;
    if (clubId === view.clubId) return view.next?.bridge;
    return view.fixtures.find(f => f.status === 'scheduled' && ['scheduled', 'active'].includes(f.instance.status)
      && f.slot !== null && f.slot >= (state.week ?? 1) && (f.fixture.homeId === clubId || f.fixture.awayId === clubId))?.bridge;
  }
  const week = state.week ?? 1;
  return state.league.fixtures.filter(f => !f.result && (f.round >= week || week === 1 && f.round <= 0)
    && (f.homeId === clubId || f.awayId === clubId)).sort((a, b) => a.round - b.round)[0];
}

/** Sporting decisions can resolve a tied score. Trial form is excluded. */
export function leagueClubResults(view: LeagueSeasonView, clubId: string) {
  return view.fixtures.filter(f => f.status === 'completed' && f.fixture.result && f.stageKind !== 'exhibition' && !isChampionsSeries(f.instance)
    && (f.fixture.homeId === clubId || f.fixture.awayId === clubId)).map(f => {
    const home = f.fixture.homeId === clubId;
    const result = f.fixture.result!;
    const pointsFor = home ? result.homeScore : result.awayScore;
    const pointsAgainst = home ? result.awayScore : result.homeScore;
    return { round: f.fixture.round, slot: f.slot, label: `${f.dateLabel} · ${f.stageLabel}`,
      opponentId: home ? f.fixture.awayId : f.fixture.homeId, home, pointsFor, pointsAgainst,
      result: (f.winnerId ? f.winnerId === clubId ? 'W' : 'L' : pointsFor > pointsAgainst ? 'W' : pointsFor < pointsAgainst ? 'L' : 'D') as 'W' | 'D' | 'L',
      ...(f.decider && f.decider !== 'score' && f.decider !== 'draw' ? { decider: f.decider } : {}) };
  });
}
