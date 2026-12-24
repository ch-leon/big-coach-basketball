// The eight sponsors' premises for their cards, painted on the same lots as the club's buildings.
import type { SponsorId } from '../../data/sponsors';
import { castShadow, finish, lawn, makeLot, planter, pole, prop, slab, type Lot } from '../grounds/facilities';
import { IsoPainter, pmod } from '../grounds/iso3d';
import { CLUB, LEAF, METAL, OUTLINE, RED, STONE, WHITE, WOOD } from '../grounds/palette';
import {
  boards, brick, decalV, doorV, flatRoof, gableU, gableV, glassDoorV, hipRoof, ICON, iconPal, plaster, ribs,
  roofRibs, slope, walls, windowU, windowV, type Block,
} from '../grounds/parts';
import { drawText, textWidth } from '../match/font';
import { mix, noise2, shade, type PixelBuffer } from '../pixel';

const LAMP = 0xfff3b0;
const TAR = 0x59606c;

/** Pixel lettering on a lit wall or sign, centred between u0 and u1 with its top at z. */
function wallText(l: IsoPainter, text: string, u0: number, u1: number, v: number, z: number, ink: number): void {
  const rows = Array.from({ length: 5 }, () => Array<string>(textWidth(text)).fill('.'));
  drawText(text, (x, y) => { rows[y]![x] = 'x'; });
  decalV(l, rows.map(row => row.join('')), { x: ink }, Math.round((u0 + u1 - textWidth(text)) / 2), v, z);
}

/** A framed board facing the street, with the business name across it. */
export function nameBoard(l: IsoPainter, text: string, u0: number, u1: number, v: number, z: number, board: number, ink: number): void {
  l.box(u0, v - 3, u1, v, z, z + 11, { top: mix(board, WHITE, 0.4), left: shade(board, 0.62), right: shade(board, 0.5) });
  l.wallV(v, u0 + 1, u1 - 1, z + 1, z + 10, board);
  wallText(l, text, u0, u1, v, z + 8, ink);
}

/** Dark sealed ground with a kerb and scattered grit. */
export function tarmac(lot: Lot, u0: number, v0: number, u1: number, v1: number): void {
  lot.iso.top(u0, v0, u1, v1, 0, TAR, (u, v, x, y) => {
    if (u > u1 - 2 || v > v1 - 2 || u < u0 + 2 || v < v0 + 2) return STONE.light;
    return noise2(x, y, 23) < 0.14 ? shade(TAR, 1.12) : TAR;
  });
}

/** Striped canvas awning along a lit wall. */
function awning(l: IsoPainter, u0: number, u1: number, v: number, z: number, a: number, b: number): void {
  const stripe = (u: number) => (pmod(Math.floor((u - u0) / 4), 2) ? b : a);
  slope(l, [[u0, v, z], [u1, v, z], [u1, v + 7, z - 3], [u0, v + 7, z - 3]], a,
    (_u, at, _z, along) => (at < v + 2 ? mix(stripe(along), WHITE, 0.25) : stripe(along)), 'u');
  l.wallV(v + 7, u0, u1, z - 5, z - 3, a, u => shade(stripe(u), 0.8));
}

/** A wheel in the plane of a lit side wall. */
function wheel(l: IsoPainter, u: number, v: number, r: number): void {
  l.wallV(v, u - r, u + r, 0, 2 * r, OUTLINE, (a, z) => {
    const d = (a - u) ** 2 + (z - r) ** 2;
    return d < (r * 0.45) ** 2 ? METAL.light : 0x2b2a35;
  });
}

