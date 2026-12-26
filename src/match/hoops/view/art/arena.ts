// src/match/hoops/view/art/arena.ts — the arena, painted in code in the rugby match's
// isometric world (layout.courtToWorld): the hardwood with its planks, keys, every line of
// the court (sidelines, baselines, half-way, the centre circles, the keys with their lane
// marks, the free-throw circles dashed inside the key, the three-point lines, the
// restricted-area arcs) and the centre emblem; the stained apron; the hoardings, the
// tiered stands and their back wall beyond the far sideline and the far baseline; the
// scorer's table and the low terraces along the two near sides.
//
// One picture, one world px per art px, the same at every layout: only the camera moves.
// Everything in it is behind every player, or in front and too low to reach one, so it all
// draws at the lowest depth. The people (crowd.ts) are placed on `arenaSeats`. The floor is
// sampled at each px's centre in court metres; the rest is built like the rugby stadium,
// with art/match/iso3d.ts, whose grid units are iso tiles (TILES_PER_M to the metre). Pure.
import { luminance } from '../../../../art/match/kit';
import { PixelBuffer, mix, noise2, shade } from '../../../../art/pixel';
import { BRAND } from '../../../../brand';
import { Canvas3D } from '../../../../art/match/iso3d';
import { drawText, textWidth } from '../../../../art/match/font';
import { HOOPS } from '../../knobs';
import { cornerDepth, hoopAt, type Dir } from '../../court';
import { courtToWorld, TILES_PER_M, worldToCourt } from '../layout';
import { at, bareFloor, farWalls, HALLS, HOUSE, nearFloor, queueSize, SEAT_Z, shedSign, sidings, type Venue } from './hall';
import { CHALK, INK, KIT_BASE, ramp, type Ramp } from './look';

const L = (): number => HOOPS.court.length;
const W = (): number => HOOPS.court.width;

// ── Where things stand, metres out from the court's edges ────────────────────
/** The hoardings past the far sideline and the far baseline, and the walkway behind them to the first row. */
export const HOARD_OUT = 2.4;
const ROW_FROM = 3.1;
/** The stands: rows, how deep each is, and in world px how high the first stands and how much each climbs (the rugby grandstand's). */
const ROWS = 5;
const ROW_D = 1.6;
const ROW_BASE = 6;
const ROW_RISE = 7;
const WALL_H = 26;
/** Beyond the near sideline: the scorer's table and the benches; then the low terraces round both near sides. */
export const BENCH_OUT = 2.7;
export const TABLE_OUT = 1.7;
const NEAR_FROM = { side: 4.3, end: 2.8 } as const;
const NEAR_ROWS = 2;
const NEAR_BASE = 3;
const NEAR_RISE = 4;
const HOARD_H = 10;

const FAR = -(ROW_FROM + ROWS * ROW_D);
const nearSide = (): number => W() + NEAR_FROM.side;
const nearEnd = (): number => L() + NEAR_FROM.end;

