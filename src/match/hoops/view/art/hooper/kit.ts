// src/match/hoops/view/art/hooper/kit.ts — what a basketball player wears, in the rugby
// match's chibi style: a singlet with bare shoulders, long shorts, crew socks and
// high-top sneakers, and the ball. The body under them (forearms, hands, heads, skin and
// cloth ramps) is the rugby players' own, imported from labs/art/chibi; only what a
// footy player doesn't wear is painted here. Everything is drawn at four texels to a
// match pixel, joint to joint, and reduced once by the composer (body.ts).
import { drawText, textWidth } from '../../../../../art/match/font';
import { luminance } from '../../../../../art/match/kit';
import { chalk, ink, mix, PixelBuffer, tools, type Colour, type P, type Ramp } from '../../../../../labs/art/chibi/ink';
import type { ChibiLook } from '../../../../../labs/art/chibi/identity';
import { turn, type Leg } from '../../../../../labs/art/chibi/limbs';
import type { View } from './picture';

/** A brush whose y runs from `p` to `q` over `height` units and whose x runs across the limb. */
function bone(b: PixelBuffer, p: P, q: P, height: number, start: number, end = start) {
  const u = q[0] - p[0];
  const v = q[1] - p[1];
  const length = Math.max(0.01, Math.hypot(u, v));
  return tools(b, 0, 0, (x, y) => {
    const along = Math.min(1, Math.max(0, y / height));
    const across = (start + (end - start) * along) / length;
    return [p[0] + x * v * across + (y * u) / height, p[1] - x * u * across + (y * v) / height];
  });
}

/** A bare arm from the shoulder to the elbow: the deltoid's cap, then the biceps. */
export function bareArm(b: PixelBuffer, p: P, q: P, c: Colour, a: ChibiLook): void {
  const width = a.build === 'stocky' ? 1.24 : a.build === 'lean' ? 0.94 : 1.04;
  const shoulder = a.build === 'stocky' ? 1.32 : a.build === 'lean' ? 0.9 : 1.06;
  const { f, g, l } = bone(b, p, q, 21, shoulder, width);
  const s = c.skin;
  g(s[1], s[0], -8, -2, -5, -7, 1, -8, 6, -6, 8, 0, 8, 9, 6, 15, 6, 22, 3, 25, -3, 25, -6, 22, -8, 15, -9, 6);
  f(s[2], -7, 0, -4, -5, 1, -6, 5, -4, 7, 2, 7, 10, 5, 15, 4, 21, 1, 23, -3, 23, -6, 18, -7, 12);
  f(s[3], -6, 1, -3, -4, 1, -5, 4, -1, 5, 5, 4, 11, 2, 18, -4, 20, -6, 13);
  f(s[4], -4, -1, -1, -3, 1, -1, -1, 3, -4, 4);
  l(s[1], 6, 9, 4, 13, 0, 14);
  l(s[2], 3, 7, 5, 10);
}

/** The collar and hem are pinned to the neck and the hip, as the rugby jersey's are. */
function cloth(b: PixelBuffer, hip: P, neck: P, a: ChibiLook, tilt: number) {
  const angle = (tilt * Math.PI) / 180;
  const across = Math.cos(angle);
  const down = Math.sin(angle);
  const wide = a.build === 'stocky' ? 1.18 : a.build === 'lean' ? 0.91 : 1;
  const chest = a.build === 'stocky' ? 0.24 : a.build === 'lean' ? -0.18 : 0;
  return tools(b, 0, 0, (x, y) => {
    const u = y / 43;
    const side = Math.sign(x) * Math.max(0, Math.abs(x) - 7);
    const at = wide * x + side * Math.max(0, 1 - Math.abs(y - 12) / 27) * chest;
    return [neck[0] * (1 - u) + hip[0] * u + at * across, neck[1] * (1 - u) + hip[1] * u + at * down];
  });
}

