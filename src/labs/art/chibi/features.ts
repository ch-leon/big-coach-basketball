import type { Facing } from '../../../art/prototype/player';
import type { ChibiLook } from './identity';
import { newCut } from './cuts';
import { dye, mix, tools, type Colour, type PixelBuffer, type Ramp } from './ink';

export function capColours(a: ChibiLook) {
  return a.headwear?.kind === 'cap' ? dye(a.headwear.color) : undefined;
}

/** A stripe over the crown, or a whole back half in the second colour. The rim is painted next. */
export function capPattern(b: PixelBuffer, a: ChibiLook, [edge, shade, colour, , bright]: Ramp, rear: boolean) {
  const { f, g, l } = tools(b);
  if (a.capPanel === 'stripe') {
    if (rear) {
      g(colour, edge, 23, 23, 32, 23, 33, 51, 24, 52);
      l(bright, 25, 25, 25, 40);
    } else {
      g(colour, edge, 27, 18, 27, 5, 34, 5, 37, 17);
      l(bright, 29, 7, 29, 15);
    }
  } else if (a.capPanel === 'halves') {
    if (rear) {
      g(shade, edge, 5, 29, 16, 24, 28, 23, 28, 53, 20, 53, 11, 50, 6, 43);
      f(colour, 7, 30, 17, 26, 26, 25, 26, 48, 18, 50, 11, 46);
      l(bright, 9, 31, 17, 28, 24, 27);
    } else {
      g(shade, edge, 5, 22, 7, 13, 13, 8, 21, 6, 23, 18, 14, 20);
      f(colour, 8, 19, 10, 13, 15, 10, 20, 9, 20, 17);
      l(bright, 10, 15, 14, 11, 19, 10);
    }
  }
}

// Jaw width at the cheeks and corners, and the chin's baseline shift.
// Paint the original polygons with their control points on the new contours.
// This keeps the two eye centres fixed, even as the mouth opens or the head turns.
const contours: Record<NonNullable<ChibiLook['jaw']>, [number, number, number]> = {
  round: [0, 0, 0],
  square: [0.5, 4, 0],
  narrow: [-2, -2.5, 0],
  broad: [3.4, 1.5, 0],
  long: [-1.5, -1, 2.6],
  soft: [1, -1.5, -2.4],
};
export function jawTools(b: PixelBuffer, a: ChibiLook, facing: Facing) {
  if (a.reference || !a.jaw || a.jaw === 'round') return tools(b);
  const side = facing === 'side';
  const pivot = side ? 39 : facing === 'back' ? 28 : 34;
  const [width, chin, depth] = contours[a.jaw];
  const clip = (n: number) => Math.min(1, Math.max(n, 0));
  const map = (x: number, y: number): [number, number] => {
    if (y < 42 || x < 10) return [x, y];
    const distance = Math.abs(x - pivot);
    const cheek = clip((y - 42) / 7) * clip((distance - 7) / 8);
    const corner = clip((y - 50) / 8) * clip((distance - 3) / 9);
    const lower = clip((y - 53) / 7) * clip((24 - distance) / 11);
    // Most of the width change is behind the chin in profile. The nose stays put.
    const foreshortening = side && x > pivot ? 0.45 : 1;
    const spread = Math.sign(x - pivot) * foreshortening * (cheek * width + corner * chin);
    return [Math.min(57, x + spread), Math.min(62, y + lower * depth)];
  };
  return tools(b, 0, 0, map);
}

