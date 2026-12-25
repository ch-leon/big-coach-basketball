// tests/match/hoops/shotChart.test.ts — the shot chart (#32): one mark for every field goal
// attempted, by anyone, over many matches, and the zones and the picture agree with it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { attackDir, fromBaseline, zoneOf } from '../../../src/match/hoops/court';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { labSides } from '../../../src/match/hoops/sheets';
import { percent, shotMarks, zoneLines } from '../../../src/match/hoops/shots';
import type { HoopsEvent } from '../../../src/match/hoops/snapshot';
import { playerLines, shooting, teamTotals } from '../../../src/match/hoops/totals';
import { chartWidth, placeMarks, shotChartEl } from '../../../src/match/hoops/view/shotChart';
import { stubDocument, type StubNode } from '../../ui/stubDom';

const { home, away } = labSides('red', 'blue');
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const men = Array.from({ length: 20 }, (_, id) => ({ id, side: id < 10 ? ('home' as const) : ('away' as const), num: id, name: `Man ${id}` }));

describe('the shots on the chart', () => {
  it('are the field goals attempted and made, for each side and each man, over many seeds', () => {
    let fouled = 0;
    for (const seed of SEEDS) {
      const { events } = runMatch(home, away, { seed });
      const marks = shotMarks(events);
      const totals = teamTotals(events);
      for (const side of ['home', 'away'] as const) {
        const mine = marks.filter((m) => m.side === side);
        expect({ made: mine.filter((m) => m.made).length, taken: mine.length }).toEqual(shooting(totals[side]));
      }
      for (const l of playerLines(events, men)) {
        const his = marks.filter((m) => m.man === l.id);
        expect([his.filter((m) => m.made).length, his.length]).toEqual([l.shotsMade, l.shotsTaken]);
      }
      fouled += events.filter((e) => e.kind === 'shot' && e.fouled).length;
      // Where it is drawn is where it was taken, at either end.
      for (const m of marks) expect(zoneOf(fromBaseline(attackDir(m.side), m.out, m.across), attackDir(m.side))).toBe(m.zone);
    }
    // The rule that a miss he was fouled on is no shot was put to the test.
    expect(fouled).toBeGreaterThan(40);
  });

  it('add up by zone', () => {
    const marks = shotMarks(runMatch(home, away, { seed: 3 }).events);
    const lines = zoneLines(marks);
    const all = lines.pop()!;
    expect(lines.reduce((a, l) => a + l.taken, 0)).toBe(marks.length);
    expect(all).toEqual({ label: 'All shots', made: marks.filter((m) => m.made).length, taken: marks.length });
    expect(percent({ made: 1, taken: 3 })).toBe('33%');
    expect(percent(zoneLines([])[0]!)).toBe('–');
  });

  it('puts both sides\' right hands on the right of the picture', () => {
    // Facing the hoop: home attacks +x, so its right is +y; away attacks -x, so its right is -y.
    const shot = (side: 'home' | 'away', y: number): HoopsEvent => ({ tick: 0, kind: 'shot', side, man: 0, zone: 'mid', at: { x: side === 'home' ? 23 : 5, y }, text: '' });
    const [h, a] = shotMarks([shot('home', 10), shot('away', 5)]);
    expect(h!.across).toBe(2.5);
    expect(a!.across).toBe(2.5);
    expect(h!.out).toBe(a!.out);
  });
});

describe('the chart on the page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('draws a mark a shot for the side it opens on, then for one man, makes and misses in different shapes', () => {
    stubDocument();
    const marks = shotMarks(runMatch(home, away, { seed: 5 }).events);
    const chart = shotChartEl({ marks, teams: { home: 'Red', away: 'Blue' }, men, first: 'away' }, { w: 362, h: 300 }) as unknown as StubNode;
    const drawn = (kind: string): StubNode[] => chart.querySelectorAll(`[data-shot="${kind}"]`);
    const check = (his: typeof marks): void => {
      expect(drawn('made')).toHaveLength(his.filter((m) => m.made).length);
      expect(drawn('missed')).toHaveLength(his.filter((m) => !m.made).length);
    };
    check(marks.filter((m) => m.side === 'away'));
    expect(new Set(drawn('made').map((n) => n.tagName))).not.toEqual(new Set(drawn('missed').map((n) => n.tagName)));
    const man = marks.find((m) => m.side === 'home')!.man;
    const pick = chart.querySelector('.sc-who')! as StubNode & { value: string };
    pick.value = String(man);
    pick.change();
    check(marks.filter((m) => m.man === man));
  });

  it('hides no shot under another, and keeps each in its zone', () => {
    let near = 0, all = 0;
    for (const seed of SEEDS.slice(0, 10)) {
      const marks = shotMarks(runMatch(home, away, { seed }).events).filter((m) => m.side === 'home');
      const placed = placeMarks(marks, 0.6);
      expect(placed.map((p) => p.mark)).toEqual(marks);
      placed.forEach((p, i) => {
        all++;
        if (placed.some((q, j) => j !== i && Math.hypot(p.x - q.x, p.y - q.y) < 0.3)) near++;
        // One from the very edge of the floor is drawn just inside it.
        if (p.mark.zone !== 'heave' && p.mark.out > 0.36) expect(zoneOf(fromBaseline(1, p.y, p.x - 7.5), 1)).toBe(p.mark.zone);
      });
    }
    expect(near / all).toBeLessThan(0.02);
  });

  it('fits a phone either way up', () => {
    for (const [w, h] of [[424, 180], [362, 460], [308, 400]] as const) expect(chartWidth({ w, h })).toBeLessThanOrEqual(w);
  });
});
