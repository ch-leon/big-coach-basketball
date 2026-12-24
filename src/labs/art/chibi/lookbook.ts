// The art lab's contact sheet of hats, glasses, piercings, paint and wilder hair.
import type { Kit } from '../../../art/match/kit';
import { LOOKBOOK, wear } from '../../../art/prototype/flair';
import type { ChibiLook } from './identity';
import type { PixelBuffer } from './ink';
import { drawBust } from './portrait';

export function showLookbook(table: HTMLElement, look: ChibiLook, kit: Kit, texture: (pixels: PixelBuffer) => HTMLCanvasElement) {
  if (table.childElementCount) return;
  for (const one of LOOKBOOK) {
    const item = document.createElement('figure');
    const label = document.createElement('figcaption');
    label.textContent = one.name;
    item.append(texture(drawBust(wear(look, [one]), kit, look.restingMouth ?? 'smile')), label);
    table.append(item);
  }
}
