// Looks from outside the usual rugby gear: hats, glasses, piercings, face paint, wilder hair.
// Who wears what is decided in src/art/prototype/flair.ts.
import { luminance } from '../../../art/match/kit';
import type { Flair, PIERCINGS } from '../../../art/prototype/flair';
import type { Facing } from '../../../art/prototype/player';
import { underCap } from './cuts';
import type { ChibiLook } from './identity';
import { chalk, dye, ink, mix, PixelBuffer, tools, type Colour, type Ramp } from './ink';

const GOLD = 0xf0bd3e;
/** These sit on top of the hair. Every other hat presses it flat. */
const OPEN = new Set<Flair['hat']>(['visor', 'paperCrown', 'headphones']);
const LONG: Partial<Record<ChibiLook['head'], ChibiLook['capHair']>> = { mullet: 'mullet', ponytail: 'mullet', braids: 'braids' };

/** What he wears decides what the head painter draws first. The skin and hair colours never change. */
export function baseLook(a: ChibiLook): ChibiLook {
  const { flair } = a;
  if (!flair || a.reference) return a;
  let look = a;
  if (flair.hair) {
    const { cut: _cut, ...rest } = look;
    const long = flair.hair === 'skullet' ? { capHair: 'mullet' as const } : {};
    look = { ...rest, ...long, head: ({ spikes: 'buzz', bowl: 'buzz', skullet: 'bald', bolt: 'buzz', tips: 'short' } as const)[flair.hair] };
  }
  if (flair.hat) {
    // One thing on his head at a time.
    const { headwear: _wear, ...rest } = look;
    look = rest.head === 'headgear' || rest.head === 'headband' ? { ...rest, head: 'short' } : rest;
    const long = LONG[look.head];
    if (!OPEN.has(flair.hat) && long) look = { ...look, capHair: long };
  }
  return look;
}

/** Repaint skin in a shape and keep its light and shade. Eyes, brows, teeth and hair stay clear. */
function wash(b: PixelBuffer, c: Colour, paint: Ramp, shape: (t: ReturnType<typeof tools>) => void, over: Ramp = c.skin) {
  const mask = new PixelBuffer(b.w, b.h);
  shape(tools(mask));
  const parts = (n: number) => [n >> 16 & 255, n >> 8 & 255, n & 255] as const;
  const blush = mix(c.skin[0], 0xcc5944, 0.59);
  const skins = [...over, blush].map(parts), hairs = c.hair.map(parts);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!mask.get(x, y).alpha) continue;
    const p = b.get(x, y);
    if (!p.alpha) continue;
    const at = parts(p.color);
    const apart = (s: readonly [number, number, number]) => Math.abs(s[0] - at[0]) + Math.abs(s[1] - at[1]) + Math.abs(s[2] - at[2]);
    // A black beard sits close to the shadows of dark skin. The nearer colour wins.
    let best = -1, near = Math.min(40, ...hairs.map(apart));
    skins.forEach((s, i) => {
      const step = apart(s);
      if (step < near) { near = step; best = i; }
    });
    if (best >= 0) b.set(x, y, paint[best === 5 ? 1 : best]!);
  }
}

/** Lift off whatever hair stands above the hat's line. */
function press(b: PixelBuffer, line: readonly (readonly [number, number])[]) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [x1, y1] = line[i]!, [x2, y2] = line[i + 1]!;
    for (let x = x1; x < x2; x++) {
      const y = Math.round(y1 + (y2 - y1) * (x - x1) / (x2 - x1));
      for (let k = 0; k < y; k++) b.data.fill(0, (k * b.w + x) * 4, (k * b.w + x) * 4 + 4);
    }
  }
}

