import { CLUB_PITCH, PITCH_DRILL_LANES } from '../../data/grounds';
import { PixelBuffer, noise2 } from '../pixel';
import { IsoPainter, UNIT } from './iso3d';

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
export const CLUB_HOOP_ANCHOR = { x: 56, y: 96 } as const;

/** An outdoor hoop. Facing 1 looks down +gx, so its board shows its front; facing -1 shows its back. */
export function clubHoopArt(facing: 1 | -1): PixelBuffer {
  const buf = new PixelBuffer(112, 124);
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
