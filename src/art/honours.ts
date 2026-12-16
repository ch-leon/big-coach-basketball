import { PixelBuffer, mix } from './pixel';
import { OUTLINE, type Kit } from './match/kit';
import { drawHead } from './prototype/head';
import type { Appearance } from './prototype/player';

export type HonourArt = 'shield' | 'lid' | 'pennant' | 'cup' | 'series';

const metal = {
  shadow: 0x35415b, seam: 0x5f778f, mid: 0x8da9b8, light: 0xc6e3df, shine: 0xfff9e8,
};
const gold = {
  shadow: 0x69374a, seam: 0xa75943, mid: 0xd98f4d, light: 0xffcb6e, shine: 0xffefd1,
};
const cloth = 0x923e59;
const fabricShadow = 0x552943;
const fabricLight = 0xb75162;
const dark = 0x27283f;

type Point = readonly [x: number, y: number];
function poly(buf: PixelBuffer, color: number, points: readonly Point[]): void {
  buf.fillPoly(points.map(([x, y]) => ({ x, y })), color);
}

function cross(buf: PixelBuffer, x: number, y: number, color: number): void {
  buf.line(x - 2, y, x + 2, y, color);
  buf.line(x, y - 2, x, y + 2, color);
}

function shield(b: PixelBuffer): void {
  // Timber bevel, hammered plate and an enamel rugby ball.
  poly(b, gold.shadow, [[4,5],[10,5],[16,2],[22,5],[28,5],[29,17],[27,23],[23,28],[16,32],[9,28],[5,23],[3,17]]);
  poly(b, gold.light, [[5,6],[11,6],[16,3],[22,6],[27,6],[28,16],[25,24],[21,28],[16,31],[10,27],[6,23],[4,17]]);
  poly(b, gold.mid, [[6,8],[12,7],[16,5],[22,7],[26,8],[27,17],[24,24],[21,27],[16,30],[10,26],[7,22],[5,16]]);
  poly(b, gold.shadow, [[7,9],[14,8],[16,6],[20,8],[25,9],[26,17],[23,23],[19,27],[16,28],[11,25],[8,21],[6,16]]);
  poly(b, dark, [[8,10],[13,10],[16,8],[19,10],[24,10],[24,18],[22,23],[16,27],[10,23],[8,19]]);
  poly(b, metal.seam, [[10,11],[14,11],[16,9],[19,11],[22,11],[23,18],[20,23],[16,25],[11,22],[9,17]]);
  poly(b, metal.mid, [[10,12],[14,12],[16,10],[18,12],[21,12],[21,17],[19,22],[15,24],[11,21],[10,17]]);
  b.line(10, 12, 10, 16, metal.light);
  b.line(15, 11, 16, 10, metal.shine);
  b.sprite([
    '.....jjj', '...jjllj', '..jllmmj', '.jlmmij.', 'jmmimj..', 'jmiij...', 'jjjj....',
  ], { j: dark, l: metal.shine, i: metal.seam, m: metal.light }, 12, 14);
  for (const [x, y] of [[6, 10], [25, 10], [16, 26]] as const) b.set(x, y, gold.shine);
}

function trophy(b: PixelBuffer, lid: boolean): void {
  const c = lid ? metal : gold;
  // Handles are open so the silhouette reads against both the pitch and dark panels.
  for (const x of [3, 21]) {
    b.fillRect(x + 1, 8, 6, 2, c.light);
    b.fillRect(x, 10, 2, 5, c.mid);
    b.fillRect(x + 6, 10, 2, 5, c.seam);
    b.fillRect(x + 1, 14, 6, 2, c.mid);
  }
  poly(b, c.shadow, [[7,8],[25,8],[24,16],[21,20],[18,21],[18,25],[14,25],[14,21],[11,20],[8,16]]);
  poly(b, c.mid, [[8,9],[24,9],[23,15],[21,18],[18,20],[16,22],[16,25],[14,25],[14,21],[11,19],[9,15]]);
  poly(b, c.light, [[9,10],[21,10],[20,16],[17,19],[13,18],[11,16]]);
  b.fillRect(9, 9, 13, 2, c.light);
  b.fillRect(10, 10, 3, 1, c.shine);
  b.line(11, 12, 12, 16, c.shine);
  b.line(22, 12, 21, 16, c.seam);
  if (lid) {
    b.fillRect(14, 2, 4, 3, c.light);
    b.fillRect(15, 2, 2, 1, c.shine);
    poly(b, c.mid, [[8,7],[11,5],[14,4],[18,4],[21,5],[24,7],[25,8],[7,8]]);
    b.line(9, 6, 14, 5, c.light);
    b.fillRect(6, 7, 20, 2, c.light);
    b.fillRect(8, 7, 8, 1, c.shine);
  } else {
    b.fillRect(7, 7, 18, 2, c.mid);
    b.fillRect(8, 7, 13, 1, c.shine);
    cross(b, 16, 14, c.shine);
  }
  b.fillRect(11, 24, 10, 2, c.mid);
  b.fillRect(11, 24, 6, 1, c.shine);
  b.fillRect(8, 26, 16, 4, dark);
  b.fillRect(9, 26, 14, 1, c.seam);
  b.fillRect(12, 27, 8, 2, gold.mid);
  b.fillRect(13, 27, 5, 1, gold.shine);
}

