// tests/match/core/markedLines.test.ts — the marked lines scale with the field
// (Leon, 10 Dec 2026): every length is marked as 100 "line metres", so the 20 is
// 12 m out on 60 m, 16 m on 80 m and 20 m on 100 m, and the 40/20 and the 20 m
// restart follow the lines. Each length is loaded fresh: the field is frozen at
// import from the worker name (src/labs/fieldLength.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

async function onField(length: 100 | 80 | 60) {
  vi.resetModules();
  vi.stubGlobal('name', `match-skip--field-${length}`);
  const field = await import('../../../src/match/core/field');
  const touch = await import('../../../src/match/league/touch');
  const { CALLS } = await import('../../../src/match/league/calls');
  expect(field.FIELD_LENGTH).toBe(length);
  return { ...field, ...touch, CALLS };
}

describe('marked lines (lineM)', () => {
  it('puts line n at n × FIELD_LENGTH / 100 m on 60, 80 and 100', async () => {
    const want = { 100: [10, 20, 40, 50], 80: [8, 16, 32, 40], 60: [6, 12, 24, 30] } as const;
    for (const length of [100, 80, 60] as const) {
      const { lineM, MID_X } = await onField(length);
      expect([10, 20, 40, 50].map(lineM), `${length}m`).toEqual(want[length]);
      expect(lineM(50)).toBe(MID_X);
      expect(lineM(100)).toBe(length);
    }
  });

  it('is exactly the old metres on the 100m field', async () => {
    const { lineM, twentySpot, CALLS, TOUCH } = await onField(100);
    for (const n of [10, 20, 26, 30, 40, 50]) expect(lineM(n)).toBe(n);
    expect(twentySpot(1, 34).x).toBe(20);
    expect(CALLS.fortyTwentyFromM).toBe(60);
    expect(lineM(TOUCH.fortyTwentyLandM)).toBe(23);
  });

  it('keeps the 40/20 on every length, kicked from behind the marked 40 and out inside the marked 20', async () => {
    for (const length of [100, 80, 60] as const) {
      const { FORTY_TWENTY_ENABLED, isFortyTwenty, lineM } = await onField(length);
      expect(FORTY_TWENTY_ENABLED, `${length}m`).toBe(true);
      const own40 = length - lineM(40);
      expect(isFortyTwenty(own40, lineM(20)), `${length}m on both lines`).toBe(true);
      expect(isFortyTwenty(own40 - 0.1, lineM(10)), `${length}m just in front of his 40`).toBe(false);
      expect(isFortyTwenty(length - 1, lineM(20) + 0.1), `${length}m just outside their 20`).toBe(false);
    }
  });
});

describe('the 60m field', () => {
  it('40/20: behind the 40 is 36 m or more from their line, inside the 20 is 12 m or less', async () => {
    const { isFortyTwenty, CALLS } = await onField(60);
    expect(CALLS.fortyTwentyFromM).toBe(36);
    expect(isFortyTwenty(36, 12)).toBe(true); // from his own 40, out on their 20
    expect(isFortyTwenty(50, 5)).toBe(true); // from deep, out near the corner
    expect(isFortyTwenty(35.9, 6)).toBe(false); // kicked from just in front of his own 40
    expect(isFortyTwenty(45, 12.1)).toBe(false); // out just outside their 20
    expect(isFortyTwenty(45, -1)).toBe(false); // out past their try line is touch-in-goal, not a 40/20
  });

  it('takes the 20 m restart on the marked 20, 12 m out', async () => {
    const { twentySpot, TOUCH } = await onField(60);
    expect(twentySpot(1, 2)).toEqual({ x: 12, y: TOUCH.restartInM });
    expect(twentySpot(-1, 34)).toEqual({ x: 48, y: 34 });
  });
});
