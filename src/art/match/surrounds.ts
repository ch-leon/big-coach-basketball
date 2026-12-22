// src/art/match/surrounds.ts — what is outside the match-day ground (#1725).
//
// A street and its footpath along the near touchline, a full car park past the near
// dead-ball line, a second street behind the grandstand, and parkland everywhere
// else. The trees are the club grounds' own (grounds/decor.ts), so match day and the
// grounds look like one town.
//
// It has to stay quieter than the crowd and the pitch: every colour here is pulled
// toward one dull green (hush), nothing moves, and nothing wears a team colour.
//
// Painted into the ground pass (stadium.ts paintGround), which is kept for every
// fixture, so none of this may depend on the kits or on the ground's level. Grid
// units throughout. Pure and deterministic, like the rest of the stadium.
import { PixelBuffer, mix, noise2, shade } from '../pixel';
import { bush, treePine, treeRound } from '../grounds/decor';
import { IsoPainter, UNIT, stamp } from '../grounds/iso3d';
import { TILE_H, TILE_W } from '../../config';
import { isoProject, isoUnproject, sampleTile, valueNoise, type Canvas3D, type NoiseTile } from './iso3d';

/** The stadium's footprint, in grid units: the concourse ring and the far edge of each stand. */
export interface StadiumFootprint {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  hillFar: number;
  backFar: number;
}

// ── Palette ─────────────────────────────────────────────────────────────────

/** The dull green everything outside is pulled toward. */
const HUSH = 0x3a6547;
const hush = (c: number, t: number): number => mix(c, HUSH, t);

const GRASS = [0x35683a, 0x396d3d, 0x3d7240] as const;
const PAVING = 0x8b8a79;
const PAVING_SEAM = 0x7f7f70;
const KERB = 0x858877;
const ASPHALT = 0x545d5e;
const ASPHALT_WORN = 0x596263;
const ROAD_LINE = 0x7f8a82;
const GRAVEL = 0x807c62;
const GRAVEL_DARK = 0x77745c;

// ── Layout ──────────────────────────────────────────────────────────────────

/** A bay's depth and width, and the lane between two rows of them. */
const BAY_D = 1.5;
const BAY_W = 0.84;
const LANE = 1.5;
/** Bay, lane, bay: the car park's repeat. */
const BLOCK = BAY_D * 2 + LANE;
const BLOCKS = 2;
/** The street behind the grandstand, measured back from its wall. A full stand's roof hides everything nearer. */
const BACK_STREET = 4.6;
const STREET_W = 1.7;

interface Layout {
  f: StadiumFootprint;
  /** Outer edges of the footpath round the near sides. */
  paveX: number;
  paveY: number;
  /** The near street's two kerbs, and the back street's. */
  street: readonly [number, number];
  back: readonly [number, number];
  park: { x0: number; x1: number; y0: number; y1: number };
  /** The car park's way out to the street. */
  drive: readonly [number, number];
  /** The gravel path behind the hill. */
  path: readonly [number, number];
}

function layoutFor(f: StadiumFootprint): Layout {
  const paveY = f.y1 + 2.2;
  const px = f.x1 + 3.6;
  const back = f.backFar - BACK_STREET;
  return {
    f,
    paveX: f.x1 + 2.3,
    paveY,
    street: [paveY + 1.8, paveY + 1.8 + STREET_W],
    back: [back - STREET_W, back],
    park: { x0: px, x1: px + BLOCK * BLOCKS, y0: f.y0 - 4, y1: f.y1 + 1.8 },
    drive: [px + BAY_D, px + BAY_D + LANE],
    path: [f.hillFar - 3.3, f.hillFar - 2.5],
  };
}

const within = (v: number, r: readonly [number, number], pad = 0): boolean => v >= r[0] - pad && v <= r[1] + pad;

