// src/art/grounds/decor.ts — scenery framing the club grounds.
//
// Trees, bushes, flower beds, a white picket fence, an entrance arch and
// floodlight towers, all placed OUTSIDE the GRID_W×GRID_H buildable grid so
// placement and pathfinding are untouched. Layout (decorLayout /
// surroundPaths) is a pure function of the grid size so it is testable and
// identical every boot.
//
// Texture convention: every decor texture is TILE_W wide and its bottom TILE_H
// rows are the cell's diamond (top vertex at (TILE_W/2, h − TILE_H)), so the
// scene places it at cellToWorld(gx, gy) with origin (0.5, (h − TILE_H) / h).
import { TILE_W, TILE_H } from '../../config';
import { depth } from '../../world/iso';
import { PixelBuffer, noise2, shade, mix } from '../pixel';
import { drawText, textWidth } from '../match/font';
import { IsoPainter, UNIT, ramp, setUnder, stamp, valueNoise } from './iso3d';
import type { Side } from './tiles';
import { HOME_COURT_DEPTH } from './homeCourt';
import { OUTLINE, WOOD, WHITE, CLUB, METAL, STONE } from './palette';

/** Fresh decor canvas with `lift` px above the cell's top vertex. */
function canvas(lift: number): { buf: PixelBuffer; iso: IsoPainter } {
  const buf = new PixelBuffer(TILE_W, lift + TILE_H);
  return { buf, iso: new IsoPainter(buf, TILE_W / 2, lift) };
}

/** Soft oval ground shadow, painted only on still-transparent pixels. */
function groundShadow(buf: PixelBuffer, cx: number, cy: number, rx: number, ry: number, a = 0.25): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) setUnder(buf, x, y, 0x000000, a);
    }
  }
}

type Crown = readonly [x: number, y: number, rx: number, ry: number, light: number];

const BROADLEAF = [0x235332, 0x327341, 0x478a43, 0x67a84b, 0x8fbe56] as const;
const EUCALYPT = [0x224f41, 0x336e52, 0x488961, 0x68a073, 0x8ebe83] as const;
const PINE = [0x1c4c3e, 0x2c6549, 0x3b8057, 0x589460, 0x76a36b] as const;

/** Paint overlapping foliage clusters with coherent leaf patches and shaded undersides. */
function foliage(buf: PixelBuffer, crowns: readonly Crown[], tones: readonly number[], seed: number): void {
  for (const [cx, cy, rx, ry, light] of crowns) {
    for (let y = Math.floor(cy - ry); y < cy + ry; y++) {
      for (let x = Math.floor(cx - rx); x < cx + rx; x++) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        const patch = valueNoise(x, y, 3, seed) - 0.5;
        const distance = nx * nx + ny * ny;
        if (distance > 0.92 + patch * 0.57) continue;
        const lit = light - 0.27 * nx - 0.36 * ny + patch * 0.38;
        const tucked = distance > 0.69 && ny + nx * 0.3 > 0.36;
        buf.set(x, y, ramp(tones, lit - (tucked ? 0.13 : 0)));
      }
    }
  }
}

// ── Trees & shrubs ──────────────────────────────────────────────────────────

