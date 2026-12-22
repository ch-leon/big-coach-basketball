import { PixelBuffer, mix, shade } from '../pixel';
import type { Head, HeadLook } from '../prototype/head';
import { CHAR_W } from './figure';
import { OUTLINE } from './palette';

export type GroundsPlayerHead = Pick<HeadLook, 'skin' | 'hair' | 'head' | 'headwear' | 'beard' | 'facialHair'>;

// Right-facing crowns at the grounds' native scale. The neck details below
// carry long hair into the walk silhouette, even when the player faces away.
const SHORT_HAIR = ['..lllll...', '.lhhhhhh..', 'hhhhhhhhh.', 'dhhhhhdhd.', 'ddh.......'];
const CROWN: Record<Head, readonly string[]> = {
  short: SHORT_HAIR,
  buzz: ['..........', '...llll...', '..hhhhhh..', '.dhhhhhd..', '.dh.......'],
  mullet: SHORT_HAIR,
  headgear: ['...llll...', '..lhhhhh..', '.dhhdhhdh.', '.dhhhhhdd.', '.dhhhhhh..'],
  headband: SHORT_HAIR,
  curls: ['...ll.ll..', '.hlhhlhhl.', 'lhhlhhhhh.', 'hhlhhldhdh', '.ddhd..d..'],
  braids: ['..l.l.l...', '.ldldldh..', 'hdhdhdhdh.', 'ddhdhdhhd.', 'ddh.......'],
  mohawk: ['....ll....', '....lhl...', '...dhh....', '...dhh....', '....dh....'],
  bald: [],
  ponytail: SHORT_HAIR,
  flatTop: ['.lllllll..', '.lhhhhhhh.', '.hhhhhhhh.', '.dhhhhdhd.', '.dd.......'],
};

const FACE = [
  '...ssss...',
  '..ssssss..',
  '.Ssssssss.',
  '.Ssssssss.',
  '.Ssssssss.',
  'SSssessess',
  'SsSsbsnsbs',
  '.SSsssmsSs',
  '..SSsssSS.',
  '....SSS...',
];

const BACK = [
  '...ssss...',
  '..ssssss..',
  '.Ssssssss.',
  '.Ssssssss.',
  '.Ssssssss.',
  'SSsssssssS',
  'SSsssssssS',
  '.SSsssssS.',
  '..SSsssS..',
  '....SSS...',
];

/** Front and back three-quarter heads, mirrored to match the four walk directions. */
export function groundsPlayerHead(look: GroundsPlayerHead, front: boolean, trim: number, blink: boolean): PixelBuffer {
  const b = new PixelBuffer(CHAR_W, 15);
  const body = {
    s: look.skin, S: shade(look.skin, 0.78), e: blink ? shade(look.skin, 0.65) : OUTLINE,
    b: mix(look.skin, 0xd88078, 0.28), n: mix(look.skin, 0xffdfb0, 0.24), m: shade(look.skin, 0.66),
  };
  const cap = look.headwear?.kind === 'cap' ? look.headwear.color : undefined;
  const head = cap === undefined ? look.head : 'short';
  const hair = head === 'headgear' ? mix(trim, 0xb0cddd, 0.4) : look.hair;
  const h = head === 'buzz' ? mix(hair, look.skin, 0.25) : hair;
  const d = shade(h, 0.65);
  const l = mix(h, 0xf6dcc2, 0.28);
  const draw = (rows: readonly string[], palette: Record<string, number>, x: number, y: number) =>
    b.sprite(rows, palette, x, y);

  draw(front ? FACE : BACK, body, 3, 3);
  if (!front && head !== 'bald' && head !== 'mohawk') {
    draw(['ldhhhhhd', 'dhhhhhhd', 'dhhhhhd.', '.ddddd..'], { d, h, l }, 4, 6);
  }
  if (!front && head === 'mohawk') draw(['lh', 'hh', 'hd', 'hd'], { d, h, l }, 7, 6);
  draw(CROWN[head], { d, h, l }, 3, 2);

  if (head === 'mullet') draw(['.hd', 'lhd', 'hhd', '.d.'], { d, h, l }, 2, 9);
  if (head === 'braids') draw(['hd.h', 'ld.d', 'hd.d', 't..t'], { d, h, l, t: 0xcbb997 }, 2, 9);
  if (head === 'ponytail') draw(['..h', '.th', 'lh.', 'hd.', 'd..'], { d, h, l, t: 0xcbb997 }, 1, 7);

  if (head === 'headgear') {
    draw(front ? ['dh......dd', 'dh.......d', '.d......d.'] : ['dhhhhhhhdd', 'dhhhhhdhdd', '.ddddddd..'], { d, h }, 3, 7);
  } else if (look.headwear?.kind === 'band' || look.headwear?.kind === 'tape' || head === 'headband') {
    const color = look.headwear?.color ?? 0xf3e8d2;
    const band = look.headwear?.kind !== 'tape';
    draw(band ? ['bbbbbbbbb', 'b.......b'] : ['.bbbbbb..', 'bb......b'], { b: color }, 3, 6);
  }

  if (cap !== undefined) {
    const hat = { c: cap, l: mix(cap, 0xf8eddd, 0.27), d: shade(cap, 0.66), t: mix(cap, 0xe9cf90, 0.33) };
    draw(front
      ? ['...llcc....', '..lccccd...', '.lccccctd..', '.ccccccddd.', 'dccccdddddd']
      : ['...llcc....', '..lccccd...', '.lccccccd..', '.cccccccdd.', '.dddtdddd..'], hat, 3, 2);
  }

  if (front && look.beard) draw(['d.....d', 'dhhhhd.'], { d: shade(look.hair, 0.65), h: look.hair }, 5, 10);
  if (front && look.facialHair === 'moustache') draw(['hh'], { h: look.hair }, 9, 10);
  if (front && look.facialHair === 'stubble') draw(['.sss.'], { s: mix(look.hair, look.skin, 0.7) }, 7, 11);
  return b;
}
