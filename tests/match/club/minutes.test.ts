import { describe, expect, it } from 'vitest';
import { autoMinutes, clockText, likelyLegs, matchSeconds, MINUTES, snapMinutes, starterMinutes, validMinutes } from '../../../src/match/club/minutes';
import { DEFAULT_TACTICS } from '../../../src/match/club/plans';
import { runMatch } from '../../../src/match/club/match';
import { hoopsSides, teamSheetFromSquad } from '../../../src/match/club/sheets';
import type { Lineup } from '../../../src/core/state';
import { generatePlayer, POSITIONS } from '../../../src/data/player';
import { autoPick, resolveLineup } from '../../../src/systems/lineup';
import { makeRng } from '../../../src/utils/rng';
import { labSides, minutesPlan } from '../../../src/match/hoops/sheets';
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
    ['red', 60, 0], ['red.tight', 60, 0], ['red.deep', 60, 0], ['red', 40, 0], ['red', 80, 0], ['red.press', 60, 0], ['red.gun', 60, 0],
    ['red', 60, 300], ['red', 60, 420], ['red', 40, 360], ['red', 80, 360], ['red.press', 60, 360], ['red.gun', 60, 360],
  ])('are within 8 points of what the match leaves the starters of %s with Stamina %i, asked for %i s (0 is the preset)', (id, stamina, plan) => {
    let off = 0, n = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const sides = labSides(id, 'blue'), home = plan ? { ...sides.home, minutes: minutesPlan(Array<number>(5).fill(plan)) } : sides.home;
      for (const p of [...home.players, ...home.bench]) p.stats.stamina = stamina;
      const sim = new HoopsSim(home, sides.away, seed * 7919);
      while (!sim.finished) sim.step();
      if (sim.snapshot().clock.quarter > 4) continue;
      for (const m of sim.snapshot().men.slice(0, 5)) {
        off += likelyLegs({ start: 100, stamina, seconds: Math.min(M, m.played), starter: true, tactics: { offence: home.offence, defence: home.defence }, preset: !plan }) - m.legs;
        n++;
      }
    }
    expect(Math.abs(off / n)).toBeLessThan(8);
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
  it('plans the usual split when a man is missing, so his cover has minutes once he is back', () => {
    expect(autoMinutes(man, null, DEFAULT_TACTICS)).toBe(MINUTES.preset.standard);
  });
});

describe('the club\'s match', () => {
  const rng = makeRng(5);
  const squad = Array.from({ length: 12 }, (_, i) => ({ ...generatePlayer(rng, { position: POSITIONS[i % 5]! }), id: `p${i}` }));
  const side = (men: typeof squad, change: Partial<Lineup> = {}) => {
    const lineup = { ...autoPick(men), ...change };
    return teamSheetFromSquad(men, 'us', 'Us', ['#111111', '#eeeeee'], resolveLineup(lineup, men));
  };
  const them = teamSheetFromSquad(squad.map((p) => ({ ...p, id: `r${p.id}` })), 'them', 'Them', ['#cc2222', '#ffffff']);
  const minutes = [270, 390, 330, 420, 180];

  it('is handed the coach\'s own minutes, and nothing at all on a preset', () => {
    expect(hoopsSides(side(squad, { minutes }), them).home.minutes).toEqual([...minutes, ...minutes.map((s) => M - s)]);
    expect(hoopsSides(side(squad), them).home).not.toHaveProperty('minutes');
    for (const bad of [[], [360, 360], [360, 360, 360, 360, NaN], [360, 360, 360, 360, 500]]) {
      expect(hoopsSides({ ...side(squad), minutes: bad }, them).home).not.toHaveProperty('minutes');
    }
  });

  it('gives a starter with nobody behind him the whole match, not a volunteer', () => {
    const { home, men } = hoopsSides(side(squad.slice(0, 8), { minutes }), them);
    const missing = men.slice(5, 10).flatMap((m, slot) => (m.entry ? [] : [slot]));
    expect(missing).toHaveLength(2);
    expect(home.minutes!.slice(0, 5)).toEqual(minutes.map((s, slot) => (missing.includes(slot) ? M : s)));
  });

  it('plays each man close to what the board says', () => {
    const plan = [270, 270, 270, 270, 180], games = 24;
    const sheet = side(squad, { minutes: plan }), starters = sheet.roster!.map((r) => r.id);
    const played = plan.map(() => 0);
    for (let seed = 1; seed <= games; seed++) {
      const box = runMatch(sheet, them, { seed: seed * 7919 }).players.filter((p) => p.teamId === 'us');
      starters.forEach((id, i) => { played[i]! += box.find((p) => p.playerId === id)!.seconds / games; });
    }
    played.forEach((s, i) => expect(Math.abs(s - plan[i]!), `place ${i}`).toBeLessThan(50));
  });
});