/** Broad gum canopy or taller, open-crowned gum, with exposed branches. */
export function treeRound(variant: 0 | 1 = 0): PixelBuffer {
  const lift = 52;
  const { buf } = canvas(lift);
  const gy = lift + TILE_H / 2;
  const layer = new PixelBuffer(buf.w, buf.h);
  const pale = variant === 1;
  const bark = pale ? 0xa68b6f : WOOD.mid;
  const barkLight = pale ? 0xd1b798 : 0xc59158;
  layer.fillPoly([
    { x: 27, y: gy }, { x: 30, y: gy - 5 }, { x: 30, y: gy - 17 },
    { x: 24, y: gy - 26 }, { x: 27, y: gy - 27 }, { x: 33, y: gy - 21 },
    { x: 35, y: gy - 34 }, { x: 38, y: gy - 33 }, { x: 36, y: gy - 19 },
    { x: 43, y: gy - 24 }, { x: 45, y: gy - 22 }, { x: 35, y: gy - 12 },
    { x: 35, y: gy - 4 }, { x: 38, y: gy },
  ], WOOD.dark);
  layer.line(29, gy - 1, 32, gy - 6, bark);
  layer.line(32, gy - 6, 32, gy - 19, barkLight);
  layer.line(32, gy - 19, 26, gy - 26, bark);
  layer.line(33, gy - 16, 41, gy - 22, bark);
  layer.line(33, gy - 19, 36, gy - 30, barkLight);
  layer.set(33, gy - 8, bark);

  const crowns: readonly Crown[] = pale
    ? [[38, gy - 38, 10, 8, 0.48], [41, gy - 22, 11, 7, 0.38], [23, gy - 23, 10, 7, 0.51],
      [32, gy - 34, 10, 9, 0.45], [28, gy - 42, 9, 7, 0.65], [19, gy - 27, 6, 5, 0.60], [37, gy - 25, 6, 5, 0.51]]
    : [[42, gy - 29, 10, 10, 0.38], [34, gy - 39, 11, 8, 0.55], [20, gy - 27, 9, 9, 0.51],
      [34, gy - 25, 12, 10, 0.42], [25, gy - 35, 10, 9, 0.68], [34, gy - 31, 8, 7, 0.61], [20, gy - 23, 7, 5, 0.49]];
  foliage(layer, crowns, pale ? EUCALYPT : BROADLEAF, 81 + variant);
  stamp(buf, layer, 0x244638);
  groundShadow(buf, 32, gy, 7, 3, 0.28);
  groundShadow(buf, 36, gy, 17, 5, 0.18);
  return buf;
}

/** Pine with staggered boughs, a lit ridge, and deep shadows below each tier. */
export function treePine(): PixelBuffer {
  const lift = 56;
  const { buf } = canvas(lift);
  const gy = lift + TILE_H / 2;
  const layer = new PixelBuffer(buf.w, buf.h);
  layer.fillRect(30, gy - 12, 5, 12, WOOD.dark);
  layer.fillRect(30, gy - 12, 2, 11, WOOD.mid);
  layer.set(30, gy - 2, WOOD.light);
  const tiers = [
    { base: gy - 6, peak: gy - 31, left: 17, right: 47 },
    { base: gy - 17, peak: gy - 40, left: 21, right: 43 },
    { base: gy - 27, peak: gy - 50, left: 25, right: 39 },
  ];
  for (const { base, peak, left, right } of tiers) {
    layer.fillPoly([
      { x: 32, y: peak }, { x: right - 3, y: base - 7 }, { x: right, y: base - 5 },
      { x: right - 1, y: base - 2 }, { x: right - 6, y: base - 2 }, { x: 34, y: base + 1 },
      { x: 26, y: base - 1 }, { x: left + 4, y: base + 1 }, { x: left, y: base - 2 },
      { x: left + 1, y: base - 5 }, { x: left + 4, y: base - 6 },
    ], PINE[0], (x, y) => {
      const ridge = 32 - (y - peak) * 0.11;
      const shadow = (y - base > -4) ? 0.22 : 0;
      const patch = valueNoise(x, y, 3, 91) - 0.5;
      return ramp(PINE, (x < ridge ? 0.64 : 0.4) + patch * 0.45 - shadow);
    });
  }
  stamp(buf, layer, 0x223e37);
  groundShadow(buf, 32, gy, 6, 3, 0.26);
  groundShadow(buf, 36, gy, 13, 4, 0.19);
  return buf;
}

const PETALS = [0xe889a4, 0xf4ca66, 0xf5ece0, 0xc390cf, 0xea9b76] as const;

function blossom(buf: PixelBuffer, x: number, y: number, petal: number): void {
  buf.set(x, y - 1, petal);
  buf.set(x - 1, y, petal);
  buf.set(x + 1, y, petal);
  buf.set(x, y + 1, mix(petal, OUTLINE, 0.31));
  buf.set(x, y, 0xffde85);
}

