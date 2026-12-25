import { profileAppearanceKey } from '../../data/playerAppearance';
import { difficultyMultipliers, WEEKS_PER_SEASON, type Difficulty } from '../../config';
import type { Player, Position } from '../../core/state';
import { emptyTally, generateFreeAgent, marketWage, overallRating, POSITIONS } from '../../data/player';
import { admitOpeningSquad, freshCapAccount, publishedCap, playerWorth, tierCap, tierForRank } from '../../systems/cap';
import { styleFit } from '../../data/rivalClubs';
import { LINEUP_SLOTS } from '../../systems/lineup';
import { hashString, RIVAL_DEPTH_GAP, RIVAL_SQUAD_SIZE } from '../../systems/rivals';
import { IMPORT_AGES, IMPORT_SPOTS, importHeights } from '../../data/imports';
import { withGrowth } from '../../systems/growth';
import { makeRng, type Rng } from '../../utils/rng';
import { AU_PACK } from '../au';
import { AU_CAREER_PROFILE } from './au';
import { BIG_THREE_CAP, BIG_THREE_SQUAD_SIZE, bigThreeForProfile } from './bigThree';
import { CAPTAIN_ID, OPENING_CATALOGUE, RIVAL_REGULARS, type CanonicalPlayer } from './playerCatalogue';

interface RatedProfile {
  profile: CanonicalPlayer;
  rating: number;
  worth: number;
}

export interface OpeningPerson {
  profile: CanonicalPlayer;
  player: Player;
}
export interface OpeningAllocation {
  squad: OpeningPerson[];
  rivals: Record<string, OpeningPerson[]>;
  freeAgents: OpeningPerson[];
}

interface Slot {
  owner: string;
  target: number;
  options: readonly RatedProfile[];
}

const profile = AU_CAREER_PROFILE;
const bigThree = bigThreeForProfile(profile.id)!;
const tiers = ['local', 'championship', 'premier'] as const;
const stock = OPENING_CATALOGUE.map(entry => ({ profile: entry, rating: overallRating(entry), worth: playerWorth(entry) }));
const byId = new Map(stock.map(person => [person.profile.id, person]));
const regulars = new Set(Object.values(RIVAL_REGULARS));
const capByClub = new Map<string, number>();
const rivalSlots: Slot[] = [];

function slot(owner: string, target: number, position: Position | undefined, options: readonly RatedProfile[]): Slot {
  return { owner, target, options: options.filter(person => !position || person.profile.position === position) };
}

for (const division of profile.divisions) {
  const tier = tierForRank(division.rank);
  const pools = tiers.filter((_, index) => Math.abs(index - division.rank) <= 1);
  const eligible = stock.filter(person => pools.some(pool => pool === person.profile.cohort) && !regulars.has(person.profile.id));
  for (const { clubId, strength } of division.entrants) {
    const big = Object.prototype.hasOwnProperty.call(bigThree, clubId);
    capByClub.set(clubId, big ? publishedCap({ ...freshCapAccount(tier), ...BIG_THREE_CAP }) : tierCap(tier));
    if (clubId === 'player') continue;
    const locked = byId.get(RIVAL_REGULARS[clubId]!)!;
    const makeSlot = (target: number, position?: Position) => slot(clubId, target, position,
      eligible.filter(person => Math.abs(person.rating - target) <= 4.5));
    for (const position of POSITIONS) {
      if (position !== locked.profile.position) rivalSlots.push(makeSlot(strength - 1, position));
      rivalSlots.push(makeSlot(strength - RIVAL_DEPTH_GAP, position));
    }
    const size = big ? BIG_THREE_SQUAD_SIZE : RIVAL_SQUAD_SIZE;
    for (let i = POSITIONS.length * 2; i < size; i++) rivalSlots.push(makeSlot(strength - 1));
  }
}

/** The new club's bench sits this far under its starters. */
const LOCAL_DEPTH_GAP = 4;

function localSlots(difficulty: Difficulty, rng: Rng): { fixed: RatedProfile[]; slots: Slot[] } {
  const firstGrade = profile.startingSquad.firstGrade + difficultyMultipliers(difficulty).startRating;
  const captain = byId.get(CAPTAIN_ID)!;
  const standout = rng.pick(stock.filter(p => p.profile.cohort === 'standout'));
  const positions = [...LINEUP_SLOTS];
  for (const person of [captain, standout]) {
    const index = positions.indexOf(person.profile.position);
    if (index < 0) throw new Error(`No lineup slot for ${person.profile.id}`);
    positions.splice(index, 1);
  }
  const eligible = stock.filter(p => p.profile.cohort === 'local' && !regulars.has(p.profile.id) && Math.abs(p.rating - firstGrade) <= 3.75);
  const depth = stock.filter(p => p.profile.cohort === 'local' && !regulars.has(p.profile.id) && Math.abs(p.rating - (firstGrade - LOCAL_DEPTH_GAP)) <= 3.75);
  return { fixed: [captain, standout], slots: [...positions.map(position => slot('player', firstGrade, position, eligible)),
    ...LINEUP_SLOTS.map(position => slot('player', firstGrade - LOCAL_DEPTH_GAP, position, depth))] };
}

