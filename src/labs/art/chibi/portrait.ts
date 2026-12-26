import type { Kit } from '../../../art/match/kit';
import type { Mouth } from '../../../art/portraitHead';
import { head } from './head';
import type { ChibiLook } from './identity';
import { ink, palette, PixelBuffer, tools } from './ink';
import { jersey } from './jersey';

/** Draw the same head, collar and strip as the front-facing match figure. */
export function drawBust(look: ChibiLook, kit: Kit, mouth: Mouth) {
  const b = new PixelBuffer(80, 80);
  const c = palette(look, kit);
  const shoulderWidth = look.reference ? 1 : look.build === 'stocky' ? 1.09 : look.build === 'lean' ? 0.79 : 1;
  const { f, g } = tools(b, 0, 0, (x, y) => {
    const offset = x - 38;
    const rise = (shoulderWidth - 1) * Math.max(0, Math.abs(offset) - 12) / 2;
    return [38 + offset * shoulderWidth, y - rise];
  });
  g(c.sleeve[1], ink, -4, 80, 1, 72, 11, 66, 26, 62, 28, 56, 48, 54, 51, 61, 67, 65, 78, 73, 83, 80);
  f(c.sleeve[2], 0, 79, 3, 72, 27, 63, 49, 62, 69, 67, 82, 79);
  f(c.sleeve[3], 8, 71, 11, 68, 24, 64, 17, 67);
  f(c.cuff[2], 1, 75, 7, 70, 16, 79, 9, 80);
  f(c.cuff[2], 69, 79, 76, 71, 80, 78);
  jersey(b, [38, 108], [38, 60], c, look, 'front');
  b.blit(head(look, c, 'front', 0, false, false, mouth), 9, 2);
  b.outline(ink);
  return b;
}

/** Keep the original 12:13 image ratio even in auto-height player details. */
export function framedBust(look: ChibiLook, kit: Kit, mouth: Mouth) {
  const frame = new PixelBuffer(84, 91);
  const border = 0x0d0b14;
  const bottom = frame.h - 3;
  frame.fillRect(0, 0, frame.w, frame.h, border);
  frame.fillRect(2, 3, 80, 85, 0x394766);
  frame.fillRect(2, 39, 80, 49, 0x303b59);
  frame.fillRect(2, 62, 80, 26, 0x272e49);
  // Move the whole bust, keeping the original face and collar together.
  // Fill the lower edge of the jersey when the taller crop exposes it.
  const bust = drawBust(look, kit, mouth);
  const y = 8 - look.stature;
  frame.blit(bust, 2, y);
  // The shorter crop extends below the picture. Keep all three border rows clear.
  if (y + bust.h > bottom) frame.fillRect(0, bottom, frame.w, frame.h - bottom, border);
  const stride = frame.w * 4;
  for (let row = y + bust.h; row < bottom; row++) frame.data.copyWithin(row * stride, (row - 1) * stride, row * stride);
  return frame;
}
