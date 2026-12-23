// Haircuts from behind. Each cut has its own neckline, so a dark head is not a plain oval (#1719).
import { luminance } from '../../../art/match/kit';
import { jawTools } from './features';
import type { ChibiLook } from './identity';
import { ink, mix, tools, type Colour, type PixelBuffer } from './ink';

/** Black and dark brown strands need more light when the whole view is hair. Fair hair keeps its ramp. */
export function rearColour<C extends Pick<Colour, 'hair'>>(c: C): C {
  const [edge, lo, mid] = c.hair;
  if (luminance(mid) >= 75) return c;
  const lit = (t: number) => mix(mid, 0xffe6dc, t);
  return { ...c, hair: [edge, lo, lit(0.1), lit(0.24), lit(0.42)] };
}

const cuts = ['short', 'buzz', 'mohawk', 'headband', 'ponytail', 'flatTop', 'braids'];
export function hasRearCut(a: ChibiLook) {
  return !a.reference && cuts.includes(a.head);
}

/** These replace the crown too. The others sit under the crown their front view already has. */
export function isWholeRearCut(a: ChibiLook) {
  return hasRearCut(a) && !['headband', 'ponytail', 'braids'].includes(a.head);
}

/** The bare back of the head. The cut goes over it and leaves the nape open. */
export function rearScalp(b: PixelBuffer, a: ChibiLook, c: Colour) {
  const { g, f, l } = jawTools(b, a, 'back');
  const [d, s, m] = c.skin;
  g(s, ink, 5, 23, 12, 15, 33, 10, 47, 15, 51, 21, 53, 38, 50, 47, 39, 54, 34, 59, 22, 58, 12, 51, 6, 42, 4, 33);
  f(m, 7, 26, 14, 16, 33, 13, 46, 17, 50, 26, 49, 40, 45, 48, 38, 53, 33, 57, 23, 56, 14, 50, 8, 41);
  // Two tendons and the shadow behind the ear.
  f(s, 38, 40, 43, 38, 44, 46, 39, 51, 36, 50);
  l(s, 21, 52, 23, 56);
  l(s, 32, 52, 31, 56);
  l(d, 43, 46, 40, 50);
}

