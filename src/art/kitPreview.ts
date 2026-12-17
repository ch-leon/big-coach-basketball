import type { Kit } from './match/kit';
import type { Appearance } from './prototype/player';

/** Installed only by the optional match renderer. Never register a draft kit here. */
export type KitPreviewArt = (look: Appearance, kit: Kit, number: number, facing: 'front' | 'back') => string;

let preview: KitPreviewArt | undefined;

export function kitPreviewArt() {
  return preview;
}

export function setKitPreviewArt(draw?: KitPreviewArt) {
  preview = draw;
}