/** The singlet, tucked in: straps over bare shoulders, piped neck and armholes, a side panel. */
export function singlet(b: PixelBuffer, hip: P, neck: P, c: Colour, a: ChibiLook, view: View, twist = 0, tilt = 0): void {
  const { top: j, trim: t, skin: s, pants: p } = c;
  const { f, g, l, r } = cloth(b, hip, neck, a, tilt);
  // Shoulders and the top of the chest, bare.
  g(s[1], s[0], -20, 8, -16, 2, -7, -2, 6, -3, 15, 1, 20, 8, 19, 20, -18, 20);
  f(s[2], -17, 8, -12, 2, 8, 0, 16, 4, 18, 11, 17, 18, -14, 18);
  f(s[3], -15, 6, -11, 3, -8, 3, -10, 9, -15, 11);
  // The singlet: cut in at the armholes, straight to the waistband.
  g(j[1], ink, -14, 1, -7, -1, 7, -2, 14, 1, 14, 9, 16, 15, 19, 18, 17, 30, 17, 39, 17, 43, 9, 45, -4, 44, -13, 43, -17, 41, -16, 36, -19, 19, -16, 15, -14, 9);
  f(j[2], -11, 2, 12, 2, 12, 10, 15, 17, 16, 21, 13, 28, 7, 33, 13, 32, 11, 39, -9, 39, -11, 32, -13, 22, -12, 14);
  f(j[3], -11, 3, -7, 3, -9, 10, -9, 17, -12, 19, -12, 12);
  f(j[3], 9, 4, 11, 4, 11, 11, 14, 17, 12, 18, 9, 13);
  // Folds pulling in to the waistband.
  f(j[1], -14, 24, -10, 32, -9, 37, -13, 37);
  l(j[1], -5, 33, 1, 35, 8, 34);
  l(j[3], -4, 34, 1, 36, 4, 36);
  l(j[1], 14, 27, 10, 30);
  // Side panels in the trim, piped.
  f(t[1], -18, 19, -15, 20, -13, 30, -13, 41, -16, 41, -15, 35);
  l(t[2], -16, 21, -14, 31, -14, 40);
  f(t[2], 18, 20, 16, 21, 15, 30, 14, 41, 16, 41, 16, 30);
  // Piping round the armholes.
  for (const dx of [0, 1]) {
    l(t[2], -13 + dx, 1, -13 + dx, 9, -15 + dx, 15, -18 + dx, 18);
    l(t[2], 13 - dx, 1, 13 - dx, 9, 15 - dx, 15, 18 - dx, 18);
  }
  if (view === 'back') {
    f(t[2], -9, 0, 9, -1, 9, 2, 4, 4, -4, 4, -9, 2);
    f(s[1], -7, -3, 7, -4, 7, 0, 3, 2, -3, 2, -7, 0);
  } else {
    const v = view === 'side' ? 9 : 3 + twist;
    f(t[1], -10, 0, 11, -1, 12, 4, v + 4, 12, v - 3, 12, -9, 4);
    f(t[2], -9, 0, 11, -1, 11, 4, v + 3, 11, v - 3, 11, -8, 4);
    f(s[1], -7, -5, 8, -6, 9, 3, v + 2, 9, v - 2, 9, -6, 3);
    f(s[2], -3, -4, 7, -5, 8, 2, v + 1, 7, v - 1, 7);
  }
  // Waistband over the tucked hem.
  g(p[1], ink, -18, 38, -6, 40, 6, 40, 17, 38, 18, 45, 8, 47, -5, 47, -18, 45);
  f(p[2], -14, 40, -5, 42, 6, 42, 16, 40, 16, 44, 6, 46, -5, 46, -15, 44);
  f(t[2], -16, 39, -6, 41, 6, 41, 16, 39, 16, 41, 6, 43, -6, 43, -16, 41);
  if (view !== 'back') {
    l(chalk, 2, 44, 1, 48);
    l(chalk, 5, 44, 6, 47);
  }
  r(j[3], -10, 27, 2);
}

/** A singlet brighter than this (0 to 255) takes dark digits. */
export const LIGHT_SINGLET = 150;

/**
 * The player's number, in blocks two texels square so it survives the reduction intact:
 * twelve texels wide and twenty tall for one digit. `left` letters it backwards, because
 * the whole frame is mirrored afterwards. Cream on a dark backing, or on a light singlet dark
 * digits on the shirt: a dark backing behind two of them would cover the club's colour.
 */
export function printNumber(b: PixelBuffer, number: number, at: P, shirt: Ramp, trim: Ramp, left: boolean, tilt = 0): void {
  const label = String(number);
  const dx = label.length === 1 ? 4 : 3;
  const dy = 4;
  const span = textWidth(label) * dx;
  const x0 = 2 * Math.round((at[0] - span / 2) / 2);
  const y0 = 2 * Math.round((at[1] - 2.5 * dy) / 2);
  const slope = Math.tan((tilt * Math.PI) / 180);
  const stamp = (colour: number, margin: number): void => {
    drawText(label, (x, y) => {
      const u = left ? span - (x + 1) * dx : x * dx;
      const drift = 2 * Math.round((slope * (u - span / 2)) / 2);
      for (let row = -margin; row < dy + margin; row++) {
        for (let col = -margin; col < dx + margin; col++) {
          const px = x0 + u + col;
          const py = y0 + y * dy + row + drift;
          if (b.get(px, py).alpha) b.set(px, py, colour);
        }
      }
    });
  };
  if (luminance(shirt[2]) > LIGHT_SINGLET) {
    // Backed in the shirt itself, so a dark collar does not run into them.
    // Leave room for the club colour around two digits on a lean chest.
    stamp(shirt[2], label.length > 1 ? 3 : 2);
    stamp(mix(shirt[0], ink, 0.75), 0);
    return;
  }
  stamp(mix(shirt[0], ink, 0.35), 2);
  stamp(trim[2] === chalk ? chalk : 0xfff9df, 0);
}

