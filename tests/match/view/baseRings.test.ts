import { describe, it, expect } from 'vitest';
import { baseRingShown } from '../../../src/match/view/baseRings';

describe('baseRingShown', () => {
  it('keeps the coached side its rings and drops the opposition\'s at home', () => {
    expect(baseRingShown('home', 'home')).toBe(true);
    expect(baseRingShown('away', 'home')).toBe(false);
  });

  it('keeps the coached side its rings and drops the opposition\'s away', () => {
    expect(baseRingShown('away', 'away')).toBe(true);
    expect(baseRingShown('home', 'away')).toBe(false);
  });

  it('keeps both sides\' rings when nobody is coached', () => {
    for (const mine of [undefined, null]) {
      expect(baseRingShown('home', mine)).toBe(true);
      expect(baseRingShown('away', mine)).toBe(true);
    }
  });
});
