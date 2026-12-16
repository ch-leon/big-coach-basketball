import { FOOT, PAINT_FOOT } from '../../../art/prototype/player';
import { scrumPoseAt } from '../../../art/match/ruck';
import type { CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import { turn, type Leg } from '../chibi/limbs';
import type { PitchPicture } from './pose';

// Reach into the tunnel, rake back under the chest, then replant in the bind.
const rake = [
  [0, 0, 0, 0],
  [8, 4, -12, 1],
  [20, 5, -16, 2],
  [13, 3, -9, 2],
  [-10, 3, 9, 1],
  [0, 0, 0, 0],
] as const;

function brace(hip: P, ankle: P, angle: number, stature: number): Leg {
  const dx = ankle[0] - hip[0], dy = ankle[1] - hip[1];
  const span = Math.hypot(dx, dy);
  const length = 25 + stature;
  const bend = Math.sqrt(Math.max(0, length * length - span * span / 4));
  const knee = sum(hip, dx / 2 + dy * bend / span, dy / 2 - dx * bend / span);
  return { hip, knee, ankle, angle };
}

export function scrumPose(look: ChibiLook, p: PitchPicture): CarryPose {
  const frame = Math.max(0, Math.min(5, Math.floor(p.frame)));
  const hooking = p.action === 'scrumHook';
  const action = hooking ? 'scrumHook' : 'scrumBind';
  const [reach, lift, bootAngle, load] = rake[hooking ? frame : 0]!;
  const drive = frame % 2;
  const stature = look.stature;
  const hip: P = [67 + load, 111 - stature];
  const neck: P = [97 + 2 * drive + load, 88 + drive + load - 2 * stature];
  const tilt = 45;
  const collar = turn(neck, tilt);
  const near = collar(15, 8);
  const far = collar(-14, 7);
  const turf = 4 * FOOT - 10;
  const oldBall = scrumPoseAt(action, frame).ball;
  const span = p.facing === 'side' ? 0 : 3;
  return {
    hip, neck, tilt,
    face: sum(neck, 21, -18),
    headAngle: 29 + load * 2,
    // The loose oval travels with the match scene. Preserve the held-ball
    // anchor for callers that supply possession with this picture.
    centre: [4 * oldBall[0] + 18, 4 * (oldBall[1] + FOOT - PAINT_FOOT - stature) + 14],
    ballAngle: -52,
    near: brace(sum(hip, 7, 1), [88 + reach, turf - lift], bootAngle, stature),
    far: brace(sum(hip, -7, 1), [44, turf], 0, stature),
    carry: { shoulder: near, elbow: sum(near, 14, 10), wrist: sum(near, 34 + span, -2) },
    free: { shoulder: far, elbow: sum(far, 11, 15), wrist: sum(far, 30 + span, 17) },
    nearHand: 'fist', farHand: 'fist',
    nearAngle: 68,
    freeAngle: 52,
  };
}
