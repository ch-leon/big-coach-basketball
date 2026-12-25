// src/art/titleTeam.ts: who draws the players on the title screen (#1723).
import type { Position } from '../core/state';
import type { Kit } from './match/kit';
import type { PixelBuffer } from './pixel';

/** A player as his club knows him: enough for the match painter to draw the same man. */
export interface TitlePlayer {
  id?: string;
  name: string;
  appearanceKey?: string;
  position: Position;
  heightCm?: number;
}
export type TitleStance = 'ball' | 'folded' | 'hips' | 'stand';
export type TitlePlayerArt = (player: TitlePlayer, kit: Kit, stance: TitleStance) => PixelBuffer;

let painter: TitlePlayerArt | undefined;

export function titlePlayerArt(): TitlePlayerArt | undefined {
  return painter;
}

/** Installed at boot with the match renderer. */
export function setTitlePlayerArt(draw?: TitlePlayerArt): void {
  painter = draw;
}
