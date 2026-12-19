// Fixed, version-one people for Roguelite. They never enter the general stock.
// The draw tier prices the card. His actual skills set his rating and salary.
import type { CanonicalPlayer } from '../content/career/playerCatalogue';
import type { PlayerStats, Position } from '../core/state';
import { PLAYER_CARD_MARGIN, PLAYER_CARD_WEIGHT, SIGNATURE_TRAIT, type CardTier, type PlayerCardDef } from './cards';
import type { TraitId } from './traits';

export interface SpecialistCardDef extends PlayerCardDef {
  profile: CanonicalPlayer;
  signature: TraitId;
  strengths: readonly [keyof PlayerStats, keyof PlayerStats];
  weaknesses: readonly (keyof PlayerStats)[];
  role: string;
}

type Specialist = Pick<SpecialistCardDef, 'signature' | 'strengths' | 'weaknesses' | 'role'> & {
  key: string;
  title: string;
  tier: CardTier;
  position: Position;
  name: string;
  age: number;
  injuryRisk: number;
  stats: PlayerStats;
  ceilings: Partial<PlayerStats>;
};

const PROFILE_PREFIX = 'v1-card-week-offer-specialist-';

function specialist({ key, title, tier, position, name, age, injuryRisk, stats, ceilings, signature, strengths, weaknesses, role }: Specialist): SpecialistCardDef {
  return {
    id: 'specialist:' + key, title, tier, position, kind: 'player', family: 'Squad', type: 'Player',
    weight: PLAYER_CARD_WEIGHT[tier], margin: PLAYER_CARD_MARGIN[tier],
    profile: {
      id: PROFILE_PREFIX + key, cohort: 'card-week', name, age, position, injuryRisk, stats, ceilings: { ...stats, ...ceilings },
      traits: [{ id: signature, level: 1 }, ...(age >= 31 ? [{ id: 'veteran', level: 1 } as const] : [])],
    },
    signature, strengths, weaknesses, role,
  };
}

export const SPECIALISTS_ONE = [
  specialist({
    key: 'flying-winger', title: 'The Flying Winger', tier: 'rare', position: 'winger',
    name: 'Kye Windham', age: 22, injuryRisk: 20,
    stats: { speed: 86, strength: 48, stamina: 36, handling: 25, kicking: 16, footyIQ: 49 },
    ceilings: { speed: 99, strength: 59, stamina: 48, handling: 39, footyIQ: 62 },
    signature: 'jets', strengths: ['speed', 'footyIQ'], weaknesses: ['handling'], role: 'Put him outside a Playmaker.',
  }),
  specialist({
    key: 'human-wrecking-ball', title: 'The Human Wrecking Ball', tier: 'rare', position: 'prop',
    name: 'Iosefa Tuala', age: 26, injuryRisk: 25,
    stats: { speed: 47, strength: 85, stamina: 25, handling: 22, kicking: 14, footyIQ: 55 },
    ceilings: { speed: 59, strength: 97, stamina: 37, footyIQ: 67 },
    signature: 'wreckingBall', strengths: ['strength', 'footyIQ'], weaknesses: ['stamina'], role: 'Short bursts up front. Rotate early.',
  }),
  specialist({
    key: 'old-general', title: 'The Old General', tier: 'gold', position: 'halfback',
    name: 'Brett Arnott', age: 34, injuryRisk: 30,
    stats: { speed: 27, strength: 20, stamina: 22, handling: 57, kicking: 78, footyIQ: 82 },
    ceilings: { speed: 27, handling: 59, kicking: 79, footyIQ: 84 },
    signature: 'playmaker', strengths: ['footyIQ', 'kicking'], weaknesses: ['speed'], role: 'Runs the show. Little growth left.',
  }),
  specialist({
    key: 'wonderkid', title: 'The Wonderkid', tier: 'common', position: 'centre',
    name: 'Kobi Berrigan', age: 18, injuryRisk: 16,
    stats: { speed: 74, strength: 30, stamina: 24, handling: 52, kicking: 20, footyIQ: 32 },
    ceilings: { speed: 98, strength: 65, handling: 82, footyIQ: 72 },
    signature: 'finisher', strengths: ['speed', 'handling'], weaknesses: ['strength', 'footyIQ'], role: 'Grow him into a strike centre.',
  }),
  specialist({
    key: 'utility', title: 'The Utility', tier: 'common', position: 'five-eighth',
    name: 'Rory Hillier', age: 28, injuryRisk: 15,
    stats: { speed: 44, strength: 25, stamina: 24, handling: 48, kicking: 45, footyIQ: 47 },
    ceilings: { speed: 50, handling: 54, kicking: 52, footyIQ: 55 },
    signature: 'playmaker', strengths: ['handling', 'footyIQ'], weaknesses: ['speed'], role: 'Bench cover. Modest ceiling.',
  }),
] as const;

