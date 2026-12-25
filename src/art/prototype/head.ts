import { PixelBuffer, mix, shade } from '../pixel';
import { OUTLINE, type Kit } from '../match/kit';

export const HEAD_OPTIONS = ['short', 'buzz', 'mullet', 'headgear', 'headband', 'curls', 'braids', 'mohawk', 'bald', 'ponytail', 'flatTop'] as const;
export type Head = typeof HEAD_OPTIONS[number];
// Front/back are the familiar three-quarter turns; side is a right-facing profile.
// The actor mirrors every view for leftward travel.
export type Facing = 'front' | 'back' | 'side';
export const JAWS = ['round', 'square', 'narrow'] as const;
export const PROFILE_JAWS = [...JAWS, 'broad', 'long', 'soft'] as const;
export interface HeadLook {
  /** A prepainted 17 × 18 head for a small training pose, including its expression. */
  headPixels?: PixelBuffer;
  skin: number;
  hair: number;
  hairTie?: number;
  head: Head;
  beard: boolean;
  jaw?: typeof PROFILE_JAWS[number];
  facialHair?: 'stubble' | 'moustache';
  features?: 'soft' | 'strong' | 'fine';
  headwear?: { kind: 'cap' | 'tape' | 'band'; color: number };
}

/** Paint the same hair and gear at match or portrait scale. */
export function paintHeadwear(b: PixelBuffer, a: HeadLook, kit: Kit, facing: Facing, sway: number, scale = 1): void {
  const hairShade = shade(a.hair, .65);
  const hairLight = mix(a.hair, 0xf6dcc2, .3);
  const hairTie = a.hairTie ?? kit.trim;
  const gear = mix(kit.trim, 0xb0cddd, .4);
  const rect = (x: number, y: number, w: number, h: number, color: number) =>
    b.fillRect(x * scale, y * scale, w * scale, h * scale, color);
  const dot = (x: number, y: number, color: number) => rect(x, y, 1, 1, color);
  const line = (x: number, y: number, x2: number, y2: number, color: number) =>
    b.line(x * scale, y * scale, x2 * scale, y2 * scale, color);
  const polygon = (points: number[][], color: number) =>
    b.fillPoly(points.map(([x, y]) => ({ x: x! * scale, y: y! * scale })), color);

  // Hair has broad light/shade clusters and genuinely different outer shapes.
  if (a.head === 'short' || a.head === 'headband' || a.head === 'mullet' || a.head === 'ponytail' || a.head === 'braids') {
    polygon([[3, 3], [6, 1], [12, 1], [15, 4], [15, 7], [11, 6], [9, 7], [6, 6], [4, 10], [2, 9], [2, 5]], a.hair);
    line(4, 3, 10, 2, hairLight); rect(3, 4, 3, 2, hairLight);
    rect(2, 7, 2, 5, hairShade);
  }
  const s = Math.max(-1, Math.min(1, Math.round(sway)));
  if (a.head === 'mullet') {
    // The roots stay at the neck; the tail below them swings.
    polygon([[2, 7], [5, 8], [5, 16 + s], [2, 17 + s], [1, 13 + s]], a.hair);
    rect(2, 10 + s, 1, 5, hairLight); rect(4, 12 + s, 1, 5, hairShade);
  }
  if (a.head === 'ponytail') {
    polygon([[2, 5], [4, 6], [3, 10 + s], [3, 14 + s], [1, 16 + s], [0, 13 + s], [0, 8 + s]], a.hair);
    rect(1, 7, 2, 1, hairTie); rect(0, 9 + s, 1, 4, hairLight);
  }
  if (a.head === 'braids') {
    for (const x of [4, 7, 10, 13]) line(x, 2, x - 1, 6, hairShade);
    rect(1, 8, 2, 8 + s, a.hair); rect(4, 11 + s, 1, 6, hairShade);
    for (const y of [9, 12, 15]) dot(1, y + s, hairLight);
    dot(1, 16 + s, hairTie);
  }
  if (a.head === 'buzz') {
    polygon([[4, 4], [6, 2], [11, 2], [14, 4], [14, 6], [6, 5], [3, 7]], mix(a.hair, a.skin, .25));
    line(5, 3, 11, 3, hairLight); rect(3, 6, 1, 3, hairShade);
    if (facing === 'back') polygon([[3, 6], [14, 6], [14, 12], [11, 14], [5, 13]], mix(a.hair, a.skin, .35));
  }
  if (a.head === 'flatTop') {
    polygon([[3, 1], [13, 1], [14, 3], [14, 7], [5, 6], [4, 10], [2, 9], [2, 3]], a.hair);
    rect(3, 1, 9, 2, hairLight); rect(2, 6, 2, 6, hairShade);
  }
  if (a.head === 'curls') {
    polygon([[2, 2], [5, 2], [5, 0], [10, 0], [10, 1], [14, 1], [14, 3], [16, 3], [16, 7], [13, 8], [10, 6], [7, 8], [4, 7], [3, 12], [1, 11], [0, 6], [0, 3]], a.hair);
    for (const [x, y] of [[2, 3], [5, 1], [9, 2], [12, 3], [4, 5]]) rect(x!, y!, 2, 2, hairLight);
    rect(1, 7, 2, 4, hairShade);
  }
  if (a.head === 'mohawk') {
    polygon([[7, 0], [10, 0], [12, 3], [11, 7], [8, 6], [7, 3]], a.hair);
    rect(7, 1, 2, 3, hairLight);
    if (facing === 'back') rect(8, 5, 3, 10, a.hair);
  }
  if (a.head === 'headgear' && !a.headwear) {
    polygon([[4, 2], [12, 2], [15, 5], [15, 8], [12, 7], [5, 7], [4, 13], [2, 12], [1, 6]], gear);
    line(4, 3, 11, 3, mix(gear, 0xffffff, .5));
    rect(2, 7, 3, 6, shade(gear, .65));
    for (const x of [5, 8, 11]) rect(x, 4, 1, 2, OUTLINE);
    rect(3, 9, 1, 2, mix(gear, 0xffffff, .4));
    line(4, 13, 8, 16, shade(gear, .65)); line(8, 16, 12, 15, gear);
  }
  if (a.head === 'headband') {
    rect(2, 6, 13, 2, 0xf3e8d2);
    rect(2, 7, 13, 1, mix(kit.trim, 0xf3e8d2, .4));
    line(2, 8, 0, 11 + s, 0xf3e8d2); line(2, 8, 2 + Math.min(0, s), 13 + s, 0xf3e8d2);
  }

}

