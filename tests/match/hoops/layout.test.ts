// tests/match/hoops/layout.test.ts — what can be checked about the lab's picture without
// eyes, at a phone upright (390 × 844) and on its side (844 × 390): the court projected as
// the rugby pitch is, everything inside the viewport, the court and the panel apart, text
// big enough, the half in play in the window with all ten players in it and apart, and the
// ball in the window through whole matches. Whether it actually reads is for a person in the lab.
import { describe, expect, it } from 'vitest';
import { gridToScreen } from '../../../src/world/iso';
import { TICK_S } from '../../../src/match/core/engine';
import { hoopAt } from '../../../src/match/hoops/court';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { labSides } from '../../../src/match/hoops/sheets';
import {
  cameraTarget,
  clampPopup,
  courtToWorld,
  FIGURE_ART_PX,
  headingToScreen,
  hoopsLayout,
  inCourt,
  LIFT_PX,
  MIN_TEXT_PX,
  panCamera,
  popupClearOf,
  SET_VIEW,
  snapPx,
  TILES_PER_M,
  toScreen,
  worldToCourt,
  type Rect,
  type Viewport,
} from '../../../src/match/hoops/view/layout';
import { popupFor } from '../../../src/match/hoops/view/popups';
import type { HoopsSnapshot } from '../../../src/match/hoops/snapshot';

const SIZES: Viewport[] = [
  { w: 390, h: 844 },
  { w: 844, h: 390 },
];
/** Two pairs of feet at least this far apart on screen, art px, read as two players. */
const APART = 6;
const inside = (r: Rect, vp: Viewport): boolean => r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= vp.w + 0.01 && r.y + r.h <= vp.h + 0.01;
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

/** Snapshots at the first look of each half-court set (players at rest on their spots). */
function sets(seed: number, max = 6): HoopsSnapshot[] {
  const t = labSides('red', 'blue');
  const sim = new HoopsSim(t.home, t.away, seed);
  const out: HoopsSnapshot[] = [];
  let last = sim.snapshot().phase;
  let wait = -1;
  while (!sim.finished && out.length < max) {
    sim.step();
    const s = sim.snapshot();
    if (s.phase === 'half-court' && last === 'bring-up') wait = 3;
    if (wait > 0 && --wait === 0 && s.phase === 'half-court') out.push(s);
    last = s.phase;
  }
  return out;
}

describe('projection', () => {
  it('is the rugby pitch\'s isometric grid: two across for one down, the length running down-right, the width down-left', () => {
    for (const [x, y] of [[1, 0], [0, 1], [28, 15], [13.7, 2.2]] as const) {
      const g = gridToScreen(x * TILES_PER_M, y * TILES_PER_M);
      const w = courtToWorld(x, y);
      expect(w.x).toBeCloseTo(g.x, 9);
      expect(w.y).toBeCloseTo(g.y, 9);
    }
    const along = headingToScreen(1, 0);
    const across = headingToScreen(0, 1);
    expect(along.x).toBeGreaterThan(0);
    expect(along.y).toBeCloseTo(along.x / 2, 9);
    expect(across.x).toBeCloseTo(-along.x, 9);
    expect(across.y).toBeCloseTo(along.y, 9);
  });

  it('goes to the screen and back, and height is straight up', () => {
    for (const [x, y] of [[0, 0], [28, 15], [14, 7.5], [-2, 16.5]] as const) {
      const w = courtToWorld(x, y);
      const c = worldToCourt(w.x, w.y);
      expect(c.x).toBeCloseTo(x, 9);
      expect(c.y).toBeCloseTo(y, 9);
      const up = courtToWorld(x, y, HOOPS.court.rimHeight);
      expect(up.x).toBeCloseTo(w.x, 9);
      expect(w.y - up.y).toBeCloseTo(HOOPS.court.rimHeight * LIFT_PX, 9);
    }
  });
});

