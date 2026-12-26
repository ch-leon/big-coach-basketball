import { validCatalogueId } from '../data/playerCareer';
import { validAppearanceKey } from '../data/playerAppearance';
import { importHeight, importListSize, IMPORT_ABOVE_DIVISION, IMPORT_ABOVE_POOL, IMPORT_AGES, IMPORT_POOL } from '../data/imports';
import { withGrowth } from './growth';
import { overallRating, emptyTally, generatePlayerAround, POSITIONS, qualityFor, rollFreeAgentTarget, shownStats, type GenPlayerOpts } from '../data/player';
import { chooseIntakeProfileV1, INTAKE_CATALOGUE_VERSION, type IntakeSample } from '../content/career/intakeProfiles.v1';
import { TRAIT_IDS } from '../data/traits';
import { validSeasonStats } from './seasonStats';
import { poolTarget } from './freeagency';
import { emptyFinance, type GameState, type Player, type FinanceLine } from '../core/state';
import type { CatalogueAdmissions, CareerDate, ClubArrival, ClubDeparture, PlayerCareerHistory, PlayerPopulation, RetiredPlayerRecord } from '../data/playerCareer';
import { makeRng, type Rng } from '../utils/rng';

export const MARKET_SHORTLIST_SIZE = 12;
const MAX_PLAYER_ORDINAL = Number.MAX_SAFE_INTEGER - 1;

/** Legacy evidence establishes today's owner only, never an invented earlier club. */
export function observedHistory(player: Player, owner: string, date: CareerDate, arrival: ClubArrival = 'observed'): PlayerCareerHistory {
  return {
    spells: owner === 'unsigned' ? [] : [{ clubId: owner, start: { season: date.season, week: date.week }, arrival }],
    academyDiscountUsed: owner !== 'unsigned' || player.junior !== true || player.departed === true,
  };
}

/** Installation boundary for freshly generated rosters. Existing history is never reset. */
export function installPlayerHistory(player: Player, owner: string, date: CareerDate, arrival: ClubArrival = 'opening'): Player {
  return player.clubHistory ? player : { ...player, clubHistory: observedHistory(player, owner, date, arrival) };
}

export function initialPlayerPopulation(state: Pick<GameState, 'season' | 'squad' | 'freeAgents' | 'league'>): PlayerPopulation {
  const ids = new Set([...state.squad, ...state.freeAgents, ...state.league.clubs.flatMap(c => c.squad ?? [])].map(p => p.id));
  let nextPlayerOrdinal = 1;
  while (ids.has(`career-person:${nextPlayerOrdinal}`)) nextPlayerOrdinal++;
  return { schemaVersion: 1, shortlistIds: state.freeAgents.map(p => p.id), retired: [], nextPlayerOrdinal,
    lastMarketIntakeSeason: state.season, lastAcademyIntakeSeason: state.season };
}

/** A date-local stream: discovery never consumes the match or progression RNG. */
function marketSeed(state: Pick<GameState, 'season' | 'week' | 'clubId'>): number {
  return hashText(`market:${state.clubId}:${state.season}:${state.week}`);
}

