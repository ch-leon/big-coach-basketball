import { profileAppearanceKey } from '../../data/playerAppearance';
import { difficultyMultipliers, WEEKS_PER_SEASON, type Difficulty } from '../../config';
import type { Player, Position } from '../../core/state';
import { generateFreeAgent, marketWage, overallRating, POSITIONS } from '../../data/player';
import { ACADEMY_SQUAD, type StartingClubId } from '../../data/roguelite';
import { admitOpeningSquad, freshCapAccount, publishedCap, salaryDemand, tierCap, tierForRank } from '../../systems/cap';
import { LINEUP_SLOTS } from '../../systems/lineup';
import { hashString, RIVAL_DEPTH_GAP, RIVAL_SQUAD_SIZE } from '../../systems/rivals';
import { makeRng, type Rng } from '../../utils/rng';
import { AU_PACK } from '../au';
import { AU_CAREER_PROFILE } from './au';
import { BIG_THREE_CAP, BIG_THREE_SQUAD_SIZE, bigThreeForProfile } from './bigThree';
import { pinnedOpeningV1 } from './pinnedOpening.v1';
import { CAPTAIN_ID, OPENING_CATALOGUE, RIVAL_REGULARS, type CanonicalPlayer } from './playerCatalogue';

interface RatedProfile {
  profile: CanonicalPlayer;
  rating: number;
  salary: number;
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
const stock = OPENING_CATALOGUE.map(entry => ({ profile: entry, rating: overallRating(entry), salary: salaryDemand(entry) }));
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
  return { fixed: [captain, standout], slots: [...positions.map(position => slot('player', firstGrade, position, eligible)),
    slot('player', firstGrade, undefined, eligible)] };
}

function academySlots(difficulty: Difficulty): Slot[] {
  const adjustment = difficultyMultipliers(difficulty).startRating;
  const academy = stock.filter(p => p.profile.cohort === 'academy');
  return [
    ...LINEUP_SLOTS.map(position => {
      const junior = ACADEMY_SQUAD.juniors.find(p => p.position === position);
      const target = (junior?.target ?? ACADEMY_SQUAD.starters.target) + adjustment;
      return slot('player', target, position, academy.filter(p => Math.abs(p.rating - target) <= 3.75
        && (junior ? p.profile.age === junior.age : p.profile.age >= ACADEMY_SQUAD.starters.ages[0] && p.profile.age <= ACADEMY_SQUAD.starters.ages[1])));
    }),
    ...ACADEMY_SQUAD.reserves.positions.map(position => {
      const target = ACADEMY_SQUAD.reserves.target + adjustment;
      return slot('player', target, position, academy.filter(p => Math.abs(p.rating - target) <= 3.75
        && p.profile.age >= ACADEMY_SQUAD.reserves.ages[0] && p.profile.age <= ACADEMY_SQUAD.reserves.ages[1]));
    }),
  ];
}

