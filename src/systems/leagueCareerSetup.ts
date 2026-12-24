import { DEFAULT_PLAYER_COLORS } from '../config';
import { dealOpeningPlayers, pinnedOpeningScenario, usePinnedOpening } from '../content/career/openingAllocation';
import { CAPTAIN_ID, OPENING_CATALOGUE_VERSION, OPENING_CLUB_NAMES } from '../content/career/playerCatalogue';
import { activePack, preparePack, selectPack } from '../content';
import { captureSlot, CLASSIC_ARCHIVE_UNCONFIRMED, getActiveSlot, prepareClassicReplacement, writeSlot } from '../core/save';
import { buildNewGameState, getState, loadState, stateInstallation, type GameState, type NewGameOptions } from '../core/state';
import { careerNamespace } from '../core/storage/local';
import { createDivisionWorld } from '../data/divisions';
import { freshCapAccount, tierForRank } from './cap';
import { competitionLadder } from './competitionCalendar';
import { buildDivisionTrials, scheduleDivisionLeagues } from './divisionCareer';
import { leagueCareerStateProblem } from './leagueEntryValidation';
import { autoPick, LINEUP_SLOTS } from './lineup';
import { clearLiveMatch } from './liveMatchRecord';
import { admitGeneratedPeople, initialPlayerPopulation, installPlayerHistory } from './playerCareer';
import { hashString } from './rivals';
import { commitUndo } from './undo';

export interface LeagueCareerOptions extends Omit<NewGameOptions, 'home'> {
  /** Explicit only for historical QA. The title always starts in AU. */
  pack?: 'au' | 'uk';
  /** The isolated Developer Settings Playtest starts from its published allocation. */
  pinnedPlaytest?: boolean;
  clubName: string;
  seed: number;
  colors?: [string, string] | undefined;
}
export interface LeagueCareerDestination { slot: number; expectedOriginal: string | null }

