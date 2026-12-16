import { appearanceFor, type Appearance, type castLooks } from '../../../art/prototype/player';
import type { Position } from '../../../core/state';

/** Extra details belong to a drawing. They never travel through a save or the match RNG. */
export interface ChibiLook extends Appearance {
  noseTape?: boolean;
  cheekTape?: boolean;
  legTape?: boolean;
  reference?: boolean;
  /** Natural position for the two specialist strides, set only by the fixture cast. */
  runningRole?: 'hooker' | 'halfback';
}

export interface Subject {
  id?: string;
  name: string;
  appearanceKey?: string;
  position: Position;
}

/**
 * Pass the player from the squad, or the original entry for a generated rival.
 * teamSheetFromSquad substitutes the tactical position for a starter's own
 * position. Use the sheet only for the shirt number, never for body shape.
 */
export function chibiLook(player: Subject, cast?: ReturnType<typeof castLooks>): ChibiLook {
  const who = player.id ?? player.name;
  const look = appearanceFor(player.appearanceKey ?? who, player.position);
  const number = cast?.(who).number;
  return number === undefined ? look : { ...look, number };
}

export const CARRIERS = [
  { id: 'demo-792', position: 'halfback' },
  { id: 'demo-978', position: 'prop' },
  { id: 'demo-132', position: 'winger' },
  { id: 'demo-38', position: 'hooker' },
] as const;
export type Carrier = (typeof CARRIERS)[number];

/** The taped half is an individual example. Changing his haircut does not untape him. */
export function referenceLook(id: Carrier['id'], position: Carrier['position']): ChibiLook {
  const look = appearanceFor(id, position);
  const tape = id === 'demo-792' ? { noseTape: true, cheekTape: true, legTape: true } : {};
  return { ...look, reference: true, ...tape };
}
