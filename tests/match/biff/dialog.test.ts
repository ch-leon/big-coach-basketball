// The BIFF dialog's frame loop, on a small stand-in DOM (the vitest environment has none).
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('../../../src/match/biff/pitch', () => ({ pitch: () => ({ draw() {}, close() {} }) }));
vi.mock('../../../src/ui/orientation', () => ({ ROTATE_ON_CLASS: 'rotate', showLandscapeDialog: () => () => {} }));
vi.mock('../../../src/labs/art/chibi/portrait', () => ({ drawBust: () => ({ w: 1, h: 1, data: new Uint8ClampedArray(4) }) }));

import { showBiff } from '../../../src/match/biff/dialog';
import { sideSheet } from '../../../src/match/balance/measure';
import { setHapticsEnabled } from '../../../src/ui/haptics';
import type { Scuffle } from '../../../src/match/league/scuffle';

/** Finds a child for any selector, and records every text write. */
class Node {
  writes: string[] = [];
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  open = true;
  hidden = false;
  onclick?: () => void;
  classList = { toggle() {}, add() {}, remove() {}, contains: () => false };
  private text = '';
  private found = new Map<string, Node>();
  get textContent(): string { return this.text; }
  set textContent(value: string) { this.text = value; this.writes.push(value); }
  querySelector(selector: string): Node {
    if (!this.found.has(selector)) this.found.set(selector, new Node());
    return this.found.get(selector)!;
  }
  getContext() { return { createImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() {} }; }
  addEventListener() {}
  setAttribute() {}
  append() {}
  focus() {}
  remove() {}
}

const prompt: Scuffle = {
  tick: 50, offender: 'home', cause: 'ruck', automatic: 'home',
  home: { key: 'h', name: 'Prop', strength: 50, energy: .8 },
  away: { key: 'a', name: 'Lock', strength: 60, energy: .7 },
};

/** A dialog whose frames are stepped by hand, 1/60 s at a time. */
function openBiff() {
  let now = 0;
  let next: ((now: number) => void) | undefined;
  const made: Node[] = [];
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('requestAnimationFrame', (fn: typeof next) => { next = fn; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => { next = undefined; });
  vi.stubGlobal('localStorage', { getItem: () => '1', setItem() {} });
  const buzzes: unknown[] = [];
  vi.stubGlobal('navigator', { vibrate: (pattern: unknown) => { buzzes.push(pattern); return true; } });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('document', {
    hidden: false, body: new Node(), documentElement: new Node(),
    createElement: () => { const node = new Node(); made.push(node); return node; },
    addEventListener() {}, removeEventListener() {},
  });
  showBiff({
    home: sideSheet('H', { rating: 60 }), away: sideSheet('A', { rating: 60 }), side: 'home', prompt,
    save: () => true, resume() {}, sound() {},
  });
  const ring = made[0];
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 60); i++) { now += 1000 / 60; next?.(now); }
  };
  run(.5);
  ring.querySelector('[data-hb-start]').onclick!();
  return { ring, run, buzzes };
}

afterEach(() => { setHapticsEnabled(false); vi.unstubAllGlobals(); });

test('the fight writes its text only when it changes', () => {
  const { ring, run } = openBiff();
  run(12);
  const clock = ring.querySelector('.clock').writes;
  expect(clock).toEqual(['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', '0'].slice(0, clock.length));
  expect(clock.length).toBeGreaterThan(3);
  const call = ring.querySelector('.feedback').writes;
  expect(call.slice(0, 2)).toEqual(['Ready?', 'Biff!']);
  for (const writes of [call, ring.querySelector('.hint').writes, ring.querySelector('.punch').querySelector('small').writes]) {
    expect(writes.length).toBeGreaterThan(0);
    expect(writes.filter((text, i) => text === writes[i - 1])).toEqual([]);
  }
});

test('impacts buzz the phone, never while the fight is paused or with Vibration off', () => {
  setHapticsEnabled(true);
  const { ring, run, buzzes } = openBiff();
  run(1);
  ring.querySelector('.clock').onclick!();
  const before = buzzes.length;
  run(15);
  expect(buzzes.length).toBe(before);
  run(.5);
  ring.querySelector('[data-biff-guide]').onclick!(); // Resume
  run(12);
  expect(buzzes.length).toBeGreaterThan(before);
  setHapticsEnabled(false);
  const off = openBiff();
  off.run(12);
  expect(off.buzzes).toEqual([]);
});
