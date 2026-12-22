// src/art/match/fans.ts — one supporter, in the match players' style (#1617).
//
// The head is the players' own (labs/art/chibi/head.ts: their hair, jaws, beards and
// inked eyes), painted at its master size and shrunk to the stands; the shoulders and
// arms use the same ink and colour ramps. A supporter is drawn waist-up at FAN_PX
// texels to a world pixel, as fine as the players beside him, then pulled toward one
// dusty tone (HUSH) so a full stand stays quieter than the play in front of it.
//
// Pure + deterministic.
import { head } from '../../labs/art/chibi/head';
import { PixelBuffer, dye, ink, palette, tools, type Colour, type Ramp } from '../../labs/art/chibi/ink';
import type { ChibiLook } from '../../labs/art/chibi/identity';
import { kitFromColors } from './kit';
import type { CrowdFrame, CrowdView } from './crowd';

/** Texels to a world pixel: the players' own detail at the match zoom. */
export const FAN_PX = 2;
/** A frame in texels; the waist is on its last row. */
export const FAN_W = 32;
export const FAN_H = 52;

/** What every supporter fades toward, and how far. */
const DUST = 0x5f5a6b;
const HUSH = 0.15;

type Wear = 'jersey' | 'scarf' | 'hoodie' | 'singlet' | 'polo';
type Hat = 'cap' | 'beanie' | 'bucket';

interface Fan {
  look: Partial<ChibiLook> & Pick<ChibiLook, 'head' | 'skin' | 'hair'>;
  wear: Wear;
  hat?: Hat;
  /** A youngster: a smaller head, lower in the row. */
  kid?: true;
  /** Watches with his lips pressed; the rest half smile. */
  stern?: true;
}

const FAIR_SKIN = 0xf3c9a0;
const TAN_SKIN = 0xd59a68;
const BROWN_SKIN = 0xb97a4e;
const DARK_SKIN = 0x8a5636;
const BLACK = 0x16141c;
const BROWN = 0x3a2416;
const BLOND = 0xd9b04c;
const GINGER = 0xa5522b;
const GREY = 0x9a9690;

/** The faces in the crowd. Each has his own outline: hair, hat, shoulders or height. */
export const FANS: readonly Fan[] = [
  { look: { head: 'short', skin: FAIR_SKIN, hair: BROWN, jaw: 'soft' }, wear: 'jersey' },
  { look: { head: 'ponytail', skin: FAIR_SKIN, hair: BLOND, jaw: 'narrow', build: 'lean' }, wear: 'scarf' },
  { look: { head: 'short', skin: TAN_SKIN, hair: BLACK, jaw: 'square', facialHair: 'stubble' }, hat: 'cap', wear: 'jersey' },
  { look: { head: 'short', skin: DARK_SKIN, hair: BLACK, beard: true }, hat: 'beanie', wear: 'hoodie', stern: true },
  { look: { head: 'curls', skin: BROWN_SKIN, hair: BLACK, jaw: 'narrow', build: 'lean' }, wear: 'jersey' },
  { look: { head: 'short', skin: FAIR_SKIN, hair: GINGER, jaw: 'round' }, wear: 'hoodie', kid: true },
  { look: { head: 'bald', skin: FAIR_SKIN, hair: GREY, jaw: 'broad', build: 'stocky', beard: true }, wear: 'polo', stern: true },
  { look: { head: 'braids', skin: DARK_SKIN, hair: BLACK, jaw: 'narrow', build: 'lean' }, wear: 'scarf' },
  { look: { head: 'mullet', skin: TAN_SKIN, hair: BROWN, jaw: 'long', facialHair: 'moustache' }, wear: 'singlet' },
  { look: { head: 'short', skin: BROWN_SKIN, hair: GREY, jaw: 'soft', build: 'stocky' }, hat: 'bucket', wear: 'polo', stern: true },
  { look: { head: 'ponytail', skin: TAN_SKIN, hair: BLACK, jaw: 'narrow', build: 'lean' }, hat: 'cap', wear: 'jersey', kid: true },
  { look: { head: 'flatTop', skin: DARK_SKIN, hair: BLACK, jaw: 'square' }, wear: 'jersey' },
];

type Mood = 'calm' | 'awe' | 'cheer' | 'groan';
/** The mouth for each mood; a calm one is the face's own, and a groan bares its teeth (head.ts's brace). */
const MOUTH = { awe: 'parted', cheer: 'smile', groan: undefined } as const;

