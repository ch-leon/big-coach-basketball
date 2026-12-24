// src/art/grounds/homeCourt.ts — the home court at the head of the grounds, one building per
// level (docs/specs/basketball-grounds.md §1): the Tin Shed, the School Gym, the Leisure
// Centre and The Arena. Each is one wide sprite behind the outdoor courts, its long front
// facing them. On a match day its lights are on and people wait at the doors, as many as the
// gate forecast says. Pure and Phaser-free.
import { CLUB_PITCH } from '../../data/grounds';
import { depth } from '../../world/iso';
import { PixelBuffer, mix, noise2, shade } from '../pixel';
import { IsoPainter, pmod, stamp, type PlaneShade } from './iso3d';

export type HomeCourtLevel = 0 | 1 | 2 | 3;

/** The people at the doors on a match day: how full the place will be (0..1), and the two sides' colours. */
export interface HomeCrowd {
  occupancy: number;
  home: readonly [number, number];
  away: readonly [number, number];
}

/** Ground anchor: the middle of the outdoor courts' far sideline. */
export const HOME_COURT_ANCHOR = { x: 410, y: 350 } as const;
/** It is one wide sprite, sorted at the middle of its front. */
export const HOME_COURT_DEPTH = depth(CLUB_PITCH.x + CLUB_PITCH.w / 2, CLUB_PITCH.y - 1, 1);

const OUTLINE = 0x1c1424;
const WHITE = 0xf2efcf;
const NAVY = 0x253956;
const GOLD = 0xe7b84a;
const LIT = 0xffe29a;
const GLASS = 0x5f93ab;
const GLASS_HI = 0xbde1db;
const PAVING = 0xb9ae98;

/** Half the building's length along the courts, by level: what the queue and the tests measure from. */
export const HOME_COURT_HALF = [112, 160, 214, 286] as const;
/** Its front wall, ground units back from the sideline. */
const FRONT = [-24, -24, -26, -36] as const;
const BACK = -92;

/** A window, lit on a match day. Shade for the plane it sits on, `a` along it and `z` up. */
const glass = (lit: boolean, a0: number, z0: number): PlaneShade => (a, z) =>
  lit ? (pmod(a - a0 + z - z0, 13) < 3 ? 0xfff3c9 : LIT) : pmod(a - a0 + z - z0, 13) < 3 ? GLASS_HI : GLASS;

/** A basketball on the front wall. */
function ballSign(iso: IsoPainter, u: number, v: number, z: number, r: number): void {
  // A disc cut from a square of wall, then the seams.
  const inside = (a: number, b: number): boolean => Math.hypot(a - u, b - z) <= r;
  iso.wallV(v, u - r, u + r, z - r, z + r, 0, (a, b, x, y) => {
    if (!inside(a, b)) return iso.buf.get(x, y).color;
    const da = a - u;
    const db = b - z;
    return Math.abs(da) < 1 || Math.abs(db) < 1 || Math.abs(Math.hypot(da - r * 1.1, db) - r * 0.75) < 0.8 || Math.abs(Math.hypot(da + r * 1.1, db) - r * 0.75) < 0.8 ? 0x4a2215 : 0xe8761f;
  });
}

