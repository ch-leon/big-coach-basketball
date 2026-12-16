import { CENTRE, FOOT } from '../../../art/prototype/player';
import { stance, type CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import { turn } from '../chibi/limbs';
import type { PitchPicture } from './pose';

interface TapBeat {
  hip: P;
  tilt: number;
  head: number;
  nearKnee: P;
  nearBoot: readonly [number, number, number];
  farKnee: P;
  farBoot: readonly [number, number, number];
  ball: P;
  ballAngle: number;
  hands: readonly [P, P];
}

const TAP: readonly TapBeat[] = [
  // Present the oval ahead of the hips with both feet under the player.
  { hip: [-3, -45], tilt: 13, head: 12, nearKnee: [15, -28], nearBoot: [14, -12, 0],
    farKnee: [-17, -27], farBoot: [-20, -10, 0], ball: [28, -49], ballAngle: -28, hands: [[12, -2], [-10, -3]] },
  // Open the fingers and let the ball drop in front of the lifting foot.
  { hip: [-5, -42], tilt: 24, head: 22, nearKnee: [18, -30], nearBoot: [16, -16, -12],
    farKnee: [-17, -24], farBoot: [-20, -10, 0], ball: [38, -36], ballAngle: -49, hands: [[6, -22], [-19, -13]] },
  // Toe under the oval. The hands are already waiting above its upward path.
  { hip: [-4, -44], tilt: 29, head: 25, nearKnee: [18, -34], nearBoot: [21, -22, -16],
    farKnee: [-16, -25], farBoot: [-20, -10, 0], ball: [38, -32], ballAngle: -28, hands: [[7, -24], [-19, -16]] },
  // Gather the rising ball as the tapping foot lands ahead of the rear heel.
  { hip: [3, -44], tilt: 23, head: 14, nearKnee: [23, -26], nearBoot: [21, -10, 0],
    farKnee: [-14, -26], farBoot: [-21, -15, 18], ball: [38, -56], ballAngle: -26, hands: [[12, -1], [-12, -4]] },
  // Roll off the rear toe with the ball tucked and the other arm driving.
  { hip: [6, -45], tilt: 26, head: 6, nearKnee: [28, -35], nearBoot: [22, -20, -14],
    farKnee: [-12, -28], farBoot: [-30, -19, 35], ball: [20, -59], ballAngle: -48, hands: [[11, 0], [-39, 12]] },
];

function wrist(shoulder: P, at: P, bend: number): CarryPose['carry'] {
  return { shoulder, elbow: [(shoulder[0] + at[0]) / 2 + bend, (shoulder[1] + at[1]) / 2 + 5], wrist: at };
}

/** Five quick-tap beats before the shared carry handoff. The local oval stays with the restart throughout. */
export function restartPose(look: ChibiLook, p: PitchPicture): CarryPose {
  const frame = Math.max(0, Math.min(TAP.length - 1, Math.floor(p.frame)));
  const key = TAP[frame]!;
  const ground: P = [4 * CENTRE, 4 * FOOT];
  const place = ([x, y]: P, stature = 0): P => sum(ground, x, y - stature * look.stature);
  const q: CarryPose = stance(look, false, p.facing);
  q.hip = place(key.hip, 2);
  const torso = turn(q.hip, key.tilt);
  q.neck = torso(0, -37);
  q.face = torso(4, -58);
  q.tilt = key.tilt;
  q.headAngle = key.head;
  const shoulder = turn(q.neck, key.tilt);
  const leg = (side: -1 | 1, knee: P, [x, y, angle]: TapBeat['nearBoot']): CarryPose['near'] => ({
    hip: sum(q.hip, side * 8, 1), knee: place(knee, 1), ankle: place([x, y]), angle,
  });
  q.near = leg(1, key.nearKnee, key.nearBoot);
  q.far = leg(-1, key.farKnee, key.farBoot);
  q.centre = place(key.ball);
  q.ballAngle = key.ballAngle;
  q.carry = wrist(shoulder(13, 9), sum(q.centre, ...key.hands[0]), 5);
  q.free = wrist(shoulder(-13, 9), sum(q.centre, ...key.hands[1]), -8);
  q.nearHand = 'palm';
  q.farHand = frame === 4 ? 'fist' : 'palm';
  q.nearAngle = frame === 1 || frame === 2 ? 15 : 143;
  q.freeAngle = frame === 1 || frame === 2 ? -38 : frame < 4 ? 29 : 147;
  q.freeArmOverShirt = frame === 3;
  return q;
}
