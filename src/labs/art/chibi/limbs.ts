import { PixelBuffer, tools, type P, type Ramp, type Colour, ink, chalk, cloth, mix } from './ink';
import type { ChibiLook } from './identity';

export function turn(p: P, degrees: number) {
  const t = (degrees * Math.PI) / 180,
    c = Math.cos(t),
    s = Math.sin(t);
  return (x: number, y: number): P => [p[0] + x * c - y * s, p[1] + x * s + y * c];
}
function bone(b: PixelBuffer, p: P, q: P, height: number, start: number, end = start) {
  const u = q[0] - p[0],
    v = q[1] - p[1],
    length = Math.max(0.01, Math.hypot(u, v));
  return tools(b, 0, 0, (x, y) => {
    const along = Math.min(1, Math.max(0, y / height));
    const across = (start + (end - start) * along) / length;
    return [p[0] + x * v * across + (y * u) / height, p[1] - x * u * across + (y * v) / height];
  });
}
export function distant(c: Colour) {
  const dim = (r: Ramp): Ramp => r.map(a => mix(a, 0x301329, 0.19)) as Ramp;
  return {
    skin: dim(c.skin),
    hair: c.hair,
    boot: dim(c.boot),
    bootStripe: mix(c.bootStripe, 0x301329, 0.19),
    pants: dim(c.pants),
    sleeve: dim(c.sleeve),
    cuff: dim(c.cuff),
    sock: dim(c.sock),
    hoop: dim(c.hoop),
    pattern: c.pattern,
    top: dim(c.top),
    trim: dim(c.trim),
    pipe: dim(c.pipe),
  };
}

// Cleats are a separate rigid piece. Toe tips, instep, eyelets and a studded outsole.
export function boot(b: PixelBuffer, at: P, angle: number, col: Colour, left = false) {
  const rotate = turn(at, angle);
  const { f, g, l, r } = tools(b, 0, 0, left ? (x, y) => rotate(-x, y) : rotate);
  const [deep, shade, base, light, glint] = col.boot;
  const stripe = col.boot[2] === 0x293449 ? chalk : col.bootStripe;
  g(0x4f3a3c, ink, -7, -3, -3, -2, 3, -4, 7, -2, 9, 0, 16, 1, 18, 3, 18, 6, 16, 7, 15, 9, 13, 9, 13, 8, 10, 8, 9, 10,
    7, 10, 7, 8, 0, 8, -1, 10, -3, 10, -3, 8, -6, 8, -7, 6);
  f(shade, -6, -3, -1, -1, 3, -4, 10, 1, 16, 2, 17, 3, 17, 5, 13, 6, -4, 6, -6, 5);
  f(base, -5, -2, -2, 0, 4, -3, 10, 1, 15, 1, 17, 3, 14, 5, 8, 4, 4, 4, -3, 3);
  f(light, 2, -1, 5, -2, 9, 1, 15, 2, 17, 3, 12, 3, 7, 2);
  f(stripe, -5, 2, 0, 2, 7, 0, 8, 1, 2, 4, -5, 4);
  l(stripe, 0, 5, 3, 2, 6, 3);
  l(deep, -6, 5, 0, 6, 9, 6, 17, 5);
  l(0x915e42, -4, 7, 6, 7, 10, 6, 16, 6);
  r(glint, 12, 2, 4);
  r(glint, -5, 0, 2);
  r(shade, -4, 6, 2);
  for (const [x, y] of [
    [4, -3],
    [6, -2],
    [8, -1],
  ]) {
    l(ink, x, y, x - 1, y + 2);
    l(chalk, x + 1, y, x, y + 2);
  }
  r(0xc68b60, -3, 8);
  r(0xc68b60, 7, 8);
  r(0xc68b60, 14, 7);
}

