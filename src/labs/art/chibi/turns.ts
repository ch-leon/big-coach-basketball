import type { ChibiLook } from './identity';
import { drawBrows, facialHair, capColours, jawTools } from './features';
import { type Colour, PixelBuffer, ink, chalk, cloth, tools, mix } from './ink';

export function otherHair(b: PixelBuffer, a: ChibiLook, c: Colour, sway: number, rearView: boolean) {
  const { f, g, l, r } = tools(b);
  const [d, s, m, h, u] = c.skin;
  const [edge, lo, mid, hi, tip] = c.hair;
  const style = a.head;
  if (['mullet', 'headgear', 'curls', 'braids'].includes(style)) return false;
  const low = style === 'buzz' || style === 'mohawk';
  const colour = style === 'bald' ? h : low ? mix(m, lo, 0.68) : lo;
  const side = style === 'bald' ? s : low ? mix(m, lo, 0.79) : edge;
  // The short cuts sit close to the dome. The shaved temples leave the ear clear.
  if (rearView && (low || style === 'bald')) {
    // Overlap the scalp without drawing the front hairline across the back.
    f(side, 5, 31, 4, 22, 8, 14, 16, 8, 24, 6, 36, 6, 45, 9, 51, 15, 53, 25, 49, 26, 36, 23, 18, 25, 14, 32);
  } else {
    g(side, ink, 6, 31, 4, 22, 8, 14, 16, 8, 24, 6, 36, 6, 45, 9, 51, 15, 53, 24, 50, 25, 43, 21, 29, 20, 20, 23,
      15, 28, 14, 35, 12, 34, 9, 31);
  }
  f(colour, 7, 24, 8, 17, 15, 11, 23, 8, 35, 7, 43, 10, 49, 15, 51, 22, 40, 20, 32, 18, 21, 20, 16, 24, 14, 29, 12, 28);
  if (style === 'bald') {
    f(m, 6, 25, 9, 17, 16, 13, 22, 10, 18, 16, 16, 23, 13, 32, 8, 30);
    f(h, 14, 31, 18, 21, 25, 13, 30, 10, 39, 10, 46, 14, 51, 22, 49, 26, 39, 27, 25, 24, 19, 28);
    f(u, 23, 16, 30, 11, 40, 11, 43, 14, 34, 13, 29, 16);
    l(u, 22, 17, 20, 20);
    r(chalk, 31, 12, 5);
    l(s, 8, 24, 11, 21);
    if (!rearView) r(d, 11, 32, 3);
    return true;
  }
  if (low) {
    f(mix(mid, h, 0.45), 13, 14, 22, 9, 32, 8, 42, 11, 30, 11, 19, 15);
    f(side, 8, 23, 21, 18, 15, 26, 14, 33, 10, 32);
    for (const [x, y] of [
      [9, 22],
      [11, 20],
      [11, 24],
      [16, 21],
      [19, 16],
      [23, 17],
      [27, 16],
      [31, 18],
      [35, 16],
      [46, 18],
    ])
      r(side, x, y, 2);
    if (!rearView) l(edge, 21, 20, 32, 18, 40, 19, 44, 18, 50, 21);
    if (style === 'mohawk') {
      g(lo, edge, 10, 22, 8, 17, 14, 16, 9, 11, 18, 10, 16, 6, 25, 7, 23, 3, 33, 5, 35, 1, 41, 5, 47, 2, 48, 7,
        54, 4, 52, 10, 55, 13, 50, 18, 42, 19, 36, 15, 27, 14, 22, 15, 18, 19);
      f(mid, 13, 16, 21, 11, 19, 8, 29, 9, 27, 5, 34, 7, 36, 4, 39, 9, 46, 6, 44, 11, 51, 8, 46, 16, 36, 12, 27, 11, 20, 14);
      l(hi, 26, 8, 31, 10, 35, 9);
      l(hi, 35, 7, 39, 11, 44, 9);
      l(tip, 44, 10, 48, 8);
      f(edge, 7, 25, 10, 20, 17, 18, 13, 22, 12, 29, 9, 32);
    }
    return true;
  }
  f(mid, 6, 22, 9, 14, 17, 10, 27, 7, 37, 7, 45, 10, 51, 18, 39, 15, 31, 16, 32, 13, 19, 19, 15, 18, 10, 25);
  l(hi, 9, 17, 16, 12, 27, 10, 34, 10);
  if (style === 'flatTop') {
    g(lo, edge, 5, 25, 3, 12, 6, 5, 13, 4, 42, 4, 48, 5, 52, 10, 52, 21, 46, 18, 29, 18, 20, 20, 12, 20, 10, 27);
    f(mid, 5, 15, 6, 8, 12, 6, 42, 6, 48, 7, 50, 11, 49, 16, 46, 13, 31, 13, 20, 15, 13, 14, 9, 20);
    f(hi, 7, 12, 9, 7, 27, 7, 37, 9, 23, 9, 19, 11);
    for (let x = 10; x <= 48; x += 4) l(edge, x, 15, x + 1, 17);
    l(tip, 11, 7, 21, 7);
    l(hi, 39, 9, 45, 10, 49, 12);
    l(mid, 8, 21, 11, 19, 16, 19);
  } else {
    f(lo, 12, 22, 17, 14, 26, 13, 20, 17, 35, 13, 46, 14, 52, 20, 49, 22, 42, 19, 34, 21, 30, 19, 23, 22, 16, 22, 13, 27);
    l(mid, 13, 19, 25, 14, 39, 13, 46, 15);
    l(hi, 24, 11, 38, 11, 44, 13);
    l(tip, 21, 10, 29, 9);
    l(edge, 19, 22, 28, 18, 36, 20, 44, 18, 50, 22);
  }
  if (style === 'ponytail') {
    l(mid, 40, 15, 29, 16, 14, 22);
    l(hi, 28, 12, 16, 16, 8, 23);
    l(mid, 12, 23, 8, 26);
    g(lo, edge, 7, 24, 2, 28, 1, 40, 4, 46, 2, 53 + sway, 7, 50 + sway, 9, 55 + sway, 12, 49, 9, 40, 10, 32);
    f(mid, 7, 27, 4, 31, 3, 38, 7, 46, 5, 52 + sway, 10, 48 + sway, 7, 39);
    l(hi, 7, 29, 5, 33, 5, 39, 8, 45);
    l(cloth[0], 3, 30, 9, 27);
    l(cloth[3], 4, 31, 10, 28);
  }
  if (style === 'headband') {
    g(cloth[1], ink, 4, 24, 18, 19, 33, 16, 48, 17, 53, 20, 53, 24, 37, 22, 27, 23, 16, 26, 6, 32);
    f(cloth[3], 6, 25, 19, 20, 32, 17, 47, 18, 52, 20, 52, 22, 38, 20, 27, 21, 17, 24, 6, 29);
    l(cloth[0], 6, 28, 20, 23, 32, 20, 47, 20, 52, 21);
    g(cloth[3], edge, 5, 27, 1, 31 + sway, 1, 37 + sway, 6, 32, 7, 38 + sway, 8, 30);
  }
  return true;
}

