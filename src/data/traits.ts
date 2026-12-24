// src/data/traits.ts — the trait catalogue: rare special skills with a level I–III. Each one
// lifts a stat or two on match day (`traitStats`), and a few cost one. Pure data and helpers,
// shared by generation, the squad screens and the club's match sheets. No Phaser, no store.
import type { PlayerStats, Position } from '../core/state';
import type { CardTier } from './cards';
import type { Rng } from '../utils/rng';

export type TraitId =
  // With the ball
  | 'marksman' | 'dancingFeet' | 'jets' | 'playmaker' | 'wreckingBall' | 'lowBlockBully'
  // Without it
  | 'boardHog' | 'lastLine' | 'pickpocket' | 'brickWall' | 'poacher' | 'shadow'
  // Double-edged: something for something
  | 'hothead' | 'razzleDazzle' | 'gambler'
  // Meta (training, career, injuries)
  | 'sparkPlug' | 'workhorse' | 'youngGun' | 'veteran' | 'clubLegend' | 'injuryProne';

export type TraitLevel = 1 | 2 | 3;

export interface TraitInstance {
  id: TraitId;
  level: TraitLevel;
}

export type TraitGroup = 'attack' | 'defence' | 'edge' | 'meta';

export interface TraitDef {
  name: string;
  /** Badge label on a player card (3–5 characters). */
  short: string;
  group: TraitGroup;
  /** One line for the tooltip: what he is like. The match-day stats are added by `traitTip`. */
  blurb: string;
  /** Match-day stat points at level I (`LEVEL_MULT` scales them). */
  stats?: Readonly<Partial<PlayerStats>>;
  /** Positions it is rolled for most often; null = any. */
  fit: readonly Position[] | null;
  /** Rolled at generation (meta traits arrive by age / tenure instead). */
  pool: boolean;
  /** Worth warning about on a card (a downside). */
  bad?: boolean;
}

const GUARDS: readonly Position[] = ['PG', 'SG'];
const WINGS: readonly Position[] = ['SG', 'SF'];
const BIGS: readonly Position[] = ['PF', 'C'];