/** Low mixed shrub, with flowers grouped along the outer branches. */
export function bush(flowers = false): PixelBuffer {
  const lift = 8;
  const { buf } = canvas(lift);
  const gy = lift + TILE_H / 2;
  const layer = new PixelBuffer(buf.w, buf.h);
  foliage(layer, [[38, gy - 6, 8, 6, 0.42], [32, gy - 10, 8, 7, 0.59],
    [25, gy - 6, 8, 6, 0.58], [34, gy - 4, 7, 4, 0.44]], flowers ? EUCALYPT : BROADLEAF, flowers ? 97 : 95);
  if (flowers) {
    blossom(layer, 23, gy - 8, PETALS[0]);
    blossom(layer, 29, gy - 13, PETALS[2]);
    blossom(layer, 35, gy - 10, PETALS[0]);
    blossom(layer, 40, gy - 6, PETALS[3]);
    layer.set(27, gy - 7, PETALS[3]);
    layer.set(37, gy - 6, PETALS[2]);
  }
  stamp(buf, layer, 0x244638);
  groundShadow(buf, 35, gy, 15, 4, 0.22);
  return buf;
}

/** Timber-edged flower bed with mulch showing between flowering clumps. */
export function flowerBed(): PixelBuffer {
  const lift = 8;
  const { buf, iso } = canvas(lift);
  const layer = new PixelBuffer(buf.w, buf.h);
  const l = new IsoPainter(layer, iso.ox, iso.oy);
  l.box(6, 6, 26, 26, 0, 3, { top: 0xc48d55, left: WOOD.mid, right: WOOD.dark }, {
    left: (a, z) => z < 1 || Math.floor(a) % 7 === 0 ? WOOD.dark : WOOD.mid,
    right: (_a, z) => z < 1 ? 0x543729 : WOOD.dark,
  });
  l.top(8, 8, 24, 24, 3, 0x5e4430, (_u, _v, x, y) => noise2(x, y, 103) < 0.33 ? 0x775039 : 0x5e4430);
  const planting = [[10, 10], [16, 10], [10, 16], [21, 11], [16, 16], [11, 21], [21, 17], [17, 21], [22, 22]] as const;
  for (const [i, [u, v]] of planting.entries()) {
    const { x, y } = l.p(u, v, 4);
    foliage(layer, [[x, Math.floor(y), 4, 2.5, 0.55]], BROADLEAF, 104 + i);
    blossom(layer, x, Math.floor(y) - 1, PETALS[i % PETALS.length]!);
  }
  stamp(buf, layer, 0x49362e);
  groundShadow(buf, 35, lift + TILE_H / 2 + 3, 16, 6, 0.19);
  return buf;
}

// ── Fences, gate, floodlights ───────────────────────────────────────────────

/** Ground-space endpoints of a cell side (in cell units 0..UNIT). */
function sideEnds(side: Side): [[number, number], [number, number]] {
  switch (side) {
    case 'n':
      return [[0, 0], [UNIT, 0]];
    case 'e':
      return [[UNIT, 0], [UNIT, UNIT]];
    case 's':
      return [[0, UNIT], [UNIT, UNIT]];
    case 'w':
      return [[0, 0], [0, UNIT]];
  }
}

