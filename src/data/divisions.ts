import { installPlayerHistory } from '../systems/playerCareer';
// Dormant regional world construction (#573). Calling this does not select a
// pack, replace a career, activate a calendar or apply financial rules.
import type { ContentPack } from '../content/pack';
import { activePack } from '../content';
import type { Player, Position, RivalClub } from '../core/state';
import { difficultyMultipliers, type Difficulty } from '../config';
import { generatePlayer, generatePlayerAround, POSITIONS } from './player';
import { createCompetitionInstance, competitionFixtureId, type CompetitionDefinition, type CompetitionInstance } from './competition';
import { generateRivalSquad, hashString, rivalSquadSeed, squadStrength, withGoldStar } from '../systems/rivals';
import { admitOpeningSquad, AI_OPENING_CASH, freshCapAccount, publishedCap, tierCap, tierForRank, type CapAccount } from '../systems/cap';
import { BIG_THREE_CAP, BIG_THREE_SQUAD_SIZE, bigThreeForProfile } from '../content/career/bigThree';
import { LINEUP_SLOTS } from '../systems/lineup';
import { ACADEMY_SQUAD, type StartingClubId } from './roguelite';
import { makeRng } from '../utils/rng';
import type { DivisionMetadata } from './competitionDivisions';
import type { CompetitionCalendarSlot } from './competitionCalendar';
export type { DivisionMetadata } from './competitionDivisions';

export type CareerClubIdentity = Omit<RivalClub, 'squad' | 'strength' | 'home'>;
export interface DivisionProfile {
  id: string;
  name: string;
  rank: number;
  regularRounds: number;
  regularSlots: readonly number[];
  finalsSlots: readonly number[];
  finalsSize: number;
  /** Initial generation target, not a budget or a measured balance result. */
  ratingMean: number;
  entrants: readonly { clubId: string; strength: number }[];
}
export interface RegionalCareerProfile {
  id: string;
  version: number;
  pack: string;
  slotCount: number;
  calendarSlots: readonly CompetitionCalendarSlot[];
  trialSlots: readonly [number, number];
  startingDivisionId: string;
  startingSquad: { firstGrade: number; depthGap: number; heroes: number; size: number };
  clubs: readonly CareerClubIdentity[];
  divisions: readonly DivisionProfile[];
}
export interface DivisionWorld {
  profile: { id: string; version: number; pack: string; startingDivisionId: string };
  clubs: RivalClub[];
  squad: Player[];
  divisions: DivisionMetadata[];
  instances: CompetitionInstance[];
  /** The Big Three this world was built with (#840). */
  bigThree?: Record<string, number>;
}
export interface DivisionPairing { round: number; homeId: string; awayId: string }

const present = (s: string): boolean => typeof s === 'string' && s.trim().length > 0;
const integer = (n: number, min: number, max = Number.MAX_SAFE_INTEGER): boolean => Number.isSafeInteger(n) && n >= min && n <= max;
const rating = (n: number): boolean => Number.isFinite(n) && n >= 1 && n <= 100;
const hex = /^#[0-9a-f]{6}$/i;
const powerOfTwo = (n: number): boolean => n >= 2 && Number.isInteger(Math.log2(n));

