// tests/match/hoops/sheets.test.ts — the lab's generated sides: deterministic, heights in
// their position bands, and no shirt number worn twice on court.
import { describe, expect, it } from 'vitest';
import { heightBand, labSides, labTeam, parseTeamId, POSITIONS } from '../../../src/match/hoops/sheets';
import { HOOPS } from '../../../src/match/hoops/knobs';

const IDS = ['red', 'blue', 'green', 'gold', 'black', 'white', 'teal', 'blue72', 'red45', 'red90', 'sharks', 'hawks', 'x', 'y1'];

describe('hoops lab sheets', () => {
  it('all ten numbers on court are different, for every pair of team ids (the same id twice included)', () => {
    let pairs = 0;
    for (const h of IDS)
      for (const a of IDS) {
        const s = labSides(h, a);
        const nums = [...s.home.players, ...s.away.players].map((p) => p.num);
        expect(new Set(nums).size, `${h} v ${a}: ${nums.join(' ')}`).toBe(10);
        for (const n of nums) {
          expect(n).toBeGreaterThanOrEqual(1);
          expect(n).toBeLessThanOrEqual(HOOPS.sheet.numberPool);
        }
        pairs++;
      }
    expect(pairs).toBe(IDS.length ** 2);
    // Over many generated ids too.
    for (let i = 0; i < 300; i++) {
      const s = labSides(`h${i}`, `a${i * 7}`);
      expect(new Set([...s.home.players, ...s.away.players].map((p) => p.num)).size).toBe(10);
    }
  });

  it('is deterministic, and the home side does not depend on its opponent', () => {
    expect(labSides('red', 'blue')).toEqual(labSides('red', 'blue'));
    expect(labSides('red', 'blue').home).toEqual(labSides('red', 'green').home);
    expect(labTeam('red')).toEqual(labSides('red', 'blue').home);
  });

  it('heights sit in the position bands (the heights knobs); the default rating is the stat baseline', () => {
    for (const id of IDS) {
      labTeam(id).players.forEach((p, i) => {
        expect(p.pos).toBe(POSITIONS[i]);
        const [lo, hi] = heightBand(p.pos);
        expect(p.heightCm).toBeGreaterThanOrEqual(lo);
        expect(p.heightCm).toBeLessThanOrEqual(hi);
      });
    }
    expect(heightBand('C')).toEqual([HOOPS.heights.c.low, HOOPS.heights.c.high]);
    expect(parseTeamId('red').rating).toBe(HOOPS.stat.baseline);
    expect(parseTeamId('blue72')).toEqual({ id: 'blue', rating: 72 });
    expect(labTeam('red').rating).toBe(HOOPS.stat.baseline);
  });
});