function hat(b: PixelBuffer, a: ChibiLook, c: Colour, facing: Facing, sway: number) {
  const kind = a.flair!.hat;
  const { f, g, l, r, oval } = tools(b);
  const rear = facing === 'back', side = facing === 'side';
  const s = Math.min(3, Math.max(-3, sway));
  if (kind === 'cone') press(b, [[0, 24], [9, 15], [14, 13], [48, 13], [60, 22]]);
  else if (!OPEN.has(kind)) {
    press(b, rear ? [[0, 27], [18, 23], [36, 22], [60, 27]] : [[0, 25], [18, 21], [33, 19], [60, 21]]);
    if (rear) underCap(b, a, c, sway, 'back');
  }
  // One close dome fits under most of these. Its rim follows the brow, or the back of the skull.
  const dome = (ramp: Ramp) => {
    const [edge, lo, mid, hi, glint] = ramp;
    if (rear) {
      g(lo, edge, 4, 30, 3, 20, 8, 11, 17, 6, 29, 4, 41, 6, 50, 13, 54, 22, 54, 29, 45, 26, 35, 25, 18, 26);
      f(mid, 7, 23, 11, 13, 20, 8, 31, 6, 41, 8, 48, 15, 51, 23, 40, 23, 20, 24);
    } else {
      g(lo, edge, 4, 29, 3, 19, 8, 10, 18, 5, 31, 3, 42, 5, 51, 12, 54, 22, 47, 21, 33, 20, 19, 23, 8, 28);
      f(mid, 8, 22, 11, 12, 20, 7, 32, 5, 42, 7, 49, 14, 51, 19, 33, 17, 18, 20);
    }
    f(hi, 13, 14, 20, 9, 30, 7, 24, 11, 17, 16);
    l(glint, 16, 12, 21, 9, 26, 8);
  };
  switch (kind) {
    case 'backwards': {
      const [edge, lo, mid, hi, glint] = dye(0x2f6db5);
      if (!rear) {
        // The peak dips behind the near ear.
        g(lo, edge, 8, 21, 2, 25, 1, 31, 4, 35, 10, 32, 13, 26);
        l(hi, 4, 27, 3, 31);
      }
      dome([edge, lo, mid, hi, glint]);
      l(lo, 30, 5, 22, 10, 19, 19);
      l(lo, 33, 5, 41, 10, 44, 18);
      if (rear) {
        g(lo, edge, 8, 27, 20, 24, 36, 23, 48, 26, 47, 34, 38, 39, 20, 40, 9, 35);
        f(mid, 11, 29, 21, 26, 36, 25, 45, 28, 44, 32, 36, 36, 21, 37, 12, 33);
        l(glint, 15, 30, 23, 28, 34, 27);
      } else {
        // The adjuster strap leaves a window of hair over his forehead.
        const hair = a.head === 'bald' ? c.skin[2] : c.hair[1];
        g(hair, edge, 28, 17, 30, 12, 35, 10, 40, 12, 42, 17);
        l(a.head === 'bald' ? c.skin[3] : c.hair[2], 31, 14, 35, 12, 38, 14);
        g(mid, edge, 6, 27, 18, 20, 33, 17, 47, 18, 53, 20, 53, 23, 46, 22, 33, 21, 19, 24, 8, 30);
        l(glint, 20, 21, 30, 19);
        for (const x of [30, 34, 38, 42]) r(edge, x, 19);
      }
      oval(edge, 31, 4, 2, 1);
      return;
    }
    case 'trucker': {
      const ramp = dye(0xd8483e);
      const [edge, lo, mid, hi, glint] = ramp;
      dome(ramp);
      if (rear) {
        // Mesh, and the strap over a half-moon of hair.
        for (let y = 10; y < 23; y += 3) for (let x = 11 + y % 2; x < 48; x += 4) r(lo, x, y);
        g(a.head === 'bald' ? c.skin[2] : c.hair[1], edge, 20, 25, 22, 18, 29, 16, 36, 18, 38, 25);
        g(mid, edge, 17, 24, 40, 23, 40, 27, 17, 28);
        for (const x of [21, 26, 31, 36]) r(edge, x, 25);
        return;
      }
      g(chalk, edge, side ? 26 : 19, 21, side ? 27 : 20, 9, 31, 4, 43, 6, 50, 13, 52, 20, 34, 18);
      f(0xffffff, 24, 14, 32, 7, 42, 9, 35, 11, 29, 16);
      // A schooner on the front panel.
      r(0xe0a02f, 34, 11, 6, 6); r(0xffffff, 34, 9, 6, 2); r(edge, 40, 12, 1, 3); r(0xf6cb62, 35, 12, 1, 4);
      if (side) {
        g(lo, edge, 32, 20, 46, 18, 58, 22, 58, 26, 48, 25, 34, 24);
        l(hi, 36, 21, 46, 20, 56, 23);
      } else {
        g(lo, edge, 15, 24, 24, 19, 37, 17, 51, 18, 58, 22, 57, 27, 46, 25, 33, 25, 17, 29);
        f(mid, 20, 23, 28, 20, 40, 19, 52, 20, 55, 23, 42, 22, 30, 22);
        l(glint, 25, 21, 36, 19, 45, 19);
      }
      return;
    }
    case 'bucket': {
      const [edge, lo, mid, hi, glint] = dye(0xe8d9a8);
      g(lo, edge, 8, 20, 11, 8, 18, 4, 30, 2, 41, 4, 47, 8, 51, 20, 30, 20);
      f(mid, 12, 18, 14, 9, 21, 6, 32, 4, 41, 6, 45, 10, 48, 17, 30, 16);
      l(glint, 15, 9, 21, 6, 29, 5);
      if (rear) {
        g(lo, edge, 8, 18, 30, 16, 51, 18, 58, 29, 48, 32, 30, 32, 10, 34, 1, 31);
        f(mid, 10, 20, 30, 18, 49, 20, 54, 27, 40, 29, 20, 30, 6, 30);
        l(hi, 9, 24, 30, 21, 51, 24);
        l(hi, 7, 28, 30, 25, 54, 27);
      } else {
        g(lo, edge, 9, 18, 30, 14, 51, 16, 58, 26, 56, 29, 45, 25, 33, 24, 18, 28, 6, 35, 1, 31, 4, 24);
        f(mid, 11, 20, 30, 16, 50, 18, 56, 25, 45, 22, 33, 21, 17, 25, 5, 31, 6, 25);
        l(hi, 9, 25, 20, 21, 33, 18, 50, 20);
        l(hi, 7, 29, 18, 24, 33, 20, 53, 23);
      }
      return;
    }
    case 'beanie': {
      const ramp = dye(0x2f8a67);
      const [edge, lo, , hi, glint] = ramp;
      const cuff = dye(0xf2efe4);
      if (rear) g(ramp[1], edge, 5, 28, 5, 18, 11, 11, 20, 8, 38, 8, 47, 12, 53, 20, 53, 28);
      else g(ramp[1], edge, 5, 27, 4, 18, 10, 11, 20, 8, 38, 7, 47, 11, 53, 21, 47, 20, 33, 19, 18, 22);
      f(ramp[2], 9, 21, 13, 13, 22, 10, 37, 9, 45, 13, 50, 19, 33, 17, 18, 20);
      for (const x of [12, 19, 26, 33, 40, 46]) l(lo, x + (x < 29 ? 3 : x > 33 ? -2 : 0), 11, x, 21);
      l(hi, 15, 14, 21, 11); l(glint, 23, 11, 29, 10);
      if (rear) {
        g(cuff[2], cuff[0], 3, 26, 18, 22, 37, 21, 54, 25, 54, 32, 36, 28, 18, 29, 4, 33);
        for (let x = 8; x < 53; x += 4) l(cuff[1], x, x < 30 ? 27 : 25, x, x < 30 ? 30 : 28);
      } else {
        g(cuff[2], cuff[0], 3, 26, 17, 20, 33, 17, 48, 17, 54, 19, 54, 25, 47, 24, 33, 24, 19, 27, 5, 33);
        for (let x = 8; x < 53; x += 4) l(cuff[1], x, Math.round(x < 33 ? 27 - (x - 4) * .28 : 19), x, Math.round(x < 33 ? 30 - (x - 4) * .28 : 22));
      }
      oval(cuff[0], 29, 5, 6, 4); oval(cuff[2], 29, 5, 5, 3); r(cuff[4], 26, 3, 3, 2); r(cuff[1], 31, 6, 2);
      return;
    }
    case 'akubra': {
      const [edge, lo, mid, hi, glint] = dye(0x9a6b3f);
      g(lo, edge, 10, 22, 12, 9, 17, 4, 25, 3, 30, 6, 37, 2, 44, 4, 48, 10, 50, 20, 30, 20);
      f(mid, 14, 18, 15, 10, 20, 6, 26, 6, 30, 9, 38, 5, 43, 7, 46, 14, 30, 15);
      l(glint, 17, 9, 21, 6, 25, 6);
      l(edge, 27, 6, 31, 10, 37, 5);
      f(ink, 11, 21, 12, 16, 30, 14, 48, 15, 50, 20, 30, 19);
      r(GOLD, 14, 17, 2, 2);
      if (rear) {
        g(lo, edge, 1, 22, 9, 22, 28, 19, 50, 21, 58, 20, 57, 27, 45, 30, 28, 30, 10, 31, 2, 28);
        f(mid, 4, 24, 28, 21, 55, 22, 54, 25, 44, 27, 28, 27, 9, 28);
        l(hi, 5, 25, 28, 22, 54, 23);
      } else {
        g(lo, edge, 1, 21, 8, 22, 28, 17, 49, 17, 57, 14, 58, 19, 52, 25, 42, 24, 32, 24, 17, 28, 7, 32, 2, 28);
        f(mid, 4, 24, 9, 25, 28, 20, 49, 19, 57, 17, 51, 22, 42, 21, 32, 21, 17, 25, 7, 29);
        l(hi, 5, 26, 10, 26, 28, 20, 48, 20);
      }
      return;
    }
    case 'surf': {
      // Red and yellow quarters, tied under the chin.
      const red = dye(0xd9342b), yellow = dye(0xf6cf3a);
      dome(red);
      if (rear) {
        f(yellow[2], 6, 24, 9, 14, 18, 8, 29, 6, 29, 24, 18, 25);
        l(yellow[0], 29, 5, 29, 24);
      } else {
        f(yellow[2], 21, 20, 22, 11, 30, 5, 39, 9, 41, 19, 33, 18);
        l(yellow[0], 21, 21, 22, 11, 30, 5, 39, 9, 41, 20);
      }
      l(chalk, 12, 13, 18, 8);
      const tie = yellow[2];
      if (rear) { l(tie, 48, 28, 50, 47); l(yellow[0], 49, 28, 51, 47); }
      else {
        const x = side ? 25 : 14;
        l(yellow[0], x - 2, 27, x - 1, 44, x + 9, 57); l(tie, x - 1, 27, x, 43, x + 9, 55); l(tie, x, 27, x + 1, 43, x + 10, 55);
        g(tie, yellow[0], x + 7, 56, x + 13, 54, x + 15, 58, x + 11, 59, x + 9, 61);
      }
      return;
    }
    case 'bandana': {
      const ramp = dye(0xc63a3a);
      const [edge, lo, mid] = ramp;
      if (!rear) {
        g(lo, edge, 6, 25, 2, 30, 1, 40 + s, 6, 38 + s, 7, 44 + s, 11, 34);
        l(mid, 5, 30, 4, 37 + s);
      }
      dome(ramp);
      for (const [x, y] of [[12, 18], [19, 12], [27, 9], [36, 8], [44, 12], [24, 16], [33, 14], [41, 17], [49, 18]] as const) {
        r(chalk, x, y, 2, 2); r(lo, x + 2, y + 1);
      }
      if (rear) {
        g(lo, edge, 17, 27, 28, 26, 27, 33, 32, 43 + s, 25, 41 + s, 22, 47 + s, 18, 40 + s, 12, 43 + s, 18, 33);
        g(mid, edge, 18, 25, 27, 24, 28, 31, 19, 32);
        l(mid, 24, 33, 28, 40 + s); l(mid, 20, 33, 17, 39 + s);
      } else {
        l(chalk, 8, 27, 19, 22, 33, 19, 47, 20, 53, 21);
        g(mid, edge, 4, 24, 10, 23, 11, 29, 5, 31);
      }
      return;
    }
    case 'visor': {
      const [edge, lo, mid, hi, glint] = dye(0xf2efe4);
      if (rear) {
        g(mid, edge, 4, 27, 17, 24, 36, 23, 53, 26, 53, 31, 36, 28, 17, 29, 4, 32);
        l(hi, 7, 28, 18, 26, 35, 25, 49, 27);
        return;
      }
      g(mid, edge, 4, 25, 17, 20, 33, 17, 47, 16, 53, 18, 53, 23, 33, 22, 18, 25, 6, 31);
      if (side) {
        g(lo, edge, 32, 20, 46, 18, 58, 22, 58, 26, 48, 25, 34, 24);
        l(hi, 36, 21, 46, 20, 56, 23);
      } else {
        g(lo, edge, 15, 24, 24, 19, 37, 17, 51, 18, 58, 22, 57, 27, 46, 25, 33, 25, 17, 29);
        f(mid, 20, 23, 28, 20, 40, 19, 52, 20, 55, 23, 42, 22, 30, 22);
        l(glint, 25, 21, 36, 19, 45, 19);
      }
      return;
    }
    case 'paperCrown': {
      const [edge, lo, mid, hi, glint] = dye(0xf2b632);
      if (rear) g(mid, edge, 4, 30, 2, 13, 10, 20, 14, 7, 22, 17, 29, 4, 36, 16, 44, 7, 47, 19, 55, 13, 54, 30, 36, 26, 18, 27);
      else g(mid, edge, 4, 29, 2, 12, 10, 18, 14, 6, 22, 14, 29, 3, 36, 13, 44, 5, 47, 15, 55, 9, 54, 23, 33, 20, 18, 23);
      f(hi, 6, 19, 10, 21, 14, 12, 18, 18, 12, 23, 7, 25);
      l(glint, 15, 9, 20, 16); l(glint, 29, 6, 32, 11);
      // Tissue folds.
      l(lo, 22, 15, 21, 22); l(lo, 36, 14, 37, 20); l(lo, 47, 16, 47, 21); l(lo, 10, 19, 10, 26);
      return;
    }
    case 'cone': {
      const [edge, lo, mid, hi] = dye(0xf5742a);
      // Black rubber foot, or it reads as a sombrero.
      const foot = dye(0x3a3946);
      g(foot[1], foot[0], 12, 16, 46, 16, 48, 21, 10, 21);
      l(foot[3], 13, 17, 45, 17);
      g(lo, edge, 18, 17, 26, 1, 32, 1, 40, 17);
      f(mid, 22, 16, 28, 2, 31, 2, 36, 16);
      f(chalk, 21, 12, 24, 6, 34, 6, 37, 12);
      l(0xc9c3d6, 34, 7, 36, 12); l(0xc9c3d6, 33, 7, 35, 12);
      l(hi, 27, 3, 26, 5); l(hi, 22, 14, 21, 16);
      return;
    }
    case 'santa': {
      const red = dye(0xd3302f), fur = dye(0xf6f1e6);
      g(red[1], red[0], 5, 26, 6, 16, 12, 8, 22, 3, 35, 3, 45, 8, 53, 21, 30, 22);
      f(red[2], 12, 20, 14, 12, 23, 6, 35, 5, 43, 10, 48, 18, 30, 18);
      l(red[3], 16, 12, 24, 7, 31, 6);
      // The tip flops over his ear.
      g(red[1], red[0], 20, 4, 11, 5, 3, 13, 2, 26 + s, 8, 28 + s, 11, 17, 18, 12);
      l(red[3], 9, 10, 6, 15, 5, 22 + s);
      if (rear) g(fur[2], fur[1], 3, 26, 18, 22, 37, 21, 54, 25, 55, 32, 36, 28, 18, 29, 4, 33);
      else g(fur[2], fur[1], 4, 26, 17, 20, 33, 17, 48, 17, 55, 19, 55, 25, 47, 24, 33, 24, 19, 27, 5, 33);
      for (const [x, y] of [[14, 25], [22, 22], [30, 21], [38, 21], [46, 21]] as const) r(fur[1], x, y, 2);
      oval(red[0], 7, 35 + s, 6, 5); oval(fur[1], 7, 35 + s, 5, 4); oval(fur[2], 7, 34 + s, 4, 3); r(fur[4], 5, 32 + s, 2, 2);
      return;
    }
    case 'melon': {
      // Half a watermelon, scooped out. A summer cricket crowd's idea of a helmet.
      const rind = dye(0x3f9a4a);
      dome(rind);
      for (const [top, foot] of [[24, 10], [28, 22], [32, 34], [36, 46]] as const) {
        l(rind[0], top, 6, (top + foot) / 2 - 2, 12, foot, rear ? 23 : 19);
        l(rind[0], top + 1, 6, (top + foot) / 2, 12, foot + 2, rear ? 23 : 19);
      }
      if (rear) {
        l(0xeaf3cf, 5, 29, 18, 25, 35, 24, 53, 28); l(0xeaf3cf, 5, 30, 18, 26, 35, 25, 53, 29); l(0xe8475a, 5, 31, 18, 27, 35, 26, 53, 30);
      } else {
        l(0xeaf3cf, 5, 28, 19, 22, 33, 19, 47, 20, 53, 21); l(0xeaf3cf, 5, 29, 19, 23, 33, 20, 47, 21, 53, 22);
        l(0xe8475a, 6, 30, 19, 24, 33, 21, 47, 22, 53, 23); l(0xe8475a, 6, 31, 19, 25, 33, 22, 47, 23, 53, 24);
      }
      return;
    }
    case 'headphones': {
      const [edge, , mid, hi, glint] = dye(0xe0483f);
      const x = rear ? 49 : side ? 19 : 9;
      const band = rear ? [49, 33, 51, 20, 44, 9, 31, 4, 17, 7, 8, 16, 5, 30] : side ? [19, 33, 19, 18, 23, 9, 30, 4, 36, 4] : [9, 33, 8, 19, 15, 8, 28, 4, 42, 5, 50, 11, 54, 22];
      for (const [dx, dy, colour] of [[-2, 0, edge], [2, 0, edge], [0, -2, edge], [0, 3, edge], [-1, 0, mid], [1, 0, mid], [0, 2, mid], [0, 1, mid], [0, 0, mid], [0, -1, hi]] as const)
        l(colour, ...band.map((n, i) => n + (i % 2 ? dy : dx)));
      oval(edge, x, 39, 7, 9); oval(mid, x, 39, 5, 7); oval(hi, x - 1, 37, 3, 4); r(glint, x - 2, 34, 2, 3);
      if (!rear && !side) { oval(edge, 54, 34, 2, 6); l(mid, 54, 30, 54, 38); }
    }
  }
}

