import type { Kit } from '../../../art/match/kit';
import { buildPortrait, mouthForPlayer, TRAINING_KIT } from '../../../art/portrait';
import { appearanceFor } from '../../../art/prototype/player';
import { profileAppearanceKey } from '../../../data/playerAppearance';
import { drawCarry } from './carry';
import { head } from './head';
import type { ChibiLook } from './identity';
import { ink, palette, PixelBuffer, tools } from './ink';
import { jersey } from './jersey';
import { STUDY_STRIPS } from './strips';

/** The studio's 80 px shoulder study, now with the match head and the card's mouth. */
export function bust(look: ChibiLook, kit: Kit, key: string) {
  const b = new PixelBuffer(80, 80);
  const c = palette(look, kit);
  const { f, g } = tools(b);
  g(c.top[1], ink, -4, 80, 1, 72, 11, 66, 26, 62, 28, 56, 48, 54, 51, 61, 67, 65, 78, 73, 83, 80);
  f(c.top[2], 0, 79, 3, 72, 27, 63, 49, 62, 69, 67, 82, 79);
  f(c.top[3], 8, 71, 11, 68, 24, 64, 17, 67);
  f(c.trim[2], 1, 75, 7, 70, 16, 79, 9, 80);
  f(c.trim[2], 69, 79, 76, 71, 80, 78);
  jersey(b, [38, 108], [38, 60], c, look, 'front');
  b.blit(head(look, c, 'front', 0, false, false, mouthForPlayer(key)), 9, 2);
  b.outline(ink);
  return b;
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