export const SPECIALISTS_EDGES = [
  specialist({
    key: 'sweeper', title: 'The Sweeper', tier: 'rare', position: 'fullback',
    name: 'Eli Cavanagh', age: 25, injuryRisk: 18,
    stats: { speed: 81, strength: 26, stamina: 42, handling: 46, kicking: 22, footyIQ: 59 },
    ceilings: { speed: 92, strength: 34, stamina: 56, handling: 59, footyIQ: 72 },
    signature: 'lastLine', strengths: ['speed', 'footyIQ'], weaknesses: ['strength'], role: 'Chase down breaks. Avoid heavy traffic.',
  }),
  specialist({
    key: 'support-runner', title: 'The Support Runner', tier: 'common', position: 'fullback',
    name: 'Tane Matangi', age: 23, injuryRisk: 15,
    stats: { speed: 55, strength: 38, stamina: 70, handling: 47, kicking: 11, footyIQ: 44 },
    ceilings: { speed: 67, strength: 50, stamina: 85, handling: 63, footyIQ: 60 },
    signature: 'jets', strengths: ['stamina', 'speed'], weaknesses: ['kicking'], role: 'Trail an Offload King prop.',
  }),
  specialist({
    key: 'corner-post', title: 'The Corner Post', tier: 'rare', position: 'winger',
    name: 'Manu Ropata', age: 27, injuryRisk: 20,
    stats: { speed: 57, strength: 34, stamina: 15, handling: 76, kicking: 17, footyIQ: 45 },
    ceilings: { speed: 65, strength: 46, stamina: 25, handling: 87, footyIQ: 58 },
    signature: 'finisher', strengths: ['handling', 'speed'], weaknesses: ['stamina'], role: 'Feed him near the line. Spare him repeat chases.',
  }),
  specialist({
    key: 'ball-hawk', title: 'The Ball Hawk', tier: 'rare', position: 'centre',
    name: 'Jesse Hallett', age: 26, injuryRisk: 18,
    stats: { speed: 35, strength: 48, stamina: 25, handling: 48, kicking: 19, footyIQ: 81 },
    ceilings: { speed: 46, strength: 61, handling: 61, footyIQ: 93 },
    signature: 'poacher', strengths: ['footyIQ', 'handling'], weaknesses: ['speed'], role: 'Pick off wide passes. Needs cover if he misses.',
  }),
  specialist({
    key: 'left-boot', title: 'The Left Boot', tier: 'gold', position: 'five-eighth',
    name: 'Lachie Kershaw', age: 28, injuryRisk: 18,
    stats: { speed: 50, strength: 15, stamina: 22, handling: 56, kicking: 83, footyIQ: 55 },
    ceilings: { speed: 58, handling: 65, kicking: 94, footyIQ: 66 },
    signature: 'bigBoot', strengths: ['kicking', 'handling'], weaknesses: ['strength'], role: 'Kick for territory. For Kick-pass, equip it and move him to halfback.',
  }),
  specialist({
    key: 'footwork-kid', title: 'The Footwork Kid', tier: 'common', position: 'centre',
    name: 'Niko Vailea', age: 20, injuryRisk: 17,
    stats: { speed: 77, strength: 24, stamina: 21, handling: 49, kicking: 12, footyIQ: 34 },
    ceilings: { speed: 91, strength: 38, handling: 64, footyIQ: 53 },
    signature: 'dancingFeet', strengths: ['speed', 'handling'], weaknesses: ['strength'], role: 'Isolate one defender in space.',
  }),
] as const;

