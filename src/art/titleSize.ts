// src/art/titleSize.ts — the size of the picture behind the title, apart from its painter so the title can lay out before that loads.
import { FAN_PX } from './match/fans';

/** The still, in world pixels: the far stands along the top, the floor along the foot. */
export const TITLE_W = 480;
export const TITLE_H = 440;
/** Painted texels to a world pixel: the supporters' own detail. */
export const TITLE_PX = FAN_PX;
