// src/match/hoops/view/art/hoop.ts — a hoop at each end, painted in code: the padded
// stanchion behind the baseline with its pole and boom, the glass backboard with its
// white frame and shooter's square, and the orange rim with its net. They are drawn in
// the same view as the players: the floor plan, with height straight up the screen (so
// on its side the board is seen edge-on, upright it is seen face-on), and they are built
// for the layout in use.
//
// Each piece is its own image so the scene can sort it among the bodies by where it
// stands on the floor: the stanchion, the board, the back of the rim (behind the ball)
// and the front of the rim with the net (in front of it). The net has frames: at rest,
// the swish as a make goes through, the whip, and a sway either way for a rattle.
import { PixelBuffer } from '../../../../art/pixel';
import { HOOPS } from '../../knobs';
import { fromBaseline, hoopAt, type Dir } from '../../court';
import type { HoopsLayout } from '../layout';
import { outlineFast } from './players';
import { CHALK, INK, ramp } from './look';

export type HoopPartName = 'stanchion' | 'board' | 'rimBack' | 'rimFront';
export const NET_FRAMES = 5;
export type NetFrame = 0 | 1 | 2 | 3 | 4;
export const NET = { rest: 0, swish: 1, whip: 2, swayA: 3, swayB: 4 } as const;

export interface HoopPart {
  name: HoopPartName;
  /** One cell, or NET_FRAMES cells side by side (rimFront). */
  buf: PixelBuffer;
  cellW: number;
  frames: number;
  /** The art px in a cell that sits on the rim's floor point (the hoop's centre on the plan). */
  ax: number;
  ay: number;
  /** Where the piece stands on the floor, CSS px down the screen from the rim's floor point: its sort depth. */
  floorDy: number;
}

/** How high things are, metres. */
const RIM_R = 0.23;
const BOARD_LOW = 2.9;
const BOARD_HIGH = 3.95;
const BOARD_HALF = 0.9;
const POLE_DEPTH = -0.75;
const POLE_TOP = 3.75;

const PAD = ramp(0x24305a);
const STEEL = ramp(0x8a93a8);
const RIM = ramp(0xff5a1f);
const GLASS = 0xcfe8f5;
const NET_WHITE = 0xf4f4f8;
const NET_SHADE = 0xbfc3d4;

type P3 = { depth: number; across: number; h: number };

/** A projector for one end: plan depth from the baseline, across from the centre line and height → art px from the rim's floor point. */
function projector(l: HoopsLayout, dir: Dir): (p: P3) => [number, number] {
  const hoop = hoopAt(dir);
  const k = l.scale / l.artPx;
  const up = l.liftPx / l.artPx;
  return (p) => {
    const q = fromBaseline(dir, p.depth, p.across);
    const dx = q.x - hoop.x;
    const dy = q.y - hoop.y;
    const sx = l.orientation === 'portrait' ? dy * k : dx * k;
    const sy = (l.orientation === 'portrait' ? -dx * k : dy * k) - p.h * up;
    return [sx, sy];
  };
}

/** A buffer that fits a set of points (art px about the anchor), padded. */
function fit(pts: readonly [number, number][], pad: number, cells = 1): { buf: PixelBuffer; ax: number; ay: number; cellW: number } {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs)) - pad;
  const y0 = Math.floor(Math.min(...ys)) - pad;
  const cellW = Math.ceil(Math.max(...xs)) + pad - x0 + 1;
  const h = Math.ceil(Math.max(...ys)) + pad - y0 + 1;
  return { buf: new PixelBuffer(cellW * cells, h), ax: -x0, ay: -y0, cellW };
}

/** A line `w` art px thick. */
function thick(b: PixelBuffer, a: [number, number], z: [number, number], w: number, colour: number, edge?: number): void {
  const steep = Math.abs(z[1] - a[1]) >= Math.abs(z[0] - a[0]);
  for (let i = 0; i < w; i++) {
    const o = i - Math.floor(w / 2);
    const c = edge !== undefined && (i === 0 || i === w - 1) ? edge : colour;
    b.line(a[0] + (steep ? o : 0), a[1] + (steep ? 0 : o), z[0] + (steep ? o : 0), z[1] + (steep ? 0 : o), c);
  }
}