/** Small tray-back ute, its side to the light. */
function ute(l: IsoPainter, u: number, v: number, paint: number): void {
  const dark = shade(paint, 0.72);
  const light = mix(paint, WHITE, 0.32);
  l.box(u, v, u + 23, v + 10, 2, 7, { top: light, left: paint, right: dark });
  l.top(u + 1, v + 1, u + 9, v + 9, 7, 0x3d3a44);
  l.box(u + 10, v + 1, u + 18, v + 9, 7, 12, { top: light, left: 0x9fd0e4, right: 0x4f7f9d });
  l.wallV(v + 9, u + 13, u + 14, 7, 12, paint);
  l.line([u + 10, v + 9, 12], [u + 18, v + 9, 12], light);
  l.wallU(u + 23, v + 1, v + 3, 4, 6, LAMP);
  l.wallU(u + 23, v + 7, v + 9, 4, 6, LAMP);
  wheel(l, u + 5, v + 10, 2);
  wheel(l, u + 18, v + 10, 2);
}

function dazzasUtes(lot: Lot): void {
  lawn(lot);
  tarmac(lot, 3, 3, 61, 61);
  const office: Block = { u0: 7, v0: 6, u1: 33, v1: 22, h: 15 };
  castShadow(lot, office);
  lot.layer(l => {
    walls(l, office, 0xf4e6c4, boards);
    flatRoof(l, office, RED.mid, 0x9b8f86);
    doorV(l, office.v1, 25, 31, 11, RED.mid);
    windowV(l, office.v1, 10, 21, 4, 11);
    windowU(l, office.u1, 10, 18, 5, 11);
  });
  lot.layer(l => {
    for (const u of [10, 30]) pole(l, u, 14, 15, 21, METAL.dark, true);
    nameBoard(l, 'DAZZAS', 6, 36, 14, 20, CLUB.gold, RED.dark);
  });
  // The better ones face the road. Every windscreen has a price on it.
  for (const [u, v, paint] of [[37, 9, 0x4a9ac4], [35, 27, 0xf0a03c], [7, 33, 0x68b85c], [30, 44, RED.mid]] as const) {
    lot.layer(l => ute(l, u, v, paint));
    lot.layer(l => {
      l.wallV(v + 9, u + 11, u + 17, 13, 17, 0xfff27a);
      l.line([u + 12, v + 9, 15], [u + 16, v + 9, 15], RED.dark);
    });
  }
  // Bunting from the office to the poles on the street corners.
  lot.layer(l => {
    for (const [u, v] of [[60, 5], [5, 60]] as const) pole(l, u, v, 0, 27, METAL.light, true);
  });
  const flags = [RED.mid, WHITE, CLUB.gold, 0x4a9ac4];
  const string = (from: readonly [number, number], to: readonly [number, number]) => {
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      const u = from[0] + (to[0] - from[0]) * t;
      const v = from[1] + (to[1] - from[1]) * t;
      const z = 27 - Math.sin(Math.PI * t) * 5;
      lot.iso.dot(u, v, z, OUTLINE);
      if (i % 2) for (let d = 1; d < 4; d++) lot.iso.dot(u, v, z - d, flags[((i - 1) / 2) % 4]!);
    }
  };
  string([60, 5], [33, 14]);
  string([5, 60], [9, 14]);
}

