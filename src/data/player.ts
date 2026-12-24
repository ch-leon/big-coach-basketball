// src/data/player.ts — Player generator + pure helpers. See BAK-166.
// The Player/PlayerStats/Position/Trait TYPES live in ../core/state (ARCHITECTURE
// §4) — imported here, never redefined. Pure TypeScript, no Phaser.

import type { Player, Position, PlayerStats, StatTally } from '../core/state';
import type { Rng } from '../utils/rng';
import { WEEKS_PER_SEASON, STAT_MAX, STAR_BANDS } from '../config';
import { createCeilings } from '../systems/potential';
import { heightBand } from '../match/hoops/sheets';
import { randomName } from './names';
import { rollTraits, withTrait } from './traits';

/** The five positions, in the order a side lines up. */
export const POSITIONS: readonly Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];

/** Position labels for tiles and badges. */
export const POSITION_SHORT: Readonly<Record<Position, string>> = { PG: 'PG', SG: 'SG', SF: 'SF', PF: 'PF', C: 'C' };

const POSITION_NAMES: Readonly<Record<Position, string>> = {
  PG: 'Point guard', SG: 'Shooting guard', SF: 'Small forward', PF: 'Power forward', C: 'Centre',
};
/** A position in words: "Point guard". */
export function positionLabel(pos: string): string {
  return POSITION_NAMES[pos as Position] ?? pos;
}
/** The same mid-sentence: "point guard". */
export const positionWord = (pos: string): string => positionLabel(pos).toLowerCase();

export type PositionGroup = 'guards' | 'forwards' | 'centres';

export const POSITION_GROUPS: Readonly<Record<Position, PositionGroup>> = {
  PG: 'guards', SG: 'guards', SF: 'forwards', PF: 'forwards', C: 'centres',
};

const SHOWN_STATS: Readonly<Record<PositionGroup, readonly (keyof PlayerStats)[]>> = {
  guards: ['handling', 'shooting', 'speed', 'hoopsIQ'],
  forwards: ['shooting', 'strength', 'speed', 'hoopsIQ'],
  centres: ['strength', 'stamina', 'speed', 'hoopsIQ'],
};

/** Order is also the order of the four bars on the player page. */
export function shownStats(position: Position): readonly (keyof PlayerStats)[] {
  return SHOWN_STATS[POSITION_GROUPS[position]];
}

/** A height for the position, cm, from the match's own bands. */
export function rollHeight(rng: Rng, position: Position): number {
  return rng.int(...heightBand(position));
}

/** Off-role stats remain usable in matches, but start low regardless of quality. */
export const HIDDEN_STAT_BAND = [35, 50] as const;

/** Preserve the created off-role values when a generator replaces shown stats. */
export function withShownStats(position: Position, created: PlayerStats, rolled: PlayerStats): PlayerStats {
  const stats = { ...created };
  for (const key of shownStats(position)) stats[key] = rolled[key];
  return stats;
}

/** A record with nothing on it. */
export const emptyTally = (): StatTally => ({ games: 0, points: 0, rebounds: 0, assists: 0, steals: 0, blocks: 0, threes: 0 });

export type Quality = 'rookie' | 'average' | 'star';

export interface GenPlayerOpts {
  age?: number; // else rng.int(17,36)
  position?: Position; // else rng.pick(POSITIONS)
  quality?: Quality; // default 'average'
  /** Explicit inputs for saved offers, which can be migrated before the career's pack is selected. */
  names?: Parameters<typeof randomName>[1];
  seasonWeeks?: number;
}

/** Stat roll bands per quality: [lo, hi] each stat is rolled within. */
const QUALITY_BANDS: Record<Quality, readonly [number, number]> = {
  rookie: [30, 55],
  average: [45, 75],
  star: [68, 92],
};

const clampStat = (n: number): number => Math.max(1, Math.min(STAT_MAX, n));

