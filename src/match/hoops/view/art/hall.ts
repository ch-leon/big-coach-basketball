// src/match/hoops/view/art/hall.ts — the home courts smaller than The Arena
// (docs/specs/basketball-grounds.md §1): the Tin Shed's iron walls and folding chairs, the
// School Gym's brick, high windows and benches, the Leisure Centre's cladding and canteen.
// arena.ts paints the picture and calls these for what differs. A venue is art only: it is
// handed to the scene, never to the match. Pure.
import { drawText } from '../../../../art/match/font';
import type { Canvas3D } from '../../../../art/match/iso3d';
import { buildKit, luminance } from '../../../../art/match/kit';
import { drawLivePlayer } from '../../../../art/match/livePlayer';
import { mix, noise2, shade } from '../../../../art/pixel';
import { appearanceFor, CENTRE, FOOT } from '../../../../art/prototype/player';
import { HOOPS } from '../../knobs';
import { TILES_PER_M } from '../layout';
import { CHALK, INK, KIT_BASE } from './look';

export type HallLevel = 0 | 1 | 2 | 3;
/** Where a match is played: the home court's level, 0 (Tin Shed) to 3 (The Arena), and the share of its seats taken, 0..1. */
export interface Venue {
  level: HallLevel;
  fill: number;
  /** Signs put up by whoever pays for them, in capitals. They go up before the house's own. */
  signs?: readonly string[];
  /** Cups the home side has won: they stand in the far corner, as many as there is room for. */
  cups?: number;
}
/** The lab's: the full arena, one seat in ten empty. */
export const HOUSE: Venue = { level: 3, fill: 0.9 };

/** By level: rows beyond the far sideline (and round the far end, where there are `ends`), how far along they run, and rows on the near sides. */
export const HALLS: readonly { rows: number; ends: boolean; standTo: number; nearRows: number }[] = [
  { rows: 1, ends: false, standTo: 1, nearRows: 0 },
  { rows: 2, ends: false, standTo: 1, nearRows: 0 },
  { rows: 3, ends: true, standTo: 0.78, nearRows: 1 },
  { rows: 5, ends: true, standTo: 1, nearRows: 2 },
];
/** A chair's or a bench's seat over the floor, world px. */
export const SEAT_Z = 5;

/** A painter in metres over Canvas3D's tiles. */
export const at = (x: number, y: number, z = 0): { gx: number; gy: number; z: number } => ({ gx: x * TILES_PER_M, gy: y * TILES_PER_M, z });

/** Court metres of the near end and the near side of the floor, and how far out the far walls stand (negative). */
export interface Place {
  x1: number;
  y1: number;
  wall: number;
}

/** World px along the picture to a metre along either wall. */
const PX_M = 12;
/** Tall enough to reach the top of the picture from any wall. */
const SKY = 260;
/** Where each hall's wall meets its roof, world px. */
const EAVE = [50, 64, 78] as const;

/** Lettering along the far sideline's wall, its left edge at court x, `z` px up. */
function wallText(cv: Canvas3D, text: string, x: number, wall: number, z: number, colour: number, size = 1): void {
  const s = cv.at(x * TILES_PER_M, wall * TILES_PER_M);
  drawText(text, (gx, gy) => {
    for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) {
      const u = gx * size + a;
      cv.buf.set(Math.round(s.x) + u, Math.round(s.y) + Math.floor(u / 2) - z + gy * size + b, colour);
    }
  });
}
/** A flat panel on the far sideline's wall. */
const panel = (cv: Canvas3D, x: number, w: number, wall: number, z0: number, z1: number, c: number, f?: (u: number, v: number) => number): void => cv.face(at(x, wall), at(x + w, wall), z0, z1, c, f);

/** The old timber sign is the one piece the committee keeps through every rebuild. */
export function shedSign(cv: Canvas3D, level: HallLevel, wall: number): void {
  const x = [10, -1.1, 7.8, 10][level]!;
  const top = [46, 40, 43, 60][level]!;
  panel(cv, x, 7.5, wall, top - 14, top, 0x593929);
  panel(cv, x + 0.16, 7.18, wall, top - 12, top - 1, 0xf3dfae,
    (u, v) => Math.floor(v) === top - 11 || (u < 0.04 || u > 0.96) && Math.floor(v) === top - 6 ? 0xb09166 : 0xf3dfae);
  wallText(cv, 'HOME OF HARD KNOCKS', x + 0.6, wall, top - 4, 0x9d3f2c);
}

