// A head turned about its middle, for a man who is bending, falling or looking up.
import { PixelBuffer } from '../pixel';
import type { Kit } from '../match/kit';
import { drawHead } from './head';
import type { Appearance, Facing } from './player';
import { flip } from './tackle';

export function tiltedHead(look: Appearance, kit: Kit, facing: Facing, left: boolean, angle: number): PixelBuffer {
  const head = left ? flip(drawHead(look, kit, facing)) : drawHead(look, kit, facing);
  const out = new PixelBuffer(28, 28);
  const radians = angle * Math.PI / 180; const co = Math.cos(radians); const si = Math.sin(radians);
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
    const dx = x - 14; const dy = y - 14;
    const pixel = head.get(Math.round(dx * co + dy * si + 8), Math.round(-dx * si + dy * co + 8));
    if (pixel.alpha) out.set(x, y, pixel.color, pixel.alpha / 255);
  }
  return out;
}