function banner(b: PixelBuffer, split: boolean): void {
  b.fillRect(3, 5, 26, 2, gold.mid);
  b.fillRect(4, 5, 23, 1, gold.light);
  b.fillRect(3, 4, 2, 4, gold.light);
  b.fillRect(27, 4, 2, 4, gold.light);
  poly(b, gold.shadow, [[6,7],[26,7],[26,30],...(split ? [[16,25]] as const : [[16,32]] as const),[6,30]]);
  poly(b, gold.light, [[7,7],[25,7],[25,28],...(split ? [[16,23]] as const : [[16,31]] as const),[7,28]]);
  poly(b, cloth, [[8,7],[24,7],[24,26],...(split ? [[16,22]] as const : [[16,29]] as const),[8,26]]);
  b.fillRect(8, 8, 16, 2, fabricShadow);
  b.fillRect(9, 10, 2, 14, fabricLight);
  b.fillRect(22, 10, 2, 14, fabricShadow);
  if (split) {
    cross(b, 16, 14, gold.shine);
    cross(b, 12, 19, gold.light);
    cross(b, 20, 19, gold.light);
  } else {
    poly(b, gold.mid, [[12,12],[20,12],[20,15],[18,17],[17,17],[17,19],[20,20],[20,21],[12,21],[12,20],[15,19],[15,17],[13,16],[12,14]]);
    b.fillRect(13, 12, 6, 1, gold.shine);
    b.line(13, 14, 14, 15, gold.light);
  }
}

/** Upright artwork with a shared 32 × 34 mount for the honours and reward cards. */
export function drawHonour(kind: HonourArt): PixelBuffer {
  const b = new PixelBuffer(32, 34);
  switch (kind) {
    case 'shield': shield(b); break;
    case 'lid': trophy(b, true); break;
    case 'cup': trophy(b, false); break;
    case 'pennant': banner(b, false); break;
    case 'series': banner(b, true); break;
  }
  b.outline(OUTLINE);
  return b;
}