/** Weekly market wage per point of overall, and the floor (tuned: a squad of 20 ≈ $18k/wk vs BAK-188 income scales). */
export const WAGE_PER_OVERALL = 15;
export const WAGE_BASE = 100;
/**
 * Above this overall the wage gains a premium of WAGE_PREMIUM × (points above)²
 * a week (N6, #167), so a star costs far more than a first-grader: 55 $925,
 * 60 $1,050, 70 $1,600, 80 $2,550, 85 $3,175, 90 $3,900. Below it the wage is
 * the old straight line, so depth players and juniors cost what they did.
 */
export const WAGE_PREMIUM_FROM = 55;
export const WAGE_PREMIUM = 2;

/** The weekly market wage for an overall rating (the curve above). */
export function wageForOverall(overall: number): number {
  const above = Math.max(0, overall - WAGE_PREMIUM_FROM);
  return Math.round(overall * WAGE_PER_OVERALL + WAGE_BASE + above * above * WAGE_PREMIUM);
}

/**
 * A player's weekly market wage for their overall: what they are generated on,
 * what rivals' salary cap counts and what a renewal asks (#146: the one copy;
 * contracts.ts and rivals.ts re-export it).
 */
export function marketWage(p: Pick<Player, 'stats' | 'position'>): number {
  return wageForOverall(overallRating(p));
}

/** Plain average of the four shown stats; round only when displaying a number. */
export function overallRating(p: Pick<Player, 'stats' | 'position'>): number {
  return shownStats(p.position).reduce((sum, key) => sum + p.stats[key], 0) / 4;
}

/** Half-star steps, clamped to the first and last configured bands. */
export function starsForOverall(overall: number): number {
  let stars = STAR_BANDS[0]!.stars;
  for (const band of STAR_BANDS) {
    if (overall < band.minOverall) break;
    stars = band.stars;
  }
  return stars;
}

/** The card frame follows the player's displayed stars, regardless of the draw tier. */
export function playerCardTier(overall: number): { tier: 'common' | 'rare' | 'gold'; fiveStar: boolean } {
  const stars = starsForOverall(overall);
  return {
    tier: stars >= 4.5 ? 'gold' : stars >= 3 ? 'rare' : 'common',
    fiveStar: stars === 5,
  };
}

export function playerStars(p: Pick<Player, 'stats' | 'position'>): number {
  return starsForOverall(overallRating(p));
}

/** Compact plain text fits the existing rating cells, including phone portrait. */
export function ratingText(overall: number): string {
  const stars = starsForOverall(overall);
  const label = Number.isInteger(stars) ? String(stars) : `${Math.floor(stars) || ''}½`;
  return `${label}★ ${Math.round(overall)}`;
}

function rollStats(rng: Rng, quality: Quality, position: Position): PlayerStats {
  const [lo, hi] = QUALITY_BANDS[quality];
  const roll = (): number => clampStat(rng.int(lo, hi));
  const stats = {
    speed: roll(),
    strength: roll(),
    stamina: roll(),
    handling: roll(),
    shooting: roll(),
    hoopsIQ: roll(),
  };
  const shown = shownStats(position);
  for (const key of Object.keys(stats) as (keyof PlayerStats)[]) {
    if (!shown.includes(key)) stats[key] = rng.int(...HIDDEN_STAT_BAND);
  }
  return stats;
}

/**
 * Deterministically generate a Player. Every random draw routes through `rng`,
 * so `generatePlayer` is reproducible for a given RNG state.
 */
