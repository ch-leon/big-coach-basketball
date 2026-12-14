// Preview only. The original study has a twelve-pose cycle at four texels per match pixel.
import { CENTRE, FOOT, type Facing } from '../../../art/prototype/player';
import { type ChibiLook } from './identity';
import { type CarryPose } from './carry';
import { sum, type P } from './ink';
import { type Leg } from './limbs';

// Knee offset, ankle x, lift, toe angle. The opposite leg is six poses ahead.
// A planted boot travels 15 texels a frame against the pitch.
const track = [
  [18, 15, 23, 0, -14], [18, 14, 8, 0, 0], [12, 19, -7, 0, 3], [0, 23, -22, 6, 33],
  [-10, 21, -33, 17, 60], [-16, 19, -39, 23, 73], [-17, 17, -40, 24, 81], [-8, 21, -30, 20, 75],
  [5, 22, -18, 16, 61], [16, 14, -4, 17, 45], [22, 6, 13, 12, 10], [20, 10, 26, 6, -10],
] as const;
const swing = [
  [11, 20, 23, 3], [9, 21, 24, 11], [4, 21, 19, 17], [-5, 21, 8, 23],
  [-13, 17, -1, 23], [-18, 11, -11, 22], [-20, 7, -15, 22], [-18, 11, -11, 22],
  [-13, 17, -1, 23], [-5, 21, 8, 22], [5, 22, 21, 14], [9, 21, 23, 6],
] as const;
const hipY = [101, 104, 103, 100, 98, 98];
const rotation = [1, 0, -1, -2, -2, -2, -2, -1, 0, 1, 2, 2];
export const STRIDE_FRAMES = track.length;
export const TRACK_STEP = 15;

export function carryStride(a: ChibiLook, facing: Facing, frame: number): CarryPose {
  const k = ((frame % STRIDE_FRAMES) + STRIDE_FRAMES) % STRIDE_FRAMES;
  const u = k % 6;
  const twist = rotation[k];
  const w = a.build === 'stocky' ? 3 : a.build === 'lean' ? -2 : 0;
  const hip: P = [4 * CENTRE, hipY[u] - 2 * a.stature];
  const neck = sum(hip, 12 + twist, -39 + (u === 1 ? 1 : 0));
  function leg(near: boolean): Leg {
    const [kx, ky, ax, lift, angle] = track[(k + (near ? 0 : 6)) % STRIDE_FRAMES];
    const anchor = sum(hip, (near ? -1 : 1) * (6 + w * 0.5), near ? 1 : -1);
    return {
      hip: anchor,
      knee: sum(anchor, kx, ky + a.stature),
      ankle: [anchor[0] + ax, 4 * FOOT - 11 - lift - (near ? 0 : 2)], angle,
    };
  }
  const side = facing === 'side';
  const back = facing === 'back';
  const [ex, ey, wx, wy] = swing[k];
  const shoulder = sum(neck, side ? 8 : 16 + w + twist, 11);
  const centre = sum(hip, side ? 12 : back ? -28 - w : -16 - w - twist, -12 + (u === 1 ? 1 : 0));
  return {
    hip, neck, centre, near: leg(true), far: leg(false), twist,
    carry: {
      shoulder: sum(neck, side ? -8 : -20 - w - twist, 9),
      elbow: sum(centre, side ? -22 : -16, side ? -1 : -6),
      wrist: sum(centre, -9, 8),
    },
    free: { shoulder, elbow: sum(shoulder, ex, ey), wrist: sum(shoulder, wx, wy) },
    freeAngle: Math.round(90 + Math.atan2(wy - ey, wx - ex) * 180 / Math.PI),
    ballAngle: -41 + twist, headLift: u === 2 ? 1 : 0,
  };
}
