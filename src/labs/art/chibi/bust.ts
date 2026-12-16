import type { Kit } from '../../../art/match/kit';
import { buildPortrait, mouthForPlayer, TRAINING_KIT } from '../../../art/portrait';
import { appearanceFor } from '../../../art/prototype/player';
import { profileAppearanceKey } from '../../../data/playerAppearance';
import { drawCarry } from './carry';
import type { ChibiLook } from './identity';
import type { PixelBuffer } from './ink';
import { drawBust } from './portrait';
import { STUDY_STRIPS } from './strips';

/** The studio's 80 px shoulder study, now with the match head and the card's mouth. */
export function bust(look: ChibiLook, kit: Kit, key: string) {
  return drawBust(look, kit, mouthForPlayer(key));
}

// Keep the offline art lab independent of the full career catalogue.
const subjects = [
  ['Rhys Penhallow', 'v1-local-123', 'fullback'],
  ['Bodhi Ashgrove', 'v1-academy-049', 'halfback'],
  ['Deakin Bumpus', 'v1-championship-010', 'halfback'],
  ['Rocco Wolstenby', 'v1-premier-150', 'prop'],
  ['Tama Yeomans', 'v1-local-170', 'winger'],
  ['Free agent', 'legacy-free-agent', 'hooker'],
] as const;

export function showBusts(table: HTMLElement, texture: (pixels: PixelBuffer) => HTMLCanvasElement) {
  if (table.childElementCount) return;
  for (const [name, id, position] of subjects) {
    const fixed = id.startsWith('v1-');
    const key = fixed ? profileAppearanceKey(id) : id;
    const kit = fixed ? STUDY_STRIPS[0]!.kit : TRAINING_KIT;
    const look = appearanceFor(key, position);
    const current = buildPortrait(look, kit, mouthForPlayer(key));
    const study = bust(look, kit, key);
    const pitch = drawCarry(look, { kit, resolution: 88, facing: 'front' }).pixels;
    const row = document.createElement('div');
    const label = document.createElement('strong');
    label.textContent = name;
    row.append(label);
    for (const [mode, image] of [['Row', current], ['Row study', study], ['Card', current],
      ['Card study', study], ['Pitch', pitch]] as const) {
      const item = document.createElement('span');
      item.append(texture(image), mode);
      row.append(item);
    }
    table.append(row);
  }
}
