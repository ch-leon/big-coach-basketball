import type { Player } from '../core/state';
import type { Kit } from './match/kit';
import { drawMomentPlayer, momentLift } from './match/moments';
import { drawRuckPlayer } from './match/ruck';
import { appearanceFor, drawPrototypePlayer, type Appearance } from './prototype/player';

export type DrillPlayerPose = 'idle' | 'run' | 'kick' | 'pass' | 'catch' | 'dummyHalf';

export function drillPlayerAppearance(id: string, player?: Pick<Player, 'appearanceKey' | 'position'>): Appearance {
  return appearanceFor(player?.appearanceKey ?? id, player?.position);
}

/** Sample the approved figure at the drill's existing beats. The scene paints its own ball. */
export function drawDrillPlayer(look: Appearance, kit: Kit, pose: DrillPlayerPose, index: number) {
  if (pose === 'kick') {
    return { pixels: drawMomentPlayer(look, kit, 'kick', [0, 3, 5][index]!, 'side', false), lift: 0 };
  }
  if (pose === 'dummyHalf') {
    return { pixels: drawRuckPlayer(look, kit, pose, index * 4, 'side', false), lift: 0 };
  }
  if (pose === 'catch') {
    const beat = index === 0 ? 1 : 3;
    return { pixels: drawMomentPlayer(look, kit, 'highReach', beat, 'side', false), lift: momentLift('highReach', beat) };
  }
  // The first pass frame gathers the hands, the second reaches out at release.
  const beat = pose === 'pass' ? index === 0 ? 4 : 1 : index;
  return { pixels: drawPrototypePlayer(look, kit, pose, beat, 'side'), lift: 0 };
}