// A turned face has one big eye. The brow and the point of the nose carry
// the same expression as the three-quarter portrait.
export function profile(b: PixelBuffer, a: ChibiLook, c: Colour, blink = false) {
  const { g, f, l, r } = jawTools(b, a, 'side');
  const [d, s, m, h, u] = c.skin,
    [ed, lo, mid, hi] = c.hair;
  const wide = a.build === 'stocky' ? 2 : 0;
  g(s, ink, 7, 30, 9, 19, 22, 12, 38, 12, 49, 19, 53, 27, 52, 37, 57, 42, 56, 44, 52, 45, 52, 52, 48, 57, 42, 59,
    30, 57, 24 - wide, 53, 17, 48, 10, 44, 6, 36);
  f(m, 16, 23, 31, 16, 44, 17, 51, 26, 50, 37, 54, 42, 51, 43, 50, 50, 48, 55, 42, 57, 30, 54, 21, 48, 16, 40);
  f(h, 24, 24, 36, 16, 44, 19, 50, 25, 50, 37, 55, 42, 51, 43, 48, 50, 43, 55, 34, 53, 28, 49, 26, 43, 31, 41, 28, 35);
  l(u, 47, 24, 49, 28);
  l(s, 50, 42, 52, 44, 55, 43);
  r(u, 53, 41, 2);
  if (a.beard) {
    g(lo, ed, 20, 32, 27, 30, 27, 42, 34, 47, 43, 47, 47, 46, 52, 46, 52, 53, 47, 59, 41, 60, 29, 56, 24, 51, 19, 42);
    f(mid, 26, 41, 31, 46, 41, 51, 50, 49, 49, 55, 44, 57, 37, 56, 27, 50);
    l(hi, 28, 47, 31, 50);
    l(hi, 35, 54, 40, 56);
  }
  if (a.head !== 'bald' && a.head !== 'headgear') {
    const hair = a.head === 'buzz' || a.head === 'mohawk' ? mix(lo, s, 0.46) : lo;
    f(hair, 6, 22, 14, 16, 30, 17, 24, 26, 24, 36, 17, 37, 15, 47, 10, 44, 6, 39, 5, 32);
    l(ed, 7, 27, 10, 30, 11, 37);
    l(mid, 9, 21, 14, 19, 20, 19);
  }
  g(m, d, 22, 35, 18, 32, 15, 33, 13, 36, 15, 42, 19, 45, 23, 44, 24, 42);
  f(h, 20, 36, 17, 34, 15, 36, 16, 39, 19, 43, 22, 43, 19, 40);
  l(s, 17, 39, 17, 37, 20, 37, 22, 40);
  l(u, 15, 36, 17, 35);
  const dark = 0x241c29;
  if (blink) {
    f(m, 35, 36, 37, 33, 44, 32, 48, 35, 48, 39, 46, 42, 40, 42, 36, 40);
    l(mix(m, dark, 0.58), 36, 38, 39, 39, 43, 39, 46, 38, 48, 36);
    l(dark, 47, 36, 47, 35);
    l(mix(m, dark, 0.42), 39, 41, 43, 41, 46, 40);
  } else {
    g(0xfffcf2, dark, 35, 36, 37, 33, 44, 32, 48, 35, 48, 39, 46, 42, 40, 42, 36, 40);
    f(0xb3b3c7, 36, 36, 40, 34, 46, 34, 47, 36, 40, 35, 36, 38);
    f(dark, 41, 34, 46, 34, 48, 37, 47, 40, 44, 42, 41, 40);
    r(0x995537, 43, 39, 4, 2);
    r(0xe68d52, 45, 40, 1);
    r(chalk, 43, 35, 2, 2);
  }
  if (!a.reference && a.features) drawBrows(b, a, c, true);
  else f(ed, 32, 30, 35, 27, 39, 27, 47, 30, 49, 29, 48, 33, 44, 33, 37, 29);
  l(m, 35, 43, 41, 44, 44, 43);
  if (!a.beard) {
    g(0x832b42, 0x501c2b, 37, 47, 44, 48, 51, 47, 50, 52, 46, 53, 41, 51);
    f(chalk, 39, 48, 46, 49, 50, 48, 49, 50, 44, 50);
    r(0xf36c6b, 46, 52, 3);
  } else l(d, 39, 49, 46, 48, 51, 48);
  facialHair(b, a, c, true);
  if (a.noseTape) {
    g(cloth[3], cloth[0], 46, 40, 51, 38, 53, 40, 48, 43);
    r(cloth[4], 49, 40, 2);
  }
  if (a.cheekTape) {
    g(cloth[3], cloth[0], 26, 45, 33, 41, 36, 45, 29, 49);
    l(cloth[4], 28, 45, 33, 42);
  }
}