/** Belt-driven fans, stopped behind wire guards. */
function extractor(cv: Canvas3D, x: number, wall: number): void {
  panel(cv, x, 2, wall, 20, 44, INK, (u, v) => {
    const dx = (u - 0.5) * 24;
    const dy = v - 32;
    const r = Math.hypot(dx, dy);
    if (r > 11) return r > 14 ? 0x543928 : 0x916849;
    if (r < 2 || r > 9 || Math.abs(dx) < 0.6 || Math.abs(dy) < 0.6) return 0xb0b9b0;
    return Math.sin(4 * Math.atan2(dy, dx) + r / 6) > 0 ? 0x64777b : 0x303943;
  });
}

/** The far sideline's wall and the far baseline's, up to the roof and its beams. */
export function farWalls(cv: Canvas3D, level: 0 | 1 | 2, { x1, y1, wall }: Place): void {
  const eave = EAVE[level];
  const skin = (len: number, dark: number) => (u: number, v: number): number => {
    const a = u * len * PX_M;
    if (v > eave) {
      // The underside of the roof, falling away into the dark, a beam every few metres.
      const deep = Math.min(1, (v - eave) / 70);
      const beam = Math.floor(a) % 58 < (level === 0 ? 3 : 4);
      return mix(beam ? [0x5a4a3c, 0x7c6248, 0x55647a][level]! : [0x3a3f44, 0x4a4038, 0x2a3448][level]!, 0x10131f, 0.25 + deep * 0.7);
    }
    if (v > eave - 3) return shade([0x6b4a35, 0xd9c7a2, 0x2f8f8a][level]!, dark);
    if (level === 0) {
      // Corrugated iron on timber rails, a few sheets newer than the rest.
      if (Math.floor(v) === 17 || Math.floor(v) === 34) return shade(0x7a5a40, dark);
      const sheet = noise2(Math.floor(a / 24), 1, 19);
      const base = sheet > 0.8 ? 0xa3785a : sheet > 0.62 ? 0xaab5b6 : 0x8f9b9e;
      const rust = noise2(Math.floor(a / 5), Math.floor(v / 4), 23) > 0.62 + v / 90;
      return shade(rust ? mix(base, 0x9c5a34, 0.45) : base, dark * (Math.floor(a) % 5 < 2 ? 0.84 : 1));
    }
    if (level === 1) {
      // Brick to shoulder height, cream paint over it.
      const course = Math.floor(v / 3);
      const line = Math.floor(v) % 3 === 0 || Math.floor(a + (course % 2) * 4) % 8 === 0;
      if (v < 27) return shade(line ? 0xb98a70 : noise2(Math.floor((a + (course % 2) * 4) / 8), course, 61) > 0.7 ? 0x93482f : 0xa9543c, dark);
      if (v < 29) return shade(0x4f8a6b, dark);
      return shade(line ? 0xe0d5b9 : 0xeadfc4, dark);
    }
    return shade(Math.floor(a) % 14 === 0 ? 0xa9b6bb : v < 20 ? 0x8fa3ac : 0xc3cfd1, dark);
  };
  cv.face(at(wall, wall), at(x1, wall), 0, SKY, 0, skin(x1 - wall, 1));
  cv.face(at(wall, y1), at(wall, wall), 0, SKY, 0, skin(y1 - wall, 0.84));

  if (level === 0) {
    // Gaps of daylight and a row of old extractors.
    for (const [x, w] of [[1.2, 2.2], [23.5, 2.2]] as const) {
      panel(cv, x, w, wall, 36, 45, 0x4a4f55);
      panel(cv, x + 0.15, w - 0.3, wall, 37, 44, 0xcfe6e4, (_u, v) => (Math.floor(v) % 3 === 0 ? 0x5b6a6e : 0xcfe6e4));
    }
    for (const x of [4, 19, 27]) extractor(cv, x, wall);
    panel(cv, 6, 1.4, wall, 0, 28, 0x4c3a30);
    panel(cv, 6.1, 1.2, wall, 0, 27, 0x5f7f74);
  } else if (level === 1) {
    for (let x = -4; x < x1 - 3; x += 3.6) {
      if (x > 9 && x < 17) continue;
      panel(cv, x, 2.6, wall, 41, 59, 0xf5efdd);
      panel(cv, x + 0.12, 2.36, wall, 42, 58, 0x8fc0d0, (u, v) => (Math.floor(u * 28) % 9 === 0 || Math.floor(v) === 50 ? 0xf5efdd : (u * 28 + v) % 12 < 3 ? 0xd7eef0 : 0x8fc0d0));
    }
    // School colours on swallowtail pennants between the banks of windows.
    for (const x of [7.3, 18.7, 25.9]) {
      const hem = (u: number) => 28 + 10 * (0.5 - Math.abs(u - 0.5));
      cv.poly([at(x, wall, 57), at(x + 2, wall, 57), at(x + 2, wall, 28),
        at(x + 1, wall, 33), at(x, wall, 28)], 0x235749);
      panel(cv, x, 2, wall, 33, 57, 0x235749, (u, v) =>
        v > 54 || v < hem(u) + 4 || Math.abs(u - 0.5) * 22 + Math.abs(v - 45) < 6 ? 0xffcb56 : 0x235749);
    }
    // The scoreboard, on loan from the bowls club.
    panel(cv, 10.2, 7.4, wall, 34, 62, 0x3a2a22);
    panel(cv, 10.4, 7, wall, 35, 61, 0x24453a);
    wallText(cv, 'HOME', 10.8, wall, 59, CHALK);
    wallText(cv, 'AWAY', 14.6, wall, 59, CHALK);
    for (const x of [11, 12.2, 14.8, 16]) panel(cv, x, 0.9, wall, 42, 51, 0x15231f);
    wallText(cv, 'ON LOAN', 12.1, wall, 40, 0xffc83d);
    // Wall bars at the far end, a rope up out of the way.
    for (let v = 6; v < 40; v += 4) cv.line(at(wall, 3, v), at(wall, 7, v), 0xc99a5e);
    for (const y of [3, 5, 7]) cv.line(at(wall, y, 4), at(wall, y, 40), 0x8a6238);
  } else {
    // Club banners, and the canteen past the end of the stand.
    for (let x = -4, k = 0; x < x1 * HALLS[2]!.standTo - 3; x += 5, k++) {
      const c = k % 3 === 2 ? KIT_BASE.home.trim : KIT_BASE.home.jersey;
      const d = k % 3 === 2 ? KIT_BASE.home.jersey : KIT_BASE.home.trim;
      panel(cv, x, 1.7, wall, 44, 74, c, (u, v) => (v < 50 && Math.abs(u - 0.5) * 12 < 50 - v ? shade(0xc3cfd1, 1) : v > 66 && v < 70 ? d : Math.hypot((u - 0.5) * 20, v - 58) < 5 ? 0xf07a1e : c));
    }
  }
}

