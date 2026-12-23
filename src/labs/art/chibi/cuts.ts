// The finer cuts within each haircut (#1616). Front and side share a crown, as the older cuts do.
// Behind, each cut sits on the bare scalp with its own neckline.
import { cutOf } from '../../../art/prototype/details';
import type { Facing } from '../../../art/prototype/player';
import type { ChibiLook } from './identity';
import { dye, ink, mix, tools, type Colour, type PixelBuffer } from './ink';

export const newCut = (a: ChibiLook) => a.reference ? undefined : cutOf(a);

const swing = (sway: number) => Math.min(3, Math.max(-3, sway));

/** Clippered sides that leave the ear clear. The top goes over them. */
function sides(b: PixelBuffer, c: Colour, strength: number, rear: boolean) {
  const { f, g, l, r } = tools(b);
  const [, , m, h] = c.skin, [edge, lo] = c.hair;
  const base = mix(m, lo, strength);
  if (rear) {
    // The clip runs down to a neckline, or a band would leave a bare patch shaped like a blank face.
    f(mix(m, lo, strength * .4), 5, 24, 51, 24, 51, 32, 44, 36, 42, 47, 36, 52, 24, 53, 14, 50, 7, 42);
    f(mix(m, lo, strength * .72), 5, 22, 51, 22, 50, 30, 43, 34, 41, 45, 34, 49, 23, 50, 13, 47, 6, 39);
    f(base, 5, 33, 4, 22, 8, 14, 16, 8, 24, 6, 36, 6, 45, 9, 51, 15, 53, 25, 49, 31, 42, 34, 40, 42, 32, 45, 21, 45, 11, 42);
    const grain = mix(base, edge, .38), light = mix(base, h, .2);
    for (const [x, y] of [[9, 35], [14, 39], [17, 33], [21, 42], [24, 36], [28, 40], [31, 34], [34, 42], [38, 37]] as const) {
      r(grain, x, y, 2);
      r(light, x + 2, y - 2);
    }
  } else {
    g(base, ink, 6, 31, 4, 22, 8, 14, 16, 8, 24, 6, 36, 6, 45, 9, 51, 15, 53, 24, 50, 25, 43, 21, 29, 20, 20, 23,
      15, 28, 14, 35, 12, 34, 9, 31);
    f(mix(base, h, .22), 9, 24, 14, 20, 20, 18, 15, 25, 12, 31);
    l(edge, 21, 21, 32, 19, 42, 20, 50, 24);
  }
}

/** Tight coils, lit from the upper left. */
function coils(b: PixelBuffer, c: Colour, at: readonly (readonly [number, number, number])[]) {
  const { l, r, oval } = tools(b);
  const [edge, lo, mid, hi] = c.hair;
  for (const [x, y, radius] of at) {
    oval(edge, x, y, radius, radius - 1);
    oval(lo, x, y - 1, radius - 1, Math.max(1, radius - 2));
    l(mid, x - radius + 2, y - 1, x - 1, y - radius + 2, x + 2, y - radius + 2);
    r(hi, x - 1, y - radius + 2, 2);
  }
}

/** A rope of hair with a stepped twist and a rounded end. */
function rope(b: PixelBuffer, c: Colour, x: number, top: number, end: number, width: number, drift: number) {
  const { r } = tools(b);
  const [edge, lo, mid, hi] = c.hair;
  for (let y = top; y <= end; y++) {
    const t = (y - top) / Math.max(1, end - top);
    // Leave two columns at the frame's edge for the rope's shadow and the outline.
    const at = Math.max(2, Math.round(x + drift * Math.max(0, t - .4) * 1.6));
    const cap = y === end ? 1 : 0;
    r(edge, at - 1 + cap, y, width + 2 - 2 * cap);
    if (cap) continue;
    // The twist climbs across the rope, so pale hair does not turn into a grid.
    for (let i = 0; i < width; i++) {
      const phase = (y - top + i) % 6;
      r(phase === 0 ? hi : phase < 4 ? mid : lo, at + i, y);
    }
  }
}

