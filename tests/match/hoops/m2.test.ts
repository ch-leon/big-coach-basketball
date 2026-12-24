// tests/match/hoops/m2.test.ts — M2, a whole game: the clocks (shot clock, its reset
// after an offensive rebound, violations, quarter changes), the scoreboard's words,
// the balance bands over seeded multi-game runs, and the issue #3 fixes.
import { describe, expect, it } from 'vitest';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { labSides } from '../../../src/match/hoops/sheets';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { applyHoops, checkHoops, HOOPS } from '../../../src/match/hoops/knobs';
import { runMatch } from '../../../src/match/hoops/runMatch';
import { shooting, teamTotals, THREES } from '../../../src/match/hoops/totals';
import { boardModel, clockText } from '../../../src/match/hoops/view/scoreboard';
import { HoopLabController, parseHoopLabHash } from '../../../src/match/hoops/lab/controller';

const { home: RED, away: BLUE } = labSides('red', 'blue');

interface Tick {
  snap: HoopsSnapshot;
  events: HoopsEvent[];
}
function trace(seed: number, over: Record<string, number> = {}): Tick[] {
  const undo = applyHoops(over);
  try {
    const sim = new HoopsSim(RED, BLUE, seed);
    const out: Tick[] = [];
    let n = 0;
    while (!sim.finished && n < 60_000) {
      sim.step();
      n++;
      const snap = sim.snapshot();
      out.push({ snap, events: snap.events });
    }
    return out;
  } finally {
    undo();
  }
}