/** A gable roof with its ridge along the building: the far slope, the near slope, and the wall under the near end. */
function gable(iso: IsoPainter, half: number, v0: number, v1: number, eave: number, rise: number, colour: number, end: PlaneShade, rib: (u: number) => number): void {
  const mid = (v0 + v1) / 2;
  const over = 5;
  const [a, b] = [-half - over, half + over];
  iso.poly([[half, v0, eave], [half, mid, eave + rise], [half, v1, eave]], colour, (x, y) => {
    const v = half - (x + 0.5 - iso.ox);
    return end(v, iso.oy + (half + v) / 2 - (y + 0.5), x, y);
  });
  iso.poly([[a, v0 - over, eave - 3], [b, v0 - over, eave - 3], [b, mid, eave + rise], [a, mid, eave + rise]], shade(colour, 0.7));
  const slope = (x: number, y: number): number => {
    // The near slope: solve for u from the px, the plane's height falling evenly to the eave.
    const k = (rise + 3) / (v1 + over - mid);
    const dx = x + 0.5 - iso.ox;
    const dy = y + 0.5 - iso.oy + eave + rise + k * mid;
    // dx = u - v, dy = (u + v) / 2 + k * v
    const v = (dy - dx / 2) / (1 + k);
    return rib(dx + v);
  };
  iso.poly([[a, mid, eave + rise], [b, mid, eave + rise], [b, v1 + over, eave - 3], [a, v1 + over, eave - 3]], colour, slope);
  iso.line([a, mid, eave + rise], [b, mid, eave + rise], mix(colour, 0xffffff, 0.45));
  iso.line([a, v1 + over, eave - 3], [b, v1 + over, eave - 3], shade(colour, 0.55));
}

/** A parked car, nose along the building. */
function car(iso: IsoPainter, u: number, v: number, colour: number, tray = false): void {
  const c = { left: colour, right: shade(colour, 0.72), top: mix(colour, 0xffffff, 0.25) };
  iso.box(u, v, u + 46, v + 20, 3, 13, c);
  if (tray) {
    iso.top(u + 2, v + 3, u + 22, v + 17, 13, shade(colour, 0.5));
    iso.box(u + 23, v + 2, u + 38, v + 18, 13, 23, c);
    iso.wallV(v + 18, u + 26, u + 36, 15, 21, GLASS);
    iso.wallU(u + 38, v + 4, v + 16, 14, 21, shade(GLASS, 0.75));
  } else {
    iso.box(u + 9, v + 2, u + 36, v + 18, 13, 22, c);
    iso.wallV(v + 18, u + 12, u + 21, 14, 20, GLASS);
    iso.wallV(v + 18, u + 24, u + 33, 14, 20, GLASS);
    iso.wallU(u + 36, v + 4, v + 16, 14, 20, shade(GLASS, 0.75));
  }
  for (const w of [u + 9, u + 36]) {
    const p = iso.p(w, v + 20, 4);
    iso.buf.fillRect(p.x - 3, p.y - 3, 7, 7, OUTLINE);
    iso.buf.fillRect(p.x - 1, p.y - 1, 3, 3, 0xb5b2b8);
  }
  iso.wallU(u + 46, v + 3, v + 7, 7, 10, 0xfff0b0);
  iso.wallU(u + 46, v + 14, v + 18, 7, 10, 0xfff0b0);
}

/** Everybody waiting outside: a line from the doors along the front. */
function queue(iso: IsoPainter, crowd: HomeCrowd, level: HomeCourtLevel, door: number): void {
  const places = [8, 14, 24, 38][level]!;
  const n = Math.round(places * Math.min(1, crowd.occupancy));
  for (let k = 0; k < n; k++) {
    const row = k % 2;
    const u = door + 16 + Math.floor(k / 2) * 12 + row * 5;
    const { x, y } = iso.p(u, FRONT[level] + 9 + row * 7);
    const palette = noise2(k, level, 91) < 0.16 ? crowd.away : crowd.home;
    const shirt = palette[noise2(k, level, 730) < 0.45 ? 0 : 1];
    const skin = [0xdba273, 0x9b6548, 0x6d4334][Math.floor(noise2(k, level, 329) * 3)]!;
    iso.buf.fillRect(x - 3, y - 17, 7, 17, OUTLINE);
    iso.buf.fillRect(x - 2, y - 5, 5, 4, 0x33405c);
    iso.buf.fillRect(x - 2, y - 11, 5, 6, shirt);
    iso.buf.fillRect(x - 2, y - 16, 5, 5, skin);
    iso.buf.fillRect(x - 2, y - 17, 5, 2, mix(skin, OUTLINE, 0.78));
  }
}

