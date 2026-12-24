import { CLUB_PITCH, PITCH_DRILL_LANES } from '../../data/grounds';
import { depth } from '../../world/iso';
import { PixelBuffer, mix, noise2 } from '../pixel';
import { IsoPainter, pmod, UNIT } from './iso3d';

const WHITE = 0xf2efcf;
const BLUE = 0x253956;
const GOLD = 0xe7b84a;

/** Ground units to a metre: a 15 m wide court fills the footprint, so two fit end to end. */
const METRE = 17;
const COURT_L = 28 * METRE;
const COURT_W = 15 * METRE;
const COURT_GAP = (CLUB_PITCH.w * UNIT - 2 * COURT_L) / 3;
/** The near baseline of each court, in ground units from the footprint's top corner. */
const COURT_U = [COURT_GAP, 2 * COURT_GAP + COURT_L] as const;

/** A hoop at each end of both courts: where its pole stands (tiles), and which way it faces along +gx. */
export const CLUB_HOOPS = COURT_U.flatMap(u => ([[u - 8, 1], [u + COURT_L + 8, -1]] as const).map(([pole, facing]) => ({
  x: CLUB_PITCH.x + pole / UNIT, y: CLUB_PITCH.y + CLUB_PITCH.h / 2, facing,
})));

const LINE = 1.3;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= LINE;

/** The paint at a spot on one court, measured from the nearer baseline and the long middle line. */
function courtPaint(end: number, side: number): 'line' | 'key' | 'floor' {
  const m = METRE;
  if (near(end, 0) || near(end, COURT_L / 2) || near(side, COURT_W / 2)) return 'line';
  const centre = Math.hypot(COURT_L / 2 - end, side);
  if (near(centre, 1.8 * m)) return 'line';
  if (centre < 1.8 * m) return 'key';
  const freeThrow = 5.8 * m;
  if (end <= freeThrow + LINE && near(side, 2.45 * m) || side <= 2.45 * m && near(end, freeThrow)) return 'line';
  if (end > freeThrow && near(Math.hypot(end - freeThrow, side), 1.8 * m)) return 'line';
  if (end < freeThrow && side < 2.45 * m) return 'key';
  // The three-point line: straight beside the baseline, then the arc from the ring.
  const ring = 1.575 * m;
  const corner = 6.6 * m;
  const straight = ring + Math.sqrt((6.75 * m) ** 2 - corner ** 2);
  if (end <= straight ? near(side, corner) : near(Math.hypot(end - ring, side), 6.75 * m)) return 'line';
  return 'floor';
}

/** The outdoor courts under the cast, painted at pixel centres. Hoops and the stand are separate depth-sorted sprites. */
export function clubPitchArt(): PixelBuffer {
  const length = CLUB_PITCH.w * UNIT;
  const width = CLUB_PITCH.h * UNIT;
  const buf = new PixelBuffer(length + width, (length + width) / 2);
  const iso = new IsoPainter(buf, width, 0);
  const rgba = new DataView(buf.data.buffer, buf.data.byteOffset, buf.data.byteLength);
  const colours = {
    apron: [0x4f8a6bff, 0x4a8365ff], floor: [0x3c78a0ff, 0x387199ff], key: [0xc8663bff, 0xc06036ff], line: [0xf2efcfff, 0xe6e2c0ff],
  } as const;
  for (let y = 0; y < buf.h; y++) {
    const sum = 2 * y + 1; // u + v at this row's pixel centres
    const firstX = Math.abs(width - sum);
    const endX = width + Math.min(sum, 2 * length - sum);
    for (let x = firstX; x < endX; x++) {
      const u = (x + 0.5 - width + sum) / 2;
      const side = Math.abs(sum - u - width / 2);
      const court = u < length / 2 ? COURT_U[0] : COURT_U[1];
      const along = u - court;
      const end = Math.min(along, COURT_L - along);
      const paint = end < -LINE || side > COURT_W / 2 + LINE ? 'apron' : courtPaint(end, side);
      rgba.setUint32((y * buf.w + x) * 4, colours[paint][noise2(x, y, 11) < 0.12 ? 1 : 0]);
    }
  }
  for (const lane of PITCH_DRILL_LANES) {
    for (const cell of lane) {
      const u = (cell.x - CLUB_PITCH.x + 0.25) * UNIT;
      const v = (cell.y - CLUB_PITCH.y + 0.25) * UNIT;
      iso.box(u - 3, v - 3, u + 3, v + 3, 0, 1, { left: 0xfe983c, right: 0xbb4a22, top: 0xffaf39 });
      iso.poly([[u - 3, v, 1], [u, v, 8], [u + 3, v, 1]], 0xf5692b);
      iso.line([u - 1, v, 4], [u + 1, v, 4], WHITE);
    }
  }
  return buf;
}

/** Where the hoop's pole meets the ground in its texture. */
export const CLUB_HOOP_ANCHOR = { x: 56, y: 76 } as const;

/** An outdoor hoop. Facing 1 looks down +gx, so its board shows its front; facing -1 shows its back. */
export function clubHoopArt(facing: 1 | -1): PixelBuffer {
  const buf = new PixelBuffer(112, 104);
  const iso = new IsoPainter(buf, CLUB_HOOP_ANCHOR.x, CLUB_HOOP_ANCHOR.y);
  const board = facing * 26;
  const ring = facing * 35;
  const half = 15;
  const pole = (): void => {
    iso.box(-4, -4, 4, 4, 0, 14, { left: BLUE, right: 0x192c46, top: GOLD });
    iso.box(-1.5, -1.5, 1.5, 1.5, 14, 52, { left: 0x8695a0, right: 0x5e7a88, top: 0xd1d9ce });
    for (const z of [50, 51]) iso.line([0, 0, z], [board, 0, z], 0x8695a0);
    iso.line([0, 0, 40], [board, 0, 49], 0x5e7a88);
  };
  const backboard = (): void => {
    iso.wallU(board, -half, half, 43, 63, facing === 1 ? 0xf4f1e2 : 0xb7bfc4);
    if (facing === 1) {
      for (const z of [46, 55]) iso.line([board, -5, z], [board, 5, z], 0xd0713a);
      for (const v of [-5, 5]) iso.line([board, v, 46], [board, v, 55], 0xd0713a);
    }
    for (const z of [43, 63]) iso.line([board, -half, z], [board, half, z], BLUE);
    for (const v of [-half, half]) iso.line([board, v, 43], [board, v, 63], BLUE);
  };
  const net = (): void => {
    const at = (i: number, r: number, z: number): [number, number, number] =>
      [ring + Math.cos(i * Math.PI / 5) * r, Math.sin(i * Math.PI / 5) * r, z];
    for (let i = 0; i < 10; i++) {
      iso.line(at(i, 7, 46), at(i + 1, 4, 36), 0xe9e6d6, 0.8);
      iso.line(at(i, 7, 46), at(i + 1, 7, 46), 0xe4572e);
    }
  };
  if (facing === 1) { pole(); backboard(); net(); } else { net(); backboard(); pole(); }
  return buf;
}

/** Ground anchor is the centre of the far sideline. Each tier changes the silhouette. */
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
