// src/match/hoops/view/art/floorMarks.ts — what lies on the floor under the play: the shadows
// and the rings round a player's feet, flat ellipses the scene scales and tints. The ball
// itself is the players' (hooper/kit.ts, and hooper/body.ts for one in the air). Pure and
// Phaser-free.
import { PixelBuffer } from '../../../../art/pixel';

/** A soft ground shadow: a dark ellipse, denser at its middle. White, so the scene can tint it. */
export function paintShadow(w: number, h: number): PixelBuffer {
  const b = new PixelBuffer(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2);
      const dy = (y + 0.5 - h / 2) / (h / 2);
      const d = dx * dx + dy * dy;
      if (d <= 1) b.set(x, y, 0x000000, d < 0.45 ? 0.42 : 0.26);
    }
  }
  return b;
}

/** A ring on the floor round a player's feet, `thick` px wide. White, so the scene tints it. */
export function paintRing(w: number, h: number, thick: number): PixelBuffer {
  const b = new PixelBuffer(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w / 2) / (w / 2);
      const dy = (y + 0.5 - h / 2) / (h / 2);
      const outer = dx * dx + dy * dy;
      const ix = (x + 0.5 - w / 2) / (w / 2 - thick);
      const iy = (y + 0.5 - h / 2) / (h / 2 - thick * 0.6);
      if (outer <= 1 && ix * ix + iy * iy > 1) b.set(x, y, 0xffffff);
    }
  }
  return b;
}
