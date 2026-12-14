// The #322 edge-race rate is one number over seeds 1..400 (both orientations).
import { MATCH_MINUTES, measureCell } from '../../../src/match/balance/measure';
import type { Overrides } from '../../../src/match/league/tuning';

// #672's 30-seed sample gave +0.747 busts/14 min; 100 seeds/orientation gave +1.40 (SE .575),
// under one SE above the margin, so ordinary seed noise could fail it (#722's back door read
// +0.77 at 100 seeds and +1.62 at 400). At 400 seeds/orientation main gives 2.869 (SE .065)
// → 3.401 (.073) tracked busts per five minutes, +1.49/14 min (SE .272): nearly two SE clear.
// The margin stays 1: the larger fixed sample roughly halves the SE, it does not move the bar.
export const EDGE_RACE_SEEDS = 400;
/** Extra busts per fourteen minutes for the tracked side; keep the historical rate threshold. */
export const EDGE_RACE_MARGIN = 1;

/** Seeds 1..400, in four equal ranges. Together they are exactly the old single sample. */
export const EDGE_RACE_RANGES = [
  { seedStart: 1, seeds: 100 },
  { seedStart: 101, seeds: 100 },
  { seedStart: 201, seeds: 100 },
  { seedStart: 301, seeds: 100 },
] as const;

const ON: Overrides = { 'race.on': 1, 'race.single': 0, 'counters.slide.expansiveSigned': 1, 'counters.compressed.expansiveRelative': 1 };

export interface EdgeRacePart {
  seedStart: number;
  seeds: number;
  /** Mean scaled busts for the tracked side, race off. */
  offMean: number;
  /** Mean scaled busts for the tracked side, race on. */
  onMean: number;
  /** Tracked matches behind each mean (both orientations). */
  offN: number;
  onN: number;
}

function cell(tuning: Overrides) {
  return {
    variant: { name: 'x', tuning },
    scenario: {
      name: 'fast-backs expansive v flat slide', track: 'home' as const, bothWays: true,
      home: { rating: 60, positionStats: { backs: { speed: 85 } }, tactics: { attack: 'expansive' as const } },
      away: { rating: 60, tactics: { defence: 'slide' as const } },
    },
  };
}

/** One seed range, on and off. `measureCell` plays `seedStart .. seedStart+seeds-1`. */
export function measureEdgeRacePart(seedStart: number, seeds: number): EdgeRacePart {
  const off = measureCell(cell({ ...ON, 'race.on': 0 }), seeds, undefined, seedStart);
  const on = measureCell(cell({ ...ON, 'race.on': 1, 'race.perPoint': 0.02, 'race.single': 0 }), seeds, undefined, seedStart);
  const part = {
    seedStart, seeds,
    offMean: off.trackedCounts!.busts.mean, onMean: on.trackedCounts!.busts.mean,
    offN: off.trackedSeeds!, onN: on.trackedSeeds!,
  };
  assertEdgeRacePart(part, seedStart, seeds);
  return part;
}

/**
 * The 400-seed rate. Each part's mean is the mean of its own matches, and the
 * parts partition seeds 1..400, so the match-weighted mean is the mean of the
 * concatenated matches: the same figure one `measureCell(..., 400)` call
 * returns. These sides are rating sheets, so the seed picks the match and not
 * the players, and every range uses the same sheets as that single call.
 * Equal match counts make the pool the plain average of the part means.
 * Addition order can move it by a rounding error, nothing next to the margin.
 * Counts are for a full match (`MATCH_MINUTES`, five at the current clock);
 * scaling by 14 / MATCH_MINUTES keeps the old fourteen-minute bar.
 */
export function extraBustsPer14Minutes(parts: readonly EdgeRacePart[]): number {
  const weight = (n: number, mean: number) => n * mean;
  const onN = parts.reduce((a, p) => a + p.onN, 0);
  const offN = parts.reduce((a, p) => a + p.offN, 0);
  const on = parts.reduce((a, p) => a + weight(p.onN, p.onMean), 0) / onN;
  const off = parts.reduce((a, p) => a + weight(p.offN, p.offMean), 0) / offN;
  return (on - off) * 14 / MATCH_MINUTES;
}

export function assertEdgeRacePart(value: unknown, seedStart: number, seeds: number): asserts value is EdgeRacePart {
  const part = value as Partial<EdgeRacePart> | undefined;
  const label = `edge race seeds ${seedStart}–${seedStart + seeds - 1}`;
  if (part?.seedStart !== seedStart || part.seeds !== seeds) {
    throw new Error(`${label} did not report the expected range`);
  }
  if (part.offN !== seeds * 2 || part.onN !== seeds * 2) {
    throw new Error(`${label} tracked ${part.offN}/${part.onN} matches, expected ${seeds * 2} each way`);
  }
  for (const mean of [part.offMean, part.onMean]) {
    if (typeof mean !== 'number' || !Number.isFinite(mean)) {
      throw new Error(`${label} reported non-finite bust means`);
    }
    if (mean < 0) throw new Error(`${label} reported a negative bust mean`);
  }
}

export function assertEdgeRace(parts: readonly EdgeRacePart[]): number {
  if (parts.length !== EDGE_RACE_RANGES.length) {
    throw new Error(`edge race measured ${parts.length} of ${EDGE_RACE_RANGES.length} required ranges`);
  }
  const sample = EDGE_RACE_RANGES.map(({ seedStart, seeds }) => {
    const part = parts.find((candidate) => candidate.seedStart === seedStart);
    assertEdgeRacePart(part, seedStart, seeds);
    return part;
  });
  if (sample.reduce((total, part) => total + part.seeds, 0) !== EDGE_RACE_SEEDS) {
    throw new Error(`edge race requires all ${EDGE_RACE_SEEDS} seeds`);
  }
  const extraBusts = extraBustsPer14Minutes(sample);
  if (!Number.isFinite(extraBusts) || extraBusts <= EDGE_RACE_MARGIN) {
    throw new Error(`edge race gained ${extraBusts} busts per 14 minutes, expected more than ${EDGE_RACE_MARGIN}`);
  }
  return extraBusts;
}
