import type { Facing } from '../../../art/prototype/player';
import type { ChibiLook } from './identity';
import { dye, mix, tools, type Colour, type PixelBuffer } from './ink';

export function capColours(a: ChibiLook) {
  return a.headwear?.kind === 'cap' ? dye(a.headwear.color) : undefined;
}

// Jaw width at the cheeks and chin, and the chin's baseline shift.
// Paint the original polygons with their control points on the new contours.
// This keeps the two eye centres fixed, even as the mouth opens or the head turns.
const contours: Record<NonNullable<ChibiLook['jaw']>, [number, number, number]> = {
  round: [0, 0, 0],
  square: [1, 2, 0],
  narrow: [-1.5, -1, 0],
  broad: [2.2, 2.6, 0],
  long: [-1, -0.5, 1.4],
  soft: [0, -0.5, -1.6],
};
export function jawTools(b: PixelBuffer, a: ChibiLook, facing: Facing) {
  if (a.reference || !a.jaw) return tools(b);
  const side = facing === 'side';
  const pivot = side ? 39 : facing === 'back' ? 28 : 34;
  const edge = side ? 15 : 18;
  const [width, chin, depth] = contours[a.jaw];
  const clip = (n: number) => Math.min(1, Math.max(n, 0));
  const map = (x: number, y: number): [number, number] => {
    if (y < 42 || x < 10) return [x, y];
    const strength = clip((y - 42) / 9) * clip((Math.abs(x - pivot) - 7) / 7);
    const outer = (side && x > pivot ? 0.4 : 1) * Math.sign(x - pivot) * strength * width;
    const base = clip((y - 54) / 5) * clip((edge + 8 - Math.abs(x - pivot)) / 7);
    const jaw = base * Math.sign(x - pivot) * chin;
    return [x + outer + jaw, Math.min(62, y + base * depth)];
  };
  return tools(b, 0, 0, map);
}

export function drawBrows(b: PixelBuffer, a: ChibiLook, c: Colour, profile: boolean) {
  const { g, f, l, r } = tools(b);
  const [edge, dark, mid] = c.hair;
  const [shade, shadow, base, , glow] = c.skin;
  const brow = mix(edge, mid, 0.22);
  if (profile) {
    if (a.features === 'strong') {
      g(dark, edge, 32, 28, 36, 26, 42, 27, 48, 30, 49, 30, 48, 33, 43, 32, 37, 29, 32, 30);
      l(brow, 36, 27, 40, 28, 47, 31);
      l(shadow, 51, 37, 55, 41, 54, 43);
    } else if (a.features === 'fine') {
      l(edge, 34, 30, 37, 28, 42, 28, 48, 31);
      l(brow, 39, 29, 42, 29, 46, 31);
      l(glow, 51, 39, 53, 41);
    } else {
      f(brow, 33, 31, 36, 28, 40, 27, 44, 28, 48, 30, 46, 31, 40, 29, 36, 29);
      r(base, 38, 43, 3);
    }
    return;
  }
  if (a.features === 'strong') {
    f(shadow, 19, 30, 23, 28, 29, 29, 35, 32, 35, 34, 26, 30);
    g(dark, edge, 18, 29, 22, 26, 27, 26, 35, 30, 35, 33, 31, 32, 25, 29, 20, 30);
    l(brow, 19, 28, 25, 27, 31, 29, 34, 31);
    g(dark, edge, 41, 31, 46, 27, 50, 26, 52, 28, 51, 30, 48, 29, 42, 33);
    l(brow, 42, 31, 48, 28, 50, 28);
    l(shade, 38, 38, 38, 41, 40, 43);
    l(shadow, 20, 42, 23, 44, 26, 44);
  } else if (a.features === 'fine') {
    l(edge, 19, 30, 23, 27, 27, 27, 33, 30);
    l(brow, 23, 28, 27, 28, 32, 31);
    l(edge, 42, 31, 47, 28, 50, 28, 52, 29);
    l(brow, 43, 31, 48, 29);
    r(glow, 35, 27, 2);
    l(base, 37, 39, 37, 41);
  } else {
    f(brow, 19, 31, 21, 29, 25, 27, 29, 28, 33, 30, 31, 31, 25, 29, 22, 30);
    f(brow, 42, 30, 45, 28, 49, 28, 52, 30, 49, 30, 46, 29, 44, 31);
    r(base, 31, 42, 2);
  }
}

