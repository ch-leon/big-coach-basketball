// Only presentation changes here. The drill was applied before its scene opened.
import type { DrillId } from '../../data/drills';
import type { SceneActor } from './drillActor';
import { hotPotato, puntItPastTheBins } from './drillBall';
import { DRILL_DURATION_MS } from './drillBeats';
import { chaseTheUte } from './drillChase';
import { milkCrateMaxOut, stairwellOfRegret } from './drillGym';
import { iceBaths, pauseItThereGaz } from './drillRooms';

export { DRILL_DURATION_MS } from './drillBeats';
export { DRILL_SCENE_HEIGHT, DRILL_SCENE_WIDTH } from './drillSet';
export type { SceneActor } from './drillActor';

type Stage = (ctx: CanvasRenderingContext2D, actors: readonly SceneActor[], elapsed: number) => void;
const scenes: Record<DrillId, Stage> = {
  chaseTheUte, hotPotato, milkCrateMaxOut, stairwellOfRegret, pauseItThereGaz, puntItPastTheBins, iceBaths,
};

// Pick a representative action for the small reduced-motion receipt in each venue.
export const DRILL_STILL_MS: Record<DrillId, number> = {
  chaseTheUte: 1350, hotPotato: 265, milkCrateMaxOut: 1550, stairwellOfRegret: 1000,
  pauseItThereGaz: 1740, puntItPastTheBins: 1160, iceBaths: 1520,
};

export function paintDrillScene(ctx: CanvasRenderingContext2D, drill: DrillId, actors: readonly SceneActor[], elapsed: number): void {
  scenes[drill](ctx, actors, Math.max(0, Math.min(elapsed, DRILL_DURATION_MS)));
}
