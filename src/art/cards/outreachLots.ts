// One scene for each outreach day, on the same lots and with the same people as the grounds.
import type { OutreachDayId } from '../../data/outreach';
import { castShadow, finish, lawn, makeLot, planter, pole, prop, slab, type Lot } from '../grounds/facilities';
import { CHAR_FOOT_Y, CHAR_H, CHAR_W, facesCamera, figureFrame, type CharDir, type FigureFrame } from '../grounds/figure';
import { pmod, type IsoPainter } from '../grounds/iso3d';
import { CLUB, METAL, OUTLINE, RED, WHITE, WOOD } from '../grounds/palette';
import { flatRoof, glassDoorV, hipRoof, plaster, walls, windowU, windowV, type Block } from '../grounds/parts';
import { personHead, personLook, type PersonKind, type PersonLook } from '../grounds/people';
import type { Kit } from '../match/kit';
import { drawBall } from '../match/props';
import { mix, PixelBuffer, shade } from '../pixel';
import { nameBoard, tarmac } from './sponsorLots';

interface Pose { dir?: CharDir; frame?: FigureFrame }

function stand(lot: Lot, figure: PixelBuffer, u: number, v: number, z = 0): void {
  const p = lot.iso.p(u, v, z);
  lot.buf.blit(figure, Math.round(p.x) - CHAR_W / 2, Math.round(p.y) - CHAR_FOOT_Y - (figure.h - CHAR_H));
}

function figure(look: PersonLook, { dir = 'e', frame = null }: Pose): PixelBuffer {
  return figureFrame(look, dir, frame, personHead(look, facesCamera(dir), false));
}

function person(lot: Lot, kit: Kit, role: PersonKind, key: string, u: number, v: number, pose: Pose = {}, z = 0): void {
  stand(lot, figure(personLook(role, key, kit), pose), u, v, z);
}

/** An under-9: the same head, on a body with the middle taken out. */
function kid(lot: Lot, kit: Kit, key: string, u: number, v: number, pose: Pose = {}): void {
  const look = personLook('player', key, kit);
  const { facialHair: _shaved, ...face } = look.player!;
  const tall = figure({ ...look, player: { ...face, head: key.length % 2 ? 'ponytail' : 'short', beard: false } }, pose);
  // Two torso rows and three leg rows of the 16x32 body, so the whole head stays.
  const cut = [19, 20, 23, 24, 25];
  const small = new PixelBuffer(CHAR_W, CHAR_H - cut.length);
  let row = 0;
  for (let y = 0; y < CHAR_H; y++) {
    if (cut.includes(y)) continue;
    small.data.set(tall.data.subarray(y * CHAR_W * 4, (y + 1) * CHAR_W * 4), row++ * CHAR_W * 4);
  }
  stand(lot, small, u, v);
}

/** Silver hair in a bun, a cardigan and a good coat. */
function nan(lot: Lot, kit: Kit, key: string, coat: number, u: number, v: number, z = 0): void {
  const look: PersonLook = {
    ...personLook('fan', key, kit), supporter: 'scarf', hair: 0xe4e3ea,
    shirt: coat, shirtShade: shade(coat, 0.76), trim: kit.jersey, legs: shade(coat, 0.8), legsShade: shade(coat, 0.6),
  };
  const body = figure(look, {});
  body.sprite(['.hh.', 'hHHh', '.hh.'], { h: 0xc4c4d0, H: 0xf4f3f6 }, 2, 0);
  stand(lot, body, u, v, z);
}

function table(l: IsoPainter, u0: number, v0: number, u1: number, v1: number, cloth: number): void {
  for (const [u, v] of [[u0 + 1, v1 - 1], [u1 - 1, v1 - 1], [u1 - 1, v0 + 1]] as const) pole(l, u, v, 0, 7, METAL.dark);
  l.box(u0, v0, u1, v1, 5, 9, { top: mix(cloth, WHITE, 0.35), left: cloth, right: shade(cloth, 0.72) });
}