export function drawBrows(b: PixelBuffer, a: ChibiLook, c: Colour, profile: boolean) {
  const { g, f, l, r } = tools(b);
  const [edge, dark, mid] = c.hair;
  const [shade, shadow, base, , glow] = c.skin;
  const brow = mix(edge, mid, 0.26);
  if (profile) {
    if (a.features === 'strong') {
      g(dark, edge, 31, 28, 35, 25, 41, 26, 47, 29, 50, 29, 49, 32, 45, 32, 37, 29, 32, 30);
      l(brow, 35, 26, 41, 27, 47, 30);
      l(shadow, 50, 36, 52, 39, 55, 41, 54, 43);
    } else if (a.features === 'fine') {
      l(edge, 34, 30, 38, 26, 42, 26, 46, 27, 48, 29);
      l(brow, 37, 28, 40, 27, 45, 28);
      l(glow, 51, 39, 53, 41);
    } else {
      f(brow, 33, 31, 36, 28, 40, 27, 44, 28, 49, 31, 46, 31, 40, 29, 36, 30);
      r(base, 38, 43, 3);
    }
    return;
  }
  if (a.features === 'strong') {
    f(shadow, 19, 30, 23, 28, 29, 29, 35, 32, 35, 34, 26, 30);
    g(dark, edge, 18, 29, 22, 25, 27, 26, 35, 29, 36, 32, 32, 32, 25, 29, 20, 30);
    l(brow, 20, 28, 24, 26, 31, 29, 35, 31);
    g(dark, edge, 40, 31, 46, 27, 50, 25, 53, 27, 51, 30, 48, 29, 42, 33);
    l(brow, 42, 31, 48, 28, 51, 27);
    l(mix(shadow, shade, 0.38), 37, 36, 37, 40, 39, 43);
    l(shadow, 20, 42, 23, 44, 26, 44);
  } else if (a.features === 'fine') {
    l(edge, 19, 30, 23, 26, 27, 25, 31, 26, 34, 29);
    l(brow, 22, 28, 26, 26, 30, 27);
    l(edge, 42, 29, 47, 26, 50, 26, 52, 28);
    l(brow, 44, 29, 48, 27, 51, 28);
    r(glow, 35, 27, 2);
    l(base, 37, 39, 37, 41);
  } else {
    f(brow, 19, 31, 22, 28, 26, 27, 30, 28, 34, 30, 32, 31, 26, 29, 22, 30);
    f(brow, 42, 30, 45, 28, 49, 27, 52, 29, 52, 30, 47, 29, 44, 31);
    r(base, 31, 42, 2);
  }
}

export function facialHair(b: PixelBuffer, a: ChibiLook, c: Colour, side: boolean) {
  if (a.reference || !a.facialHair || a.beard) return;
  const { g, l } = jawTools(b, a, side ? 'side' : 'front');
  const [edge, dark, mid] = c.hair;
  if (a.facialHair === 'moustache') {
    const ridge = mix(dark, mid, 0.6);
    if (side) {
      g(dark, edge, 34, 50, 36, 46, 41, 44, 47, 44, 51, 45, 52, 46, 49, 47, 42, 47, 38, 48);
      l(ridge, 37, 47, 41, 45, 47, 45, 50, 46);
    } else {
      g(dark, edge, 22, 50, 24, 46, 29, 44, 33, 44, 36, 46, 34, 47, 29, 47, 25, 49);
      g(dark, edge, 38, 46, 41, 44, 45, 44, 49, 46, 51, 50, 47, 48, 42, 47, 39, 47);
      l(ridge, 25, 47, 29, 45, 33, 45, 34, 46);
      l(ridge, 40, 46, 43, 45, 46, 45, 48, 47);
    }
    return;
  }
  // Follow the cheeks down from the sideburns and let the grain build at the chin.
  // Restrict the wash to skin colours so it follows every jaw outline.
  const shades = new Set<number>(c.skin);
  for (let y = 43; y < 63; y++)
    for (let x = 15; x <= 54; x++) {
      const t = side ? x - 23 : x - 13;
      const starts = side
        ? t < 12
          ? 43 + t * 0.75
          : 54 - Math.max(0, t - 20) * 0.56
        : t < 11
          ? 42 + t * 0.79
          : t > 29
            ? 54 - (t - 29) * 0.86
            : 54;
      if (t < 0 || y < starts) continue;
      const cell = b.get(x, y);
      if (!cell.alpha || !shades.has(cell.color)) continue;
      const fade = Math.min(3, y - starts);
      const point = (x + y * 3) % 7 === 0 || y % 4 === 0 && x % 5 === 2;
      b.set(x, y, mix(cell.color, edge, (point ? 0.39 : 0.16) + fade * 0.055));
    }
}

