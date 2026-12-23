// tests/match/hoops/endgame.test.ts — playing the clock (spec §5.10) and overtime (§2): what each side
// does is read from the clocks and the score, and no match ends level.
import { describe, expect, it } from 'vitest';
import { periodName } from '../../../src/match/hoops/clock';
import { otherSide } from '../../../src/match/hoops/court';
import { foulsLate, holds, hurries, lateTaste, runsItOut } from '../../../src/match/hoops/endgame';
import { applyHoops, HOOPS } from '../../../src/match/hoops/knobs';
import { runMatch, type HoopsResult } from '../../../src/match/hoops/runMatch';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { ticks, type HoopsState } from '../../../src/match/hoops/state';
import { boardModel } from '../../../src/match/hoops/view/scoreboard';

const { home, away } = labSides('red', 'blue');

/** A match at `quarter`, with `game` and `shot` seconds left and the side with the ball `up` points ahead. */
function at(quarter: number, game: number, shot: number, up: number): HoopsState {
  const st = new HoopsSim(home, away, 1).state;
  Object.assign(st.clock, { quarter, game: ticks(game), shot: ticks(shot) });
  st.score[st.offence] = 30 + up;
  st.score[otherSide(st.offence)] = 30;
  return st;
}

describe('the side with the ball', () => {
  it('holds for the last shot of a quarter, then plays', () => {
    expect(holds(at(1, 11, 12, 0))).toBe(true);
    expect(holds(at(1, 30, 12, 0))).toBe(false);
    expect(holds(at(1, HOOPS.endgame.lastShot - 1, 12, 0))).toBe(false);
    // Behind by three late in the match there is no time to wait; by one there is.
    expect(holds(at(4, 11, 12, -3))).toBe(false);
    expect(holds(at(4, 11, 12, -1))).toBe(true);
  });

  it('runs a lead out: the shot clock down first, then the match', () => {
    expect(holds(at(4, 40, 10, 2))).toBe(true);
    expect(holds(at(4, 40, 3, 2))).toBe(false);
    expect(runsItOut(at(4, 10, 12, 2))).toBe(true);
    expect(holds(at(4, 1, 12, 2))).toBe(true);
    expect(runsItOut(at(3, 10, 12, 2))).toBe(false);
    expect(runsItOut(at(4, 10, 12, 0))).toBe(false);
  });

  it('hurries when behind, and hunts a three when two will not do', () => {
    expect(hurries(at(4, 30, 12, -2))).toBe(true);
    expect(hurries(at(4, 30, 12, 2))).toBe(false);
    expect(hurries(at(2, 30, 12, -2))).toBe(false);
    expect(lateTaste(at(4, 20, 12, -3), 'three')).toBeGreaterThan(1);
    expect(lateTaste(at(4, 20, 12, -3), 'rim')).toBeLessThan(1);
    for (const zone of ['rim', 'three'] as const) expect(lateTaste(at(4, 20, 12, -2), zone)).toBe(1);
  });
});

describe('the side without it', () => {
  it('fouls when it is behind, within reach, and would not get the ball back in time', () => {
    expect(foulsLate(at(4, 12, 12, 3))).toBe(true);
    expect(foulsLate(at(4, 12, 12, HOOPS.endgame.foulBehind + 1))).toBe(false);
    expect(foulsLate(at(4, 12, 12, 0))).toBe(false);
    expect(foulsLate(at(4, 12, 12, -2))).toBe(false);
    expect(foulsLate(at(4, 22, 6, 3))).toBe(false);
    expect(foulsLate(at(3, 12, 12, 3))).toBe(false);
  });
});

describe('whole matches', () => {
  const N = 120;
  const all: HoopsResult[] = Array.from({ length: N }, (_, i) => runMatch(home, away, { seed: i + 1 }));

  it('never end level; a level match plays overtimes of 1:00 until one is won', () => {
    const extra = all.filter((r) => r.periods.home.length > HOOPS.match.quarters);
    expect(extra.length).toBeGreaterThan(0);
    for (const r of all) expect(r.score.home).not.toBe(r.score.away);
    for (const r of extra) {
      const sum = (ps: number[], n: number): number => ps.slice(0, n).reduce((a, b) => a + b, 0);
      for (let n = HOOPS.match.quarters; n < r.periods.home.length; n++) expect(sum(r.periods.home, n)).toBe(sum(r.periods.away, n));
      const played = r.men.filter((m) => m.side === 'home').reduce((a, m) => a + m.played, 0) / 5;
      const clock = HOOPS.match.quarters * HOOPS.clock.quarter + (r.periods.home.length - HOOPS.match.quarters) * HOOPS.clock.overtime;
      expect(Math.abs(played - clock)).toBeLessThan(1.5);
    }
  });

  it('fouls to stop the clock only come late, from the side behind, and never put a man out', () => {
    let n = 0;
    for (const r of all)
      for (const e of r.events) {
        if (e.kind !== 'foul' || e.detail !== 'late') continue;
        n++;
        expect(e.personal).toBeLessThan(HOOPS.foul.out);
      }
    expect(n).toBeGreaterThan(0);
  });

  it('a side sitting on a lead rarely lets the shot clock beat it', () => {
    const lost = all.flatMap((r) => r.events).filter((e) => e.kind === 'turnover' && e.detail === 'shot-clock' && e.quarter! >= HOOPS.match.quarters);
    expect(lost.length / N).toBeLessThan(0.1);
  });

  it('with overtime off, a level match is a tie as it was', () => {
    const undo = applyHoops({ 'clock.overtime': 0 });
    try {
      const level = all.find((r) => r.periods.home.length > HOOPS.match.quarters)!;
      const r = runMatch(home, away, { seed: level.seed });
      expect(r.score.home).toBe(r.score.away);
      expect(r.periods.home).toHaveLength(HOOPS.match.quarters);
    } finally {
      undo();
    }
  });
});

describe('the scoreboard', () => {
  it('names the overtimes', () => {
    expect([4, 5, 6].map((q) => periodName({ quarters: 4 }, q))).toEqual(['Q4', 'OT', 'OT2']);
    const sim = new HoopsSim(home, away, 1);
    while (sim.state.phase.kind === 'tip') sim.step();
    sim.state.clock.quarter = 5;
    expect(boardModel(sim.snapshot()).period).toBe('OT');
  });
});