export const TRAITS: Readonly<Record<TraitId, TraitDef>> = {
  marksman: { name: 'Marksman', short: 'AIM', group: 'attack', blurb: 'Leave him open and it is already in', stats: { shooting: 6 }, fit: WINGS, pool: true },
  dancingFeet: { name: 'Dancing Feet', short: 'FEET', group: 'attack', blurb: 'Leaves defenders guarding thin air', stats: { handling: 6 }, fit: GUARDS, pool: true },
  jets: { name: 'Jets', short: 'JETS', group: 'attack', blurb: 'First man down the floor every time', stats: { speed: 6 }, fit: WINGS, pool: true },
  playmaker: { name: 'Playmaker', short: 'PLAY', group: 'attack', blurb: 'Sees the pass before the cutter does', stats: { handling: 3, hoopsIQ: 3 }, fit: ['PG'], pool: true },
  wreckingBall: { name: 'Wrecking Ball', short: 'WRECK', group: 'attack', blurb: 'Goes to the rim through people', stats: { strength: 6 }, fit: ['SF', 'PF'], pool: true },
  lowBlockBully: { name: 'Low Block Bully', short: 'BULLY', group: 'attack', blurb: 'Backs his man down until he is in the front row', stats: { strength: 4, shooting: 2 }, fit: BIGS, pool: true },
  boardHog: { name: 'Board Hog', short: 'BOARD', group: 'defence', blurb: 'Every miss is his ball', stats: { strength: 4, hoopsIQ: 2 }, fit: BIGS, pool: true },
  lastLine: { name: 'Last Line', short: 'LAST', group: 'defence', blurb: 'Always back at the rim when it matters', stats: { speed: 2, hoopsIQ: 4 }, fit: BIGS, pool: true },
  pickpocket: { name: 'Pickpocket', short: 'PICK', group: 'defence', blurb: 'Count your fingers after you dribble past', stats: { hoopsIQ: 4, handling: 2 }, fit: GUARDS, pool: true },
  brickWall: { name: 'Brick Wall', short: 'WALL', group: 'defence', blurb: 'Nobody moves him, nobody goes around him', stats: { strength: 6 }, fit: BIGS, pool: true },
  poacher: { name: 'Poacher', short: 'POACH', group: 'defence', blurb: 'Lives in the passing lanes', stats: { speed: 3, hoopsIQ: 3 }, fit: WINGS, pool: true },
  shadow: { name: 'Shadow', short: 'SHAD', group: 'defence', blurb: 'Follows his man to the drinks table', stats: { speed: 4, stamina: 4 }, fit: ['SG', 'SF'], pool: true },
  hothead: { name: 'Hothead', short: 'HOT', group: 'edge', blurb: 'Plays angry, thinks later', stats: { strength: 8, hoopsIQ: -6 }, fit: BIGS, pool: true, bad: true },
  razzleDazzle: { name: 'Razzle Dazzle', short: 'RAZZ', group: 'edge', blurb: 'Behind the back, sometimes to a teammate', stats: { handling: 8, hoopsIQ: -6 }, fit: GUARDS, pool: true, bad: true },
  gambler: { name: 'Gambler', short: 'GAMB', group: 'edge', blurb: 'Goes for every steal, including the ones that are not there', stats: { speed: 7, hoopsIQ: -5 }, fit: WINGS, pool: true, bad: true },
  sparkPlug: { name: 'Spark Plug', short: 'SPARK', group: 'meta', blurb: 'Never seems to get tired', stats: { stamina: 10 }, fit: null, pool: true },
  workhorse: { name: 'Workhorse', short: 'WORK', group: 'meta', blurb: 'Trains harder (×1.2 at I)', fit: null, pool: true },
  youngGun: { name: 'Young Gun', short: 'YNG', group: 'meta', blurb: 'Develops quickly (training ×1.3)', fit: null, pool: false },
  veteran: { name: 'Veteran', short: 'VET', group: 'meta', blurb: 'Been around', fit: null, pool: false },
  clubLegend: { name: 'Club Legend', short: 'LEG', group: 'meta', blurb: 'Club legend', fit: null, pool: false },
  injuryProne: { name: 'Injury Prone', short: 'INJ', group: 'meta', blurb: 'More likely to be hurt', fit: null, pool: false, bad: true },
};

export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];
/** Traits a generated player can roll. */
export const POOL_IDS: readonly TraitId[] = TRAIT_IDS.filter((id) => TRAITS[id].pool);

/** Level scales the trait's base bonus: I ×1.0 · II ×1.6 · III ×2.2. */
export const LEVEL_MULT: Readonly<Record<TraitLevel, number>> = { 1: 1, 2: 1.6, 3: 2.2 };
export const ROMAN: Readonly<Record<TraitLevel, string>> = { 1: 'I', 2: 'II', 3: 'III' };

export const isTraitId = (s: string): s is TraitId => s in TRAITS;

export function hasTrait(traits: readonly TraitInstance[] | undefined, id: TraitId): boolean {
  return traits?.some((t) => t.id === id) ?? false;
}

/** 0 when absent, else 1–3. */
export function traitLevel(traits: readonly TraitInstance[] | undefined, id: TraitId): 0 | TraitLevel {
  return traits?.find((t) => t.id === id)?.level ?? 0;
}

/** The level multiplier for a trait the player has, or 0. */
export function traitBoost(traits: readonly TraitInstance[] | undefined, id: TraitId): number {
  const l = traitLevel(traits, id);
  return l === 0 ? 0 : LEVEL_MULT[l];
}

/** "Dancing Feet II" — how a firing trait is announced. */
export function traitLabel(t: TraitInstance): string {
  return `${TRAITS[t.id].name} ${ROMAN[t.level]}`;
}

/**
 * The card design's tier a trait level shows as (specials.md, Tiers; ui-cards.md):
 * I is Common, II is Rare, III is Gold. Display only: no rule reads it, it is the level, shown.
 */
export const TRAIT_TIERS: Readonly<Record<TraitLevel, CardTier>> = { 1: 'common', 2: 'rare', 3: 'gold' };
export const TIER_NAMES: Readonly<Record<CardTier, 'Common' | 'Rare' | 'Gold'>> = { common: 'Common', rare: 'Rare', gold: 'Gold' };

