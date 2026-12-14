import { describe, expect, it } from 'vitest';
import { MATCH_MINUTES } from '../../../src/match/balance/measure';
import { assertEdgeRace, EDGE_RACE_RANGES, extraBustsPer14Minutes } from './edgeRace';

const complete = () => EDGE_RACE_RANGES.map((range) => ({
  ...range, offMean: 2, onMean: 3, offN: range.seeds * 2, onN: range.seeds * 2,
}));

describe('the pooled edge-race sample', () => {
  it('covers seeds 1 to 400 in order, once each', () => {
    const seeds = EDGE_RACE_RANGES.flatMap(range => Array.from({ length: range.seeds }, (_, i) => range.seedStart + i));
    expect(seeds).toEqual(Array.from({ length: 400 }, (_, i) => i + 1));
  });

  it('weights the off and on match means independently', () => {
    const [first, second] = complete();
    const rate = extraBustsPer14Minutes([
      { ...first!, offMean: 1, onMean: 3, offN: 3, onN: 2 },
      { ...second!, offMean: 3, onMean: 6, offN: 1, onN: 4 },
    ]);
    expect(rate).toBeCloseTo((5 - 1.5) * 14 / MATCH_MINUTES);
  });

  it('requires the full sample even after a successful assertion', () => {
    const parts = complete();
    expect(() => assertEdgeRace([...parts].reverse())).not.toThrow();
    expect(() => assertEdgeRace(parts.slice(1))).toThrow();
  });

  it('rejects duplicate ranges and incorrectly sized ranges', () => {
    const [first, second, third, fourth] = complete();
    expect(() => assertEdgeRace([first!, first!, third!, fourth!])).toThrow();
    expect(() => assertEdgeRace([
      { ...first!, seeds: first!.seeds - 1 },
      { ...second!, seeds: second!.seeds + 1 },
      third!,
      fourth!,
    ])).toThrow();
  });

  it('rejects incomplete orientation counts', () => {
    const [first, ...rest] = complete();
    expect(() => assertEdgeRace([{ ...first!, offN: 100 }, ...rest])).toThrow();
    expect(() => assertEdgeRace([{ ...first!, onN: 100 }, ...rest])).toThrow();
  });

  it('rejects non-finite means even when they would clear the margin', () => {
    const [first, ...rest] = complete();
    expect(() => assertEdgeRace([{ ...first!, offMean: -Infinity }, ...rest])).toThrow();
    expect(() => assertEdgeRace([{ ...first!, onMean: Infinity }, ...rest])).toThrow();
    expect(() => assertEdgeRace([{ ...first!, onMean: NaN }, ...rest])).toThrow();
  });

  it.each(['offMean', 'onMean'] as const)('rejects negative %s even when the pooled gain exceeds the margin', (key) => {
    const [first, ...rest] = complete().map((part) => ({ ...part, onMean: 5 }));
    expect(() => assertEdgeRace([{ ...first!, [key]: -1 }, ...rest])).toThrow(/negative/);
  });

  it('fails when a complete sample falls below the margin', () => {
    expect(() => assertEdgeRace(complete().map((part) => ({ ...part, onMean: part.offMean })))).toThrow();
  });
});