/** Find a complete deal. A later slot may move an earlier assignment along a chain of eligible alternatives. */
function assignSlots(slots: readonly Slot[], rng: Rng, preferCheaper: boolean): RatedProfile[] | undefined {
  const choices = slots.map((entry, index) => ({ index, options: entry.options.map(person => ({
    person, score: Math.abs(person.rating - entry.target) + rng.next() * 8 + (preferCheaper ? person.worth / 2500 : 0),
  })).sort((a, b) => a.score - b.score).map(({ person }) => person) }));
  choices.sort((a, b) => a.options.length - b.options.length);
  const owners = new Map<string, number>();
  const deals: RatedProfile[] = [];
  function place(index: number, visited: Set<string>): boolean {
    for (const person of choices[index]!.options) {
      const id = person.profile.id;
      if (visited.has(id)) continue;
      visited.add(id);
      const occupied = owners.get(id);
      if (occupied !== undefined && !place(occupied, visited)) continue;
      owners.set(id, index);
      deals[choices[index]!.index] = person;
      return true;
    }
    return false;
  }
  for (let index = 0; index < choices.length; index++) {
    if (!place(index, new Set())) return undefined;
  }
  return deals;
}

/**
 * Two men this close in rating may change clubs, and a club's trades together may add or cost
 * its best five and its whole squad no more than this, leaving out the regular it always has: a side
 * built for its style is no better a side.
 */
const SWAP_RATING = 3;

/**
 * Trades between the rivals, so each club ends up with the men who suit its style (#90). Every
 * trade is man for man at one position, near enough level in rating, leaves the two clubs
 * better suited between them and neither of them much better or worse; it stops when no trade does. No dice, and the coach's own squad
 * and who is left for Recruit do not change.
 */
function tradeForStyle(slots: readonly Slot[], dealt: readonly RatedProfile[]): RatedProfile[] {
  const deals = [...dealt];
  const byPosition = new Map<Position, number[]>();
  const squads = new Map<string, number[]>();
  slots.forEach(({ owner }, i) => {
    if (owner === 'player') return;
    squads.set(owner, [...(squads.get(owner) ?? []), i]);
    const position = deals[i]!.profile.position;
    byPosition.set(position, [...(byPosition.get(position) ?? []), i]);
  });
  /** The rating of a club's best five, and of all its men. */
  const worth = (owner: string): [number, number] => {
    const ratings = squads.get(owner)!.map((i) => deals[i]!.rating).sort((p, q) => q - p);
    const sum = (of: readonly number[]): number => of.reduce((n, r) => n + r, 0);
    return [sum(ratings.slice(0, LINEUP_SLOTS.length)), sum(ratings)];
  };
  const before = new Map([...squads.keys()].map((owner) => [owner, worth(owner)]));
  const level = (owner: string): boolean => worth(owner).every((n, i) => Math.abs(n - before.get(owner)![i]!) <= SWAP_RATING);
  for (const places of byPosition.values()) {
    for (let traded = true; traded;) {
      traded = false;
      for (const i of places) {
        for (const j of places) {
          const [a, b] = [deals[i]!, deals[j]!];
          const [x, y] = [slots[i]!, slots[j]!];
          if (j <= i || x.owner === y.owner || Math.abs(a.rating - b.rating) > SWAP_RATING) continue;
          const gain = styleFit(x.owner, b.profile) + styleFit(y.owner, a.profile) - styleFit(x.owner, a.profile) - styleFit(y.owner, b.profile);
          if (gain <= 1e-6 || !x.options.includes(b) || !y.options.includes(a)) continue;
          [deals[i], deals[j]] = [b, a];
          if (!level(x.owner) || !level(y.owner)) {
            [deals[i], deals[j]] = [a, b];
            continue;
          }
          traded = true;
        }
      }
    }
  }
  return deals;
}

function makePerson(entry: CanonicalPlayer, seed: number, owner: string): OpeningPerson {
  const rng = makeRng((seed ^ hashString(`opening-contract:${entry.id}`)) >>> 0);
  return { profile: entry, player: withGrowth({
    id: `opening:${seed.toString(36)}:${entry.id}`, catalogueId: entry.id, appearanceKey: profileAppearanceKey(entry.id),
    name: entry.name, age: entry.age, position: entry.position, heightCm: entry.heightCm,
    stats: { ...entry.stats }, ceilings: { ...entry.ceilings }, traits: entry.traits.map(trait => ({ ...trait })),
    morale: owner !== 'player' && owner !== 'unsigned' ? 50 : rng.int(55, 85), injuryRisk: entry.injuryRisk, injuredWeeks: 0,
    xp: 0, level: 1, unspentPoints: 0, wage: marketWage(entry), contractWeeks: rng.int(1, 3) * WEEKS_PER_SEASON,
    career: emptyTally(), joinedSeason: 1,
  }, seed, 1) };
}

