import { describe, expect, it } from 'vitest';
import { autoMinutes, clockText, likelyLegs, matchSeconds, MINUTES, snapMinutes, starterMinutes, validMinutes } from '../../../src/match/club/minutes';
import { DEFAULT_TACTICS } from '../../../src/match/club/plans';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';

const M = matchSeconds();
const even = { start: 100, stamina: 60, seconds: 360, starter: true, tactics: DEFAULT_TACTICS };

describe('a minutes plan', () => {
  it('stands only at whole steps the match can play', () => {
    expect(M).toBe(480);
    expect([-50, 0, 14, 344, 346, 9999].map(snapMinutes)).toEqual([30, 30, 30, 330, 360, M]);
    expect(validMinutes([30, 480, 360, 270, 390])).toBe(true);
    for (const bad of [undefined, [], [360, 360, 360, 360], [0, 360, 360, 360, 360], [510, 360, 360, 360, 360], [365, 360, 360, 360, 360], ['360', 360, 360, 360, 360]]) expect(validMinutes(bad)).toBe(false);
  });

  it('is the coach\'s own, or what his preset comes to', () => {
    expect(starterMinutes({ rotation: 'deep' })).toEqual([270, 270, 270, 270, 270]);
    expect(starterMinutes({ rotation: 'deep', minutes: [30, 480, 360, 270, 390] })).toEqual([30, 480, 360, 270, 390]);
    expect(starterMinutes({ rotation: 'tight', minutes: [1] })).toEqual([390, 390, 390, 390, 390]);
    expect([390, 60, 0].map(clockText)).toEqual(['6:30', '1:00', '0:00']);
  });
});

describe('likely legs', () => {
  it('go with minutes, a hard plan, low Stamina and a tired start', () => {
    const base = likelyLegs(even);
    expect(likelyLegs({ ...even, seconds: 270 })).toBeGreaterThan(base);
    expect(likelyLegs({ ...even, seconds: M })).toBeLessThan(base);
    expect(likelyLegs({ ...even, stamina: 85 })).toBeGreaterThan(base);
    expect(likelyLegs({ ...even, stamina: 40 })).toBeLessThan(base);
    expect(likelyLegs({ ...even, start: 60 })).toBeLessThan(base);
    expect(likelyLegs({ ...even, tactics: { offence: 'balanced', defence: 'press' } })).toBeLessThan(base);
  });

  // The forecast is checked against the match itself, at the minutes each man really played.
  it.each([
    ['red', 60], ['red.tight', 60], ['red.deep', 60], ['red', 40], ['red', 80], ['red.press', 60], ['red.gun', 60],
  ])('are within 6 points of what the match leaves the starters of %s with Stamina %i', (id, stamina) => {
    let off = 0, n = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const { home, away } = labSides(id, 'blue');
      for (const p of [...home.players, ...home.bench]) p.stats.stamina = stamina;
      const sim = new HoopsSim(home, away, seed * 7919);
      while (!sim.finished) sim.step();
      if (sim.snapshot().clock.quarter > 4) continue;
      const men = sim.snapshot().men.slice(0, 5);
      for (const m of men) {
        off += likelyLegs({ start: 100, stamina, seconds: Math.min(M, m.played), starter: true, tactics: { offence: home.offence, defence: home.defence } }) - m.legs;
        n++;
      }
    }
    expect(Math.abs(off / n)).toBeLessThan(6);
  });
});

describe('Do it for me', () => {
  const man = { rating: 60, stamina: 60, legs: 100 };
  it('plays a better man longer, an even pair about the same, and a tired man less', () => {
    const near = autoMinutes(man, { ...man, rating: 58 }, DEFAULT_TACTICS);
    const star = autoMinutes({ ...man, rating: 81 }, { ...man, rating: 39 }, DEFAULT_TACTICS);
    expect(star).toBeGreaterThan(near);
    expect(star).toBeGreaterThanOrEqual(MINUTES.preset.standard);
    expect(autoMinutes({ ...man, legs: 60, stamina: 45, rating: 70 }, man, DEFAULT_TACTICS)).toBeLessThan(autoMinutes({ ...man, rating: 70 }, man, DEFAULT_TACTICS));
    for (const v of [near, star]) expect(validMinutes([v, v, v, v, v])).toBe(true);
  });
  it('leaves him out there when there is nobody to cover', () => {
    expect(autoMinutes(man, null, DEFAULT_TACTICS)).toBe(M);
  });
});