/** Find a complete deal. A later slot may move an earlier assignment along a chain of eligible alternatives. */
function assignSlots(slots: readonly Slot[], rng: Rng, preferCheaper: boolean): RatedProfile[] | undefined {
  const choices = slots.map((entry, index) => ({ index, options: entry.options.map(person => ({
    person, score: Math.abs(person.rating - entry.target) + rng.next() * 8 + (preferCheaper ? person.salary / 2500 : 0),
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

function makePerson(entry: CanonicalPlayer, seed: number, owner: string): OpeningPerson {
  const rng = makeRng((seed ^ hashString(`opening-contract:${entry.id}`)) >>> 0);
  return { profile: entry, player: {
    id: `opening:${seed.toString(36)}:${entry.id}`, catalogueId: entry.id, appearanceKey: profileAppearanceKey(entry.id),
    name: entry.name, age: entry.age, position: entry.position,
    stats: { ...entry.stats }, ceilings: { ...entry.ceilings }, traits: entry.traits.map(trait => ({ ...trait })),
    morale: owner !== 'player' && owner !== 'unsigned' ? 50 : rng.int(55, 85), injuryRisk: entry.injuryRisk, injuredWeeks: 0,
    xp: 0, level: 1, unspentPoints: 0, wage: marketWage(entry), contractWeeks: rng.int(1, 3) * WEEKS_PER_SEASON,
    career: { games: 0, tries: 0, tackles: 0, lineBreaks: 0 }, joinedSeason: 1,
  } };
}

const market = stock.filter(p => p.profile.cohort === 'market');
const clubStock = stock.filter(p => tiers.some(tier => tier === p.profile.cohort) && !regulars.has(p.profile.id));
function openingMarket(seed: number, desired: readonly Player[], occupied: ReadonlySet<string>): OpeningPerson[] {
  const rng = makeRng((seed ^ hashString('opening-market:1')) >>> 0);
  const available = new Set(market);
  const reference = desired.map(target => {
    const rating = overallRating(target);
    const salary = salaryDemand(target);
    const options = [...available].map(person => ({ person, score: Math.abs(person.rating - rating) * 1.8
      + Math.abs(person.salary - salary) / 2100 + Math.abs(person.profile.age - target.age) * 0.18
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
      && Math.abs(candidate.rating - person.rating) <= 1 && Math.abs(candidate.salary - person.salary) <= 2_000
      && Math.abs(candidate.profile.age - person.profile.age) <= 3);
    const selected = mix.pick([person, ...similar]);
    unsigned.delete(selected);
    return makePerson(selected.profile, seed, 'unsigned');
  });
}

/** Pure version-one draw. The setup caller supplies its existing market rolls to keep difficulty and Recruit balance. */
export function dealOpeningPlayers(seed: number, difficulty: Difficulty, start: StartingClubId,
  desiredMarket?: readonly Player[]): OpeningAllocation {
  const rng = makeRng((seed ^ hashString('opening-roster:1')) >>> 0);
  const local = start === 'local' ? localSlots(difficulty, rng) : { fixed: [], slots: academySlots(difficulty) };
  const slots = [...rivalSlots, ...local.slots];
  for (let attempt = 0; attempt < 8; attempt++) {
    const dealt = assignSlots(slots, rng, attempt >= 4);
    if (!dealt) break;
    const teams = new Map<string, RatedProfile[]>([['player', [...local.fixed]],
      ...Object.entries(RIVAL_REGULARS).map(([owner, id]): [string, RatedProfile[]] => [owner, [byId.get(id!)!]])]);
    slots.forEach(({ owner }, index) => teams.get(owner)!.push(dealt[index]!));
    const signed = new Map<string, OpeningPerson[]>();
    for (const [owner, entries] of teams) {
      const people = entries.map(person => makePerson(person.profile, seed, owner));
      const players = admitOpeningSquad(people.map(person => person.player), capByClub.get(owner)!);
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
  throw new Error(`Opening catalogue cannot supply a ${difficulty} ${start} career for seed ${seed}`);
}

export function pinnedOpeningScenario(key: keyof typeof pinnedOpeningV1): { seed: number; version: 1 } {
  const { seed, version } = pinnedOpeningV1[key];
  return { seed, version };
}

function signPinnedPeople(ids: readonly string[], seed: number, owner: string): OpeningPerson[] {
  const people = ids.map(id => makePerson(byId.get(id)!.profile, seed, owner));
  if (owner === 'unsigned') return people;
  const signed = admitOpeningSquad(people.map(person => person.player), capByClub.get(owner)!);
  if (!signed) throw new Error(`Pinned roster for ${owner} exceeds its cap`);
  return people.map(({ profile }, index) => ({ profile, player: signed[index]! }));
}

/** A detached team from the fixed AU world, without installing the rest of a career. */
export function pinnedRivalSquad(club: keyof typeof pinnedOpeningV1.playtest.rivals): Player[] {
  const { rivals, seed } = pinnedOpeningV1.playtest;
  return signPinnedPeople(rivals[club], seed, club).map(person => person.player);
}

export function usePinnedOpening(key: keyof typeof pinnedOpeningV1, cover?: 'ready' | 'thin'): OpeningAllocation & { referenceSquad?: Player[] } {
  const pinned = pinnedOpeningV1[key];
  const squad = cover && key === 'silverCity' ? pinnedOpeningV1.silverCity[cover] : pinned.squad;
  return {
    squad: signPinnedPeople(squad, pinned.seed, 'player'),
    ...(cover ? { referenceSquad: signPinnedPeople(pinned.squad, pinned.seed, 'player').map(person => person.player) } : {}),
    rivals: Object.fromEntries(Object.entries(pinned.rivals).map(([club, roster]) => [club, signPinnedPeople(roster, pinned.seed, club)])),
    freeAgents: signPinnedPeople(pinned.freeAgents, pinned.seed, 'unsigned'),
  };
}