export const SPECIALISTS_MIDDLE = [
  specialist({
    key: 'link-man', title: 'The Link Man', tier: 'rare', position: 'prop',
    name: 'Malik Tevita', age: 25, injuryRisk: 21,
    stats: { speed: 54, strength: 38, stamina: 58, handling: 79, kicking: 14, footyIQ: 62 },
    ceilings: { speed: 65, strength: 49, stamina: 72, handling: 90, footyIQ: 75 },
    signature: 'offloadKing', strengths: ['handling', 'footyIQ'], weaknesses: ['strength'], role: 'Keep a Jets fullback on his shoulder.',
  }),
  specialist({
    key: 'gatekeeper', title: 'The Gatekeeper', tier: 'rare', position: 'second-row',
    name: 'Ross Carmody', age: 28, injuryRisk: 22,
    stats: { speed: 27, strength: 82, stamina: 53, handling: 21, kicking: 14, footyIQ: 50 },
    ceilings: { speed: 34, strength: 91, stamina: 65, footyIQ: 62 },
    signature: 'brickWall', strengths: ['strength', 'stamina'], weaknesses: ['speed'], role: 'Shut down offloads in two-man tackles.',
  }),
  specialist({
    key: 'impact-prop', title: 'The Impact Prop', tier: 'common', position: 'prop',
    name: 'Sione Vaisala', age: 23, injuryRisk: 24,
    stats: { speed: 42, strength: 79, stamina: 19, handling: 19, kicking: 11, footyIQ: 44 },
    ceilings: { speed: 54, strength: 93, stamina: 33, footyIQ: 57 },
    signature: 'hitman', strengths: ['strength', 'speed'], weaknesses: ['stamina'], role: 'Short shifts off the bench. Line up the big hit.',
  }),
  specialist({
    key: 'apprentice', title: 'The Apprentice', tier: 'common', position: 'hooker',
    name: 'Ashton Whittam', age: 19, injuryRisk: 16,
    stats: { speed: 41, strength: 37, stamina: 62, handling: 60, kicking: 13, footyIQ: 25 },
    ceilings: { strength: 60, stamina: 83, handling: 79, footyIQ: 88 },
    signature: 'workhorse', strengths: ['stamina', 'handling'], weaknesses: ['footyIQ', 'kicking'], role: 'Train him at dummy-half.',
  }),
  specialist({
    key: 'dummy-half-sniper', title: 'The Dummy-Half Sniper', tier: 'rare', position: 'hooker',
    name: 'Eamon Riddell', age: 23, injuryRisk: 19,
    stats: { speed: 76, strength: 31, stamina: 31, handling: 78, kicking: 17, footyIQ: 72 },
    ceilings: { speed: 86, strength: 43, stamina: 45, handling: 91, footyIQ: 85 },
    signature: 'dancingFeet', strengths: ['speed', 'handling'], weaknesses: ['stamina', 'strength'], role: 'Scoot from dummy-half at a lone marker.',
  }),
  specialist({
    key: 'pocket-picker', title: 'The Pocket Picker', tier: 'common', position: 'hooker',
    name: 'Caleb Fahey', age: 25, injuryRisk: 15,
    stats: { speed: 34, strength: 24, stamina: 51, handling: 37, kicking: 16, footyIQ: 72 },
    ceilings: { strength: 38, stamina: 65, handling: 52, footyIQ: 86 },
    signature: 'pickpocket', strengths: ['footyIQ', 'stamina'], weaknesses: ['strength'], role: 'Strip the ball in a clean one-on-one.',
  }),
  specialist({
    key: 'wide-forward', title: 'The Wide Forward', tier: 'gold', position: 'second-row',
    name: 'Levi Tapueluelu', age: 26, injuryRisk: 21,
    stats: { speed: 84, strength: 55, stamina: 34, handling: 75, kicking: 16, footyIQ: 71 },
    ceilings: { speed: 96, strength: 64, stamina: 45, handling: 87, footyIQ: 82 },
    signature: 'dontArgue', strengths: ['speed', 'handling'], weaknesses: ['stamina', 'strength'], role: 'Carry wide and fend. Ordinary power inside.',
  }),
] as const;

const all = [...SPECIALISTS_ONE, ...SPECIALISTS_EDGES, ...SPECIALISTS_MIDDLE];
const specialists = new Map<string, SpecialistCardDef>(all.map(def => [def.id, def]));
const profiles = new Map(all.map(def => [def.profile.id, def]));
export const specialistByProfile = (id: string): SpecialistCardDef | undefined => profiles.get(id);

const titles = new Set(all.map(def => def.title));
export const isSpecialistTitle = (title: string): boolean => titles.has(title);
export const specialistById = (id: string): SpecialistCardDef | undefined => specialists.get(id);
export const isSpecialistProfile = (id?: string): boolean => id?.startsWith(PROFILE_PREFIX) ?? false;

/** Called on a resolved card. Ordinary and legacy cards still use the positional signature. */
export function recruitSignature(cardId: string, position: Position): TraitId {
  return specialistById(cardId)?.signature ?? SIGNATURE_TRAIT[position];
}
