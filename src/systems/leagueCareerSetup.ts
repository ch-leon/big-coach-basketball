import { DEFAULT_PLAYER_COLORS } from '../config';
import { dealOpeningPlayers, pinnedOpeningScenario, usePinnedOpening } from '../content/career/openingAllocation';
import { CAPTAIN_ID, OPENING_CATALOGUE_VERSION, OPENING_CLUB_NAMES } from '../content/career/playerCatalogue';
import { makeRng } from '../utils/rng';
import { activePack, preparePack, selectPack } from '../content';
import { withSlotWriter } from '../core/storage/writerSession';
import { PROLOGUE_KEY } from '../core/storageKeys';
import { reserveClub, type Prologue } from '../prologue/session';
import { captureSlot, CLASSIC_ARCHIVE_UNCONFIRMED, getActiveSlot, getSlotSummaries, prepareClassicReplacement, writeSlot } from '../core/save';
import { buildNewGameState, getState, loadState, newCardWeek, stateInstallation, type GameState, type NewGameOptions } from '../core/state';
import { academyClubUnlocked, openingLibrary } from '../core/rogueliteProfile';
import { drawRogueliteOpening, startCardWeek } from './cardWeek';
import { careerNamespace } from '../core/storage/local';
import { createDivisionWorld, generateOpeningSquad } from '../data/divisions';
import { freshCapAccount, tierForRank } from './cap';
import { competitionLadder } from './competitionCalendar';
import { buildDivisionTrials, scheduleDivisionLeagues } from './divisionCareer';
import { acceptLeagueEntry, previewLeagueEntry } from './leagueEntry';
import { leagueCareerStateProblem } from './leagueEntryValidation';
import { autoPick, LINEUP_SLOTS, resolveLineup } from './lineup';
import { newStaffMember } from './staff';
import { ACADEMY_SQUAD, type RogueliteCareer } from '../data/roguelite';
import { LATEST_DECK_VERSION, validDeckVersion } from '../data/rogueliteDeck';
import { randomName } from '../data/names';
import { clearLiveMatch } from './liveMatchRecord';
import { admitGeneratedPeople, initialPlayerPopulation, installPlayerHistory } from './playerCareer';
import { hashString } from './rivals';
import { commitUndo } from './undo';
import { STARTING_FACILITIES } from '../data/facility';

export interface LeagueCareerOptions extends Omit<NewGameOptions, 'home'> {
  /** Explicit only for historical QA. The title always starts in AU. */
  pack?: 'au' | 'uk';
  /** The isolated Developer Settings Playtest starts from its published allocation. */
  pinnedPlaytest?: boolean;
  /** Replay a released catalogue for the balance harness. Zero is the unversioned control. */
  deckVersionForQA?: number;
  prologue?: Prologue;
  clubName: string;
  seed: number;
  colors?: [string, string] | undefined;
}
export interface LeagueCareerDestination { slot: number; expectedOriginal: string | null }

