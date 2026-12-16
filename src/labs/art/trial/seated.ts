import { CENTRE, FOOT } from '../../../art/prototype/player';
import { drawCarry, type CarryPose } from '../chibi/carry';
import { sum, type P, type PixelBuffer } from '../chibi/ink';
import type { Size, Uniform } from './frame';

/** Rear view from the near stand. Place the hips above the plank at FOOT - 5. */
export function drawSeated({ look, kit }: Uniform, size: Size): PixelBuffer {
  // The joints are in the chibi master's 4× coordinates.
  const x = CENTRE * 4;
  const y = FOOT * 4;
  const build = look.build === 'stocky' ? 4 : look.build === 'lean' ? -2 : 0;
  const hip: P = [x, y - 27];
  const neck = sum(hip, 5, -39 - 2 * look.stature);
  const nearKnee = sum(hip, 34 + build, -3);
  const farKnee = sum(hip, 17, -7);
  const pose: CarryPose = {
    hip, neck, centre: hip,
    near: { hip: sum(hip, 5, 2), knee: nearKnee, ankle: [nearKnee[0] + 1, y - 11], angle: 0 },
    far: { hip: sum(hip, -10, -2), knee: farKnee, ankle: [x + 13, y - 16], angle: 0 },
    carry: {
      shoulder: sum(neck, 18 + build, 8),
      elbow: sum(hip, 21 + build, -16),
      wrist: sum(nearKnee, -3, -7),
    },
    free: {
      shoulder: sum(neck, -17 - build, 8),
      elbow: sum(hip, -19 - build, -17),
      wrist: sum(farKnee, -2, -7),
    },
    nearHand: 'fist',
    nearAngle: 150,
    freeAngle: 112,
  };
  return drawCarry(look, { resolution: size, pose, kit, facing: 'back', possession: false }).pixels;
}
