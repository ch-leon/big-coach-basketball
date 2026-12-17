// src/match/balance/stats.ts — the harness's statistics, for any sport: a
// mean with its standard error over the seeds, and the test of whether a
// change between two of them is bigger than luck. Pure.

export interface Stat {
  mean: number;
  /** Standard error of the mean over the seeds (how much of a difference is just luck). */
  se: number;
}

export function stat(xs: readonly number[]): Stat {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const varc = n > 1 ? xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : 0;
  return { mean, se: Math.sqrt(varc / n) };
}

/** Fewer matches than this per row and the luck estimate itself is too shaky to flag anything. */
export const MIN_SEEDS_TO_FLAG = 8;

/**
 * The change from `base` to `cur`, flagged when it is beyond luck: more than
 * two standard errors of the difference. "+3.1*" is real, "+0.4" is noise.
 * `flag` false (too few matches) never marks.
 */
export function delta(cur: { mean: number; se: number }, base: { mean: number; se: number }, flag = true): string {
  const d = cur.mean - base.mean;
  const se = Math.sqrt(cur.se ** 2 + base.se ** 2);
  const s = `${d >= 0 ? '+' : ''}${d.toFixed(1)}`;
  return flag && se > 0 && Math.abs(d) > 2 * se ? `${s}*` : s;
}
