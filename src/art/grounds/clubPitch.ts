import { CLUB_PITCH, PITCH_DRILL_LANES } from '../../data/grounds';
import { depth } from '../../world/iso';
import { PixelBuffer, mix, noise2 } from '../pixel';
import { IsoPainter, pmod, UNIT } from './iso3d';

const WHITE = 0xf2efcf;
const MARKING = 0xd6e1b0;
const BLUE = 0x253956;
const GOLD = 0xe7b84a;
export const CLUB_POST_ANCHOR = { x: UNIT * 2 + 10, y: 59 } as const;

/** Paint the large opaque pitch footprint directly, sampling at pixel centres. */
function paintTurf(buf: PixelBuffer, length: number, width: number, rail: number, goal: number, step: number): void {
  const turf = [0x488647ff, 0x549640ff, 0x599e46ff, 0x60a346ff] as const;
  const perimeter = 0x407b3eff;
  // u advances by half a unit for each x. Cache the stripe at each such
  // position so painting each turf pixel needs only the grass-speckle hash.
  const stripes = new Uint8Array(2 * length);
  for (let i = 0; i < stripes.length; i++) {
    const u = (i + 0.5) / 2;
    if (u >= goal && u <= length - goal) stripes[i] = 1 + Math.floor((u - goal) / step) % 2;
  }
  const rgba = new DataView(buf.data.buffer, buf.data.byteOffset, buf.data.byteLength);
  for (let y = 0; y < buf.h; y++) {
    const sum = 2 * y + 1; // u + v at this row's pixel centres.
    // Project the allowed u/v ranges onto x, then include only pixel centres between the edges.
    const firstX = Math.abs(width - sum);
    const endX = width + Math.min(sum, 2 * length - sum);
    // Insetting both ground axes projects to a border of 2 * rail pixels
    // on each side of the row. Near either tip there is only perimeter.
    const firstTurfX = Math.min(endX, firstX + 2 * rail);
    const endTurfX = Math.max(firstTurfX, endX - 2 * rail);
    const row = y * buf.w;
    for (let x = firstX; x < firstTurfX; x++) rgba.setUint32((row + x) * 4, perimeter);
    for (let x = firstTurfX; x < endTurfX; x++) {
      const stripe = stripes[x - width + sum]!;
      const color = turf[stripe + (noise2(x, y, 11) < 0.14 ? 1 : 0)]!;
      rgba.setUint32((row + x) * 4, color); // Big-endian write gives RGBA byte order.
    }
    for (let x = endTurfX; x < endX; x++) rgba.setUint32((row + x) * 4, perimeter);
  }
}

/** Turf under the cast. Goalposts and the stand have separate depth-sorted sprites. */
export function clubPitchArt(): PixelBuffer {
  const length = CLUB_PITCH.w * UNIT;
  const width = CLUB_PITCH.h * UNIT;
  const buf = new PixelBuffer(length + width, (length + width) / 2);
  const iso = new IsoPainter(buf, width, 0);
  const rail = 5;
  const goal = UNIT * 2;
  const step = (length - goal * 2) / 10;
  // Mow along the ten-metre lines, leaving the in-goals and perimeter darker.
  paintTurf(buf, length, width, rail, goal, step);
  // Paint bands on the turf plane. Single-pixel diagonal lines break up at overview zoom.
  for (const v of [rail, width - rail]) iso.top(rail, v - 1, length - rail, v + 1, 0, WHITE);
  for (const u of [rail, length - rail, goal, length / 2, length - goal]) {
    iso.top(u - 1.5, rail, u + 1.5, width - rail, 0, WHITE);
  }
  for (let i = 1; i < 10; i++) {
    if (i === 5) continue;
    const u = goal + step * i;
    for (const v of [rail + 8, width * 0.21, width * 0.5, width * 0.79, width - rail - 8]) {
      iso.top(u - 1, v - 8, u + 1, v + 8, 0, MARKING);
    }
  }
  for (const lane of PITCH_DRILL_LANES) {
    for (const cell of lane) {
      const u = (cell.x - CLUB_PITCH.x + 0.25) * UNIT;
      const v = (cell.y - CLUB_PITCH.y + 0.25) * UNIT;
      iso.top(u - 3, v - 3, u + 5, v + 3, 0, 0x42673c);
      iso.box(u - 3, v - 3, u + 3, v + 3, 0, 1, { left: 0xfe983c, right: 0xbb4a22, top: 0xffaf39 });
      iso.poly([[u - 3, v, 1], [u, v, 8], [u + 3, v, 1]], 0xf5692b);
      iso.line([u - 1, v, 4], [u + 1, v, 4], WHITE);
    }
  }
  return buf;
}