function wanderingDimSim(lot: Lot): void {
  lawn(lot);
  tarmac(lot, 0, 6, 64, 58);
  for (let u = 4; u < 56; u += 14) lot.iso.top(u, 53, u + 8, 55, 0, 0xe9e2c4);
  const body: Block = { u0: 7, v0: 16, u1: 45, v1: 36, h: 27 };
  castShadow(lot, body);
  const cream = 0xffedc4;
  const red = 0xd8473b;
  lot.layer(l => {
    // Cab in front of the kitchen box.
    l.box(45, 17, 57, 35, 3, 13, { top: mix(red, WHITE, 0.25), left: red, right: shade(red, 0.74) });
    l.box(45, 18, 53, 34, 13, 21, { top: red, left: 0x9fd0e4, right: 0x5d93b0 });
    l.wallU(57, 18, 21, 5, 8, LAMP);
    l.wallU(57, 31, 34, 5, 8, LAMP);
    l.box(body.u0, body.v0, body.u1, body.v1, 4, body.h, { top: 0x4f9a94, left: cream, right: 0xd1b98f });
    l.wallV(body.v1, body.u0, body.u1, 4, 9, red);
    l.wallV(body.v1, body.u0, body.u1, body.h - 2, body.h, red);
    // Lit kitchen through the serving hatch.
    l.wallV(body.v1, 12, 38, 11, 21, OUTLINE);
    l.wallV(body.v1, 13, 37, 12, 20, 0xffcf73, (u, z) => (z > 17 ? 0xfff0b4 : pmod(u, 7) < 3 && z < 15 ? 0xb86a3c : 0xf0ad55));
    l.box(11, body.v1, 39, body.v1 + 4, 10, 12, { top: 0xffe5af, left: WOOD.mid, right: WOOD.dark });
    for (const u of [15, 36, 51]) wheel(l, u, u > 45 ? 35 : body.v1, 4);
  });
  lot.layer(l => awning(l, 10, 40, body.v1, 25, red, 0xfff5dc));
  // A dim sim the size of a coach, steaming on the roof.
  lot.layer(l => prop(l, [
    '.....hhhh.......',
    '...hhLLLLhh.....',
    '..hLLdLLdLLh....',
    '.hLLdLLLdLLLh...',
    '.LLdLLLLLdLLd...',
    'LLLLLeLLeLLLLd..',
    'LLLLLeLLeLLLdd..',
    'LdLLLLmmLLLLdd..',
    '.dLLLLLLLLLdd...',
    '..ddLLLLLddd....',
    '....dddddd......',
  ], { h: 0xfff6dc, L: 0xf2d79a, d: 0xc99a58, e: OUTLINE, m: RED.dark }, 27, 27, body.h));
  for (const [u, v, n] of [[18, 27, 0], [35, 25, 1]] as const) {
    for (let i = 0; i < 9; i++) {
      const p = lot.iso.p(u, v, body.h + 13 + i);
      lot.buf.set(p.x + Math.round(Math.sin(i / 1.6 + n) * 1.5), p.y, WHITE, 0.75);
    }
  }
  // The sign it has parked under.
  lot.layer(l => {
    pole(l, 60, 46, 0, 17, METAL.mid, true);
    prop(l, ['.rrrrr.', 'rwwwrrr', 'rwwrrwr', 'rwrrwwr', 'rrrwwwr', '.rrrrr.'], { r: RED.mid, w: WHITE }, 60, 46, 15);
  });
}

function noLookPizza(lot: Lot): void {
  lawn(lot);
  slab(lot, 4, 4, 60, 60);
  const b: Block = { u0: 9, v0: 8, u1: 53, v1: 42, h: 23 };
  castShadow(lot, b);
  const green = 0x3b8a4e;
  lot.layer(l => {
    walls(l, b, 0xc56a4d, c => brick(c, mix(c, 0xf2c999, 0.33)));
    flatRoof(l, b, green, 0x8a7f78);
    windowV(l, b.v1, 12, 31, 5, 15, WHITE);
    glassDoorV(l, b.v1, 37, 47, 14, green);
    windowU(l, b.u1, 14, 24, 7, 16);
    // Oven flue.
    l.box(43, 12, 49, 18, b.h, b.h + 8, { top: 0x4b3a3a, left: 0xc56a4d, right: 0x8b4938 });
  });
  lot.layer(l => awning(l, 10, 50, b.v1, 20, RED.mid, WHITE));
  // A slice as big as the shop, standing on the parapet.
  lot.layer(l => {
    pole(l, 32, 32, b.h, b.h + 8, METAL.dark, true);
    prop(l, [
      '...cccccccccccccc....',
      '.ccCCCCCCCCCCCCCCcc..',
      'cCCCcccccccccccCCCCc.',
      'cccyyyyyyyyyyyyyyccc.',
      '.syyyyrrryyyyyyyys...',
      '..yyyrRrrryyygyyy....',
      '..syyrrrryyyyyyys....',
      '...yyyrryyyrrryy.....',
      '...syyyyyyrRrrrs.....',
      '....yygyyyrrrry......',
      '....syyyyyyrrys......',
      '.....yyyyyyyyy.......',
      '.....syyrryyys.......',
      '......yrRrryy........',
      '......syrryys........',
      '.......yyyyy.........',
      '.......sygys.........',
      '........yyy..........',
      '........sys..........',
      '.........y...........',
    ], { c: 0xb8713a, C: 0xe5a75c, y: 0xffd45e, s: 0xe3a53b, r: 0xc43a30, R: 0xec6c55, g: green }, 32, 32, b.h + 4);
  });
  // Delivery scooter with its hot box.
  lot.layer(l => {
    l.box(15, 52, 28, 55, 2, 5, { top: RED.light, left: RED.mid, right: RED.dark });
    l.box(14, 51, 20, 56, 6, 12, { top: 0xfff5dc, left: WHITE, right: 0xc8c1b4 });
    l.line([27, 54, 4], [25, 54, 12], METAL.dark);
    l.line([24, 52, 12], [24, 56, 12], OUTLINE);
    wheel(l, 17, 56, 2);
    wheel(l, 27, 56, 2);
  });
  lot.layer(l => planter(l, 52, 53, green));
}

