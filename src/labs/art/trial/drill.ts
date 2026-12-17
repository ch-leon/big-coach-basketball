import { drillPose, type DrillPlayerFrame, type DrillPlayerPose, type DrillPose } from '../../../art/drillPlayer';
import type { Kit } from '../../../art/match/kit';
import { FOOT, PAINT_FOOT, type Appearance } from '../../../art/prototype/player';
import type { Point } from '../../../art/prototype/tackle';
import { drawCarry, type CarryPose } from '../chibi/carry';
import { sum, type P } from '../chibi/ink';
import type { Size } from './frame';
import { centreOffset, matchPose } from './pose';

function arm(shoulder: P, wrist: P, bend: number) {
  const elbow = sum(shoulder, (wrist[0] - shoulder[0]) / 2 - bend, (wrist[1] - shoulder[1]) / 2 + 7);
  return { shoulder, elbow, wrist };
}

/** Transfer the training skeleton to the match artist's 4× drawing grid.
 * Keep the same sole line and lift the collar to clear the larger face. */
function trainingPose(sample: DrillPose, pose: DrillPlayerPose, look: Appearance): CarryPose {
  const { body, gaze = 0 } = sample;
  const stature = pose === 'bath' ? 0 : look.stature;
  const at = ([x, y]: Point, lift = 0): P => [4 * x, 4 * (y + FOOT - PAINT_FOOT - lift)];
  const hip = sum(at(body.hip), 0, -16 - 2 * stature);
  const neck = sum(at(body.shoulder, stature), 0, -26);
  const pairing = !!sample.prop;
  const near = sum(neck, pose === 'bath' ? 18 : pairing ? 8 : -7, 10);
  const far = sum(neck, pose === 'bath' ? -18 : pairing ? -6 : 9, 10);
  const carry = arm(near, at(sample.near, stature), 5);
  const free = arm(far, at(sample.far, stature), -3);
  const centre = sample.prop ? at(sample.prop, stature) : carry.wrist;
  return {
    hip, neck, centre, carry, free,
    near: { hip: sum(hip, 7, 1), knee: sum(at(body.knee), 0, -10 - stature), ankle: sum(at(body.foot), 0, -10), angle: 0 },
    far: { hip: sum(hip, -7, 1), knee: sum(at(body.farKnee), 0, -10 - stature), ankle: sum(at(body.farFoot), 0, -10), angle: 0 },
    nearHand: pairing ? 'palm' : 'fist', farHand: pairing ? 'palm' : 'fist',
    nearAngle: pairing ? 100 : 164, freeAngle: pairing ? 35 : 172,
    // The replay is above eye level. Tip the head towards it between nods.
    ...(pose === 'watch' ? { face: sum(neck, 9, -16 - 5 * gaze), headAngle: 8 - 20 * gaze } : {}),
    headLift: (body.head[1] - body.shoulder[1] + 17) * 3,
    ...(sample.effort ? { effort: sample.effort } : {}),
  };
}

/** The scene owns the single ball or crate. Give it the centre from this exact pose. */
export function drillRenderer(resolution: Size) {
  return (look: Appearance, kit: Kit, pose: DrillPlayerPose, frame: number): DrillPlayerFrame => {
    const sample = pose === 'kick' ? undefined : drillPose(pose, frame);
    const facing = sample?.facing ?? 'side';
    const running = pose === 'run' || pose === 'launch';
    // The match uses frame 4 with kickLanding. Frame 5 hands off to idle and would move the flight origin.
    const q = sample ? trainingPose(sample, pose, look) : matchPose(look, {
      who: 'training', action: running ? 'run' : pose === 'winded' ? 'blowing' : pose === 'kick' ? 'kick' : 'idle',
      frame, strideFrame: running ? frame : -1, facing, left: false, possession: false,
      ...(pose === 'launch' ? { movement: 'drive' as const } : {}),
      ...(pose === 'kick' && frame === 5 ? { frame: 4, kickLanding: true } : {}),
    }, 0);
    const { pixels } = drawCarry(look, { resolution, pose: q, kit, possession: false, facing, blink: !!sample?.blink });
    if (!sample?.prop && pose !== 'kick') return { pixels };
    // At release the scene starts its own drop from the previous hand position.
    const origin = pose === 'kick' && frame === 2 ? matchPose(look, {
      who: 'training', action: 'kick', frame: 1, facing, left: false, possession: false,
    }, 0) : q;
    const { x, y } = centreOffset(origin, false);
    return { pixels, anchor: [x, y] };
  };
}
