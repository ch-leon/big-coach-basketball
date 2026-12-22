import { PixelBuffer, mix, shade } from '../pixel';
import type { HeadLook } from '../prototype/head';
import { complexion } from '../../labs/art/chibi/ink';
import { littleHead } from '../../labs/art/chibi/mini';
import { CHAR_W } from './figure';
import { OUTLINE } from './palette';

/** A supporter's or staff member's peaked cap. A player's own headwear comes with the match head. */
export interface PeakedCap {
  color: number;
  badge?: number;
}

const CAP_FRONT = [
  '....ddddddd....',
  '...dllllcccd...',
  '..dllccccccsd..',
  '.dllccccbbccsd.',
  '.dlcccccbbccsd.',
  '.dccccccccsssdd',
  '..ddllllllllccd',
  '....ddddddddddd',
];
const CAP_BACK = [
  '....ddddddd....',
  '...dllccccsd...',
  '..dllcccccccsd.',
  '.dllccccccccsd.',
  '.dlcccccccccsd.',
  '.dccccccccccsd.',
  '.dscccssssccsd.',
  '..ddddd..dddd..',
];

/**
 * The match's small head at the grounds' scale: the same hair, brows, eyes and beard, facing
 * three quarters toward or away from the camera. It is mirrored for the other two directions.
 */
export function groundsHead(look: HeadLook, front: boolean, blink: boolean, cap?: PeakedCap): PixelBuffer {
  const out = new PixelBuffer(CHAR_W, 16);
  out.blit(littleHead(look, complexion(look), front ? 'front' : 'back', blink), 1);
  if (cap) {
    // A cap sits a row lower than hair, with its peak over the brow.
    out.sprite(front ? CAP_FRONT : CAP_BACK, {
      c: cap.color, l: mix(cap.color, 0xf8eddd, 0.27), s: shade(cap.color, 0.72),
      b: cap.badge ?? cap.color, d: OUTLINE,
    }, 1, 0);
  }
  return out;
}
