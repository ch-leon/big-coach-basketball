// tests/match/hoops/flow.test.ts — the flow of a match (flow.ts) and its chart: checked
// against the event log over many seeds by counting the long way round, and by hand on
// small matches where the answer is plain.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Side } from '../../../src/match/hoops/court';
import { ahead, matchFlow } from '../../../src/match/hoops/flow';
import { runMatch, type HoopsResult } from '../../../src/match/hoops/runMatch';
import { labSides } from '../../../src/match/hoops/sheets';
import type { HoopsEvent } from '../../../src/match/hoops/snapshot';
import { flowFacts, flowPlot, leadPath, scoreAt } from '../../../src/match/hoops/view/flowChart';

const SEEDS = 40;
const names = { home: 'Red', away: 'Blue' };
let games: HoopsResult[] = [];
beforeAll(() => {
  const t = labSides('red', 'blue');
  games = Array.from({ length: SEEDS }, (_, i) => runMatch(t.home, t.away, { seed: i + 1 }));
}, 120_000);

/** A match of four 100-tick quarters from its scores: `h2` is two points to home, `|` a new quarter. */
function match(scores: string): HoopsEvent[] {
  const out: HoopsEvent[] = [{ tick: 0, kind: 'tip-off', side: 'home', quarter: 1, text: '' }];
  scores.split('|').forEach((part, q) => {
    if (q) out.push({ tick: q * 120, kind: 'quarter-start', side: 'home', quarter: q + 1, text: '' });
    part.trim().split(/\s+/).filter(Boolean).forEach((s, i) => out.push({ tick: q * 120 + 10 * (i + 1), kind: 'make', side: s[0] === 'h' ? 'home' : 'away', points: Number(s[1]) as 1 | 2 | 3, text: '' }));
    out.push({ tick: q * 120 + 100, kind: 'quarter-end', side: 'home', quarter: q + 1, text: '' });
  });
  return out;
}

describe('the flow against the event log, over many seeds', () => {
  it('ends on the final score, and holds every score in order', () => {
    for (const g of games) {
      const f = matchFlow(g.events);
      expect(f.quarters).toBe(g.periods.home.length);
      expect(f.points.length).toBe(g.events.filter((e) => e.kind === 'make').length);
      expect(f.points[f.points.length - 1]!.score).toEqual(g.score);
      for (let q = 1; q <= f.quarters; q++)
        for (const side of ['home', 'away'] as const)
          expect(f.points.filter((p) => p.quarter === q && p.side === side).reduce((a, p) => a + p.points, 0), `seed ${g.seed} Q${q} ${side}`).toBe(g.periods[side][q - 1]);
      f.points.forEach((p, i) => {
        expect(p.at).toBeGreaterThanOrEqual(Math.max(p.quarter - 1, f.points[i - 1]?.at ?? 0));
        expect(p.at).toBeLessThanOrEqual(p.quarter);
      });
    }
  });

  it('has the lead changes, times level, biggest leads and biggest run that the log has', () => {
    for (const g of games) {
      const f = matchFlow(g.events);
      const why = `seed ${g.seed}`;
      // Another way round: home's lead after each score, as a plain list.
      const makes = g.events.filter((e) => e.kind === 'make');
      const leads = makes.map((_, i) => makes.slice(0, i + 1).reduce((a, e) => a + (e.side === 'home' ? e.points! : -e.points!), 0));
      const signs = leads.map(Math.sign).filter((s) => s !== 0);
      expect(f.leadChanges.length, why).toBe(signs.filter((s, i) => i > 0 && s !== signs[i - 1]).length);
      expect(f.level.length, why).toBe(leads.filter((l) => l === 0).length);
      expect(f.biggestLead.home?.lead ?? 0, why).toBe(Math.max(0, ...leads));
      expect(Math.abs(f.biggestLead.away?.lead ?? 0), why).toBe(Math.max(0, ...leads.map((l) => -l)));
      // Runs as words of one letter.
      const runs = makes.map((e) => (e.side === 'home' ? 'h' : 'a').repeat(e.points!)).join('').match(/h+|a+/g)!;
      expect(f.biggestRun!.points, why).toBe(Math.max(...runs.map((r) => r.length)));
      expect(f.biggestRun!.side, why).toBe(runs.find((r) => r.length === f.biggestRun!.points)![0] === 'h' ? 'home' : 'away');
      const { from, to, side } = f.biggestRun!;
      expect(f.points.filter((p) => p.tick >= from.tick && p.tick <= to.tick && p.side !== side), why).toEqual([]);
    }
  });
});