/** What stands against the walls once the floor is down: chairs, benches, the canteen and its queue. */
export function sidings(cv: Canvas3D, level: 0 | 1 | 2, { x1, wall }: Place, queue: number): void {
  const y0 = -3.1;
  if (level === 0) {
    // Folding chairs, no two rows of them the same.
    for (let x = y0 - 0.6, k = 0; x < x1 - 0.5; x += 1.5, k++) {
      const c = [0x3f6f8f, 0x8a4038, 0x6a7a4a, 0xb9b0a0][Math.floor(noise2(k, 4, 8) * 4)]!;
      const y = y0 - 1;
      for (const [a, b] of [[-0.35, -0.3], [0.35, -0.3], [-0.35, 0.3], [0.35, 0.3]] as const) cv.line(at(x + a, y + b), at(x + a, y + b, SEAT_Z), INK);
      cv.face(at(x - 0.4, y - 0.35), at(x + 0.4, y - 0.35), SEAT_Z + 1, SEAT_Z + 11, c, (u, v) => (u < 0.1 || u > 0.9 || v > SEAT_Z + 10 ? shade(c, 0.6) : c));
      cv.poly([at(x - 0.4, y - 0.35, SEAT_Z), at(x + 0.4, y - 0.35, SEAT_Z), at(x + 0.4, y + 0.35, SEAT_Z), at(x - 0.4, y + 0.35, SEAT_Z)], mix(c, 0xffffff, 0.2));
    }
    return;
  }
  if (level === 1) {
    // Tiered bleachers with folding steel supports under the timber.
    for (const k of [1, 0]) {
      const y = y0 - 1.6 * (k + 0.62);
      const z = SEAT_Z + k * 5;
      for (let x = y; x < x1 - 1; x += 5.4) {
        const [a, b] = [x * TILES_PER_M, Math.min(x + 5, x1 - 0.5) * TILES_PER_M];
        cv.box(a, (y - 0.35) * TILES_PER_M, b, (y + 0.35) * TILES_PER_M, z - 2, z, 0xe0ad6a, 0xb98044, 0x8f6032);
        const gy = (y + 0.35) * TILES_PER_M;
        cv.line({ gx: a, gy, z: 0 }, { gx: b, gy, z: z - 2 }, 0x57616a);
        cv.line({ gx: b, gy, z: 0 }, { gx: a, gy, z: z - 2 }, 0x57616a);
        for (const g of [a + 0.15, b - 0.2]) cv.box(g, (y - 0.25) * TILES_PER_M, g + 0.08, (y + 0.3) * TILES_PER_M, 0, z - 2, 0x8f6032, 0x7a5230, 0x5f3f25);
      }
    }
    return;
  }
  // A pair of coloured bays runs behind the crowd, clear of the counter.
  for (const [start, end, side] of [[0, 16, 'home'], [16, 23, 'away']] as const) {
    const colour = KIT_BASE[side].jersey;
    panel(cv, start, end - start, wall, 30, 42, colour);
    wallText(cv, side === 'home' ? 'HOME END' : 'VISITORS', start + 1, wall, 39, luminance(colour) > 150 ? INK : CHALK);
  }
  // The canteen hatch in the wall, its counter, and the queue that misses the second quarter.
  const x = x1 * HALLS[2]!.standTo + 1;
  panel(cv, x, 5.2, wall, 12, 40, 0xeef0e8);
  panel(cv, x + 0.2, 4.8, wall, 14, 30, 0xffe29a, (u, v) => (v < 24 && Math.floor(u * 40) % 7 < 4 ? [0xc0392b, 0x2f7d5b, 0x3a6ea5][Math.floor(u * 40 / 7) % 3]! : 0xffe29a));
  panel(cv, x + 0.2, 4.8, wall, 31, 39, 0xc0392b);
  wallText(cv, 'CANTEEN', x + 0.8, wall, 38, CHALK);
  cv.box(x * TILES_PER_M, wall * TILES_PER_M, (x + 5.2) * TILES_PER_M, (wall + 0.9) * TILES_PER_M, 0, 14, 0xe6dcc4, 0x4f8a8a, 0x35625f);
  const fans = [KIT_BASE.home, KIT_BASE.away, { jersey: 0x6f7f8f, trim: CHALK }, KIT_BASE.home, { jersey: 0xb9a06a, trim: INK }];
  fans.slice(0, queue).forEach((k, i) => {
    const p = cv.at((x + 0.9 + i * 0.75) * TILES_PER_M, (wall + 1.9 + i * 0.62) * TILES_PER_M);
    const who = drawLivePlayer(appearanceFor(`hoops-canteen-${i}`), buildKit(k.jersey, k.trim, 'plain'), i % 2 ? 'handsOnHips' : 'armsFolded', 0, 'back', false);
    cv.buf.blit(who, Math.round(p.x) - CENTRE, Math.round(p.y) - FOOT);
  });
}