export function finishHead(b: PixelBuffer, a: ChibiLook, c: Colour, facing: Facing) {
  if (a.reference) return;
  const { g, f, l } = tools(b);
  const rear = facing === 'back';
  const side = facing === 'side';
  if (a.head === 'braids' && !newCut(a)) {
    if (!rear) {
      // One short tied end at the temple. This is separate from a cloth band.
      g(c.hair[1], c.hair[0], 4, 22, 10, 20, 10, 28, 7, 33, 4, 34, 3, 31);
      l(c.hair[2], 6, 23, 7, 28, 5, 32);
    }
    if (a.hairTie !== undefined) {
      const tie = dye(a.hairTie);
      if (rear) {
        // One tie on the end of the outside braid. In the middle it reads as a mouth.
        g(tie[2], tie[0], 7, 48, 13, 48, 13, 52, 8, 52);
        l(tie[4], 9, 49, 11, 49);
      } else {
        g(tie[2], tie[0], 3, 27, 9, 25, 10, 28, 4, 30);
        l(tie[4], 5, 27, 8, 26);
      }
    }
  }
  if (a.head === 'ponytail' && a.hairTie !== undefined && !newCut(a)) {
    const tie = dye(a.hairTie);
    if (rear) {
      g(tie[2], tie[0], 11, 34, 19, 36, 18, 40, 10, 38);
      l(tie[4], 12, 35, 18, 37);
    } else {
      g(tie[2], tie[0], 2, 29, 9, 26, 11, 29, 4, 33);
      l(tie[4], 3, 30, 9, 27);
    }
  }
  const wear = a.headwear;
  if (!wear || wear.kind === 'cap') return;
  const [edge, shade, colour, light, bright] = dye(wear.color);
  const pad = wear.kind === 'tape';
  const ht = pad ? 2 : 5;
  if (rear) {
    g(shade, edge, 4, 27, 16, 24, 36, 23, 49, 25, 54, 29, 53, 30 + ht, 47, 28 + ht, 34, 27 + ht, 16, 29 + ht, 5, 31 + ht);
    f(colour, 5, 28, 17, 25, 34, 24, 48, 26, 53, 29, 52, 29 + ht, 47, 27 + ht, 33, 26 + ht, 17, 28 + ht, 6, 30 + ht);
    l(light, 8, 28, 18, 25, 33, 24, 47, 26, 51, 28);
    l(bright, 18, 26, 26, 25);
    if (a.bandStripe) l(0xfff6df, 6, 31, 17, 28, 33, 27, 48, 29, 52, 31);
    if (pad) l(shade, 38, 24, 36, 28);
    else l(shade, 14, 32, 28, 30, 39, 30, 49, 32);
  } else {
    const dip = side ? 2 : 0;
    g(
      shade,
      edge,
      4,
      25 + dip,
      16,
      20 + dip,
      33,
      17,
      47,
      17,
      52,
      20,
      53,
      21 + ht,
      45,
      20 + ht,
      32,
      20 + ht,
      19,
      23 + ht,
      6,
      30 + dip + ht,
    );
    f(colour, 5, 26 + dip, 16, 21 + dip, 32, 18, 47, 18, 51, 20, 52, 20 + ht, 45, 19 + ht, 32, 19 + ht, 19, 22 + ht, 6, 29 + dip + ht);
    l(light, 7, 26 + dip, 19, 20 + dip, 32, 18, 46, 18, 51, 20);
    l(bright, 27, 20, 36, 18, 41, 18);
    if (a.bandStripe) l(0xfff6df, 6, 29 + dip, 19, 23 + dip, 32, 20, 46, 20, 51, 22);
    if (pad) l(shade, 38, 18, 36, 21);
    else l(shade, 10, 31 + dip, 20, 26 + dip, 32, 23, 44, 23, 51, 24);
  }
  if (pad) {
    const [x, y] = rear ? [50, 37] : side ? [19, 37] : [8, 37];
    const ear = tools(b, x, y);
    ear.g(shade, edge, -5, -7, -2, -9, 3, -8, 6, -5, 5, 4, 2, 8, -3, 7, -6, 3, -6, -3);
    ear.f(colour, -5, -5, -2, -8, 3, -7, 5, -4, 3, 3, 0, 6, -4, 5, -5, 1);
    ear.l(light, -4, -4, -1, -7, 3, -6, 4, -4);
    ear.l(edge, -2, 0, 0, -3, 2, -2, 1, 2, -1, 3);
    ear.l(bright, -4, 0, -3, 3, 0, 5);
    ear.l(light, 1, 5, 3, 2, 4, -2);
    ear.r(shade, -3, -2, 2);
    if (side) l(shade, 15, 27, 19, 31);
  } else if (rear) {
    g(colour, edge, 9, 30, 15, 30, 14, 37, 17, 40, 11, 38, 9, 35, 6, 37);
    l(bright, 10, 32, 12, 34, 13, 37);
    l(shade, 12, 32, 14, 31);
  }
}