export function generatePlayer(rng: Rng, opts: GenPlayerOpts = {}): Player {
  const quality: Quality = opts.quality ?? 'average';
  const age = opts.age ?? rng.int(17, 36);
  const position = opts.position ?? rng.pick(POSITIONS);
  const name = randomName(rng, opts.names);
  const stats = rollStats(rng, quality, position);
  const overall = overallRating({ stats, position });

  // Deterministic id (no crypto). state() BEFORE int() so it reflects the
  // RNG's position at the moment of id construction.
  const id = `p_${rng.state().toString(36)}_${rng.int(0, 1e6)}`;

  const morale = rng.int(55, 85);
  const injuryRisk = rng.int(5, 40);
  const wage = marketWage({ stats, position });
  const contractWeeks = rng.int(1, 3) * (opts.seasonWeeks ?? WEEKS_PER_SEASON);

  // Special skills: rare, levelled, weighted to the position (BAK-208 §3).
  let traits = rollTraits(rng, position, quality);
  // Auto-traits by age (mutually exclusive by construction).
  if (age <= 20 && overall >= 60) traits = withTrait(traits, 'youngGun');
  if (age >= 31) traits = withTrait(traits, 'veteran');
  // clubLegend is never assigned at generation (tenure-driven, later ticket).

  return {
    id,
    name,
    age,
    position,
    heightCm: rollHeight(rng, position),
    stats,
    ceilings: createCeilings({ id, age, position, stats }),
    xp: 0, level: 1, unspentPoints: 0,
    morale,
    injuryRisk,
    injuredWeeks: 0,
    suspendedWeeks: 0,
    traits,
    wage,
    contractWeeks,
  };
}

/** How far each stat may land from the target in generatePlayerAround. */
export const AROUND_SPREAD = 6;

/** The quality band a target overall belongs to (traits and the base roll). */
export function qualityFor(target: number): Quality {
  return target >= 68 ? 'star' : target >= 50 ? 'average' : 'rookie';
}

/**
 * A player whose stats sit around `target` overall (each stat target ±
 * AROUND_SPREAD), with the wage re-derived from the result. Rival squads and
 * the player's starting squad are built from this (#74, #140). Draws from
 * `rng` in a fixed order: generatePlayer for the base, then one roll a stat.
 */
export function generatePlayerAround(rng: Rng, target: number, opts: Omit<GenPlayerOpts, 'quality'> = {}): Player {
  const base = generatePlayer(rng, { ...opts, quality: qualityFor(target) });
  const roll = (): number => clampStat(target + rng.int(-AROUND_SPREAD, AROUND_SPREAD));
  const stats: PlayerStats = { speed: roll(), strength: roll(), stamina: roll(), handling: roll(), shooting: roll(), hoopsIQ: roll() };
  const finalStats = withShownStats(base.position, base.stats, stats);
  return { ...base, stats: finalStats, ceilings: createCeilings({ ...base, stats: finalStats }), wage: marketWage({ stats: finalStats, position: base.position }) };
}

/**
 * How far a free agent's own target may land from the pool's (N12): two rolls of
 * ±FREE_AGENT_SPREAD added, so most land near it and about one in twenty-five is
 * 13 or more above it (a 65+ in a new club's pool). Assumed (needs Leon).
 */
export const FREE_AGENT_SPREAD = 8;

/**
 * A free agent around the pool's `target` overall (freeagency.poolTarget): the
 * target (rounded, so the stats stay whole) moved by two ±FREE_AGENT_SPREAD
 * rolls, then generatePlayerAround. The pool's quality follows the league (N12)
 * instead of the old rookie / average / star rolls, which made a new game's
 * Recruit screen a shop. `opts` fixes the position or age (the Bush Bus, #998);
 * without them the draws are as before.
 */
export function generateFreeAgent(rng: Rng, target: number, opts: Omit<GenPlayerOpts, 'quality'> = {}): Player {
  return generatePlayerAround(rng, rollFreeAgentTarget(rng, target), opts);
}

/** Roll the player-level target before the visible stats scatter around it. */
export function rollFreeAgentTarget(rng: Rng, target: number): number {
  return Math.round(target) + rng.int(-FREE_AGENT_SPREAD, FREE_AGENT_SPREAD) + rng.int(-FREE_AGENT_SPREAD, FREE_AGENT_SPREAD);
}

/**
 * Every overall generateFreeAgent can land on around `target`: two
 * ±FREE_AGENT_SPREAD rolls on the rounded target, then each shown stat within
 * ±AROUND_SPREAD of that, clamped as the stats are. The Bush Bus preview's range (#998).
 */
export function freeAgentRange(target: number): { low: number; high: number } {
  const reach = 2 * FREE_AGENT_SPREAD + AROUND_SPREAD;
  return { low: clampStat(Math.round(target) - reach), high: clampStat(Math.round(target) + reach) };
}