// The heel cup faces us at contact. As the foot rolls onto its toe the
// underside opens towards the camera, showing two rows of studs.
function rearBoot(b: PixelBuffer, at: P, angle: number, col: Colour) {
  const [deep, shade, base, light, glint] = col.boot;
  const { g, f, l, r } = tools(b, ...at);
  const roll = Math.min(1, Math.max(0, angle / 80));
  const toe = Math.round(5 - 2 * roll);
  const end = Math.round(3 + 14 * roll);
  const rim = Math.round(6 - 8 * roll);
  g(shade, ink, -7, -3, -4, -5, 2, -4, 6, -5, toe + 5, end - 5,
    toe + 5, end, toe, end + 2, 2, 9, -5, 8, -8, 5);
  f(base, -6, -3, 2, -2, 6, -4, toe + 4, end - 4, toe + 4, end - 1, 4, 4, -5, 5);
  f(light, 1, -1, 5, -3, toe + 3, end - 4, 5, 1);
  l(deep, -6, -3, -2, -2, 4, -3);
  f(col.bootStripe, -6, 0, -3, 1, 3, 0, 7, -2, 4, 2, -5, 3);
  f(light, -6, -2, -1, 0, 5, -2, 5, 3, 2, 5, -4, 5, -6, 3);
  l(deep, -6, 1, -1, 3, 5, 1);
  r(glint, -3, -2, 4, 3);
  if (roll < .2) {
    l(ink, -6, 6, 3, 6, toe + 4, end - 1);
    l(0x915e42, -5, 7, 3, 7, toe + 4, end);
    r(ink, -5, 8, 3, 3);
    r(ink, 2, 8, 3, 3);
    r(ink, toe + 1, end + 2, 3, 2);
    return;
  }
  g(0x513741, ink, -7, rim, -4, rim - 2, 2, rim - 2, 5, rim, toe + 5, end - 5,
    toe + 5, end, toe + 2, end + 2, toe - 5, end + 2, toe - 8, end - 1, -6, rim + 4);
  l(0x946048, -6, rim, -3, rim - 1, 2, rim - 1, 4, rim + 1);
  if (roll > .5) {
    f(0x775045, -4, rim + 4, 3, rim + 4, toe + 3, end - 5, toe - 5, end - 5);
    l(ink, -2, rim + 4, 1, rim + 4, toe - 1, end - 5);
  }
  for (const [x, y] of [[-5, rim], [1, rim], [toe - 6, end - 3], [toe, end - 3]]) {
    r(ink, x - 1, y, 5, 4);
    r(0xe2ad75, x, y, 3, 3);
  }
}