/** A high-top, side on: collar, laces, a contrast flash, a white midsole and a gum outsole. */
function sneaker(b: PixelBuffer, at: P, angle: number, c: Colour): void {
  const { f, g, l, r } = tools(b, 0, 0, turn(at, angle));
  const [deep, shade, base, light, glint] = c.boot;
  const sole = c.boot[2] === 0xf3eee0 ? 0xd9d3e0 : 0xf6f1ee;
  g(sole, ink, -7, -6, -3, -7, 3, -8, 6, -6, 8, -2, 12, 0, 17, 1, 19, 4, 19, 8, 17, 10, -6, 10, -8, 8, -8, 2);
  f(shade, -6, -5, -2, -6, 3, -7, 6, -4, 8, -1, 12, 1, 17, 2, 18, 5, -7, 5, -7, 1);
  f(base, -5, -4, -1, -5, 3, -5, 6, -2, 9, 1, 15, 2, 17, 4, 4, 4, -6, 4, -5, 0);
  f(light, 9, 1, 14, 2, 17, 4, 12, 4);
  f(light, -5, -4, -2, -5, -3, 1, -5, 3);
  l(glint, 11, 2, 14, 3);
  // Flash along the quarter and the collar's padding.
  f(c.trim[2], -5, 3, 1, 3, 5, -1, 6, 1, 3, 4, -5, 4);
  l(deep, -6, -5, -1, -6, 4, -6);
  for (const [x, y] of [[4, -4], [6, -2], [8, 0]] as const) l(chalk, x, y, x + 2, y - 1);
  l(shade, -7, 6, 6, 7, 18, 6);
  l(0xc08a58, -6, 9, 16, 9);
  r(mix(sole, 0x9088a0, 0.4), 6, 8, 8);
}

/** From behind: the heel counter and pull tab, then the tread as he comes up on his toes. */
function heel(b: PixelBuffer, at: P, angle: number, c: Colour): void {
  const { g, f, l, r } = tools(b, ...at);
  const [deep, shade, base, light, glint] = c.boot;
  const roll = Math.min(1, Math.max(0, angle / 80));
  const toe = Math.round(5 - 2 * roll);
  const end = Math.round(3 + 14 * roll);
  const rim = Math.round(6 - 8 * roll);
  g(shade, ink, -7, -6, -4, -8, 2, -7, 6, -7, toe + 5, end - 5, toe + 6, end, toe + 2, end + 3, 2, 9, -5, 9, -8, 6);
  f(base, -6, -5, 2, -5, 6, -6, toe + 4, end - 4, toe + 4, end - 1, 4, 5, -5, 5);
  f(light, 1, -4, 5, -5, toe + 3, end - 4, 5, 1);
  f(c.trim[2], -2, -6, 1, -6, 1, 1, -2, 1);
  l(deep, -6, -5, -2, -4, 5, -6);
  r(glint, -4, -3, 2, 2);
  if (roll < 0.2) {
    g(0xf6f1ee, ink, -8, 5, toe + 5, 4, toe + 5, end + 4, 3, 10, -7, 10);
    l(0xc08a58, -6, 9, 4, 9);
    return;
  }
  g(0xf6f1ee, ink, -7, rim, -4, rim - 2, 2, rim - 2, 5, rim, toe + 5, end - 5, toe + 5, end, toe + 2, end + 2, toe - 5, end + 2, toe - 8, end - 1, -6, rim + 4);
  f(0xc08a58, -4, rim + 1, 2, rim, toe + 3, end - 4, toe + 1, end, toe - 4, end, toe - 6, end - 2);
  if (roll > 0.5) for (const y of [rim + 4, rim + 8]) l(0x8a5a38, -3, y, toe + 2, y);
}

