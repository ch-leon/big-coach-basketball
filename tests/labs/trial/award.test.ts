import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scenes: { Events: { SHUTDOWN: 'shutdown' } } } }));
import { TrialView } from '../../../src/labs/art/trial/view';
import { toFieldPt } from '../../../src/match/core/field';
import type { PlayerSnap, Side, Snapshot } from '../../../src/match/core/snapshot';
import { DEFAULT_AWAY, DEFAULT_HOME, labSheet } from '../../../src/match/lab/sheets';
import { LiveSim } from '../../../src/match/league/live';
import { applyTuning } from '../../../src/match/league/tuning';
import { scene } from './scene';

const sheets = { home: labSheet(DEFAULT_HOME), away: labSheet(DEFAULT_AWAY) };
/** The Match Lab's own matches: the tick of a try, and the defender still going down as it is awarded. */
const tries = [
  { seed: 1, tick: 1221, side: 'away', slot: 1, fact: 'fall' },
  { seed: 10, tick: 2406, side: 'home', slot: 6, fact: 'fall' },
  { seed: 14, tick: 2326, side: 'home', slot: 3, fact: 'miss' },
  { seed: 6, tick: 382, side: 'home', slot: 4, fact: 'dummyBite' },
] as const;

const recorded = new Map<number, Snapshot[]>();
/** Every tick from just before the award to just after the conversion takes over. */
function record({ seed, tick }: { seed: number; tick: number }) {
  let ticks = recorded.get(seed);
  if (!ticks) {
    // The tries were found with the hooker always at dummy-half (before engine revision 48).
    const restore = applyTuning({ 'dhCover.on': 0, 'live.restartChaseOn': 0 });
    const sim = new LiveSim(sheets.home, sheets.away, seed, { touchJudges: true, scuffles: { mode: 'occasional' } });
    ticks = [];
    while (sim.snapshot().tick < tick + 52) {
      sim.step();
      const s = sim.snapshot();
      if (s.tick >= tick - 3) ticks.push(s);
    }
    restore();
    recorded.set(seed, ticks);
  }
  return ticks;
}

function open() {
  const world = scene({ contact: true });
  let ring: { side: Side; x: number; y: number } | null = null;
  world.surface.focus.carrier = t => { ring = t; };
  const view = new TrialView(world.surface, sheets);
  view.drawing.select(88);
  return { view, actor: (p: Pick<PlayerSnap, 'side' | 'slot'>) => world.surface.players[p.side][p.slot]!, ring: () => ring, surface: world.surface };
}

afterEach(() => vi.unstubAllGlobals());

describe('the award does not interrupt the men around the try (#1720)', () => {
  it('covers tries at both ends', () => {
    const ends = tries.map(t => Math.sign(record(t).find(s => s.tick === t.tick)!.players.find(p => p.tryTick !== undefined)!.x - 50));
    expect(new Set(ends)).toEqual(new Set([-1, 1]));
  });

  for (const t of tries) it(`lets the beaten defender finish his ${t.fact} on seed ${t.seed}`, () => {
    const ticks = record(t);
    const at = (tick: number) => ticks.find(s => s.tick === tick)!;
    const man = (s: Snapshot) => s.players.find(p => p.side === t.side && p.slot === t.slot)!;
    expect(at(t.tick).phase?.kind).toBe('try');
    const before = man(at(t.tick - 1))[t.fact];
    expect(before).toBeDefined();
    expect(man(at(t.tick))[t.fact]).toEqual(before);

    const { view, actor } = open();
    try {
      const body = actor(t).sprite;
      const path: { x: number; y: number; reacting: boolean }[] = [];
      for (let tick = t.tick - 1; tick < t.tick + 30; tick++) for (const alpha of [.5, 1]) {
        view.draw(at(tick - 1), at(tick), alpha);
        path.push({ x: body.x, y: body.y, reacting: body.texture.key.includes('miss-') });
      }
      // Still in the same reaction on the award, then out of it once, for good, without a jump.
      expect(path[1]!.reacting && path[2]!.reacting && path[3]!.reacting).toBe(true);
      const up = path.findIndex(p => !p.reacting);
      expect(up).toBeGreaterThan(3);
      expect(path.slice(up).some(p => p.reacting)).toBe(false);
      for (let i = 1; i < path.length; i++) {
        expect(Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y), `half tick ${i}`).toBeLessThan(8);
      }
    } finally {
      view.drawing.dispose(false);
    }
  });

  for (const reduced of [false, true]) it(`keeps one ring under the scorer until the conversion${reduced ? ' with reduced motion' : ''}`, () => {
    if (reduced) vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    for (const t of tries.slice(0, 2)) {
      const ticks = record(t);
      const { view, actor, ring, surface } = open();
      const draw = (tick: number, alpha: number) => {
        const cur = ticks.find(s => s.tick === tick)!;
        view.draw(ticks.find(s => s.tick === tick - 1)!, cur, alpha);
        const scorer = cur.players.find(p => p.tryTick !== undefined)!;
        const feet = actor(scorer);
        expect(ring(), `tick ${tick} + ${alpha}`).toEqual({ side: scorer.side, x: feet.sprite.x, y: feet.groundY });
        return { ...ring()! };
      };
      try {
        expect(view.drawing.reduced).toBe(reduced);
        for (let tick = t.tick; tick < t.tick + 50; tick++) for (const alpha of [0, .4, 1]) draw(tick, alpha);
        // A pause redraws the same tick; a replay seek comes back to it from elsewhere.
        const held = draw(t.tick + 25, 1);
        expect(draw(t.tick + 25, 1)).toEqual(held);
        draw(t.tick + 4, 1);
        expect(draw(t.tick + 25, 1)).toEqual(held);
        // The dive leaves the simulated spot behind; reduced motion stays on it.
        const cur = ticks.find(s => s.tick === t.tick + 25)!;
        const f = toFieldPt(cur.players.find(p => p.tryTick !== undefined)!);
        const spot = surface.fieldToWorld(f.fx, f.fy);
        expect(Math.abs(held.x - spot.x) > 6).toBe(!reduced);
      } finally {
        view.drawing.dispose(false);
      }
    }
  });
});
