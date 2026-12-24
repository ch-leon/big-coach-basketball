// src/data/drills.ts — the club loop's drill catalogue (#964,
// docs/specs/club-loop-stage-1.md). Static data only; the rules that preview and
// run a session live in systems/drills.ts. Playtest defaults: #547 owns tuning.
import type { PlayerStats } from '../core/state';
import type { ClubCurrency, FacilityDefId } from './facility';

export type DrillId =
  | 'chaseTheUte' | 'hotPotato' | 'milkCrateMaxOut' | 'stairwellOfRegret'
  | 'pauseItThereGaz' | 'shootPastTheBins' | 'iceBaths';

/** What each chosen player gets: a stat gain before age and room, or weeks off an injury. */
export type DrillEffect =
  | { kind: 'stat'; stat: keyof PlayerStats; gain: number }
  | { kind: 'recovery'; weeks: number };

export interface DrillDef {
  id: DrillId;
  name: string;
  /** Placed at any level, this building unlocks the drill. Its level sets how many can do it; price and effect never change. */
  building: FacilityDefId;
  /** One price per session, whatever the number of players. */
  cost: Readonly<Partial<Record<ClubCurrency, number>>>;
  effect: DrillEffect;
}

/** How many different squad players a session takes, by its building's level. Only the home court has a level 0, the Tin Shed. */
export const DRILL_PLACES = [2, 3, 4, 5] as const;

/** Room under the ceiling at which a stat drill gives its full gain; less room scales it down. */
export const DRILL_FULL_ROOM = 8;

/** The smallest gain a stat drill gives a player with any room left. */
export const DRILL_MIN_GAIN = 0.01;

export const DRILLS: readonly DrillDef[] = [
  { id: 'chaseTheUte', name: 'Chase the Ute', building: 'trainingPaddock', cost: { electrolytes: 8 }, effect: { kind: 'stat', stat: 'speed', gain: 0.5 } },
  { id: 'hotPotato', name: 'Hot Potato', building: 'trainingPaddock', cost: { electrolytes: 4, smarts: 4 }, effect: { kind: 'stat', stat: 'handling', gain: 0.5 } },
  { id: 'milkCrateMaxOut', name: 'Milk Crate Max-Out', building: 'weightsRoom', cost: { electrolytes: 8 }, effect: { kind: 'stat', stat: 'strength', gain: 0.5 } },
  { id: 'stairwellOfRegret', name: 'The Stairwell of Regret', building: 'grandstand', cost: { electrolytes: 8 }, effect: { kind: 'stat', stat: 'stamina', gain: 0.5 } },
  { id: 'pauseItThereGaz', name: 'Pause It There, Gaz', building: 'videoRoom', cost: { smarts: 8 }, effect: { kind: 'stat', stat: 'hoopsIQ', gain: 0.5 } },
  { id: 'shootPastTheBins', name: 'Shoot It Past the Bins', building: 'teamGym', cost: { smarts: 8 }, effect: { kind: 'stat', stat: 'shooting', gain: 0.5 } },
  { id: 'iceBaths', name: 'Ice baths', building: 'physioCentre', cost: { electrolytes: 8 }, effect: { kind: 'recovery', weeks: 1 } },
];

export function drillDef(id: DrillId): DrillDef | undefined {
  return DRILLS.find(d => d.id === id);
}

/** The drills a building unlocks, in catalogue order (none for the Academy or Scout Office). */
export function drillsFor(building: FacilityDefId): readonly DrillDef[] {
  return DRILLS.filter(d => d.building === building);
}