export interface Leg {
  hip: P;
  knee: P;
  ankle: P;
  angle: number;
  left?: boolean;
  rear?: true;
  sockOnly?: boolean;
}
export function leg(b: PixelBuffer, l: Leg, col: Colour, a: ChibiLook, front: boolean) {
  const { skin: s, sock: j, hoop: t, pipe: w, pants: p } = col;
  const width = a.build === 'stocky' ? 1.16 : a.build === 'lean' ? 0.89 : 1;
  const calf = a.reference ? width : a.build === 'stocky' ? 1.27 : a.build === 'lean' ? 0.82 : 1;
  const thigh = a.reference ? width : a.build === 'stocky' ? 1.37 : a.build === 'lean' ? 0.81 : 1;
  const low = bone(b, l.knee, l.ankle, 22, calf, width);
  // Shin and turned-down sock. The edge bands follow the shin, not screen Y.
  low.g(s[1], ink, -6, -2, -3, -6, 3, -6, 6, -2, 7, 3, 6, 8, 4, 20, 2, 23, -4, 21, -6, 10, -7, 6);
  low.f(s[2], -5, -2, 2, -5, 5, -2, 6, 3, 4, 9, 0, 9, -4, 7);
  low.f(s[3], -1, -3, 3, -3, 6, 1, 5, 5, 1, 6, -3, 4, -2, 2);
  low.l(s[4], 2, -2, 4, -1, 5, 1);
  low.g(j[1], j[0], -7, 5, -3, 6, 3, 6, 6, 5, 6, 12, 4, 19, 5, 22, -5, 22, -6, 15, -7, 12);
  low.f(j[2], -4, 7, 1, 7, 5, 6, 5, 12, 3, 18, 3, 21, -3, 21, -3, 17);
  low.f(t[2], -7, 6, -2, 7, 3, 7, 6, 6, 6, 8, 2, 9, -3, 9, -6, 8);
  low.f(w[2], -6, 10, 0, 11, 6, 10, 5, 12, 1, 13, -6, 12);
  // Plain clubs have a single hoop. The second band belongs to the other patterns.
  if (col.pattern !== 'plain') low.f(t[2], -6, 12, 1, 13, 5, 12, 5, 14, 2, 15, -5, 14);
  low.l(w[2], -5, 15, 1, 16, 5, 15);
  low.l(j[3], 3, 17, 2, 19);
  low.l(j[0], -6, 14, -5, 16, -5, 20);
  low.l(t[1], -6, 7, -3, 8);
  if (col.pattern !== 'plain') low.l(t[1], -5, 13, -3, 13);
  low.l(t[3], 1, 7, 4, 7);
  low.l(j[0], -5, 21, -1, 20, 4, 20);

  const q = bone(b, l.hip, l.knee, 23, thigh, width);
  if (l.rear) {
    // Taper the hamstrings into a shaded knee fold above the sock.
    q.g(s[1], s[0], -9, 2, 9, 1, 9, 12, 6, 21, 5, 24, -5, 24, -8, 18, -10, 10);
    q.f(s[2], -7, 10, 8, 9, 6, 18, 3, 22, -2, 20, -5, 22);
    q.f(s[3], -4, 12, 6, 10, 5, 16, 2, 19, -2, 18);
    q.l(s[0], -5, 23, -1, 22, 4, 23);
  } else {
    q.g(s[1], s[0], -9, 1, -6, -5, 4, -6, 9, -2, 9, 9, 7, 19, 6, 24, 4, 27, -1, 28, -6, 25, -8, 19, -10, 11);
    q.f(s[2], -8, 6, 7, 4, 8, 11, 6, 19, 6, 23, 4, 26, -2, 26, -6, 23, -7, 18);
    q.f(s[3], -2, 9, 7, 6, 7, 15, 5, 20, 6, 23, 4, 25, 0, 25, -3, 22, -4, 16);
    q.f(s[1], -7, 10, -4, 12, -3, 16, -7, 19);
    q.l(s[2], -4, 23, 0, 21, 3, 21);
    q.l(s[4], 4, 22, 5, 23);
    q.l(s[4], 6, 12, 5, 15);
  }
  if (front && a.legTape) {
    q.g(cloth[1], 0x965743, -8, 16, -3, 15, 3, 15, 7, 16, 7, 20, 4, 19, -2, 19, -7, 21);
    q.f(cloth[2], -5, 16, 4, 16, 6, 17, 6, 19, 3, 18, -4, 19);
    q.l(cloth[4], -2, 16, 4, 16);
    q.l(cloth[3], -3, 19, 4, 17);
    q.l(cloth[0], -6, 17, -5, 19);
  }
  q.g(p[1], p[0], -10, -4, -5, -8, 5, -8, 10, -2, 11, 9, 7, 12, 1, 13, -7, 13, -10, 11);
  q.f(p[2], -6, -4, 4, -7, 9, -2, 10, 8, 6, 10, 0, 11, -6, 10);
  q.f(p[3], -2, -2, 5, -5, 8, 0, 8, 5, 6, 8, -1, 8);
  q.f(p[1], -10, 1, -5, 4, -3, 8, -7, 7, -7, 11, -9, 10);
  q.l(p[0], -8, 11, -1, 12, 5, 11, 9, 9);
  q.f(col.top[2], -8, -3, -5, -5, -5, 3, -3, 11, -6, 11, -8, 7);
  q.l(col.trim[2], -5, -4, -4, 3, -2, 11);
  q.l(w[2], -6, -4, -6, 3, -4, 11);
  q.l(p[1], 5, 4, 7, 7, 8, 7);
  if (front) {
    q.r(col.top[1], 2, 6, 3, 1);
    q.r(col.trim[2], 3, 7, 2);
  }
  if (l.sockOnly) {
    const { g, f } = tools(b, 0, 0, turn(l.ankle, l.angle));
    g(col.sock[1], ink, -6,-4, 4,-4, 6,-1, 14,1, 15,5, 12,7, -5,6);
    f(col.sock[3], -5,-4, 3,-4, 5,0, 13,2, 13,4, 0,4, -5,2);
  } else if (l.rear) rearBoot(b, l.ankle, l.angle, col);
  else boot(b, l.ankle, l.angle, col, l.left);
}

