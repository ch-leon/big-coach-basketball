// src/match/hoops/view/art/outline.ts — the one-pixel ink edge the hoops are drawn with.
import type { PixelBuffer } from '../../../../art/pixel';
import { INK } from './look';

/** The 1px ink edge around every opaque pixel, read from the alpha channel directly (no per-pixel objects). */
export function outlineFast(b: PixelBuffer, colour: number = INK): void {
  const { w, h, data } = b;
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = data[i * 4 + 3]! > 0 ? 1 : 0;
  const r = (colour >> 16) & 0xff;
  const g = (colour >> 8) & 0xff;
  const bl = colour & 0xff;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (solid[i]) continue;
      if ((x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w])) {
        data[i * 4] = r;
        data[i * 4 + 1] = g;
        data[i * 4 + 2] = bl;
        data[i * 4 + 3] = 255;
      }
    }
  }
}