/** Double doors on the front wall, light spilling out on a match day. */
function doors(iso: IsoPainter, u: number, v: number, w: number, h: number, lit: boolean, frame: number): void {
  iso.wallV(v, u - w / 2 - 2, u + w / 2 + 2, 0, h + 2, frame);
  iso.wallV(v, u - w / 2, u + w / 2, 0, h, lit ? LIT : 0x33415a);
  iso.line([u, v, 0], [u, v, h], frame);
  if (lit) iso.top(u - w / 2 - 3, v, u + w / 2 + 3, v + 14, 0, LIT, (_a, b) => mix(LIT, PAVING, Math.min(1, (b - v) / 14)));
}

function tinShed(iso: IsoPainter, lit: boolean): void {
  const half = HOME_COURT_HALF[0];
  const v1 = FRONT[0];
  // Corrugations, rust creeping up from the ground.
  const tin = (base: number): PlaneShade => (a, z, x, y) => {
    const c = pmod(Math.floor(a), 5) < 2 ? shade(base, 0.86) : base;
    return noise2(Math.floor(a / 6), Math.floor(z / 5), 23) > 0.5 + z / 50 || noise2(x, y, 9) > 0.985 ? mix(c, 0x9c5a34, 0.5) : c;
  };
  const iron = 0xa9b3b4;
  const dark = 0x7f8b90;
  iso.box(-half, BACK, half, v1, 0, 40, { left: iron, right: dark, top: dark }, { left: tin(iron), right: tin(dark) });
  gable(iso, half, BACK, v1, 40, 17, 0x8fa0a3, tin(dark), u => (pmod(Math.floor(u), 7) < 2 ? 0x788a8f : noise2(Math.floor(u / 22), 3, 40) > 0.8 ? 0xa67b58 : 0x93a4a7));
  // One door, its light over it, a hand-painted sign and two louvre windows.
  doors(iso, 0, v1, 20, 26, lit, 0x4c3a30);
  iso.wallV(v1, -4, 4, 30, 34, lit ? 0xfff3c9 : 0x5b5f68);
  iso.wallV(v1, 22, 82, 17, 32, 0xe9dcb8);
  for (const z of [17, 32]) iso.line([22, v1, z], [82, v1, z], 0x6b4a35);
  ballSign(iso, 32, v1, 24.5, 5);
  for (const [a, b, z] of [[42, 76, 28], [42, 68, 24], [42, 73, 20]] as const) iso.line([a, v1, z], [b, v1, z], 0x9d3f2c);
  for (const u of [-88, -54]) {
    iso.wallV(v1, u - 1, u + 23, 17, 31, 0x55606a);
    for (let z = 18; z < 30; z += 3) iso.wallV(v1, u, u + 22, z, z + 2, lit ? LIT : 0x9fc0c4);
  }
  // A patch where somebody reversed into it.
  iso.wallV(v1, 88, 104, 3, 15, 0x8d6f52);
  for (const [a, z] of [[90, 5], [102, 5], [90, 13], [102, 13]] as const) iso.dot(a, v1, z, 0x3a3030);
  // The ute, a wheelie bin and a milk crate.
  car(iso, 136, -52, 0xc9b25c, true);
  iso.box(-132, -44, -122, -34, 0, 14, { left: 0x3f7a4b, right: 0x2d5a37, top: 0xd9b13b });
  iso.box(-20, -20, -12, -12, 0, 6, { left: 0x3c6fb0, right: 0x2b5286, top: 0x6b97cc });
}