function chaosHour(lot: Lot, kit: Kit): void {
  const { iso, U, V } = lot;
  lawn(lot);
  for (const v of [6, V - 6]) iso.top(5, v - 1, U - 5, v + 1, 0, WHITE);
  for (const u of [6, U - 6]) iso.top(u - 1, 5, u + 1, V - 5, 0, WHITE);
  // Kid-sized posts.
  lot.layer(l => {
    for (const v of [25, 39]) pole(l, 7, v, 0, 27, WHITE, true);
    l.line([7, 25, 11], [7, 39, 11], WHITE);
  });
  const cone = ['.o.', '.w.', 'ooo', 'OOO'];
  for (const [u, v] of [[14, 57], [57, 13], [30, 8]] as const) {
    lot.layer(l => prop(l, cone, { o: 0xff8a1f, O: 0xd9620f, w: WHITE }, u, v));
  }
  person(lot, kit, 'coach', 'chaos-coach', 23, 14, { frame: 'work' });
  // Nobody is holding their position, and one has found something better.
  kid(lot, kit, 'a1', 45, 12, { frame: 0 });
  kid(lot, kit, 'kelpie', 13, 38, { frame: 2, dir: 's' });
  kid(lot, kit, 'c3', 32, 26, { frame: 0 });
  kid(lot, kit, 'dd4', 44, 29, { frame: 2 });
  kid(lot, kit, 'e5', 32, 41, { frame: 'work' });
  kid(lot, kit, 'ff6', 57, 25, { frame: 'work' });
  kid(lot, kit, 'g7', 19, 55, { frame: 1, dir: 's' });
  kid(lot, kit, 'hh8', 43, 50, { frame: 0 });
  const ball = iso.p(57, 45, 12);
  lot.buf.blit(drawBall(), Math.round(ball.x) - 7, Math.round(ball.y) - 5);
}

function sausageSizzle(lot: Lot, kit: Kit): void {
  lawn(lot);
  slab(lot, 4, 4, 46, 48);
  castShadow(lot, { u0: 7, v0: 6, u1: 37, v1: 24, h: 20 });
  lot.layer(l => {
    for (const [u, v] of [[7, 6], [37, 6], [7, 24]] as const) pole(l, u, v, 0, 21, METAL.light, true);
    table(l, 11, 12, 33, 18, kit.trim);
    pole(l, 37, 24, 0, 21, METAL.light, true);
    hipRoof(l, { u0: 5, v0: 4, u1: 39, v1: 26, h: 21 }, 9, kit.jersey, c => (u, v, z) =>
      z < 23 ? kit.trim : pmod(Math.floor((u + v) / 7), 2) ? c : mix(c, WHITE, 0.16), 0);
  });
  // The barbecue stands out in the open, with a prop on the tongs.
  person(lot, kit, 'groundskeeper', 'sizzle-cook', 15, 34);
  person(lot, kit, 'player', 'sizzle-prop', 31, 32, { frame: 'work' });
  lot.layer(l => {
    for (const u of [11, 37]) pole(l, u, 47, 0, 6, METAL.dark, true);
    l.box(9, 38, 39, 48, 5, 12, { top: 0x2f3039, left: 0xc9d0d6, right: 0x7f8992 });
    for (const u of [13, 20, 27, 34]) l.wallV(48, u, u + 2, 7, 9, RED.mid);
    for (let u = 11; u < 37; u += 5) {
      for (const v of [40, 44]) {
        l.top(u, v, u + 3, v + 2, 12, 0xa8482a);
        l.line([u, v, 13], [u + 3, v, 13], 0xe58e4e);
      }
    }
  });
  for (const [phase, u] of [[0, 17], [2, 27]] as const) {
    for (let i = 0; i < 15; i++) {
      const p = lot.iso.p(u, 42, 14 + i);
      lot.buf.set(p.x + Math.sin(i / 2 + phase) * 1.8, p.y, WHITE, 0.55 - i / 40);
    }
  }
  // Bread and sauce. Onions go underneath, by order of somebody.
  lot.layer(l => {
    table(l, 8, 53, 29, 61, WHITE);
    l.box(10, 55, 17, 59, 9, 12, { top: 0xffe7b8, left: 0xe0a45c, right: 0xa8703a });
    l.box(20, 56, 22, 58, 9, 15, { top: WHITE, left: RED.mid, right: RED.dark });
    l.box(24, 56, 26, 58, 9, 15, { top: WHITE, left: CLUB.gold, right: CLUB.goldDark });
  });
  person(lot, kit, 'fan', 'queue-1', 51, 36, { dir: 'w' });
  person(lot, kit, 'fan', 'queue-4', 57, 25, { dir: 'w' });
  kid(lot, kit, 'snag', 47, 54, { frame: 'work' });
}