// The rear turn gets an actual nape and ear, never a face under a translucent cap.
export function rear(b: PixelBuffer, a: ChibiLook, c: Colour) {
  const { g, f, l, r } = jawTools(b, a, 'back');
  const [d, s, m, h, u] = c.skin,
    [ed, lo, mid, hi] = c.hair;
  const bare = a.head === 'bald',
    faded = ['buzz', 'mohawk'].includes(a.head);
  const shadow = bare ? s : faded ? mix(m, ed, 0.59) : ed;
  const base = bare ? m : faded ? mix(s, lo, 0.57) : lo;
  const raised = bare ? h : faded ? mix(s, mid, 0.48) : mid;
  g(shadow, ink, 5, 23, 12, 15, 33, 10, 47, 15, 51, 21, 53, 38, 50, 47, 39, 54, 34, 59, 22, 58, 12, 51, 6, 42, 4, 33);
  f(base, 6, 26, 12, 16, 30, 13, 45, 15, 50, 25, 49, 34, 45, 37, 43, 47, 34, 54, 20, 53, 11, 46, 6, 35);
  f(raised, 8, 22, 16, 15, 37, 15, 47, 19, 46, 27, 38, 23, 24, 26, 13, 35, 10, 31);
  if (!bare && !faded) {
    l(mid, 8, 31, 14, 35, 17, 43);
    l(mid, 20, 34, 27, 29, 33, 30);
    l(mid, 30, 42, 41, 32);
    l(ed, 14, 39, 21, 47, 31, 51);
    l(ed, 28, 49, 34, 44, 38, 44);
    l(hi, 11, 25, 15, 24);
    l(hi, 22, 24, 28, 22);
  }
  f(s, 17, 52, 26, 54, 36, 52, 41, 48, 46, 48, 39, 55, 34, 58, 25, 58, 21, 56);
  f(m, 29, 55, 36, 53, 41, 49, 44, 49, 37, 55, 33, 57, 27, 57);
  // The near ear hides most of the cheek on this turn. Leave the sideburn
  // and the outside edge of the jaw visible just below it.
  if (a.beard) {
    g(lo, ed, 45, 40, 52, 40, 52, 46, 49, 50, 42, 55, 37, 56, 42, 51, 45, 46);
    f(mid, 49, 44, 51, 44, 48, 49, 42, 53, 45, 49);
    l(hi, 48, 46, 46, 49);
  } else if (a.facialHair === 'stubble') {
    const shade = mix(s, ed, 0.45);
    f(shade, 45, 45, 50, 43, 49, 47, 44, 51, 39, 53, 43, 49);
    l(mix(m, mid, 0.4), 47, 46, 43, 50);
    r(d, 44, 48);
    r(d, 46, 47);
  }
  g(m, d, 44, 35, 48, 31, 53, 31, 55, 35, 54, 42, 50, 46, 45, 46, 43, 43);
  f(h, 46, 36, 50, 33, 53, 34, 52, 40, 49, 44, 46, 44, 49, 40);
  l(s, 46, 40, 48, 36, 51, 36, 50, 39);
  r(u, 50, 33, 2);
  if (a.head === 'mullet' || a.head === 'braids') {
    const fall = a.head === 'braids' ? 0 : 3;
    f(lo, 7, 29, 16, 28, 42, 28, 43, 36, 40, 43, 44, 50, 40, 49, 36, 54 + fall, 34, 51, 27, 55 + fall, 18, 54,
      12, 49, 9, 42, 6, 36);
    for (const [x, y] of [
      [9, 43],
      [15, 48],
      [22, 51],
      [27, 50],
      [34, 51],
      [38, 45],
    ]) {
      l(ed, x - 1, y - 12, x, y - 4, x - 2, y + 1, x + 2, y - 2);
      l(mid, x + 1, y - 13, x + 2, y - 7, x + 1, y - 3);
      if (a.head === 'braids') l(hi, x + 2, y - 10, x + 2, y - 9);
    }
  }
  if (a.head === 'ponytail') {
    g(lo, ed, 20, 27, 28, 26, 31, 33, 26, 39, 18, 41, 13, 38, 14, 31);
    f(mid, 19, 28, 25, 29, 26, 33, 19, 36, 16, 33);
    l(hi, 18, 31, 23, 29);
    g(lo, ed, 13, 33, 18, 33, 18, 44, 15, 49, 17, 55, 11, 52, 8, 55, 6, 51, 10, 45);
    l(mid, 15, 37, 13, 45, 10, 51);
    l(cloth[0], 13, 36, 18, 38);
    l(chalk, 12, 37, 17, 39);
  }
}

