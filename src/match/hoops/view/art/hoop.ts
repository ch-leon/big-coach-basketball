// src/match/hoops/view/art/hoop.ts — a hoop at each end, painted in code in the same
// isometric world as the floor: the padded stanchion behind the baseline with its pole
// and boom, the glass backboard with its white frame and shooter's square, and the orange
// rim with its net. At the far end (up the screen) the board is seen from the front; at the
// near end the camera looks through it from behind, at the ring beyond the glass.
//
// Each piece is its own image so the scene can sort it among the bodies by where it
// stands on the floor: the stanchion, the board, the back of the rim (behind the ball)
// and the front of the rim with the net (in front of it). The net has frames: at rest,
// the swish as a make goes through, the whip, and a sway either way for a rattle.
//
// Like the bodies, the ring and the board are drawn bigger than scale (the ball has to be
// seen going through), about the true centre of the rim: where a shot's flight ends.
import { PixelBuffer, shade } from '../../../../art/pixel';
import { HOOPS } from '../../knobs';
import { fromBaseline, hoopAt, type Dir } from '../../court';
import { courtToWorld, LIFT_PX } from '../layout';
import { outlineFast } from './outline';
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
  /** The px in a cell that sits on the rim's floor point (under the hoop's centre). */
  ax: number;
  ay: number;
  /** Where the piece stands on the floor, world px down the screen from the rim's floor point: its sort depth. */
  floorDy: number;
}

/** The ring's radii on screen, world px: a circle on the floor is twice as wide as it is high. */
export const RIM_RX = 6;
const RIM_RY = 3;
/** The net's length, world px. */
const NET_LEN = 9;
/** The board: metres in from the baseline (clear of the ring's back), its foot and top above the floor, half its width. */
const boardDepth = (): number => HOOPS.court.hoopIn - 0.62;
const BOARD_LOW = 2.85;
const BOARD_HIGH = 4.1;
const BOARD_HALF = 1.15;
/** The stanchion's base, metres from the baseline (behind it is negative), and its pole. */
const BASE = { from: -1.5, to: -0.6, half: 0.55, high: 0.9 } as const;
const POLE_DEPTH = -1;
const POLE_TOP = 3.8;

const PAD = ramp(0x2c3f86);
const STEEL = ramp(0x8a93a8);
const RIM = ramp(0xff5a1f);
const GLASS = 0xcfe8f5;
const NET_WHITE = 0xf4f4f8;
const NET_SHADE = 0xbfc3d4;

type XY = [number, number];
type P3 = { depth: number; across: number; h: number };

/** A projector for one end: metres from the baseline, across from the centre line, and height → world px from the rim's floor point. */
function projector(dir: Dir): (p: P3) => XY {
  const hoop = hoopAt(dir);
  const o = courtToWorld(hoop.x, hoop.y);
  return (p) => {
    const q = fromBaseline(dir, p.depth, p.across);
    const w = courtToWorld(q.x, q.y, p.h);
    return [w.x - o.x, w.y - o.y];
  };
}

/** A buffer that fits a set of points (px about the anchor), padded. */
function fit(pts: readonly XY[], pad: number, cells = 1): { buf: PixelBuffer; ax: number; ay: number; cellW: number } {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs)) - pad;
  const y0 = Math.floor(Math.min(...ys)) - pad;
  const cellW = Math.ceil(Math.max(...xs)) + pad - x0 + 1;
  const h = Math.ceil(Math.max(...ys)) + pad - y0 + 1;
  return { buf: new PixelBuffer(cellW * cells, h), ax: -x0, ay: -y0, cellW };
}