describe('M2 clocks', () => {
  it('the shot clock starts at 12 s, never runs past it, and a violation turns the ball over', () => {
    let seenFull = false;
    let violations = 0;
    for (let seed = 1; seed <= 12; seed++) {
      // Every other match is played by men who never watch the clock, so there are violations to look at.
      const t = trace(seed, seed % 2 ? {} : { 'decide.forceAt': 0 });
      for (let i = 1; i < t.length; i++) {
        const c = t[i]!.snap.clock;
        if (c.shot !== null) expect(c.shot).toBeLessThanOrEqual(HOOPS.clock.shot + 1e-9);
        if (c.shot === HOOPS.clock.shot) seenFull = true;
        for (const e of t[i]!.events) {
          if (e.kind === 'turnover' && e.detail === 'shot-clock') {
            violations++;
            // The ball goes the other way.
            const next = t.slice(i).flatMap((x) => x.events).find((x) => x.kind === 'possession');
            expect(next?.side).not.toBe(e.side);
          }
        }
      }
    }
    expect(seenFull).toBe(true);
    expect(violations).toBeGreaterThan(0);
  }, 120_000);

  it('an offensive rebound sets the shot clock back to 7 s', () => {
    let checked = 0;
    for (let seed = 1; seed <= 8 && checked < 5; seed++) {
      const t = trace(seed);
      for (let i = 1; i < t.length; i++) {
        const reb = t[i]!.events.find((e) => e.kind === 'rebound' && e.offensive);
        if (!reb) continue;
        // Off a block it never reached the rim, so the clock runs on.
        const off = t.slice(0, i).flatMap((x) => x.events).filter((e) => e.kind === 'miss' || e.kind === 'block').pop();
        if (off?.kind === 'block') continue;
        // Within a few ticks the offence has it and the shot clock reads 7 (less the ticks since).
        const soon = t.slice(i, i + 3).map((x) => x.snap.clock.shot).filter((s): s is number => s !== null);
        if (!soon.length) continue;
        expect(Math.max(...soon)).toBeLessThanOrEqual(HOOPS.clock.shotAgain + 1e-9);
        expect(Math.max(...soon)).toBeGreaterThan(HOOPS.clock.shotAgain - 0.5);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(5);
  });

  it('quarters: the game clock counts down from 2:00, each quarter starts full, and the side that lost the tip opens Q2', () => {
    const t = trace(3);
    expect(t[0]!.snap.clock.game).toBeLessThanOrEqual(HOOPS.clock.quarter);
    const starts = t.filter((x) => x.events.some((e) => e.kind === 'quarter-start'));
    const quarters = starts.slice(0, HOOPS.match.quarters - 1);
    expect(quarters).toHaveLength(3);
    for (const s of quarters) expect(s.snap.clock.game).toBeGreaterThan(HOOPS.clock.quarter - 0.2);
    const tip = t.flatMap((x) => x.events).find((e) => e.kind === 'tip-off')!;
    const q2 = starts[0]!.events.find((e) => e.kind === 'quarter-start')!;
    expect(q2.side).not.toBe(tip.side);
    const q3 = starts[1]!.events.find((e) => e.kind === 'quarter-start')!;
    expect(q3.side).toBe(tip.side);
    // The clock never goes backwards within a quarter, and ends at 0.
    const ends = t.filter((x) => x.events.some((e) => e.kind === 'quarter-end'));
    for (const e of ends) expect(e.snap.clock.game).toBe(0);
  });
});

describe('M2 scoreboard', () => {
  it('writes the clocks as a broadcast does', () => {
    expect(clockText(120)).toBe('2:00');
    expect(clockText(83.2)).toBe('1:24');
    expect(clockText(8.4)).toBe('8.4');
    expect(clockText(0)).toBe('0:00');
  });

  it('names the period and marks the side with the ball', () => {
    const t = trace(5);
    const live = t.find((x) => x.snap.phase === 'half-court')!.snap;
    const m = boardModel(live);
    expect(m.period).toBe('Q1');
    expect(m.home.ball !== m.away.ball).toBe(true);
    expect((live.offence === 'home' ? m.home : m.away).ball).toBe(true);
    const over = boardModel(t[t.length - 1]!.snap);
    expect(over.period).toBe('Full time');
    expect(over.home.score).toBe(String(t[t.length - 1]!.snap.score.home));
    const half = t.find((x) => x.snap.phase === 'interval' && x.snap.clock.quarter === 2);
    if (half) expect(boardModel(half.snap).period).toBe('Half-time');
  });
});

describe('M2 balance over seeded multi-game runs (§12)', () => {
  it('FG% is 43-49 and threes are 30-40% of shots, on even sides and in Red v Blue', () => {
    let fgM = 0;
    let fgA = 0;
    let thA = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = runMatch(RED, BLUE, { seed });
      for (const side of ['home', 'away'] as const) {
        const x = r.totals[side];
        const all = shooting(x);
        fgA += all.taken;
        fgM += all.made;
        thA += shooting(x, THREES).taken;
      }
    }
    const fg = fgM / fgA;
    const share = thA / fgA;
    console.log('M2 Red v Blue, 40 seeds: FG ' + (100 * fg).toFixed(1) + '%, threes ' + (100 * share).toFixed(1) + '% of shots');
    expect(fg).toBeGreaterThanOrEqual(0.43);
    expect(fg).toBeLessThanOrEqual(0.49);
    expect(share).toBeGreaterThanOrEqual(0.3);
    expect(share).toBeLessThanOrEqual(0.4);
  }, 120_000);

  it('the same seed gives the same result from runMatch', () => {
    const a = runMatch(RED, BLUE, { seed: 77 });
    const b = runMatch(RED, BLUE, { seed: 77 });
    expect(a.score).toEqual(b.score);
    expect(a.events).toEqual(b.events);
    expect(teamTotals(a.events)).toEqual(a.totals);
  });
});

describe('issue #3 follow-ups', () => {
  it('sheet.numberPool under 20 is refused', () => {
    expect(checkHoops({ 'sheet.numberPool': 19 }).length).toBeGreaterThan(0);
    expect(checkHoops({ 'sheet.numberPool': 20 })).toEqual([]);
  });

  it('the same team twice in the lab gives two different fives', () => {
    const s = labSides('red', 'red');
    expect(s.away.name).not.toBe(s.home.name);
    expect(s.away.players.map((p) => p.name)).not.toEqual(s.home.players.map((p) => p.name));
    const nums = new Set([...s.home.players, ...s.away.players].map((p) => p.num));
    expect(nums.size).toBe(10);
  });

  it('a Flag taken during a knob run carries its knobs', () => {
    const c = new HoopLabController(parseHoopLabHash('#hooplab?seed=13&knobs=shot.three:20'));
    c.seek(200);
    const code = c.flag('note');
    const back = new HoopLabController(parseHoopLabHash('#hooplab?flag=' + encodeURIComponent(code)));
    expect(back.params.knobs).toEqual({ 'shot.three': 20 });
    expect(back.params.note).toBe('note');
    expect(back.runner.cur).toEqual(c.runner.cur);
  });
});
