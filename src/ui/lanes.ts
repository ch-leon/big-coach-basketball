import type { Position } from '../core/state';

/** The court's three lanes, top to bottom (SuperCOOKED 30), by the slot's position. */
export const LANES: readonly { label: string; positions: readonly Position[] }[] = [
  { label: 'Guards', positions: ['PG', 'SG'] },
  { label: 'Forwards', positions: ['SF', 'PF'] },
  { label: 'Centre', positions: ['C'] },
];