function schoolGym(iso: IsoPainter, lit: boolean): void {
  const half = HOME_COURT_HALF[1];
  const v1 = FRONT[1];
  const brick = (base: number): PlaneShade => (a, z) => {
    const course = Math.floor(z / 3);
    if (pmod(z, 3) < 0.9 || pmod(a + (course % 2) * 4, 8) < 0.9) return mix(base, 0xd8b79c, 0.35);
    return noise2(Math.floor((a + (course % 2) * 4) / 8), course, 61) > 0.72 ? shade(base, 0.86) : base;
  };
  const red = 0xa9543c;
  const deep = 0x7e3d2f;
  iso.box(-half, BACK, half, v1, 0, 56, { left: red, right: deep, top: 0x8b8f94 }, { left: brick(red), right: brick(deep) });
  gable(iso, half, BACK, v1, 56, 13, 0x5f7480, brick(deep), u => (pmod(Math.floor(u), 18) < 2 ? 0x4d6170 : 0x64798a));
  // High windows between brick piers, under a pale band.
  for (let u = -half + 10; u < half - 20; u += 30) {
    if (Math.abs(u + 11) < 34) continue;
    iso.wallV(v1, u - 1, u + 23, 32, 49, WHITE);
    iso.wallV(v1, u, u + 22, 33, 48, GLASS, glass(lit, u, 33));
    for (const m of [u + 7, u + 15]) iso.line([m, v1, 33], [m, v1, 48], WHITE);
  }
  iso.wallV(v1, -half, half, 27, 29, 0xd9c7a2);
  // The entrance: a brick porch with a flat roof and the ball over it.
  iso.box(-28, v1, 28, v1 + 9, 0, 34, { left: 0xb8624a, right: deep, top: 0xd9c7a2 }, { left: brick(0xb8624a), right: brick(deep) });
  iso.box(-31, v1 - 1, 31, v1 + 12, 34, 38, { left: 0xe6d8b6, right: 0xb5a585, top: 0xf2e8cc });
  doors(iso, 0, v1 + 9, 30, 25, lit, 0x3c5a44);
  ballSign(iso, 0, v1, 50, 8);
  // The bike rack, two bikes in it and one that has been there for years.
  for (let u = 66; u <= 122; u += 14) {
    iso.line([u, v1 + 12, 0], [u, v1 + 12, 9], 0xaeb8bd);
    iso.line([u, v1 + 12, 9], [u + 8, v1 + 12, 9], 0xd5dcdd);
    iso.line([u + 8, v1 + 12, 9], [u + 8, v1 + 12, 0], 0xaeb8bd);
  }
  for (const [u, c] of [[70, 0xc0392b], [98, 0x2e6fd8], [114, 0x8b6a4d]] as const) {
    const at = (a: number, z: number): [number, number, number] => [u + a, v1 + 15, z];
    for (const w of [0, 14]) for (let k = 0; k < 8; k++) {
      const [p, q] = [k, k + 1].map(i => (i * Math.PI) / 4);
      iso.line(at(w + Math.cos(p!) * 4.5, 5 + Math.sin(p!) * 4.5), at(w + Math.cos(q!) * 4.5, 5 + Math.sin(q!) * 4.5), OUTLINE);
    }
    iso.line(at(0, 5), at(5, 12), c);
    iso.line(at(5, 12), at(12, 12), c);
    iso.line(at(5, 12), at(8, 5), c);
    iso.line(at(14, 5), at(12, 14), c);
    iso.line(at(10, 14), at(14, 14), OUTLINE);
  }
  // A tap wall and the noticeboard nobody reads.
  iso.box(-118, v1 + 4, -84, v1 + 9, 0, 13, { left: 0xd6d1c4, right: 0x9a958a, top: 0xf0ece0 });
  for (let u = -112; u < -86; u += 9) iso.wallV(v1 + 9, u, u + 2, 8, 11, 0x7f8b90);
  iso.wallV(v1, -66, -44, 9, 24, 0x4b3a30);
  iso.wallV(v1, -64, -46, 11, 22, 0x4f8a6b);
  for (const [u, z, c] of [[-62, 16, WHITE], [-56, 13, GOLD], [-51, 17, 0xe9a0a0]] as const) iso.wallV(v1, u, u + 4, z, z + 4, c);
}

