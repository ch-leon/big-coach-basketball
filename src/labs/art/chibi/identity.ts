import { playerFigure } from '../../../art/playerFigure';
import type { Appearance, castLooks } from '../../../art/prototype/player';
import type { Position } from '../../../core/state';

/** Extra details belong to a drawing. They never travel through a save or the match RNG. */
export interface ChibiLook extends Appearance {
  noseTape?: boolean;
  cheekTape?: boolean;
  legTape?: boolean;
  reference?: boolean;
}

export interface Subject {
  id?: string;
  name: string;
  appearanceKey?: string;
  position: Position;
  heightCm?: number;
}

/**
 * Pass the player from the squad, or the original entry for a generated rival.
 * teamSheetFromSquad substitutes the tactical position for a starter's own
 * position. Use the sheet only for the shirt number, never for body shape.
 */
export function chibiLook(player: Subject, cast?: ReturnType<typeof castLooks>): ChibiLook {
  const who = player.id ?? player.name;
  const look = playerFigure(player.appearanceKey ?? who, player.heightCm);
  const number = cast?.(who).number;
  return number === undefined ? look : { ...look, number };
}

