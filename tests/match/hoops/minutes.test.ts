// tests/match/hoops/minutes.test.ts — a side that plays to a minutes plan (spec §6.3).
import { describe, expect, it } from 'vitest';
import { measureMatches, sidesFor, type HoopsScenario } from '../../../src/match/hoops/balance/measure';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { wanted } from '../../../src/match/hoops/rotation';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides, minutesPlan, type HoopsTeamSheet } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { ticks, type HoopsState } from '../../../src/match/hoops/state';

const { home: RED, away: BLUE } = labSides('red', 'blue');
const MIXED = [420, 390, 300, 210, 120];
const planned = (starters: readonly number[]): HoopsTeamSheet => ({ ...RED, minutes: minutesPlan(starters) });

/** A minute into the last quarter, every starter with 4:00 behind him and the bench with 1:00. */
function late(sheet: HoopsTeamSheet): HoopsState {
  const st = new HoopsSim(sheet, BLUE, 5).state;
  Object.assign(st.clock, { quarter: 4, game: ticks(60) });
  for (const m of st.men) Object.assign(m, { played: ticks(m.place < 5 ? 240 : 180), since: ticks(30), legs: 90 });
  return st;
}
const off = (st: HoopsState): (readonly [number, number, string])[] => wanted(st, 'home', { quarter: 4, left: st.clock.game }).map((c) => [c.p.man.place, c.on.place, c.reason] as const);

describe('a minutes plan', () => {
  it('gives each man his minutes, starters from 2:00 to 7:00 and the men behind them the rest', () => {
    const sc: HoopsScenario = { name: 'mixed', pairs: { home: 60, away: 60 }, minutes: MIXED };
    const results = Array.from({ length: 60 }, (_, i) => {
      const s = sidesFor(sc, i + 1);
      return runMatch(s.home, s.away, { seed: i + 1 });
    });
    const stats = measureMatches(results, undefined, MIXED);
    // 30 s is the promise over 400 matches (balance/minutes.json); sixty leave each man's average ±5.
    for (let i = 0; i < 10; i++) expect(Math.abs(stats[`plan-${i}`]!.mean), `man ${i}`).toBeLessThan(40);
  }, 60_000);

  it('sends the man behind on when he is owed minutes, and the starter back when he has had them', () => {
    const st = late(planned([240, 300, 300, 300, 300]));
    expect(off(st)).toContainEqual([0, 5, 'rotation']);
    st.players[1]!.man = st.men[6]!;
    expect(off(st)).toContainEqual([6, 1, 'rotation']);
  });

  it('never beats tired legs, foul trouble, fouling out, an injury or a blowout', () => {
    const all = planned([480, 480, 480, 480, 480]);
    const tired = late(all);
    tired.men[0]!.legs = HOOPS.rotation.off - 1;
    expect(off(tired)).toContainEqual([0, 5, 'legs']);
    const out = late(all);
    out.men[1]!.fouls = HOOPS.foul.out;
    out.men[2]!.hurt = true;
    expect(off(out)).toContainEqual([1, 6, 'fouled-out']);
    expect(off(out)).toContainEqual([2, 7, 'hurt']);
    const trouble = late(all);
    trouble.men[3]!.fouls = HOOPS.foul.out - 1;
    expect(wanted(trouble, 'home', { quarter: 3, left: ticks(60) }).map((c) => [c.p.man.place, c.on.place, c.reason])).toEqual([[3, 8, 'foul-trouble']]);
    const settled = late(all);
    settled.score.home = HOOPS.rotation.blowoutMargin;
    expect(off(settled).map((c) => c[2])).toEqual(Array.from({ length: 5 }, () => 'blowout'));
  });

  it('a man given the whole match is not rested', () => {
    for (const seed of [1, 2, 3]) {
      const r = runMatch(planned([480, 480, 480, 480, 480]), BLUE, { seed });
      expect(r.events.filter((e) => e.kind === 'substitution' && e.side === 'home' && e.detail === 'rotation' && e.off! < 5)).toEqual([]);
    }
  }, 60_000);

  it('overtime is the starters\', whatever the bench is still owed', () => {
    const st = late(planned([120, 120, 120, 120, 120]));
    expect(off(st).map((c) => c[2])).toContain('rotation');
    const extra = { quarter: 5, left: ticks(HOOPS.clock.overtime) };
    expect(wanted(st, 'home', extra)).toEqual([]);
    st.players[2]!.man = st.men[7]!;
    expect(wanted(st, 'home', extra).map((c) => [c.p.man.place, c.on.place, c.reason])).toEqual([[7, 2, 'rotation']]);
  });

  it('gives way to a rotation the coach names at a break', () => {
    const sim = new HoopsSim({ ...planned(MIXED), breaks: [null, { rotation: 'tight' }] }, BLUE, 3);
    while (sim.state.clock.quarter < 2) sim.step();
    expect(sim.state.minutes.home).toEqual(minutesPlan(MIXED));
    while (sim.state.clock.quarter < 3) sim.step();
    expect(sim.state.minutes.home).toBeNull();
    expect(sim.state.rotation.home).toBe('tight');
  }, 60_000);

  it('the same seed plays the same match', () => {
    expect(runMatch(planned(MIXED), BLUE, { seed: 4 })).toEqual(runMatch(planned(MIXED), BLUE, { seed: 4 }));
  }, 60_000);
});