/** Painted timber fence with open gaps between pickets and heavier end posts. */
export function fence(side: Side): PixelBuffer {
  const lift = 12;
  const { buf, iso } = canvas(lift);
  const [[ua, va], [ub, vb]] = sideEnds(side);
  const inset = 1.5;
  const du = side === 'e' ? -inset : side === 'w' ? inset : 0;
  const dv = side === 's' ? -inset : side === 'n' ? inset : 0;
  const at = (t: number, z: number): [number, number, number] => [ua + (ub - ua) * t + du, va + (vb - va) * t + dv, z];
  const shaded = side === 'e' || side === 'w';
  const shadeRail = shaded ? 0x807f75 : 0x9a8e7b;
  const rail = shaded ? 0xbabbb0 : 0xddd1b8;
  iso.line(at(0, -1), at(1, -1), 0x25352a, 0.22);
  for (const z of [3, 6]) {
    iso.line(at(0, z), at(1, z), shadeRail);
    iso.line(at(0, z + 1), at(1, z + 1), rail);
  }
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const post = i === 0 || i === 8;
    const top = post ? 10 : 8;
    const [u, v] = at(t, top);
    const p = iso.p(u, v);
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const face = shaded ? 0xd8d7c7 : WHITE;
    buf.line(x + 1, y, x + 1, y - top + 1, shadeRail);
    buf.line(x, y - 1, x, y - top, face);
    buf.set(x, y, rail);
    if (post) {
      buf.line(x - 1, y, x - 1, y - top + 1, rail);
      buf.set(x - 1, y - top, face);
      buf.set(x + 1, y - top, face);
      buf.set(x, y - top - 1, WHITE);
    }
  }
  return buf;
}

const SANDSTONE = { top: 0xe3bf81, left: 0xc29a62, right: 0x966b47 } as const;

/** Brick entrance with sandstone caps, a club sign and any league pennant. */
export function gateArch(pennantSeason?: number): PixelBuffer {
  const lift = 40;
  const { buf, iso } = canvas(lift);
  const layer = new PixelBuffer(buf.w, buf.h);
  // The entrance faces the south fence. Move its footings onto the outer
  // edge of the walkway tile, with room for the outline at either end.
  const offset = UNIT - 6;
  const l = new IsoPainter(layer, iso.ox - offset, iso.oy + offset / 2);
  const brick = { top: 0xc78265, left: 0xae614b, right: 0x803f37 };
  for (const u of [1, 27]) {
    l.box(u - 0.75, 0, u + 4.75, 6, 0, 4, SANDSTONE);
    l.box(u, 1, u + 4, 5, 4, 27, brick, {
      left: (a, z) => {
        const row = Math.floor(z / 4);
        if (Math.floor(z) % 4 === 0) return 0xcc9c7a;
        const col = Math.floor(a - u + row % 2);
        return col === 2 ? 0x97503e : row % 2 ? 0xb97055 : brick.left;
      },
      right: (_a, z) => Math.floor(z) % 4 === 0 ? 0x9e7059 : brick.right,
    });
    l.box(u - 0.75, 0, u + 4.75, 6, 24, 27, SANDSTONE);
  }

  if (pennantSeason !== undefined) {
    l.poly([[6, 5, 29], [26, 5, 29], [26, 5, 16], [16, 5, 11], [6, 5, 16]], CLUB.goldDark);
    l.poly([[7, 5, 28], [25, 5, 28], [25, 5, 17], [16, 5, 12], [7, 5, 17]], 0x843644);
    l.line([16, 5, 13], [16, 5, 25], 0x954452);
    const mark = `S${pennantSeason}`;
    const start = 16 - Math.floor(textWidth(mark) / 2);
    drawText(mark, (x, y) => l.dot(start + x, 5, 24 - y, WHITE));
  }

  l.box(2, 1, 30, 5, 27, 36, { top: 0xffdc75, left: CLUB.gold, right: CLUB.goldDark });
  l.wallV(5, 3, 29, 28, 35, CLUB.navy, (_u, z) => z < 30 ? CLUB.navyDark : CLUB.navy);
  drawText('CLUB', (x, y) => l.dot(9 + x, 5, 34 - y, 0xffefbc));
  for (const u of [6, 26]) l.dot(u, 5, 32, CLUB.gold);
  stamp(buf, layer, 0x44302f);
  for (const u of [3, 29]) {
    const p = l.p(u, 4);
    groundShadow(buf, p.x + 2, p.y + 1, 6, 2, 0.22);
  }
  return buf;
}