/** Is this ground too close to a road, the car park or the stadium to plant on? */
function builtUp(l: Layout, gx: number, gy: number, pad: number): boolean {
  if (within(gy, l.street, pad) || within(gy, l.back, pad)) return true;
  if (within(gx, l.path, pad) && gy < l.street[0]) return true;
  if (gx > l.park.x0 - pad && gx < l.park.x1 + pad && gy > l.park.y0 - pad && gy < l.park.y1 + pad) return true;
  if (within(gx, l.drive, pad) && gy > 0 && gy < l.street[0]) return true;
  // Behind the back touchline a small ground has no stand: trees fill the gap, and a bigger stand is painted over them.
  if (gy < l.f.y0 - 1.7 && gx > l.f.x0 + 1 && gx < l.f.x1 - 1.6) return false;
  return gx > l.f.hillFar - pad && gx < l.paveX + pad && gy > l.f.backFar - 1.2 - pad && gy < l.paveY + pad;
}

// ── Ground ──────────────────────────────────────────────────────────────────

/** The grass tile's size: a power of two each way, so rows of it tile across the picture. */
const TURF_W = 512;
const TURF_H = 256;

/**
 * Lay parkland over the whole buffer, a copied row at a time. The ground pass then only
 * has to look at the pixels between the two streets (surroundGround's `near` and `far`).
 */
export function layParkland(buf: PixelBuffer, clump: NoiseTile): void {
  const turf = new PixelBuffer(TURF_W, TURF_H);
  for (let y = 0; y < TURF_H; y++) {
    for (let x = 0; x < TURF_W; x++) {
      const n = sampleTile(clump, x >> 1, y);
      turf.set(x, y, n < 0.36 ? GRASS[0] : n > 0.66 ? GRASS[2] : GRASS[1]);
    }
  }
  for (let y = 0; y < buf.h; y++) {
    const row = (y % TURF_H) * TURF_W * 4;
    for (let x = 0; x < buf.w; x += TURF_W) {
      buf.data.set(turf.data.subarray(row, row + Math.min(TURF_W, buf.w - x) * 4), (y * buf.w + x) * 4);
    }
  }
}

/** What is painted over the parkland. */
export interface SurroundGround {
  /** The colour at a grid point outside the concourse, or -1 for grass. `x`, `y` are buffer pixels, for the grain. */
  color(gx: number, gy: number, x: number, y: number): number;
  /** The gy range that holds everything but grass. */
  near: number;
  far: number;
}

/** The ground's painter for a stadium: roads, bays and paving, flat and cheap. */
export function surroundGround(f: StadiumFootprint, clump: NoiseTile): SurroundGround {
  const l = layoutFor(f);
  const { park, drive, path, paveX, paveY } = l;
  const pathX0 = f.hillFar - 0.6;

  const road = (across: number, along: number, x: number, y: number): number => {
    if (across < 0.07 || across > STREET_W - 0.07) return KERB;
    if (Math.abs(across - STREET_W / 2) < 0.03 && along - Math.floor(along / 1.6) * 1.6 < 0.8) return ROAD_LINE;
    return sampleTile(clump, x, y) > 0.62 ? ASPHALT_WORN : ASPHALT;
  };
  const bays = (gx: number, gy: number, x: number, y: number): number => {
    const u = (gx - park.x0) % BLOCK;
    const row = u < BAY_D ? u : u - BAY_D - LANE;
    // Painted lines between the bays, none across the lanes.
    if (row >= 0 && row < BAY_D) {
      const v = (gy - park.y0) % BAY_W;
      if (v < 0.05) return ROAD_LINE;
    }
    return sampleTile(clump, x, y) > 0.62 ? ASPHALT_WORN : ASPHALT;
  };

  const [street0, street1] = l.street;
  const [back0, back1] = l.back;
  const [path0, path1] = path;

  const color = (gx: number, gy: number, x: number, y: number): number => {
    if (gy > street1 || gy < back0) return -1;
    if (gy >= street0) return road(gy - street0, gx, x, y);
    if (gy <= back1) return road(gy - back0, gx, x, y);
    if (gx < pathX0) {
      if (gx <= path0 || gx >= path1) return -1;
      return sampleTile(clump, x + 31, y + 7) > 0.55 ? GRAVEL_DARK : GRAVEL;
    }
    if (gx >= park.x0) {
      if (gx > park.x1) return -1;
      if (gy >= park.y0 && gy <= park.y1) return bays(gx, gy, x, y);
      if (gx >= drive[0] && gx <= drive[1] && gy > park.y1) return ASPHALT;
      return gy > park.y0 - 0.07 && gy < park.y1 + 0.07 ? KERB : -1;
    }
    // The footpath round the near touchline and the near dead-ball end.
    if (gx < paveX && gy < paveY && (gy > f.y1 || (gx > f.x1 && gy > f.y0))) {
      const sx = gx * 1.5 - Math.floor(gx * 1.5);
      const sy = gy * 1.5 - Math.floor(gy * 1.5);
      return sx < 0.05 || sy < 0.05 ? PAVING_SEAM : PAVING;
    }
    return -1;
  };
  return { color, near: street1, far: back0 };
}