/** A pole `w` px across: lit on the left, dark on the right. */
function pole(b: PixelBuffer, a: XY, z: XY, w: number): void {
  const steep = Math.abs(z[1] - a[1]) >= Math.abs(z[0] - a[0]);
  for (let i = 0; i < w; i++) {
    const o = i - Math.floor(w / 2);
    const c = i === 0 ? STEEL[3] : i === w - 1 ? STEEL[1] : STEEL[2];
    b.line(a[0] + (steep ? o : 0), a[1] + (steep ? 0 : o), z[0] + (steep ? o : 0), z[1] + (steep ? 0 : o), c);
  }
}

function stanchion(dir: Dir): HoopPart {
  const P = projector(dir);
  const poleBase = P({ depth: POLE_DEPTH, across: 0, h: BASE.high });
  const poleTop = P({ depth: POLE_DEPTH, across: 0, h: POLE_TOP });
  const boomEnd = P({ depth: boardDepth() - 0.05, across: 0, h: 3.45 });
  // The base's corners by where they are on screen: x and y both greater is the near one.
  const xs = dir > 0 ? [BASE.to, BASE.from] : [BASE.from, BASE.to];
  const ys = dir > 0 ? [-BASE.half, BASE.half] : [BASE.half, -BASE.half];
  const c = (i: 0 | 1, j: 0 | 1, h: number): XY => P({ depth: xs[i]!, across: ys[j]!, h });
  const h = BASE.high;
  const f = fit([c(0, 0, h), c(0, 1, 0), c(1, 1, 0), c(1, 0, 0), poleTop, boomEnd], 4);
  const b = f.buf;
  const at = (p: XY): { x: number; y: number } => ({ x: p[0] + f.ax, y: p[1] + f.ay });
  const off = (p: XY): XY => [p[0] + f.ax, p[1] + f.ay];
  // The padded base: the two faces toward the camera, each with a white band, then the top.
  const face = (p: XY, q: XY, p1: XY, q1: XY, colour: number, band: number): void => {
    b.fillPoly([at(p), at(q), at(q1), at(p1)], colour);
    const m = (u: XY, v: XY): XY => [(u[0] + v[0]) / 2 + f.ax, (u[1] + v[1]) / 2 + f.ay];
    const [s, e] = [m(p, p1), m(q, q1)];
    b.line(s[0], s[1], e[0], e[1], band);
  };
  const top = (): void => b.fillPoly([at(c(0, 0, h)), at(c(1, 0, h)), at(c(1, 1, h)), at(c(0, 1, h))], PAD[3]);
  const base = (): void => {
    face(c(0, 1, 0), c(1, 1, 0), c(0, 1, h), c(1, 1, h), PAD[2], CHALK);
    face(c(1, 1, 0), c(1, 0, 0), c(1, 1, h), c(1, 0, h), PAD[1], shade(CHALK, 0.8));
    top();
  };
  base();
  pole(b, off(poleBase), off(poleTop), 4);
  pole(b, off(poleTop), off(boomEnd), 3);
  outlineFast(b);
  return { name: 'stanchion', buf: b, cellW: f.cellW, frames: 1, ax: f.ax, ay: f.ay, floorDy: P({ depth: POLE_DEPTH, across: 0, h: 0 })[1] };
}