function leisureCentre(iso: IsoPainter, lit: boolean, colours: readonly [number, number]): void {
  const half = HOME_COURT_HALF[2];
  const v1 = FRONT[2];
  // The car park down the right-hand end.
  iso.top(half + 4, BACK, 304, -4, 0, 0x62666f, (_u, v) => (pmod(v - BACK, 28) < 2 ? 0xd9d9cc : 0x62666f));
  // The hall behind, higher than the glass front.
  const clad = (base: number): PlaneShade => a => (pmod(Math.floor(a), 12) < 1 ? shade(base, 0.84) : base);
  iso.box(-half, BACK, half, v1 - 16, 0, 76, { left: 0xd4dbdb, right: 0x9aa9b0, top: 0x8fa0a8 }, {
    left: clad(0xd4dbdb), right: clad(0x9aa9b0), top: (u, v) => (pmod(Math.floor(u), 36) < 2 || v < BACK + 3 ? 0x76888f : 0x93a4ab),
  });
  iso.wallV(v1 - 16, -half, half, 68, 72, 0x2f8f8a);
  iso.wallU(half, BACK, v1 - 16, 68, 72, 0x236c68);
  for (const u of [-150, -60, 70, 150]) iso.box(u, -78, u + 24, -58, 76, 84, { left: 0xb7c0c2, right: 0x7f8c92, top: 0xdfe5e4 });
  // The glass front, two storeys, framed in white.
  const f = { left: GLASS, right: shade(GLASS, 0.72), top: 0xe2e6e2 };
  iso.box(-half + 14, v1 - 16, half - 14, v1, 0, 46, f, { left: glass(lit, 0, 0), right: (a, z) => (lit ? 0xe0b968 : pmod(a + z, 13) < 3 ? 0x86aab0 : 0x446f84) });
  for (let u = -half + 14; u <= half - 14; u += 20) iso.wallV(v1, u, u + 2, 0, 46, 0xeef0e8);
  for (const z of [0, 22, 44]) iso.wallV(v1, -half + 14, half - 14, z, z + 2, 0xeef0e8);
  // People up on the landing.
  if (lit) for (let u = -half + 26; u < half - 20; u += 17) {
    if (noise2(u, 5, 12) < 0.5) continue;
    iso.wallV(v1, u, u + 4, 24, 31, mix(0x3b4560, colours[0], 0.4));
    iso.wallV(v1, u + 1, u + 4, 31, 34, 0x6a4a3c);
  }
  // The canopy over the doors, and the club's banners either side.
  iso.box(-44, v1, 44, v1 + 14, 28, 33, { left: 0x2f8f8a, right: 0x236c68, top: 0x57b3ab });
  for (const u of [-40, 38]) iso.wallV(v1 + 14, u, u + 2, 0, 28, 0xeef0e8);
  doors(iso, 0, v1, 38, 24, lit, 0xeef0e8);
  ballSign(iso, 0, v1 - 16, 60, 9);
  for (const u of [-150, -96, 74, 128]) {
    iso.wallV(v1 + 1, u, u + 18, 6, 43, colours[0]);
    iso.wallV(v1 + 1, u, u + 18, 34, 38, colours[1]);
    ballSign(iso, u + 9, v1 + 1, 22, 6);
  }
  for (const [v, c] of [[-88, 0xc0392b], [-60, 0xeae6da], [-32, 0x3a6ea5]] as const) car(iso, half + 24, v, c);
}