// ── The picture's place in the world ─────────────────────────────────────────
/** The picture: its top-left in world px, and its size. */
export interface ArenaMap {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The same for every home court, so the camera never has to know which one it is in. */
export function arenaMap(): ArenaMap {
  const x1 = nearEnd() + NEAR_ROWS * ROW_D;
  const y1 = nearSide() + NEAR_ROWS * ROW_D;
  const left = courtToWorld(FAR, y1).x;
  const right = courtToWorld(x1, FAR).x;
  const top = courtToWorld(FAR, FAR).y - ROW_BASE - (ROWS - 1) * ROW_RISE - WALL_H;
  const bottom = courtToWorld(x1, y1).y;
  const x = Math.floor(left) - 2;
  const y = Math.floor(top) - 2;
  return { x, y, w: Math.ceil(right) + 2 - x, h: Math.ceil(bottom) + 2 - y };
}

/** Texture px (continuous) → the court point on the floor there, metres. */
export function texelToCourt(a: ArenaMap, i: number, j: number, out: { x: number; y: number }): { x: number; y: number } {
  return worldToCourt(a.x + i, a.y + j, out);
}

/** Court metres → texture px (continuous). */
export function courtToTexel(a: ArenaMap, x: number, y: number): { i: number; j: number } {
  const w = courtToWorld(x, y);
  return { i: w.x - a.x, j: w.y - a.y };
}

// ── Colours ──────────────────────────────────────────────────────────────────
/** Maple, in four plank tones, warm to pale. */
export const WOOD = [0xd99a5c, 0xd29355, 0xdfa467, 0xcd8d4e] as const;
const GRAIN = 0xc08049;
const SEAM = 0xa86b3a;
/** Visible at playing zoom, even when the roof and the back rows are out of frame. */
function apron(x: number, y: number, base: number): number {
  const end = Math.max(-x, x - L());
  const side = Math.max(-y, y - W());
  const out = Math.max(end, side);
  const along = side > end ? x : y;
  if (LEVEL === 2) {
    // The Leisure Centre's teal rubber border with a line of woven chevrons.
    const chevron = (along + Math.abs(out - 1.2) + 4) % 2;
    if (out > 0.65 && out < 1.75 && chevron < 0.45) return 0x529994;
    return mix(base, out < 0.4 ? 0x7ac5be : 0x1b6064, 0.93);
  }
  // Arena. Two fine inlaid gold edges, a dim row of diamonds between them.
  if (out < 0.28 || (out > 1.95 && out < 2.08)) return 0xd4aa59;
  if (Math.max(Math.abs(out - 1.1), Math.abs((along + 6) % 3 - 1.5)) < 0.29) return 0x495475;
  return mix(base, 0x162443, 0.94);
}
const WALKWAY = 0x9a92a0;
const WALKWAY_SEAM = 0x87808f;
/** The rugby stand's concrete under arena light. */
const TREAD = 0xa59dab;
const RISER = 0x6b6477;
const RISER_TOP = 0x4c4658;
const STAND_SIDE = 0x7d7588;
/** The near terraces: darker, as they are in front of the play. */
const NEAR_TREAD = 0x6f6880;
const WALL = 0x2c3350;
const WALL_SEAM = 0x272d47;
const FRAME = 0x23202e;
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

/** Half the width of a court line and of the boundary, metres: about a px and a half, and two, on screen. */
const LINE = 0.075;
const BOLD = 0.1;

/** The hardwood at a court point: plank tone, joints, seams and grain. (i, j) is the px, for the grain. */
function wood(x: number, y: number, i: number, j: number): number {
  const plank = 0.5;
  const row = Math.floor(y / plank);
  const len = 3.6;
  const along = x + noise2(row, 7, 911) * len;
  const seg = Math.floor(along / len);
  const c = WOOD[Math.floor(noise2(row, seg, 41) * WOOD.length)]!;
  // A darker edge along one side of each plank, and at the end joints.
  if (y - row * plank < 0.09) return mix(c, SEAM, 0.3);
  if (along - seg * len < 0.09) return mix(c, SEAM, 0.5);
  const n = noise2(Math.floor(along * 3), row * 13 + Math.floor((y - row * plank) * 8), 5);
  if (n > 0.92) return mix(c, GRAIN, 0.45);
  return noise2(i, j, 77) > 0.975 ? mix(c, 0xffe7c2, 0.25) : c;
}

/** What the floor takes from the home side's colours, worked out once a painting (`paintFloor`). */
let EMBLEM = floorInk();
function floorInk(): { home: Ramp; gold: Ramp; ball: Ramp; key: number } {
  const home = ramp(KIT_BASE.home.jersey);
  return { home, gold: ramp(KIT_BASE.home.trim), ball: ramp(0xf07a1e), key: mix(home[1], WOOD[0], 0.12) };
}

/** Which home court's floor is being painted (`paintFloor`). */
let LEVEL: Venue['level'] = 3;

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

/** The floor's colour at a court point, lines aside; null past the stands' feet and the terraces. */
function floorAt(x: number, y: number, i: number, j: number): number | null {
  const c = HOOPS.court;
  if (x < -ROW_FROM || y < -ROW_FROM || x > nearEnd() || y > nearSide()) return null;
  if (LEVEL === 0 || LEVEL === 1) return bareFloor(LEVEL, x, y, i, j, wood(x, y, i, j), EMBLEM.key);
  if (x < -HOARD_OUT || y < -HOARD_OUT) {
    // The walkway between the hoardings and the first row.
    const s = 1.2;
    return x - Math.floor(x / s) * s < 0.08 || y - Math.floor(y / s) * s < 0.08 ? WALKWAY_SEAM : WALKWAY;
  }
  const base = wood(x, y, i, j);
  // The boundary: bold, on both sides of the edge.
  const inX = x >= -BOLD && x <= c.length + BOLD;
  const inY = y >= -BOLD && y <= c.width + BOLD;
  if ((inY && (Math.abs(x) < BOLD || Math.abs(x - c.length) < BOLD)) || (inX && (Math.abs(y) < BOLD || Math.abs(y - c.width) < BOLD))) return CHALK;
  if (x < 0 || x > c.length || y < 0 || y > c.width) return apron(x, y, base);
  const midX = c.length / 2;
  const mark = emblem(x, y, 1 / 14);
  if (mark !== null) return mark;
  if (Math.abs(x - midX) < LINE) return CHALK;
  const dir: Dir = x > midX ? 1 : -1;
  const hoop = hoopAt(dir);
  const depth = dir > 0 ? c.length - x : x;
  const across = Math.abs(y - c.width / 2);
  // The key in the home colour; inside the three-point line a touch paler.
  if (depth < c.freeThrowLine && across < c.keyWidth / 2) return mix(EMBLEM.key, base, 0.18);
  const inArc = depth <= cornerDepth() ? across < c.threeCorner : Math.hypot(x - hoop.x, y - hoop.y) < c.threeArc;
  const maple = inArc ? mix(base, 0xfff1da, 0.13) : base;
  return LEVEL === 2 ? mix(maple, 0xf7edcd, 0.18) : maple;
}

function put(b: PixelBuffer, i: number, j: number, c: number): void {
  const o = (j * b.w + i) * 4;
  b.data[o] = (c >> 16) & 0xff;
  b.data[o + 1] = (c >> 8) & 0xff;
  b.data[o + 2] = c & 0xff;
  b.data[o + 3] = 255;
}

function paintFloor(a: ArenaMap, buf: PixelBuffer, level: Venue['level']): void {
  LEVEL = level;
  EMBLEM = floorInk();
  const p = { x: 0, y: 0 };
  for (let j = 0; j < a.h; j++) {
    for (let i = 0; i < a.w; i++) {
      texelToCourt(a, i + 0.5, j + 0.5, p);
      const c = floorAt(p.x, p.y, i, j);
      if (c !== null) put(buf, i, j, c);
    }
  }
  // The lines: walked along, each px near one tested against the line itself, so the
  // cost is the lines' length, not the floor's area.
  for (const f of courtLines()) {
    along(f, 0.05, (lx, ly) => {
      const t = courtToTexel(a, lx, ly);
      const ti = Math.floor(t.i);
      const tj = Math.floor(t.j);
      for (let v = tj - 1; v <= tj + 1; v++) {
        for (let u = ti - 2; u <= ti + 2; u++) {
          texelToCourt(a, u + 0.5, v + 0.5, p);
          if (lineDist(f, p.x, p.y) < LINE) put(buf, u, v, CHALK);
        }
      }
    });
  }
}

// ── What stands round it ─────────────────────────────────────────────────────

/** Lettering that reads on `bg`. */
const letters = (bg: number): number => (luminance(bg) > 150 ? INK : CHALK);
interface Panel {
  text: string;
  bg: number;
  fg: number;
}
/** Whose colours the paying signs take, in turn: none of them a side's. */
const SIGN_BG = [0xf4c430, 0x2456a6, 0xd9482b, 0x2f7d5b, 0xf3eedd, 0x5b3a8c, 0x1f8a9e, 0x23263a];
const signPanels = (signs: readonly string[]): Panel[] => signs.map((text, i) => {
  const bg = SIGN_BG[i % SIGN_BG.length]!;
  return { text, bg, fg: letters(bg) };
});
/** The house's own panels, round and round. */
const panels = (): readonly Panel[] => [
  { text: BRAND.name.toUpperCase(), bg: 0x23263a, fg: 0xffc83d },
  { text: 'DEFENCE!', bg: KIT_BASE.home.jersey, fg: letters(KIT_BASE.home.jersey) },
  { text: 'HOT CHIPS', bg: 0xe39a2d, fg: 0x23202e },
  { text: 'BOX OUT', bg: KIT_BASE.away.jersey, fg: letters(KIT_BASE.away.jersey) },
  { text: 'NO TRAVELS', bg: CHALK, fg: 0xc0392b },
  { text: 'GO HARD', bg: 0x2f7d5b, fg: CHALK },
];
const PANEL_PX = 84;
/** Signs that fit down the far sideline, and how wide a panel is when sponsors are up, so the last one is whole. */
export const FAR_SIGNS = 5;
export const SIGN_PX = 78;
/** The far sideline's hoarding, world px. */
export const farStrip = (): number => courtToWorld(nearEnd() + HOARD_OUT, 0).x;

/** A strip of hoarding from court point (x, y), `len` world px long: `dir` 1 runs along the court, −1 across it toward the far corner. */
function hoarding(cv: Canvas3D, x: number, y: number, len: number, dir: 1 | -1, seed: number, PANELS = panels(), px = PANEL_PX): void {
  const s = cv.at(x * TILES_PER_M, y * TILES_PER_M);
  const plot = (u: number, r: number, c: number, alpha = 1): void => cv.buf.set(Math.round(s.x) + u, Math.round(s.y) + dir * Math.floor(u / 2) - HOARD_H + r, c, alpha);
  for (let u = 0; u < len; u++) {
    const p = PANELS[(Math.floor(u / px) + seed) % PANELS.length]!;
    for (let r = 0; r < HOARD_H; r++) plot(u, r, r === 0 || u % px === 0 ? FRAME : r === 1 ? mix(p.bg, 0xffffff, 0.25) : r === HOARD_H - 1 ? shade(p.bg, 0.7) : p.bg);
    // Static LED edge lights in the Arena. Keep the five lettering rows clear.
    if (LEVEL === 3 && u % px !== 0 && u % 3 !== 0) {
      plot(u, 1, mix(p.bg, 0xffffff, 0.65));
      plot(u, 8, mix(p.bg, 0xffffff, 0.42));
    }
    plot(u, HOARD_H, 0x000000, 0.3);
    plot(u, HOARD_H + 1, 0x000000, 0.15);
  }
  for (let k = 0; k * px < len; k++) {
    const p = PANELS[(k + seed) % PANELS.length]!;
    const from = k * px + Math.floor((px - textWidth(p.text)) / 2);
    drawText(p.text, (gx, gy) => {
      if (from + gx < len) plot(from + gx, 2 + gy, p.fg);
    });
  }
}

/** The two far stands, one L round the far corner: the back wall, then the rows from the top down. */
function farStands(cv: Canvas3D, a: ArenaMap, rows: number, x1: number): void {
  const y1 = nearSide();
  const back0 = -(ROW_FROM + rows * ROW_D);
  const top = ROW_BASE + (rows - 1) * ROW_RISE + WALL_H;
  const wall = (dark: number) => (_u: number, v: number): number => {
    if (v > top - 2) return shade(KIT_BASE.home.trim, dark);
    if (v > top - 5) return shade(KIT_BASE.home.jersey, dark);
    return shade(Math.floor(v) % 7 === 6 ? WALL_SEAM : WALL, dark);
  };
  if (rows === ROWS) {
    cv.face(at(FAR, FAR), at(x1, FAR), 0, top, WALL, wall(1));
    cv.face(at(FAR, y1), at(FAR, FAR), 0, top, WALL, wall(0.86));
  }
  const p = { x: 0, y: 0 };
  for (let k = rows - 1; k >= 0; k--) {
    const front = -(ROW_FROM + k * ROW_D);
    const back = front - ROW_D;
    const z = ROW_BASE + k * ROW_RISE;
    const step = (dark: number) => (_u: number, v: number): number => shade(v > z - 1.5 ? RISER_TOP : RISER, dark);
    cv.face(at(front, front), at(x1, front), 0, z, RISER, step(1));
    cv.face(at(front, y1), at(front, front), 0, z, RISER, step(0.84));
    // The tread, with a row of seats along its back half: the home side's round the far end, the away side's at the other.
    const tread = (i: number, j: number): number => {
      worldToCourt(a.x + i + 0.5, a.y + j + 0.5 + z, p);
      const t = (front - Math.min(p.x, p.y)) / ROW_D;
      if (t < 0.12) return mix(TREAD, 0xffffff, 0.3);
      if (t < 0.45) return TREAD;
      const run = p.y < p.x ? p.x : p.y;
      const colour = p.x > L() * 0.62 ? KIT_BASE.away.jersey : KIT_BASE.home.jersey;
      const seat = shade(colour, k % 2 === 0 ? 0.8 : 0.66);
      return (((run * 1.25) % 1) + 1) % 1 < 0.75 ? seat : shade(seat, 0.72);
    };
    cv.poly([at(back, back, z), at(x1, back, z), at(x1, front, z), at(back, front, z)], TREAD, tread);
    cv.poly([at(back, back, z), at(front, back, z), at(front, y1, z), at(back, y1, z)], TREAD, tread);
  }
  // Their open ends, stepped.
  const ends = (point: (out: number, z: number) => { gx: number; gy: number; z: number }, c: number): void => {
    const prof = [point(-ROW_FROM, 0)];
    for (let k = 0; k < rows; k++) {
      const z = ROW_BASE + k * ROW_RISE;
      prof.push(point(-(ROW_FROM + k * ROW_D), z), point(-(ROW_FROM + (k + 1) * ROW_D), z));
    }
    prof.push(...(rows === ROWS ? [point(back0, top)] : []), point(back0, 0));
    cv.poly(prof, c);
  };
  ends((o, z) => at(x1, o, z), shade(STAND_SIDE, 0.85));
  ends((o, z) => at(o, y1, z), STAND_SIDE);
}

/** The low terraces round the two near sides, their backs to the camera. */
function nearTerraces(cv: Canvas3D, rows: number): void {
  const x0 = nearEnd();
  const y0 = nearSide();
  for (let k = 0; k < rows; k++) {
    const z = NEAR_BASE + k * NEAR_RISE;
    const y = y0 + k * ROW_D;
    const x = x0 + k * ROW_D;
    cv.poly([at(-ROW_FROM, y, z), at(x + ROW_D, y, z), at(x + ROW_D, y + ROW_D, z), at(-ROW_FROM, y + ROW_D, z)], NEAR_TREAD);
    cv.poly([at(x, -ROW_FROM, z), at(x + ROW_D, -ROW_FROM, z), at(x + ROW_D, y + ROW_D, z), at(x, y + ROW_D, z)], NEAR_TREAD);
    cv.line(at(-ROW_FROM, y + ROW_D, z), at(x + ROW_D, y + ROW_D, z), RISER_TOP);
    cv.line(at(x + ROW_D, -ROW_FROM, z), at(x + ROW_D, y + ROW_D, z), RISER_TOP);
  }
  const x1 = x0 + rows * ROW_D;
  const y1 = y0 + rows * ROW_D;
  const top = NEAR_BASE + (rows - 1) * NEAR_RISE;
  cv.face(at(-ROW_FROM, y1), at(x1, y1), 0, top, RISER);
  cv.face(at(x1, y1), at(x1, -ROW_FROM), 0, top, shade(RISER, 0.85));
}

/** The scorer's table: a long low box at half-way, the two sides' colours along its front. */
function scorersTable(cv: Canvas3D): void {
  const mid = L() / 2;
  const y = W() + TABLE_OUT;
  const [x0, x1, y0, y1] = [(mid - 2.4) * TILES_PER_M, (mid + 2.4) * TILES_PER_M, y * TILES_PER_M, (y + 0.7) * TILES_PER_M];
  cv.box(x0, y0, x1, y1, 0, 10, 0x6d7590, TABLE, shade(TABLE, 0.8));
  cv.face({ gx: x0, gy: y1 }, { gx: x1, gy: y1 }, 2, 7, TABLE, (u) => (Math.abs(u - 0.5) < 0.02 ? CHALK : u < 0.5 ? KIT_BASE.home.jersey : KIT_BASE.away.jersey));
}

/** Cups the stand has room for. The rest are in the coach's garage. */
export const STAND_CUPS = 3;
/** Where the trophy stand is, court metres: the far corner, off the floor and behind everyone. */
export const TROPHY_STAND = { x: -1.55, y: -1.55, half: 0.7, h: 7 } as const;
const CUP = ['...hllll...', 'g.hlllgg.g.', 'g.glllgg.g.', 'g.glllgg.g.', '.ggglggggg.', '...ggggs...', '....ggs....', '.....g.....', '.....g.....', '...hgggs...', '..ddddddd..'];

/** The club's cups on a timber stand with a cloth in its colours. */
function trophyStand(cv: Canvas3D, cups: number): void {
  const { x, y, half, h } = TROPHY_STAND;
  const [x0, x1, y0, y1] = [x - half, x + half, y - half, y + half].map((v) => v * TILES_PER_M) as [number, number, number, number];
  const cloth = KIT_BASE.home.jersey;
  cv.box(x0, y0, x1, y1, 0, h, shade(cloth, 1.12), 0x8a5a34, 0x65401f);
  for (const [a, b, dark] of [[{ gx: x0, gy: y1 }, { gx: x1, gy: y1 }, 1], [{ gx: x1, gy: y1 }, { gx: x1, gy: y0 }, 0.8]] as const) cv.face(a, b, h - 2, h, shade(cloth, dark));
  const mid = cv.at((x0 + x1) / 2, (y0 + y1) / 2, h);
  const shown = Math.min(STAND_CUPS, cups);
  for (let k = 0; k < shown; k++) {
    const off = Math.round((k - (shown - 1) / 2) * 10);
    cv.buf.sprite(CUP, { g: 0xe0982f, l: 0xffdf80, h: 0xfff6d5, s: 0xa8632a, d: INK }, Math.round(mid.x) + off - 5, Math.round(mid.y) - CUP.length + 3 + (shown === 3 && k === 1 ? 5 : 0));
  }
}

/** The whole arena, one art px per world px: the lab's, or a club's home court at its level. */
export function paintArena(venue: Venue = HOUSE): { map: ArenaMap; buf: PixelBuffer } {
  const { level, signs = [], cups = 0 } = venue;
  const map = arenaMap();
  const cv = new Canvas3D(map.x, map.y, map.w, map.h, 0);
  const hall = HALLS[level];
  const place = { x1: nearEnd(), y1: nearSide(), wall: -(ROW_FROM + hall.rows * ROW_D) };
  if (level !== 3) farWalls(cv, level, place);
  if (hall.rows > 0 && level > 1) farStands(cv, map, hall.rows, hall.standTo * place.x1);
  if (level !== 3) nearFloor(cv, level, place);
  paintFloor(map, cv.buf, level);
  if (level !== 3) sidings(cv, level, place, queueSize(venue));
  shedSign(cv, level, place.wall);
  // The signs that are paid for go up first, along the far sideline and then the far baseline. The
  // bigger halls fill the rest with the house's own; the smaller ones have no hoardings but these.
  const paid = signPanels(signs);
  const side = farStrip();
  const base = courtToWorld(nearSide() + HOARD_OUT, 0).x;
  const first = paid.slice(0, FAR_SIGNS);
  const rest = paid.slice(FAR_SIGNS);
  const own = level > 1;
  const px = paid.length ? SIGN_PX : PANEL_PX;
  if (own || first.length) hoarding(cv, -HOARD_OUT, -HOARD_OUT, own ? side : Math.min(side, first.length * px), 1, 0, own ? [...first, ...panels()] : first, px);
  if (own || rest.length) hoarding(cv, -HOARD_OUT, nearSide(), own ? base : Math.min(base, rest.length * px), -1, rest.length ? 0 : 3, own ? [...rest, ...panels()] : rest, px);
  if (cups > 0) trophyStand(cv, cups);
  scorersTable(cv);
  if (hall.nearRows > 0) nearTerraces(cv, hall.nearRows);
  return { map, buf: cv.buf };
}

// ── Where the crowd sits ─────────────────────────────────────────────────────
export interface ArenaSeat {
  /** World px, on the seat. */
  x: number;
  y: number;
  /** Seen from the front (the far stands) or from behind (the near terraces). */
  view: 'front' | 'back';
  /** Whose fans mostly sit here: the home side's round the far baseline, the away side's at the other end. */
  bay: 'home' | 'away' | 'mixed';
  /** The seat's own number, 0..1: who sits in it and how he fidgets. */
  r: number;
}

/** Between two seats in a row, metres. */
const SEAT_M = 1.5;

/** Every taken seat, farthest up the screen first. The same crowd every time: a fuller house is the same people and more. */
export function arenaSeats({ level, fill }: Venue = HOUSE): ArenaSeat[] {
  const hall = HALLS[level];
  const flat = level < 2;
  const seats: ArenaSeat[] = [];
  let id = 0;
  const sit = (x: number, y: number, z: number, view: ArenaSeat['view'], bay: ArenaSeat['bay']): void => {
    id++;
    if (noise2(id, 3, 77) < 1 - fill) return;
    const w = courtToWorld(x, y);
    seats.push({ x: Math.round(w.x), y: Math.round(w.y - z), view, bay, r: noise2(id, 7, 99) });
  };
  const jitter = (): number => (noise2(id, 1, 5) - 0.5) * 0.2;
  for (let k = 0; k < hall.rows; k++) {
    const o = -(ROW_FROM + (k + 0.62) * ROW_D);
    const z = flat ? SEAT_Z + k * level * 5 : ROW_BASE + k * ROW_RISE;
    for (let x = o + 0.4; x < nearEnd() * hall.standTo - 0.5; x += SEAT_M) sit(x + jitter(), o, z, 'front', x > L() * 0.62 ? 'away' : x < L() * 0.3 ? 'home' : 'mixed');
    for (let y = o + 0.4 + SEAT_M; hall.ends && y < nearSide() - 0.5; y += SEAT_M) sit(o, y + jitter(), z, 'front', 'home');
  }
  for (let k = 0; k < hall.nearRows; k++) {
    const z = NEAR_BASE + k * NEAR_RISE;
    const y = nearSide() + (k + 0.4) * ROW_D;
    const x = nearEnd() + (k + 0.4) * ROW_D;
    for (let u = -ROW_FROM + 0.6; u < x; u += SEAT_M) sit(u + jitter(), y, z, 'back', u > L() * 0.62 ? 'away' : 'mixed');
    for (let v = -ROW_FROM + 0.6; v < y - 0.8; v += SEAT_M) sit(x, v + jitter(), z, 'back', 'away');
  }
  return seats.sort((p, q) => p.y - q.y || p.x - q.x);
}
