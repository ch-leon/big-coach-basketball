import { CENTRE, FOOT } from '../../../art/prototype/player';
import type { CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import { turn } from '../chibi/limbs';
import type { PitchPicture } from './pose';
import { RESTART_STRIKE, STRIKE, type Strike } from './strike';

// In four-times pixels: hip x/y, lean, gaze, knee x/y, ankle x/y, boot angle.
type Key = readonly [number, number, number, number, number, number, number, number, number];
/** Gather, load, drop, contact (the ankle is solved from the ball), drive, extend, step down. */
type Swing = readonly [Key, Key, Key, Key, Key, Key, Key];

// The support boot stays under the hips as the knee leads the swing, and the
// toe reaches its highest point after the ball clears.
// Gather, load and drop for a ball met on the half-volley. A goal kick's first three
// beats belong to the goal routine, so the tee only borrows these to fill its table.
const HALF_VOLLEY: readonly [Key, Key, Key] = [
  [75, 101,   7,   6, 93, 120,  82, 136,   6],
  [70, 104,  14,  15, 76, 124,  54, 117,  48],
  [70, 105,  19,  23, 84, 125,  61, 120,  42],
];
const SWINGS: Record<Strike, Swing> = {
  kick: [
    [75, 100,   6,   5, 94, 119,  83, 135,   8],
    [70, 104,  15,  14, 76, 124,  54, 116,  49],
    [69, 105,  20,  22, 83, 124,  60, 118,  46],
    [74, 102,   9,  13, 99, 115,   0,   0, -24],
    [77,  99,  -4,   0, 100, 109, 107, 121, -14],
    [79,  98, -10, -12, 104,  94, 123,  94, -21],
    [80, 102,   2,  -6, 103, 111, 105, 128,  -8],
  ],
  // Stay low and over the ball: a short backswing and a stab along the grass.
  grubberKick: [
    [74, 102,   9,  10, 92, 121,  80, 136,   5],
    [70, 106,  18,  20, 77, 126,  55, 125,  38],
    [71, 107,  23,  27, 86, 127,  63, 127,  30],
    [75, 105,  19,  23, 97, 121,   0,   0,  -5],
    [78, 104,  15,  16, 101, 119, 111, 128,  -9],
    [80, 103,  11,   8, 103, 118, 113, 129,  -8],
    [80, 102,   5,   2, 100, 118, 101, 135,  -3],
  ],
  // Meet it on the half-volley, then lift through with the chest up.
  dropKick: [
    ...HALF_VOLLEY,
    [75, 102,  10,  16, 99, 117,   0,   0, -14],
    [78, 100,  -1,   4, 102, 110, 111, 120, -18],
    [79,  99,  -6,  -6, 104, 101, 120, 105, -22],
    [80, 102,   2,  -4, 102, 113, 104, 130,  -7],
  ],
  // The run-up has already loaded the leg. Keep the head down through contact.
  teeKick: [
    ...HALF_VOLLEY,
    [76, 102,  11,  19, 100, 117,   0,   0, -14],
    [79,  99,  -3,   8, 103, 108, 114, 116, -20],
    [81,  98,  -8,  -6, 105,  99, 122, 101, -23],
    [81, 101,   1,  -4, 103, 112, 105, 129,  -7],
  ],
};

// After release, pull the guiding hand back across the jersey while the
// opposite arm opens. Leave the flight lane above the toe clear.
type Hands = readonly [readonly [P, P], readonly [P, P], readonly [P, P], readonly [P, P], readonly [P, P]];
const HIGH: Hands = [
  [[111, 94], [50, 92]],
  [[100, 94], [35, 83]],
  [[84, 86], [26, 69]],
  [[73, 80], [25, 63]],
  [[89, 97], [40, 90]],
];
const LOW: Hands = [
  [[109, 101], [46, 101]],
  [[101, 103], [38, 96]],
  [[93, 101], [34, 90]],
  [[89, 99], [35, 89]],
  [[91, 101], [42, 97]],
];

function arm(shoulder: P, wrist: P, bend: number): CarryPose['carry'] {
  const elbow: P = [(shoulder[0] + wrist[0]) / 2 + bend, (shoulder[1] + wrist[1]) / 2 + 5];
  return { shoulder, elbow, wrist };
}

/** One kicking body for every strike: planted on the far boot, turning over it, and settling onto both feet. */
export function swingPose(look: ChibiLook, p: PitchPicture, action: Strike): CarryPose {
  const beat = p.frame < 3 ? Math.max(0, Math.floor(p.frame))
    : p.frame === 3 ? (p.followThrough ? 4 : 3)
    : p.kickLanding ? 6 : 5;
  const [x, y, tilt, headAngle, kx, ky, ax, ay, boot] = SWINGS[action][beat]!;
  const hip: P = [x, y - 2 * look.stature];
  const neck = turn(hip, tilt)(0, -37);
  const collar = turn(neck, tilt);
  const near = collar(15, 8), far = collar(-15, 8);
  const contact = p.restartKick ? RESTART_STRIKE : STRIKE[action];
  const at: P = [4 * (CENTRE + contact.x), 4 * (FOOT + contact.y)];
  const teed = action === 'teeKick';
  // Drop the vertical oval onto the grass for a restart, then meet the bounce.
  const falling: P = action !== 'kick' ? sum(at, -3, -7) : [113, p.restartKick ? 4 * FOOT - 18 : 113];
  const centre: P = teed ? at : beat === 0 ? [69, 87] : beat === 1 ? [100, 97] : beat === 2 ? falling : at;
  const angle = beat === 3 && p.restartKick ? -12 : boot;
  const toe = turn([0, 0], angle)(18, 3);
  const ankle: P = beat === 3 ? sum(at, -11 - toe[0], 4 - toe[1]) : [ax, ay];

  const held = beat < 2 && !teed;
  const hands = action === 'grubberKick' ? LOW : HIGH;
  const [guide, balance] = held
    ? [sum(centre, 10, 3), sum(centre, -12, 3)] as const
    : hands[Math.max(0, beat - 2)]!;
  // The support knee folds forward as the hips sink over it.
  const farKnee: P = [(x + 55) / 2 + 6 + (y - 100) * .8, (y + 4 * FOOT - 10) / 2 + 1 - look.stature];
  return {
    hip, neck, tilt, face: collar(3, -23), headAngle, centre,
    ballAngle: beat === 0 ? -31 : beat === 1 ? -58 : -83,
    far: { hip: sum(hip, -7, 1), knee: farKnee, ankle: [62, 4 * FOOT - 10], angle: 0 },
    near: { hip: sum(hip, 7, 1), knee: [kx, ky - look.stature], ankle, angle },
    carry: arm(near, guide, 7), free: arm(far, balance, -5),
    nearHand: 'palm', farHand: 'palm',
    nearAngle: held ? [140, 146][beat]! : [38, 75, 104, 126, 88][Math.max(0, beat - 2)]!,
    freeAngle: held ? 25 : 160,
  };
}
