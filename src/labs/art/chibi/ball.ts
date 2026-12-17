import { PixelBuffer, tools, type Colour, type P, ink, sum } from './ink';
import { turn } from './limbs';

// The elbow stays outside the ribs. The wrist curls around the front of
// the chest, so only the outer end of the oval peeks past the upper arm.
export function rearGrip(shoulder: P, centre: P) {
  return { shoulder, elbow: sum(centre, 0, 6), wrist: sum(centre, 9, 2) };
}

export function ball(b: PixelBuffer, at: P, angle: number, compactTip = false) {
  const { f, g, l, r } = tools(b, 0, 0, turn(at, angle));
  const edge = 0x34404b,
    green = 0x309960,
    light = 0x80ce6b;
  g(edge, ink, -18, 0, -16, -4, -10, -9, -5, -11, 4, -11, 10, -9, 16, -5, 18, -2, 18, 2, 14, 6, 8, 10, 0, 11, -7, 10,
    -13, 7, -17, 3);
  f(0x879592, -17, -1, -14, -5, -8, -9, -1, -10, 7, -9, 14, -6, 17, -3, 17, 1, 12, 6, 6, 9, -1, 10, -9, 8, -15, 4);
  f(0xdadcd4, -16, -2, -11, -7, -4, -10, 5, -10, 11, -7, 16, -4, 16, 0, 10, 5, 1, 8, -7, 7, -14, 4, -16, 1);
  f(0xfff9e7, -16, -1, -13, -5, -8, -8, 0, -10, 8, -8, 15, -5, 14, -2, 7, 3, -1, 5, -10, 5);
  l(0xffffff, -10, -6, -4, -8, 4, -8, 10, -6);
  f(green, 4, -9, 10, -7, 14, -4, 15, -1, 9, 5, 4, 6, 10, 1, 11, -4);
  l(light, 7, -7, 12, -4, 13, -1, 9, 3);
  // Keep the green panel legible on the exposed tip.
  if (compactTip) f(green, 8, -6, 14, -4, 16, -1, 11, 4, 7, 5, 10, 0);
  f(0x187357, -15, 0, -9, -6, -5, -8, -10, -5, -12, 0, -7, 5, -12, 3);
  l(green, -14, -1, -9, -6);
  l(0x788888, -13, 4, -5, 7, 2, 7, 10, 5, 14, 3);
  l(edge, -7, -4, 0, -5, 6, -4);
  for (let x = -5; x < 6; x += 2) r(0x566267, x, -6 + Math.floor(Math.abs(x) / 4), 1, 3);
  r(0xf7f6e6, -6, -4, 1, 2);
}

// Hand resting across the front panel with a negative gap at the thumb.
export function grasp(b: PixelBuffer, at: P, c: Colour, angle: number) {
  const { f, g, l, r } = tools(b, 0, 0, turn(at, angle));
  const { skin: s } = c;
  g(s[1], s[0], -4, -3, 0, -6, 4, -7, 11, -7, 13, -6, 12, -4, 7, -3, 9, 0, 14, 1, 15, 2, 14, 4, 12, 4, 11, 6, 8, 6,
    7, 8, 4, 8, 2, 7, 0, 7, -4, 4);
  f(s[2], -3, -4, 1, -6, 11, -6, 12, -5, 6, -4, 6, -1, 9, 1, 14, 2, 12, 3, 8, 2, 10, 5, 7, 5, 4, 3, 6, 6, 3, 6, -2, 3);
  f(s[3], -3, -3, 1, -5, 10, -6, 10, -5, 5, -4, 5, -1, 7, 2, 4, 1, 3, 3, -1, 2);
  l(s[4], 0, -5, 7, -6);
  l(s[0], 9, 3, 12, 4);
  l(s[0], 6, 4, 8, 6);
  l(s[0], 2, 4, 4, 7);
  r(s[3], 10, 1, 3);
  r(s[4], 1, -4, 2);
}