/** Which way a plan direction (depth, across) points on screen: + is down the screen (toward the viewer). */
function towardViewer(l: HoopsLayout, dir: Dir, nDepth: number, nAcross: number): number {
  const a = fromBaseline(dir, 0, 0);
  const b = fromBaseline(dir, nDepth, nAcross);
  return l.orientation === 'portrait' ? -(b.x - a.x) : b.y - a.y;
}

function stanchion(l: HoopsLayout, dir: Dir): HoopPart {
  const P = projector(l, dir);
  const d0 = -1.05;
  const d1 = -0.45;
  const a = 0.5;
  const ph = 0.85;
  const boardD = HOOPS.court.hoopIn - 0.375;
  const corners = (h: number): [number, number][] => [P({ depth: d0, across: -a, h }), P({ depth: d1, across: -a, h }), P({ depth: d1, across: a, h }), P({ depth: d0, across: a, h })];
  const low = corners(0);
  const top = corners(ph);
  const poleBase = P({ depth: POLE_DEPTH, across: 0, h: ph });
  const poleTop = P({ depth: POLE_DEPTH, across: 0, h: POLE_TOP });
  const boomEnd = P({ depth: boardD - 0.08, across: 0, h: 3.45 });
  const f = fit([...low, ...top, poleTop, boomEnd], 3);
  const b = f.buf;
  const at = (p: [number, number]): { x: number; y: number } => ({ x: p[0] + f.ax, y: p[1] + f.ay });
  // The padded base: the faces toward the viewer, then the top.
  const faces: [number, number, number, number][] = [
    [0, 1, -1, 0],
    [1, 2, 1, 0],
    [2, 3, 0, 1],
    [3, 0, 0, -1],
  ];
  for (const [i, j, nd, na] of faces) {
    if (towardViewer(l, dir, nd, na) <= 0.01) continue;
    b.fillPoly([at(low[i]!), at(low[j]!), at(top[j]!), at(top[i]!)], PAD[1]);
    // A white band round the pad.
    const mid = (u: [number, number], v: [number, number]): [number, number] => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
    const m1 = mid(low[i]!, top[i]!);
    const m2 = mid(low[j]!, top[j]!);
    b.line(m1[0] + f.ax, m1[1] + f.ay, m2[0] + f.ax, m2[1] + f.ay, CHALK);
  }
  b.fillPoly(top.map(at), PAD[3]);
  const w = Math.max(2, Math.round((0.14 * l.scale) / l.artPx));
  thick(b, [poleBase[0] + f.ax, poleBase[1] + f.ay], [poleTop[0] + f.ax, poleTop[1] + f.ay], w + 1, STEEL[2], STEEL[1]);
  thick(b, [poleTop[0] + f.ax, poleTop[1] + f.ay], [boomEnd[0] + f.ax, boomEnd[1] + f.ay], w, STEEL[3], STEEL[1]);
  outlineFast(b);
  const floor = P({ depth: (d0 + d1) / 2, across: 0, h: 0 });
  return { name: 'stanchion', buf: b, cellW: f.cellW, frames: 1, ax: f.ax, ay: f.ay, floorDy: floor[1] * l.artPx };
}