export async function prepareLeagueCareer(options: LeagueCareerOptions): Promise<GameState> {
  // Mick offers one AU Local licence. Leave test starts and unlock shortcuts
  // to the regular career form, even if a stale setup object still has them.
  if (options.prologue) options = { ...options, pack: 'au', openAll: false,
    cardWeek: false, roguelite: false, pinnedPlaytest: false };
  const preset = options.roguelite ? options.mickPreset : undefined;
  const scenario = preset ? 'silverCity' : options.pinnedPlaytest ? 'playtest' : undefined;
  const pinned = scenario ? pinnedOpeningScenario(scenario) : undefined;
  if (pinned) options = { ...options, seed: pinned.seed, difficulty: 'normal', pack: 'au' };
  if (preset) options = { ...options, clubName: 'Silver City Miners', groundName: 'Silver City Oval' };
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
    const startingClub = options.roguelite && !scenario ? options.startingClub ?? 'local' : 'local';
    const fixed = scenario ? usePinnedOpening(scenario, preset) : undefined;
    const allocation = fixed ?? (id === 'au' ? dealOpeningPlayers(seed, base.settings.difficulty, startingClub, base.freeAgents) : undefined);
    const world = createDivisionWorld(profile, activePack(), seed, {
      name: clubName, colors: options.colors ?? DEFAULT_PLAYER_COLORS, difficulty: base.settings.difficulty, startingClub,
    }, allocation ? {
      squad: allocation.squad.map(p => p.player),
      rivals: Object.fromEntries(Object.entries(allocation.rivals).map(([club, roster]) => [club, roster.map(p => p.player)])),
      clubNames: OPENING_CLUB_NAMES,
    } : undefined);
    const participantId = preset ? world.squad.find(p => p.catalogueId === 'v1-preset-finn-marlow')!.id : undefined;
    const reserveId = preset ? world.squad[world.squad.length - 1]!.id : undefined;
    const leagues = scheduleDivisionLeagues(world);
    const local = leagues.find(i => i.entrantIds.includes(base.clubId))!;
    const start = world.divisions.find(d => d.id === profile.startingDivisionId)!;
    const league = { clubs: world.clubs, fixtures: [], ladder: competitionLadder(local) };
    // Keep the same starting nine and a nominated cover place on both benches.
    const openingLineup = autoPick(world.squad.filter(p => p.id !== reserveId));
    if (reserveId) openingLineup.bench = [reserveId, ...openingLineup.bench.slice(0,-1)];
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
    if (startingClub === 'academy') {
      for (const junior of ACADEMY_SQUAD.juniors) {
        const slot = LINEUP_SLOTS.indexOf(junior.position);
        const player = world.squad.find(p => p.position === junior.position && p.age === junior.age)!;
        const priorSlot = openingLineup.starters.indexOf(player.id);
        if (priorSlot >= 0) openingLineup.starters[priorSlot] = openingLineup.starters[slot]!;
        openingLineup.starters[slot] = player.id;
      }
    }
    const freeAgents = allocation?.freeAgents.map(({ player }) => installPlayerHistory(player, 'unsigned', { season: 1, week: 1 })) ?? [];
    const candidate: GameState = {
      ...base, squad: world.squad, lineup: startingClub === 'academy' ? resolveLineup(openingLineup, world.squad).lineup : openingLineup, league, freeAgents,
      ...(startingClub === 'academy' ? {
        staff: [newStaffMember(base, 'assistantCoach', randomName(makeRng((seed ^ 0x421acd12) >>> 0)))],
      } : {}),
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
    // Card week (#846, Labs): the career remembers it, with three picks owed and the first on show.
    if ((options.cardWeek || options.roguelite) && options.openAll) candidate.unlocks = { facilities: [...STARTING_FACILITIES] };
    const cardWeek = options.cardWeek || options.roguelite ? newCardWeek(seed) : undefined;
    let reference: GameState = { ...candidate, squad: fixed?.referenceSquad ?? candidate.squad };
    if (startingClub === 'academy') {
      const squad = allocation
        ? dealOpeningPlayers(seed, base.settings.difficulty, 'local', base.freeAgents).squad.map(p => p.player)
        : generateOpeningSquad(profile, seed, base.settings.difficulty);
      reference = { ...candidate, squad, lineup: autoPick(squad), staff: base.staff };
    }
    let career = candidate;
    if (options.roguelite) {
      const pin = !scenario && id === 'au' && options.deckVersionForQA !== 0;
      const deck = pin ? options.deckVersionForQA ?? LATEST_DECK_VERSION : 0;
      if (!validDeckVersion(deck)) throw new Error('Unknown Roguelite deck.');
      // Pin the context before any candidates (including reservations) are resolved.
      const roguelite: RogueliteCareer = {
        startingClub, ...(pin ? { deckVersion: deck } : {}),
        opening: { pack: [], library: [], remaining: [], picks: [], confirmed: false },
        ...(startingClub === 'local' ? { academyStartsFromSeason: 1, academyStarts: [] } : {}),
        ...(preset && participantId ? { mick: { preset, participantId, decision: 'pending' as const } } : {}),
      };
      career = { ...candidate, roguelite, cardWeek: { ...cardWeek!, starterLeft: 0, grants: 0 } };
      roguelite.opening = drawRogueliteOpening({ ...reference, roguelite }, seed, openingLibrary(undefined, deck), career, participantId);
    } else if (options.cardWeek) career = startCardWeek(candidate, cardWeek!);
    const problem = leagueCareerStateProblem(career);
    if (problem) throw new Error(problem.message);
    if (options.prologue) {
      const quote = previewLeagueEntry(career, profile.startingDivisionId);
      if (!quote.ok) throw new Error(quote.message);
      const accepted = acceptLeagueEntry(career, quote.preview);
      if (!accepted.ok) throw new Error(accepted.message);
      return accepted.state;
    }
    return career;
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
  if (!options.prologue && options.roguelite && options.startingClub === 'academy' && !academyClubUnlocked()) {
    return { ok: false, message: 'Earn the Academy Club goal in a Local roguelite career to start here.' };
  }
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
    if (options.prologue) {
      const receipt = reserveClub(options.prologue, slot, getSlotSummaries());
      if (!receipt.ok) return receipt;
      state.prologue = receipt.story;
    }
    if (!writeSlot(slot, state, expectedOriginal, !!options.roguelite || !!options.prologue, archive)) {
      return {ok: false as const, message: 'The new League career could not be saved. Check your storage and try again.'};
    }
    commitUndo();
    clearLiveMatch(slot);
    loadState(state);
    return {ok: true as const, state};
  };
  if (!options.prologue) return install();
  // Different destination slots have different writers. Only one tab can
  // claim the same licence across them, including on a retry after a crash.
  const handover = await withSlotWriter(1, PROLOGUE_KEY, install);
  return 'value' in handover ? handover.value : changed;
}