/** Validate authored membership before any players or fixtures are constructed. */
export function validateRegionalCareerProfile(profile: RegionalCareerProfile, pack: ContentPack): string[] {
  const problems: string[] = [];
  if (!present(profile.id) || !integer(profile.version, 1) || profile.pack !== pack.id || !integer(profile.slotCount, 1)) problems.push('career profile identity');
  if (profile.calendarSlots.length !== profile.slotCount || profile.calendarSlots.some((s, i) => s.id !== i + 1 || !['preseason', 'competition', 'rest'].includes(s.kind))) problems.push('career calendar');
  if (profile.trialSlots.length !== 2 || !profile.trialSlots.every((slot, index) => integer(slot, 1, profile.slotCount)
    && (index === 0 || slot > profile.trialSlots[index - 1]!) && profile.calendarSlots[slot - 1]?.kind === 'preseason')) problems.push('career trial dates');
  const clubIds = new Set<string>();
  for (const club of profile.clubs) {
    if (!present(club.id) || club.id === 'player' || clubIds.has(club.id) || !present(club.name)
      || club.colors.length !== 2 || !club.colors.every(c => hex.test(c))) problems.push('career club identity');
    clubIds.add(club.id);
  }
  const divisionIds = new Set<string>();
  const ranks = new Set<number>();
  const assigned = new Set<string>();
  for (const division of profile.divisions) {
    if (!present(division.id) || divisionIds.has(division.id) || !present(division.name)
      || !integer(division.rank, 0, profile.divisions.length - 1) || ranks.has(division.rank) || !rating(division.ratingMean)) problems.push('division identity/rank');
    divisionIds.add(division.id); ranks.add(division.rank);
    const count = division.entrants.length;
    if (count < 2 || count % 2 !== 0 || !integer(division.regularRounds, count - 1, 2 * (count - 1))) problems.push('division schedule');
    if (division.finalsSize !== 0 && (!powerOfTwo(division.finalsSize) || division.finalsSize > count)) problems.push('division finals');
    const finalsRounds = division.finalsSize ? Math.log2(division.finalsSize) : 0;
    if (division.regularRounds + finalsRounds > profile.slotCount) problems.push('division calendar capacity');
    const dates = [...division.regularSlots, ...division.finalsSlots];
    if (division.regularSlots.length !== division.regularRounds || division.finalsSlots.length !== finalsRounds
      || !dates.every((slot, i) => integer(slot, 1, profile.slotCount) && (i === 0 || slot > dates[i - 1]!)
        && profile.calendarSlots[slot - 1]?.kind === 'competition' && !profile.trialSlots.includes(slot))) problems.push('division stage dates');
    for (const entrant of division.entrants) {
      if ((entrant.clubId !== 'player' && !clubIds.has(entrant.clubId)) || assigned.has(entrant.clubId) || !rating(entrant.strength)) problems.push('division entrant ownership');
      assigned.add(entrant.clubId);
    }
  }
  const start = profile.divisions.find(d => d.id === profile.startingDivisionId);
  if (!start || start.rank !== 0 || !start.entrants.some(e => e.clubId === 'player')) problems.push('starting division');
  if (profile.divisions.length === 0 || assigned.size !== clubIds.size + 1 || !assigned.has('player') || [...clubIds].some(id => !assigned.has(id))) problems.push('career club coverage');
  const s = profile.startingSquad;
  if (!rating(s.firstGrade) || !integer(s.depthGap, 0) || s.firstGrade - s.depthGap < 1 || !integer(s.heroes, 0)
    || !integer(s.size, 1, pack.league.squadCap) || s.size < s.heroes + LINEUP_SLOTS.length) problems.push('starting squad');
  return problems;
}

/** A complete single round robin plus up to one mirrored return leg. The
 * explicit round bound replaces the legacy global season-length assumption. */
export function divisionPairings(clubIds: readonly string[], rounds: number, seed: number): DivisionPairing[] {
  const n = clubIds.length;
  if (n < 2 || n % 2 !== 0 || new Set(clubIds).size !== n || !clubIds.every(present)
    || !integer(rounds, n - 1, 2 * (n - 1)) || !integer(seed, 0, 0xffffffff)) throw new Error('Invalid division schedule');
  const ids = makeRng(seed).shuffle(clubIds);
  const firstLeg: DivisionPairing[][] = [];
  for (let round = 1; round < n; round++) {
    const games: DivisionPairing[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = ids[i]!; const b = ids[n - 1 - i]!;
      const homeFirst = (round + i) % 2 === 1;
      games.push({ round, homeId: homeFirst ? a : b, awayId: homeFirst ? b : a });
    }
    firstLeg.push(games);
    ids.splice(1, 0, ids.pop()!);
  }
  const fixtures = firstLeg.flat();
  for (let i = 0; i < rounds - (n - 1); i++) {
    for (const f of firstLeg[i]!) fixtures.push({ round: n + i, homeId: f.awayId, awayId: f.homeId });
  }
  return fixtures;
}