export function rearCap(b: PixelBuffer, a: ChibiLook) {
  const { g, f, l, r } = tools(b);
  const dye = capColours(a);
  const d = dye?.[0] ?? 0x16172a, mid = dye?.[2] ?? 0x414763, hi = dye?.[3] ?? 0x737fa4;
  g(dye?.[1] ?? 0x252941, d, 4, 29, 16, 23, 35, 22, 52, 24, 53, 43, 46, 48, 43, 52, 20, 54, 11, 50, 5, 43);
  for (const x of [7, 18, 29]) {
    g(mid, d, x, 30, x + 9, 28, x + 10, 44, x + 7, 50, x + 2, 49, x, 43);
    f(hi, x + 1, 31, x + 4, 30, x + 3, 38, x + 1, 41);
  }
  g(mid, d, 41, 25, 50, 24, 54, 30, 54, 42, 49, 47, 43, 46, 41, 39);
  l(hi, 43, 32, 46, 28, 50, 28);
  r(d, 46, 34, 2, 2);
  r(d, 50, 36, 2, 2);
  r(d, 46, 39, 2, 2);
  l(chalk, 5, 28, 22, 24, 41, 23, 53, 26);
  l(dye?.[1] ?? 0x414763, 5, 30, 22, 26, 41, 25, 53, 28);
}