/** Hair that hangs behind the face, painted first. */
export function hairBehind(b: PixelBuffer, a: ChibiLook, c: Colour, sway: number) {
  const cut = newCut(a);
  const s = swing(sway);
  if (cut === 'perm') {
    coils(b, c, [[8, 34, 5], [6, 40, 5], [13, 42, 5], [7, 46 + s, 5], [15, 49 + s, 5], [9, 52 + s, 5]]);
  } else if (cut === 'locs') {
    for (const [i, end] of [47, 53, 56, 50].entries()) rope(b, c, 2 + i * 5, 26, end, 3, s);
    cuff(b, a, 2, 43);
  } else if (!a.reference && a.capHair) underCap(b, a, c, sway, 'front');
}

/** One bead on the outside rope. A row of light tips reads as teeth from behind (#1719). */
function cuff(b: PixelBuffer, a: ChibiLook, x: number, y: number) {
  const { r } = tools(b);
  const bead = dye(a.hairTie ?? 0xd9a657);
  r(bead[2], x, y, 3, 3);
  r(bead[4], x, y);
}

export function crownCut(b: PixelBuffer, a: ChibiLook, c: Colour, sway: number, facing: Facing): boolean {
  const cut = newCut(a);
  if (!cut) return false;
  if (facing === 'back') return true; // rearCut painted it before the ear.
  const { f, g, l, r } = tools(b);
  const [, , m, h, shine] = c.skin;
  const [edge, lo, mid, hi, tip] = c.hair;
  const side = facing === 'side';
  const s = swing(sway);
  switch (cut) {
    case 'crop':
      // Blunt, choppy fringe over a fade.
      sides(b, c, .5, false);
      g(lo, edge, 9, 21, 11, 13, 18, 7, 25, 6, 28, 4, 40, 4, 44, 6, 50, 9, 54, 16, 54, 25, 50, 24, 48, 27, 44, 24, 40, 28,
        36, 24, 31, 28, 28, 24, 23, 29, 21, 25, 15, 27);
      f(mid, 13, 18, 19, 10, 29, 7, 41, 7, 49, 11, 51, 17, 44, 16, 32, 16, 22, 20, 16, 23);
      for (const [x, y] of [[17, 17], [24, 14], [31, 13], [38, 13], [45, 15]] as const) {
        l(hi, x, y, x + 3, y - 4);
        l(edge, x + 2, y + 2, x + 4, y + 7);
      }
      l(tip, 26, 8, 34, 7);
      return true;
    case 'parted':
      // A neat side part, combed over and wet down.
      sides(b, c, .72, false);
      g(lo, edge, 5, 29, 4, 20, 9, 12, 17, 7, 23, 7, 25, 10, 29, 4, 40, 2, 50, 6, 56, 14, 55, 25, 52, 28, 50, 22, 41, 19,
        31, 19, 24, 17, 18, 22, 13, 28, 9, 31);
      f(mid, 27, 15, 28, 9, 33, 5, 41, 4, 49, 8, 53, 14, 52, 20, 42, 15, 33, 15);
      f(mid, 8, 22, 11, 15, 18, 10, 22, 11, 20, 16, 13, 22);
      l(hi, 29, 12, 34, 8, 41, 7, 49, 11);
      l(hi, 32, 14, 40, 12, 49, 17);
      l(tip, 33, 6, 39, 5, 44, 6);
      l(hi, 11, 18, 17, 12);
      l(edge, 36, 16, 45, 17, 51, 21);
      l(h, 24, 9, 23, 13, 24, 17);
      l(shine, 25, 11, 24, 15);
      return true;
    case 'curtains': {
      // Parted in the middle and tucked behind nothing. The near side covers the ear.
      const drop = side ? 45 : 42;
      g(lo, edge, 5, drop, 2, 33, 2, 22, 6, 12, 15, 5, 26, 3, 32, 5, 40, 3, 49, 7, 55, 15, 57, 25, 55, 34, 52, 33, 52, 26, 46, 19,
        39, 14, 34, 10, 31, 17, 26, 23, 21, 28, 19, 37, 16 + s, drop + 2, 10 + s, drop + 3);
      f(mid, 6, 32, 6, 21, 11, 13, 20, 8, 29, 7, 27, 14, 20, 21, 15, 29, 12, 39, 8, 40);
      f(mid, 38, 7, 47, 9, 53, 18, 54, 27, 50, 20, 42, 13);
      l(hi, 9, 28, 12, 19, 19, 12, 27, 9);
      l(hi, 14, 31, 18, 23, 25, 17);
      l(hi, 41, 8, 48, 13, 52, 20);
      l(tip, 13, 16, 18, 11, 23, 9);
      l(edge, 10, 38, 12, 28, 17, 20);
      l(edge, 33, 6, 33, 10);
      return true;
    }
    case 'bleach': {
      // Peroxide over dark roots. His brows give him away.
      const dyed = dye(0xf0d680);
      sides(b, c, .62, false);
      f(dyed[1], 8, 21, 11, 14, 17, 9, 24, 7, 36, 7, 44, 10, 50, 15, 51, 21, 43, 18, 30, 17, 20, 20, 13, 25);
      f(dyed[2], 11, 19, 17, 11, 25, 8, 36, 8, 44, 11, 49, 16, 41, 16, 30, 15, 20, 18);
      for (const [x, y] of [[14, 19], [18, 14], [22, 17], [25, 11], [29, 14], [34, 11], [37, 15], [42, 13], [46, 16]] as const) {
        r(dyed[1], x, y, 2);
        r(dyed[4], x + 1, y - 2, 2);
      }
      return true;
    }
    case 'perm':
      // Tight party curls behind, short and curly on top.
      sides(b, c, .6, false);
      if (side) coils(b, c, [[9, 31, 5], [7, 38, 5], [12, 44, 4], [6, 45 + s, 5], [12, 51 + s, 5], [6, 53 + s, 4]]);
      coils(b, c, [[9, 21, 5], [14, 14, 5], [21, 10, 6], [30, 8, 6], [39, 9, 6], [47, 13, 6], [50, 20, 4],
        [17, 21, 4], [25, 17, 5], [34, 16, 5], [43, 18, 4]]);
      return true;
    case 'curlFade':
      // Curls on top only, spilling onto the forehead.
      sides(b, c, .42, false);
      coils(b, c, [[16, 15, 5], [21, 9, 6], [30, 7, 6], [39, 8, 6], [47, 12, 6], [51, 19, 5],
        [22, 19, 5], [30, 16, 6], [39, 17, 6], [46, 22, 5], [27, 23, 4], [36, 24, 4]]);
      return true;
    case 'afro': {
      g(lo, edge, 8, 39, 3, 35, 1, 28, 1, 19, 4, 11, 10, 5, 18, 2, 29, 1, 40, 2, 49, 5, 55, 11, 58, 19, 57, 28, 54, 31, 51, 25,
        45, 21, 36, 20, 27, 22, 20, 26, 16, 32, 14, 39);
      f(mid, 5, 25, 7, 14, 15, 6, 28, 4, 42, 5, 50, 11, 52, 17, 42, 14, 29, 13, 17, 18, 10, 28);
      pile(b, c, 3, 3, 56, 34);
      l(hi, 10, 14, 16, 8, 24, 5, 33, 4);
      return true;
    }
    case 'locs': {
      // Thick ropes swept to one side, with the long ones behind the ear.
      g(lo, edge, 4, 32, 2, 22, 7, 12, 17, 6, 30, 3, 42, 5, 51, 12, 55, 21, 52, 24, 43, 20, 31, 19, 21, 23, 14, 31, 10, 34);
      f(mid, 7, 23, 11, 14, 20, 9, 32, 6, 43, 9, 50, 17, 40, 15, 28, 15, 17, 20, 10, 28);
      for (const [x, y, dx, dy] of [[20, 22, -9, 9], [27, 20, -9, 9], [34, 18, -8, 9], [42, 18, -7, 9], [49, 20, -5, 9]] as const) {
        g(lo, edge, x - 2, y - 8, x + 3, y - 8, x + dx + 9, y + dy - 2, x + dx + 6, y + dy, x + dx + 4, y + dy - 3);
        l(mid, x, y - 7, x + dx + 6, y + dy - 3);
        r(hi, x, y - 5, 2);
        r(hi, x + 1, y - 1);
      }
      l(hi, 14, 13, 21, 8, 30, 6);
      if (side) {
        for (const [i, end] of [46, 52, 48].entries()) rope(b, c, 3 + i * 5, 27, end, 3, s);
        cuff(b, a, 3, 41);
      }
      return true;
    }
    case 'cornrows': {
      // Rows run back from the hairline with clean partings between them.
      g(lo, ink, 6, 31, 4, 22, 8, 14, 16, 8, 24, 6, 36, 6, 45, 9, 51, 15, 53, 24, 50, 25, 43, 21, 29, 20, 20, 23,
        15, 28, 14, 35, 12, 34, 9, 31);
      const part = mix(m, h, .4);
      for (const row of [
        [50, 21, 45, 13, 35, 9, 22, 10], [43, 20, 38, 15, 28, 13, 15, 16], [34, 19, 28, 17, 18, 19, 9, 24], [24, 20, 17, 23, 12, 29],
      ]) {
        l(edge, ...row.map((n, i) => i % 2 ? n + 1 : n));
        l(part, ...row);
      }
      for (const [x, y] of [[47, 12], [41, 10], [34, 7], [27, 8], [38, 18], [31, 14], [23, 14], [16, 13], [26, 18], [18, 20], [11, 19], [9, 27]] as const)
        l(hi, x, y, x + 2, y - 1);
      if (side) for (const [i, end] of [45, 48].entries()) rope(b, c, 5 + i * 5, 31, end, 2, s);
      return true;
    }
    case 'frohawk':
      sides(b, c, .38, false);
      coils(b, c, [[14, 13, 5], [20, 8, 6], [28, 7, 6], [36, 6, 5], [44, 7, 6], [51, 11, 5], [24, 14, 5], [32, 14, 5], [40, 14, 5], [48, 17, 5]]);
      return true;
    case 'horseshoe':
      // Polished on top, with a stubborn ring around the ears and three strands of hope.
      g(m, ink, 6, 31, 4, 22, 8, 14, 16, 8, 24, 6, 36, 6, 45, 9, 51, 15, 53, 24, 50, 27, 43, 27, 29, 26, 20, 27,
        15, 30, 14, 35, 12, 34, 9, 31);
      f(h, 14, 29, 18, 20, 25, 13, 30, 10, 39, 10, 46, 14, 51, 22, 49, 27, 39, 27, 25, 25, 19, 28);
      f(shine, 25, 15, 31, 11, 40, 11, 43, 14, 34, 13);
      r(0xffffff, 31, 12, 5);
      g(lo, edge, 3, 33, 3, 24, 7, 19, 13, 20, 18, 26, 18, 33, 15, 38, 14, 33, 9, 32, 6, 35);
      f(mid, 5, 29, 7, 22, 12, 22, 15, 27, 15, 31, 10, 29);
      l(hi, 7, 25, 11, 23);
      for (const y of [0, 4, 8]) l(lo, 15 - y / 4, 17 + y / 2, 24, 9 + y, 37, 8 + y);
      return true;
    case 'topknot': {
      const tie = dye(a.hairTie ?? 0xcbb997);
      sides(b, c, .4, false);
      // The bun sits on the back of the crown, clear of the frame.
      g(lo, edge, 4, 10, 5, 4, 10, 1, 17, 2, 21, 6, 20, 12, 15, 15, 8, 14);
      f(mid, 7, 8, 9, 4, 14, 3, 18, 6, 14, 9);
      l(hi, 9, 6, 12, 4, 15, 5);
      l(edge, 9, 12, 13, 10, 17, 11);
      g(lo, edge, 13, 17, 18, 11, 27, 6, 37, 6, 46, 9, 53, 17, 53, 22, 45, 19, 33, 18, 23, 19, 16, 23);
      f(mid, 19, 15, 27, 9, 38, 8, 46, 12, 50, 17, 38, 14, 27, 14);
      for (const row of [[20, 14, 30, 9, 40, 9], [22, 17, 32, 13, 47, 15]]) l(hi, ...row);
      l(edge, 20, 17, 30, 12, 44, 13);
      g(tie[2], tie[0], 13, 14, 19, 10, 22, 13, 16, 17);
      l(tie[4], 15, 14, 19, 12);
      return true;
    }
    case 'slant':
      // The flat top leans up to the front, with two lines cut in the side.
      sides(b, c, .7, false);
      g(lo, edge, 5, 24, 3, 17, 5, 12, 21, 7, 37, 2, 50, 1, 55, 4, 55, 18, 51, 24, 42, 21, 28, 20, 17, 23, 11, 27);
      f(mid, 6, 17, 8, 14, 22, 9, 38, 4, 49, 3, 52, 6, 51, 13, 40, 13, 27, 14, 14, 18);
      l(hi, 9, 14, 23, 9, 38, 4, 48, 3);
      l(tip, 27, 8, 38, 5, 45, 4);
      for (const x of [14, 21, 28, 35, 42, 48]) l(edge, x, 18 - Math.round((x - 14) / 12), x, 21 - Math.round((x - 14) / 12));
      l(h, 7, 28, 13, 25);
      l(h, 7, 31, 13, 28);
      return true;
  }
}