function autographs(lot: Lot, kit: Kit): void {
  lawn(lot);
  tarmac(lot, 2, 2, 62, 62);
  const shop: Block = { u0: 5, v0: 5, u1: 27, v1: 31, h: 17 };
  castShadow(lot, shop);
  const teal = 0x2f8f9b;
  lot.layer(l => {
    walls(l, shop, 0xf3efe2, plaster);
    flatRoof(l, shop, teal, 0x9aa3a8);
    glassDoorV(l, shop.v1, 8, 17, 13, teal);
    windowV(l, shop.v1, 19, 26, 5, 13);
    windowU(l, shop.u1, 9, 28, 5, 13);
  });
  // Bowsers under a lit canopy.
  for (const v of [13, 28]) {
    lot.layer(l => {
      l.box(41, v - 3, 47, v + 3, 0, 14, { top: WHITE, left: RED.mid, right: RED.dark });
      l.wallV(v + 3, 42, 46, 8, 12, 0xcdf0d6);
      l.line([47, v, 10], [48, v + 2, 4], OUTLINE);
    });
  }
  lot.layer(l => {
    for (const [u, v] of [[44, 7], [44, 34]] as const) pole(l, u, v, 0, 30, METAL.light, true);
    l.box(31, 4, 58, 38, 30, 36, { top: 0xeef2f3, left: teal, right: shade(teal, 0.7) }, {
      left: (_u, z) => (z < 32 ? CLUB.gold : teal), right: (_v, z) => (z < 32 ? CLUB.goldDark : shade(teal, 0.7)),
    });
    nameBoard(l, 'SERVO', 33, 57, 38, 31, RED.mid, WHITE);
  });
  // Two players, one pen.
  person(lot, kit, 'player', 'signing-1', 16, 42);
  person(lot, kit, 'player', 'signing-2', 27, 42, { frame: 'work' });
  lot.layer(l => {
    table(l, 10, 46, 34, 54, kit.jersey);
    l.wallV(54, 10, 34, 5, 6, kit.trim);
    for (const u of [13, 20, 27]) l.top(u, 48, u + 5, 52, 9, WHITE);
    l.line([21, 49, 9], [24, 51, 9], 0x2b4d9b);
  });
  person(lot, kit, 'fan', 'autograph-2', 44, 46, { dir: 'w' });
  kid(lot, kit, 'pen', 39, 58, { dir: 'w' });
  person(lot, kit, 'fan', 'autograph-7', 56, 49, { dir: 'w' });
}

function nanDay(lot: Lot, kit: Kit): void {
  lawn(lot);
  slab(lot, 3, 3, 61, 45, true);
  castShadow(lot, { u0: 6, v0: 6, u1: 56, v1: 40, h: 22 });
  // Three rows of the stand, with rugs over the cold seats.
  lot.layer(l => {
    for (let i = 2; i >= 0; i--) {
      const front = 40 - i * 11;
      l.box(6, front - 11, 56, front, 0, 5 + i * 7, { top: 0xd3d5d2, left: 0xb0b5b7, right: 0x858c92 });
      for (let u = 8; u < 54; u += 8) l.top(u, front - 9, u + 6, front - 3, 6 + i * 7, pmod(u / 8 + i, 2) ? kit.jersey : kit.trim);
    }
  });
  nan(lot, kit, 'nan-1', 0x9b6fb0, 18, 15, 19);
  person(lot, kit, 'fan', 'grandkid-1', 41, 15, {}, 19);
  nan(lot, kit, 'nan-3', 0xc4607a, 13, 26, 12);
  person(lot, kit, 'player', 'nan-favourite', 29, 26, { frame: 'work' }, 12);
  nan(lot, kit, 'nan-5', 0x4f8f8a, 48, 26, 12);
  nan(lot, kit, 'nan-7', 0x5a78b4, 22, 37, 5);
  nan(lot, kit, 'nan-2', 0xd98a6a, 40, 37, 5);
  // Tea, and a sponge nobody is allowed to touch yet.
  lot.layer(l => {
    table(l, 12, 47, 42, 57, 0xf7c9cf);
    prop(l, ['..kk....', '.bbbb.b.', 'BBbbbbb.', '.Bbbb...', '..bb....'], { b: 0x6ea3d8, B: 0xa7cdf0, k: CLUB.gold }, 18, 51, 9);
    l.box(26, 49, 35, 55, 9, 14, { top: 0xfffaf0, left: 0xf4c07a, right: 0xb5783f }, {
      left: (_u, z) => (z > 11 && z < 12.6 ? RED.mid : 0xf4c07a),
    });
    for (const u of [28, 31]) l.dot(u, 52, 15, RED.mid);
    l.box(38, 50, 41, 53, 9, 12, { top: 0x8a5a34, left: WHITE, right: 0xc9c5ba });
  });
  nan(lot, kit, 'nan-9', 0xd9973f, 52, 53);
  lot.layer(l => planter(l, 6, 54, kit.jersey));
}