/** Cosmetic caps, ear tape and cloth bands share a palette across both scales. */
export function paintProfileHeadwear(b: PixelBuffer, wear: NonNullable<HeadLook['headwear']>, facing: Facing, scale = 1): void {
  const { kind, color } = wear;
  const dark = shade(color, .64);
  const light = mix(color, 0xfff1d9, .30);
  const rect = (x: number, y: number, w: number, h: number, ink: number) =>
    b.fillRect(x * scale, y * scale, w * scale, h * scale, ink);
  const polygon = (points: readonly (readonly [number, number])[], ink: number) =>
    b.fillPoly(points.map(([x, y]) => ({ x: x * scale, y: y * scale })), ink);

  if (kind === 'cap') {
    polygon([[1, 6], [3, 3], [6, 1], [11, 1], [14, 3], [16, 6], [15, 12], [13, 13],
      [12, facing === 'back' ? 13 : 7], [5, 7], [4, 13], [2, 12]], dark);
    polygon([[2, 6], [4, 3], [7, 2], [11, 2], [14, 4], [15, 6], [13, 7], [4, 7]], color);
    rect(6, 2, 5, 1, light);
    for (const x of [4, 8, 12]) {
      rect(x, 4, 1, 2, dark);
      rect(x + 1, 4, 2, 1, light);
    }
    rect(2, 8, 2, 3, color);
    rect(3, 9, 1, 2, OUTLINE);
    rect(14, 8, 1, 3, color);
    if (facing !== 'back') polygon([[3, 11], [5, 13], [8, 16], [7, 16], [4, 14]], dark);
  } else if (kind === 'tape') {
    const side = facing === 'side';
    polygon([[1, 7], [4, 6], [13, 6], [15, 7], [15, 8], [12, 8], [4, 7], [2, 9]], color);
    rect(side ? 5 : 1, 8, 2, 4, color);
    rect(side ? 7 : 3, 9, 1, 3, dark);
    if (!side) rect(14, 8, 2, 3, color);
  } else {
    polygon([[1, 7], [4, 6], [12, 6], [15, 7], [15, 8], [1, 8]], color);
    rect(4, 6, 8, 1, light);
    rect(2, 8, 13, 1, dark);
    if (facing !== 'front') rect(2, 9, 2, 2, color);
  }
}