export function facialHair(b: PixelBuffer, a: ChibiLook, c: Colour, side: boolean) {
  if (a.reference || !a.facialHair || a.beard) return;
  const { g, l } = jawTools(b, a, side ? 'side' : 'front');
  const [edge, dark, mid] = c.hair;
  if (a.facialHair === 'moustache') {
    if (side) {
      g(dark, edge, 36, 49, 39, 46, 44, 45, 49, 45, 52, 46, 51, 47, 44, 47, 39, 48);
      l(mid, 39, 47, 44, 46, 48, 46);
    } else {
      g(dark, edge, 23, 50, 26, 46, 31, 44, 35, 45, 36, 46, 34, 47, 29, 47);
      g(dark, edge, 37, 46, 39, 45, 43, 44, 47, 46, 50, 49, 45, 48, 42, 47, 39, 47);
      l(mid, 27, 47, 31, 45, 34, 46);
      l(mid, 40, 46, 43, 45, 46, 46);
    }
    return;
  }
  // Tint only skin pixels. Leave the mouth, ear and cap strap intact.
  const shades = new Set<number>(c.skin);
  for (let y = 43; y < 61; y++)
    for (let x = 15; x <= 54; x++) {
      const t = side ? x - 23 : x - 14;
      const starts = side
        ? t < 12
          ? 43 + t * 0.6
          : 54 - Math.max(0, t - 19) * 0.45
        : t < 11
          ? 43 + t * 0.59
          : t > 29
            ? 51 - (t - 29) * 0.7
            : 55;
      if (t < 0 || y < starts) continue;
      const cell = b.get(x, y);
      if (!cell.alpha || !shades.has(cell.color)) continue;
      const point = y % 3 === 1 && (x + Math.floor(y / 3) * 2) % 5 < 2;
      b.set(x, y, mix(cell.color, edge, point ? 0.6 : 0.28));
    }
}

export function finishHead(b: PixelBuffer, a: ChibiLook, c: Colour, facing: Facing) {
  if (a.reference) return;
  const { g, f, l, r } = tools(b);
  const rear = facing === 'back';
  const side = facing === 'side';
  if (a.head === 'braids') {
    if (!rear) {
      // One short tied end at the temple. This is separate from a cloth band.
      g(c.hair[1], c.hair[0], 4, 22, 10, 20, 10, 28, 7, 33, 4, 34, 3, 31);
      l(c.hair[2], 6, 23, 7, 28, 5, 32);
    }
    if (a.hairTie !== undefined) {
      const tie = dye(a.hairTie);
      if (rear) {
        for (const [x, y] of [
          [9, 38],
          [15, 43],
          [22, 46],
          [27, 45],
          [34, 46],
          [38, 40],
        ]) {
          r(tie[0], x - 1, y, 4, 3);
          r(tie[2], x - 1, y, 4, 2);
          r(tie[4], x, y, 2);
        }
      } else {
        g(tie[2], tie[0], 3, 27, 9, 25, 10, 28, 4, 30);
        l(tie[4], 5, 27, 8, 26);
      }
    }
  }
  if (a.head === 'ponytail' && a.hairTie !== undefined) {
    const tie = dye(a.hairTie);
    if (rear) {
      g(tie[2], tie[0], 11, 34, 19, 36, 18, 40, 10, 38);
      l(tie[4], 12, 35, 18, 37);
    }
    g(tie[2], tie[0], 2, 29, 9, 26, 11, 29, 4, 33);
    l(tie[4], 3, 30, 9, 27);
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
  }
  if (pad) {
    const [x, y] = rear ? [50, 37] : side ? [19, 37] : [8, 37];
    const ear = tools(b, x, y);
    ear.g(shade, edge, -5, -7, -2, -9, 3, -8, 6, -5, 5, 4, 2, 8, -3, 7, -6, 3, -6, -3);
    ear.f(colour, -5, -5, -2, -8, 3, -7, 5, -4, 3, 3, 0, 6, -4, 5, -5, 1);
    ear.l(light, -4, -4, -1, -7, 3, -6, 4, -4);
    ear.l(edge, -2, 0, 0, -3, 2, -2, 1, 2, -1, 3);
    ear.l(bright, -4, 0, -3, 3, 0, 5);
    ear.r(light, 1, 4, 2);
    if (side) l(shade, 15, 27, 19, 31);
  } else if (rear) {
    g(colour, edge, 9, 30, 15, 30, 14, 37, 17, 40, 11, 38, 9, 35, 6, 37);
    l(bright, 10, 32, 12, 34);
  }
}
