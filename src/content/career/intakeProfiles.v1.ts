import { profileAppearanceKey } from '../../data/playerAppearance';
import { STAT_MAX } from '../../config';
import type { Player, PlayerStats, Position } from '../../core/state';
import { academyProspect, academyStatRange } from '../../data/academyProspect';
import { AROUND_SPREAD, generatePlayer, marketWage, overallRating, shownStats, type Quality } from '../../data/player';
import { createCeilings } from '../../systems/potential';
import { makeRng, type Rng } from '../../utils/rng';
import { intakeNamesV1 } from './intakeNames.v1';
import { johnSampsonV1 } from './johnSampson.v1';

export const INTAKE_CATALOGUE_VERSION = 1;

export type IntakeCohort = { kind: 'market'; quality: Quality } | { kind: 'academy'; level: number };
type IntakePlayer = Player & { catalogueId: string };

export interface IntakeSample {
  player: Player;
  cohort: IntakeCohort;
}

function fixedSeed(key: string): number {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function keyFor({ player, cohort }: IntakeSample): string {
  const band = cohort.kind === 'academy' ? cohort.level : cohort.quality;
  return `v1-${cohort.kind}-intake-${player.position}-${player.age}-${4 * overallRating(player)}-${band}`;
}

function statRange(cohort: IntakeCohort, overall: number): readonly [number, number] {
  if (cohort.kind === 'academy') return academyStatRange(cohort.level);
  const centre = Math.round(overall);
  return [Math.max(1, centre - AROUND_SPREAD), Math.min(STAT_MAX, centre + AROUND_SPREAD)];
}

/** Recreate a fixed split of the requested four-bar total. Halfbacks share a
 * roll for handling and kicking, as they do in the ordinary intake generator. */
function splitStats(rng: Rng, position: Position, hidden: PlayerStats, total: number,
  [low, high]: readonly [number, number]): PlayerStats {
  const stats = { ...hidden };
  const shown = shownStats(position);
  const paired = shown.includes('shooting');
  let bars = shown.length;
  for (const key of shown) {
    if (key === 'shooting') continue;
    const weight = paired && key === 'handling' ? 2 : 1;
    bars -= weight;
    const min = Math.max(low, Math.ceil((total - bars * high) / weight));
    const max = Math.min(high, Math.floor((total - bars * low) / weight));
    stats[key] = rng.int(min, max);
    total -= stats[key] * weight;
  }
  if (paired) stats.shooting = stats.handling;
  return stats;
}

/** Every key is a fixed profile. The sampled person contributes only the bucket,
 * never their rolled identity, actual stats, traits or ceilings. */
export function materializeIntakeProfileV1(sample: IntakeSample, index: number): IntakePlayer {
  const { player, cohort } = sample;
  const { age, position } = player;
  const overall = overallRating(player);
  const id = `${keyFor(sample)}-${index}`;
  const rng = makeRng(fixedSeed(id));
  const quality = cohort.kind === 'academy' ? 'rookie' : cohort.quality;
  const base = generatePlayer(rng, { age, position, quality, names: intakeNamesV1 });
  const stats = splitStats(rng, position, base.stats, overall * 4, statRange(cohort, overall));
  const entry = { ...base, id, catalogueId: id, appearanceKey: profileAppearanceKey(id), stats };
  return cohort.kind === 'academy' ? { ...academyProspect(entry, cohort.level), catalogueId: id }
    : { ...entry, ceilings: createCeilings(entry), wage: marketWage(entry) };
}

function eligibleNamedRecruit(sample: IntakeSample): boolean {
  const { player, cohort } = sample;
  const named = johnSampsonV1;
  return cohort.kind === 'market' && player.position === named.position
    && player.age >= 22 && player.age <= 27 && overallRating(player) === overallRating(named);
}

/** Draw from the same starting variants in every career. Extend the bucket with
 * the next immutable index if everyone in it has already entered this career. */
export function chooseIntakeProfileV1(sample: IntakeSample, careerSeed: number, admitted: ReadonlySet<string>, names: ReadonlySet<string>): IntakePlayer {
  const choice = fixedSeed(`${careerSeed}:${sample.player.id}`);
  const named = johnSampsonV1;
  if (eligibleNamedRecruit(sample) && choice % 2 === 0 && !admitted.has(named.id) && !names.has(named.name)) {
    const base = generatePlayer(makeRng(fixedSeed(named.id)), { age: named.age, position: named.position, quality: 'star', names: intakeNamesV1 });
    return { ...base, id: named.id, catalogueId: named.id, appearanceKey: profileAppearanceKey(named.id), name: named.name,
      stats: { ...named.stats }, ceilings: { ...named.ceilings }, traits: named.traits.map(trait => ({ ...trait })),
      injuryRisk: named.injuryRisk, wage: marketWage(named) };
  }
  const key = keyFor(sample);
  const start = choice % 4;
  for (let offset = 0; ; offset++) {
    const index = offset < 4 ? (start + offset) % 4 : offset;
    if (admitted.has(`${key}-${index}`)) continue;
    const entry = materializeIntakeProfileV1(sample, index);
    if (offset >= 16 || !names.has(entry.name)) return entry;
  }
}