/** Imports a rival opens with: none, one or two, by club and career. The coach's own squad opens with both spots free. */
const openingImports = (seed: number, owner: string): number => makeRng((seed ^ hashString(`opening-imports:${owner}`)) >>> 0).int(0, IMPORT_SPOTS);

/** Old enough, young enough and tall enough to be one of the men the scouts call an import. */
const fitsImport = (p: Player): boolean => p.age >= IMPORT_AGES[0] && p.age <= IMPORT_AGES[1] && p.heightCm >= importHeights(p.position)[0];

/** The squad signed under its cap, its best `imports` such men flagged and on one-season deals. A cap that cannot take the dearer deals has fewer. */
function admitWithImports(players: readonly Player[], cap: number, imports: number): Player[] | null {
  const best = new Set([...players].filter(fitsImport).sort((a, b) => overallRating(b) - overallRating(a) || a.id.localeCompare(b.id))
    .slice(0, imports).map(p => p.id));
  const squad = admitOpeningSquad(players.map(p => best.has(p.id) ? { ...p, import: true as const, contractWeeks: WEEKS_PER_SEASON } : p), cap);
  return squad ?? (imports > 0 ? admitWithImports(players, cap, imports - 1) : null);
}

const market = stock.filter(p => p.profile.cohort === 'market');
const clubStock = stock.filter(p => tiers.some(tier => tier === p.profile.cohort) && !regulars.has(p.profile.id));
function openingMarket(seed: number, desired: readonly Player[], occupied: ReadonlySet<string>): OpeningPerson[] {
  const rng = makeRng((seed ^ hashString('opening-market:1')) >>> 0);
  const available = new Set(market);
  const reference = desired.map(target => {
    const rating = overallRating(target);
    const worth = playerWorth(target);
    const options = [...available].map(person => ({ person, score: Math.abs(person.rating - rating) * 1.8
      + Math.abs(person.worth - worth) / 2100 + Math.abs(person.profile.age - target.age) * 0.18
      + (person.profile.position === target.position ? 0 : 9) + rng.next() * 5 }));
    const selected = options.reduce((best, item) => item.score < best.score ? item : best).person;
    available.delete(selected);
    return selected;
  });
  // Unplaced club players can enter Recruit when they fit the same position,
  // ability, age and price as the reference offer drawn above.
  const unsigned = new Set(clubStock.filter(person => !occupied.has(person.profile.id)));
  const mix = makeRng((seed ^ hashString('opening-market:1:unsigned')) >>> 0);
  return reference.map(person => {
    const similar = [...unsigned].filter(candidate => candidate.profile.position === person.profile.position
      && Math.abs(candidate.rating - person.rating) <= 1 && Math.abs(candidate.worth - person.worth) <= 2_000
      && Math.abs(candidate.profile.age - person.profile.age) <= 3);
    const selected = mix.pick([person, ...similar]);
    unsigned.delete(selected);
    return makePerson(selected.profile, seed, 'unsigned');
  });
}

/** Pure version-one draw. The setup caller supplies its existing market rolls to keep difficulty and Recruit balance. */
export function dealOpeningPlayers(seed: number, difficulty: Difficulty, 
  desiredMarket?: readonly Player[]): OpeningAllocation {
  const rng = makeRng((seed ^ hashString('opening-roster:1')) >>> 0);
  const local = localSlots(difficulty, rng);
  const slots = [...rivalSlots, ...local.slots];
  for (let attempt = 0; attempt < 8; attempt++) {
    const assigned = assignSlots(slots, rng, attempt >= 4);
    if (!assigned) break;
    const dealt = tradeForStyle(slots, assigned);
    const teams = new Map<string, RatedProfile[]>([['player', [...local.fixed]],
      ...Object.entries(RIVAL_REGULARS).map(([owner, id]): [string, RatedProfile[]] => [owner, [byId.get(id!)!]])]);
    slots.forEach(({ owner }, index) => teams.get(owner)!.push(dealt[index]!));
    const signed = new Map<string, OpeningPerson[]>();
    for (const [owner, entries] of teams) {
      const people = entries.map(person => makePerson(person.profile, seed, owner));
      const players = admitWithImports(people.map(person => person.player), capByClub.get(owner)!, owner === 'player' ? 0 : openingImports(seed, owner));
      if (!players) break;
      signed.set(owner, people.map(({ profile: entry }, index) => ({ profile: entry, player: players[index]! })));
    }
    if (signed.size !== teams.size) continue;
    const squad = signed.get('player')!;
    signed.delete('player');
    const marketRng = makeRng(seed);
    const targets = desiredMarket ?? Array.from({ length: 12 }, () => generateFreeAgent(marketRng, 52, { names: AU_PACK.names }));
    const occupied = new Set([...teams.values()].flatMap(team => team.map(person => person.profile.id)));
    return { squad, rivals: Object.fromEntries(signed), freeAgents: openingMarket(seed, targets, occupied) };
  }
  throw new Error(`Opening catalogue cannot supply a ${difficulty} career for seed ${seed}`);
}
