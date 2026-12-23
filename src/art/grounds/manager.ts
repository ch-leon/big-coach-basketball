// The club manager, seen in the grounds and in the coach's messages.
import type { PixelBuffer } from '../pixel';
import { CHAR_DIRS, CHAR_WALK_FRAMES, facesCamera, figureFrame, type CharDir } from './figure';
import { CLUB } from './palette';
import { groundsHead } from './playerHead';

export { CHAR_DIRS, CHAR_FOOT_Y, CHAR_H, CHAR_W, CHAR_WALK_FRAMES } from './figure';
export type { CharDir } from './figure';

export const MANAGER_APPEARANCE = {
  skin: 0xf7cfa6,
  skinShade: 0xd29778,
  blush: 0xe9ab96,
  hair: 0x9696aa,
  hairLight: 0xcec6cb,
  cap: CLUB.navy,
  capShade: CLUB.navyDark,
  capLight: 0x4c618c,
  capTrim: 0xcda644,
} as const;

/** The design is shared by the walking manager and assistant coaches. */
export function managerHead(front: boolean, blink: boolean, skin: number = MANAGER_APPEARANCE.skin): PixelBuffer {
  const { hair, cap, capTrim } = MANAGER_APPEARANCE;
  return groundsHead({ skin, hair, head: 'short', beard: false }, front, blink, { color: cap, badge: capTrim });
}

const MANAGER = {
  role: 'manager',
  skin: MANAGER_APPEARANCE.skin,
  shirt: CLUB.gold,
  shirtShade: CLUB.goldDark,
  trim: CLUB.navy,
  legs: 0x4a5473,
  legsShade: 0x303751,
} as const;

/** Null is the standing pose, 0–3 are walk steps. */
export function charFrame(dir: CharDir, frame: number | null | 'blink'): PixelBuffer {
  return figureFrame(MANAGER, dir, frame, managerHead(facesCamera(dir), frame === 'blink'));
}

/** The stopped faces retain the original idle keys. */
export function charTextures(): { key: string; buf: PixelBuffer }[] {
  const out: { key: string; buf: PixelBuffer }[] = [];
  for (const dir of CHAR_DIRS) {
    out.push({ key: `char-idle-${dir}`, buf: charFrame(dir, null) });
    if (facesCamera(dir)) out.push({ key: `char-blink-${dir}`, buf: charFrame(dir, 'blink') });
    for (let f = 0; f < CHAR_WALK_FRAMES; f++) {
      out.push({ key: `char-walk-${dir}-${f}`, buf: charFrame(dir, f) });
    }
  }
  return out;
}