function board(dir: Dir): HoopPart {
  const P = projector(dir);
  const d = boardDepth();
  const quad = (half: number, lo: number, hi: number): XY[] => [P({ depth: d, across: -half, h: lo }), P({ depth: d, across: half, h: lo }), P({ depth: d, across: half, h: hi }), P({ depth: d, across: -half, h: hi })];
  const q = quad(BOARD_HALF, BOARD_LOW, BOARD_HIGH);
  const f = fit(q, 3);
  const b = f.buf;
  const at = (p: XY): { x: number; y: number } => ({ x: Math.round(p[0] + f.ax), y: Math.round(p[1] + f.ay) });
  b.fillPoly(q.map(at), GLASS);
  const near = dir > 0;
  const clear = near ? 80 : 165;
  for (let i = 3; i < b.data.length; i += 4) if (b.data[i]! > 0) b.data[i] = clear;
  const frame = (pts: XY[]): void => {
    const s = pts.map(at);
    s.forEach((p, k) => {
      const n = s[(k + 1) % s.length]!;
      b.line(p.x, p.y, n.x, n.y, CHALK);
    });
  };
  // From behind there is only the glass and its frame: the ring and the ball have to be seen through it.
  if (!near) frame(quad(0.42, 3.15, 3.7));
  frame(q);
  outlineFast(b);
  // The pad along its foot.
  const [lo, hi] = [at(q[0]!), at(q[1]!)];
  if (!near) b.line(lo.x, lo.y + 1, hi.x, hi.y + 1, PAD[2]);
  // The near board stands nearer the camera than the ring, but it is clear glass: sorted just behind
  // the ring, so the ring, the net and a shot going in show whole through it.
  return { name: 'board', buf: b, cellW: f.cellW, frames: 1, ax: f.ax, ay: f.ay, floorDy: near ? -0.02 : P({ depth: d, across: 0, h: 0 })[1] };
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

function rimBack(dir: Dir): HoopPart {
  const P = projector(dir);
  const y = rimOffset();
  const neck = P({ depth: boardDepth(), across: 0, h: HOOPS.court.rimHeight });
  const f = fit([[-RIM_RX, y - RIM_RY], [RIM_RX, y + RIM_RY], neck], 3);
  const b = f.buf;
  // The bracket from the board to the ring: under the back of it at the far end. At the near end the board hides it.
  if (dir < 0) pole(b, [neck[0] + f.ax, neck[1] + f.ay], [neck[0] / 2 + f.ax, (neck[1] + y) / 2 + f.ay], 2);
  rimHalf(b, f.ax, y + f.ay, RIM_RX, RIM_RY, false);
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

function rimFront(): HoopPart {
  const y = rimOffset();
  const f = fit([[-RIM_RX - 2, y - RIM_RY], [RIM_RX + 2, y + RIM_RY + NET_LEN + 2]], 3, NET_FRAMES);
  const b = f.buf;
  for (let frame = 0 as NetFrame; frame < NET_FRAMES; frame = (frame + 1) as NetFrame) {
    const cx = f.ax + frame * f.cellW;
    const cy = y + f.ay;
    const rows = frame === NET.swish ? NET_LEN + 2 : frame === NET.whip ? NET_LEN - 3 : NET_LEN;
    for (let k = 0; k < rows; k++) {
      const hw = netWidth(frame, k, rows, RIM_RX);
      const sway = frame === NET.swayA ? Math.round((k / rows) * 2) : frame === NET.swayB ? -Math.round((k / rows) * 2) : 0;
      const row = Math.round(cy + RIM_RY * 0.4 + k);
      const x0 = Math.round(cx - hw);
      const x1 = Math.round(cx + hw) - 1;
      for (let x = x0; x <= x1; x++) {
        const u = x - Math.round(cx);
        const edge = x === x0 || x === x1;
        const mesh = (((u + k) % 4) + 4) % 4 === 0 || (((u - k) % 4) + 4) % 4 === 0;
        if (edge || mesh || k === rows - 1) b.set(x + sway, row, edge || (u + k) % 2 === 0 ? NET_WHITE : NET_SHADE);
      }
    }
    rimHalf(b, cx, cy, RIM_RX, RIM_RY, true);
  }
  return { name: 'rimFront', buf: b, cellW: f.cellW, frames: NET_FRAMES, ax: f.ax, ay: f.ay, floorDy: 0 };
}

/** Every piece of the hoop at the `dir` end. */
export function paintHoop(dir: Dir): HoopPart[] {
  return [stanchion(dir), board(dir), rimBack(dir), rimFront()];
}

/** The rim's centre, world px from its floor point (up is negative): where a shot's flight ends. */
export function rimOffset(): number {
  return -HOOPS.court.rimHeight * LIFT_PX;
}