export function clubPostArt(): PixelBuffer {
  const spread = UNIT * 2;
  const rise = 57;
  const buf = new PixelBuffer(spread + 20, rise + spread / 2 + 10);
  const iso = new IsoPainter(buf, CLUB_POST_ANCHOR.x, CLUB_POST_ANCHOR.y);
  const crossbar = 27;
  for (let u = -1; u <= 1; u++) {
    iso.line([u, 0, crossbar], [u, spread, crossbar], WHITE);
    for (const v of [0, spread]) {
      iso.line([u, v, 0], [u, v, rise], WHITE);
    }
  }
  for (const v of [0, spread]) {
    iso.box(-4, v - 4, 4, v + 4, 0, 14, { left: BLUE, right: 0x192c46, top: GOLD });
    iso.wallV(v + 4, -4, 4, 9, 12, GOLD);
    iso.wallU(4, v - 4, v + 4, 9, 12, 0xc89033);
  }
  return buf;
}

/** Ground anchor is the centre of the far touchline. Each tier changes the silhouette. */
export const CLUB_STAND_ANCHOR = { x: 410, y: 280 } as const;
/** The stand is one wide sprite, sorted at the middle of its front row. */
export const CLUB_STAND_DEPTH = depth(CLUB_PITCH.x + CLUB_PITCH.w / 2, CLUB_PITCH.y - 1, 1);
export interface StandCrowd {
  occupancy: number;
  home: readonly [number, number];
  away: readonly [number, number];
}

/** Small seated silhouettes, painted with their row so a roof can cover them. */
function paintCrowd(iso: IsoPainter, crowd: StandCrowd, extent: number, row: number, v: number, z: number): void {
  for (let u = -extent + 10; u < extent - 8; u += 11) {
    if (Math.round(u / 11) % 9 === 0 || noise2(u, row, 832) >= crowd.occupancy) continue;
    const { x, y } = iso.p(u, v, z);
    const palette = u > extent * 0.6 ? crowd.away : crowd.home;
    const shirt = palette[noise2(u, row, 730) < 0.45 ? 0 : 1];
    const skin = noise2(u, row, 329) < 0.66 ? 0xdba273 : 0x9b6548;
    iso.buf.fillRect(x - 3, y - 8, 7, 8, 0x292839);
    iso.buf.fillRect(x - 2, y - 7, 5, 5, shirt);
    iso.buf.fillRect(x - 1, y - 12, 4, 5, skin);
    iso.buf.fillRect(x - 1, y - 13, 4, 2, mix(skin, 0x1c1820, 0.78));
  }
}