function hashText(text: string): number {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

/**
 * The Bush Bus recruits (#998) a receipt from the career's season names: his id,
 * and the name of the player who found him. No field on the player: once the
 * season turns over the receipt is an old one and he is an ordinary pool player.
 */
export function missionFinds(state: Pick<GameState, 'season' | 'clubLoop'>): ReadonlyMap<string, string> {
  return new Map((state.clubLoop?.missions.log ?? []).flatMap(r => r.season === state.season && r.reward?.kind === 'recruit'
    ? [[r.reward.playerId, r.playerName] as const] : []));
}

function pinned(state: GameState, p: Player): boolean {
  return p.junior === true || p.departed === true || p.clubHistory?.spells.some(s => s.clubId === state.clubId) === true
    || missionFinds(state).has(p.id);
}

/** The rating the coach's division is built around, which holds still all season. 0 before there is one. */
function divisionRating(state: GameState): number {
  const { world, instances } = state.competitions ?? {};
  return world?.divisions.find(d => instances?.some(i => i.id === d.instanceId && i.entrantIds.includes(state.clubId)))?.ratingMean ?? 0;
}

/** What an import is made around: above the free agents and above the average side in the division, so he is worth a spot. */
export function importTarget(state: GameState): number {
  return Math.round(Math.max(poolTarget(state) + IMPORT_ABOVE_POOL, divisionRating(state) + IMPORT_ABOVE_DIVISION));
}

/** Good enough for the division the club is in now: a promoted club's scouts look past last year's imports. */
const importWorthListing = (state: GameState): ((p: Player) => boolean) => {
  const least = divisionRating(state) + IMPORT_ABOVE_DIVISION - IMPORT_ABOVE_POOL;
  return p => overallRating(p) >= least;
};

/** The unsigned imports on the list (data/imports.ts): as many as the Scout Office finds, in a season's own order, the men up to the division first. */
function listedImports(state: GameState): Set<string> {
  const worth = importWorthListing(state);
  const order = (p: Player): number => hashText(`imports:${state.season}:${p.id}`);
  const level = Math.max(0, ...state.facilities.filter(f => f.defId === 'scoutOffice').map(f => f.level));
  return new Set(state.freeAgents.filter(p => p.import && !pinned(state, p))
    .sort((a, b) => Number(worth(b)) - Number(worth(a)) || order(a) - order(b) || a.id.localeCompare(b.id))
    .slice(0, importListSize(level)).map(p => p.id));
}

export function discoveredFreeAgents(state: GameState): Player[] {
  const ids = new Set(state.playerPopulation.shortlistIds);
  const imports = listedImports(state);
  return state.freeAgents.filter(p => (p.import ? imports.has(p.id) : ids.has(p.id)) || pinned(state, p));
}

export function refreshMarketShortlist(state: GameState): GameState {
  const ordinary = state.freeAgents.filter(p => !pinned(state, p) && !p.import).map(p => p.id).sort();
  const shortlistIds = makeRng(marketSeed(state)).shuffle(ordinary).slice(0, MARKET_SHORTLIST_SIZE);
  return { ...state, playerPopulation: { ...state.playerPopulation, shortlistIds } };
}

/**
 * The scouts' shortlist (#993): the new faces first, the rest drawn from the
 * ordinary unsigned players already in the pool. Pinned players stay listed as now.
 */
export function shortlistWithNewFaces(state: GameState, newIds: readonly string[], rng: Rng): string[] {
  const fresh = new Set(newIds);
  const ordinary = state.freeAgents.filter(p => !pinned(state, p) && !p.import && !fresh.has(p.id)).map(p => p.id).sort();
  return [...newIds, ...rng.shuffle(ordinary)].slice(0, Math.max(MARKET_SHORTLIST_SIZE, newIds.length));
}

/** Canonical rosters alone determine ownership. Duplicate IDs are never resolved by order. */
function ownedPeople(state: GameState): { player: Player; owner: string }[] {
  return [...state.squad.map(player => ({ player, owner: state.clubId })),
    ...state.freeAgents.map(player => ({ player, owner: 'unsigned' })),
    ...state.league.clubs.flatMap(c => (c.squad ?? []).map(player => ({ player, owner: c.id })))];
}

export function ownerOf(state: GameState, id: string): string | undefined {
  const matches = ownedPeople(state).filter(({ player }) => player.id === id);
  if (matches.length > 1) throw new Error(`Duplicate player ownership: ${id}`);
  return matches[0]?.owner;
}

const dateOf = ({ season, week }: CareerDate): CareerDate => ({ season, week });
const compareDates = (a: CareerDate, b: CareerDate): number => a.season - b.season || a.week - b.week;
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const integer = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const validDate = (v: unknown): v is CareerDate => record(v) && integer(v.season, 1) && integer(v.week, 1);
const arrivals: readonly string[] = ['opening', 'observed', 'signing', 'transfer', 'emergency'];
const departures: readonly string[] = ['transfer', 'release', 'expiry', 'retirement'];

export function openClubSpell(player: Player, clubId: string, date: CareerDate, arrival: ClubArrival, transferFee?: number): Player {
  const history = player.clubHistory;
  if (!history || history.spells.some(s => !s.end)) throw new Error('Opening a club spell requires installed history with no open spell');
  const last = history.spells[history.spells.length - 1];
  if (!validDate(date) || (last?.end && compareDates(last.end, date) > 0) || last?.departure === 'retirement') throw new Error('Invalid club spell chronology');
  if (!clubId || clubId === 'unsigned' || !arrivals.includes(arrival) || (transferFee !== undefined && !integer(transferFee))) throw new Error('Invalid club arrival');
  return { ...player, clubHistory: { academyDiscountUsed: true, spells: [...history.spells,
    { clubId, start: dateOf(date), arrival, ...(transferFee === undefined ? {} : { transferFee }) }] } };
}

export function closeClubSpell(player: Player, date: CareerDate, departure: ClubDeparture): Player {
  const history = player.clubHistory;
  const open = history?.spells.filter(s => !s.end) ?? [];
  if (!history || open.length !== 1) throw new Error('Closing a club spell requires exactly one open spell');
  if (!validDate(date) || compareDates(open[0]!.start, date) > 0 || !departures.includes(departure)) throw new Error('Invalid club departure chronology');
  // Legs left short by the Concrete Classic are for his old club's next match.
  const { classicLegs: _legs, ...rest } = player;
  return { ...rest, clubHistory: { ...history, spells: history.spells.map(s => s === open[0] ? { ...s, end: dateOf(date), departure } : s) } };
}

function retiredRecord(player: Player, date: CareerDate): RetiredPlayerRecord {
  const p = player.clubHistory?.spells.some(s => !s.end) ? closeClubSpell(player, date, 'retirement') : player;
  if (!p.clubHistory) throw new Error('Retirement requires installed history');
  return structuredClone({ id: p.id, ...(p.catalogueId ? { catalogueId: p.catalogueId } : {}),
    ...(p.appearanceKey ? { appearanceKey: p.appearanceKey } : {}), name: p.name, age: p.age, position: p.position, heightCm: p.heightCm, stats: p.stats, ceilings: p.ceilings, traits: p.traits,
    ...(p.learnedCentre ? {learnedCentre:p.learnedCentre} : {}),
    ...(p.career === undefined ? {} : { career: p.career }), ...(p.seasonStats === undefined ? {} : { seasonStats: p.seasonStats }),
    ...(p.xp === undefined ? {} : { xp: p.xp }), ...(p.level === undefined ? {} : { level: p.level }),
    ...(p.unspentPoints === undefined ? {} : { unspentPoints: p.unspentPoints }), ...(p.joinedSeason === undefined ? {} : { joinedSeason: p.joinedSeason }),
    retiredAt: dateOf(date), clubHistory: p.clubHistory });
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => record(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : item);
}

/** The caller removes all retirees atomically from live rosters before archiving. */
export function archiveRetirees(state: GameState, players: readonly Player[], date: CareerDate): GameState {
  if (!validDate(date) || compareDates(date, state) > 0) throw new Error('Invalid retirement date');
  const retired = [...state.playerPopulation.retired];
  for (const player of players) {
    if (ownerOf(state, player.id) !== undefined) throw new Error(`Cannot archive live player: ${player.id}`);
    const next = retiredRecord(player, date);
    if (!validHistory(next.clubHistory, new Set([state.clubId, ...state.league.clubs.map(c => c.id)]), date, undefined)) throw new Error('Invalid retired history');
    const previous = retired.find(p => p.id === player.id);
    if (previous) {
      if (stableJson(previous) !== stableJson(next)) throw new Error(`Conflicting retirement: ${player.id}`);
    } else retired.push(next);
  }
  if (retired.length === state.playerPopulation.retired.length) return state;
  const ids = new Set(retired.map(p => p.id));
  return { ...state, playerPopulation: { ...state.playerPopulation, retired, shortlistIds: state.playerPopulation.shortlistIds.filter(id => !ids.has(id)) } };
}

/** Enough new imports to leave the scouts IMPORT_POOL worth listing, from a stream of their own. League careers only. */
function importSamples(state: GameState): IntakeSample[] {
  if (!state.competitions?.leagueCareer) return [];
  const known = state.freeAgents.filter(p => p.import && !pinned(state, p)).filter(importWorthListing(state)).length;
  const rng = makeRng(hashText(`import-intake:${state.competitions.leagueCareer.scheduleSeed}:${state.season}`));
  const target = importTarget(state);
  return Array.from({ length: Math.max(0, IMPORT_POOL - known) }, () => {
    const player = generatePlayerAround(rng, target, { age: rng.int(...IMPORT_AGES) });
    return { player: { ...player, import: true, heightCm: importHeight(rng, player.position) }, cohort: { kind: 'import', quality: qualityFor(target) } };
  });
}

/** A new career's first imports. Null when they could not be admitted. */
export function withOpeningImports(state: GameState): GameState | null {
  const batch = admitRecruitIntake(state, importSamples(state));
  return batch && { ...state, freeAgents: [...state.freeAgents, ...batch.players], playerPopulation: batch.playerPopulation };
}

/** Annual births are separate from discovery; the lifecycle owner calls this once. */
export function intakeUnsignedMarket(state: GameState): GameState {
  if (state.playerPopulation.lastMarketIntakeSeason >= state.season) return state;
  // Discovery pinning does not create a population deficit: alumni are ordinary unsigned people.
  const deficit = Math.max(0, MARKET_SHORTLIST_SIZE - state.freeAgents.filter(p => !p.junior && !p.import).length);
  const rng = makeRng(marketSeed({ ...state, week: 1 }) ^ 0x572a11);
  const target = poolTarget(state);
  const batch = admitRecruitIntake(state, [...Array.from({ length: deficit }, () => sampleMarketIntake(rng, target)), ...importSamples(state)]);
  if (!batch) return state;
  return { ...state, freeAgents: batch.players.length ? [...state.freeAgents, ...batch.players] : state.freeAgents,
    playerPopulation: { ...batch.playerPopulation, lastMarketIntakeSeason: state.season } };
}

function validHistory(value: unknown, clubs: Set<string>, now: CareerDate, owner: string | undefined): value is PlayerCareerHistory {
  if (!record(value) || !Array.isArray(value.spells) || typeof value.academyDiscountUsed !== 'boolean') return false;
  if ((owner !== undefined && owner !== 'unsigned' || value.spells.length > 0) && !value.academyDiscountUsed) return false;
  let previousEnd: CareerDate | undefined;
  let openOwner: string | undefined;
  for (let i = 0; i < value.spells.length; i++) {
    const spell: unknown = value.spells[i];
    if (!record(spell) || typeof spell.clubId !== 'string' || !clubs.has(spell.clubId) || !validDate(spell.start)
      || compareDates(spell.start, now) > 0 || typeof spell.arrival !== 'string' || !arrivals.includes(spell.arrival)
      || (spell.transferFee !== undefined && !integer(spell.transferFee)) || (previousEnd && compareDates(previousEnd, spell.start) > 0)) return false;
    if (spell.end === undefined) {
      if (spell.departure !== undefined || i !== value.spells.length - 1) return false;
      openOwner = spell.clubId;
    } else {
      if (!validDate(spell.end) || compareDates(spell.start, spell.end) > 0 || compareDates(spell.end, now) > 0
        || typeof spell.departure !== 'string' || !departures.includes(spell.departure)
        || (spell.departure === 'retirement' && (owner !== undefined || i !== value.spells.length - 1))) return false;
      previousEnd = spell.end;
    }
  }
  return openOwner === (owner === 'unsigned' ? undefined : owner);
}

function validRetired(p: unknown): p is RetiredPlayerRecord {
  if (!record(p) || typeof p.id !== 'string' || !p.id || typeof p.name !== 'string' || !p.name || !integer(p.age, 1)
    || !POSITIONS.includes(p.position as Player['position']) || !record(p.stats) || !record(p.ceilings) || !Array.isArray(p.traits)
    || (p.appearanceKey !== undefined && !validAppearanceKey(p.appearanceKey))) return false;
  const range = (v: unknown, lo: number, hi = Infinity): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  const stats = ['speed', 'strength', 'stamina', 'handling', 'shooting', 'hoopsIQ'];
  const ceilings = p.ceilings;
  const tally = (v: unknown): boolean => record(v) && Object.keys(emptyTally()).every(k => integer(v[k]));
  return stats.every(k => range((p.stats as Record<string, unknown>)[k], 1, 100))
    && Object.keys(ceilings).every(k => stats.includes(k) && range(ceilings[k], 1, 100))
    && shownStats(p.position as Player['position']).every(k => range(ceilings[k], 1, 100))
    && p.traits.every(t => record(t) && TRAIT_IDS.includes(t.id as typeof TRAIT_IDS[number]) && integer(t.level, 1, 3))
    && new Set(p.traits.map(t => t.id)).size === p.traits.length
    && (p.xp === undefined || range(p.xp, 0)) && (p.level === undefined || integer(p.level, 1))
    && (p.unspentPoints === undefined || integer(p.unspentPoints)) && (p.joinedSeason === undefined || integer(p.joinedSeason, 1))
    && (p.career === undefined || tally(p.career))
    && (p.seasonStats === undefined || validSeasonStats(p.seasonStats));
}

/** Strict boundary validation; metadata is never inferred or repaired on current saves. */
export function validatePlayerPopulation(state: GameState, historyUpperBound: CareerDate = state): string | null {
  if (state.league.clubs.some(c => c.id === state.clubId && c.squad?.length)) return 'Player club has a second roster';
  const population = state.playerPopulation;
  if (!record(population) || population.schemaVersion !== 1 || !Array.isArray(population.shortlistIds) || !Array.isArray(population.retired)
    || !integer(population.nextPlayerOrdinal, 1, MAX_PLAYER_ORDINAL)
    || !integer(population.lastMarketIntakeSeason, 1, state.season) || !integer(population.lastAcademyIntakeSeason, 1, state.season)) return 'Invalid player population metadata';
  const clubs = new Set([state.clubId, ...state.league.clubs.map(c => c.id)]);
  const catalogue = population.catalogue;
  if (catalogue !== undefined && (!record(catalogue)
    || (catalogue.openingVersion === undefined
      ? catalogue.openingSeed !== undefined || catalogue.intakeVersion !== INTAKE_CATALOGUE_VERSION
      : catalogue.openingVersion !== 1 || !integer(catalogue.openingSeed, 0, 0xffffffff))
    || (catalogue.intakeVersion !== undefined && catalogue.intakeVersion !== INTAKE_CATALOGUE_VERSION)
    || !Array.isArray(catalogue.admittedIds)
    || !catalogue.admittedIds.every(validCatalogueId) || new Set(catalogue.admittedIds).size !== catalogue.admittedIds.length)) {
    return 'Invalid player catalogue admissions';
  }
  const admitted = catalogue ? new Set(catalogue.admittedIds) : undefined;
  const encountered = new Set<string>();
  function recordCatalogue(player: Pick<Player, 'catalogueId'>): boolean {
    const key = player.catalogueId;
    if (key === undefined) return true;
    if (!admitted?.has(key) || encountered.has(key)) return false;
    encountered.add(key);
    return true;
  }
  const ids = new Set<string>(); const unsigned = new Set<string>();
  const live = ownedPeople(state);
  for (const { player, owner } of live) {
    if (!recordCatalogue(player)) return 'Invalid or duplicate player catalogue ownership';
    if (ids.has(player.id)) return 'Duplicate live player ownership';
    ids.add(player.id);
    if (owner === 'unsigned') unsigned.add(player.id);
    if (!validHistory(player.clubHistory, clubs, historyUpperBound, owner)) return 'Invalid player club history or current owner';
    if ((player.emergencyDealEndSeason !== undefined || player.emergencyForPlayerId !== undefined) && (!integer(player.emergencyDealEndSeason, state.season) || !player.deal || player.deal.endSeason !== player.emergencyDealEndSeason || player.deal.startSeason !== player.deal.endSeason || typeof player.emergencyForPlayerId !== 'string' || !player.emergencyForPlayerId || owner === 'unsigned' || player.clubHistory?.spells.slice(-1)[0]?.arrival !== 'emergency')) return 'Invalid emergency scholarship';
    if (!player.clubHistory.academyDiscountUsed && (owner !== 'unsigned' || !player.junior || player.departed)) return 'Invalid unused Academy discount';
  }
  if (new Set(population.shortlistIds).size !== population.shortlistIds.length || population.shortlistIds.some(id => typeof id !== 'string' || !unsigned.has(id))) return 'Invalid unsigned shortlist';
  for (const player of population.retired) {
    if (!validRetired(player) || !validDate(player.retiredAt) || compareDates(player.retiredAt, state) > 0
      || !validHistory(player.clubHistory, clubs, player.retiredAt, undefined)) return 'Invalid retired player record';
    if (!recordCatalogue(player)) return 'Invalid or duplicate player catalogue ownership';
    if (ids.has(player.id)) return 'Live/archive player collision';
    ids.add(player.id);
  }
  const scholarshipReceipts = new Set<string>();
  const known = [...live.map(x => x.player), ...population.retired];
  for (const { player, owner } of live) {
    if (player.emergencyDealEndSeason === undefined) continue;
    const receipt = `${owner}:${player.emergencyDealEndSeason}:${player.emergencyForPlayerId}`;
    const source = known.find(p => p.id === player.emergencyForPlayerId);
    const loss = source?.clubHistory?.spells.some(spell => spell.clubId === owner && spell.end?.season === player.emergencyDealEndSeason
      && (spell.departure === 'expiry' || spell.departure === 'retirement'));
    if (!loss || scholarshipReceipts.has(receipt)) return 'Invalid emergency vacancy receipt';
    scholarshipReceipts.add(receipt);
  }
  return null;
}

/** Book a player transaction in the same state as its ownership change. */
export function bookPlayerMovement(state: GameState, delta: number, line: FinanceLine, stamp: CareerDate = state): GameState {
  const finance = state.finance.some(f => f.season === stamp.season) ? state.finance : [...state.finance, emptyFinance(stamp.season)];
  return { ...state, money: state.money + delta, finance: finance.map(f => f.season === stamp.season ? { ...f, [line]: f[line] + delta } : f) };
}

/** Remove IDs that changed owner without changing anyone else's discovery. */
export function reconcileShortlist(state: GameState): GameState {
  const unsigned = new Set(state.freeAgents.map(p => p.id));
  return { ...state, playerPopulation: { ...state.playerPopulation, shortlistIds: state.playerPopulation.shortlistIds.filter(id => unsigned.has(id)) } };
}

/** Assign durable IDs to a complete generated batch, or admit nobody on exhaustion. */
export function admitGeneratedPeople(state: GameState, generated: readonly Player[], owner: string = 'unsigned', arrival: ClubArrival = 'opening'): { players: Player[]; playerPopulation: PlayerPopulation } | null {
  const ids = new Set([...ownedPeople(state).map(x => x.player.id), ...state.playerPopulation.retired.map(p => p.id)]);
  let nextPlayerOrdinal = state.playerPopulation.nextPlayerOrdinal;
  const players: Player[] = [];
  const saved = state.playerPopulation.catalogue;
  const admitted = new Set(saved?.admittedIds);
  for (const player of generated) {
    if (player.catalogueId !== undefined) {
      if (!validCatalogueId(player.catalogueId) || admitted.has(player.catalogueId)) return null;
      admitted.add(player.catalogueId);
    }
    while (nextPlayerOrdinal < MAX_PLAYER_ORDINAL && ids.has(`career-person:${nextPlayerOrdinal}`)) nextPlayerOrdinal++;
    if (nextPlayerOrdinal >= MAX_PLAYER_ORDINAL) return null;
    const id = `career-person:${nextPlayerOrdinal++}`; ids.add(id);
    players.push(installPlayerHistory(withGrowth({ ...player, id }, state.competitions?.leagueCareer?.scheduleSeed ?? 0, state.season), owner, state, arrival));
  }
  const catalogue = admitted.size === (saved?.admittedIds.length ?? 0) ? saved
    : { ...saved, intakeVersion: INTAKE_CATALOGUE_VERSION, admittedIds: [...admitted] } satisfies CatalogueAdmissions;
  return { players, playerPopulation: { ...state.playerPopulation, nextPlayerOrdinal, ...(catalogue ? { catalogue } : {}) } };
}

export function sampleMarketIntake(rng: Rng, target: number, options: Omit<GenPlayerOpts, 'quality'> = {}): IntakeSample {
  const own = rollFreeAgentTarget(rng, target);
  return { player: generatePlayerAround(rng, own, options), cohort: { kind: 'market', quality: qualityFor(own) } };
}

export function hasFixedRecruitIntake(state: GameState): boolean {
  return !!state.competitions?.leagueCareer && state.competitions.world?.profile.pack === 'au';
}

/** Select and admit the whole batch together. A preview only returns the candidate
 * population. The caller saves it with the players and its payment or receipt. */
export function admitRecruitIntake(state: GameState, samples: readonly IntakeSample[]): ReturnType<typeof admitGeneratedPeople> {
  const career = state.competitions?.leagueCareer;
  if (samples.length === 0 || !career || !hasFixedRecruitIntake(state)) {
    return admitGeneratedPeople(state, samples.map(sample => sample.player));
  }
  const saved = state.playerPopulation.catalogue;
  const admitted = new Set(saved?.admittedIds);
  const names = new Set(ownedPeople(state).map(({ player }) => player.name));
  const players = samples.map(sample => {
    const player = chooseIntakeProfileV1(sample, career.scheduleSeed, admitted, names);
    admitted.add(player.catalogueId);
    names.add(player.name);
    return player;
  });
  return admitGeneratedPeople(state, players);
}
