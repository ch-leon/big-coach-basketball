// src/match/hoops/view/art/look.ts — what the basketball art shares: who a player is, the
// two sides' colours, the outline ink and the five-step ramp of the chibi studies
// (labs/art/chibi/ink.ts), deep to glint with warm shadows. What a player looks like is a
// pure function of who he is (hooper/cast.ts hashes it with hashKey), so he is drawn the
// same in every match, on every seed and after every seek. It never touches the match's
// Rng: art must not change a single dice roll.
import { mix, shade } from '../../../../art/pixel';
import type { Side } from '../../court';
import type { Position } from '../../sheets';

/** deep, shadow, base, light, glint. */
export type Ramp = readonly [number, number, number, number, number];

/** The one outline colour, and the warm off-white of lines, numbers and socks. */
export const INK = 0x191629;
export const CHALK = 0xfff6df;

/** A five-step ramp from one colour, as the chibi studies' `dye` builds it. */
export function ramp(c: number): Ramp {
  const r = (c >> 16) & 0xff;
  const g = (c >> 8) & 0xff;
  const b = c & 0xff;
  const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 75;
  return [mix(shade(c, 0.47), 0x18132a, 0.48), mix(shade(c, 0.74), 0x21193e, 0.18), c, mix(c, 0xedeafa, dark ? 0.18 : 0.26), mix(c, 0xfff7e3, 0.58)];
}

export interface SideColours {
  jersey: number;
  trim: number;
  shorts: number;
}
/** The lab's two kits. Home is red with gold trim, away deep blue with white: far apart in hue and in lightness. */
export const LAB_KITS: Readonly<Record<Side, SideColours>> = {
  home: { jersey: 0xc62828, trim: 0xffc83d, shorts: 0xb02222 },
  away: { jersey: 0x1e4fa8, trim: 0xf4f6ff, shorts: 0x1a4594 },
};
/** The two sides' colours: the lab's, until a club match dresses its own (`dressSides`). Read it when painting, never at load. */
export const KIT_BASE: Record<Side, SideColours> = { home: { ...LAB_KITS.home }, away: { ...LAB_KITS.away } };

/** Dress both sides for the match about to be drawn, floor, crowd and boards with them; nothing puts the lab's back. */
export function dressSides(kits: Readonly<Record<Side, SideColours>> = LAB_KITS): void {
  KIT_BASE.home = { ...kits.home };
  KIT_BASE.away = { ...kits.away };
}

/** FNV-1a: the same string, the same number, everywhere. */
export function hashKey(key: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  // A final avalanche, so keys that differ in one letter spread over every field.
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

export interface Identity {
  side: Side;
  name: string;
  num: number;
  pos: Position;
  id?: number;
  rosterKey?: string;
  heightCm?: number;
}