/**
 * Large, original three-quarter heads: two eyes, visible cheek and recognisable hair outlines.
 * `sway` (#670) lifts (-1) or drops (+1) the long hair a pixel against the stride: mullet, ponytail,
 * braids and the headband's tails. The two upward gazes are drawn within the same head and collar.
 */
export function drawHead(a: HeadLook, kit: Kit, facing: Facing, sway = 0, lookUp = 0): PixelBuffer {
  if (a.headPixels) return a.headPixels;
  const b = new PixelBuffer(17, 18);
  const skinShade = shade(a.skin, .74);
  const skinLight = mix(a.skin, 0xffefd9, .17);
  const hairShade = shade(a.hair, .65);
  const hairLight = mix(a.hair, 0xf6dcc2, .3);
  const gear = a.headwear?.kind === 'cap' ? a.headwear.color : mix(kit.trim, 0xb0cddd, .4);
  const polygon = (points: number[][], colour: number) => b.fillPoly(points.map(([x, y]) => ({ x: x!, y: y! })), colour);
  const profile = facing === 'side';
  const up = Math.max(0, Math.min(2, Math.round(lookUp)));
  const rearEarY = facing === 'back' ? 9 - up : 9;
  // The eye line, nose and mouth travel together. A fringe or headband still covers the brow.
  const eyeY = Math.max(a.headwear || ['headband', 'headgear', 'curls'].includes(a.head) ? 8 : 7, 9 - up);
  // Keep the ears, eye line and neck anchor fixed. Only the lower face changes shape.
  const jaw = a.jaw === 'broad' ? 2 : a.jaw === 'square' ? 1 : a.jaw === 'narrow' || a.jaw === 'long' ? -1 : 0;
  const chin = a.jaw === 'long' ? 17 : a.jaw === 'soft' ? 15 : 16;
  const face = profile
    ? [[7, 3], [12, 3], [14, 6], [14, 9 - up], [16, 11 - up], [14, 13 - up], [14, 14], [11 + jaw, chin], [7 - jaw, chin], [4, 12], [4, 7]]
    : [[5, 3], [12, 3], [15, 6], [15, 12 + jaw], [12 + jaw, chin], [5 - jaw, chin], [2, 12 + jaw], [2, 7]];
  polygon(face, skinShade);
  polygon([[6, 4], [12, 4], [14, 6], [14, 12], [11 + jaw, 15], [6 - jaw, 14], [4, 11], [4, 7]], a.skin);
  b.fillRect(6, 5, 6, 2, skinLight);
  b.fillRect(2, 9, 2, 3, a.skin); // Far ear.
  if (profile) {
    b.fillRect(6, 9, 2, 3, skinShade); // Ear behind the single visible eye.
    b.fillRect(14, 10 - up, 2, 2, skinLight); // Nose breaks the cheek silhouette.
  } else b.fillRect(14, rearEarY, 2, 3, skinLight); // Near ear.

  // Rear hair volume keeps the same outer silhouette; the far eye never leaks through.
  if (facing === 'back' && !['bald', 'buzz', 'mohawk'].includes(a.head)) {
    polygon(face, a.head === 'headgear' ? gear : a.hair);
    b.fillRect(3, 8, 3, 5, a.head === 'headgear' ? shade(gear, .65) : hairShade);
    b.fillRect(6, 5, 4, 3, a.head === 'headgear' ? mix(gear, 0xffffff, .25) : hairLight);
    b.fillRect(14, rearEarY, 2, 3, a.skin);
    b.fillRect(7, 15, 5, 1, skinShade);
  }

  paintHeadwear(b, a, kit, facing, sway);
  if (a.headwear) paintProfileHeadwear(b, a.headwear, facing);

  if (profile) {
    b.fillRect(12, eyeY, 2, 2, OUTLINE); b.set(12, eyeY + (up ? 1 : 0), 0xfff4dc);
    b.set(15, 11 - up, skinLight);
    if (a.beard) {
      polygon([[8, 12], [11, 14], [14, 13], [14, 15], [11 + jaw, 17], [7 - jaw, 16], [6, 13]], a.hair);
      b.fillRect(9, 16, 3, 1, hairShade);
    } else if (a.facialHair === 'stubble') {
      polygon([[7, 13], [10, 15], [13, 14], [11 + jaw, 16], [7 - jaw, 15]], mix(a.skin, a.hair, .48));
    } else if (a.facialHair === 'moustache') {
      b.fillRect(12, 13 - up, 3, 1, a.hair);
    }
    b.fillRect(13, 14 - up, 2, 1, mix(a.skin, 0x4a252b, .65));
    if (up && !a.beard) b.fillRect(9, 14, 3, 1, skinLight);
  } else if (facing === 'front') {
    b.fillRect(6, eyeY, 2, 3, OUTLINE); b.fillRect(11, eyeY, 2, 3, OUTLINE);
    const whiteY = eyeY + (up ? 2 : 0);
    b.set(6, whiteY, 0xfff4dc); b.set(11, whiteY, 0xfff4dc);
    b.set(10, 12 - up, skinLight);
    if (a.beard) {
      polygon([[4, 12], [6, 13], [8, 14], [12, 13], [14, 12], [13 + jaw, 15], [11 + jaw, 17], [6 - jaw, 16]], a.hair);
      b.fillRect(8, 14, 3, 1, a.skin); b.fillRect(7, 16, 4, 1, hairShade);
    } else if (a.facialHair === 'stubble') {
      polygon([[4, 13], [8, 15], [13, 13], [12 + jaw, 15], [10 + jaw, 16], [6 - jaw, 15]], mix(a.skin, a.hair, .48));
    } else if (a.facialHair === 'moustache') {
      b.fillRect(7, 13 - up, 2, 1, a.hair);
      b.fillRect(10, 13 - up, 2, 1, a.hair);
    }
    // A closed, two-pixel mouth: stronger than cheek shading, softer than the eyes.
    b.fillRect(8, 14 - up, 2, 1, mix(a.skin, 0x4a252b, .65));
    if (up && !a.beard) b.fillRect(7, 14, 4, 1, skinLight);
  } else if (up) {
    // From behind, the crown settles toward the collar and the visible nape shortens.
    // Keep the outside hair, hanging tails and headgear straps in place.
    const crown = a.head === 'bald' ? a.skin : a.head === 'headgear' ? gear
      : a.head === 'buzz' ? mix(a.hair, a.skin, .35) : a.head === 'mohawk' ? a.hair : hairShade;
    const width = a.head === 'mohawk' ? 3 : 7;
    const x = a.head === 'mohawk' ? 8 : 5;
    b.fillRect(x, 13, width, up, crown);
    b.fillRect(7, 13 + up, 5, 1, skinShade);
    b.fillRect(14, rearEarY, 2, 2, skinLight);
  }
  return b;
}