/** The mood of each frame: seated, arms up, one arm up, hands on head, looking up, clapping. */
const MOODS: Record<CrowdFrame, Mood> = { 0: 'calm', 1: 'cheer', 2: 'cheer', 3: 'groan', 4: 'awe', 5: 'cheer' };

/** Only the skin and hair of a look reach the head; its kit colours are never seen. */
const PLAIN_KIT = kitFromColors(['#8c8a96', '#f2f0ea'], 'player');

/**
 * Shrink a master to w × h, each texel the source colour nearest its block's mean (the
 * players' reduce() for any ratio), so the ink stays ink and no in-between colour appears.
 */
function shrink(src: PixelBuffer, w: number, h: number): PixelBuffer {
  const out = new PixelBuffer(w, h);
  const { data } = src;
  for (let y = 0; y < h; y++) {
    const y0 = Math.round((y * src.h) / h);
    const y1 = Math.round(((y + 1) * src.h) / h);
    for (let x = 0; x < w; x++) {
      const x0 = Math.round((x * src.w) / w);
      const x1 = Math.round(((x + 1) * src.w) / w);
      const block: number[] = [];
      let r = 0;
      let g = 0;
      let b = 0;
      for (let j = y0; j < y1; j++) {
        for (let i = x0; i < x1; i++) {
          const k = (j * src.w + i) * 4;
          if (!data[k + 3]) continue;
          block.push(k);
          r += data[k]!;
          g += data[k + 1]!;
          b += data[k + 2]!;
        }
      }
      const n = block.length;
      if (n * 2 < (x1 - x0) * (y1 - y0)) continue;
      let best = Infinity;
      let at = 0;
      for (const k of block) {
        const d = (data[k]! - r / n) ** 2 + 1.5 * (data[k + 1]! - g / n) ** 2 + (data[k + 2]! - b / n) ** 2;
        if (d < best) {
          best = d;
          at = k;
        }
      }
      out.set(x, y, (data[at]! << 16) | (data[at + 1]! << 8) | data[at + 2]!);
    }
  }
  return out;
}

/** The hat over the hair, on the head's 60 × 64 master. */
function drawHat(b: PixelBuffer, hat: Hat, c: Ramp, view: CrowdView): void {
  const t = tools(b);
  switch (hat) {
    case 'cap':
      t.g(c[2], ink, 6, 25, 7, 14, 15, 6, 28, 3, 42, 6, 50, 14, 52, 25);
      t.f(c[3], 12, 15, 18, 9, 27, 6, 25, 14, 16, 21);
      t.l(c[1], 30, 5, 33, 20);
      if (view === 'front') t.g(c[1], ink, 20, 25, 34, 20, 50, 20, 59, 25, 58, 29, 40, 26, 22, 29);
      else t.g(c[1], ink, 6, 24, 52, 24, 52, 28, 6, 28); // the strap
      break;
    case 'beanie':
      t.g(c[2], ink, 5, 26, 6, 15, 14, 6, 28, 2, 42, 5, 51, 13, 54, 26);
      t.f(c[3], 12, 14, 18, 8, 28, 5, 26, 12, 16, 20);
      t.g(c[1], ink, 4, 21, 28, 18, 55, 21, 55, 29, 28, 26, 4, 29); // the fold
      t.oval(c[3], 29, 3, 5, 3); // the pom-pom
      break;
    case 'bucket':
      t.g(c[2], ink, 9, 22, 12, 8, 24, 4, 40, 5, 48, 9, 51, 22);
      t.f(c[3], 14, 18, 16, 10, 25, 7, 24, 18);
      t.g(c[1], ink, 1, 30, 8, 20, 30, 18, 52, 20, 58, 30, 44, 27, 16, 27); // the brim
      break;
  }
}

function drawFanHead(f: Fan, c: Colour, view: CrowdView, gear: Ramp, mood: Mood): PixelBuffer {
  const look: ChibiLook = { build: 'athletic', tape: false, boots: BLACK, stature: 0, beard: false, ...f.look };
  const groan = mood === 'groan';
  const big = head(look, c, view, 0, groan, groan, mood === 'calm' ? (f.stern ? 'closed' : 'smirk') : MOUTH[mood]);
  if (f.hat) drawHat(big, f.hat, gear, view);
  return f.kid ? shrink(big, 23, 25) : shrink(big, 27, 29);
}

/** Heads already painted: a face keeps his from frame to frame, and bareheaded from shirt to shirt. */
export type Heads = Map<string, PixelBuffer>;

/**
 * One supporter: `shirt` is his team's colour (or a neutral), `gear` the colour of his
 * trim, scarf and hat, `who` his place in FANS. Pass the same `heads` for a batch, so each is painted once.
 */
