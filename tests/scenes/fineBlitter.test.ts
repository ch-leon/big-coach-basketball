import { describe, expect, it, vi } from 'vitest';

const CANVAS = 1;
const WEBGL = 2;
vi.mock('phaser', () => ({
  default: {
    CANVAS: 1,
    GameObjects: { Components: { TransformMatrix: class { constructor(...m: number[]) { this.m = m; } m: number[]; } } },
  },
}));
const { fineBlitter } = await import('../../src/scenes/fineBlitter');

// The crowd's art is finer than a world pixel (#1617), and a Blitter ignores its own scale.
const made = (type: number) => {
  const calls: { how: string; self: unknown; args: unknown[] }[] = [];
  const blitter = {
    scroll: 1,
    renderWebGL(...args: unknown[]) { calls.push({ how: 'webgl', self: this, args }); },
    renderCanvas(...args: unknown[]) { calls.push({ how: 'canvas', self: this, args }); },
    setScrollFactor(f: number) { this.scroll = f; return this; },
  };
  const scene = { add: { blitter: () => blitter }, game: { renderer: { type } } };
  return { blitter: fineBlitter(scene as never, 'crowd', 2) as unknown as typeof blitter, calls };
};

describe('fineBlitter', () => {
  it('draws through a matrix that shrinks its bobs to the world', () => {
    const { blitter, calls } = made(WEBGL);
    blitter.renderWebGL('renderer', blitter, 'camera');
    blitter.renderCanvas('renderer', blitter, 'camera');
    expect(calls.map((c) => c.how)).toEqual(['webgl', 'canvas']);
    for (const { self, args } of calls) {
      expect(self).toBe(blitter); // the renderer reads its pipeline off `this`
      expect(args.slice(0, 3)).toEqual(['renderer', blitter, 'camera']);
      expect((args[3] as { m: number[] }).m).toEqual([0.5, 0, 0, 0.5, 0, 0]);
    }
  });

  it('scrolls in the finer pixels on a canvas only', () => {
    expect(made(WEBGL).blitter.scroll).toBe(1);
    expect(made(CANVAS).blitter.scroll).toBe(2);
  });
});