/** The tier a level shows as: 'common', 'rare' or 'gold'. */
export function traitTier(level: TraitLevel): CardTier {
  return TRAIT_TIERS[level];
}

/** "Common", "Rare" or "Gold", for a label or a tooltip. */
export function traitTierLabel(level: TraitLevel): 'Common' | 'Rare' | 'Gold' {
  return TIER_NAMES[traitTier(level)];
}

/**
 * A player card's tier (specials.md, Tiers): his best trait's, counting only traits with no
 * downside, so a Hothead III is not a Gold frame. Undefined when he has none to count.
 */
export function playerTraitTier(traits: readonly TraitInstance[]): CardTier | undefined {
  const levels = traits.filter((t) => isTraitId(t.id) && !TRAITS[t.id].bad).map((t) => t.level);
  return levels.length > 0 ? traitTier(Math.max(...levels) as TraitLevel) : undefined;
}

/** "Wrecking Ball II" → the trait and its level; a bare name ("Marksman") is level I. Null for anything else. */
export function traitOfLabel(label: string): TraitInstance | null {
  for (const id of TRAIT_IDS) {
    const name = TRAITS[id].name;
    if (label === name) return { id, level: 1 };
    if (!label.startsWith(`${name} `)) continue;
    const level = ([1, 2, 3] as const).find((l) => ROMAN[l] === label.slice(name.length + 1));
    if (level) return { id, level };
  }
  return null;
}

/** The trait to lead with: the highest level, catalogue order breaking ties. Null when he has none. */
export function headlineTrait(traits: readonly TraitInstance[]): TraitInstance | null {
  let best: TraitInstance | null = null;
  for (const t of traits) {
    if (!isTraitId(t.id)) continue;
    if (!best || t.level > best.level || (t.level === best.level && TRAIT_IDS.indexOf(t.id) < TRAIT_IDS.indexOf(best.id))) best = t;
  }
  return best;
}

const STAT_WORDS: Readonly<Record<keyof PlayerStats, string>> = {
  speed: 'Speed', strength: 'Strength', stamina: 'Stamina', handling: 'Handling', shooting: 'Shooting', hoopsIQ: 'Hoops IQ',
};

/** A trait's match-day stat points at a level, whole numbers. */
export function traitGains(t: TraitInstance): Partial<PlayerStats> {
  const stats = TRAITS[t.id]?.stats ?? {};
  return Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Math.round(v * LEVEL_MULT[t.level])]));
}

/** His stats on match day, every trait counted, kept within 1 to 100. */
export function traitStats(stats: PlayerStats, traits: readonly TraitInstance[] | undefined): PlayerStats {
  const out = { ...stats };
  for (const t of traits ?? []) for (const [k, v] of Object.entries(traitGains(t)) as [keyof PlayerStats, number][]) out[k] += v;
  for (const k of Object.keys(out) as (keyof PlayerStats)[]) out[k] = Math.max(1, Math.min(100, out[k]));
  return out;
}

/** The player-page line: the blurb, and what it is worth on match day. */
export function traitTip(id: TraitId, level: TraitLevel = 1): string {
  const gains = Object.entries(traitGains({ id, level })) as [keyof PlayerStats, number][];
  const text = gains.map(([k, v]) => `${v > 0 ? '+' : '−'}${Math.abs(v)} ${STAT_WORDS[k]}`).join(', ');
  return text ? `${TRAITS[id].blurb}. ${text} in matches` : TRAITS[id].blurb;
}

/** Add a trait, or raise its level if already held (never above III). */
export function withTrait(traits: readonly TraitInstance[], id: TraitId, level: TraitLevel = 1): TraitInstance[] {
  const i = traits.findIndex((t) => t.id === id);
  if (i < 0) return [...traits, { id, level }];
  const cur = traits[i]!;
  if (cur.level >= level) return [...traits];
  return traits.map((t, k) => (k === i ? { id, level } : t));
}

