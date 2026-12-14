// tests/match/view/sprintLayer.test.ts — sprint and gas on screen (BAK-208 §8.2).
import { describe, it, expect } from 'vitest';
import { DEPTH_GROUND_MARKS, GAS_COLORS, GroundMarks, SprintLayer, gasColor, sprintMarks } from '../../../src/match/view/sprintLayer';
import type { PlayerSnap, Snapshot } from '../../../src/match/core/snapshot';

const P = (side: 'home' | 'away', slot: number, x: number, extra: Partial<PlayerSnap> = {}): PlayerSnap => ({ side, slot, x, y: 30, pose: 'run', headX: 1, speed: 7, ...extra });
const snap = (players: PlayerSnap[], holder: { side: 'home' | 'away'; slot: number } | null): Snapshot => ({ tick: 1, players, ball: { x: 0, y: 30, lift: 1, holder }, label: '', events: [] });

describe('sprintMarks', () => {
  it('streaks anyone sprinting; gas bars only on the carrier (sprinting or blown) and the men sprinting at him', () => {
    const s = snap(
      [
        P('home', 1, 50, { sprint: true, gas: 0.6 }), // carrier, going
        P('home', 2, 45, { sprint: true, gas: 0.9 }), // support, going: streak only
        P('away', 0, 56, { sprint: true, gas: 0.3 }), // chasing him, close: bar
        P('away', 3, 80, { sprint: true, gas: 1 }), // far away: streak only
        P('away', 4, 52, { gas: 1 }), // cruising: nothing
      ],
      { side: 'home', slot: 1 },
    );
    const m = sprintMarks(s);
    const of = (side: string, slot: number) => m.find((x) => x.side === side && x.slot === slot);
    expect(of('home', 1)).toMatchObject({ streak: true, bar: 0.6 });
    expect(of('home', 2)).toMatchObject({ streak: true, bar: null });
    expect(of('away', 0)).toMatchObject({ streak: true, bar: 0.3 });
    expect(of('away', 3)).toMatchObject({ streak: true, bar: null });
    expect(of('away', 4)).toBeUndefined();
  });
  it('a Jets man going flat out is marked, with his odometer for the dust; a Jets man cruising, or a plain sprinter, is not', () => {
    const s = snap([P('home', 1, 50, { sprint: true, who: 'j', odometer: 41 }), P('home', 2, 45, { sprint: true, who: 'x' }), P('home', 3, 40, { who: 'j' })], null);
    const m = sprintMarks(s, (side, who) => side === 'home' && who === 'j');
    expect(m.find((x) => x.slot === 1)).toMatchObject({ streak: true, jets: true, odo: 41 });
    expect(m.find((x) => x.slot === 2)?.jets).toBeUndefined();
    expect(m.find((x) => x.slot === 3)).toBeUndefined();
    expect(sprintMarks(s).every((x) => x.jets === undefined)).toBe(true);
  });
  it('a blown carrier shows his empty bar in red; no carrier, no bars', () => {
    const blown = sprintMarks(snap([P('home', 1, 50, { blown: true, gas: 0.05 })], { side: 'home', slot: 1 }));
    expect(blown).toEqual([{ side: 'home', slot: 1, streak: false, bar: 0.05, blown: true }]);
    expect(gasColor(0.05, true)).toBe(GAS_COLORS.blown);
    expect(gasColor(0.2, false)).toBe(GAS_COLORS.low);
    expect(gasColor(0.9, false)).toBe(GAS_COLORS.full);
    expect(sprintMarks(snap([P('home', 1, 50, { sprint: true, gas: 0.5 })], null))).toEqual([{ side: 'home', slot: 1, streak: true, bar: null, blown: false }]);
  });
  it('clears gas bars and sprint trails from break pictures, then restores live marks', () => {
    const live = snap([P('home', 1, 50, { sprint: true, gas: 0.1, blown: true, odometer: 8 })], { side: 'home', slot: 1 });
    expect(sprintMarks(live)).toHaveLength(1);
    expect(sprintMarks({ ...live, phase: { kind: 'full-time', since: live.tick } })).toEqual([]);
    expect(sprintMarks(live)).toHaveLength(1);
  });
});

function fakeGraphics() {
  return {
    depth: 0, clears: 0, lines: [] as unknown[][], fills: [] as unknown[][], circles: [] as unknown[][], strokes: [] as unknown[][], destroyed: false,
    setDepth(n: number) { this.depth = n; return this; },
    clear() { this.clears++; this.lines.length = 0; this.fills.length = 0; this.circles.length = 0; this.strokes.length = 0; return this; },
    lineStyle(...args: unknown[]) { this.lines.push(args); return this; },
    lineBetween(...args: unknown[]) { this.lines.push(args); return this; },
    fillStyle() { return this; },
    fillCircle(...args: unknown[]) { this.circles.push(args); return this; },
    fillRect(...args: unknown[]) { this.fills.push(args); return this; },
    strokePoints(...args: unknown[]) { this.strokes.push(args); return this; },
    destroy() { this.destroyed = true; },
  };
}

describe('large-player movement marks', () => {
  it('allocates one ground canvas only on demand, clears it once per frame and on fallback', () => {
    const made: ReturnType<typeof fakeGraphics>[] = [];
    const scene = { add: { graphics: () => { const g = fakeGraphics(); made.push(g); return g; } } };
    const ground = new GroundMarks();
    expect(ground.frame(scene as never, false)).toBeUndefined();
    expect(made).toHaveLength(0);
    const graphic = ground.frame(scene as never, true);
    const first = made[0]!;
    expect(graphic).toBe(first);
    expect(first.depth).toBe(DEPTH_GROUND_MARKS);
    expect(first.clears).toBe(1);
    expect(ground.frame(scene as never, true)).toBe(first);
    expect(first.clears).toBe(2);
    expect(made).toHaveLength(1);
    expect(ground.frame(scene as never, false)).toBeUndefined();
    expect(first.clears).toBe(3);
    ground.destroy();
    expect(first.destroyed).toBe(true);
  });

  it('lets the runner cover a passing chaser’s bar and streaks while keeping his own bar in front', () => {
    const layers = [fakeGraphics(), fakeGraphics()];
    let i = 0;
    const view = new SprintLayer({ add: { graphics: () => layers[i++]! } } as never, 74_000);
    const ground = layers[1]!.setDepth(DEPTH_GROUND_MARKS);
    const sample = snap([
      P('home', 0, 50, { sprint: true, gas: 0.7 }),
      P('away', 0, 51, { sprint: true, gas: 0.2 }),
    ], { side: 'home', slot: 0 });
    view.update(sample, 1, (side) => ({ x: side === 'home' ? 100 : 101, y: 100, faceLeft: false }), ground as never);
    expect(ground.lines.length).toBeGreaterThan(0);
    expect(layers[0]!.lines).toHaveLength(0);
    expect(layers[0]!.depth).toBe(74_000);
    expect(ground.depth).toBe(DEPTH_GROUND_MARKS);
    expect(layers[0]!.fills).toHaveLength(2);
    expect(ground.fills).toHaveLength(2);
    // The bars stay centred beneath the feet even when the players overlap.
    expect(layers[0]!.fills[0]).toEqual([90, 103, 20, 5]);
    expect(ground.fills[0]).toEqual([91, 103, 20, 5]);

    view.update(sample, 1, () => ({ x: 100, y: 100, faceLeft: false }));
    expect(layers[0]!.fills).toHaveLength(4);
    expect(layers[0]!.lines.length).toBeGreaterThan(0);
  });
});