describe('hoops lab layout', () => {
  for (const vp of SIZES) {
    const l = hoopsLayout(vp);
    describe(`${vp.w} × ${vp.h} (${l.orientation})`, () => {
      it('board, court and panel are inside the viewport and do not overlap', () => {
        for (const r of [l.board, l.court, l.panel]) expect(inside(r, vp)).toBe(true);
        expect(overlap(l.court, l.panel)).toBe(false);
        expect(overlap(l.board, l.court)).toBe(false);
        expect(overlap(l.board, l.panel)).toBe(false);
        expect(l.panel.h).toBeGreaterThanOrEqual(200);
        expect(l.panel.w).toBeGreaterThanOrEqual(200);
      });

      it('text is at least a readable size, and the art sits at a whole zoom that shows a half-court set', () => {
        for (const px of [l.boardPx, l.popupPx, l.panelPx, l.hintPx]) expect(px).toBeGreaterThanOrEqual(MIN_TEXT_PX);
        // The camera counts canvas px, so this holds at any screen density.
        for (const density of [1, 1.5, 2]) {
          const at = hoopsLayout(vp, undefined, density);
          expect(Number.isInteger(at.zoom)).toBe(true);
          expect(at.zoom).toBeGreaterThanOrEqual(1);
          expect(at.artPx * at.density).toBeCloseTo(at.zoom, 9);
          expect(at.view.w).toBeGreaterThanOrEqual(SET_VIEW.w);
          expect(at.view.h).toBeGreaterThanOrEqual(SET_VIEW.h);
          expect(snapPx(at, 3.337) * at.zoom).toBeCloseTo(Math.round(3.337 * at.zoom), 9);
        }
        // Bodies are big enough to tell apart: 28 art px of player at the smallest zoom that is used.
        expect(FIGURE_ART_PX * l.artPx).toBeGreaterThanOrEqual(28);
      });

      it('in each half-court set the ball, the hoop attacked and all ten players are in the window, no two in one place', () => {
        for (const seed of [1, 2, 3]) {
          const list = sets(seed);
          expect(list.length).toBe(6);
          for (const s of list) {
            const cam = cameraTarget(l, s);
            const why = `seed ${seed} tick ${s.tick}`;
            const feet = s.players.map((p) => courtToWorld(p.at.x, p.at.y));
            feet.forEach((f, i) => {
              expect(inCourt(l, toScreen(l, cam, f)), `player ${i}'s feet, ${why}`).toBe(true);
              expect(inCourt(l, toScreen(l, cam, { x: f.x, y: f.y - FIGURE_ART_PX })), `player ${i}'s head, ${why}`).toBe(true);
            });
            for (let i = 0; i < feet.length; i++)
              for (let j = i + 1; j < feet.length; j++)
                expect(Math.hypot(feet[i]!.x - feet[j]!.x, feet[i]!.y - feet[j]!.y), `players ${i} and ${j}, ${why}`).toBeGreaterThanOrEqual(APART);
            const hoop = hoopAt(s.dir);
            expect(inCourt(l, toScreen(l, cam, courtToWorld(hoop.x, hoop.y, HOOPS.court.rimHeight))), `rim, ${why}`).toBe(true);
            expect(inCourt(l, toScreen(l, cam, courtToWorld(s.ballAt.x, s.ballAt.y))), `ball, ${why}`).toBe(true);
          }
        }
      });

      it('through a whole match the panning window never loses the ball, and shows the rim at every make', () => {
        const t = labSides('red', 'blue');
        const sim = new HoopsSim(t.home, t.away, 7);
        const cam = cameraTarget(l, sim.snapshot());
        const target = { x: 0, y: 0 };
        let makes = 0;
        while (!sim.finished) {
          sim.step();
          const s = sim.snapshot();
          panCamera(cam, cameraTarget(l, s, target), TICK_S);
          expect(inCourt(l, toScreen(l, cam, courtToWorld(s.ballAt.x, s.ballAt.y))), `ball at tick ${s.tick}`).toBe(true);
          for (const e of s.events) {
            if (e.kind !== 'make' || e.tick !== s.tick) continue;
            makes++;
            const hoop = hoopAt(e.side === 'home' ? 1 : -1);
            expect(inCourt(l, toScreen(l, cam, courtToWorld(hoop.x, hoop.y, HOOPS.court.rimHeight))), `rim at tick ${s.tick}`).toBe(true);
          }
        }
        expect(makes).toBeGreaterThan(5);
      });

      it('a pop-up is kept inside the court window, even at a corner', () => {
        const w = 160;
        const h = l.popupPx * 1.4;
        for (const [x, y] of [[-50, -50], [vp.w + 50, vp.h + 50], [l.court.x, l.court.y]] as const) {
          const p = clampPopup(l.court, x, y, w, h);
          expect(inCourt(l, { x: p.x - w / 2, y: p.y - h / 2 })).toBe(true);
          expect(inCourt(l, { x: p.x + w / 2, y: p.y + h / 2 })).toBe(true);
        }
      });
    });
  }

  it('on a notched iPhone (safe-area insets) at its real density, nothing overlaps and the art stays crisp', () => {
    const cases = [
      { vp: { w: 844, h: 390 }, safe: { top: 0, right: 47, bottom: 21, left: 47 } },
      { vp: { w: 390, h: 844 }, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
    ];
    for (const { vp, safe } of cases) {
      const l = hoopsLayout(vp, safe, 1.5);
      for (const r of [l.board, l.court, l.panel]) expect(inside(r, vp)).toBe(true);
      expect(overlap(l.court, l.panel)).toBe(false);
      expect(overlap(l.board, l.court)).toBe(false);
      expect(overlap(l.board, l.panel)).toBe(false);
      // The board and court keep out of the notch and the home bar.
      expect(l.board.y).toBeGreaterThanOrEqual(safe.top);
      expect(l.court.x).toBeGreaterThanOrEqual(safe.left);
      expect(l.court.y + l.court.h).toBeLessThanOrEqual(vp.h - safe.bottom + 0.01);
      expect(Number.isInteger(l.zoom)).toBe(true);
      // A half-court set still fits, with the notch taking its share.
      expect(l.view.w).toBeGreaterThanOrEqual(SET_VIEW.w);
      expect(l.view.h).toBeGreaterThanOrEqual(SET_VIEW.h);
    }
  });

  it('the window follows play from end to end, holds the ball on a break, and eases the same at any frame rate', () => {
    const l = hoopsLayout({ w: 844, h: 390 });
    const s = sets(1, 1)[0]!;
    const ends = ([1, -1] as const).map((dir) => {
      const x = dir > 0 ? 20 : 8;
      return cameraTarget(l, { ...s, dir, ballAt: { x, y: 7.5 }, players: [{ ...s.players[0]!, at: { x, y: 7.5 } }] });
    });
    // Home's hoop is down and to the right of away's.
    expect(ends[0]!.x).toBeGreaterThan(ends[1]!.x);
    expect(ends[0]!.y).toBeGreaterThan(ends[1]!.y);
    // The whole length does not fit, so with the ball back at the other end the hoop waits its turn.
    for (const dir of [1, -1] as const) {
      const ballAt = { x: dir > 0 ? 1 : 27, y: 1 };
      const cam = cameraTarget(l, { ...s, dir, ballAt });
      expect(inCourt(l, toScreen(l, cam, courtToWorld(ballAt.x, ballAt.y)))).toBe(true);
    }
    const one = panCamera({ x: 0, y: 0 }, { x: 100, y: -40 }, 0.2);
    const many = { x: 0, y: 0 };
    for (let i = 0; i < 20; i++) panCamera(many, { x: 100, y: -40 }, 0.01);
    expect(many.x).toBeCloseTo(one.x, 6);
    expect(many.y).toBeCloseTo(one.y, 6);
    expect(one.x).toBeGreaterThan(20);
    expect(one.x).toBeLessThan(100);
  });

  it('a pop-up keeps off the ring: over it, under it when there is no room above, and left alone when clear', () => {
    const window: Rect = { x: 0, y: 0, w: 300, h: 180 };
    const ring: Rect = { x: 140, y: 80, w: 20, h: 28 };
    const [w, h] = [90, 12];
    const boxAt = (p: { x: number; y: number }): Rect => ({ x: p.x - w / 2, y: p.y - h / 2, w, h });
    const over = popupClearOf(window, ring, 150, 90, w, h);
    expect(over.x).toBe(150);
    expect(over.y).toBeLessThan(ring.y);
    expect(overlap(boxAt(over), ring)).toBe(false);
    const high = popupClearOf(window, { ...ring, y: 4 }, 150, 10, w, h);
    expect(overlap(boxAt(high), { ...ring, y: 4 })).toBe(false);
    expect(high.y).toBeGreaterThan(30);
    expect(popupClearOf(window, ring, 60, 90, w, h)).toEqual({ x: 60, y: 90 });
    expect(popupClearOf(window, ring, 150, 140, w, h)).toEqual({ x: 150, y: 140 });
  });

  it('pop-ups name the player for a shot, a make, a miss and a rebound', () => {
    const s = sets(1, 1)[0]!;
    const base = { tick: 1, side: 'home' as const, player: 2, text: '' };
    const who = `#${s.players[2]!.num} ${s.players[2]!.name}`;
    for (const kind of ['shot', 'make', 'miss', 'rebound'] as const) expect(popupFor({ ...base, kind, points: 2 }, s.players)!.text).toContain(who);
    expect(popupFor({ ...base, kind: 'make', points: 3 }, s.players)!.text).toMatch(/^THREE!/);
    expect(popupFor({ ...base, kind: 'pass' }, s.players)).toBeNull();
  });
});
