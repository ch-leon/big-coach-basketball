// tests/match/hoops/sim.test.ts — the M1 sim: deterministic per seed, replayable to any
// tick, every possession ends in a make or a change of possession, the ball is never
// lost, and on even sides the made-shot and offensive-rebound shares sit in a loose
// band around spec §12 (the measured numbers are printed).
import { describe, expect, it } from 'vitest';
import { replayRange, replayTo } from '../../../src/match/core/engine';
import { HoopsSim, hoopsFactory } from '../../../src/match/hoops/sim';
import { labTeam } from '../../../src/match/hoops/sheets';
import { copyHoopsSnapshot, type HoopsEvent, type HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { applyHoops, HOOPS } from '../../../src/match/hoops/knobs';

const RED = labTeam('red');
const BLUE = labTeam('blue');
const factory = hoopsFactory(RED, BLUE);

function play(seed: number, each?: (s: HoopsSnapshot) => void): { events: HoopsEvent[]; last: HoopsSnapshot; ticks: number } {
  const sim = new HoopsSim(RED, BLUE, seed);
  const events: HoopsEvent[] = [];
  let n = 0;
  while (!sim.finished && n < 60_000) {
    sim.step();
    n++;
    const s = sim.snapshot();
    events.push(...s.events);
    each?.(s);
  }
  return { events, last: sim.snapshot(), ticks: n };
}

describe('hoops sim: determinism', () => {
  it('the same seed gives the same events and final snapshot; another seed differs', () => {
    const a = play(11);
    const b = play(11);
    expect(a.events).toEqual(b.events);
    expect(a.last).toEqual(b.last);
    const c = play(12);
    expect(c.events).not.toEqual(a.events);
  });

  it('finishes after `match.possessions` possessions', () => {
    const { events, last } = play(5);
    expect(last.finished).toBe(true);
    expect(events.filter((e) => e.kind === 'possession')).toHaveLength(HOOPS.match.possessions);
    expect(events[events.length - 1]!.kind).toBe('end');
    const undo = applyHoops({ 'match.possessions': 4 });
    try {
      expect(play(5).events.filter((e) => e.kind === 'possession')).toHaveLength(4);
    } finally {
      undo();
    }
  });

  it('replayTo matches stepping, and replayRange matches it tick for tick', () => {
    const sim = new HoopsSim(RED, BLUE, 21);
    const seen: HoopsSnapshot[] = [];
    for (let i = 0; i < 900; i++) {
      sim.step();
      seen.push(copyHoopsSnapshot(sim.snapshot()));
    }
    for (const t of [1, 137, 450, 900]) expect(replayTo(factory, 21, t)).toEqual(seen[t - 1]);
    const range = replayRange(factory, 21, 300, 320, copyHoopsSnapshot);
    expect(range).toEqual(seen.slice(299, 320));
  });
});

describe('hoops sim: possessions and the ball', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`seed ${seed}: each possession ends in a make or a change of possession; the ball is always held, in the air or chased`, () => {
      const { events } = play(seed, (s) => {
        const b = s.ball;
        expect(['held', 'pass', 'shot', 'loose']).toContain(b.kind);
        if (b.kind === 'held') expect(s.players[b.by]).toBeDefined();
        if (b.kind === 'loose') expect(s.players[b.chaser]!.job).toBe('chase');
        if (b.kind === 'pass') expect(s.players[b.receiver]!.side).toBe(s.players[b.passer]!.side);
        expect(Number.isFinite(s.ballAt.x) && Number.isFinite(s.ballAt.y)).toBe(true);
        for (const p of s.players) expect(p.at.x).toBeGreaterThanOrEqual(-1.01);
      });
      // Split the events into possessions: each ends in a make or a defensive rebound (or the end).
      let side = events[0]!.side;
      let ended = false;
      for (const e of events) {
        if (e.kind === 'possession') {
          if (e !== events[0]) expect(ended).toBe(true);
          expect(e.side === side ? e === events[0] : true).toBe(true);
          side = e.side;
          ended = false;
        }
        if (e.kind === 'make') {
          expect(e.side).toBe(side);
          ended = true;
        }
        if (e.kind === 'rebound' && !e.offensive) {
          expect(e.side).not.toBe(side);
          ended = true;
        }
        if (e.kind === 'rebound' && e.offensive) expect(e.side).toBe(side);
        if (e.kind === 'shot' || e.kind === 'pass' || e.kind === 'drive') expect(e.side).toBe(side);
      }
      expect(ended).toBe(true);
    });
  }

  it('the score is the sum of the makes', () => {
    const { events, last } = play(9);
    const sum = (side: string) => events.filter((e) => e.kind === 'make' && e.side === side).reduce((a, e) => a + e.points!, 0);
    expect(last.score).toEqual({ home: sum('home'), away: sum('away') });
  });
});

describe('hoops sim: rates on even sides (§12, loose band)', () => {
  it('made-shot share and offensive-rebound share over a few hundred possessions', () => {
    let shots = 0;
    let makes = 0;
    let misses = 0;
    let oreb = 0;
    let poss = 0;
    const zones: Record<string, number> = {};
    for (let seed = 1; seed <= 20; seed++) {
      for (const e of play(seed).events) {
        if (e.kind === 'shot') {
          shots++;
          zones[e.zone!] = (zones[e.zone!] ?? 0) + 1;
        }
        if (e.kind === 'make') makes++;
        if (e.kind === 'miss') misses++;
        if (e.kind === 'rebound' && e.offensive) oreb++;
        if (e.kind === 'possession') poss++;
      }
    }
    const fg = makes / shots;
    const orb = oreb / misses;
    const mix = Object.entries(zones).map(([z, n]) => `${z} ${((100 * n) / shots).toFixed(1)}%`).join(', ');
    console.log(`hoops M1, 20 seeds: ${poss} possessions, ${shots} shots, FG ${(100 * fg).toFixed(1)}% (spec 43–49), offensive rebounds ${(100 * orb).toFixed(1)}% of misses (spec 22–30); mix: ${mix}`);
    expect(poss).toBeGreaterThanOrEqual(300);
    // Loose: M1 has no screens or cuts, so open looks are rarer than the full game's (see the tuning reference).
    expect(fg).toBeGreaterThan(0.3);
    expect(fg).toBeLessThan(0.55);
    expect(orb).toBeGreaterThan(0.17);
    expect(orb).toBeLessThan(0.35);
  });
});