/** Steel lattice floodlight with a reinforced foot and recessed lamps. */
export function floodlight(): PixelBuffer {
  const lift = 104;
  const { buf, iso } = canvas(lift);
  const layer = new PixelBuffer(buf.w, buf.h);
  const l = new IsoPainter(layer, iso.ox, iso.oy);
  const c = UNIT / 2;
  l.box(c - 5, c - 5, c + 5, c + 5, 0, 2, { top: STONE.light, left: STONE.mid, right: STONE.dark });
  l.box(c - 4, c - 4, c + 4, c + 4, 2, 5, { top: STONE.hi, left: STONE.mid, right: STONE.dark });
  const top = 96;
  l.line([c - 3, c, 5], [c - 1, c, top], METAL.light);
  l.line([c + 3, c, 5], [c + 1, c, top], METAL.dark);
  for (let z = 6; z < top - 6; z += 8) {
    const span = 3 - z / 48;
    l.line([c - span, c, z], [c + span, c, z + 4], METAL.mid);
    l.line([c + span, c, z + 4], [c - span, c, z + 8], METAL.mid);
  }
  l.box(c - 10, c - 2, c + 10, c + 2, top - 2, top + 9, { top: METAL.light, left: METAL.dark, right: shade(METAL.dark, 0.7) });
  l.wallV(c + 2, c - 9, c + 9, top - 1, top + 8, 0x384251);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 2; row++) {
      const u = c - 8 + col * 4.5;
      const z = top + row * 4;
      l.wallV(c + 2, u, u + 3, z, z + 3, 0xe7ce96, (_u, h) => h - z > 1 ? 0xfff1c9 : 0xc7ae81);
    }
  }
  stamp(buf, layer, 0x373843);
  groundShadow(buf, 35, lift + TILE_H / 2 + 2, 11, 4, 0.23);
  return buf;
}

// ── Textures & layout ───────────────────────────────────────────────────────

export const FENCE_KEYS: Record<Side, string> = {
  n: 'decor-fence-n',
  e: 'decor-fence-e',
  s: 'decor-fence-s',
  w: 'decor-fence-w',
};

/** Every decor texture as { key, buf }. */
export function decorTextures(): { key: string; buf: PixelBuffer }[] {
  return [
    { key: 'decor-tree-0', buf: treeRound(0) },
    { key: 'decor-tree-1', buf: treeRound(1) },
    { key: 'decor-pine', buf: treePine() },
    { key: 'decor-bush', buf: bush(false) },
    { key: 'decor-bush-flower', buf: bush(true) },
    { key: 'decor-flowerbed', buf: flowerBed() },
    { key: 'decor-gate', buf: gateArch() },
    { key: 'decor-floodlight', buf: floodlight() },
    ...(Object.keys(FENCE_KEYS) as Side[]).map((s) => ({ key: FENCE_KEYS[s], buf: fence(s) })),
  ];
}

export interface DecorItem {
  key: string;
  gx: number;
  gy: number;
}

/**
 * Sort depth for a decor item. The grandstand covers about twenty cells at one
 * depth, so by their own cells the fence and trees past its middle would draw
 * over its roof. Everything beyond the far edge of the grid stays below it,
 * squeezed into the last step so those items keep their order (#1721).
 */
export function decorDepth(gx: number, gy: number): number {
  const d = depth(gx, gy, 1);
  const ceiling = HOME_COURT_DEPTH - 1;
  return gy < 0 && d > ceiling ? ceiling + (d - ceiling) / 10_000 : d;
}

/** How many cells of scenery to lay out beyond the grid on each side. */
export const SURROUND_DEPTH = 9;

/** Grid column the entrance path runs down (matches GroundsScene's path). */
export function entranceColumn(gridW: number): number {
  return Math.floor(gridW / 2);
}

/**
 * Paved cells outside the grid: a one-cell walkway ring hugging the grid and
 * an entrance road leading out through the back gate.
 */
