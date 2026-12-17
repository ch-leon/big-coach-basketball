import { tools, ink, type P, type Colour, PixelBuffer } from './ink';
import type { Facing } from '../../../art/prototype/player';
import type { ChibiLook } from './identity';

// Template in shirt-local px. The art attaches at the collar and hem, without shearing the head.
export function jersey(
  b: PixelBuffer,
  hip: P,
  neck: P,
  c: Colour,
  a: ChibiLook,
  facing: Facing,
  twist = 0,
  tilt = 0,
) {
  // Contact turns the shoulder line as well as the spine during a fall.
  const angle = tilt * Math.PI / 180;
  const across = Math.cos(angle), down = Math.sin(angle);
  const wide = a.build === 'stocky' ? 1.18 : a.build === 'lean' ? 0.91 : 1;
  const chest = a.reference ? 0 : a.build === 'stocky' ? 0.24 : a.build === 'lean' ? -0.18 : 0;
  const { top: j, trim: t, pipe: w, skin: s } = c;
  const { f, g, l, r } = tools(b, 0, 0, (x, y) => {
    const u = y / 43;
    // Shape the upper sides of the shirt while keeping its collar and hem attached.
    const side = Math.sign(x) * Math.max(0, Math.abs(x) - 7);
    const shoulder = Math.max(0, 1 - Math.abs(y - 12) / 27);
    const localX = wide * x + side * shoulder * chest;
    return [
      neck[0] * (1 - u) + hip[0] * u + localX * across,
      neck[1] * (1 - u) + hip[1] * u + localX * down,
    ];
  });
  g(j[0], ink, -21, 6, -16, 1, -7, -1, 5, -2, 15, 1, 21, 6, 20, 18, 17, 30, 17, 39, 18, 43, 9, 45, -4, 44, -13, 43,
    -18, 41, -16, 36, -20, 23);
  f(j[1], -20, 7, -15, 2, -7, 0, 6, -1, 16, 3, 20, 7, 19, 19, 16, 29, 15, 38, 17, 42, 9, 43, -2, 43, -16, 40,
    -14, 37, -17, 22);
  f(j[2], -16, 8, -11, 2, 9, 1, 17, 5, 19, 10, 18, 20, 14, 27, 7, 33, 13, 32, 10, 35, 3, 38, -5, 37, -10, 32, -12, 25);
  f(j[3], -16, 6, -12, 2, -5, 1, 6, 2, 1, 4, -10, 5, -12, 8);
  f(j[3], 8, 5, 15, 4, 18, 9, 18, 12, 13, 9);
  f(j[0], -17, 22, -11, 31, -10, 35, -4, 40, -9, 39, -14, 34);
  f(j[0], -15, 40, -6, 42, 7, 43, 15, 41, 10, 44, -5, 44);
  l(j[1], -5, 32, 0, 34, 8, 34);
  l(j[3], -4, 33, 0, 35, 3, 35);
  l(j[1], 14, 28, 10, 30, 5, 30);
  l(j[3], 10, 29, 13, 26);
  l(j[2], -8, 39, 2, 41, 7, 41);
  l(j[1], 15, 20, 16, 26);
  r(j[3], -11, 28, 2);
  if (facing === 'back') {
    // A plain shirt has a self-coloured yoke. Keep the contrasting seam.
    f(c.pattern === 'plain' ? j[1] : t[1], -17, 6, -10, 2, 12, 2, 19, 7, 15, 9, -14, 10);
    l(w[2], -15, 7, -7, 8, 9, 7, 15, 6);
    // The number has clear space on every back, including the narrow side of a turn.
    if (c.pattern === 'hoops') {
      f(t[1], -14, 34, 4, 36, 14, 32, 14, 37, 6, 40, -5, 40, -14, 38);
      l(t[2], -13, 35, 3, 37, 14, 33);
      l(w[2], -13, 36, 3, 38, 14, 35);
    } else if (c.pattern === 'stripes') {
      for (const x of [-12, -4, 4, 12]) {
        f(t[2], x - 1, 34, x + 2, 34, x + 1, 40, x - 2, 40);
        l(w[2], x, 34, x - 1, 40);
      }
    }
    return;
  }
  const v = facing === 'side' ? 12 : 4 + twist;
  if (c.pattern === 'v') {
    f(t[1], -17, 5, -12, 2, v, 15, 15, 3, 19, 8, 19, 15, v, 30, -4, 24, -15, 14);
    f(t[2], -16, 4, -12, 2, v, 15, 15, 3, 19, 8, 18, 14, v, 28, -4, 22, -15, 13);
    f(w[1], -15, 4, -12, 3, v, 17, 16, 5, 19, 8, 18, 11, v, 26, -13, 12);
    f(w[2], -13, 4, -11, 4, v, 17, 16, 5, 18, 7, 17, 11, v, 24, -12, 11);
    l(w[3], -10, 7, v, 19, 16, 7);
    l(t[3], -9, 4, v, 15, 14, 4);
    l(t[1], -10, 16, v, 28, 15, 17);
  } else if (c.pattern === 'hoops') {
    for (const y of [10, 22, 33]) {
      const left = y === 33 ? -14 : -16;
      const right = y === 33 ? 14 : y === 22 ? 16 : 19;
      f(t[1], left, y, -5, y + 1, 6, y + 2, right, y - 1, right - 1, y + 4, 7, y + 6, -6, y + 6, left, y + 4);
      f(t[2], left + 4, y, -5, y + 1, 6, y + 2, right - 1, y, right - 1, y + 3, 6, y + 5, -4, y + 5, left + 5, y + 4);
      l(w[2], left, y + 1, 2, y + 3, 8, y + 3, right - 1, y + 1);
    }
  } else if (c.pattern === 'stripes') {
    // Bend the edges at the waist. Keep the side stripe within the seam.
    for (const x of [-11, -3, 5, 13]) {
      const lean = facing === 'side' ? 2 : 1;
      f(t[1], x - 2, 5, x + 1, 5, x + 1 - lean, 40, x - 2 - lean, 39);
      f(t[2], x - 1, 6, x + 1, 6, x + 1 - lean, 34, x - 1 - lean, 35);
      l(w[2], x, 6, x - lean, 38);
    }
  } else if (c.pattern === 'sleeves') {
    for (const [i, colour] of [w[2], t[2], t[2], w[1]].entries()) {
      l(colour, -16, 20 + i, 6, 22 + i, 16, 20 + i);
    }
  }
  // Ribbed V neck and a small invented diamond badge.
  f(t[1], -11, 2, -8, 0, 10, 0, 13, 3, v, 15);
  f(t[2], -9, 1, 11, 1, 12, 3, v, 13);
  f(w[2], -9, 1, 11, 1, 11, 3, v, 11);
  f(s[0], -7, -5, 7, -7, 10, 3, v, 9, -7, 3);
  f(s[1], -6, -4, 6, -4, 9, 3, v, 7, -3, 4);
  f(s[2], -2, -4, 7, -4, 7, 3, v, 6);
  if (facing === 'side') return;
  g(j[2], j[0], -9, 13, -3, 14, -3, 18, -6, 21, -9, 18);
  l(w[2], -8, 14, -8, 17, -6, 19, -4, 17, -4, 15);
  r(w[3], -7, 15, 3);
  r(t[2], -7, 16, 2, 1);
  g(t[2], j[0], 10, 14, 14, 11, 17, 13, 17, 17, 14, 20, 10, 17);
  l(w[2], 11, 14, 14, 17, 16, 14);
  r(w[2], 13, 13, 2, 2);
}
