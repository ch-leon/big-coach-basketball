import { GRID_W } from '../config';
import type { FacilityDefId } from './facility';

export interface GroundCell { x: number; y: number }

/** Two banks of four plots in each row, separated by the entrance path. */
export const FACILITY_PLOTS: readonly GroundCell[] = [13, 17].flatMap(y =>
  [1, 5, 9, 13, 20, 24, 28, 32].map(x => ({ x, y })),
);
export const PLOT_SIZE = 3;
export const CLUB_PITCH = { x: 2, y: 3, w: 32, h: 9 } as const;
export const PITCH_DRILL_LANES = [7, 12, 19, 25].map(x =>
  [{ x, y: 7 }, { x: x + 2, y: 8 }, { x, y: 9 }],
);
export const PITCH_PASS_PAIR = [{ x: 14, y: 6 }, { x: 17, y: 7 }] as const;
export const PITCH_COACH = { x: 19, y: 11 } as const;
/** The physio waits by the esky, and the groundskeeper works along the near side of the courts. */
export const PITCH_PHYSIO = { x: 21, y: 11 } as const;
export const PITCH_KEEPER = [{ x: 11, y: 11 }, { x: 15, y: 11 }, { x: 13, y: 10 }] as const;
/** Training gear left on the courts, clear of the drill lanes. Nobody walks through it. */
export const TRAINING_KIT = [
  { kind: 'balls', x: 17, y: 10 },
  { kind: 'esky', x: 22, y: 10 }, { kind: 'hurdles', x: 16, y: 4 },
] as const;
export const STADIUM_SITE: GroundCell = { x: 15, y: 0 };
/** The home court by level (docs/specs/basketball-grounds.md §1). A new club has the first. */
export const STADIUM_TIERS = ['Tin Shed', 'School Gym', 'Leisure Centre', 'The Arena'] as const;

export function groundSites(defId: FacilityDefId): readonly GroundCell[] {
  return defId === 'grandstand' ? [STADIUM_SITE] : FACILITY_PLOTS;
}

export function sameGroundCell(a: GroundCell, x: number, y: number): boolean {
  return a.x === x && a.y === y;
}

/** Any cell inside the lot picks its origin, including the lawn around smaller facilities. */
export function plotAt(x: number, y: number): GroundCell | undefined {
  return FACILITY_PLOTS.find(p => x >= p.x && x < p.x + PLOT_SIZE && y >= p.y && y < p.y + PLOT_SIZE);
}

export function onClubPitch(x: number, y: number): boolean {
  return x >= CLUB_PITCH.x && x < CLUB_PITCH.x + CLUB_PITCH.w
    && y >= CLUB_PITCH.y && y < CLUB_PITCH.y + CLUB_PITCH.h;
}

export function onGroundsWalkway(x: number, y: number): boolean {
  return y === 12 || y === 16 || y === 20 || (x === Math.floor(GRID_W / 2) && y > 12);
}
