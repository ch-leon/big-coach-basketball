import { CENTRE, FOOT } from '../../../art/prototype/player';
import type { CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import { turn } from '../chibi/limbs';
import type { PitchPicture } from './pose';
import { RESTART_STRIKE, STRIKE } from './strike';

// In four-times pixels. The support boot stays under the hips as the knee
// leads the swing. The toe reaches its highest point after the ball clears.
const SWING = [
  // hip x/y, lean, gaze, knee x/y, ankle x/y, boot angle
  [75, 100,   6,   5, 94, 119,  83, 135,   8], // gather
  [70, 104,  15,  14, 76, 124,  54, 116,  49], // load
  [69, 105,  20,  22, 83, 124,  60, 118,  46], // drop
  [74, 102,   9,  13, 99, 115,   0,   0, -24], // ankle solved at contact
  [77,  99,  -4,   0, 100, 109, 107, 121, -14], // drive
  [79,  98, -10, -12, 104,  94, 123,  94, -21], // extend
  [80, 102,   2,  -6, 103, 111, 105, 128,  -8], // step down
] as const;

// After release, pull the guiding hand back across the jersey while the
// opposite arm opens. Leave the flight lane above the toe clear.
const HANDS: readonly [P, P][] = [
  [[111, 94], [50, 92]],
  [[100, 94], [35, 83]],
  [[84, 86], [26, 69]],
  [[73, 80], [25, 63]],
  [[89, 97], [40, 90]],
];

function arm(shoulder: P, wrist: P, bend: number): CarryPose['carry'] {
  const elbow: P = [(shoulder[0] + wrist[0]) / 2 + bend, (shoulder[1] + wrist[1]) / 2 + 5];
  return { shoulder, elbow, wrist };
}

export function puntPose(look: ChibiLook, p: PitchPicture): CarryPose {
  const beat = p.frame < 3 ? p.frame
    : p.frame === 3 ? (p.followThrough ? 4 : 3)
    : p.kickLanding ? 6 : 5;
  const [x, y, tilt, headAngle, kx, ky, ax, ay, boot] = SWING[beat]!;
  const hip: P = [x, y - 2 * look.stature];
  const neck = turn(hip, tilt)(0, -37);
  const collar = turn(neck, tilt);
  const near = collar(15, 8), far = collar(-15, 8);
  const contact = p.restartKick ? RESTART_STRIKE : STRIKE.kick;
  const at: P = [4 * (CENTRE + contact.x), 4 * (FOOT + contact.y)];
  // Drop the vertical oval onto the grass for a restart, then meet the bounce.
  const centre: P = beat === 0 ? [69, 87] : beat === 1 ? [100, 97]
    : beat === 2 ? [113, p.restartKick ? 4 * FOOT - 18 : 113] : at;
  const angle = beat === 3 && p.restartKick ? -12 : boot;
  const toe = turn([0, 0], angle)(18, 3);
  const ankle: P = beat === 3 ? sum(at, -11 - toe[0], 4 - toe[1]) : [ax, ay];

  const [guide, balance] = beat < 2
    ? [sum(centre, 10, 3), sum(centre, -12, 3)] as const
    : HANDS[beat - 2]!;
  return {
    hip, neck, tilt, face: collar(3, -23), headAngle, centre,
    ballAngle: beat === 0 ? -31 : beat === 1 ? -58 : -83,
    far: { hip: sum(hip, -7, 1), knee: [72, 120 - look.stature], ankle: [62, 4 * FOOT - 10], angle: 0 },
    near: { hip: sum(hip, 7, 1), knee: [kx, ky - look.stature], ankle, angle },
    carry: arm(near, guide, 7), free: arm(far, balance, -5),
    nearHand: 'palm', farHand: 'palm',
    nearAngle: [140, 146, 38, 75, 104, 126, 88][beat]!,
    freeAngle: beat < 2 ? 25 : 160,
  };
}