function glasses(b: PixelBuffer, a: ChibiLook, facing: Facing) {
  const kind = a.flair!.glasses;
  const { f, g, l, r } = tools(b);
  const covered = a.head === 'headgear';
  if (facing === 'back') {
    // Only a strap crosses the back of his head. Arms stop behind the ear.
    const strap = kind === 'goggles' ? dye(0x2f6db5) : kind === 'patch' ? dye(0x2b2a35) : undefined;
    if (strap) {
      g(strap[2], strap[0], 5, 33, 20, 30, 38, 30, 45, 33, 45, kind === 'patch' ? 34 : 37, 38, kind === 'patch' ? 32 : 34, 20, kind === 'patch' ? 32 : 34, 6, kind === 'patch' ? 35 : 38);
      if (kind === 'goggles') l(strap[3], 8, 34, 20, 32, 38, 32);
    } else if (!covered) l(kind === 'aviators' ? GOLD : ink, 47, 34, 53, 33);
    return;
  }
  const side = facing === 'side';
  const arm = (colour: number, thick = false) => {
    if (covered) return;
    const y = side ? 36 : 35;
    l(colour, side ? 21 : 9, y, side ? 35 : 20, y);
    if (thick) l(colour, side ? 21 : 9, y + 1, side ? 35 : 20, y + 1);
  };
  const near = side
    ? [34, 34, 37, 31, 45, 31, 49, 34, 49, 40, 46, 43, 38, 43, 34, 40]
    : [19, 34, 22, 31, 31, 31, 34, 34, 34, 40, 31, 43, 23, 43, 19, 40];
  const far = [41, 33, 44, 31, 50, 31, 52, 33, 52, 39, 50, 42, 44, 42, 41, 39];
  const rim = (colour: number, points: readonly number[][], thick = false) => {
    for (const at of points) {
      l(colour, ...at, at[0]!, at[1]!);
      if (thick) { l(colour, ...at.map((n, i) => i % 2 ? n - 1 : n), at[0]!, at[1]! - 1); l(colour, ...at.map((n, i) => i % 2 ? n : n + 1), at[0]! + 1, at[1]!); }
    }
  };
  switch (kind) {
    case 'round': {
      const wire = GOLD;
      arm(wire);
      rim(wire, side ? [near] : [near, far], true);
      if (side) l(wire, 49, 35, 52, 36); else l(wire, 34, 35, 37, 33, 41, 34);
      r(chalk, side ? 37 : 22, 33, 2);
      return;
    }
    case 'square': {
      // Black frames would disappear on a dark face.
      const frame = (luminance(a.skin) > 125 ? 0x23222c : 0xd8573c);
      arm(frame, true);
      rim(frame, side ? [[33, 31, 49, 31, 49, 43, 35, 43]] : [[18, 31, 34, 31, 34, 43, 20, 43], [41, 31, 53, 31, 52, 42, 42, 42]], true);
      if (side) f(frame, 49, 33, 52, 35, 52, 36, 49, 35); else f(frame, 35, 33, 41, 33, 41, 35, 35, 35);
      return;
    }
    case 'aviators': {
      arm(GOLD);
      const drop = side ? [[34, 32, 49, 32, 49, 38, 45, 44, 39, 44, 34, 39]] : [[19, 32, 34, 32, 34, 38, 30, 44, 24, 44, 19, 39], [41, 32, 52, 32, 52, 38, 49, 43, 44, 43, 41, 38]];
      for (const at of drop) {
        f(0x3d4a3c, ...at);
        l(0x6f8563, at[0]! + 3, 34, at[0]! + 8, 34); l(0x9fb588, at[0]! + 3, 37, at[0]! + 6, 34);
        l(GOLD, ...at, at[0]!, at[1]!);
      }
      if (!side) { l(GOLD, 34, 32, 41, 32); l(GOLD, 34, 35, 37, 34, 41, 35); }
      return;
    }
    case 'servo': {
      // The wraparounds off the servo counter. One mirrored shield.
      const frame = 0x23222c;
      arm(frame, true);
      const shield = side
        ? [32, 32, 40, 31, 50, 32, 53, 36, 51, 40, 46, 42, 38, 42, 33, 38]
        : [17, 33, 26, 31, 37, 33, 46, 31, 54, 32, 54, 37, 50, 42, 43, 42, 39, 39, 36, 40, 31, 44, 23, 43, 18, 38];
      f(0xe8562a, ...shield);
      const mirror = 0x8a3fc4;
      if (side) { f(mirror, 34, 33, 40, 32, 50, 33, 51, 35, 34, 36); l(0xffc93c, 36, 40, 46, 40, 50, 38); l(chalk, 37, 34, 42, 33); }
      else {
        f(mirror, 19, 34, 27, 32, 37, 34, 47, 32, 53, 33, 53, 35, 37, 37, 19, 36);
        l(0xffc93c, 21, 40, 25, 42, 31, 42, 36, 38, 40, 38, 44, 41, 50, 40); l(chalk, 22, 34, 28, 33); l(chalk, 46, 33, 49, 33);
      }
      l(frame, ...shield, shield[0]!, shield[1]!);
      return;
    }
    case 'threeD': {
      arm(chalk, true);
      const boxes = side ? [[33, 31, 50, 31, 50, 43, 33, 43]] : [[18, 31, 35, 31, 35, 43, 18, 43], [40, 31, 53, 31, 53, 42, 40, 42]];
      if (!side) f(chalk, 34, 32, 41, 32, 41, 36, 34, 36);
      boxes.forEach((at, i) => {
        g(chalk, 0xb9b3c6, ...at);
        const [x, , x2] = at;
        f(i || side ? 0x2fa9d8 : 0xe0383f, x! + 3, 34, x2! - 2, 34, x2! - 2, 40, x! + 3, 40);
        l(i || side ? 0x8fe0f5 : 0xff8f86, x! + 4, 36, x! + 7, 34);
      });
      return;
    }
    case 'goggles': {
      const [edge, , mid, hi] = dye(0x2f6db5);
      // A strap, so they stay on in a tackle.
      if (side) g(mid, edge, 6, 34, 34, 34, 34, 39, 6, 38); else g(mid, edge, 5, 33, 19, 33, 19, 38, 5, 37);
      if (side) l(hi, 8, 35, 32, 35); else l(hi, 6, 34, 17, 34);
      const frames = side ? [near] : [near, far];
      rim(edge, frames.map(at => at.map((n, i) => i % 2 ? n - 1 : n)));
      rim(mid, frames, true);
      if (!side) f(mid, 34, 34, 41, 33, 41, 36, 34, 37);
      l(chalk, side ? 37 : 22, 36, side ? 40 : 25, 33);
      return;
    }
    case 'patch': {
      const black = 0x2b2a35;
      if (side) {
        l(black, 6, 34, 34, 32, 47, 24); l(black, 6, 35, 34, 33, 48, 24);
        g(black, ink, 34, 32, 49, 31, 49, 40, 44, 45, 38, 44, 34, 39); l(0x565466, 37, 34, 45, 33);
      } else {
        l(black, 6, 34, 20, 33, 34, 29, 52, 21); l(black, 6, 35, 20, 34, 34, 30, 52, 22);
        g(black, ink, 19, 32, 34, 31, 35, 38, 30, 45, 24, 45, 19, 39); l(0x565466, 22, 34, 30, 33);
      }
    }
  }
}

