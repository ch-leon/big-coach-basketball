// tests/match/hoops/homeEdge.test.ts — what a home crowd does in the match (docs/specs/basketball-grounds.md §1).
import { describe, expect, it } from 'vitest';
import { freeThrowChance } from '../../../src/match/hoops/contests';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { shotSituationFor } from '../../../src/match/hoops/phases/shot';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';

const { home, away } = labSides('red', 'blue');

describe('the home edge', () => {
  it('lifts the hosts\' shots and puts the visitors off at the line, in step with the crowd', () => {
    const plan = (homeEdge: number, id: number): number => {
      const st = new HoopsSim({ ...home, homeEdge }, away, 1).state;
      const p = st.players[id]!;
      return shotSituationFor(st, p, p.body.pos, 'set', false).plan!;
    };
    expect(plan(1, 2) - plan(0, 2)).toBeCloseTo(HOOPS.home.shot, 9);
    expect(plan(0.5, 2) - plan(0, 2)).toBeCloseTo(HOOPS.home.shot / 2, 9);
    expect(plan(1, 7)).toBeCloseTo(plan(0, 7), 9);
    const ft = { shooting: 60, iq: 60, clutch: false };
    expect(freeThrowChance(ft) - freeThrowChance({ ...ft, noise: 1 })).toBeCloseTo(HOOPS.home.free / 100, 9);
  });

  it('with none set, or none to speak of, every match is the match it was; with one, a replay is the same', () => {
    for (let seed = 1; seed <= 6; seed++) expect(runMatch({ ...home, homeEdge: 0 }, away, { seed })).toEqual(runMatch(home, away, { seed }));
    const full = labSides('red.crowd100', 'blue');
    expect(full.home.homeEdge).toBe(1);
    expect(runMatch(full.home, full.away, { seed: 3 })).toEqual(runMatch(full.home, full.away, { seed: 3 }));
  }, 60_000);
});