export async function prepareLeagueCareer(options: LeagueCareerOptions): Promise<GameState> {
  const scenario = options.pinnedPlaytest ? 'playtest' : undefined;
  const pinned = scenario ? pinnedOpeningScenario(scenario) : undefined;
  if (pinned) options = { ...options, seed: pinned.seed, difficulty: 'normal', pack: 'au' };
  const id = options.pack ?? 'au';
  await preparePack(id);
  const profile = id === 'uk' ? (await import('../content/career/uk')).UK_CAREER_PROFILE
    : (await import('../content/career/au')).AU_CAREER_PROFILE;
  const previous = activePack().id;
  try {
    selectPack(id);
    const { seed, clubName } = options;
    const base = buildNewGameState(clubName, seed, { ...options, home: undefined });
    // The authored Silver City and Playtest scenarios have fixed Local squads.
    const fixed = scenario ? usePinnedOpening(scenario, undefined) : undefined;
    const allocation = fixed ?? (id === 'au' ? dealOpeningPlayers(seed, base.settings.difficulty, base.freeAgents) : undefined);
    const world = createDivisionWorld(profile, activePack(), seed, {
      name: clubName, colors: options.colors ?? DEFAULT_PLAYER_COLORS, difficulty: base.settings.difficulty,
    }, allocation ? {
      squad: allocation.squad.map(p => p.player),
      rivals: Object.fromEntries(Object.entries(allocation.rivals).map(([club, roster]) => [club, roster.map(p => p.player)])),
      clubNames: OPENING_CLUB_NAMES,
    } : undefined);
    const leagues = scheduleDivisionLeagues(world);
    const local = leagues.find(i => i.entrantIds.includes(base.clubId))!;
    const start = world.divisions.find(d => d.id === profile.startingDivisionId)!;
    const league = { clubs: world.clubs, fixtures: [], ladder: competitionLadder(local) };
    // Keep the same starting nine and a nominated cover place on both benches.
    const openingLineup = autoPick(world.squad.filter(p => p.id !== undefined));
    const captain = world.squad.find(p => p.catalogueId === CAPTAIN_ID);
    if (captain) {
      if (!openingLineup.starters.includes(captain.id)) {
        const prop = LINEUP_SLOTS.indexOf('prop');
        const displaced = openingLineup.starters[prop];
        openingLineup.starters[prop] = captain.id;
        openingLineup.bench = [...openingLineup.bench.filter(id => id !== captain.id), ...(displaced ? [displaced] : [])];
      }
      openingLineup.captain = captain.id;
    }
    const freeAgents = allocation?.freeAgents.map(({ player }) => installPlayerHistory(player, 'unsigned', { season: 1, week: 1 })) ?? [];
    const candidate: GameState = {
      ...base, squad: world.squad, lineup: openingLineup, league, freeAgents,
      playerPopulation: {
        ...initialPlayerPopulation({ season: 1, squad: world.squad, freeAgents, league }),
        ...(allocation ? { catalogue: { openingVersion: pinned?.version ?? OPENING_CATALOGUE_VERSION, openingSeed: seed,
          admittedIds: [...world.squad, ...freeAgents, ...world.clubs.flatMap(club => club.squad ?? [])].map(p => p.catalogueId!) } } : {}),
      },
      capAccount: freshCapAccount(tierForRank(start.rank)), preseason: 0,
      rngSeed: (seed ^ hashString(profile.id + ':calendar')) >>> 0,
      competitions: {
        schemaVersion: 1, instances: [...leagues, ...buildDivisionTrials(world, profile, 1, seed)],
        world: { profile: world.profile, divisions: world.divisions, ...(world.bigThree ? { bigThree: { ...world.bigThree } } : {}) },
        calendar: { mode: 'structural', status: 'active', season: 1, elapsedIntervals: 0,
          slots: profile.calendarSlots.map(s => ({...s})) },
        leagueCareer: { version: 1, scheduleSeed: seed, clubId: base.clubId, phase: 'initial-choice',
          access: [{ leagueId: profile.startingDivisionId }],
          initialFields: Object.fromEntries(world.divisions.map(d => [d.id, [...leagues.find(i => i.id === d.instanceId)!.entrantIds]])) },
      },
    };
    if (!allocation) {
      const admitted = admitGeneratedPeople(candidate, base.freeAgents);
      if (!admitted) throw new Error('Could not register the opening free agents.');
      candidate.freeAgents = admitted.players;
      candidate.playerPopulation = { ...admitted.playerPopulation, shortlistIds: admitted.players.map(p => p.id) };
    }
    const problem = leagueCareerStateProblem(candidate);
    if (problem) throw new Error(problem.message);
    return candidate;
  } finally { selectPack(previous); }
}

export async function startLeagueCareer(options: LeagueCareerOptions,
  destination: LeagueCareerDestination = { slot: getActiveSlot(), expectedOriginal: null },
): Promise<{ok: true; state: GameState} | {ok: false; message: string}> {
  const installation = stateInstallation();
  const source = installation ? getState() : null;
  const { slot, expectedOriginal } = destination;
  const ownsDestination = () => stateInstallation() === installation
    && (!source || getState() === source) && slot === getActiveSlot() && careerNamespace() === null;
  const changed = { ok: false as const, message: 'The career or save slot changed. Choose the slot again.' };
  if (!ownsDestination()) return changed;
  let state: GameState;
  try { state = await prepareLeagueCareer(options); }
  catch (error) { return {ok: false, message: error instanceof Error ? error.message : 'The League career could not be prepared.'}; }
  if (!ownsDestination()) return changed;
  const { raw, result } = captureSlot(slot);
  if (result.status !== 'empty' && result.status !== 'ok') return {ok: false, message: result.message};
  if (raw !== expectedOriginal || !ownsDestination()) return changed;
  const pendingArchive = prepareClassicReplacement(slot, expectedOriginal, ownsDestination);
  const archive = pendingArchive ? await pendingArchive : undefined;
  if (archive === null) return { ok: false, message: CLASSIC_ARCHIVE_UNCONFIRMED };
  if (!ownsDestination()) return changed;
  const install = () => {
    if (!ownsDestination()) return changed;
    if (!writeSlot(slot, state, expectedOriginal, false, archive)) {
      return {ok: false as const, message: 'The new League career could not be saved. Check your storage and try again.'};
    }
    commitUndo();
    clearLiveMatch(slot);
    loadState(state);
    return {ok: true as const, state};
  };
  return install();
}