function piercing(b: PixelBuffer, a: ChibiLook, kind: typeof PIERCINGS[number], facing: Facing) {
  const { g, l, r, oval } = tools(b);
  const [edge, lo, metal, , glint] = dye(GOLD);
  const side = facing === 'side', rear = facing === 'back';
  // The ear lobe in each view.
  const [x, y] = rear ? [49, 45] : side ? [19, 45] : [8, 45];
  if (['stud', 'diamond', 'hoop', 'double', 'cross', 'tunnel'].includes(kind)) {
    if (a.head === 'headgear' || a.flair!.hat === 'headphones') return; // Covered.
    if (kind === 'stud') { r(edge, x - 2, y - 2, 5, 5); r(metal, x - 1, y - 1, 3, 3); r(glint, x - 1, y - 1); }
    else if (kind === 'diamond') { g(0x9fdcf0, 0x38637c, x, y - 4, x + 4, y, x, y + 4, x - 4, y); r(0xffffff, x - 1, y - 2, 2, 3); r(0xffffff, x + 2, y - 4); }
    else if (kind === 'hoop') {
      for (const [radius, colour] of [[6, edge], [5, metal], [4, metal], [3, edge]] as const)
        l(colour, x, y - 1, x + radius, y + 2, x + radius, y + 5, x + 1, y + 3 + radius, x - 1, y + 3 + radius, x - radius, y + 5, x - radius, y + 2, x, y - 1);
      l(glint, x - 4, y + 3, x - 4, y + 5);
    } else if (kind === 'double') {
      for (const dy of [0, -6]) { r(edge, x - 4, y - 2 + dy, 7, 4); r(metal, x - 3, y - 1 + dy, 5, 2); r(glint, x - 3, y - 1 + dy, 2); }
    } else if (kind === 'cross') {
      l(lo, x, y - 1, x, y + 2);
      r(edge, x - 1, y + 2, 4, 11); r(edge, x - 3, y + 4, 8, 4);
      r(metal, x, y + 3, 2, 9); r(metal, x - 2, y + 5, 6, 2); r(glint, x, y + 3, 1, 3);
    } else { oval(edge, x, y - 1, 4, 4); oval(0x35333f, x, y - 1, 3, 3); r(0x77748a, x - 2, y - 3, 2, 1); }
    return;
  }
  if (rear) return;
  // Dark rings round the metal, or gold vanishes against skin.
  const ball = (cx: number, cy: number) => { r(edge, cx - 2, cy - 2, 5, 5); r(metal, cx - 1, cy - 1, 3, 3); r(glint, cx - 1, cy - 1); };
  if (kind === 'septum') {
    const nx = side ? 54 : 39;
    for (const [w, colour] of [[4, edge], [2, edge], [3, metal]] as const) l(colour, nx - w, 45, nx - w, 48, nx - w + 2, 50 + (w > 3 ? 1 : 0), nx + w - 2, 50 + (w > 3 ? 1 : 0), nx + w, 48, nx + w, 45);
    r(glint, nx - 3, 46);
  } else {
    const nx = side ? 37 : 22;
    l(edge, nx, 24, nx - 2, 32); ball(nx, 24); ball(nx - 2, 32);
  }
}