/** Match face over a compact, front-facing kit. The raised fist leaves the award clear. */
export function drawHonoursCaptain(look: Appearance, kit: Kit, fistUp: boolean): PixelBuffer {
  const b = new PixelBuffer(38, 42);
  const darkSkin = mix(look.skin, OUTLINE, .31);
  const skinLight = mix(look.skin, 0xffe8bb, .25);
  const stock = look.build === 'stocky' ? 2 : 0;
  const headY = 3 - look.stature;
  const left = 12 - stock;
  const right = 26 + stock;
  const neck = 19 - look.stature;
  const hip = 30 - Math.floor(look.stature / 2);
  poly(b, kit.shortsShade, [[left,hip-3],[right,hip-3],[right-1,hip+3],[21,hip+3],[20,hip],[18,hip],[17,hip+3],[left+1,hip+3]]);
  b.fillRect(left + 2, hip + 2, 4 + stock, 37 - hip, kit.sock);
  b.fillRect(right - 6 - stock, hip + 2, 4 + stock, 37 - hip, kit.sock);
  b.fillRect(left + 2, hip + 2, 4 + stock, 2, darkSkin);
  b.fillRect(right - 6 - stock, hip + 2, 4 + stock, 2, look.skin);
  b.fillRect(left + 2, 35, 4 + stock, 1, kit.sockHoop);
  b.fillRect(right - 6 - stock, 35, 4 + stock, 1, kit.sockHoop);
  b.fillRect(left, 37, 6 + stock, 3, look.boots);
  b.fillRect(right - 6 - stock, 37, 7 + stock, 3, look.boots);
  b.fillRect(left, 39, 6 + stock, 1, OUTLINE);
  b.fillRect(right - 6 - stock, 39, 7 + stock, 1, OUTLINE);
  // Keep the far hand on the waist; the near hand pumps as the award rises.
  poly(b, darkSkin, [[left,neck+1],[left-4,neck+5],[left-4,neck+8],[left+1,neck+10],[left+4,neck+8],[left,neck+6],[left+2,neck+4]]);
  if (fistUp) {
    poly(b, darkSkin, [[right-2,neck+1],[right+1,neck+5],[right+6,neck+3],[right+8,neck-2],[right+7,neck-5],[right+3,neck-5],[right+3,neck],[right,neck+2]]);
    poly(b, skinLight, [[right+3,neck+3],[right+6,neck+1],[right+7,neck-4],[right+4,neck-4],[right+4,neck]]);
  } else {
    poly(b, darkSkin, [[right-2,neck+1],[right+2,neck+3],[right+4,neck+8],[right+7,neck+7],[right+8,neck+3],[right+5,neck+1],[right+4,neck+4],[right+1,neck+1]]);
    b.fillRect(right+5, neck+3, 2, 3, skinLight);
  }
  const sleeve = kit.pattern === 'sleeves' ? kit.trim : kit.jerseyShade;
  poly(b, sleeve, [[left+4,neck-2],[left-1,neck],[left-4,neck+4],[left,neck+6],[left+3,neck+3]]);
  poly(b, sleeve, [[right-4,neck-2],[right+1,neck],[right+3,neck+3],[right,neck+6],[right-3,neck+3]]);
  poly(b, kit.jerseyShade, [[left+3,neck-2],[right-3,neck-2],[right,neck+3],[right-1,hip-1],[left+1,hip-1],[left,neck+3]]);
  poly(b, kit.jersey, [[left+5,neck-2],[right-4,neck-2],[right-2,neck+3],[right-3,hip-2],[left+3,hip-2],[left+2,neck+3]]);
  b.line(left+2, neck+2, left+3, neck, kit.jerseyLight);
  if (kit.pattern === 'v') {
    b.line(left+2, neck+3, 19, neck+6, kit.trim);
    b.line(19, neck+6, right-2, neck+3, kit.trim);
  } else if (kit.pattern === 'hoops') {
    b.fillRect(left + 2, neck + 4, right - left - 3, 2, kit.trim);
  } else if (kit.pattern === 'stripes') {
    for (const x of [15, 19, 23]) b.line(x, neck + 2, x, hip - 3, kit.trim);
  }
  b.blit(drawHead(look, kit, 'front'), 11, headY);
  b.outline(OUTLINE);
  return b;
}

/** Floodlit terraces and painted risers behind the ceremony sprites. */
export function drawHonoursStage(): PixelBuffer {
  const b = new PixelBuffer(128, 52);
  const colours = [0x151930, 0x20223d, 0x302945, 0x41314b, 0x543947, 0x654341];
  for (const [i, colour] of colours.entries()) b.fillRect(0, i * 8, b.w, 8, colour);
  for (const x of [16, 107]) {
    b.fillRect(x + 3, 10, 2, 27, 0x201a33);
    poly(b, 0x292340, [[x-4,31],[x,11],[x+3,11],[x+1,32]]);
    b.fillRect(x - 2, 7, 12, 5, 0x221b33);
    b.fillRect(x - 1, 8, 10, 2, 0x9e6d62);
    for (const dx of [0, 3, 6]) b.fillRect(x + dx, 8, 2, 1, 0xe3a36f);
  }
  for (const y of [30, 35, 40]) {
    b.fillRect(0, y, b.w, 5, 0x211d34);
    b.fillRect(0, y + 4, b.w, 1, 0x111529);
    for (let x = (y % 3) + 2; x < b.w; x += 4) {
      const tones = [0x533843, 0x946350, 0x314360, 0x442c47, 0x664658, 0x314360, 0x201d34];
      b.fillRect(x, y + 1 + ((x + y) % 3 === 0 ? 1 : 0), 2, 2, tones[(x * 3 + y) % tones.length]!);
    }
  }
  b.fillRect(0, 45, b.w, 7, 0x253548);
  b.fillRect(0, 48, b.w, 1, 0x344b55);
  b.fillRect(0, 51, b.w, 1, 0x44364a);
  for (const x of [9, 24, 98, 113]) b.fillRect(x, 47, 7, 1, 0x665c62);
  poly(b, dark, [[41,48],[46,44],[83,44],[89,48],[89,51],[41,51]]);
  b.fillRect(42, 48, 46, 1, 0xb17a54);
  b.fillRect(46, 45, 37, 1, 0x665262);
  return b;
}
