// Late-game sink numbers (Leon, 12 Dec 2026). Tune here only.
// Keys: 'electrolytes' = Protein, 'smarts' = Electrolytes, 'snags' = Snags.
import type { FinanceTier } from './financeRules';
export const CAP_UPGRADE_TIERS: readonly FinanceTier[] = ['championship', 'premier'];
export const DRILL_PRICE_MULTIPLIER: Readonly<Record<FinanceTier, number>> = { local: 1, championship: 1.25, premier: 1.5 };
export const SPONSOR_RENEWAL_RATE: Readonly<Record<FinanceTier, number>> = { local: 0.25, championship: 0.35, premier: 0.5 };
export const CAMP_WEEK = {
  PROTEIN: { local: 120, championship: 180, premier: 240 } as Readonly<Record<FinanceTier, number>>,
  PER_SEASON: 2, GAIN: 3, STATS: ['speed', 'strength', 'stamina'] as const, MATCHES: 2,
} as const;