function paint(b: PixelBuffer, a: ChibiLook, c: Colour, facing: Facing) {
  const kind = a.flair!.paint;
  if (facing === 'back') return; // Only his face is painted.
  const side = facing === 'side';
  const face = (t: ReturnType<typeof tools>) => side
    ? t.f(1, 24, 24, 54, 20, 59, 36, 59, 63, 24, 63, 25, 45)
    : t.f(1, 15, 24, 56, 18, 57, 63, 15, 63);
  const black = dye(0x35333f);
  switch (kind) {
    case 'eyeBlack':
      wash(b, c, dye(0x24222c), t => side ? t.f(1, 36, 43, 46, 43, 45, 47, 37, 47) : (t.f(1, 20, 42, 32, 42, 31, 47, 21, 47), t.f(1, 43, 41, 52, 41, 51, 46, 44, 46)));
      return;
    case 'zinc':
      wash(b, c, dye(0xff6fb1), t => side
        ? (t.f(1, 48, 34, 53, 35, 58, 41, 57, 46, 49, 45), t.f(1, 32, 43, 45, 43, 44, 46, 33, 46))
        : (t.f(1, 34, 34, 41, 34, 45, 42, 44, 46, 35, 46, 33, 42), t.f(1, 18, 43, 31, 43, 30, 46, 19, 46), t.f(1, 46, 42, 53, 41, 53, 45, 47, 45)));
      return;
    case 'stripes': {
      const bars = side ? [[30, 42], [34, 42]] : [[18, 42], [23, 42], [47, 41], [52, 41]];
      bars.forEach(([x, y], i) => wash(b, c, i % 2 ? c.trim : c.top, t => t.f(1, x!, y!, x! + 3, y!, x! + 5, y! + 9, x! + 2, y! + 9)));
      return;
    }
    case 'halves':
      wash(b, c, c.trim, t => side ? t.f(1, 41, 18, 59, 18, 59, 63, 41, 63) : t.f(1, 38, 17, 58, 17, 58, 63, 38, 63));
      wash(b, c, c.top, t => side ? t.f(1, 24, 22, 40, 18, 40, 63, 24, 63) : t.f(1, 15, 24, 37, 17, 37, 63, 12, 63));
      return;
    case 'bandit':
      wash(b, c, black, t => side
        ? t.f(1, 25, 33, 34, 29, 50, 30, 53, 36, 48, 43, 36, 43, 25, 37)
        : t.f(1, 14, 32, 20, 29, 33, 29, 38, 33, 43, 29, 53, 29, 54, 37, 50, 43, 42, 43, 38, 38, 33, 44, 22, 44, 15, 38));
      return;
    case 'star': {
      const [x, y] = side ? [42, 37] : [27, 37];
      const points: number[] = [];
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + i * Math.PI / 5, radius = i % 2 ? 7 : 14;
        points.push(Math.round(x! + Math.cos(angle) * radius), Math.round(y! + Math.sin(angle) * radius));
      }
      wash(b, c, dye(0x3c6fd1), t => t.f(1, ...points));
      return;
    }
    case 'tiger': {
      const orange = dye(0xf08a2c);
      wash(b, c, orange, face);
      wash(b, c, dye(0xf8f1e0), t => side ? t.f(1, 42, 44, 56, 46, 52, 63, 36, 63, 36, 50) : t.f(1, 26, 46, 36, 44, 48, 46, 50, 53, 43, 63, 30, 63), orange);
      const { f, l } = tools(b);
      const fur = 0x2b2028;
      if (side) for (const [x, y] of [[26, 41], [26, 46], [28, 51]] as const) f(fur, x, y, x + 9, y + 2, x, y + 2);
      else {
        for (const y of [41, 46, 51]) f(fur, 15 + (y - 41) / 3, y, 24, y + 1, 16 + (y - 41) / 3, y + 2);
        for (const y of [41, 46]) f(fur, 54, y, 49, y + 1, 54, y + 2);
        l(fur, 37, 25, 37, 30); l(fur, 34, 26, 35, 29); l(fur, 41, 25, 40, 29);
      }
      return;
    }
    case 'skull': {
      const bone = dye(0xf1ede2), pit = dye(0x2b2733);
      wash(b, c, bone, face);
      wash(b, c, pit, t => side
        ? (t.oval(1, 41, 37, 10, 9), t.f(1, 53, 41, 57, 42, 55, 46, 51, 45))
        : (t.oval(1, 27, 37, 9, 9), t.oval(1, 47, 36, 7, 8), t.f(1, 38, 40, 43, 44, 40, 46, 36, 45)), bone);
      const { l } = tools(b);
      for (const x of side ? [39, 43, 47] : [26, 30, 35, 40, 45]) l(pit[2], x, 46, x, 47), l(pit[2], x, 55, x, 57);
      return;
    }
    case 'whiskers': {
      const { f, l } = tools(b);
      if (side) { f(0xf07aa0, 53, 40, 57, 41, 56, 44, 53, 44); for (const dy of [0, 4]) l(black[0], 30, 43 + dy, 42, 45 + dy / 2); }
      else {
        f(0xf07aa0, 36, 41, 43, 41, 41, 46, 38, 46);
        for (const dy of [0, 4]) { l(black[0], 17, 42 + dy, 28, 44 + dy / 2); l(black[0], 55, 41 + dy, 47, 44 + dy / 2); }
      }
    }
  }
}

