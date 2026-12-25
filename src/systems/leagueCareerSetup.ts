import { DEFAULT_PLAYER_COLORS } from '../config';
import { dealOpeningPlayers } from '../content/career/openingAllocation';
import { CAPTAIN_ID, OPENING_CATALOGUE_VERSION } from '../content/career/playerCatalogue';
import { activePack } from '../content';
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
import { admitGeneratedPeople, withOpeningImports, initialPlayerPopulation, installPlayerHistory } from './playerCareer';
import { hashString } from './rivals';
import { commitUndo } from './undo';

export interface LeagueCareerOptions extends Omit<NewGameOptions, 'home'> {
  /** A new coach's career: when `seed` opens away, take the next one that opens at home (#101). */
  homeOpener?: boolean;
  /** The isolated Developer Settings Playtest: one seed, on Normal, so every playtest opens with the same squad. */
  pinnedPlaytest?: boolean;
  clubName: string;
  seed: number;
  colors?: [string, string] | undefined;
}

/** Whether the club's first match of a new career is in its own Tin Shed. */
export function opensAtHome(state: GameState): boolean {
  const c = state.competitions!;
  const { clubId } = c.leagueCareer!;
  const first = c.instances.filter(i => i.stageId === 'trial').flatMap(i => i.fixtures)
    .filter(f => f.homeId === clubId || f.awayId === clubId).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))[0];
  return first?.homeId === clubId;
}

const PLAYTEST_SEED = 20261224;

export interface LeagueCareerDestination { slot: number; expectedOriginal: string | null }

export async function prepareLeagueCareer(options: LeagueCareerOptions): Promise<GameState> {
  if (options.pinnedPlaytest) options = { ...options, seed: PLAYTEST_SEED, difficulty: 'normal' };
  const profile = (await import('../content/career/au')).AU_CAREER_PROFILE;
  const { seed, clubName } = options;
  const base = buildNewGameState(clubName, seed, { ...options, home: undefined });
  const allocation = dealOpeningPlayers(seed, base.settings.difficulty, base.freeAgents);
  const world = createDivisionWorld(profile, activePack(), seed, {
    name: clubName, colors: options.colors ?? DEFAULT_PLAYER_COLORS, difficulty: base.settings.difficulty,
  }, allocation ? {
    squad: allocation.squad.map(p => p.player),
    rivals: Object.fromEntries(Object.entries(allocation.rivals).map(([club, roster]) => [club, roster.map(p => p.player)])),
  } : undefined);
  const leagues = scheduleDivisionLeagues(world);
  const local = leagues.find(i => i.entrantIds.includes(base.clubId))!;
  const start = world.divisions.find(d => d.id === profile.startingDivisionId)!;
  const league = { clubs: world.clubs, fixtures: [], ladder: competitionLadder(local) };
  // Keep the same starting five and a nominated cover place on both benches.
  const openingLineup = autoPick(world.squad.filter(p => p.id !== undefined));
  const captain = world.squad.find(p => p.catalogueId === CAPTAIN_ID);
  if (captain) {
    if (!openingLineup.starters.includes(captain.id)) {
      const slot = LINEUP_SLOTS.indexOf(captain.position);
      const displaced = openingLineup.starters[slot];
      openingLineup.starters[slot] = captain.id;
      openingLineup.bench = [...openingLineup.bench.filter(id => id !== captain.id), ...(displaced ? [displaced] : [])];
    }
    openingLineup.captain = captain.id;
  }
  const freeAgents = allocation?.freeAgents.map(({ player }) => installPlayerHistory(player, 'unsigned', { season: 1, week: 1 })) ?? [];
  let candidate: GameState = {
    ...base, squad: world.squad, lineup: openingLineup, league, freeAgents,
    playerPopulation: {
      ...initialPlayerPopulation({ season: 1, squad: world.squad, freeAgents, league }),
      ...(allocation ? { catalogue: { openingVersion: OPENING_CATALOGUE_VERSION, openingSeed: seed,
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
  const scouted = withOpeningImports(candidate);
  if (!scouted) throw new Error('Could not register the opening imports.');
  candidate = scouted;
  const problem = leagueCareerStateProblem(candidate);
  if (problem) throw new Error(problem.message);
  return candidate;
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
  try {
    state = await prepareLeagueCareer(options);
    // Only the seed moves, so the career still follows from it. Half of them open at home.
    for (let seed = options.seed; options.homeOpener && !opensAtHome(state);) {
      seed = (seed + 1) >>> 0;
      state = await prepareLeagueCareer({ ...options, seed });
    }
  }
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