function board(l: HoopsLayout, dir: Dir): HoopPart {
  const P = projector(l, dir);
  const d = HOOPS.court.hoopIn - 0.375;
  const q = [P({ depth: d, across: -BOARD_HALF, h: BOARD_LOW }), P({ depth: d, across: BOARD_HALF, h: BOARD_LOW }), P({ depth: d, across: BOARD_HALF, h: BOARD_HIGH }), P({ depth: d, across: -BOARD_HALF, h: BOARD_HIGH })];
  const f = fit(q, 3);
  const b = f.buf;
  const at = (p: [number, number]): { x: number; y: number } => ({ x: Math.round(p[0] + f.ax), y: Math.round(p[1] + f.ay) });
  const xs = q.map((p) => p[0]);
  const ys = q.map((p) => p[1]);
  const span = Math.max(...xs) - Math.min(...xs);
  if (span < 3) {
    // Edge-on (the court on its side): a slab three px wide, white frame, glass between, the pad at the foot.
    const cx = Math.round((Math.max(...xs) + Math.min(...xs)) / 2 + f.ax);
    const y0 = Math.round(Math.min(...ys) + f.ay);
    const y1 = Math.round(Math.max(...ys) + f.ay);
    for (let y = y0; y <= y1; y++) {
      b.set(cx - 1, y, CHALK);
      b.set(cx, y, y === y0 || y >= y1 - 1 ? CHALK : GLASS, y === y0 || y >= y1 - 1 ? 1 : 0.75);
      b.set(cx + 1, y, 0xd8dbe6);
    }
    b.set(cx, y1, PAD[1]);
    b.set(cx - 1, y1, PAD[1]);
    b.set(cx + 1, y1, PAD[1]);
  } else {
    // Face-on: tinted glass, the white frame and the shooter's square above the rim.
    b.fillPoly(q.map(at), GLASS);
    for (let i = 0; i < b.data.length; i += 4) if (b.data[i + 3]! > 0) b.data[i + 3] = 150;
    b.strokePoly(q.map(at), CHALK);
    const sq = [P({ depth: d, across: -0.3, h: 3.15 }), P({ depth: d, across: 0.3, h: 3.15 }), P({ depth: d, across: 0.3, h: 3.6 }), P({ depth: d, across: -0.3, h: 3.6 })];
    b.strokePoly(sq.map(at), CHALK);
    const lo = at(q[0]!);
    const hi = at(q[1]!);
    b.line(lo.x, lo.y + 1, hi.x, hi.y + 1, PAD[1]);
  }
  const floor = P({ depth: d, across: 0, h: 0 });
  return { name: 'board', buf: b, cellW: f.cellW, frames: 1, ax: f.ax, ay: f.ay, floorDy: floor[1] * l.artPx };
}

/** The rim's ellipse radii, art px. */
function rimSize(l: HoopsLayout): { rx: number; ry: number } {
  const rx = Math.max(3, (RIM_R * l.scale) / l.artPx);
  return { rx, ry: Math.max(1.6, rx * 0.45) };
}

/** Paint half the rim (`front`: the lower arc, nearer the viewer) into `b` about (cx, cy). */
function rimHalf(b: PixelBuffer, cx: number, cy: number, rx: number, ry: number, front: boolean): void {
  const tmp = new PixelBuffer(b.w, b.h);
  for (let y = Math.floor(cy - ry - 2); y <= Math.ceil(cy + ry + 2); y++) {
    for (let x = Math.floor(cx - rx - 2); x <= Math.ceil(cx + rx + 2); x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const outer = (dx / (rx + 0.5)) ** 2 + (dy / (ry + 0.5)) ** 2;
      const inner = (dx / (rx - 0.9)) ** 2 + (dy / Math.max(0.6, ry - 0.9)) ** 2;
      if (outer > 1 || inner <= 1) continue;
      if (front !== dy >= 0) continue;
      tmp.set(x, y, dy < -0.3 ? RIM[3] : dy > ry * 0.5 ? RIM[1] : RIM[2]);
    }
  }
  outlineFast(tmp, INK);
  // Keep the ink off the open side, so the two halves meet without a seam.
  for (let i = 0; i < tmp.data.length; i += 4) if (tmp.data[i + 3]! > 0) for (let k = 0; k < 4; k++) b.data[i + k] = tmp.data[i + k]!;
}