/** Hair painted straight onto the skull, before a hat goes over it. */
function hair(b: PixelBuffer, a: ChibiLook, c: Colour, facing: Facing, sway: number) {
  const { f, g, l } = tools(b);
  const [edge, lo, mid, hi, tip] = c.hair;
  const rear = facing === 'back', side = facing === 'side';
  switch (a.flair!.hair) {
    case 'spikes':
      for (const [x, y, x2] of [[9, 20, 1], [16, 14, 9], [24, 10, 20], [33, 9, 33], [42, 11, 46], [49, 17, 57]] as const) {
        const top = x === 9 || x === 49 ? 8 : 1;
        g(lo, edge, x - 5, y + 3, x2, top, x + 5, y + 3);
        f(mid, x - 2, y, x2 + (x2 < 29 ? 1 : -1), top + 3, x + 1, y);
        l(hi, x - 1, y - 2, x2 + (x2 < 29 ? 1 : -1), top + 4);
      }
      return;
    case 'bowl':
      if (rear) {
        g(lo, edge, 3, 40, 3, 21, 8, 11, 18, 5, 30, 3, 42, 5, 51, 12, 55, 23, 54, 32, 43, 36, 41, 42, 24, 43, 10, 43);
        f(mid, 7, 36, 7, 21, 12, 12, 21, 8, 34, 6, 45, 11, 51, 22, 50, 29, 40, 33, 38, 39, 24, 40, 11, 39);
        l(hi, 11, 21, 17, 13, 28, 9, 38, 10); l(tip, 16, 15, 22, 11, 29, 10);
        for (const x of [14, 22, 30, 37]) l(lo, x + 2, 25, x, 38);
      } else {
        g(lo, edge, 4, side ? 38 : 36, 2, 22, 7, 11, 17, 5, 31, 2, 44, 5, 53, 13, 56, 23, 55, 30, 46, 29, 33, 29, 21, 31, 17, 38);
        f(mid, 7, 32, 6, 21, 11, 12, 20, 7, 32, 5, 44, 8, 51, 15, 53, 26, 44, 26, 32, 26, 20, 28, 14, 34);
        l(hi, 10, 20, 16, 12, 28, 7, 38, 8); l(tip, 17, 13, 24, 9, 31, 8);
        for (const x of [15, 22, 29, 36, 43, 49]) l(lo, x, 16, x, 27);
      }
      return;
    case 'skullet':
      // What is left starts at the ears and keeps going.
      if (rear) {
        g(lo, edge, 5, 29, 11, 35, 27, 38, 43, 35, 44, 45, 43, 54, 12, 54, 7, 45);
        for (const x of [12, 19, 26, 33, 39]) { l(mid, x, 40, x + 1, 52); l(edge, x + 3, 41, x + 3, 52); }
        l(hi, 13, 39, 27, 41); underCap(b, a, c, sway, 'back');
      } else if (side) { g(lo, edge, 6, 27, 14, 30, 23, 30, 23, 33, 15, 33, 12, 38, 13, 46, 7, 42, 5, 34); l(hi, 8, 31, 9, 39); }
      else { g(lo, edge, 5, 25, 11, 28, 15, 27, 15, 34, 11, 32, 5, 33); l(hi, 7, 28, 12, 30); }
      return;
    case 'bolt': {
      // Clippered through to the skin above the near ear.
      const cut = c.skin[3];
      const at = rear ? 34 : 9;
      for (const dx of [0, 1]) l(cut, at + 7 + dx, 12, at + dx, 21, at + 6 + dx, 20, at + 1 + dx, 29);
      return;
    }
    case 'tips': {
      const pale: Partial<Record<number, number>> = { [mid]: 0xe9c667, [hi]: 0xf8e3a0, [tip]: 0xfff4cf };
      for (let y = 0; y < 21; y++) for (let x = 0; x < b.w; x++) {
        const swap = pale[b.get(x, y).color];
        if (b.get(x, y).alpha && swap !== undefined && (y < 15 || (x + y) % 3)) b.set(x, y, swap);
      }
    }
  }
}