/** Soft clumps for a dense head of hair. Paints only on hair already there. */
function pile(b: PixelBuffer, c: Colour, x0: number, y0: number, x1: number, y1: number) {
  const [edge, lo, mid, hi] = c.hair;
  const hair = new Set<number>([lo, mid]);
  for (let y = y0, row = 0; y <= y1; y += 4, row++) for (let x = x0 + (row % 2) * 3, n = 0; x <= x1; x += 6 + n % 2, n++) {
    // Nudge and skip clumps so the crown never settles into a printed grid.
    const nudge = (row * 7 + n * 5) % 11;
    if (nudge === 4) continue;
    const jx = nudge % 3 - 1, jy = nudge % 2;
    for (const [dx, dy, colour] of [[0, 1, edge], [1, 2, edge], [2, 2, edge], [3, 1, edge], [1, 0, hi], [2, 0, mid]] as const) {
      const px = x + dx + jx, py = y + dy + jy;
      const cell = b.get(px, py);
      if (cell.alpha && hair.has(cell.color)) b.set(px, py, colour);
    }
  }
}

/** The cut from behind, over the scalp and under the ear. */
export function rearCut(b: PixelBuffer, a: ChibiLook, c: Colour, sway: number) {
  const cut = newCut(a);
  const { f, g, l, r } = tools(b);
  const [, , m, h, shine] = c.skin;
  const [edge, lo, mid, hi, tip] = c.hair;
  const s = swing(sway);
  switch (cut) {
    case 'crop':
      sides(b, c, .58, true);
      g(lo, edge, 7, 25, 9, 14, 17, 7, 26, 5, 39, 4, 47, 8, 53, 15, 53, 24, 48, 23, 45, 27, 40, 24, 35, 29, 30, 25, 25, 30,
        20, 25, 15, 29, 12, 24);
      f(mid, 11, 19, 17, 11, 27, 8, 40, 7, 49, 14, 49, 19, 38, 18, 26, 20, 16, 22);
      for (const [x, y] of [[15, 18], [22, 15], [29, 14], [36, 14], [43, 15]] as const) {
        l(hi, x, y, x + 3, y - 4);
        l(edge, x + 2, y + 2, x + 1, y + 8);
      }
      return;
    case 'parted':
      sides(b, c, .72, true);
      g(lo, edge, 4, 28, 4, 19, 9, 11, 18, 6, 27, 4, 40, 3, 49, 7, 55, 15, 53, 28, 46, 30, 42, 37, 34, 41, 22, 41, 12, 38, 6, 34);
      f(mid, 8, 24, 13, 13, 24, 8, 39, 6, 49, 12, 49, 20, 38, 18, 26, 21, 17, 30, 11, 31);
      for (const row of [[11, 28, 18, 18, 30, 12, 44, 11], [17, 34, 23, 25, 34, 20, 47, 20], [26, 37, 31, 30, 40, 26]]) l(hi, ...row);
      for (const row of [[14, 31, 21, 21, 32, 16, 47, 15], [22, 37, 27, 28, 37, 23, 48, 25]]) l(edge, ...row);
      l(tip, 24, 10, 32, 7, 40, 7);
      // A squared-off neckline, fresh from the barber.
      l(edge, 13, 39, 22, 42, 34, 42, 41, 38);
      return;
    case 'curtains':
      // One heavy bob that covers the neck and most of the ear.
      g(lo, edge, 3, 31, 3, 20, 8, 11, 17, 5, 28, 3, 41, 4, 50, 9, 55, 18, 54, 30, 49, 34, 48, 46 + s, 43, 51, 36, 49, 31, 53, 24, 50,
        18, 53, 13, 48, 7, 47 + s, 4, 40);
      f(mid, 7, 26, 13, 14, 26, 8, 29, 10, 21, 22, 16, 35, 15, 46, 9, 41);
      f(mid, 32, 9, 43, 10, 50, 18, 50, 27, 45, 34, 43, 46, 37, 45, 37, 30, 33, 18);
      f(mid, 28, 17, 33, 30, 32, 46, 24, 46, 23, 32);
      l(edge, 29, 5, 30, 16);
      for (const row of [[10, 33, 14, 20, 23, 12], [20, 43, 22, 29, 27, 19], [29, 44, 30, 32], [39, 42, 41, 30, 38, 18], [46, 27, 45, 18, 39, 11]]) l(hi, ...row);
      for (const row of [[18, 46, 19, 32, 26, 16], [34, 47, 35, 31, 31, 17]]) l(edge, ...row);
      l(tip, 17, 13, 24, 9);
      return;
    case 'bleach': {
      const dyed = dye(0xf0d680);
      sides(b, c, .62, true);
      f(dyed[1], 6, 26, 9, 15, 17, 9, 25, 7, 36, 7, 45, 10, 51, 16, 51, 24, 42, 26, 32, 28, 20, 28, 11, 28);
      f(dyed[2], 9, 23, 13, 15, 24, 9, 36, 9, 45, 13, 49, 21, 38, 23, 24, 25, 14, 25);
      for (const [x, y] of [[12, 22], [17, 17], [21, 23], [25, 13], [29, 19], [34, 12], [38, 20], [43, 15], [46, 21]] as const) {
        r(dyed[1], x, y, 2);
        r(dyed[4], x + 1, y - 2, 2);
      }
      return;
    }
    case 'perm':
      sides(b, c, .6, true);
      coils(b, c, [[9, 21, 5], [15, 13, 6], [24, 9, 6], [34, 8, 6], [43, 11, 6], [49, 18, 5], [18, 21, 6], [28, 18, 6], [38, 19, 6], [46, 26, 5],
        [10, 30, 5], [18, 30, 6], [28, 28, 6], [38, 29, 5], [9, 39, 5], [18, 39, 6], [28, 38, 6], [37, 38, 6], [11, 47 + s, 5],
        [20, 48 + s, 6], [30, 48 + s, 6], [39, 47 + s, 5], [16, 54 + s, 4], [25, 54 + s, 5], [34, 54 + s, 4]]);
      return;
    case 'curlFade':
      sides(b, c, .56, true);
      coils(b, c, [[11, 18, 5], [17, 11, 6], [26, 8, 6], [35, 7, 6], [44, 10, 6], [50, 17, 5], [19, 21, 6], [28, 18, 6], [37, 17, 6],
        [45, 22, 5], [13, 26, 4], [24, 27, 5], [33, 26, 5], [41, 28, 4]]);
      return;
    case 'afro':
      g(lo, edge, 3, 35, 1, 28, 1, 19, 4, 11, 10, 5, 18, 2, 29, 1, 40, 2, 49, 5, 55, 11, 58, 19, 57, 29, 53, 35, 47, 43, 40, 48, 29, 50, 17, 48, 8, 43);
      f(mid, 5, 27, 7, 14, 15, 6, 28, 4, 42, 5, 51, 12, 53, 22, 48, 33, 38, 41, 26, 43, 14, 40, 8, 35);
      pile(b, c, 3, 3, 56, 46);
      l(hi, 10, 14, 16, 8, 24, 5, 33, 4);
      return;
    case 'locs': {
      // Six thick ropes cover the neck. Their bleached tips end at different heights.
      g(lo, edge, 3, 30, 3, 20, 8, 11, 17, 5, 30, 3, 42, 5, 51, 12, 55, 21, 52, 34, 47, 44, 40, 50, 14, 50, 6, 44);
      const ends = [51, 58, 55, 61, 56, 50];
      for (const [i, end] of ends.entries()) rope(b, c, 5 + i * 7, 23 - Math.round(Math.sin(i / 5 * Math.PI) * 5), end, 5, s);
      cuff(b, a, 6, 44);
      f(mid, 8, 19, 13, 12, 22, 8, 33, 6, 43, 9, 50, 17, 38, 14, 26, 14, 15, 17);
      for (const row of [[12, 16, 20, 10, 30, 7], [31, 11, 41, 11, 48, 16]]) l(hi, ...row);
      for (const row of [[14, 18, 22, 12, 30, 11], [33, 14, 42, 14, 49, 19]]) l(edge, ...row);
      return;
    }
    case 'cornrows': {
      g(lo, edge, 5, 30, 4, 22, 8, 14, 16, 8, 24, 6, 36, 6, 45, 9, 51, 15, 53, 25, 49, 34, 42, 42, 36, 46, 18, 46, 9, 40);
      const part = mix(m, h, .4);
      for (const row of [[11, 14, 8, 26, 14, 42], [19, 9, 16, 26, 20, 45], [28, 8, 25, 26, 26, 46], [37, 8, 35, 26, 33, 45], [45, 11, 45, 25, 39, 42]]) {
        l(edge, ...row.map((n, i) => i % 2 ? n : n + 1));
        l(part, ...row);
      }
      for (const x of [13, 22, 31, 40]) for (let y = 14 + x % 4; y < 42; y += 6) l(hi, x, y, x + 2, y + 1);
      // Short tails, tight together at the nape.
      for (const [i, end] of [52, 55, 56, 53].entries()) rope(b, c, 17 + i * 5, 44, end, 3, s);
      return;
    }
    case 'frohawk':
      sides(b, c, .38, true);
      coils(b, c, [[13, 14, 5], [20, 9, 6], [29, 7, 6], [38, 7, 6], [46, 9, 5], [52, 13, 4], [24, 17, 6], [33, 16, 6], [28, 25, 6], [28, 33, 5], [28, 40, 5], [28, 46, 4]]);
      return;
    case 'horseshoe':
      f(h, 10, 23, 16, 13, 26, 9, 38, 9, 47, 15, 50, 24, 40, 27, 24, 28, 14, 28);
      f(shine, 25, 14, 31, 11, 39, 11, 42, 14, 33, 13);
      r(0xffffff, 31, 12, 5);
      g(lo, edge, 4, 24, 9, 27, 20, 31, 34, 31, 45, 27, 52, 23, 52, 32, 44, 35, 42, 43, 35, 47, 29, 45, 22, 48, 13, 45, 7, 40, 4, 33);
      f(mid, 6, 28, 19, 33, 34, 33, 44, 29, 49, 28, 43, 34, 39, 41, 29, 42, 16, 42, 9, 36);
      for (const row of [[9, 31, 13, 39], [18, 34, 20, 42], [28, 34, 28, 42], [37, 33, 35, 41]]) l(hi, ...row);
      for (const row of [[13, 31, 17, 41], [23, 34, 24, 43], [33, 34, 32, 42]]) l(edge, ...row);
      return;
    case 'topknot': {
      const tie = dye(a.hairTie ?? 0xcbb997);
      sides(b, c, .54, true);
      g(lo, edge, 6, 25, 9, 14, 17, 8, 26, 6, 37, 6, 46, 10, 52, 17, 52, 25, 42, 28, 30, 30, 17, 29);
      for (const row of [[9, 24, 17, 18, 24, 16], [16, 28, 21, 22, 26, 17], [29, 28, 29, 18], [43, 26, 37, 21, 32, 17], [50, 21, 42, 16, 34, 15]]) l(mid, ...row);
      for (const row of [[12, 25, 20, 19, 25, 17], [23, 28, 26, 19], [37, 26, 32, 18]]) l(hi, ...row);
      g(lo, edge, 18, 10, 20, 4, 26, 1, 33, 1, 39, 4, 40, 10, 36, 16, 29, 17, 21, 15);
      f(mid, 22, 9, 25, 4, 32, 3, 36, 6, 32, 9, 26, 12);
      l(hi, 24, 7, 27, 4, 31, 4);
      l(edge, 25, 13, 31, 11, 36, 8);
      g(tie[2], tie[0], 23, 16, 36, 15, 36, 18, 24, 19);
      l(tie[4], 25, 17, 33, 16);
      return;
    }
    case 'slant':
      sides(b, c, .7, true);
      g(lo, edge, 5, 26, 3, 17, 5, 12, 21, 7, 37, 2, 50, 1, 55, 4, 55, 22, 49, 25, 41, 24, 36, 27, 30, 24, 25, 28, 20, 24, 15, 28, 10, 24);
      f(mid, 6, 17, 8, 14, 22, 9, 38, 4, 49, 3, 52, 6, 51, 14, 40, 14, 27, 15, 14, 19);
      l(hi, 9, 14, 23, 9, 38, 4, 48, 3);
      l(tip, 27, 8, 38, 5, 45, 4);
      for (const x of [12, 19, 26, 33, 40, 47]) l(edge, x, 19 - Math.round((x - 12) / 12), x, 23 - Math.round((x - 12) / 12));
      // Two lines wrap round the back.
      l(h, 9, 32, 20, 36, 32, 36, 42, 32);
      l(h, 10, 36, 20, 40, 32, 40, 41, 36);
      return;
  }
}