// ── Trees and cars ──────────────────────────────────────────────────────────

/** A sprite's painted pixels only, placed about its foot: a few hundred trees cost a few milliseconds. */
interface Stamp {
  dx: Int16Array;
  dy: Int16Array;
  color: Uint32Array;
  alpha: Float32Array;
}

function stampOf(buf: PixelBuffer, footX: number, footY: number, tint: (c: number) => number): Stamp {
  const px: [number, number, number, number][] = [];
  for (let y = 0; y < buf.h; y++) {
    for (let x = 0; x < buf.w; x++) {
      const { color, alpha } = buf.get(x, y);
      if (alpha > 0) px.push([x - footX, y - footY, alpha === 255 ? tint(color) : color, alpha / 255]);
    }
  }
  return {
    dx: Int16Array.from(px, (p) => p[0]),
    dy: Int16Array.from(px, (p) => p[1]),
    color: Uint32Array.from(px, (p) => p[2]),
    alpha: Float32Array.from(px, (p) => p[3]),
  };
}

function place(buf: PixelBuffer, s: Stamp, x: number, y: number): void {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  for (let i = 0; i < s.dx.length; i++) buf.set(fx + s.dx[i]!, fy + s.dy[i]!, s.color[i]!, s.alpha[i]!);
}

/** Car paint: the ordinary run of a car park, none of it bright. */
const CAR_PAINT = [0xa3a9a4, 0x868f90, 0x4d5a6b, 0x744b48, 0x5a6f79, 0x434b4d] as const;

/** A parked hatchback, nose along +gx. Exported for the art preview and tests. */
export function drawCar(paint: number): PixelBuffer {
  const lift = 16;
  const buf = new PixelBuffer(TILE_W, lift + TILE_H);
  const layer = new PixelBuffer(buf.w, buf.h);
  const iso = new IsoPainter(layer, TILE_W / 2, lift);
  const c = UNIT / 2;
  const [u0, u1, v0, v1] = [c - 18, c + 18, c - 8, c + 8];
  const glass = 0x33424c;
  const faces = { top: shade(paint, 1.06), left: paint, right: shade(paint, 0.76) };
  iso.box(u0, v0, u1, v1, 2, 8, faces, {
    // Wheels, and a sill line between them.
    left: (u, z) => (z < 5 && (Math.abs(u - u0 - 7) < 3.5 || Math.abs(u - u1 + 7) < 3.5) ? 0x23282b : z < 3 ? shade(paint, 0.7) : paint),
    right: (v, z) => (z > 4.5 && z < 6.5 && (v < v0 + 4 || v > v1 - 4) ? 0xb9b69a : shade(paint, 0.76)),
  });
  iso.box(u0 + 5, v0 + 2, u1 - 10, v1 - 2, 8, 13, faces, {
    left: (u, z) => (z > 8.8 && z < 12.2 && Math.abs(u - c + 3) > 1 ? glass : paint),
    right: (_v, z) => (z > 8.8 && z < 12.2 ? shade(glass, 0.85) : shade(paint, 0.76)),
  });
  stamp(buf, layer, 0x2b3a35);
  return buf;
}

interface Planted {
  s: Stamp;
  x: number;
  y: number;
}

