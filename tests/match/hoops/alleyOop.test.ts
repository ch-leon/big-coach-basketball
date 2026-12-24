// tests/match/hoops/alleyOop.test.ts — the alley-oop (spec §5.3): thrown up at the rim for a man who
// can get there, finished in the air on the tick he catches it, and labelled all the way for the picture.
import { beforeAll, describe, expect, it } from 'vitest';
import { ballPlace } from '../../../src/match/hoops/ball';
import { lobChance, passChance, shotChance, type PassSituation, type ShotSituation } from '../../../src/match/hoops/contests';
import { attackDir, distToHoop } from '../../../src/match/hoops/court';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { teamTotals } from '../../../src/match/hoops/totals';

const { home, away } = labSides('red', 'blue');
const N = 12;
let games: HoopsSnapshot[][] = [];
beforeAll(() => {
  games = Array.from({ length: N }, (_, i) => {
    const sim = new HoopsSim(home, away, i + 1);
    const out: HoopsSnapshot[] = [];
    while (!sim.finished) {
      sim.step();
      out.push(sim.snapshot());
    }
    return out;
  });
}, 120_000);

describe('who is thrown a lob', () => {
  const sit = { finish: 60, heightCm: 200, passing: 60 };
  it('a taller man and a better finisher more often, and from a better passer', () => {
    const p = lobChance(sit);
    expect(p).toBeCloseTo(HOOPS.lob.chance / 100, 6);
    expect(lobChance({ ...sit, heightCm: 210 })).toBeGreaterThan(p);
    expect(lobChance({ ...sit, heightCm: 185 })).toBeLessThan(p);
    expect(lobChance({ ...sit, finish: 50 })).toBeLessThan(p);
    expect(lobChance({ ...sit, passing: 50 })).toBeLessThan(p);
  });

  it('it goes over the lane but is harder to throw, and easier to finish', () => {
    const pass: PassSituation = { length: 6, passing: 60, lane: true, pressure: false };
    expect(passChance({ ...pass, lob: true })).toBeCloseTo(passChance({ ...pass, lane: false }) - HOOPS.lob.penalty / 100, 6);
    const shot: ShotSituation = { zone: 'rim', skill: 60, heightCm: 200, defender: null, style: 'catch', late: false };
    expect(shotChance({ ...shot, oop: true })).toBeCloseTo(shotChance(shot) + HOOPS.lob.finish / 100, 6);
  });
});

describe('alley-oops in the match', () => {
  it('a lob caught at the rim is a shot from that tick, and says so on the shot and what became of it', () => {
    let finished = 0;
    for (const g of games) {
      g.forEach((s, i) => {
        const b = s.ball;
        const next = g[i + 1];
        if (b.kind !== 'pass' || !b.lob || b.fate !== 'complete' || !next || next.ball.kind !== 'held') return;
        const who = next.players[b.receiver]!;
        expect(next.ball.by).toBe(b.receiver);
        if (distToHoop(who.at, attackDir(who.side)) >= HOOPS.zones.rim) return;
        expect(next.phase).toBe('shot');
        const shot = g.slice(i).flatMap((x) => x.events).find((e) => e.kind === 'shot')!;
        expect(shot.player).toBe(b.receiver);
        // Knocked off his line in the air, he takes a plain shot.
        expect(shot.oop === true).toBe(shot.zone === 'rim');
        if (shot.oop) finished++;
      });
      const oops = g.flatMap((s) => s.events).filter((e) => e.oop);
      const up = oops.filter((e) => e.kind === 'shot').length;
      expect(oops.filter((e) => e.kind === 'make' || e.kind === 'miss').length).toBeLessThanOrEqual(up);
      for (const s of g) if (s.ball.kind === 'shot' && s.ball.oop) expect(s.ball.zone).toBe('rim');
    }
    expect(finished).toBeGreaterThan(N / 2);
  });

  it('there are one or two a match, and the totals count them', () => {
    let lobs = 0;
    let oops = 0;
    for (const g of games) {
      const t = teamTotals(g.flatMap((s) => s.events));
      lobs += t.home.lobs + t.away.lobs;
      oops += t.home.oops + t.away.oops;
    }
    expect(lobs).toBeGreaterThanOrEqual(oops);
    expect(oops / N).toBeGreaterThan(0.5);
    expect(oops / N).toBeLessThan(3);
  });

  it('the ball comes down to rim height', () => {
    const ball = { kind: 'pass', from: { x: 0, y: 0 }, to: { x: 6, y: 0 }, t0: 0, ticks: 10, passer: 0, receiver: 1, fate: 'complete', by: null, setup: true, lob: true } as const;
    const none = (): never => {
      throw new Error('nobody holds it');
    };
    expect(ballPlace(ball, 10, none).lift).toBeCloseTo(HOOPS.court.rimHeight, 6);
    expect(ballPlace(ball, 5, none).lift).toBeGreaterThan(HOOPS.court.rimHeight);
  });
});
