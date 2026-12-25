// tests/match/hoops/matchups.test.ts — who guards whom (docs/specs/basketball-live-match.md §6.2).
import { describe, expect, it } from 'vitest';
import { callsText, parseCalls, type CallInput } from '../../../src/match/hoops/calls';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { answer, bite, chosen, OWN_MEN, parseMatchUps, putOn, validMatchUps } from '../../../src/match/hoops/matchups';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides, parseTeamId } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { inSlot, markOf, type HoopsState } from '../../../src/match/hoops/state';
import { doubled } from '../../../src/match/hoops/tactics';

const stateOf = (home: string, away: string): HoopsState => {
  const s = labSides(home, away);
  const st = new HoopsSim(s.home, s.away, 1).state;
  st.offence = 'away';
  return st;
};

describe('who guards whom', () => {
  it('swaps two men round, and says nothing when every man has his own', () => {
    expect(putOn(OWN_MEN, 2, 0)).toEqual([2, 1, 0, 3, 4]);
    expect(putOn([2, 1, 0, 3, 4], 0, 0)).toEqual([0, 1, 2, 3, 4]);
    expect(putOn(OWN_MEN, 1, 1)).toEqual([0, 1, 2, 3, 4]);
    expect(chosen({ guards: [0, 1, 2, 3, 4] })).toBeUndefined();
    expect(chosen({ guards: OWN_MEN, double: 0 })).toBeDefined();
    for (const bad of [null, {}, { guards: [0, 1, 2, 3] }, { guards: [0, 0, 2, 3, 4] }, { guards: [0, 1, 2, 3, 5] }, { guards: OWN_MEN, double: 7 }]) expect(validMatchUps(bad)).toBe(false);
  });

  it('pairs them off both ways, through a switch on a screen as well', () => {
    // A three-way change, so that one way round is not the same as the other.
    const st = stateOf('red', 'blue');
    st.matchUps.home = { guards: [2, 0, 1, 3, 4] };
    const pairs = (): number[] => [0, 1, 2, 3, 4].map((i) => {
      const a = inSlot(st, 'away', i), d = markOf(st, a);
      expect(markOf(st, d)).toBe(a);
      return d.slot;
    });
    expect(pairs()).toEqual([2, 0, 1, 3, 4]);
    st.swap = [2, 4];
    expect(pairs()).toEqual([4, 0, 1, 3, 2]);
    // At the other end his choice has nothing to say.
    Object.assign(st, { swap: null, offence: 'home' });
    expect(pairs()).toEqual([0, 1, 2, 3, 4]);
  });

  it('takes the shine off a star when a better man is put on him, adds to it for a worse one, and costs an ordinary man nothing', () => {
    const st = stateOf('red.sf20', 'blue.pg20');
    const star = inSlot(st, 'away', 0);
    expect(bite(st, star)).toBe(0);
    st.matchUps.home = { guards: putOn(OWN_MEN, 2, 0) };
    expect(bite(st, star)).toBeGreaterThan(1);
    expect(bite(st, star)).toBeLessThanOrEqual(HOOPS.matchup.most);
    // Switched off him, the stopper stops nothing.
    st.swap = [2, 4];
    expect(bite(st, star)).toBeLessThan(1);
    const weak = stateOf('red.c-20', 'blue.pg20');
    weak.matchUps.home = { guards: putOn(OWN_MEN, 4, 0) };
    expect(bite(weak, inSlot(weak, 'away', 0))).toBeLessThan(0);
  });

  it('keeps a second man on the one he names, softer than the live call', () => {
    const st = stateOf('red.twoonsg.coach', 'blue');
    expect(doubled(st, 'home')).toEqual({ man: inSlot(st, 'away', 1), is: HOOPS.matchup.double });
    st.calls.home!.active = { call: 'double', man: inSlot(st, 'away', 3).man.id, from: 0, trips: 3 };
    expect(doubled(st, 'home')).toEqual({ man: inSlot(st, 'away', 3), is: HOOPS.call.double });
  });

  it('has the coach the match plays for answer a hot man with a better stopper, once, and nobody else\'s', () => {
    const st = stateOf('red.sf20.coach', 'blue.coach');
    answer(st, 'home');
    expect(st.matchUps.home).toBeNull();
    st.points[inSlot(st, 'away', 0).man.id] = HOOPS.matchup.hot;
    answer(st, 'home');
    expect(st.matchUps.home).toEqual({ guards: [2, 1, 0, 3, 4] });
    expect(st.events.filter((e) => e.detail === 'matchup')).toHaveLength(1);
    answer(st, 'home');
    expect(st.events.filter((e) => e.detail === 'matchup')).toHaveLength(1);
    const alone = stateOf('red.sf20', 'blue');
    alone.points[inSlot(alone, 'away', 0).man.id] = 20;
    answer(alone, 'home');
    expect(alone.matchUps.home).toBeNull();
  });

  it('goes in a lab address and in a call', () => {
    expect(parseTeamId('red.sfonpg.twoonpg').matchUps).toEqual({ guards: [2, 1, 0, 3, 4], double: 0 });
    expect(parseMatchUps('g01233')).toBeUndefined();
    const calls: CallInput[] = [
      { tick: 900, side: 'home', call: 'timeout', plan: { matchUps: { guards: [2, 1, 0, 3, 4], double: 0 } } },
      { tick: 950, side: 'away', call: 'timeout', plan: { defence: 'zone', matchUps: { guards: [0, 1, 2, 4, 3] } }, five: [10, 11, 12, 13, 14] },
    ];
    expect(parseCalls(callsText(calls))).toEqual(calls);
  });

  it('changes in a timeout, and back', () => {
    const { home, away } = labSides('red', 'blue');
    const calls: CallInput[] = [{ tick: 200, side: 'home', call: 'timeout', plan: { matchUps: { guards: [2, 1, 0, 3, 4] } } }];
    const sim = new HoopsSim({ ...home, calls: { timeouts: 2, live: 8, each: 2 } }, away, 4, calls);
    while (sim.state.phase.kind !== 'timeout') sim.step();
    expect(sim.snapshot().matchUps).toEqual({ home: { guards: [2, 1, 0, 3, 4] }, away: null });
    calls.push({ tick: sim.tick + 400, side: 'home', call: 'timeout', plan: { matchUps: { guards: OWN_MEN } } });
    while (sim.state.calls.home!.timeouts > 0) sim.step();
    expect(sim.snapshot().matchUps.home).toBeNull();
  }, 60_000);

  it('plays every seed as before when nobody has chosen, and the same match twice when somebody has', () => {
    const { home, away } = labSides('red', 'blue');
    for (let seed = 1; seed <= 4; seed++) expect(runMatch({ ...home, matchUps: { guards: OWN_MEN } }, away, { seed })).toEqual(runMatch(home, away, { seed }));
    const s = labSides('red.sf20.sfonpg.zone', 'blue.pg20.motion');
    const one = runMatch(s.home, s.away, { seed: 3 });
    expect(runMatch(s.home, s.away, { seed: 3 })).toEqual(one);
  }, 60_000);
});