function divisionDefinition(profile: RegionalCareerProfile, division: DivisionProfile, pack: ContentPack): CompetitionDefinition {
  return {
    id: `${profile.id}:${division.id}`, version: profile.version, pack: profile.pack, name: division.name,
    format: { kind: 'league', finalsSize: division.finalsSize },
    minEntrants: division.entrants.length, maxEntrants: division.entrants.length, slotCount: profile.slotCount,
    stages: [
      { id: 'regular', name: 'League', kind: 'league', rounds: division.regularRounds, slotIds: [...division.regularSlots] },
      ...(division.finalsSize ? [{ id: 'finals', name: 'Finals', kind: 'knockout' as const, rounds: Math.log2(division.finalsSize), slotIds: [...division.finalsSlots] }] : []),
    ],
    matchRules: { ...pack.rules },
    lineup: { onField: pack.league.onField, benchSize: 4, minSquad: pack.league.squadMin, maxSquad: pack.league.squadCap },
    eligibility: { kind: 'open' }, venues: { rounds: 'home-away', final: 'neutral' },
    standings: { win: 2, draw: 1, loss: 0, tieBreakers: ['points-difference', 'points-for', 'head-to-head-points', 'frozen-order'] },
    drawnKnockout: 'seeded-draw', rewards: [],
  };
}

function streamSeed(seed: number, profileId: string, label: string): number {
  return (seed ^ hashString(`${profileId}:${label}`)) >>> 0;
}

function startingSquad(profile: RegionalCareerProfile, seed: number, difficulty: Difficulty): Player[] {
  const rng = makeRng(streamSeed(seed, profile.id, 'player-squad'));
  const starting = profile.startingSquad;
  const firstGrade = starting.firstGrade + difficultyMultipliers(difficulty).startRating;
  const depth = firstGrade - starting.depthGap;
  // The nine who start first (a star, then one first-grade man for each place in the nine),
  // then depth: one of each position, then spares. A small squad is just the front of this list.
  const plan: { target?: number; position?: Position }[] = [
    ...Array.from({ length: starting.heroes }, () => ({})),
    ...LINEUP_SLOTS.map(position => ({ target: firstGrade, position })),
    ...POSITIONS.map(position => ({ target: depth, position })),
  ];
  while (plan.length < starting.size) plan.push({ target: depth });
  plan.length = starting.size;
  const generated = rng.shuffle(plan).map(slot => ({
    ...(slot.target === undefined ? generatePlayer(rng, { quality: 'star' }) : generatePlayerAround(rng, slot.target, slot.position ? { position: slot.position } : {})),
    career: { games: 0, tries: 0, tackles: 0, lineBreaks: 0 }, joinedSeason: 1,
  }));
  return generated;
}

export function generateOpeningSquad(profile: RegionalCareerProfile, seed: number, difficulty: Difficulty,
  preset: StartingClubId = 'local'): Player[] {
  const rng = makeRng(streamSeed(seed, profile.id, 'academy-squad'));
  const adjustment = difficultyMultipliers(difficulty).startRating;
  const academyPlayer = (position: Position, isReserve: boolean): Player => {
    const junior = isReserve ? undefined : ACADEMY_SQUAD.juniors.find(prospect => prospect.position === position);
    const source = isReserve ? ACADEMY_SQUAD.reserves : ACADEMY_SQUAD.starters;
    const age = junior?.age ?? rng.int(source.ages[0], source.ages[1]);
    const target = (junior?.target ?? source.target) + adjustment;
    const player = generatePlayerAround(rng, target, { position, age });
    return { ...player, career: { games: 0, tries: 0, tackles: 0, lineBreaks: 0 }, joinedSeason: 1 };
  };
  const raw = preset === 'local' ? startingSquad(profile, seed, difficulty)
    : [...LINEUP_SLOTS.map(position => academyPlayer(position, false)),
      ...ACADEMY_SQUAD.reserves.positions.map(position => academyPlayer(position, true))];
  const rank = profile.divisions.find(d => d.id === profile.startingDivisionId)!.rank;
  const squad = admitOpeningSquad(raw.map(p => installPlayerHistory(p, 'player', { season: 1, week: 1 })), tierCap(tierForRank(rank)), 1);
  if (!squad) throw new Error('Opening squad does not fit the salary cap');
  return squad;
}