/** One leg: shin, crew sock and sneaker under a long, loose leg of the shorts. */
export function hoopsLeg(b: PixelBuffer, leg: Leg, c: Colour, a: ChibiLook, near: boolean): void {
  const { skin: s, sock: k, trim: t, pants: p } = c;
  const width = a.build === 'stocky' ? 1.18 : a.build === 'lean' ? 0.88 : 1;
  const thigh = a.build === 'stocky' ? 1.32 : a.build === 'lean' ? 0.88 : 1.04;
  const low = bone(b, leg.knee, leg.ankle, 22, width);
  low.g(s[1], ink, -6, -3, -3, -6, 3, -6, 6, -3, 7, 3, 6, 9, 4, 20, 2, 23, -4, 21, -6, 11, -7, 5);
  low.f(s[2], -5, -2, 2, -5, 5, -2, 6, 3, 5, 10, 0, 13, -4, 11);
  low.f(s[3], -2, -3, 3, -3, 5, 2, 4, 8, 1, 10, -3, 6);
  low.l(s[4], 2, -1, 4, 0, 4, 3);
  low.g(k[1], k[0], -6, 11, -2, 12, 3, 12, 6, 11, 5, 18, 5, 23, -5, 23, -6, 17);
  low.f(k[2], -4, 12, 1, 13, 5, 12, 4, 18, 4, 22, -2, 22, -3, 17);
  low.f(t[2], -6, 13, -1, 14, 6, 13, 5, 15, 1, 16, -5, 15);
  if (leg.rear) heel(b, leg.ankle, leg.angle, c);
  else sneaker(b, leg.ankle, leg.angle, c);

  const q = bone(b, leg.hip, leg.knee, 23, thigh);
  q.g(p[1], p[0], -10, -4, -5, -8, 5, -8, 10, -2, 11, 9, 12, 21, 7, 25, -1, 26, -9, 25, -13, 22, -11, 9);
  q.f(p[2], -6, -4, 4, -7, 9, -2, 10, 9, 11, 20, 6, 23, -1, 24, -7, 23, -8, 10);
  q.f(p[3], 0, -3, 5, -5, 8, 1, 8, 9, 9, 18, 5, 20, 3, 10);
  q.f(p[1], -9, 2, -5, 6, -4, 16, -8, 21, -11, 20);
  q.l(p[1], 3, 8, 5, 14, 4, 21);
  // Side stripe and hem in the trim.
  if (near) {
    q.f(t[2], -8, -3, -5, -4, -6, 8, -7, 22, -11, 22, -9, 9);
    q.l(t[1], -9, 6, -10, 21);
  }
  q.f(t[2], -12, 21, -2, 23, 6, 22, 11, 19, 11, 21, 6, 24, -2, 25, -12, 23);
  q.l(p[0], -12, 23, -1, 26, 7, 25, 12, 21);
}

/** The seat of the shorts between the two legs. */
export function seat(b: PixelBuffer, hip: P, c: Colour, a: ChibiLook): void {
  const { f, g } = tools(b, ...hip);
  const w = a.build === 'stocky' ? 20 : a.build === 'lean' ? 15 : 17;
  g(c.pants[1], ink, -w, -6, w - 2, -5, w, 5, 9, 13, -11, 12, -w, 5);
  f(c.pants[2], -w + 5, -4, w - 3, -4, w - 2, 5, 9, 10, -9, 9);
}

/** The ball's radius in drawing texels: 15 match-texture pixels across with its edge. */
export const BALL_R = 14;
const LEATHER: Ramp = [0x7c2f16, 0xb84d18, 0xe8761f, 0xfb9a3c, 0xffcf8a];
const SEAM = 0x4a1f16;

/** A lit basketball turned by `spin` (radians) about its axle, which leans a little. */
export function basketball(b: PixelBuffer, at: P, spin: number): void {
  const [cx, cy] = [Math.round(at[0]), Math.round(at[1])];
  const edge = BALL_R + 1.6;
  const lean = -0.42;
  const [cl, sl, cs, ss] = [Math.cos(lean), Math.sin(lean), Math.cos(spin), Math.sin(spin)];
  for (let y = -BALL_R - 2; y <= BALL_R + 1; y++) {
    for (let x = -BALL_R - 2; x <= BALL_R + 1; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const d = Math.hypot(px, py);
      if (d > edge) continue;
      if (d > BALL_R) {
        b.set(cx + x, cy + y, ink);
        continue;
      }
      const u = px / BALL_R;
      const v = py / BALL_R;
      const w = Math.sqrt(Math.max(0, 1 - u * u - v * v));
      const lit = -u * 0.45 - v * 0.62 + w * 0.64;
      const tone = lit > 0.93 ? 4 : lit > 0.6 ? 3 : lit > 0.12 ? 2 : lit > -0.3 ? 1 : 0;
      // Into the ball's own frame: the axle's lean, then the turn about it.
      const x1 = u * cl - v * sl;
      const y1 = u * sl + v * cl;
      const x2 = x1 * cs + w * ss;
      const z2 = -x1 * ss + w * cs;
      const seam = Math.abs(y1) < 0.075 || Math.abs(x2) < 0.075 || Math.abs(Math.abs(z2) - 0.62 - 0.3 * y1 * y1) < 0.062;
      b.set(cx + x, cy + y, seam ? SEAM : LEATHER[tone]!);
    }
  }
}
