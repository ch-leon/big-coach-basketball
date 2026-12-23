// src/match/hoops/view/art/arena.ts — the arena floor, painted in code at art-pixel size:
// warm hardwood planks with staggered joints and grain, the painted keys, every line of
// the court (sidelines, baselines, half-way, the centre circles, the keys with their
// lane marks, the free-throw circles dashed inside the key, the three-point lines, the
// restricted-area arcs), the centre-court emblem, the stained apron, the courtside
// boards and the stand's seating, and the benches' and scorer's table's furniture.
//
// The floor plan is sampled at each art pixel's centre (as the chibi studies sample their
// shapes), so it is the same picture at any scale and on its side or upright: `ArenaMap`
// says which metres every art pixel shows. Writes the buffer's bytes directly; pure.
import { PixelBuffer, mix, noise2 } from '../../../../art/pixel';
import { HOOPS } from '../../knobs';
import { cornerDepth, hoopAt, type Dir } from '../../court';
import { APRON_M, MARGIN_M, type HoopsLayout } from '../layout';
import { CHALK, INK, KIT_BASE, ramp } from './look';

/** Where the courtside crowd's stand starts beyond the far sideline, and the benches beyond the near one, metres. */
export const STAND_FROM = 1.05;
export const BENCH_FROM = 1.15;

/** Which metres each art pixel of the arena texture shows. */
export interface ArenaMap {
  orientation: HoopsLayout['orientation'];
  /** Texture size, art px. */
  w: number;
  h: number;
  /** Metres per art px. */
  m: number;
  /** Metres of floor past the far end's margin (upright, room for the far hoop). */
  far: number;
}

const L = (): number => HOOPS.court.length;
const W = (): number => HOOPS.court.width;

export function arenaMap(l: HoopsLayout): ArenaMap {
  const m = l.artPx / l.scale;
  const along = Math.ceil((L() + 2 * MARGIN_M + l.headroomM) / m);
  const across = Math.ceil((W() + 2 * APRON_M) / m);
  return l.orientation === 'portrait' ? { orientation: l.orientation, w: across, h: along, m, far: l.headroomM } : { orientation: l.orientation, w: along, h: across, m, far: 0 };
}

/** The court point (metres) at the arena texture's top-left corner. */
export function arenaCorner(a: ArenaMap): { x: number; y: number } {
  return a.orientation === 'portrait' ? { x: L() + MARGIN_M + a.far, y: -APRON_M } : { x: -MARGIN_M, y: -APRON_M };
}

/** Texture px (continuous) → court metres. */
export function texelToCourt(a: ArenaMap, i: number, j: number, out: { x: number; y: number }): { x: number; y: number } {
  if (a.orientation === 'portrait') {
    out.x = L() + MARGIN_M + a.far - j * a.m;
    out.y = -APRON_M + i * a.m;
  } else {
    out.x = -MARGIN_M + i * a.m;
    out.y = -APRON_M + j * a.m;
  }
  return out;
}

/** Court metres → texture px (continuous). */
export function courtToTexel(a: ArenaMap, x: number, y: number): { i: number; j: number } {
  if (a.orientation === 'portrait') return { i: (y + APRON_M) / a.m, j: (L() + MARGIN_M + a.far - x) / a.m };
  return { i: (x + MARGIN_M) / a.m, j: (y + APRON_M) / a.m };
}

// ── Colours ──────────────────────────────────────────────────────────────────
/** Maple, in four plank tones, warm to pale. */
export const WOOD = [0xd99a5c, 0xcf8f52, 0xe2a96c, 0xc98849] as const;
const GRAIN = 0xb87a44;
const SEAM = 0xa86b3a;
const APRON_STAIN = 0x2a3354;
const STAND = [0x1a2036, 0x222a45] as const;
const SEAT = 0x3b4466;
const BOARD = 0x10131f;
const BENCH = 0x3a3f52;
const TABLE = 0x2a2f44;