export function withoutTrait(traits: readonly TraitInstance[], id: TraitId): TraitInstance[] {
  return traits.filter((t) => t.id !== id);
}

// ── Generation ───────────────────────────────────────────────────────────────

export type TraitQuality = 'rookie' | 'average' | 'star';

/**
 * How many traits a generated player rolls, by quality: cumulative odds of
 * 0 / 1 / 2 / 3 / 4. Average players follow the design doc (55 / 30 / 12 / 3);
 * rookies have fewer, stars are the superstars with several.
 */
export const TRAIT_COUNT_ODDS: Readonly<Record<TraitQuality, readonly number[]>> = {
  rookie: [0.7, 0.95, 1, 1, 1],
  average: [0.55, 0.85, 0.97, 0.995, 1],
  star: [0.3, 0.65, 0.88, 0.97, 1],
};
/** Generation gives level I or (this often) level II; III is trained. */
export const LEVEL_TWO_CHANCE = 0.25;
/** A position-fit trait is this many times as likely as an off-position one. */
const FIT_WEIGHT = 3;

export function rollTraitCount(roll01: number, quality: TraitQuality): number {
  const odds = TRAIT_COUNT_ODDS[quality];
  for (let n = 0; n < odds.length; n++) if (roll01 < odds[n]!) return n;
  return odds.length - 1;
}

/**
 * Roll a generated player's traits: how many (by quality), which (weighted to
 * the position, never a repeat) and what level. Every draw routes through `rng`.
 */
export function rollTraits(rng: Rng, position: Position, quality: TraitQuality): TraitInstance[] {
  const n = rollTraitCount(rng.next(), quality);
  const out: TraitInstance[] = [];
  const left = [...POOL_IDS];
  for (let i = 0; i < n && left.length > 0; i++) {
    const weights = left.map((id) => (TRAITS[id].fit === null || TRAITS[id].fit!.includes(position) ? FIT_WEIGHT : 1));
    let r = rng.next() * weights.reduce((a, b) => a + b, 0);
    let k = 0;
    for (; k < left.length - 1; k++) {
      r -= weights[k]!;
      if (r < 0) break;
    }
    const id = left.splice(k, 1)[0]!;
    out.push({ id, level: rng.next() < LEVEL_TWO_CHANCE ? 2 : 1 });
  }
  return out;
}

// ── Rival stars (specials.md, Tiers; D3) ──────────────────────────────────────

/** A rival club this strong or stronger has a Gold star: its best player holds one trait at III. */
export const GOLD_STAR_STRENGTH = 70;

/** A trait worth raising to Gold on a rival star: one that plays on the field and has no downside. */
const goldWorthy = (id: TraitId): boolean => TRAITS[id].pool && !TRAITS[id].bad && TRAITS[id].group !== 'meta';

/**
 * A rival star's traits with one raised to III (specials.md, Tiers; D3). His best trait that plays
 * on the field and has no downside is raised (the highest level; a tie drawn from `seed`). With none,
 * he is given one that fits his position, drawn from `seed`, at III. No dice: the same seed (the
 * club's) gives the same trait every time. A new list.
 */
export function withGoldStarTrait(position: Position, traits: readonly TraitInstance[], seed: number): TraitInstance[] {
  const own = traits.filter((t) => isTraitId(t.id) && goldWorthy(t.id));
  const pick = <T>(xs: readonly T[]): T => xs[(seed >>> 0) % xs.length]!;
  if (own.length > 0) {
    const top = Math.max(...own.map((t) => t.level));
    return withTrait(traits, pick(own.filter((t) => t.level === top)).id, 3);
  }
  const fits = POOL_IDS.filter((id) => goldWorthy(id) && (TRAITS[id].fit === null || TRAITS[id].fit!.includes(position)));
  return withTrait(traits, pick(fits.length > 0 ? fits : POOL_IDS.filter(goldWorthy)), 3);
}

/** The index of a side's best man (`score`, the first on a tie), or -1 for nobody. */
export function goldStarIndex<T>(men: readonly T[], score: (m: T) => number): number {
  let best = -1;
  men.forEach((m, i) => { if (best < 0 || score(m) > score(men[best]!)) best = i; });
  return best;
}