function armBrush(b: PixelBuffer, p: P, q: P, a: ChibiLook) {
  const width = a.build === 'stocky' ? 1.21 : a.build === 'lean' ? 0.91 : 1;
  const shoulder = a.reference ? width : a.build === 'stocky' ? 1.45 : a.build === 'lean' ? 0.81 : 1;
  return bone(b, p, q, 21, shoulder, width);
}

/** Draw behind the shirt so its side masks the elbow as it swings forward.
 * The elbow drops mid-swing and rises again as it comes towards the camera. */
export function tuckedArm(b: PixelBuffer, arm: { shoulder: P; wrist: P }, c: Colour, a: ChibiLook, swing = 0) {
  const [x, y] = arm.shoulder;
  const top: P = [x - 4, y - 2 + 3 * swing];
  const elbow: P = [x + 8 - 20 * swing, y + 15 + 10 * swing * (1 - swing)];
  if (!swing) return sleeve(armBrush(b, top, elbow, a), c);
  forearm(b, elbow, arm.wrist, c, a);
  upperArm(b, top, elbow, c, a);
}

export function upperArm(b: PixelBuffer, p: P, q: P, c: Colour, a: ChibiLook) {
  const brush = armBrush(b, p, q, a);
  const { f, g, l } = brush;
  const s = c.skin;
  g(s[1], s[0], -6, -2, 1, -6, 7, -3, 8, 4, 8, 10, 6, 15, 6, 22, 3, 26, -3, 26, -6, 23, -8, 16, -9, 11);
  f(s[2], -7, 5, 7, 5, 7, 12, 5, 16, 4, 21, 1, 24, -3, 24, -6, 18, -7, 14);
  f(s[3], -6, 8, 5, 9, 6, 12, 4, 16, 2, 19, -4, 21, -6, 16);
  f(s[4], -5, 10, -1, 10, -2, 13, -5, 16);
  l(s[1], 6, 13, 4, 18, 1, 19);
  l(s[2], 3, 12, 4, 14);
  sleeve(brush, c);
}

function sleeve({ f, g, l, r }: ReturnType<typeof armBrush>, c: Colour) {
  const { sleeve: j, cuff: trim, pipe } = c;
  g(j[1], j[0], -9, 8, -10, 3, -9, -3, -5, -7, 2, -8, 8, -5, 10, 0, 9, 9, 4, 8, -3, 8);
  f(j[2], -9, 4, -7, -3, -3, -6, 3, -7, 7, -3, 8, 5, 4, 6, -4, 6);
  f(j[3], -8, 0, -5, -5, 1, -6, 6, -3, 1, -3, -4, -1);
  l(j[4], -5, -4, -2, -5, 2, -5);
  r(j[1], 5, 1, 2, 3);
  f(c.pattern === 'plain' ? j[2] : trim[2], -9, 5, -4, 4, 4, 5, 9, 7, 9, 9, 4, 7, -4, 6, -9, 7);
  l(pipe[2], -9, 4, -4, 3, 4, 4, 9, 6);
  l(c.pattern === 'plain' ? j[1] : trim[1], 7, 7, 9, 8);
  l(j[0], -9, 8, -5, 7, 3, 8, 8, 10);
  l(pipe[2], -3, -2, 1, -3, 3, 0, -1, 1);
  r(j[2], 0, -2, 1, 2);
}