/** Construct only a new, dormant prototype world. The caller prepares/selects
 * the region first because existing player generators use its names and rules.
 * This function neither changes that selection nor writes to the career store.
 * Installing the result and routing its clock are separate activation work. */
export function createDivisionWorld(
  profile: RegionalCareerProfile,
  pack: ContentPack,
  seed: number,
  player: { name: string; colors: [string, string]; difficulty?: Difficulty; startingClub?: StartingClubId },
  opening?: { squad: Player[]; rivals: Readonly<Record<string, Player[]>>; clubNames: Readonly<Partial<Record<string, string>>> },
): DivisionWorld {
  const problems = validateRegionalCareerProfile(profile, pack);
  if (problems.length || activePack() !== pack || !integer(seed, 0, 0xffffffff) || !present(player.name)
    || player.colors.length !== 2 || !player.colors.every(c => hex.test(c))) throw new Error(`Invalid regional career: ${problems.join(', ') || 'active pack, seed or player'}`);
  const squad = opening?.squad.map(p => installPlayerHistory(p, 'player', { season: 1, week: 1 }))
    ?? generateOpeningSquad(profile, seed, player.difficulty ?? 'normal', player.startingClub);
  const targets = new Map(profile.divisions.flatMap(d => d.entrants.map(e => [e.clubId, e.strength] as const)));
  const tierOf = new Map(profile.divisions.flatMap(d => d.entrants.map(e => [e.clubId, tierForRank(d.rank)] as const)));
  const clubs: RivalClub[] = [{ id: 'player', name: player.name, colors: [...player.colors], strength: squadStrength(squad) }];
  // The Big Three (#840) carry a smaller, stronger squad under a bigger cap.
  const bigThree = bigThreeForProfile(profile.id);
  for (const identity of profile.clubs) {
    const target = targets.get(identity.id)!;
    const tier = tierOf.get(identity.id)!;
    const big = !!bigThree && identity.id in bigThree;
    const capAccount: CapAccount = big ? { ...freshCapAccount(tier), ...BIG_THREE_CAP } : freshCapAccount(tier);
    const players = opening ? opening.rivals[identity.id] : admitOpeningSquad(
      generateRivalSquad({ id: identity.id, strength: target }, rivalSquadSeed(streamSeed(seed, profile.id, 'rivals'), identity.id),
        ...(big ? [BIG_THREE_SQUAD_SIZE] : [])), big ? publishedCap(capAccount) : tierCap(tier), 1);
    if (!players) throw new Error(`Opening squad for ${identity.id} does not fit the ${tier} cap`);
    // A dealt squad gets its Gold star here, as a generated one does (Specials, #1584).
    const dealt = withGoldStar(players, { id: identity.id, strength: squadStrength(players) });
    clubs.push({ id: identity.id, name: opening?.clubNames[identity.id] ?? identity.name, colors: [...identity.colors], strength: squadStrength(dealt), squad: dealt.map(p => installPlayerHistory(p, identity.id, { season: 1, week: 1 })), cash: AI_OPENING_CASH, capAccount });
  }
  const schedule = buildDivisionSchedule(profile, pack, 1,
    Object.fromEntries(profile.divisions.map(d => [d.id, d.entrants.map(e => e.clubId)])), seed);
  // Preserve the dormant fresh-world public contract: activation owns dates.
  const instances = schedule.instances.map(i => ({ ...i, status: 'entered' as const, stageId: null,
    fixtures: i.fixtures.map(({ slot: _slot, ...f }) => ({ ...f, status: 'pending' as const })) }));
  return { ...schedule, clubs, squad, instances, ...(bigThree ? { bigThree } : {}) };
}


/** Complete canonical membership, keyed by stable league identity. */
export type LeagueFields = Readonly<Record<string, readonly string[]>>;
export type DivisionSchedule = Pick<DivisionWorld, 'profile' | 'divisions' | 'instances'>;