export function surroundPaths(gridW: number, gridH: number, frontGate = false): { gx: number; gy: number }[] {
  const out: { gx: number; gy: number }[] = [];
  for (let gy = -1; gy <= gridH; gy++) {
    for (let gx = -1; gx <= gridW; gx++) {
      if (gx === -1 || gy === -1 || gx === gridW || gy === gridH) out.push({ gx, gy });
    }
  }
  const mid = entranceColumn(gridW);
  for (let i = 2; i <= SURROUND_DEPTH; i++) out.push({ gx: mid, gy: frontGate ? gridH + i - 1 : -i });
  return out;
}

/** True if (gx, gy) lies inside the buildable grid. */
function inGrid(gx: number, gy: number, w: number, h: number): boolean {
  return gx >= 0 && gy >= 0 && gx < w && gy < h;
}

/**
 * Deterministic scenery placement around the grid. Nothing is ever placed on
 * a grid cell; tall things (trees, floodlights) only go on the back sides or
 * well clear of the front edges so they never hide buildable tiles.
 */
export function decorLayout(gridW: number, gridH: number, frontGate = false): DecorItem[] {
  const items: DecorItem[] = [];
  const mid = entranceColumn(gridW);

  // Picket fence just outside the walkway ring; the entrance arch on the back side.
  for (let gx = -1; gx <= gridW; gx++) {
    items.push({ key: !frontGate && gx === mid ? 'decor-gate' : FENCE_KEYS.n, gx, gy: -1 });
    items.push({ key: frontGate && gx === mid ? 'decor-gate' : FENCE_KEYS.s, gx, gy: gridH });
  }
  for (let gy = -1; gy <= gridH; gy++) {
    items.push({ key: FENCE_KEYS.w, gx: -1, gy });
    items.push({ key: FENCE_KEYS.e, gx: gridW, gy });
  }

  // Floodlights on the three corners that can't hide the grid.
  const D = 4;
  const lights: [number, number][] = [
    [-D, -D],
    [gridW + D - 1, -D],
    [-D, gridH + D - 1],
  ];
  for (const [gx, gy] of lights) items.push({ key: 'decor-floodlight', gx, gy });
  const taken = new Set(lights.map(([x, y]) => `${x},${y}`));

  // Scenery field: everything from 2 cells out to SURROUND_DEPTH.
  const S = SURROUND_DEPTH;
  for (let gy = -S; gy < gridH + S; gy++) {
    for (let gx = -S; gx < gridW + S; gx++) {
      if (gx >= -1 && gy >= -1 && gx <= gridW && gy <= gridH) continue; // grid + ring
      if (taken.has(`${gx},${gy}`)) continue;
      if (Math.abs(gx - mid) <= 1 && (frontGate ? gy >= gridH : gy < 0)) continue; // keep the entrance road clear
      // Distance outside the grid, and whether this cell is on a front side.
      const dx = gx < 0 ? -gx : gx - (gridW - 1);
      const dy = gy < 0 ? -gy : gy - (gridH - 1);
      const dist = Math.max(dx, dy);
      // Front = below the grid's two lower edges on screen; tall sprites there
      // would rise over buildable tiles. The left/right corner wedges are safe.
      const front = (gx >= gridW && gy >= 0) || (gy >= gridH && gx >= 0);
      const n = noise2(gx, gy, 211);
      const pick = noise2(gx, gy, 212);
      if (front && dist <= 2) {
        // Low planting along the front fence only.
        if (n < 0.22) items.push({ key: pick < 0.4 ? 'decor-flowerbed' : pick < 0.7 ? 'decor-bush-flower' : 'decor-bush', gx, gy });
        continue;
      }
      // Woodland thickens with distance from the grid.
      const density = Math.min(0.75, 0.18 + (dist - 2) * 0.09);
      if (n < density) {
        const key = pick < 0.35 ? 'decor-pine' : pick < 0.65 ? 'decor-tree-0' : pick < 0.9 ? 'decor-tree-1' : 'decor-bush';
        items.push({ key, gx, gy });
      } else if (n > 0.95) {
        items.push({ key: 'decor-bush-flower', gx, gy });
      }
    }
  }
  return items.filter((it) => !inGrid(it.gx, it.gy, gridW, gridH));
}
