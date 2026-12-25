// src/match/hoops/allstar/racks.ts — the shootout's ball racks, painted in code: how many are
// left on one, and which are money balls. Pure: buffers and numbers, no Phaser.
import { PixelBuffer, shade } from '../../../art/pixel';
import { ALLSTAR } from './knobs';

/** A money ball, on the rack and in the air. */
export const MONEY = 0x46e0d0;
const PLAIN = 0xe8822e;
const INK = 0x191629;
const POST = 0xc9d1ea;
export const RACK_CELL = { w: 34, h: 26 } as const;
const R = 3;

/** One frame for each number left, 0 to 5, then the same for the money rack. */
export function paintRacks(): PixelBuffer {
  const n = ALLSTAR.threes.balls;
  const out = new PixelBuffer(RACK_CELL.w * (n + 1) * 2, RACK_CELL.h);
  for (const money of [0, 1])
    for (let left = 0; left <= n; left++) {
      const x0 = (money * (n + 1) + left) * RACK_CELL.w;
      const box = (x: number, y: number, w: number, h: number, c: number): void => {
        for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) out.set(x0 + x + i, y + j, c);
      };
      for (const x of [1, RACK_CELL.w - 5]) {
        box(x, 9, 4, RACK_CELL.h - 9, INK);
        box(x + 1, 10, 2, RACK_CELL.h - 11, POST);
      }
      box(1, 13, RACK_CELL.w - 2, 4, INK);
      box(2, 14, RACK_CELL.w - 4, 2, money ? MONEY : POST);
      // Taken from the left; the last on every rack is a money ball.
      for (let b = n - left; b < n; b++) {
        const c = money || b === n - 1 ? MONEY : PLAIN;
        const [cx, cy] = [x0 + 5 + b * 6, 10];
        for (let dy = -R - 1; dy <= R; dy++)
          for (let dx = -R - 1; dx <= R; dx++) {
            const d = Math.hypot(dx + 0.5, dy + 0.5);
            if (d <= R + 0.8) out.set(cx + dx, cy + dy, d > R - 0.1 ? INK : dx + dy < -2 ? shade(c, 1.25) : dx + dy > 1 ? shade(c, 0.8) : c);
          }
      }
    }
  return out;
}
/** Which frame: how many are left, on the money rack or not. */
export const rackFrame = (left: number, money: boolean): number => (money ? ALLSTAR.threes.balls + 1 : 0) + left;
