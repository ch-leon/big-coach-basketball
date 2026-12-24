// tests/ui/drillScenes.test.ts: every drill scene has room for as many players as the best building trains.
import { describe, expect, it } from 'vitest';
import { DRILL_PLACES, DRILLS } from '../../src/data/drills';
import type { Mark, SceneActor } from '../../src/ui/screens/drillActor';
import { DRILL_DURATION_MS, DRILL_SCENE_HEIGHT, DRILL_SCENE_WIDTH, DRILL_STILL_MS, paintDrillScene } from '../../src/ui/screens/drillScenes';

/** Takes every call and draws nothing: the marks are what is checked. */
function blank(): CanvasRenderingContext2D {
  const canvas = { width: 0, height: 0, getContext: () => blank(), ownerDocument: { createElement: () => ({ width: 0, height: 0, getContext: () => blank() }) } };
  return new Proxy({ canvas } as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? (k === 'createImageData' ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => undefined),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
}

describe('drill scenes', () => {
  it('last no longer than they did', () => { expect(DRILL_DURATION_MS).toBeLessThanOrEqual(3300); });

  const most = Math.max(...DRILL_PLACES);
  for (const { id } of DRILLS) for (let n = 1; n <= most; n++) {
    it(`${id} keeps ${n} in the picture, apart, from start to finish`, () => {
      const ctx = blank();
      for (const t of [0, DRILL_STILL_MS[id], 900, 1800, 2700, DRILL_DURATION_MS]) {
        const marks: Mark[] = [];
        const actors = Array.from({ length: n }, (_, i): SceneActor => (mark) => { marks[i] = mark; return { x: mark.x, y: mark.y - 20 }; });
        paintDrillScene(ctx, id, actors, t);
        expect(marks.filter(Boolean)).toHaveLength(n);
        for (const { x, y } of marks) {
          expect(x).toBeGreaterThan(8);
          expect(x).toBeLessThan(DRILL_SCENE_WIDTH - 8);
          expect(y).toBeGreaterThan(40);
          expect(y).toBeLessThanOrEqual(DRILL_SCENE_HEIGHT);
        }
        const xs = marks.map(m => m.x).sort((a, b) => a - b);
        for (let i = 1; i < n; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThan(12);
      }
    });
  }
});