/** Distance from p to the segment a–b. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(px - ax - vx * t, py - ay - vy * t);
}

/** Distance from p to an arc of radius r about c, between angles a0 and a1 (radians, a0 < a1). */
function arcDist(px: number, py: number, cx: number, cy: number, r: number, a0: number, a1: number): number {
  let a = Math.atan2(py - cy, px - cx);
  while (a < a0) a += 2 * Math.PI;
  if (a <= a1) return Math.abs(Math.hypot(px - cx, py - cy) - r);
  const e0 = Math.hypot(px - cx - r * Math.cos(a0), py - cy - r * Math.sin(a0));
  const e1 = Math.hypot(px - cx - r * Math.cos(a1), py - cy - r * Math.sin(a1));
  return Math.min(e0, e1);
}

/** A court line: a straight segment, or an arc (radians, a0 < a1) that may be dashed into `dashes` pieces round the full circle. */
type Line = { seg: [number, number, number, number] } | { arc: [number, number, number, number, number]; dashes?: number };

function lineDist(f: Line, x: number, y: number): number {
  if ('seg' in f) return segDist(x, y, ...f.seg);
  const [cx, cy, r, a0, a1] = f.arc;
  const d = arcDist(x, y, cx, cy, r, a0, a1);
  if (!f.dashes) return d;
  const a = Math.atan2(y - cy, x - cx);
  return Math.floor(((a + Math.PI) / (2 * Math.PI)) * f.dashes) % 2 === 0 ? d : Infinity;
}

/** Every line on the court but the boundary and half-way (painted per pixel). */
export function courtLines(): Line[] {
  const c = HOOPS.court;
  const mid = c.width / 2;
  const kw = c.keyWidth / 2;
  const out: Line[] = [
    { arc: [c.length / 2, mid, c.centreCircle, -Math.PI, Math.PI] },
    { arc: [c.length / 2, mid, 0.6, -Math.PI, Math.PI] },
  ];
  for (const dir of [1, -1] as const) {
    const hoop = hoopAt(dir);
    const bx = dir > 0 ? c.length : 0;
    const inward = -dir;
    const ftX = bx + inward * c.freeThrowLine;
    // The key: its two long sides and the free-throw line, and the lane marks outside it.
    out.push({ seg: [bx, mid - kw, ftX, mid - kw] }, { seg: [bx, mid + kw, ftX, mid + kw] }, { seg: [ftX, mid - kw, ftX, mid + kw] });
    for (const depth of [2.1, 3.0, 3.9, 4.8]) {
      const lx = bx + inward * depth;
      out.push({ seg: [lx, mid - kw - 0.25, lx, mid - kw] }, { seg: [lx, mid + kw, lx, mid + kw + 0.25] });
    }
    // The free-throw circle: solid toward half-way, dashed inside the key.
    const up = inward > 0 ? 0 : Math.PI;
    out.push({ arc: [ftX, mid, c.centreCircle, up - Math.PI / 2, up + Math.PI / 2] }, { arc: [ftX, mid, c.centreCircle, up + Math.PI / 2, up + (3 * Math.PI) / 2], dashes: 16 });
    // The three-point line: straight in the corners, then the arc.
    const cx = bx + inward * cornerDepth();
    const a0 = Math.asin(c.threeCorner / c.threeArc);
    out.push({ seg: [bx, mid - c.threeCorner, cx, mid - c.threeCorner] }, { seg: [bx, mid + c.threeCorner, cx, mid + c.threeCorner] }, { arc: [hoop.x, hoop.y, c.threeArc, up - a0, up + a0] });
    // The restricted area: a half circle out from the hoop, joined to the backboard's line.
    const ra = 1.25;
    const board = bx + inward * (c.hoopIn - 0.375);
    out.push({ arc: [hoop.x, hoop.y, ra, up - Math.PI / 2, up + Math.PI / 2] }, { seg: [board, mid - ra, hoop.x, mid - ra] }, { seg: [board, mid + ra, hoop.x, mid + ra] });
  }
  return out;
}