/** Trees, shrubs and parked cars, farthest first. */
function plan(cv: Canvas3D, l: Layout): Planted[] {
  const out: Planted[] = [];
  const add = (s: Stamp, gx: number, gy: number): void => {
    const p = isoProject(gx, gy, 0, cv.offsetX);
    const x = p.x - cv.ox;
    const y = p.y - cv.oy;
    if (x > -TILE_W && x < cv.buf.w + TILE_W && y > 0 && y < cv.buf.h + 90) out.push({ s, x, y });
  };

  // decor.ts plants everything on its cell's centre: TILE_H / 2 up from the last row.
  const plant = (b: PixelBuffer, t: number): Stamp => stampOf(b, TILE_W / 2, b.h - TILE_H / 2, (c) => hush(c, t));
  const gum = plant(treeRound(1), 0.42);
  const broad = plant(treeRound(0), 0.42);
  const pine = plant(treePine(), 0.42);
  const shrub = plant(bush(false), 0.45);
  const cars = CAR_PAINT.map((c) => plant(drawCar(hush(c, 0.24)), 0.14));

  // Parkland: a jittered grid thinned into groves, so each tree reads and the grass shows between.
  const corners = [[0, 0], [cv.buf.w, 0], [0, cv.buf.h + 90], [cv.buf.w, cv.buf.h + 90]].map(([x, y]) => isoUnproject(x! + cv.ox, y! + cv.oy, cv.offsetX));
  const STEP = 1.55;
  const from = (k: 'gx' | 'gy'): number => Math.floor(Math.min(...corners.map((c) => c[k])) / STEP);
  const to = (k: 'gx' | 'gy'): number => Math.ceil(Math.max(...corners.map((c) => c[k])) / STEP);
  for (let j = from('gy'); j <= to('gy'); j++) {
    for (let i = from('gx'); i <= to('gx'); i++) {
      const gx = (i + (noise2(i, j, 211) - 0.5) * 0.7) * STEP;
      const gy = (j + (noise2(i, j, 223) - 0.5) * 0.7) * STEP;
      const grove = valueNoise(i, j, 4, 227);
      const r = noise2(i, j, 229);
      if (r > (grove - 0.28) * 1.7) {
        if (r > 0.93 && !builtUp(l, gx, gy, 0.6)) add(shrub, gx, gy);
        continue;
      }
      if (builtUp(l, gx, gy, 0.95)) continue;
      const kind = noise2(i, j, 233);
      add(kind < 0.14 ? pine : kind < 0.56 ? gum : broad, gx, gy);
    }
  }

  // A broken hedge on the verge between the footpath and the street, and the car park.
  const verge = (k: number, gx: number, gy: number): void => {
    if (noise2(k, Math.round(gx + gy), 263) < 0.62) add(shrub, gx, gy);
  };
  const along = (l.paveY + l.street[0]) / 2;
  const across = (l.paveX + l.park.x0) / 2;
  for (let k = 0; l.f.hillFar + 2 + k * 1.1 < l.paveX; k++) verge(k, l.f.hillFar + 2 + k * 1.1, along);
  for (let k = 0; l.f.y0 + 1 + k * 1.1 < l.paveY; k++) verge(k, across, l.f.y0 + 1 + k * 1.1);

  // The car park: nearly full on match day.
  for (let b = 0; b < BLOCKS; b++) {
    for (const u of [BAY_D / 2, BAY_D * 1.5 + LANE]) {
      const gx = l.park.x0 + b * BLOCK + u;
      for (let k = 0; l.park.y0 + (k + 1) * BAY_W <= l.park.y1; k++) {
        const r = noise2(k, Math.round(gx * 10), 239);
        if (r < 0.2) continue;
        add(cars[Math.floor(noise2(k, Math.round(gx * 10), 241) * cars.length)]!, gx, l.park.y0 + (k + 0.53) * BAY_W);
      }
    }
  }
  // Both streets: a broken line of cars at each far kerb.
  for (const kerb of [l.street[1] - 0.38, l.back[0] + 0.38]) {
    for (let k = -20; k < 40; k++) {
      if (noise2(k, Math.round(kerb), 251) < 0.6) continue;
      add(cars[Math.floor(noise2(k, Math.round(kerb), 257) * cars.length)]!, k * 1.5, kerb);
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Plant the trees and park the cars. Runs after the ground colours and before the stands. */
export function paintSurrounds(cv: Canvas3D, f: StadiumFootprint): void {
  for (const { s, x, y } of plan(cv, layoutFor(f))) place(cv.buf, s, x, y);
}
