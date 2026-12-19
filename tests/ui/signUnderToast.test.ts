// tests/ui/signUnderToast.test.ts — a signing's card flies under the toast lane (#1656), so its SIGNED
// stamp never covers the "Signed … UNDO" toast, and still over Recruit, the dock, the sheets and ⚙.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeCardMotion } from '../../src/ui/cardMotion';
import { CSS } from '../../src/ui/dom';
import { stubDocument } from './stubDom';

afterEach(() => vi.unstubAllGlobals());

const zOf = (css: string, selector: string): number => {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return Number(/z-index:\s*(\d+)/.exec(css.slice(at, css.indexOf('}', at)))![1]);
};

describe('the signing flight', () => {
  it('sits between everything it flies over and the toast lane', () => {
    const motion = readFileSync('src/ui/cardMotion.css', 'utf8');
    const under = zOf(motion, '.nrl-card-motion-layer.nrl-card-motion-under-toasts');
    expect(under).toBeLessThan(zOf(CSS, '.nrl-toast-lane'));
    for (const below of ['.nrl-screen-region', '.nrl-dock-wrap', '.nrl-nav-sheet']) expect(under).toBeGreaterThan(zOf(CSS, below));
    expect(zOf(motion, '.nrl-card-motion-layer')).toBeGreaterThan(zOf(CSS, '.nrl-toast-lane')); // other card motion is unchanged
  });

  it('puts the layer class on the take, and Recruit asks for it', () => {
    stubDocument();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const box = { left: 0, top: 0, width: 120, height: 150 } as DOMRect;
    const animate = vi.fn(() => ({ cancel: vi.fn(), finished: new Promise(() => {}) }));
    const createElement = document.createElement;
    document.createElement = ((tag: string) => Object.assign(createElement(tag), { animate })) as typeof document.createElement;
    const source = { node: document.createElement('div'), box };
    const target = Object.assign(document.createElement('div'), { getBoundingClientRect: () => box });
    takeCardMotion(source, target, 'green', { layerClass: 'nrl-card-motion-under-toasts' });
    expect(source.node.closest('.nrl-card-motion-layer')?.classList.contains('nrl-card-motion-under-toasts')).toBe(true);
    expect(readFileSync('src/ui/screens/recruit.ts', 'utf8')).toMatch(/layerClass: 'nrl-card-motion-under-toasts'/);
  });
});
