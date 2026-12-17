import type { Kit } from '../../../art/match/kit';
import type { Appearance } from '../../../art/prototype/player';
import { drawCarry, stance, type CarryPose } from '../chibi/carry';
import { sum } from '../chibi/ink';

/** Use the same head, jersey and limb painters as the opted-in match cast. */
export function honoursCaptainRenderer(size: 44 | 88) {
  return (look: Appearance, kit: Kit, up: boolean) => {
    const pose: CarryPose = stance(look, !up, 'front');
    const { shoulder } = pose.free;
    pose.free.elbow = sum(shoulder, up ? 23 : 19, up ? -9 : 13);
    pose.free.wrist = sum(shoulder, up ? 26 : 22, up ? -34 : -4);
    pose.freeAngle = up ? 8 : -12;
    pose.nearHand = 'fist';
    pose.carry.elbow = sum(pose.carry.shoulder, -10, 12);
    pose.carry.wrist = sum(pose.carry.shoulder, -2, 26);
    return drawCarry(look, { pose, kit, resolution: size, possession: false }).pixels;
  };
}
