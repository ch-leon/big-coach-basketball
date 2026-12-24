// tests/match/hoops/believable.test.ts — results a fan would believe: the better side usually
// wins but not always, big men guard the rim and rebound, and a blocked shot is played out.
import { beforeAll, describe, expect, it } from 'vitest';
import { attackDir, distToHoop } from '../../../src/match/hoops/court';
import { applyHoops, HOOPS } from '../../../src/match/hoops/knobs';
import { contesterOf } from '../../../src/match/hoops/phases/shot';
import { labSides, sheetForId } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsEvent, HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { makeMen } from '../../../src/match/hoops/state';

const { home, away } = labSides('red', 'blue');
const play = (seed: number): HoopsSnapshot[] => {
  const sim = new HoopsSim(home, away, seed);
  const out: HoopsSnapshot[] = [];
  while (!sim.finished) {
    sim.step();
    out.push(sim.snapshot());
  }
  return out;
};
let games: HoopsSnapshot[][] = [];
beforeAll(() => {
  games = [1, 2, 3, 4, 5, 6].map(play);
}, 120_000);
const events = (g: HoopsSnapshot[]): HoopsEvent[] => g.flatMap((s) => s.events);

describe('blocks in the match (§5.7)', () => {
  it('come at a rate a fan would know, and each is one side stopping the other', () => {
    const blocks = games.flatMap((g) => events(g).filter((e) => e.kind === 'block'));
    expect(blocks.length / games.length).toBeGreaterThan(1);
    expect(blocks.length / games.length).toBeLessThan(6);
    for (const e of blocks) expect(Math.floor(e.player! / 5)).not.toBe(Math.floor(e.to! / 5));
  });

  it('a blocked shot is not also a make or a miss, and the ball is played on', () => {
    for (const g of games) {
      const es = events(g);
      es.forEach((e, i) => {
        if (e.kind !== 'block') return;
        expect(es.slice(0, i).reverse().find((x) => x.kind === 'shot')!.player).toBe(e.to);
        expect(['make', 'miss']).not.toContain(es[i + 1]?.kind);
      });
    }
  });

  it('the shot clock is not given back to the side that was blocked', () => {
    let kept = 0;
    for (const g of games) {
      g.forEach((s, i) => {
        if (!s.events.some((e) => e.kind === 'block')) return;
        const at = g.findIndex((x, k) => k > i && x.events.length > 0);
        const next = g[at];
        if (!next?.events.some((e) => e.kind === 'rebound' && e.offensive)) return;
        kept++;
        expect(next.clock.shot).toBeLessThanOrEqual(s.clock.shot!);
      });
    }
    expect(kept).toBeGreaterThan(0);
  });
});

describe('who contests at the rim', () => {
  it('the man in reach who leaves him least, not the nearest; away from it, the nearest', () => {
    const sim = new HoopsSim(home, away, 3);
    const st = sim.state;
    const shooter = st.players.find((p) => p.side === st.offence)!;
    const [small, big] = [0, 4].map((slot) => st.players.find((p) => p.side !== st.offence && p.slot === slot)!);
    const hoop = { x: attackDir(shooter.side) > 0 ? HOOPS.court.length - HOOPS.court.hoopIn : HOOPS.court.hoopIn, y: HOOPS.court.width / 2 };
    const put = (at: { x: number; y: number }): void => {
      for (const p of st.players) p.body.pos = { x: HOOPS.court.length / 2, y: 1 };
      small!.body.pos = { x: at.x, y: at.y + 1.2 };
      big!.body.pos = { x: at.x, y: at.y - 1.6 };
    };
    put(hoop);
    expect(contesterOf(st, shooter, hoop)!.p.id).toBe(big!.id);
    // But not from two metres off with somebody else all over the shooter.
    small!.body.pos = { x: hoop.x, y: hoop.y + 0.8 };
    small!.body.vel = { x: 0, y: 0 };
    expect(contesterOf(st, shooter, hoop)!.p.id).toBe(small!.id);
    const out = { x: hoop.x - 6 * attackDir(shooter.side), y: hoop.y };
    expect(distToHoop(out, attackDir(shooter.side))).toBeCloseTo(6, 6);
    put(out);
    expect(contesterOf(st, shooter, out)!.p.id).toBe(small!.id);
  });
});

describe('how much a rating shows', () => {
  it('stats are drawn toward the baseline by stat.effect, and at 1 are the sheet\'s own', () => {
    const sheet = home.players[0]!;
    const speed = (): number => makeMen({ home, away })[0]!.sheet.stats.speed;
    expect(speed()).toBeCloseTo(60 + (sheet.stats.speed - 60) * HOOPS.stat.effect, 9);
    const undo = applyHoops({ 'stat.effect': 1 });
    try {
      expect(speed()).toBe(sheet.stats.speed);
    } finally {
      undo();
    }
  });

  it('the lab can put out a taller side, or one better at one stat', () => {
    const base = sheetForId('red');
    expect(sheetForId('red.tall10').players.map((p) => p.heightCm)).toEqual(base.players.map((p) => p.heightCm + 10));
    expect(sheetForId('red.handling15').players.map((p) => p.stats.handling)).toEqual(base.players.map((p) => Math.min(100, p.stats.handling + 15)));
    expect(sheetForId('red.handling15').players.map((p) => p.stats.speed)).toEqual(base.players.map((p) => p.stats.speed));
  });
});