export function clubStandArt(level: 0 | 1 | 2 | 3, crowd?: StandCrowd): PixelBuffer {
  const buf = new PixelBuffer(820, 460);
  const iso = new IsoPainter(buf, CLUB_STAND_ANCHOR.x, CLUB_STAND_ANCHOR.y);
  const bank = 344;
  iso.poly([[-bank, -3, 0], [-275, -74, 13], [-205, -98, 22], [210, -98, 22], [bank, -42, 6], [bank, -3, 0]], 0x557e3b);
  iso.poly([[-bank, -2, 0], [-230, -48, 16], [211, -48, 16], [bank, -2, 0]], 0x659547);
  if (level === 0) {
    if (crowd) {
      paintCrowd(iso, crowd, 220, 1, -34, 12);
      paintCrowd(iso, crowd, 270, 0, -17, 6);
    }
    for (let u = -300; u < 300; u += 22) iso.line([u, -2, 0], [u, -2, 8], 0xb4b997);
    iso.line([-300, -2, 8], [300, -2, 8], 0xd4d9b2);
    return buf;
  }
  const extent = level === 1 ? 133 : level === 2 ? 210 : 294;
  const rows = level === 1 ? 3 : level === 2 ? 4 : 5;
  for (let i = rows - 1; i >= 0; i--) {
    const head = -i * 13 - 8;
    const z = 7 + i * 8;
    iso.wallV(head, -extent, extent, 0, z, 0x656964);
    iso.top(-extent, head - 13, extent, head, z, 0xb5ad98);
    for (let u = -extent + 8; u < extent - 8; u += 11) {
      if (Math.round(u / 11) % 9 === 0) continue;
      iso.top(u, head - 12, u + 8, head - 5, z + 1, i % 3 === 0 ? GOLD : 0xbbc2bf);
    }
    if (crowd) paintCrowd(iso, crowd, extent, i, head - 5, z + 1);
  }
  // Low kickboards leave the front row visible above the rail.
  for (let u = -extent; u < extent - 10; u += 48) {
    const end = Math.min(u + 46, extent);
    const panel = (u + extent) % 96 === 0 ? BLUE : 0x326f78;
    iso.wallV(-6, u, end, 0, 7, panel);
    iso.line([u, -6, 7], [end, -6, 7], WHITE);
    for (let x = u + 3; x < end - 5; x += 6) {
      iso.line([x, -6, 1], [x + 4, -6, 5], GOLD);
    }
  }
  if (level === 1) return buf;
  const roof = 69 + (level - 2) * 8;
  const rear = -rows * 13 - 14;
  for (let u = -extent + 5; u <= extent; u += Math.floor(extent / 2)) {
    iso.wallV(-9, u - 1, u + 2, 3, roof, BLUE);
    iso.line([u + 2, -9, 3], [u + 2, -9, roof], 0x8695a0);
    for (const sign of [-1, 1]) {
      iso.line([u, -9, roof - 23], [u + sign * 19, -9, roof - 2], BLUE);
    }
  }
  const edge = extent + 6;
  const metal = [0x637e91, 0xbfd2d5, 0x9fb4bc, 0x9fb4bc, 0x9fb4bc, 0x9fb4bc, 0x94a9b5];
  iso.box(-edge, rear, edge, -4, roof - 7, roof,
    { left: BLUE, right: 0x1a2a44, top: 0x95a7b0 },
    { top: u => metal[pmod(Math.floor(u), metal.length)]! });
  for (const v of [rear, rear + 4, -5]) iso.line([-edge, v, roof], [edge, v, roof], 0xdfded0);
  iso.wallV(-4, -edge, edge, roof - 3, roof - 1, GOLD);
  // Rows of hooded downlights under the eaves.
  for (let u = -edge + 16; u < edge - 16; u += 48) {
    iso.wallV(-4, u, u + 13, roof - 9, roof - 5, 0x18283b);
    iso.wallV(-4, u + 1, u + 12, roof - 8, roof - 6, 0xffebad);
  }
  if (level === 3) {
    iso.box(-43, -68, 43, -33, roof, roof + 23, { left: BLUE, right: 0x33455b, top: 0x9baeb8 });
    iso.wallV(-33, -43, 43, roof + 4, roof + 6, GOLD);
    for (let u = -38; u < 34; u += 16) {
      iso.wallV(-33, u, u + 14, roof + 8, roof + 20, 0x142338);
      iso.wallV(-33, u + 1, u + 13, roof + 9, roof + 19, 0x6096ab,
        (a, z) => a - u + z - roof < 18 ? 0xbde1db : 0x6096ab);
    }
    iso.box(-46, -71, 46, -30, roof + 22, roof + 25, { left: 0x82949e, right: 0x5e7a88, top: 0xd1d9ce });
    for (const u of [-32, 14]) {
      iso.box(u, -62, u + 18, -46, roof + 25, roof + 30, { left: 0x7b8b9a, right: BLUE, top: 0xb4c1c3 });
      for (let i = 2; i < 18; i += 3) iso.line([u + i, -60, roof + 30], [u + i, -48, roof + 30], 0x536b7d);
    }
  }
  return buf;
}
