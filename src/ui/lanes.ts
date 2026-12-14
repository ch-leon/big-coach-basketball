import type { Position } from '../core/state';

/** The pitch's four lanes, top to bottom (SuperCOOKED 30), by the slot's position. */
export const LANES: readonly { label: string; positions: readonly Position[] }[] = [
  { label: 'Forwards', positions: ['prop', 'hooker', 'second-row', 'lock'] },
  { label: 'Halves', positions: ['five-eighth', 'halfback'] },
  { label: 'Outside backs', positions: ['winger', 'centre'] },
  { label: 'Fullback', positions: ['fullback'] },
];