/** Schedule existing identities only. Local seeded streams never consume the career RNG. */
export function buildDivisionSchedule(profile: RegionalCareerProfile, pack: ContentPack, season: number,
  fields: LeagueFields, seed: number): DivisionSchedule {
  const clubIds = new Set(['player', ...profile.clubs.map(c => c.id)]);
  const chosen = Object.values(fields).flat();
  if (validateRegionalCareerProfile(profile, pack).length || !integer(season, 1) || !integer(seed, 0, 0xffffffff)
    || Object.keys(fields).length !== profile.divisions.length || Object.keys(fields).some(id => !profile.divisions.some(d => d.id === id))
    || profile.divisions.some(d => !Array.isArray(fields[d.id]) || fields[d.id]!.length !== d.entrants.length)
    || chosen.length !== clubIds.size || new Set(chosen).size !== chosen.length || chosen.some(id => !clubIds.has(id)))
    throw new Error('Invalid division fields or season');
  const divisions: DivisionMetadata[] = [];
  const instances = [...profile.divisions].sort((a, b) => a.rank - b.rank).map(division => {
    const instance = buildDivisionLeague(profile.id, division.id, divisionDefinition(profile, division, pack), season, fields[division.id]!, seed);
    divisions.push({ id: division.id, name: division.name, rank: division.rank, ratingMean: division.ratingMean, instanceId: instance.id });
    return instance;
  });
  return { profile: { id: profile.id, version: profile.version, pack: profile.pack, startingDivisionId: profile.startingDivisionId }, divisions, instances };
}

/** Draw regular rounds from authored or saved stage dates. Finals are drawn once results exist. */
export function buildDivisionLeague(profileId: string, divisionId: string, definition: CompetitionDefinition, season: number,
  entrantIds: readonly string[], seed: number): CompetitionInstance {
  const instance = createCompetitionInstance(definition, season, 0, entrantIds);
  const stage = instance.definition.stages[0]!;
  if (stage.kind !== 'league' || !stage.slotIds) throw new Error('Missing dated division league stage');
  const year = season === 1 ? '' : `:s${season}`;
  instance.tieOrder = makeRng(streamSeed(seed, profileId, `${divisionId}:standings${year}`)).shuffle(instance.entrantIds);
  instance.status = 'scheduled'; instance.stageId = stage.id;
  instance.fixtures = divisionPairings(instance.entrantIds, stage.rounds, streamSeed(seed, profileId, `${divisionId}:fixtures${year}`)).map((f, index) => ({
    ...f, id: competitionFixtureId(instance.id, index), competitionId: instance.id, stageId: stage.id, neutral: definition.venues.rounds === 'neutral',
    status: 'scheduled', slot: stage.slotIds![f.round - 1]!,
  }));
  return instance;
}

export function divisionTrialDefinitionId(profileId: string): string {
  return `${profileId}:trials`;
}

/** Two trial dates using the existing draw, with one home game per club. */
export function buildDivisionTrialFixtures(profileId: string, divisionId: string, league: CompetitionInstance, seed: number,
  firstOrdinal: number, definitions: readonly [CompetitionDefinition, CompetitionDefinition]): CompetitionInstance[] {
  const season = league.season;
  const label = season === 1 ? `${divisionId}:trials` : `${profileId}:${divisionId}:trials:s${season}`;
  const ids = makeRng((seed ^ hashString(label)) >>> 0).shuffle(league.entrantIds);
  const half = ids.length / 2;
  const trials: CompetitionInstance[] = [];
  for (const [round, definition] of definitions.entries()) {
    const stage = definition.stages[0]!;
    for (let i = 0; i < half; i++) {
      const homeId = round === 0 ? ids[i]! : ids[half + i]!;
      const awayId = round === 0 ? ids[half + i]! : ids[(i + 1) % half]!;
      const instance = createCompetitionInstance(definition, season, firstOrdinal + trials.length, [homeId, awayId]);
      instance.status = 'scheduled'; instance.stageId = stage.id;
      instance.fixtures = [{ id: competitionFixtureId(instance.id, 0), competitionId: instance.id, stageId: stage.id, round: 1,
        slot: stage.slotIds![0]!, homeId, awayId, neutral: definition.venues.rounds === 'neutral', status: 'scheduled' }];
      trials.push(instance);
    }
  }
  return trials;
}
