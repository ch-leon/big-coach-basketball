// The new owner's stock (#1321): one second-hand van on bricks, for the demo's ending.
import { PixelBuffer } from './pixel';

const INK = 0x101127, CREAM = 0xf3e6c4, SHADE = 0xcbb88f, STRIPE = 0xff7068, GLASS = 0x7fb4d6, GLINT = 0xd9f1ff, GOLD = 0xffd570;

export function drawCaravan(): PixelBuffer {
  const b = new PixelBuffer(72, 44);
  const shape = (colour: number, ...p: [number, number][]) => b.fillPoly(p.map(([x, y]) => ({ x, y })), colour);
  shape(CREAM, [10, 6], [52, 6], [60, 13], [60, 33], [6, 33], [4, 14]);
  b.fillRect(12, 5, 38, 1, SHADE); // Roof lip, then the hatch nobody has got shut again.
  shape(SHADE, [24, 4], [34, 0], [35, 2], [26, 5]);
  b.fillRect(5, 21, 55, 4, STRIPE);
  b.fillRect(6, 31, 54, 2, SHADE);
  for (const [x, w] of [[10, 13], [45, 11]] as const) {
    b.fillRect(x, 11, w, 8, INK);
    b.fillRect(x + 1, 12, w - 2, 6, GLASS);
    b.line(x + 2, 16, x + 5, 13, GLINT);
  }
  b.fillRect(29, 11, 11, 22, INK);
  b.fillRect(30, 12, 9, 20, CREAM);
  b.fillRect(32, 14, 5, 5, GLASS);
  b.fillRect(37, 23, 1, 3, INK);
  // Tow bar and jockey wheel; one tyre, and bricks where the other should be.
  b.fillRect(60, 31, 9, 2, INK);
  b.fillRect(66, 33, 2, 7, INK);
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
    const d = Math.hypot(x, y);
    if (d <= 5.3) b.set(18 + x, 35 + y, d < 2.2 ? SHADE : INK);
  }
  for (let y = 33; y < 40; y += 3) for (let x = 44; x < 54; x += 5) b.fillRect(x, y, 4, 2, 0xa9553f);
  // The price tag has been crossed out before.
  b.fillRect(8, 26, 15, 5, GOLD);
  b.line(10, 28, 20, 28, INK);
  b.outline(INK);
  return b;
}