function arena(iso: IsoPainter, lit: boolean, colours: readonly [number, number]): void {
  const half = HOME_COURT_HALF[3];
  const v1 = FRONT[3];
  // The forecourt.
  iso.top(-half - 12, v1, half + 12, -3, 0, PAVING, (u, v) => (pmod(u, 16) < 1 || pmod(v, 11) < 1 ? 0x9f947f : Math.abs(u) < 34 ? 0xc9826a : PAVING));
  // Floodlight masts behind, then the bowl: a dark base, a glazed ring and a crown that leans out.
  const mast = (u: number): void => {
    iso.box(u - 2, BACK - 2, u + 2, BACK + 2, 0, 150, { left: 0x9fadb5, right: 0x6e7f8a, top: 0xd1d9ce });
    iso.box(u - 15, BACK - 3, u + 15, BACK + 1, 136, 156, { left: NAVY, right: 0x1a2a44, top: 0x9fadb5 });
    for (let a = -13; a < 12; a += 7) for (const z of [138, 147]) iso.wallV(BACK + 1, u + a, u + a + 5, z, z + 6, lit ? 0xfffbe0 : 0xc9d3d4);
  };
  mast(-half + 30);
  mast(half - 30);
  const panel = (base: number): PlaneShade => (a, z) => (pmod(a, 26) < 1 || pmod(z, 13) < 1 ? shade(base, 0.82) : base);
  iso.box(-half, BACK, half, v1, 0, 72, { left: 0x3b4a63, right: 0x29354a, top: NAVY }, { left: panel(0x3b4a63), right: panel(0x29354a) });
  for (let u = -half + 6; u < half - 20; u += 26) {
    if (Math.abs(u + 11) < 56) continue;
    iso.wallV(v1, u, u + 22, 6, 30, GLASS, glass(lit, u, 6));
    iso.line([u + 11, v1, 6], [u + 11, v1, 30], NAVY);
  }
  for (let v = BACK + 6; v < v1 - 14; v += 20) iso.wallU(half, v, v + 15, 6, 30, lit ? 0xe0b968 : 0x446f84);
  // The sponsors' boards round the middle, and a gold band.
  const boards = [0xe39a2d, WHITE, 0x2f7d5b, 0xc0392b, 0x3a6ea5, 0xe9dcb8];
  for (let u = -half + 6, k = 0; u < half - 40; u += 52, k++) {
    if (u > -70 && u < 60) continue;
    const c = boards[k % boards.length]!;
    iso.wallV(v1, u, u + 46, 38, 54, c);
    const ink = k % 6 === 1 || k % 6 === 5 ? 0xc0392b : WHITE;
    iso.wallV(v1, u + 6, u + 40 - (k % 3) * 7, 47, 50, ink);
    iso.wallV(v1, u + 6, u + 30 + (k % 2) * 6, 41, 44, ink);
  }
  const crown = { left: 0xdfe5e4, right: 0xa3b0b6, top: 0x8c9ca5 };
  iso.box(-half - 9, BACK - 5, half + 9, v1 + 9, 72, 92, crown, {
    left: a => (pmod(a, 40) < 1 ? 0xb9c4c6 : 0xdfe5e4), right: a => (pmod(a, 40) < 1 ? 0x84939b : 0xa3b0b6),
    top: (u, v) => (Math.min(u + half + 9, half + 9 - u, v - BACK + 5, v1 + 9 - v) < 5 ? 0xd1d9ce : pmod(u, 36) < 3 ? 0x74858f : 0x8c9ca5),
  });
  // The roof steps up twice to its skylight.
  for (const [inset, z] of [[26, 92], [60, 101]] as const) {
    iso.box(-half + inset, BACK + inset / 3, half - inset, v1 - inset / 3, z, z + 9, { left: 0xc2ccce, right: 0x8794a0, top: 0x9aaab2 }, {
      top: (u, v) => (z > 95 && Math.abs(v - (BACK + v1) / 2) < 5 ? (lit ? LIT : pmod(u, 18) < 2 ? 0x76888f : 0xa9cdd2) : pmod(u, 36) < 3 ? 0x74858f : 0x9aaab2),
    });
  }
  iso.wallV(v1 + 9, -half - 9, half + 9, 72, 76, colours[0]);
  iso.wallU(half + 9, BACK - 5, v1 + 9, 72, 76, shade(colours[0], 0.75));
  iso.wallV(v1 + 9, -half - 9, half + 9, 76, 78, colours[1]);
  // The entrance: a tall glass box with the ball over the doors.
  iso.box(-52, v1, 52, v1 + 12, 0, 66, { left: GLASS, right: shade(GLASS, 0.72), top: 0xe2e6e2 }, { left: glass(lit, 0, 0) });
  for (let u = -52; u <= 50; u += 17) iso.wallV(v1 + 12, u, u + 2, 0, 66, 0xeef0e8);
  for (const z of [30, 64]) iso.wallV(v1 + 12, -52, 52, z, z + 2, 0xeef0e8);
  for (const u of [-34, 0, 34]) doors(iso, u, v1 + 12, 20, 25, lit, 0xeef0e8);
  ballSign(iso, 0, v1 + 12, 48, 13);
  // Bollards and two planters along the forecourt.
  for (let u = -half; u <= half; u += 26) if (Math.abs(u) > 60) iso.box(u, -8, u + 4, -4, 0, 8, { left: 0xaeb8bd, right: 0x7f8b90, top: GOLD });
  for (const u of [-130, 112]) {
    iso.box(u, -26, u + 22, -14, 0, 7, { left: 0xd6d1c4, right: 0x9a958a, top: 0x4c6b34 });
    for (let k = 0; k < 7; k++) {
      const p = iso.p(u + 3 + k * 3, -20, 9 + (k % 3) * 3);
      iso.buf.fillRect(p.x - 3, p.y - 3, 7, 7, k % 2 ? 0x5f8d3f : 0x4c7a34);
    }
  }
}