function shedsFm(lot: Lot): void {
  lawn(lot);
  slab(lot, 6, 34, 46, 60, true);
  const b: Block = { u0: 8, v0: 10, u1: 40, v1: 44, h: 18 };
  castShadow(lot, b);
  const tin = 0x6fa3a0;
  lot.layer(l => {
    walls(l, b, tin, c => ribs(c, 4));
    gableV(l, b, 12, 0xa9b4b8, tin, roofRibs);
    doorV(l, b.v1, 29, 36, 13, 0xe2873a);
    windowV(l, b.v1, 11, 24, 5, 13);
    windowU(l, b.u1, 20, 32, 6, 13);
    nameBoard(l, 'FM', 17, 31, b.v1 + 1, 17, 0x2a2f4d, 0xffc94d);
    // The ON AIR lamp over the door.
    l.box(30, b.v1, 35, b.v1 + 2, 14, 16, { top: 0xff9a86, left: 0xff5a48, right: RED.dark });
  });
  // Lattice mast, taller than anything else in town.
  lot.layer(l => {
    const top = 54;
    for (let z = 0; z < top; z += 2) {
      const half = 6 * (1 - z / (top + 14));
      const c = Math.floor(z / 10) % 2 ? WHITE : RED.mid;
      for (const s of [-1, 1]) l.line([52 + s * half, 22 - s * half, z], [52 + s * half, 22 - s * half, z + 2], c);
    }
    for (let z = 2; z < top - 6; z += 8) {
      const a = 6 * (1 - z / (top + 14));
      const c = 6 * (1 - (z + 8) / (top + 14));
      l.line([52 - a, 22 + a, z], [52 + c, 22 - c, z + 8], METAL.light);
      l.line([52 + a, 22 - a, z], [52 - c, 22 + c, z + 8], METAL.mid);
    }
    pole(l, 52, 22, top - 1, top + 6, METAL.light);
    l.dot(52, 22, top + 6, 0xff5a48);
    l.dot(52, 22, top + 7, 0xffa291);
  });
  // Three rings, for three listeners.
  const tip = lot.iso.p(52, 22, 56);
  for (const r of [6, 10, 14]) {
    for (let a = -38; a <= 38; a += 3) {
      const t = (a * Math.PI) / 180;
      for (const s of [-1, 1]) lot.buf.set(tip.x + s * Math.cos(t) * r, tip.y + Math.sin(t) * r, 0xffd76a, 1.1 - r / 24);
    }
  }
  lot.layer(l => planter(l, 46, 52, 0xe2873a));
}