/** Long hair under a scrum cap still gives its owner away. */
export function underCap(b: PixelBuffer, a: ChibiLook, c: Colour, sway: number, facing: Facing) {
  if (a.reference || !a.capHair) return;
  const { f, g, l } = tools(b);
  const [edge, lo, mid, hi] = c.hair;
  const s = swing(sway);
  const rear = facing === 'back';
  if (a.capHair === 'braids') {
    const [x, count] = rear ? [12, 5] : [2, 3];
    for (let i = 0; i < count; i++) rope(b, c, x + i * (rear ? 6 : 4), rear ? 50 : 38, [58, 61, 60, 61, 57][i]! - (rear ? 0 : 3), rear ? 4 : 3, s);
  } else if (rear) {
    g(lo, edge, 10, 50, 44, 50, 45 + s, 56, 38 + s, 55, 37 + s, 61, 30 + s, 57, 26 + s, 62, 21 + s, 57, 15 + s, 60, 14, 55, 8 + s, 56);
    f(mid, 14, 52, 40, 52, 34 + s, 56, 26 + s, 58, 18 + s, 55);
    for (const x of [17, 26, 35]) l(hi, x, 52, x + s, 56);
  } else {
    const x = (n: number) => Math.max(1, n + s);
    g(lo, edge, 5, 40, 15, 43, 17, 50, x(14), 57, x(10), 53, x(5), 58, x(5), 53, x(1), 53, 4, 47);
    f(mid, 7, 44, 12, 46, 13, 51, 8 + s, 53, 5, 50);
    l(hi, 7, 45, 6, 50);
  }
}