/** The building at `level`; with a crowd it is a match day, lights on and a queue at the doors. */
export function homeCourtArt(level: HomeCourtLevel, crowd?: HomeCrowd): PixelBuffer {
  const buf = new PixelBuffer(820, 530);
  const { x, y } = HOME_COURT_ANCHOR;
  const layer = new PixelBuffer(buf.w, buf.h);
  const iso = new IsoPainter(layer, x, y);
  const lit = crowd !== undefined;
  const colours = crowd?.home ?? [NAVY, GOLD];
  // Worn ground under the front.
  const base = new IsoPainter(buf, x, y);
  const half = HOME_COURT_HALF[level];
  base.top(-half - 10, FRONT[level] - 4, half + 10, -3, 0, PAVING, (u, v, px, py) => {
    const c = level === 0 ? (noise2(px, py, 14) < 0.3 ? 0xa98a5f : 0xb6986c) : pmod(u, 16) < 1 || pmod(v, 11) < 1 ? 0x9f947f : PAVING;
    return c;
  });
  if (level === 0) tinShed(iso, lit);
  else if (level === 1) schoolGym(iso, lit);
  else if (level === 2) leisureCentre(iso, lit, colours);
  else arena(iso, lit, colours);
  if (crowd) queue(iso, crowd, level, [10, 16, 24, 48][level]!);
  stamp(buf, layer, OUTLINE);
  return buf;
}

/** The front doors and what is round them: the building's Build card, where the whole of it would be too small to read. */
export function homeCourtCard(level: HomeCourtLevel): PixelBuffer {
  const art = homeCourtArt(level);
  const card = new PixelBuffer(CARD.w, CARD.h);
  const x0 = HOME_COURT_ANCHOR.x - CARD.w / 2, y0 = HOME_COURT_ANCHOR.y - CARD.up[level];
  for (let y = 0; y < CARD.h; y++) for (let x = 0; x < CARD.w; x++) {
    const { color, alpha } = art.get(x0 + x, y0 + y);
    if (alpha) card.set(x, y, color, alpha / 255);
  }
  return card;
}
const CARD = { w: 260, h: 190, up: [130, 140, 150, 155] } as const;