function whiskers(b: PixelBuffer, a: ChibiLook, c: Colour, facing: Facing) {
  const kind = a.flair!.whiskers;
  const [edge, lo, mid, hi] = c.hair;
  const { f, g, l } = tools(b);
  const side = facing === 'side';
  if (facing === 'back') {
    if (kind === 'bushy') { g(lo, edge, 44, 45, 53, 43, 55, 50, 50, 57, 41, 60, 38, 57, 44, 52); l(hi, 51, 47, 48, 53); }
    return;
  }
  if (kind === 'soulPatch') {
    if (side) g(lo, edge, 45, 54, 49, 54, 47, 58, 45, 58); else g(lo, edge, 35, 55, 40, 55, 39, 59, 36, 59);
  } else if (side) {
    g(lo, edge, 19, 32, 26, 30, 27, 42, 34, 46, 40, 44, 52, 44, 54, 50, 55, 56, 49, 61, 38, 62, 26, 60, 19, 53, 17, 44);
    f(mid, 24, 42, 31, 48, 40, 50, 52, 49, 51, 56, 44, 60, 34, 59, 24, 54);
    l(hi, 24, 48, 30, 55); l(hi, 34, 54, 41, 58); l(edge, 41, 48, 51, 48);
  } else {
    g(lo, edge, 11, 29, 15, 27, 16, 40, 22, 45, 29, 44, 38, 46, 45, 44, 52, 43, 56, 45, 57, 53, 52, 60, 42, 62, 28, 62, 17, 60, 9, 53, 8, 46, 13, 43);
    f(mid, 13, 46, 20, 48, 29, 47, 38, 49, 47, 47, 54, 48, 53, 54, 46, 60, 30, 60, 19, 57, 12, 52);
    for (const [x, y] of [[14, 49], [19, 53], [25, 56], [33, 58], [41, 57], [48, 53]] as const) l(hi, x, y, x + 2, y + 3);
    g(0x7c2f35, edge, 32, 50, 43, 50, 41, 53, 34, 53);
  }
}