function rimBack(l: HoopsLayout, dir: Dir): HoopPart {
  const P = projector(l, dir);
  const rim = P({ depth: HOOPS.court.hoopIn, across: 0, h: HOOPS.court.rimHeight });
  const { rx, ry } = rimSize(l);
  const neck = P({ depth: HOOPS.court.hoopIn - 0.375, across: 0, h: HOOPS.court.rimHeight });
  const f = fit([[rim[0] - rx, rim[1] - ry], [rim[0] + rx, rim[1] + ry], neck], 3);
  const b = f.buf;
  // The bracket from the board to the back of the rim.
  thick(b, [neck[0] + f.ax, neck[1] + f.ay], [rim[0] + f.ax, rim[1] + f.ay], 2, STEEL[1]);
  rimHalf(b, rim[0] + f.ax, rim[1] + f.ay, rx, ry, false);
  return { name: 'rimBack', buf: b, cellW: f.cellW, frames: 1, ax: f.ax, ay: f.ay, floorDy: 0 };
}

/** The net's half-width at row `k` of `len`, for a frame. */
function netWidth(frame: NetFrame, k: number, len: number, rx: number): number {
  const t = k / Math.max(1, len - 1);
  const taper = frame === NET.whip ? 0.9 : 0.55;
  let w = rx * (0.95 + (taper - 0.95) * t);
  if (frame === NET.swish) w += Math.sin(Math.PI * t) * 1.3;
  return w;
}

function rimFront(l: HoopsLayout, dir: Dir): HoopPart {
  const P = projector(l, dir);
  const rim = P({ depth: HOOPS.court.hoopIn, across: 0, h: HOOPS.court.rimHeight });
  const { rx, ry } = rimSize(l);
  const len = Math.max(5, Math.round((0.42 * l.liftPx) / l.artPx));
  const f = fit([[rim[0] - rx - 2, rim[1] - ry], [rim[0] + rx + 2, rim[1] + ry + len + 2]], 3, NET_FRAMES);
  const b = f.buf;
  for (let frame = 0 as NetFrame; frame < NET_FRAMES; frame = (frame + 1) as NetFrame) {
    const ox = frame * f.cellW;
    const cx = rim[0] + f.ax + ox;
    const cy = rim[1] + f.ay;
    const rows = frame === NET.swish ? len + 1 : frame === NET.whip ? len - 2 : len;
    for (let k = 0; k < rows; k++) {
      const hw = netWidth(frame, k, rows, rx);
      const sway = frame === NET.swayA ? Math.round((k / rows) * 1.6) : frame === NET.swayB ? -Math.round((k / rows) * 1.6) : 0;
      const y = Math.round(cy + ry * 0.4 + k);
      for (let x = Math.round(cx - hw); x <= Math.round(cx + hw); x++) {
        const u = x - Math.round(cx);
        const edge = x === Math.round(cx - hw) || x === Math.round(cx + hw);
        const mesh = (((u + k) % 3) + 3) % 3 === 0 || (((u - k) % 3) + 3) % 3 === 0;
        if (edge || mesh || k === rows - 1) b.set(x + sway, y, edge || k === 0 ? NET_WHITE : (u + k) % 2 === 0 ? NET_WHITE : NET_SHADE);
      }
    }
    rimHalf(b, cx, cy, rx, ry, true);
  }
  return { name: 'rimFront', buf: b, cellW: f.cellW, frames: NET_FRAMES, ax: f.ax, ay: f.ay, floorDy: 0 };
}

/** Every piece of the hoop at the `dir` end, for this layout. */
export function paintHoop(l: HoopsLayout, dir: Dir): HoopPart[] {
  return [stanchion(l, dir), board(l, dir), rimBack(l, dir), rimFront(l, dir)];
}

/** The rim's centre, CSS px from its floor point (up is negative): where a shot's flight ends. */
export function rimOffset(l: HoopsLayout): number {
  return -HOOPS.court.rimHeight * l.liftPx;
}