function crackinBacks(lot: Lot): void {
  lawn(lot);
  slab(lot, 22, 42, 40, 64);
  const b: Block = { u0: 9, v0: 9, u1: 51, v1: 41, h: 19 };
  castShadow(lot, b);
  const mint = 0x9fd9cf;
  lot.layer(l => {
    walls(l, b, 0xf4f0e2, boards);
    hipRoof(l, b, 14, 0x3f8f8a);
    doorV(l, b.v1, 27, 35, 14, 0x2f7f86);
    windowV(l, b.v1, 12, 22, 6, 14, mint);
    windowV(l, b.v1, 39, 48, 6, 14, mint);
    windowU(l, b.u1, 14, 23, 6, 14, mint);
    windowU(l, b.u1, 28, 37, 6, 14, mint);
  });
  // The sign: one spine, slightly out.
  lot.layer(l => {
    for (const u of [42, 58]) pole(l, u, 55, 0, 12, WOOD.dark, true);
    l.box(39, 53, 61, 55, 9, 33, { top: mint, left: 0x2f7f86, right: 0x1f565c });
    l.wallV(55, 40, 60, 10, 32, 0xfdfaf0);
    decalV(l, [
      '..bbbb..', '...bb...', '.bbbbbb.', '...bb...', '..bbbbbb', '....rr..', 'y.rrrrrr', '....rr..',
      '..bbbbbb', '...bb...', '.bbbbbb.', '...bb...', '..bbbb..', '...bb...', '..bbbb..',
    ], { b: 0x3f8f9a, r: RED.mid, y: CLUB.gold }, 46, 55, 28);
    for (const [z, u] of [[24, 44], [21, 43], [18, 44]] as const) l.dot(u, 55, z, RED.light);
  });
  // A treatment table out the front, for walk-ins. And crawl-ins.
  lot.layer(l => {
    l.box(7, 49, 23, 56, 6, 9, { top: 0xbdeae2, left: 0x3f9f98, right: 0x2a6f6e });
    l.top(8, 50, 12, 55, 9, WHITE);
    for (const [u, v] of [[8, 56], [22, 56], [22, 50]] as const) pole(l, u, v, 0, 6, METAL.dark, true);
  });
  lot.layer(l => planter(l, 55, 46, 0x2f7f86));
}

function dunksAndDuds(lot: Lot): void {
  lawn(lot);
  slab(lot, 4, 4, 60, 60);
  const b: Block = { u0: 8, v0: 8, u1: 54, v1: 46, h: 22 };
  castShadow(lot, b);
  const blue = 0x3567b5;
  lot.layer(l => {
    walls(l, b, 0xe9edf2, plaster);
    flatRoof(l, b, blue, 0x99a3b3);
    l.wallV(b.v1, b.u0, b.u1, 14, 22, blue);
    l.wallU(b.u1, b.v0, b.v1, 14, 22, shade(blue, 0.72));
    wallText(l, 'STUDS', b.u0, b.u1, b.v1, 20, WHITE);
    glassDoorV(l, b.v1, 26, 36, 12, blue);
    for (const [u0, u1] of [[10, 23], [39, 52]] as const) {
      l.wallV(b.v1, u0, u1, 2, 13, OUTLINE);
      l.wallV(b.v1, u0 + 1, u1 - 1, 3, 12, 0xffe9b0);
    }
    // A jersey in one window, a ball in the other.
    decalV(l, ['oo.oo', 'ooooo', 'owwwo', '.ooo.', '.www.', '.ooo.', '.ooo.'], { o: 0xef7f33, w: WHITE }, 14, b.v1, 11);
    decalV(l, ICON.ball, iconPal(0xe07a24, 0x5a2a14), 42, b.v1, 10);
    windowU(l, b.u1, 16, 38, 3, 12, blue);
  });
  // One enormous boot on the roof. The other is on order.
  lot.layer(l => prop(l, [
    '...........wwwwww.......',
    '..........oooooooo......',
    '..........oOoooood......',
    '..........oOoooood......',
    '.........ooOoooood......',
    '........owoooooood......',
    '......ooowooooooodd.....',
    '....oooowooooooooodd....',
    '..oooOOwoooooooooooddd..',
    '.oOOOOooooowwooooooodddd',
    'oOOoooooowwoooowwooooddd',
    'oooooowwoooowwoooooooddd',
    'wwwwwwwwwwwwwwwwwwwwwwww',
    '.kkkkkkkkkkkkkkkkkkkkkk.',
    '..kk...kk......kk...kk..',
    '..kk...kk......kk...kk..',
  ], { o: 0xef7f33, O: 0xffb46b, d: 0xb5521f, w: WHITE, k: 0x2b3150 }, 31, 27, b.h));
  lot.layer(l => {
    l.box(43, 51, 53, 57, 0, 5, { top: 0xffd67a, left: WOOD.light, right: WOOD.dark });
    for (const u of [45, 49]) l.box(u, 52, u + 3, 56, 5, 7, { top: WHITE, left: RED.light, right: RED.dark });
  });
  lot.layer(l => planter(l, 14, 54, blue));
}

