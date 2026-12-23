// src/match/hoops/view/art/look.ts — who a basketball player looks like, and what his
// side wears. The ramps follow the chibi studies (labs/art/chibi/ink.ts): five steps
// from deep to glint, warm shadows, one ink for every outline. A look is a pure function
// of the player's identity (side, name, number, position), so the same player is drawn
// the same in every match, on every seed and after every seek. It never touches the
// match's Rng: art must not change a single dice roll.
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

/** Skin tones, light to deep (the first four are the chibi studies' ramps). */
export const SKINS: readonly Ramp[] = [
  [0x74383a, 0xc66b56, 0xed946c, 0xffbc8f, 0xffdcaf],
  [0x5d2a31, 0x9a4636, 0xc86c45, 0xec9863, 0xffbf89],
  [0x502536, 0x8d4033, 0xb85f3d, 0xd88250, 0xf4ae6d],
  [0x401e2a, 0x6b322b, 0x91462f, 0xb66541, 0xe59760],
  [0x2a1620, 0x4a2422, 0x6a3826, 0x8c5034, 0xb8764a],
];

export const HAIRS: readonly Ramp[] = [
  [0x141425, 0x201c30, 0x342939, 0x54404a, 0x926450],
  [0x1c1520, 0x311e23, 0x4a2a26, 0x71412f, 0xa55c3b],
  [0x241823, 0x472724, 0x713e28, 0xa55932, 0xe59452],
  ramp(0xd9b04c),
  ramp(0xb4532a),
];

export type HairStyle = 'buzz' | 'short' | 'afro' | 'flattop' | 'bun' | 'bald' | 'twists';
export const HAIR_STYLES: readonly HairStyle[] = ['buzz', 'short', 'afro', 'flattop', 'bun', 'bald', 'twists'];

/** Sneaker colours: white, black, a fluoro, and the side's own colour (index 3). */
const SHOES = [0xf2f0f6, 0x2b2838, 0x9bea3a] as const;

export interface HoopsLook {
  skin: number;
  hair: number;
  style: HairStyle;
  /** 0 white, 1 black, 2 fluoro, 3 the side's colour. */
  shoe: number;
  /** A sweatband on the head, in the side's trim. */
  band: boolean;
  /** Extra art px of leg and body: guards 0, wings 1, bigs 2. */
  tall: number;
}

export interface HoopsKit {
  side: Side;
  jersey: Ramp;
  trim: Ramp;
  shorts: Ramp;
  sock: Ramp;
  number: number;
  shoes: readonly number[];
}

/** The two sides' kits. Home is red with gold trim, away deep blue with white: far apart in hue and in lightness. */
export const KIT_BASE: Readonly<Record<Side, { jersey: number; trim: number; shorts: number; number: number }>> = {
  home: { jersey: 0xc62828, trim: 0xffc83d, shorts: 0xb02222, number: CHALK },
  away: { jersey: 0x1e4fa8, trim: 0xf4f6ff, shorts: 0x1a4594, number: CHALK },
};

export function kitFor(side: Side): HoopsKit {
  const k = KIT_BASE[side];
  return { side, jersey: ramp(k.jersey), trim: ramp(k.trim), shorts: ramp(k.shorts), sock: ramp(0xf2f0f6), number: k.number, shoes: [...SHOES, k.jersey] };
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

const TALL: Readonly<Record<Position, number>> = { PG: 0, SG: 1, SF: 1, PF: 2, C: 2 };

export interface Identity {
  side: Side;
  name: string;
  num: number;
  pos: Position;
}

/** A player's look from who he is: skin, hair, hairstyle, sneakers and build. */
export function lookFor(p: Identity): HoopsLook {
  const h = hashKey(`${p.side}|${p.name}|${p.num}`);
  const style = HAIR_STYLES[(h >>> 3) % HAIR_STYLES.length]!;
  return {
    skin: h % SKINS.length,
    hair: (h >>> 7) % HAIRS.length,
    style,
    shoe: (h >>> 11) % 4,
    band: style !== 'afro' && style !== 'bun' && (h >>> 14) % 4 === 0,
    tall: TALL[p.pos],
  };
}

const sameFace = (a: HoopsLook, b: HoopsLook): boolean => a.skin === b.skin && a.hair === b.hair && a.style === b.style;

/**
 * Looks for a side's five, in slot order: each its own `lookFor`, except that a player
 * who would share a face (skin, hair and style) with a teammate before him takes the next
 * hairstyle along until he doesn't. Still a pure function of the five identities.
 */
export function teamLooks(players: readonly Identity[]): HoopsLook[] {
  const out: HoopsLook[] = [];
  for (const p of players) {
    let look = lookFor(p);
    for (let i = 1; i < HAIR_STYLES.length && out.some((o) => sameFace(o, look)); i++) {
      const style = HAIR_STYLES[(HAIR_STYLES.indexOf(look.style) + 1) % HAIR_STYLES.length]!;
      look = { ...look, style, band: look.band && style !== 'afro' && style !== 'bun' };
    }
    out.push(look);
  }
  return out;
}

/** A texture key that changes whenever anything painted into a player's atlas does. */
export function atlasKey(look: HoopsLook, side: Side, num: number): string {
  return `hoops-p-${side}-${num}-${look.skin}${look.hair}${look.style}${look.shoe}${look.band ? 1 : 0}${look.tall}`;
}
