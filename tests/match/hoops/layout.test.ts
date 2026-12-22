// tests/match/hoops/layout.test.ts — what can be checked about the lab's picture without
// eyes, at a phone upright (390 × 844) and on its side (844 × 390): everything inside the
// viewport, the court and the panel apart, text big enough, the half court in play in
// the window, and no two players' markers on top of each other in a half-court set.
// Whether it actually reads is for a person in the lab.
import { describe, expect, it } from 'vitest';
import { dist } from '../../../src/match/core/vec';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { labSides } from '../../../src/match/hoops/sheets';
import { cameraTarget, clampPopup, hoopsLayout, inCourt, MIN_TEXT_PX, toScreen, type Rect, type Viewport } from '../../../src/match/hoops/view/layout';
import { popupFor } from '../../../src/match/hoops/view/popups';
import type { HoopsSnapshot } from '../../../src/match/hoops/snapshot';

const SIZES: Viewport[] = [
  { w: 390, h: 844 },
  { w: 844, h: 390 },
];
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

      it('text is at least a readable size, markers at least 20 px across', () => {
        for (const px of [l.numberPx, l.boardPx, l.popupPx, l.panelPx, l.hintPx]) expect(px).toBeGreaterThanOrEqual(MIN_TEXT_PX);
        expect(l.markerR * 2).toBeGreaterThanOrEqual(20);
        expect(l.scale).toBeGreaterThan(18);
      });

      it('in each half-court set all ten players are in the window and no two markers sit on each other', () => {
        for (const seed of [1, 2, 3]) {
          const list = sets(seed);
          expect(list.length).toBe(6);
          for (const s of list) {
            const centre = cameraTarget(l, s.ballAt.x, s.dir);
            const pts = s.players.map((p) => toScreen(l, centre, p.at));
            for (const p of pts) expect(inCourt(l, p)).toBe(true);
            for (let i = 0; i < pts.length; i++)
              for (let j = i + 1; j < pts.length; j++) expect(dist(pts[i]!, pts[j]!), `players ${i} and ${j}, seed ${seed} tick ${s.tick}`).toBeGreaterThanOrEqual(l.markerR);
            const ball = toScreen(l, centre, s.ballAt);
            expect(inCourt(l, ball)).toBe(true);
          }
        }
      });

      it('a pop-up is kept inside the court window, even at a corner', () => {
        const w = 160;
        const h = l.popupPx * 1.4;
        for (const [x, y] of [[-50, -50], [vp.w + 50, vp.h + 50], [l.court.x, l.court.y]] as const) {
          const p = clampPopup(l, x, y, w, h);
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
      expect(l.scale).toBeGreaterThan(16);
      expect(Number.isInteger(Math.round(l.artPx * l.density * 1e9) / 1e9)).toBe(true);
      // Upright there is still the attacked half and then some in the window.
      if (l.orientation === 'portrait') expect(l.windowM).toBeGreaterThan(14 + 1.2 + 5);
    }
  });

  it('upright, attacking the far hoop, its backboard (drawn up the screen from its spot) stays inside the window', () => {
    for (const [safe, density] of [[undefined, 1], [undefined, 1.5], [{ top: 47, right: 0, bottom: 34, left: 0 }, 1.5], [undefined, 2]] as const) {
      const l = hoopsLayout({ w: 390, h: 844 }, safe, density);
      expect(l.headroomM).toBeGreaterThan(0);
      for (const ballX of [19, 24, 26.5]) {
        const c = cameraTarget(l, ballX, 1);
        const board = toScreen(l, c, { x: 28 - (1.575 - 0.375), y: 7.5 });
        expect(board.y - 3.95 * l.liftPx, `density ${density}, ball at ${ballX}`).toBeGreaterThanOrEqual(l.court.y);
        // The near end's baseline is not needed then, but half-way still is.
        expect(inCourt(l, toScreen(l, c, { x: 14, y: 7.5 }))).toBe(true);
      }
    }
    expect(hoopsLayout({ w: 844, h: 390 }).headroomM).toBe(0);
  });

  it('upright, the window pans with the ball; on its side, it shows the whole court', () => {
    const up = hoopsLayout({ w: 390, h: 844 });
    const side = hoopsLayout({ w: 844, h: 390 });
    expect(up.pans).toBe(true);
    expect(up.windowM).toBeGreaterThan(14 + 1.2 + 5);
    expect(side.pans).toBe(false);
    expect(cameraTarget(up, 20, 1)).toBeGreaterThan(cameraTarget(up, 8, -1));
    // With the ball at the top of the key, the whole attacked half is in the window.
    const c = cameraTarget(up, 19, 1);
    expect(inCourt(up, toScreen(up, c, { x: 28, y: 0 }))).toBe(true);
    expect(inCourt(up, toScreen(up, c, { x: 14, y: 15 }))).toBe(true);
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
