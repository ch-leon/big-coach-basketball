// src/art/basketball.ts — the ball away from the match: on the grounds, in a drill and at an
// outreach day. 9 px across, lit from the top left. (The match paints its own, bigger.)
import { PixelBuffer } from './pixel';

const ROWS = [
  '..odddo..',
  '.olBldBo.',
  'olBBdBBbo',
  'dBBBdBBbd',
  'ddddddddd',
  'dBBBdBBbd',
  'obBBdBbbo',
  '.obBdbbo.',
  '..odddo..',
];
const INK: Readonly<Record<string, number>> = { o: 0x3a1a10, d: 0x5a2814, l: 0xffb066, B: 0xf07a1e, b: 0xbf5414 };
export const BALL_SIZE = ROWS.length;

export function drawBall(): PixelBuffer {
  const b = new PixelBuffer(BALL_SIZE, BALL_SIZE);
  ROWS.forEach((row, y) => [...row].forEach((c, x) => { if (INK[c] !== undefined) b.set(x, y, INK[c]!); }));
  return b;
}
