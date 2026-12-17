// tests/match/hoops/court.test.ts — the court's geometry and shot zones (spec §2, §5.1).
import { describe, expect, it } from 'vitest';
import { beyondArc, cornerDepth, distToHoop, fromBaseline, hoopAt, zoneOf, zonePoints } from '../../../src/match/hoops/court';

describe('hoops court', () => {
  it('puts the hoops 1.575 m in from each baseline, mid-court across', () => {
    expect(hoopAt(1)).toEqual({ x: 28 - 1.575, y: 7.5 });
    expect(hoopAt(-1)).toEqual({ x: 1.575, y: 7.5 });
  });

  it('the corner line meets the arc about 3 m in from the baseline', () => {
    expect(cornerDepth()).toBeCloseTo(1.575 + Math.sqrt(6.75 ** 2 - 6.6 ** 2), 6);
  });

  it('classifies known points at both ends the same way', () => {
    for (const dir of [1, -1] as const) {
      const at = (depth: number, across: number) => zoneOf(fromBaseline(dir, depth, across), dir);
      expect(at(1.575 + 1, 0)).toBe('rim'); // 1 m out
      expect(at(1.575 + 3, 0)).toBe('short'); // 3 m out
      expect(at(1.575 + 5, 0)).toBe('mid'); // 5 m out
      expect(at(1.575 + 6.75, 0)).toBe('mid'); // on the line is two
      expect(at(1.575 + 7, 0)).toBe('three');
      expect(at(1, 6.9)).toBe('corner');
      expect(at(1, -6.9)).toBe('corner');
      expect(at(1, 6.5)).toBe('mid'); // inside the corner line
      expect(at(1.575 + 9.5, 0)).toBe('heave');
    }
  });

  it('a wing three beyond the arc above the corner section', () => {
    const p = fromBaseline(1, 6.4, 5);
    expect(distToHoop(p, 1)).toBeGreaterThan(6.75);
    expect(beyondArc(p, 1)).toBe(true);
    expect(zoneOf(p, 1)).toBe('three');
  });

  it('threes are worth 3, the rest 2', () => {
    expect(zonePoints('three')).toBe(3);
    expect(zonePoints('corner')).toBe(3);
    expect(zonePoints('mid')).toBe(2);
    expect(zonePoints('rim')).toBe(2);
  });
});
