// Juniors who might grow (docs/specs/basketball-recruiting.md §3).
import { beforeAll, describe, expect, it } from 'vitest';
import { exportSave, importSave } from '../../src/core/save';
import type { GameState, Player } from '../../src/core/state';
import { agePlayer, agePlayerPopulation } from '../../src/systems/aging';
import { growAtRollover, growthRange, GROWTH_BANDS, GROWTH_RANGE, heightText, withGrowth } from '../../src/systems/growth';
import { applyAnnualYouth } from '../../src/systems/youth';
import { rolloverRivals } from '../../src/systems/rivals';
import { makeRng } from '../../src/utils/rng';
import { leagueSlotState } from '../helpers/leagueSlot';

let opening: GameState;
beforeAll(async () => { opening = await leagueSlotState(); });

const boy = (i: number, over: Partial<Player> = {}): Player => {
  const { growth: _, ...p } = opening.squad[0]!;
  return { ...p, id: `p${i}`, age: 17 + i % 3, heightCm: 180 + i % 25, ...over };
};
const MADE = 10_000;
const juniors = (): Player[] => Array.from({ length: MADE }, (_, i) => withGrowth(boy(i), 1 + i % 7, 1));

describe('his final height', () => {
  it('falls in the bands the spec gives, over 10,000 made juniors', () => {
    const all = juniors();
    for (const { low, high, share } of GROWTH_BANDS) {
      const n = all.filter(p => { const cm = p.growth!.finalCm - p.heightCm; return cm >= low && cm <= high; }).length;
      expect(Math.abs(n / MADE - share)).toBeLessThan(0.0125); // two and a half standard errors at the widest
    }
  });

  it('is set once: the same career and man give the same height, and it is never set again', () => {
    expect(withGrowth(boy(4), 9, 1)).toEqual(withGrowth(boy(4), 9, 1));
    const set = withGrowth(boy(4), 9, 1);
    expect(withGrowth(set, 10, 3)).toBe(set);
  });

  it('is only for men who arrive at 19 or younger', () => {
    expect(withGrowth(boy(1, { age: 20 }), 9, 1).growth).toBeUndefined();
    for (const p of [...opening.squad, ...opening.freeAgents, ...opening.league.clubs.flatMap(c => c.squad ?? [])]) expect(p.growth !== undefined).toBe(p.age <= 19);
  });

  it('is set for each new intake, and comes through a save', () => {
    const { state } = applyAnnualYouth({ ...structuredClone(opening), season: 2 });
    const arrived = state.freeAgents.filter(p => !opening.freeAgents.some(q => q.id === p.id));
    expect(arrived.length).toBeGreaterThan(0);
    for (const p of arrived) expect(p.growth).toBeDefined();
    const back = importSave(exportSave(opening));
    const growing = (s: GameState) => s.freeAgents.concat(s.squad).filter(p => p.growth).map(p => [p.id, p.growth]);
    expect(back.ok && growing(back.state)).toEqual(growing(opening));
  });
});

it('grows between seasons in two spurts at most, stops by 21 at his final height, and his range always holds the truth', () => {
  let grew = 0, twice = 0;
  for (const made of juniors()) {
    const final = made.growth!.finalCm;
    let p = made, spurts = 0;
    for (let season = 1; p.age < 23; season++) {
      let outer = { low: -Infinity, high: Infinity };
      GROWTH_RANGE.forEach((width, level) => {
        const range = growthRange(p, level);
        if (!range) { expect(p.heightCm).toBe(final); return; }
        expect(range.low).toBeLessThanOrEqual(final);
        expect(range.high).toBeGreaterThanOrEqual(final);
        expect(range.low).toBeGreaterThanOrEqual(p.heightCm);
        expect(range.high - range.low).toBeLessThanOrEqual(width);
        expect(range.low >= outer.low && range.high <= outer.high).toBe(true);
        outer = range;
      });
      const next = agePlayer(p, season + 1);
      expect(next.heightCm).toBeGreaterThanOrEqual(p.heightCm);
      if (next.heightCm > p.heightCm) { spurts++; expect(next.age).toBeLessThanOrEqual(21); }
      p = next;
    }
    expect(p.heightCm).toBe(final);
    expect(p.growth).toBeUndefined();
    expect(spurts).toBeLessThanOrEqual(final - made.heightCm >= 4 ? 2 : 1);
    if (spurts) grew++;
    if (spurts === 2) twice++;
  }
  expect(grew / MADE).toBeGreaterThan(0.45);
  expect(twice).toBeGreaterThan(0);
}, 60_000);

describe('what the coach is told', () => {
  it('shows a new junior the full width, whether or not he will grow', () => {
    for (const p of juniors().slice(0, 500)) expect(GROWTH_RANGE.map((_, level) => { const r = growthRange(p, level)!; return r.high - r.low; })).toEqual([...GROWTH_RANGE]);
    const p = boy(0, { heightCm: 188, growth: { fromCm: 188, finalCm: 188 } });
    expect(heightText(p, 0)).toBe('188 cm, could reach 188–198');
    const { growth: _, ...grown } = p;
    expect(heightText(grown, 0)).toBe('188 cm');
  });

  it('says so in the News when one of his own grows, and only then', () => {
    const s = structuredClone(opening);
    s.season = 2;
    s.squad = s.squad.map((p, i) => ({ ...p, age: 18, growth: { fromCm: p.heightCm, finalCm: p.heightCm + 3, nextSeason: i === 0 ? 2 : 3 } }));
    const { state, notices } = agePlayerPopulation(s);
    const tall = state.squad.find(p => p.id === s.squad[0]!.id)!;
    expect(notices.map(n => n.text)).toEqual([`The doorframe has lost. ${tall.name} is ${tall.heightCm} cm now, up 3 over the break.`]);
  });

  it('leaves a man alone until his season comes', () => {
    const p = boy(0, { growth: { fromCm: 180, finalCm: 183, nextSeason: 3 }, heightCm: 180, age: 18 });
    expect(growAtRollover(p, 2)).toBe(p);
    expect(growAtRollover(p, 3).heightCm).toBe(183);
  });
});

it("a rival's junior grows in his season too", () => {
  const club = structuredClone(opening.league.clubs.find(c => c.squad && c.id !== opening.clubId)!);
  const p = club.squad![0]!;
  Object.assign(p, { age: 18, growth: { fromCm: p.heightCm, finalCm: p.heightCm + 3, nextSeason: 2 } });
  const after = rolloverRivals([club], makeRng(1), 'player', 2);
  const him = [...after.clubs[0]!.squad!, ...after.freeAgents].find(q => q.id === p.id)!;
  expect(him.age).toBe(19);
  expect(him.heightCm).toBe(p.heightCm + 3);
});