function boltsAndAll(lot: Lot): void {
  lawn(lot);
  slab(lot, 3, 3, 61, 61, true);
  const b: Block = { u0: 7, v0: 6, u1: 57, v1: 40, h: 25 };
  castShadow(lot, b);
  const green = 0x2f7d55;
  lot.layer(l => {
    walls(l, b, green, c => ribs(c, 4));
    gableU(l, b, 9, 0xb7c1c4, green, roofRibs);
    // Open roller door with shelves inside.
    l.wallV(b.v1, 12, 33, 0, 17, WHITE);
    l.wallV(b.v1, 13, 32, 0, 16, 0x2c2c38, (u, z) => {
      if (z > 13) return pmod(z, 2) < 1 ? METAL.mid : METAL.light;
      if (pmod(z, 5) < 1) return WOOD.light;
      return pmod(u, 4) < 2.4 && pmod(z, 5) < 3.6 ? [RED.mid, CLUB.gold, 0x5aa0c8][Math.floor(u / 4 + z / 5) % 3]! : 0x2c2c38;
    });
    doorV(l, b.v1, 40, 47, 13, 0xef7f33);
    windowU(l, b.u1, 14, 30, 8, 17);
  });
  lot.layer(l => {
    nameBoard(l, 'TOOLS', 10, 40, b.v1 + 2, 18, 0xef7f33, WHITE);
  });
  // The bolt. It came with a nut and nobody knows where that went.
  lot.layer(l => prop(l, [
    '..hhhhhhhhhh..',
    '.hHHHHhhhhddd.',
    'hHHHHhhhhhdddd',
    'hhhhhhhhhhdddd',
    'hhhhhhhhhhdddd',
    '.hhhhhhhhhddd.',
    '....HHhhdd....',
    '....HHhhdd....',
    '....ddkkkk....',
    '....HHhhdd....',
    '....ddkkkk....',
    '....HHhhdd....',
    '....ddkkkk....',
    '....HHhhdd....',
    '....ddkkkk....',
    '....HHhhdd....',
    '.....hhdd.....',
  ], { H: 0xf1f5f7, h: 0xbcc8d1, d: 0x7c8b98, k: 0x5b6875 }, 45, 26, b.h + 2));
  // Timber on the rack, bags of concrete and a wheelbarrow of offcuts.
  lot.layer(l => {
    for (let i = 0; i < 3; i++) {
      l.box(8, 49 + i, 30, 57 - i, i * 3, i * 3 + 3, { top: 0xe5b878, left: 0xc9904f, right: WOOD.dark },
        { left: u => (pmod(u, 11) < 1 ? WOOD.dark : 0xc9904f), top: (_u, v) => (pmod(v, 3) < 1 ? WOOD.light : 0xe5b878) });
    }
  });
  lot.layer(l => {
    for (const [u, z] of [[42, 0], [50, 0], [46, 4]] as const) {
      l.box(u, 49, u + 7, 56, z, z + 4, { top: 0xf4efe0, left: 0xd9d0bb, right: 0xa79d88 });
      l.wallV(56, u + 2, u + 5, z + 1, z + 3, green);
    }
  });
}