function eyes(b: PixelBuffer, a: ChibiLook, c: Colour, facing: Facing, blink: boolean) {
  if (facing === 'back') return;
  const side = facing === 'side';
  const dy = side || a.beard ? 0 : -1;
  const { f, l, r } = tools(b, 0, dy);
  switch (a.flair!.eyes) {
    case 'odd':
      if (blink) return;
      if (side) { r(0x2f7fb0, 43, 39, 4, 2); r(0x9fe0f5, 45, 40); }
      else { r(0x2f7fb0, 27, 39, 4, 2); r(0x9fe0f5, 28, 40, 2); r(0x4f7f36, 46, 39, 3, 2); r(0xb5d96b, 47, 40); }
      return;
    case 'shiner': {
      const [x, rx] = side ? [42, 10] : [27, 9];
      wash(b, c, c.skin.map((s, i) => mix(s, [0x2a1638, 0x3b1f52, 0x5b2f78, 0x8a5a86, 0xb49a62][i]!, .72)) as unknown as Ramp, t => t.oval(1, x!, 39 + dy, rx!, 8));
      return;
    }
    case 'liner':
      if (blink) return;
      if (side) { l(0x1b1620, 33, 38, 36, 33, 44, 31, 49, 35); f(0x1b1620, 35, 41, 40, 43, 46, 43, 45, 44, 39, 44); l(0x1b1620, 35, 41, 31, 43); }
      else {
        for (const at of [[21, 41, 25, 42, 30, 42, 33, 40], [21, 42, 25, 43, 30, 43, 33, 41], [20, 33, 24, 31, 29, 31, 33, 33],
          [42, 41, 45, 42, 49, 42, 51, 40], [42, 42, 45, 43, 49, 43, 51, 41], [43, 32, 47, 31, 50, 31]]) l(0x1b1620, ...at);
        l(0x1b1620, 21, 38, 17, 36); l(0x1b1620, 21, 39, 17, 37);
      }
      return;
    case 'wink':
      if (side) { f(c.skin[3], 34, 32, 48, 31, 49, 42, 35, 42); l(0x241c29, 35, 39, 39, 37, 44, 37, 48, 39); l(0x241c29, 35, 40, 39, 38, 44, 38, 48, 40); }
      else { f(c.skin[3], 41, 32, 50, 32, 51, 42, 42, 42); l(0x241c29, 42, 39, 45, 37, 49, 37, 51, 38); l(0x241c29, 42, 40, 45, 38, 49, 38, 51, 39); }
  }
}

/** Everything goes on after the head is finished and before its outline. */
export function wearFlair(b: PixelBuffer, a: ChibiLook, c: Colour, facing: Facing, sway: number, blink: boolean) {
  const { flair } = a;
  if (!flair || a.reference) return;
  if (flair.eyes) eyes(b, a, c, facing, blink);
  if (flair.paint) paint(b, a, c, facing);
  if (flair.whiskers) whiskers(b, a, c, facing);
  if (flair.hair) hair(b, a, c, facing, sway);
  if (flair.hat && !OPEN.has(flair.hat)) hat(b, a, c, facing, sway);
  if (flair.glasses) glasses(b, a, facing);
  if (flair.hat && OPEN.has(flair.hat)) hat(b, a, c, facing, sway);
  for (const kind of flair.piercings ?? []) piercing(b, a, kind, facing);
}