/** The floor out to the edge of the picture on the near sides, where the bigger places have terraces. */
export function nearFloor(cv: Canvas3D, level: 0 | 1 | 2, { x1, y1, wall }: Place): void {
  const out = 3.2;
  const c = [0x6d675f, 0x5a6b62, 0x6f6880][level]!;
  const speck = (i: number, j: number): number => (noise2(i, j, 31) > 0.9 ? shade(c, 0.88) : c);
  const from = level === 2 ? -3.1 : wall;
  cv.poly([at(from, y1 - 0.2), at(x1 + out, y1 - 0.2), at(x1 + out, y1 + out), at(from, y1 + out)], c, speck);
  cv.poly([at(x1 - 0.2, from), at(x1 + out, from), at(x1 + out, y1 + out), at(x1 - 0.2, y1 + out)], c, speck);
  // Beside the stand, the bare floor back to the wall.
  if (level === 2) cv.poly([at(x1 * HALLS[2]!.standTo, wall), at(x1 + out, wall), at(x1 + out, 0), at(x1 * HALLS[2]!.standTo, 0)], c, speck);
  else cv.poly([at(wall, wall), at(x1, wall), at(x1, 0), at(wall, 0)], c, speck);
  if (level < 2) cv.poly([at(wall, wall), at(0, wall), at(0, y1), at(wall, y1)], c, speck);
}

