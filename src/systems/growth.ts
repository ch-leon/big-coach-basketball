// src/systems/growth.ts — juniors who might grow (docs/specs/basketball-club-features.md §5).
// A player who arrives aged 17 to 19 has his final height set there and then, from the career's seed
// and his permanent id, and saved. He grows as a season turns over, in up to two spurts, and is done
// by 21. Everyone else's height is fixed. No career or match dice are drawn.
import type { Player } from '../core/state';
import { makeRng } from '../utils/rng';

/** The oldest a man can arrive and still have growing to do, and the age it is all over. */
export const GROWTH_ARRIVAL_MAX_AGE = 19;
export const GROWTH_DONE_AGE = 21;

/** Centimetres still to come, and the share of juniors in each band. */
export const GROWTH_BANDS: readonly { low: number; high: number; share: number }[] = [
  { low: 0, high: 0, share: 0.5 },
  { low: 1, high: 3, share: 0.3 },
  { low: 4, high: 7, share: 0.15 },
  { low: 8, high: 10, share: 0.05 },
];
/** From this many centimetres he needs two spurts. */
const TWO_SPURTS_FROM = 4;
/** How wide the height range on his card is, cm, by Academy level 0 to 3. */
export const GROWTH_RANGE: readonly number[] = [10, 7, 5, 2];

function hash(key: string): number {
  let h = 2166136261;
  for (const char of key) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Set a junior's final height as he enters the career. Anyone older, or already set, is returned as he is. */
export function withGrowth(p: Player, careerSeed: number, season: number): Player {
  if (p.age > GROWTH_ARRIVAL_MAX_AGE || p.growth) return p;
  const rng = makeRng(hash(`growth:${careerSeed}:${p.id}`));
  let roll = rng.next();
  const band = GROWTH_BANDS.find((b) => (roll -= b.share) < 0) ?? GROWTH_BANDS[0]!;
  const cm = rng.int(band.low, band.high);
  const fromCm = p.heightCm;
  // Rollovers left before he is done: the last is the one he turns 21 at.
  const chances = GROWTH_DONE_AGE - p.age;
  const first = season + rng.int(1, cm >= TWO_SPURTS_FROM ? chances - 1 : chances);
  // Someone who is done growing is saved too: his card must not give it away.
  return { ...p, growth: { fromCm, finalCm: fromCm + cm, ...(cm > 0 ? { nextSeason: first } : {}) } };
}

/** The rollover into `season`, once he has had his birthday: a spurt if one is due, and the end of it at 21. */
export function growAtRollover(p: Player, season: number): Player {
  const g = p.growth;
  if (!g) return p;
  if (p.age >= GROWTH_DONE_AGE) {
    const { growth: _done, ...grown } = p;
    return { ...grown, heightCm: g.finalCm };
  }
  if (g.nextSeason === undefined || season < g.nextSeason) return p;
  const left = g.finalCm - p.heightCm;
  if (p.heightCm > g.fromCm || left < TWO_SPURTS_FROM) return { ...p, heightCm: g.finalCm, growth: { fromCm: g.fromCm, finalCm: g.finalCm } };
  const rng = makeRng(hash(`spurt:${p.id}:${g.fromCm}:${g.finalCm}`));
  const cm = rng.int(Math.floor(left / 3), Math.ceil((left * 2) / 3));
  return { ...p, heightCm: p.heightCm + cm, growth: { ...g, nextSeason: season + rng.int(1, GROWTH_DONE_AGE - p.age) } };
}

/**
 * The heights he could finish at, as his card shows them: always true, and narrower with a better
 * Academy. Each level's range sits inside the one before. Null once his height is settled for good.
 */
export function growthRange(p: Pick<Player, 'id' | 'heightCm' | 'growth'>, academyLevel: number): { low: number; high: number } | null {
  const g = p.growth;
  if (!g) return null;
  const level = Math.max(0, Math.min(GROWTH_RANGE.length - 1, Math.trunc(academyLevel)));
  let low = g.fromCm;
  let width = GROWTH_RANGE[0]!;
  for (let i = 1; i <= level; i++) {
    const next = GROWTH_RANGE[i]!;
    const least = Math.max(low, g.finalCm - next);
    const most = Math.min(g.finalCm, low + width - next);
    low = least + hash(`range:${p.id}:${g.finalCm}:${i}`) % (most - least + 1);
    width = next;
  }
  const high = low + width;
  return high <= p.heightCm ? null : { low: Math.max(low, p.heightCm), high };
}

/** "188 cm, could reach 188–198", or just his height. */
export function heightText(p: Pick<Player, 'id' | 'heightCm' | 'growth'>, academyLevel: number): string {
  const range = growthRange(p, academyLevel);
  return range ? `${p.heightCm} cm, could reach ${range.low}–${range.high}` : `${p.heightCm} cm`;
}