export function forearm(b: PixelBuffer, p: P, q: P, c: Colour, a: ChibiLook) {
  const width = a.build === 'stocky' ? 1.22 : a.build === 'lean' ? 0.9 : 1;
  const { skin: s } = c;
  const { f, g, l } = bone(b, p, q, 18, width, a.reference ? width : 1);
  g(s[1], s[0], -6, 0, -4, -4, 3, -5, 6, -2, 7, 5, 5, 12, 4, 19, -4, 19, -5, 12, -7, 5);
  f(s[2], -5, -1, -1, -4, 3, -3, 5, 1, 6, 5, 4, 14, -3, 15, -5, 9);
  f(s[3], -4, -2, 1, -3, 4, 0, 3, 8, 1, 14, -3, 14, -5, 6);
  l(s[4], -3, -1, -4, 2, -4, 6);
  l(s[1], 6, 4, 4, 8, 4, 12);
  if (a.tape) {
    g(cloth[2], cloth[0], -6, 10, 2, 11, 6, 10, 5, 16, -5, 16);
    f(cloth[1], -6, 10, -3, 11, -2, 15, -5, 15);
    l(cloth[0], -5, 13, 4, 14);
    l(cloth[4], -3, 11, 2, 12, 5, 11);
    l(cloth[3], -2, 14, 4, 15);
  }
}

export function fist(b: PixelBuffer, at: P, angle: number, c: Colour) {
  const { f, g, l, r } = tools(b, 0, 0, turn(at, angle));
  const { skin: s } = c;
  g(s[2], s[0], -5, 1, -7, -2, -7, -7, -5, -10, -3, -10, -3, -12, 1, -13, 6, -11, 7, -9, 7, -3, 5, 0, 2, 3, -2, 3);
  f(s[3], -5, -8, -3, -9, -2, -11, 1, -12, 5, -10, 6, -7, 3, -4, 2, 0, -2, 0, -6, -4);
  f(s[1], -5, 0, -3, -3, 1, 0, 6, -4, 5, 0, 2, 2, -2, 2);
  l(s[0], -4, -10, -1, -7, -2, -4, -4, -6);
  l(s[0], -1, -8, 1, -10, 3, -10);
  l(s[0], 0, -5, 2, -7, 5, -7);
  l(s[0], 0, -2, 3, -4, 5, -4);
  l(s[4], -1, -11, 2, -11);
  r(s[4], 4, -9, 2);
  r(s[4], -6, -8, 2, 2);
}

/** A raised palm with a separate thumb and spread fingertips. The cupped
 * hand used to take the pass reads as a fist this far above the shoulder. */
export function callingHand(b: PixelBuffer, at: P, angle: number, c: Colour) {
  const { g, f, l } = tools(b, 0, 0, turn(at, angle));
  const s = c.skin;
  g(s[2], s[0], -4, 2, -7, -3, -11, -9, -10, -12, -8, -12, -5, -9,
    -7, -17, -5, -19, -3, -18, -1, -12, -1, -20, 2, -21, 3, -19, 3, -12,
    6, -18, 8, -17, 8, -14, 6, -9, 10, -13, 12, -11, 8, -4, 4, 2);
  f(s[3], -4, -7, -3, -11, 5, -10, 6, -5, 3, -1, -2, -1);
  l(s[4], -9, -10, -6, -6, -4, -5);
  l(s[4], -5, -16, -3, -10);
  l(s[4], 1, -18, 1, -10);
  l(s[1], -4, -3, -2, -6, 3, -7);
}

export function pointingHand(b: PixelBuffer, at: P, angle: number, c: Colour) {
  fist(b, at, angle, c);
  const { g, l } = tools(b, 0, 0, turn(at, angle));
  const s = c.skin;
  g(s[3], s[0], 1, -9, 1, -20, 2, -22, 5, -22, 6, -20, 6, -8);
  l(s[4], 2, -13, 2, -20, 4, -21);
}