export function drawFan(shirt: number, who: number, view: CrowdView, frame: CrowdFrame, gear: number, heads: Heads = new Map()): PixelBuffer {
  const f = FANS[who % FANS.length]!;
  const b = new PixelBuffer(FAN_W, FAN_H);
  const { g, f: fill, l, r } = tools(b);
  const cloth = dye(shirt);
  const trim = dye(gear);
  const c = palette({ build: 'athletic', tape: false, boots: BLACK, stature: 0, beard: false, ...f.look }, PLAIN_KIT);
  const skin = c.skin;
  const front = view === 'front';
  const wide = f.kid ? -2 : f.look.build === 'stocky' ? 1 : f.look.build === 'lean' ? -1 : 0;
  const drop = f.kid ? 5 : 0; // how far a youngster's shoulders sit below a grown-up's
  const sh = 32 + drop;
  const left = 5 - wide;
  const right = 26 + wide;
  const sleeve = f.wear === 'singlet' ? skin : cloth;
  const forearm = f.wear === 'hoodie' ? cloth : skin;
  // Both sides are the same arm mirrored: s is +1 on the lit (left) side, −1 on the other.
  const sides = [[left - 1, 1], [right + 1, -1]] as const;
  const lit = (ramp: Ramp, s: 1 | -1): number => ramp[s === 1 ? 2 : 1];

  // The shirt.
  g(cloth[2], ink, left, 51, left - 1, sh + 5, left + 3, sh + 1, 12, sh - 1, 19, sh - 1, right - 3, sh + 1, right + 1, sh + 5, right, 51);
  fill(cloth[3], left + 1, sh + 6, left + 4, sh + 2, 11, sh, 13, sh + 2, 8, sh + 5, 7, 46);
  fill(cloth[1], right - 1, 51, right, sh + 6, right - 3, sh + 4, right - 5, 46, right - 6, 51);
  switch (f.wear) {
    case 'jersey':
      fill(trim[2], left, sh + 9, right, sh + 9, right, sh + 12, left, sh + 12);
      r(trim[1], right - 3, sh + 9, 4, 4);
      if (front) l(trim[2], 11, sh, 15, sh + 4, 20, sh);
      else l(trim[2], 11, sh, 20, sh);
      break;
    case 'polo':
      l(trim[2], 11, sh + 1, 14, sh + 3, 17, sh + 3, 20, sh + 1);
      if (front) l(cloth[0], 16, sh + 4, 16, sh + 8);
      else l(cloth[1], 8, sh + 5, 23, sh + 5);
      break;
    case 'hoodie':
      g(cloth[1], cloth[0], 8, sh, 12, sh + 3, 19, sh + 3, 23, sh, 20, sh - 2, 11, sh - 2);
      if (front) {
        l(trim[3], 13, sh + 4, 13, sh + 8);
        l(trim[3], 18, sh + 4, 18, sh + 7);
      }
      break;
    case 'singlet':
      fill(skin[2], left, sh + 5, left + 3, sh + 1, 8, sh, 8, sh + 6, left + 1, sh + 11);
      fill(skin[1], right, sh + 5, right - 3, sh + 1, 23, sh, 23, sh + 6, right - 1, sh + 11);
      l(trim[2], 9, sh, 9, sh + 8);
      l(trim[2], 22, sh, 22, sh + 8);
      break;
    case 'scarf':
      break;
  }
  fill(skin[1], 13, sh - 2, 18, sh - 2, 18, sh + 2, 13, sh + 2); // the neck

  const armsDown = (): void => {
    for (const [x, s] of sides) {
      g(lit(sleeve, s), ink, x - s, sh + 3, x + 3 * s, sh + 2, x + 4 * s, sh + 10, x - s, sh + 10);
      if (front) {
        // Hands in the lap.
        g(forearm[2], ink, x, sh + 11, x + 4 * s, sh + 11, x + 8 * s, 50, x + 5 * s, 52, x, 50);
        r(skin[3], Math.min(x + 6 * s, x + 7 * s), 49, 2, 2);
      } else g(forearm[1], ink, x - s, sh + 11, x + 3 * s, sh + 11, x + 2 * s, 52, x - s, 52);
    }
  };
  const armUp = (s: 1 | -1, fist: number): void => {
    const x = s === 1 ? left - 1 : right + 1;
    const elbow = s === 1 ? 1 : 30;
    const hand = s === 1 ? 3 : 28;
    const y = fist + drop;
    g(lit(sleeve, s), ink, x, sh + 6, elbow, sh - 3, elbow + 4 * s, sh - 6, x + 5 * s, sh + 2);
    g(s === 1 ? forearm[3] : forearm[2], ink, elbow, sh - 4, hand - 2 * s, y + 5, hand + 2 * s, y + 5, elbow + 4 * s, sh - 5);
    g(skin[2], ink, hand - 3, y + 5, hand - 3, y + 1, hand - 1, y - 1, hand + 2, y - 1, hand + 3, y + 2, hand + 2, y + 6);
    r(skin[3], hand - 1, y, 2, 2);
  };

  if (frame === 0 || frame === 2 || frame === 4) armsDown();
  if (f.wear === 'scarf' && frame !== 1) {
    g(trim[2], ink, 8, sh - 2, 12, sh + 1, 20, sh + 1, 24, sh - 2, 24, sh + 2, 19, sh + 5, 12, sh + 5, 7, sh + 2);
    if (front) {
      g(trim[2], ink, 18, sh + 3, 23, sh + 3, 23, sh + 14, 18, sh + 14);
      r(cloth[3], 19, sh + 8, 4, 2);
      r(cloth[3], 19, sh + 12, 4, 2);
    }
    r(cloth[3], 11, sh + 1, 2, 4);
    r(cloth[3], 16, sh + 2, 2, 4);
  }

  // Head bowed for the groan, tipped back a touch for a high ball.
  const mood = MOODS[frame];
  // Only his face shows a mood, and only a hat shows the club's colour.
  const key = [who % FANS.length, front ? mood : 'back', f.hat ? gear : ''].join();
  let face = heads.get(key);
  if (!face) heads.set(key, (face = drawFanHead(f, c, view, trim, mood)));
  b.blit(face, Math.round((FAN_W - face.w) / 2), sh + 2 - face.h + (frame === 3 ? 3 : frame === 4 ? -1 : 0));

  switch (frame) {
    case 1:
      armUp(1, 3);
      armUp(-1, f.wear === 'scarf' ? 3 : 5);
      if (f.wear === 'scarf') {
        // The scarf held out overhead, end to end.
        const y = drop + 2;
        g(trim[2], ink, 3, y, 10, y + 2, 21, y + 2, 28, y, 28, y + 5, 21, y + 7, 10, y + 7, 3, y + 5);
        for (const x of [6, 14, 22]) r(cloth[3], x, y + (x === 14 ? 3 : 2), 3, 4);
      }
      break;
    case 2:
      armUp(-1, 3);
      break;
    case 3: // hands on his head
      for (const [x, s] of sides) {
        g(lit(sleeve, s), ink, x, sh + 8, x - 2 * s, sh - 1, x + 2 * s, sh - 4, x + 5 * s, sh + 3);
        g(forearm[2], ink, x - 2 * s, sh - 2, x + s, sh - 14, x + 5 * s, sh - 16, x + 3 * s, sh - 3);
        g(skin[2], ink, x, sh - 13, x + s, sh - 19, x + 7 * s, sh - 21, x + 9 * s, sh - 18, x + 5 * s, sh - 13);
        l(skin[3], x + 3 * s, sh - 18, x + 7 * s, sh - 19);
      }
      break;
    case 5: // clapping
      for (const [x, s] of sides) {
        if (front) {
          g(lit(sleeve, s), ink, x - s, sh + 3, x + 3 * s, sh + 2, x + 4 * s, sh + 10, x - s, sh + 11);
          g(forearm[2], ink, x, sh + 10, x + 3 * s, sh + 13, 16 - s, sh + 8, 16 - 2 * s, sh + 4);
        } else {
          // From behind, the hands show past his shoulders.
          g(lit(sleeve, s), ink, x, sh + 8, x - s, sh + 1, x + 3 * s, sh - 1, x + 5 * s, sh + 5);
          g(skin[2], ink, x - s, sh, x - s, sh - 6, x + 2 * s, sh - 7, x + 3 * s, sh - 1);
        }
      }
      if (front) {
        g(skin[2], ink, 12, sh + 8, 12, sh + 2, 15, sh - 1, 19, sh, 20, sh + 4, 18, sh + 8);
        l(skin[3], 14, sh + 2, 16, sh + 1);
        l(skin[1], 16, sh + 2, 16, sh + 7);
      }
      break;
    default:
      break;
  }

  const { data } = b;
  const dust = [(DUST >> 16) & 255, (DUST >> 8) & 255, DUST & 255];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) for (let k = 0; k < 3; k++) data[i + k] = Math.round(data[i + k]! * (1 - HUSH) + dust[k]! * HUSH);
  }
  return b;
}