function karaoke(lot: Lot, kit: Kit): void {
  lawn(lot);
  slab(lot, 3, 3, 61, 61, true);
  castShadow(lot, { u0: 7, v0: 7, u1: 57, v1: 38, h: 30 });
  // Stage, velvet and a row of hot lights.
  lot.layer(l => {
    l.box(7, 7, 57, 38, 0, 8, { top: 0xc78d55, left: WOOD.mid, right: WOOD.dark }, {
      top: (_u, v) => (pmod(v, 5) < 1 ? WOOD.light : 0xc78d55),
      left: u => (pmod(u, 10) < 1 ? WOOD.dark : WOOD.mid),
    });
    l.wallV(9, 8, 56, 8, 36, 0x8b2546, u => [0x8b2546, 0xa93556, 0x741c3b][Math.floor(pmod(u, 6) / 2)]!);
    l.wallU(56, 9, 11, 8, 36, 0x5a1530);
    l.wallV(9, 8, 56, 33, 36, 0x6d1a38, u => (pmod(u, 8) < 1 ? CLUB.gold : 0x6d1a38));
    nameBoard(l, 'SONG NIGHT', 10, 54, 11, 22, 0x2a2350, 0xffd76a);
    for (let u = 10; u < 56; u += 5) l.dot(u, 38, 6, 0xffe48a);
  });
  for (const u of [11, 52]) {
    lot.layer(l => {
      l.box(u - 3, 13, u + 4, 20, 8, 26, { top: 0x4b4b5a, left: 0x31313d, right: 0x202029 }, {
        left: (a, z) => {
          const d = Math.min(Math.hypot(a - u - 0.5, z - 13), Math.hypot(a - u - 0.5, z - 21) + 0.8);
          return d < 1.1 ? 0xb9bcc8 : d < 2.9 ? 0x676a78 : 0x31313d;
        },
      });
    });
  }
  // The front row is louder than the mic.
  person(lot, kit, 'player', 'song-lead', 25, 25, { frame: 'work' }, 8);
  person(lot, kit, 'player', 'song-second', 37, 23, { frame: 'work' }, 8);
  person(lot, kit, 'coach', 'song-coach', 46, 29, {}, 8);
  lot.layer(l => {
    pole(l, 28, 31, 8, 23, METAL.light, true);
    prop(l, ['.kk.', 'kKkk', '.kk.'], { k: 0x2b2b36, K: 0x9ca0ae }, 28, 31, 22);
  });
  const note = ['..nnnn', '..n..n', '..n..n', 'nnn.nn', 'nn.nnn'];
  for (const [u, v, z, n] of [[13, 40, 38, 0xffd76a], [59, 12, 32, 0x8fe0f0], [60, 32, 28, 0xff9ec0]] as const) {
    lot.layer(l => prop(l, note, { n }, u, v, z));
  }
  person(lot, kit, 'fan', 'chorus-1', 14, 53, { dir: 'n', frame: 'work' });
  person(lot, kit, 'fan', 'chorus-4', 30, 54, { dir: 'w', frame: 'work' });
  person(lot, kit, 'fan', 'chorus-6', 46, 52, { dir: 'n', frame: 'work' });
}

const DAYS: Record<OutreachDayId, (lot: Lot, kit: Kit) => void> = { chaosHour, sausageSizzle, autographs, nanDay, karaoke };

export function outreachArt(id: OutreachDayId, kit: Kit): PixelBuffer {
  const lot = makeLot(2, 2);
  DAYS[id](lot, kit);
  return finish(lot, 2, 2).buf;
}
