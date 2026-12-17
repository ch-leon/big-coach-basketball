import { expect, it } from 'vitest';
import plan from '../../../balance/plans/realism.json';
import { measureCell } from '../../../src/match/balance/measure';
import { checkPlan } from '../../../src/match/balance/plan';
import { cellsOf } from '../../../src/match/balance/sweep';

it('shows repeat sets and a mix of finishes in the first 24 games of the default-field audit', () => {
  expect(checkPlan(plan)).toEqual([]);
  const even = cellsOf(plan).find(c => c.scenario.name === 'even')!;
  expect(even.scenario.seeds).toBeGreaterThanOrEqual(500);
  // A smoke check for vanishing events. Use the full plan, both venues and matching seeds for tuning.
  const games = 24;
  const { counts, goalLine, watch } = measureCell(even, games, undefined, plan.seedStart);
  expect(goalLine!.minSets).toBe(2);
  expect(goalLine!.matches / games).toBeGreaterThanOrEqual(0.125);
  expect(goalLine!.matches / games).toBeLessThanOrEqual(0.5);
  expect(counts.stands.mean * games).toBeCloseTo(
    goalLine!.unfinished + Object.values(goalLine!.outcomes).reduce((a, b) => a + b, 0));
  for (const key of ['trySavers', 'heldUp', 'sinBins', 'fortyTwenties', 'grubberDropouts', 'multiKickerSides',
    'lastBomb', 'lastLong', 'lastCross', 'lastChip', 'lastGrubber', 'dummyPasses', 'bombDuels'] as const) {
    expect(counts[key].mean, key).toBeGreaterThan(0);
  }
  expect(counts.bombDuels.mean).toBeLessThanOrEqual(counts.bombs.mean);
  expect(counts.multiKickerSides.mean).toBeLessThanOrEqual(counts.sidesWithTwoKicks.mean);
  expect(counts.kickingPlayers.mean).toBeGreaterThanOrEqual(2 * counts.multiKickerSides.mean);
  expect(counts.kickingPlayers.mean).toBeLessThanOrEqual(counts.kicks.mean);
  expect(counts.bothSidesShared.mean).toBeGreaterThan(0);
  const { kick, run, pass } = watch!.lastTackles;
  const last = kick.mean + run.mean + pass.mean;
  expect(run.mean / last).toBeGreaterThan(0.1);
  expect(pass.mean / last).toBeGreaterThan(0.1);
}, 120_000);
