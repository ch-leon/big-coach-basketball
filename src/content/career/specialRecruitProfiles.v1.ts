import { profileAppearanceKey } from '../../data/playerAppearance';
import type { Player } from '../../core/state';
import { AROUND_SPREAD, generatePlayer, marketWage, overallRating, POSITIONS, qualityFor, shownStats, starsForOverall } from '../../data/player';
import { validCatalogueId } from '../../data/playerCareer';
import { TRAIT_IDS } from '../../data/traits';
import { salaryDemand } from '../../systems/cap';
import { createCeilings } from '../../systems/potential';
import { makeRng } from '../../utils/rng';
import { intakeNamesV1 } from './intakeNames.v1';

export type SpecialRecruitSource = 'emergency' | 'card-week-offer' | 'card-week-replacement';
type FixedSpecialRecruit = Player & { catalogueId: string };

const PRECISION = 1_000_000;
const STARTING_VARIANTS = 4;
// Ages 17–36. Adjacent draws reuse stock within the same potential and salary age bands.
const CARD_STOCK_AGES = [18, 18, 20, 20, 20, 23, 23, 23, 26, 26, 26, 29, 29, 30, 32, 32, 32, 35, 35, 35];

function seedFor(key: string): number {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function encode(n: number): string {
  return Math.round(n * PRECISION).toString(36);
}

function bound(value: number): number {
  return Math.max(1, Math.min(100, value));
}

function averageCeiling(player: Player): number {
  const shown = shownStats(player.position);
  return shown.reduce((sum, stat) => sum + player.ceilings[stat]!, 0) / shown.length;
}

type Entry = { target: number; rating: number; iq?: number; ceiling?: number; spread: number; age?: number };

function materialise(sample: Player, source: SpecialRecruitSource, id: string, entry: Entry): FixedSpecialRecruit {
  const { position } = sample;
  const age = entry.age ?? sample.age;
  const shown = shownStats(position);
  const rng = makeRng(seedFor(id));
  const base = generatePlayer(rng, { age, position, quality: qualityFor(entry.target), names: intakeNamesV1 });
  const low = bound(entry.target - entry.spread);
  const high = bound(entry.target + entry.spread);
  const iq = entry.iq ?? Math.max(low, Math.min(high, Math.round(entry.rating) + rng.int(-2, 2)));
  const paired = shown.includes('shooting');
  const stats = { ...base.stats, hoopsIQ: iq };
  let remaining = shown.length - 1;
  let points = entry.rating * shown.length - iq;
  for (const stat of shown) {
    if (stat === 'shooting' || stat === 'hoopsIQ') continue;
    const weight = paired && stat === 'handling' ? 2 : 1;
    remaining -= weight;
    const min = Math.max(low, (points - remaining * high) / weight);
    const max = Math.min(high, (points - remaining * low) / weight);
    stats[stat] = remaining === 0 ? bound(points) : bound(Math.ceil(min) <= Math.floor(max)
      ? rng.int(Math.ceil(min), Math.floor(max)) : min + (max - min) * rng.next());
    points -= stats[stat] * weight;
  }
  if (paired) stats.shooting = stats.handling;
  const ceilings = { ...createCeilings({ id, age, position, stats }) };
  if (source === 'emergency') {
    for (const stat of shown) ceilings[stat] = Math.max(stats[stat], 45);
  } else if (entry.ceiling !== undefined) {
    let delta = entry.ceiling * shown.length - shown.reduce((sum, stat) => sum + ceilings[stat]!, 0);
    for (const stat of rng.shuffle(shown)) {
      const before = ceilings[stat]!;
      ceilings[stat] = Math.min(100, Math.max(stats[stat], before + delta));
      delta -= ceilings[stat]! - before;
    }
  }
  return { ...sample, id, catalogueId: id, appearanceKey: profileAppearanceKey(id), age, name: base.name, stats, ceilings,
    traits: sample.traits.map(trait => ({ ...trait })), injuryRisk: base.injuryRisk, wage: marketWage({ stats, position }) };
}

/** Start with stock reusable across distinct rolls. The fitted extensions keep
 * nearly identical values to rare draws that have no suitable stock. */
export function selectSpecialRecruitV1(sample: Player, source: SpecialRecruitSource, target: number, careerSeed: number,
  unavailable: ReadonlySet<string>, names: ReadonlySet<string>, floor = 0): FixedSpecialRecruit {
  const { age, position } = sample;
  const rating = overallRating(sample);
  const ceiling = averageCeiling(sample);
  // Entry skills can determine whether a card forms the same on-field pairing.
  const traitCode = sample.traits.map(trait => TRAIT_IDS.indexOf(trait.id).toString(36) + trait.level).join('') || '0';
  const exactEntry = source === 'emergency' || position === 'halfback';
  const stockAge = exactEntry ? age : (CARD_STOCK_AGES[age - 17] ?? age);
  const stockRating = exactEntry ? rating : Math.round(rating);
  const stockId = `v1-${source}-stock-${position}-${stockAge}-${encode(stockRating)}-${traitCode}`;
  if (Number.isInteger(stockRating * 4) && stockRating > floor && !unavailable.has(stockId)
    && starsForOverall(stockRating) === starsForOverall(rating)) {
    const candidate = materialise(sample, source, stockId, { rating: stockRating, target: stockRating, spread: 3, age: stockAge });
    const iqTolerance = position === 'halfback' ? 0 : 2;
    const inRange = shownStats(position).every(stat => candidate.stats[stat] >= bound(target - AROUND_SPREAD)
      && candidate.stats[stat] <= bound(target + AROUND_SPREAD));
    const potential = averageCeiling(candidate);
    if (!names.has(candidate.name) && inRange && overallRating(candidate) === stockRating
      && Math.abs(candidate.stats.hoopsIQ - sample.stats.hoopsIQ) <= iqTolerance
      && Math.abs(potential - ceiling) <= 2 && starsForOverall(potential) === starsForOverall(ceiling)
      && Math.abs(salaryDemand(candidate) - salaryDemand(sample)) <= 150) return candidate;
  }

  const iq = Math.round(sample.stats.hoopsIQ * PRECISION) / PRECISION;
  const fixedTarget = Math.round(target * PRECISION) / PRECISION;
  const low = bound(fixedTarget - AROUND_SPREAD);
  const high = bound(fixedTarget + AROUND_SPREAD);
  // Absorb minute floating-point noise in fallback-position ratings.
  const rated = Math.max(low, Math.min(high, Math.round(rating * PRECISION) / PRECISION));
  const key = `v1-${source}-${position}-${age}-${encode(target)}-${encode(rating)}-${encode(ceiling)}-${encode(iq)}-${traitCode}`;
  const first = seedFor(`${careerSeed}:${sample.id}`) % STARTING_VARIANTS;
  for (let offset = 0; ; offset++) {
    const index = offset < STARTING_VARIANTS ? (first + offset) % STARTING_VARIANTS : offset;
    const variant = index.toString(36);
    const verboseId = `${key}-${variant}`;
    const id = validCatalogueId(verboseId) ? verboseId
      : `${key.replace(`-${position}-`, `-p${POSITIONS.indexOf(position)}-`)}-${variant}`;
    if (unavailable.has(id)) continue;
    const player = materialise(sample, source, id, { target: fixedTarget, rating: rated, iq,
      ceiling: Math.round(ceiling * PRECISION) / PRECISION, spread: AROUND_SPREAD });
    if (offset >= 16 || !names.has(player.name)) return player;
  }
}