describe('the flow of a small match', () => {
  it('counts a lead change through level, not the first lead, and not a side that gets its lead back from level', () => {
    // 2–0, 2–2 (level), 4–2 (home again), 4–5 (change), 5–5 (level), 5–7, 8–7 (change).
    const f = matchFlow(match('h2 a2 h2 | a3 h1 | a2 | h3'));
    expect(f.leadChanges.map((p) => [p.quarter, ahead(p)])).toEqual([[2, 'away'], [4, 'home']]);
    expect(f.level.map((p) => p.score.home)).toEqual([2, 5]);
    expect(f.biggestLead.home!.lead).toBe(2);
    expect(f.biggestLead.away!.lead).toBe(-2);
  });

  it('a run goes on through a break; of two the same, the first is the biggest', () => {
    const f = matchFlow(match('h2 a3 | a2 a1 h3 | h3 a1 | h1'));
    expect(f.biggestRun).toMatchObject({ side: 'away', points: 6, from: { quarter: 1 }, to: { quarter: 2 } });
    expect(flowFacts(f, names)[0]).toEqual(['Biggest run', 'Blue, 6 in a row, Q1 to Q2']);
  });

  it('says so when a side never led, when the lead never changed and when nobody scored', () => {
    const one = matchFlow(match('h2 | h3 a2 | | h1'));
    expect(one.biggestLead.away).toBeNull();
    expect(Object.fromEntries(flowFacts(one, names))).toEqual({ 'Biggest run': 'Red, 5 in a row, Q1 to Q2', 'Last lead change': 'none', 'Lead changes': '0, and level 0 times', 'Biggest lead': 'Red 5, Blue 0' });
    const none = matchFlow(match('| | |'));
    expect(none).toMatchObject({ quarters: 4, points: [], biggestRun: null });
    expect(flowFacts(none, names)[0]).toEqual(['Biggest run', 'none']);
    // Past the fourth quarter it is overtime.
    expect(flowFacts(matchFlow(match('h2||| | a3')), names)[1]).toEqual(['Last lead change', 'OT, Blue 3–2']);
  });
});

describe('the chart', () => {
  it('keeps the whole lead inside, home above the line and away below, at both phone sizes', () => {
    for (const room of [{ w: 362, h: 132 }, { w: 424, h: 138 }]) for (const g of games) {
      const f = matchFlow(g.events);
      const p = flowPlot(f, room);
      for (const s of f.points) {
        expect(p.x(s.at)).toBeGreaterThanOrEqual(p.x(0));
        expect(p.x(s.at)).toBeLessThanOrEqual(room.w);
        expect(p.y(s.lead)).toBeGreaterThanOrEqual(0);
        expect(p.y(s.lead)).toBeLessThanOrEqual(room.h - 12);
        expect(Math.sign(p.y(0) - p.y(s.lead))).toBe(Math.sign(s.lead));
      }
      expect(p.ticks).toContain(0);
      expect(p.ticks.length).toBeLessThanOrEqual(6);
      expect(leadPath(f, p).match(/V/g)).toHaveLength(f.points.length);
    }
  });

  it('reads the score at any place along it', () => {
    const f = matchFlow(match('h2 a3 | | | h1'));
    const read = (at: number): Record<Side, number> | undefined => scoreAt(f, at)?.score;
    expect(read(0)).toBeUndefined();
    expect(read(0.1)).toEqual({ home: 2, away: 0 });
    expect(read(2.5)).toEqual({ home: 2, away: 3 });
    expect(read(4)).toEqual({ home: 3, away: 3 });
  });
});