export function rearHair(b: PixelBuffer, a: ChibiLook, c: Colour, sway: number) {
  const { g, f, l } = jawTools(b, a, 'back');
  const { r } = tools(b);
  const [, s, m] = c.skin;
  const [edge, lo, mid, hi, tip] = c.hair;
  const drift = Math.min(3, Math.max(-3, sway));
  const style = a.head;

  // Clippers leave steps of scalp. The lowest one ends above a bare nape.
  const fade = (top: number) => {
    f(mix(m, lo, 0.3), 5, 24, 51, 24, 51, 32, 44, 34, 41, top + 14, 34, top + 18, 22, top + 18, 13, top + 15, 6, top + 8);
    f(mix(m, lo, 0.52), 5, 22, 51, 22, 50, 30, 43, 33, 39, top + 9, 32, top + 12, 21, top + 12, 11, top + 9, 5, top + 3);
  };

  if (style === 'short') {
    f(mix(s, lo, 0.45), 8, 41, 43, 40, 40, 47, 35, 52, 21, 53, 13, 49);
    g(lo, edge, 4, 29, 4, 20, 8, 13, 16, 8, 26, 5, 34, 5, 39, 2, 40, 6, 47, 5, 46, 9, 52, 14, 54, 24, 52, 32,
      43, 35, 42, 41, 38, 46, 35, 44, 32, 49, 28, 46, 23, 50, 20, 46, 15, 48, 13, 44, 6, 42, 4, 36);
    // Locks fall away from the double crown.
    f(mid, 29, 15, 19, 16, 11, 21, 7, 30, 9, 37, 13, 28, 20, 21);
    f(mid, 27, 19, 20, 25, 15, 34, 16, 44, 21, 34, 25, 26);
    f(mid, 30, 20, 26, 29, 24, 38, 27, 44, 30, 36, 33, 27);
    f(mid, 33, 19, 36, 27, 35, 37, 37, 43, 40, 34, 40, 25);
    f(mid, 34, 15, 41, 18, 45, 24, 45, 30, 50, 25, 49, 18, 42, 13);
    f(mid, 12, 14, 20, 9, 31, 7, 43, 8, 48, 12, 38, 11, 26, 12);
    l(hi, 24, 17, 16, 20, 11, 27);
    l(hi, 23, 24, 19, 31, 17, 38);
    l(hi, 29, 25, 27, 33, 27, 40);
    l(hi, 35, 22, 38, 28, 38, 36);
    l(hi, 38, 16, 45, 20, 48, 24);
    f(hi, 17, 11, 26, 8, 36, 7, 27, 10);
    l(tip, 21, 9, 28, 7, 33, 7);
    l(edge, 27, 17, 31, 16, 34, 18);
    l(edge, 22, 32, 20, 40, 21, 45);
    l(edge, 33, 30, 32, 39, 33, 45);
    l(edge, 12, 32, 11, 39);
    return;
  }

  if (style === 'buzz') {
    fade(30);
    // An even clip over the whole crown, with a straight clipped edge.
    const clip = mix(m, lo, 0.72), grain = mix(clip, edge, 0.4), light = mix(clip, hi, 0.4);
    g(clip, edge, 4, 30, 4, 22, 8, 14, 16, 8, 24, 6, 36, 6, 45, 9, 51, 15, 53, 25, 50, 31, 43, 32, 37, 34, 27, 35, 16, 34, 8, 32);
    f(mix(clip, hi, 0.18), 9, 20, 15, 13, 24, 9, 36, 9, 44, 12, 34, 14, 22, 17, 13, 24);
    for (const [x, y] of [[9, 26], [13, 21], [15, 29], [19, 24], [21, 17], [24, 30], [26, 22], [29, 14], [32, 27],
      [35, 19], [38, 29], [41, 23], [44, 16], [47, 26]]) {
      r(grain, x, y, 2);
      r(light, x + 1, y - 2, 2);
    }
    l(light, 15, 13, 23, 9, 33, 8);
    return;
  }

  if (style === 'mohawk') {
    fade(24);
    // One strip runs from the front spikes to a point on the nape.
    g(lo, edge, 9, 21, 13, 16, 9, 11, 18, 10, 16, 6, 25, 7, 23, 3, 33, 5, 35, 1, 41, 5, 47, 2, 48, 7, 54, 4, 52, 10,
      55, 13, 50, 18, 42, 19, 39, 22, 41, 25, 37, 27, 39, 31, 35, 33, 36, 37, 33, 39, 33, 43, 28, 50, 24, 44, 25, 40,
      21, 39, 22, 34, 18, 33, 20, 28, 16, 27, 18, 22);
    f(mid, 13, 16, 21, 11, 19, 8, 29, 9, 27, 5, 34, 7, 36, 4, 39, 9, 46, 6, 44, 11, 51, 8, 46, 16, 37, 17, 34, 25,
      31, 38, 28, 46, 26, 39, 24, 29, 22, 19);
    l(hi, 26, 8, 31, 10, 35, 9);
    l(hi, 35, 7, 39, 11, 44, 9);
    l(hi, 24, 16, 27, 21, 32, 17);
    l(hi, 25, 25, 28, 29, 32, 25);
    l(hi, 26, 33, 28, 37, 31, 33);
    l(tip, 44, 10, 48, 8);
    l(tip, 27, 20, 31, 17);
    l(edge, 25, 21, 28, 25, 34, 21);
    l(edge, 25, 30, 28, 33, 32, 29);
    l(edge, 27, 38, 28, 41, 31, 38);
    return;
  }

  if (style === 'flatTop') {
    fade(23);
    // A square block over short sides and a boxed neckline.
    const sides = mix(m, lo, 0.74);
    g(sides, edge, 5, 19, 52, 18, 51, 27, 46, 30, 43, 32, 42, 38, 15, 40, 14, 37, 8, 35, 5, 28);
    g(lo, edge, 4, 25, 3, 12, 5, 6, 9, 4, 15, 4, 17, 3, 33, 3, 35, 4, 46, 4, 50, 6, 53, 10, 53, 23, 47, 24, 45, 22,
      40, 25, 36, 23, 30, 26, 25, 24, 20, 26, 15, 24, 10, 27);
    f(mid, 6, 12, 8, 7, 18, 5, 35, 5, 46, 6, 50, 9, 49, 14, 39, 13, 27, 14, 15, 13, 9, 17);
    l(hi, 9, 8, 18, 6, 34, 6, 46, 7);
    l(hi, 8, 11, 20, 9, 38, 9, 48, 11);
    l(tip, 12, 7, 18, 6, 26, 6);
    for (const x of [10, 17, 24, 31, 38, 45]) {
      l(mid, x, 15, x, 21);
      l(edge, x + 3, 16, x + 3, 22);
    }
    for (const [x, y] of [[11, 30], [17, 33], [23, 30], [29, 34], [35, 30], [40, 34]]) r(mix(sides, edge, 0.4), x, y, 2);
    return;
  }

  if (style === 'headband') {
    // Shaggy ends flick out below the cloth. The band itself is painted by the crown.
    g(lo, edge, 5, 28, 20, 24, 44, 23, 47, 30, 43, 33, 43, 40, 46, 45, 40, 44, 41, 51, 35, 47, 33, 54, 28, 48, 24, 55,
      20, 49, 14, 53, 13, 47, 7, 49, 9, 43, 4, 41, 6, 35);
    f(mid, 9, 31, 15, 28, 13, 36, 13, 44, 9, 39);
    f(mid, 18, 28, 25, 26, 21, 36, 21, 46, 17, 50, 16, 38);
    f(mid, 28, 26, 34, 25, 30, 35, 30, 45, 26, 51, 25, 38);
    f(mid, 37, 25, 42, 26, 39, 34, 40, 42, 36, 45, 34, 35);
    l(hi, 12, 31, 10, 37);
    l(hi, 22, 28, 19, 36, 19, 43);
    l(hi, 31, 27, 28, 35, 28, 43);
    l(hi, 39, 27, 37, 34, 38, 40);
    l(edge, 16, 31, 14, 39, 15, 46);
    l(edge, 26, 30, 23, 38, 24, 47);
    l(edge, 35, 29, 32, 37, 33, 46);
    return;
  }

  if (style === 'ponytail') {
    // Hair is combed up from a clean nape into the tie.
    g(lo, edge, 5, 22, 14, 14, 35, 12, 50, 19, 50, 29, 44, 32, 40, 38, 31, 44, 21, 45, 12, 42, 6, 36, 4, 30);
    f(mid, 47, 21, 34, 22, 18, 32, 34, 27, 47, 27);
    f(mid, 42, 32, 31, 32, 19, 36, 30, 38, 37, 37);
    f(mid, 27, 42, 18, 39, 12, 39, 18, 43);
    l(hi, 45, 23, 33, 25, 21, 32);
    l(hi, 38, 34, 29, 35, 20, 37);
    l(edge, 45, 29, 32, 30, 20, 35);
    l(edge, 36, 39, 27, 39, 19, 38);
    return;
  }

  if (style === 'braids') {
    // Ropes hang straight from the crown past the collar, the full width of the neck.
    // Bare skin beside them, a gathered tail or a central tie turns them into a bearded face.
    const ends = [54, 58, 61, 59, 62, 58, 53];
    g(lo, edge, 4, 24, 20, 18, 46, 18, 52, 24, 51, 34, 48, 44, 47, 53, 39, 59, 16, 59, 9, 55, 6, 46, 3, 34);
    for (const [n, end] of ends.entries()) {
      const top = 25 - Math.round(Math.sin(n / 6 * Math.PI) * 4);
      const at = (y: number) => {
        const t = (y - top) / (end - top);
        return Math.round(6 + n * 6.6 + (3 - n) * .7 * t + drift * Math.max(0, t - .6) * 2);
      };
      l(lo, at(48) + 1, 48, at(end) + 1, end);
      r(edge, at(end), end, 4);
      // Each knot steps down the rope. Neighbours are offset by half a knot.
      for (let y = top + (n % 2 ? 3 : 0); y < end - 1; y += 6) {
        r(mid, at(y), y, 4, Math.min(4, end - y));
        r(hi, at(y), y, 3, 2);
      }
      if (n < ends.length - 1) for (let y = top; y < end - 2; y++) r(edge, at(y) + 5, y, 1);
    }
  }
}
