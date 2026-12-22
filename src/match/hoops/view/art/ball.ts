// src/match/hoops/view/art/ball.ts — the basketball, its shadow and the rings under a
// player's feet, painted in code. The ball is a lit sphere with its eight-panel seams,
// sampled at pixel centres and turned a quarter-step per frame, so swapping frames spins
// it. Shadows and rings are flat ellipses the scene scales and tints. Pure and Phaser-free.
import { PixelBuffer } from '../../../../art/pixel';
import { INK, ramp } from './look';

/** Ball frames: each BALL_PX square (outline included), side by side. */
export const BALL_PX = 8;
export const BALL_FRAMES = 6;
const LEATHER = ramp(0xf07a1e);
const SEAM = 0x3a1a10;

/** The ball's frames in one strip: BALL_FRAMES cells of BALL_PX × BALL_PX. */
export function paintBall(): PixelBuffer {
  const b = new PixelBuffer(BALL_PX * BALL_FRAMES, BALL_PX);
  const r = (BALL_PX - 2) / 2;
  const c = BALL_PX / 2;
  for (let f = 0; f < BALL_FRAMES; f++) {
    const spin = (f / BALL_FRAMES) * Math.PI;
    const ox = f * BALL_PX;
    for (let y = 0; y < BALL_PX; y++) {
      for (let x = 0; x < BALL_PX; x++) {
        const dx = (x + 0.5 - c) / r;
        const dy = (y + 0.5 - c) / r;
        const d2 = dx * dx + dy * dy;
        if (d2 > 1.0) continue;
        const dz = Math.sqrt(Math.max(0, 1 - d2));
        // Light from the top left; a warm shadow bottom right.
        const lit = -dx * 0.45 - dy * 0.6 + dz * 0.65;
        const tone = lit > 0.78 ? LEATHER[4] : lit > 0.45 ? LEATHER[3] : lit > 0.05 ? LEATHER[2] : lit > -0.3 ? LEATHER[1] : LEATHER[0];
        // Turn the surface point about the vertical axis, then test the seams: two great circles and a band.
        const rx = dx * Math.cos(spin) + dz * Math.sin(spin);
        const rz = -dx * Math.sin(spin) + dz * Math.cos(spin);
        const seam = Math.abs(rx) < 0.17 || Math.abs(dy) < 0.15 || (rz > 0 && Math.abs(Math.hypot(rx, dy) - 0.78) < 0.13);
        b.set(ox + x, y, seam ? SEAM : tone);
      }
    }
  }
  outlineCells(b, BALL_PX);
  return b;
}

/** Ink round each cell's silhouette (cells side by side, so no edge leaks to a neighbour). */
function outlineCells(b: PixelBuffer, cell: number): void {
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < b.w && y < b.h && b.data[(y * b.w + x) * 4 + 3]! > 0;
  const marks: number[] = [];
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      if (solid(x, y)) continue;
      const lo = Math.floor(x / cell) * cell;
      const hi = lo + cell - 1;
      if ((x > lo && solid(x - 1, y)) || (x < hi && solid(x + 1, y)) || solid(x, y - 1) || solid(x, y + 1)) marks.push(x, y);
    }
  }
  for (let i = 0; i < marks.length; i += 2) b.set(marks[i]!, marks[i + 1]!, INK);
}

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
