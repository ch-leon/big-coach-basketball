// Preview only. The original study has a twelve-pose cycle at four texels per match pixel.
import { CENTRE, FOOT, type Facing } from '../../../art/prototype/player';
import { type ChibiLook } from './identity';
import { rearGrip } from './ball';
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
// Looking upfield, the shins fold towards the camera. The advancing knee
// disappears under the hem while the returning heel rises above the calf.
const rearTrack = [
  [7, 14, 10, 3, 0], [6, 16, 3, 1, 0], [3, 18, -4, 0, 0], [-1, 21, -11, 4, 24],
  [-5, 22, -17, 12, 47], [-7, 21, -20, 20, 68], [-6, 19, -19, 25, 82], [-2, 17, -15, 23, 76],
  [4, 14, -9, 18, 58], [8, 10, 0, 15, 36], [10, 7, 9, 12, 13], [9, 10, 13, 8, 0],
] as const;
// From behind the hand recedes past the shoulder on the forward swing
// and the elbow leads outwards on the way back.
const rearSwing = [
  [9, 14, 14, 1], [10, 16, 15, 6], [11, 19, 16, 13], [12, 20, 17, 21],
  [14, 18, 16, 25], [16, 15, 14, 26], [17, 10, 12, 24], [16, 13, 13, 26],
  [14, 17, 16, 25], [11, 20, 17, 21], [9, 18, 16, 12], [9, 16, 15, 5],
] as const;
// The tucked elbow comes back as the free hand drives forward. It settles
// behind the ribs on the other half of the stride.
const backswing = [1, .9, .65, .35, .1, 0, 0, 0, .1, .35, .65, .9] as const;
const swing = [
  [11, 20, 23, 3], [9, 21, 24, 11], [4, 21, 19, 17], [-5, 21, 8, 23],
  [-13, 17, -1, 23], [-18, 11, -11, 22], [-20, 7, -15, 22], [-18, 11, -11, 22],
  [-13, 17, -1, 23], [-5, 21, 8, 22], [5, 22, 21, 14], [9, 21, 23, 6],
] as const;
// The loose ends trail the two foot plants. Keep three positions for head reuse.
const hairSway = [-2, -2, 0, 2, 2, 0] as const;
/** Long hair swings with the stride, including what hangs out from under a scrum cap. */
const swings = (a: ChibiLook) => a.head === 'ponytail' || a.head === 'mullet' || a.cut === 'locs' || !!a.capHair;
const hipY = [101, 104, 103, 100, 98, 98];
const rotation = [1, 0, -1, -2, -2, -2, -2, -1, 0, 1, 2, 2];
// The recovery grows after toe-off and eases out before the next plant.
const recovery = [0, 0, 0, 0, 2, 4, 6, 7, 6, 4, 2, 0];
export const STRIDE_FRAMES = track.length;
export const TRACK_STEP = 15;

export function carryStride(a: ChibiLook, facing: Facing, frame: number, buildMotion = true): CarryPose {
  const k = ((frame % STRIDE_FRAMES) + STRIDE_FRAMES) % STRIDE_FRAMES;
  const u = k % 6;
  const twist = rotation[k];
  const w = a.build === 'stocky' ? 3 : a.build === 'lean' ? -2 : 0;
  const stocky = buildMotion && a.build === 'stocky';
  const lean = buildMotion && a.build === 'lean';
  const drive = stocky ? 4 + 2 * twist : twist;
  const hip: P = [4 * CENTRE, hipY[u] - 2 * a.stature];
  const back = facing === 'back';
  const neck = sum(hip, (back ? 6 : 12) + drive, -39 + (u === 1 ? 1 : 0));
  function leg(near: boolean): Leg {
    const beat = (k + (near ? 0 : 6)) % STRIDE_FRAMES;
    const [kx, ky, ax, lift, angle] = (back ? rearTrack : track)[beat];
    const recoil = recovery[beat];
    // The stocky runner pushes the trailing boot out low. The lean runner
    // folds the shin up under the shorts sooner, then both meet the same plant.
    const heel = stocky ? -recoil * .6 : lean ? recoil : 0;
    const sweep = stocky ? -recoil * .7 : lean ? recoil * .65 : 0;
    const anchor = sum(hip, (near ? -1 : 1) * ((back ? 11 : 6) + w * 0.5), near ? 1 : -1);
    // Keep the inside half of each swing narrow. The returning heel
    // passes beside the other calf instead of vanishing behind it.
    const across = back && (near ? ax > 0 : ax < 0) ? .22 : 1;
    return {
      ...(back && { rear: true as const }),
      hip: anchor,
      knee: sum(anchor, kx * across + sweep * .4, ky + a.stature - heel * .35),
      ankle: [anchor[0] + (ax + sweep) * across, 4 * FOOT - 11 - lift - heel - (near ? 0 : 2)], angle,
    };
  }
  const side = facing === 'side';
  const [ex, ey, wx, wy] = (back ? rearSwing : swing)[k];
  const pump = stocky ? .78 : lean ? 1.2 : 1;
  const tuck = stocky ? -3 : lean ? 2 : 0;
  const shoulder = sum(neck, (side ? 8 : 16 + w + twist) + (stocky ? twist : 0), 11 - (stocky ? twist : 0));
  const elbow = sum(shoulder, ex * pump, ey + tuck * .5);
  const wrist = sum(shoulder, wx * pump, wy + tuck);
  const centre = sum(hip, side ? 12 : back ? -20 - w : -16 - w - twist, -12 + (u === 1 ? 1 : 0));
  const carryingShoulder = sum(neck, side ? -8 : -20 - w - twist, 9);
  return {
    hip, neck, centre, near: leg(true), far: leg(false), twist,
    ...(back && { backswing: backswing[k] }),
    ...(!a.reference && swings(a) && { hairSway: hairSway[u] }),
    carry: back ? rearGrip(carryingShoulder, centre) : {
      shoulder: carryingShoulder,
      elbow: sum(centre, side ? -22 : -16, side ? -1 : -6),
      wrist: sum(centre, -9, 8),
    },
    free: { shoulder, elbow, wrist },
    freeAngle: Math.round(90 + Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]) * 180 / Math.PI),
    ballAngle: -41 + twist, headLift: u === 2 ? 1 : 0,
  };
}