function worm(l: IsoPainter, u: number, v: number, z: number, flip = false): void {
  const rows = ['.ppP..', 'pppPP.', 'pe.pP.', '...pP.', '..bbb.', '..pP..', '..pP..'];
  prop(l, flip ? rows.map(row => [...row].reverse().join('')) : rows, { p: 0xe88a8f, P: 0xc4626d, b: 0xf7b9b2, e: OUTLINE }, u, v, z);
}

function bigRegs(lot: Lot): void {
  lawn(lot);
  const { iso, U, V } = lot;
  // Turned earth, wetter down the rows.
  iso.top(3, 28, U - 3, V - 3, 0, 0x7b5334, (_u, v, x, y) =>
    pmod(v, 5) < 2 ? 0x634128 : noise2(x, y, 41) < 0.16 ? 0x96693f : 0x7b5334);
  const b: Block = { u0: 6, v0: 5, u1: 32, v1: 25, h: 17 };
  castShadow(lot, b);
  lot.layer(l => {
    walls(l, b, 0xb8483a, boards);
    gableU(l, b, 10, 0x7f8b90, 0xb8483a, roofRibs);
    l.wallV(b.v1, 11, 23, 0, 13, WHITE);
    l.wallV(b.v1, 12, 22, 0, 12, 0x8d3329);
    l.line([12, b.v1, 0], [22, b.v1, 12], WHITE);
    l.line([22, b.v1, 0], [12, b.v1, 12], WHITE);
    windowU(l, b.u1, 9, 18, 6, 13);
  });
  // Compost bays with the staff looking out.
  for (const [u, v] of [[8, 33], [34, 33], [8, 48], [34, 48]] as const) {
    lot.layer(l => l.box(u, v, u + 20, v + 10, 0, 6, { top: 0x4c3323, left: WOOD.light, right: WOOD.dark }, {
      top: (_a, _b, x, y) => (noise2(x, y, 77) < 0.2 ? LEAF.mid : noise2(x, y, 78) < 0.2 ? 0x7a5136 : 0x4c3323),
      left: (_a, z) => (pmod(z, 3) < 1 ? WOOD.dark : WOOD.light),
    }));
    lot.layer(l => worm(l, u + 6, v + 5, 5, u > 20));
    lot.layer(l => worm(l, u + 15, v + 5, 5, u < 20));
  }
  // Reg's star employee, up on the sign.
  lot.layer(l => {
    for (const u of [40, 58]) pole(l, u, 18, 0, 16, WOOD.dark, true);
    l.box(36, 15, 62, 18, 13, 30, { top: 0xfff0bd, left: 0x8a3d2f, right: 0x5e2a24 });
    l.wallV(18, 37, 61, 14, 29, 0xffe08a);
    decalV(l, [
      '..ppp......ppp....',
      '.pPPPp....pPPPp...',
      'pPP.PPp..pPP.PPp..',
      'pP...PbbbbP...Ppe.',
      'P.....PbbP.....ppp',
      '................PP',
    ], { p: 0xe88a8f, P: 0xc4566a, b: 0xf7b9b2, e: OUTLINE }, 40, 18, 25);
  });
}

const LOTS: Record<SponsorId, (lot: Lot) => void> = {
  dazzasUtes, wanderingDimSim, noLookPizza, shedsFm, crackinBacks, dunksAndDuds, boltsAndAll, bigRegs,
};

export function sponsorArt(id: SponsorId): PixelBuffer {
  const lot = makeLot(2, 2);
  LOTS[id](lot);
  return finish(lot, 2, 2).buf;
}