/** Only the five queue places affect the cached painting. Gate figures and seated fans stay separate. */
export const queueSize = ({ level, fill }: Venue): number => level === 2 ? Math.round(Math.min(1, Math.max(0, fill)) * 5) : 0;

const LINE = 0.1;
/** The Tin Shed's and the School Gym's floor, `wood` being the arena's at the same spot: worn boards with no emblem; the gym's has the key painted and somebody else's sport marked on it. */
export function bareFloor(level: 0 | 1, x: number, y: number, i: number, j: number, wood: number, key: number): number {
  const { length, width, freeThrowLine, keyWidth, centreCircle } = HOOPS.court;
  const inX = x >= -LINE && x <= length + LINE;
  const inY = y >= -LINE && y <= width + LINE;
  // Out past the lines: a strip of lino, then boards.
  let c = level === 0 ? mix(wood, 0x8f8878, 0.42) : mix(wood, 0xe9b56f, 0.25);
  if (level === 0 && noise2(Math.floor(x * 1.3), Math.floor(y * 1.7), 71) > 0.84) c = mix(c, 0x6f675c, 0.28);
  if (!inX || !inY) return mix(c, level === 0 ? 0x57524c : 0x4a7a62, level === 0 ? 0.45 : 0.72);
  const chalk = level === 0 && noise2(i, j, 53) > 0.8 ? mix(CHALK, c, 0.6) : CHALK;
  if (Math.abs(x) < LINE || Math.abs(x - length) < LINE || Math.abs(y) < LINE || Math.abs(y - width) < LINE || Math.abs(x - length / 2) < 0.075) return chalk;
  const depth = Math.min(x, length - x);
  if (level === 0) {
    // Short heel marks near the two keys. The line painter runs over them.
    if (depth < freeThrowLine + 1 && Math.abs(y - width / 2) < keyWidth * 0.7 &&
        noise2(Math.floor(i / 6), Math.floor((j + i * 0.5) / 2), 18) > 0.965) return mix(c, 0x443728, 0.32);
    return c;
  }
  // Soft bands of reflected daylight on the gym varnish.
  if ((x + y * 0.35) % 3.6 < 1.2) c = mix(c, 0xfff7db, 0.13);
  if (depth < freeThrowLine && Math.abs(y - width / 2) < keyWidth / 2) return mix(key, c, 0.25);
  if (Math.hypot(x - length / 2, y - width / 2) < centreCircle) return mix(key, c, 0.4);
  // Two badminton courts, in blue, that everyone has learned to ignore.
  for (const mid of [length * 0.3, length * 0.7]) {
    const [a, b] = [Math.abs(x - mid), Math.abs(y - width / 2)];
    if ((a < 3.05 && Math.abs(b - 6.7) < 0.05) || (b < 6.7 && (Math.abs(a - 3.05) < 0.05 || Math.abs(a - 2.6) < 0.05))) return mix(c, 0x3a6ea5, 0.55);
  }
  return c;
}