/** Points along a line, `step` metres apart. */
function along(f: Line, step: number, visit: (x: number, y: number) => void): void {
  if ('seg' in f) {
    const [ax, ay, bx, by] = f.seg;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k <= n; k++) visit(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
    return;
  }
  const [cx, cy, r, a0, a1] = f.arc;
  const n = Math.max(1, Math.ceil(((a1 - a0) * r) / step));
  for (let k = 0; k <= n; k++) {
    const a = a0 + ((a1 - a0) * k) / n;
    visit(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
}

/** The hardwood at a court point: plank tone, joints, seams and grain. */
function wood(x: number, y: number, m: number, i: number, j: number): number {
  const plank = Math.max(3 * m, 0.24);
  const row = Math.floor(y / plank);
  const len = 2.6;
  const shift = noise2(row, 7, 911) * len;
  const along = x + shift;
  const seg = Math.floor(along / len);
  let c: number = WOOD[Math.floor(noise2(row, seg, 41) * WOOD.length)]!;
  // A darker edge along one side of each plank, and at the end joints.
  if (y - row * plank < m) c = mix(c, SEAM, 0.45);
  else if (along - seg * len < m) c = mix(c, SEAM, 0.55);
  else {
    const n = noise2(Math.floor(along / (m * 3)), row * 13 + Math.floor((y - row * plank) / m), 5);
    if (n > 0.9) c = mix(c, GRAIN, 0.5);
    else if (noise2(i, j, 77) > 0.97) c = mix(c, 0xffe7c2, 0.25);
  }
  return c;
}

const EMBLEM = { home: ramp(KIT_BASE.home.jersey), gold: ramp(KIT_BASE.home.trim), ball: ramp(0xf07a1e) };
const SIDE_STRIPE = [ramp(KIT_BASE.home.jersey)[2], ramp(KIT_BASE.away.jersey)[2]] as const;

/** The centre-court emblem: a ball in a gold ring on the home side's colour. Null outside it. */
function emblem(x: number, y: number, m: number): number | null {
  const c = HOOPS.court;
  const dx = x - c.length / 2;
  const dy = y - c.width / 2;
  const r = Math.hypot(dx, dy);
  if (r > c.centreCircle) return null;
  const { home, gold, ball } = EMBLEM;
  if (r > 1.45) return home[1];
  if (r > 1.45 - 1.2 * m) return CHALK;
  if (r > 1.15) return r > 1.3 ? gold[2] : gold[1];
  if (r > 1.15 - m) return INK;
  if (r > 0.95) return home[2];
  if (r > 0.95 - m) return INK;
  // The ball: lit from the top left, with its seams.
  const u = dx / 0.95;
  const v = dy / 0.95;
  const seam = Math.abs(u) < 0.07 + m || Math.abs(v) < 0.07 + m || Math.abs(Math.hypot(u - 1.05, v) - 0.62) < 0.08 + m || Math.abs(Math.hypot(u + 1.05, v) - 0.62) < 0.08 + m;
  if (seam) return 0x3a1a10;
  return u + v < -0.7 ? ball[3] : u + v > 0.8 ? ball[1] : ball[2];
}

/** The floor, lines and furniture of the whole arena, one art px per texture px. */
export function paintArena(l: HoopsLayout): { map: ArenaMap; buf: PixelBuffer } {
  const a = arenaMap(l);
  const buf = new PixelBuffer(a.w, a.h);
  const c = HOOPS.court;
  const m = a.m;
  const thin = 0.55 * m;
  const bold = 1.05 * m;
  const paint = mix(ramp(KIT_BASE.home.jersey)[1], WOOD[0], 0.12);
  const arcTint = 0xfff1da;
  const p = { x: 0, y: 0 };
  const data = buf.data;
  const midX = c.length / 2;
  for (let j = 0; j < a.h; j++) {
    for (let i = 0; i < a.w; i++) {
      texelToCourt(a, i + 0.5, j + 0.5, p);
      const { x, y } = p;
      let col: number;
      const onCourt = x >= 0 && x <= c.length && y >= 0 && y <= c.width;
      if (y < -STAND_FROM) {
        // The stand: tiers of seats, darker toward the back.
        const tier = Math.floor((-STAND_FROM - y) / 0.38);
        const t = (-STAND_FROM - y) / 0.38 - tier;
        col = t > 0.72 ? SEAT : STAND[tier % 2]!;
        if (-y - STAND_FROM < 0.14) col = BOARD;
        else if (-y - STAND_FROM < 0.2) col = SIDE_STRIPE[Math.floor(x / 1.4) % 2 === 0 ? 0 : 1]!;
      } else if (!onCourt) {
        col = mix(wood(x, y, m, i, j), APRON_STAIN, 0.68);
        // The benches and the scorer's table, beyond the near sideline.
        const by = y - c.width;
        if (by > BENCH_FROM + 0.25 && by < BENCH_FROM + 0.62 && ((x > 3 && x < 10.5) || (x > c.length - 10.5 && x < c.length - 3))) col = by < BENCH_FROM + 0.33 ? 0x5a6078 : BENCH;
        if (by > BENCH_FROM - 0.2 && by < BENCH_FROM + 0.55 && Math.abs(x - midX) < 1.6) {
          col = by < BENCH_FROM - 0.05 ? 0x5a6078 : TABLE;
          if (by > BENCH_FROM + 0.05 && by < BENCH_FROM + 0.3) col = SIDE_STRIPE[x < midX ? 0 : 1]!;
        }
      } else {
        col = wood(x, y, m, i, j);
        const dir: Dir = x > midX ? 1 : -1;
        const hoop = hoopAt(dir);
        const bx = dir > 0 ? c.length : 0;
        const depth = Math.abs(x - bx);
        // Inside the three-point line, a touch paler; the key in the home colour.
        const inArc = depth <= cornerDepth() ? Math.abs(y - c.width / 2) < c.threeCorner : Math.hypot(x - hoop.x, y - hoop.y) < c.threeArc;
        if (inArc) col = mix(col, arcTint, 0.1);
        if (depth < c.freeThrowLine && Math.abs(y - c.width / 2) < c.keyWidth / 2) col = mix(paint, col, 0.18);
        const e = emblem(x, y, m);
        if (e !== null) col = e;
        // Half-way, but not through the emblem.
        if (Math.abs(x - midX) < thin && Math.abs(y - c.width / 2) > 1.45) col = CHALK;
      }
      // The boundary: bold, on both sides of the edge.
      const inX = x >= -bold && x <= c.length + bold;
      const inY = y >= -bold && y <= c.width + bold;
      if ((inY && (Math.abs(x) < bold || Math.abs(x - c.length) < bold)) || (inX && (Math.abs(y) < bold || Math.abs(y - c.width) < bold))) col = CHALK;
      const o = (j * a.w + i) * 4;
      data[o] = (col >> 16) & 0xff;
      data[o + 1] = (col >> 8) & 0xff;
      data[o + 2] = col & 0xff;
      data[o + 3] = 255;
    }
  }
  // The lines: walked along, each art px near one tested against the line itself, so the
  // cost is the lines' length, not the floor's area.
  const q = { x: 0, y: 0 };
  for (const f of courtLines()) {
    along(f, m * 0.4, (lx, ly) => {
      const t = courtToTexel(a, lx, ly);
      const ti = Math.floor(t.i);
      const tj = Math.floor(t.j);
      for (let v = tj - 1; v <= tj + 1; v++) {
        for (let u = ti - 1; u <= ti + 1; u++) {
          if (u < 0 || v < 0 || u >= a.w || v >= a.h) continue;
          texelToCourt(a, u + 0.5, v + 0.5, q);
          if (lineDist(f, q.x, q.y) >= thin) continue;
          const o = (v * a.w + u) * 4;
          data[o] = (CHALK >> 16) & 0xff;
          data[o + 1] = (CHALK >> 8) & 0xff;
          data[o + 2] = CHALK & 0xff;
        }
      }
    });
  }
  return { map: a, buf };
}
