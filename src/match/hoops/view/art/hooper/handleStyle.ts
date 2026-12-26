// The ordinary dribble only. The play still owns the stride and the hand in possession.
import { sum, type P } from '../../../../../labs/art/chibi/ink';
import type { View } from './picture';
import type { Arm, Pose } from './poses';

export type HandleStyle = 'standard' | 'low' | 'hang';

// Offsets from the existing bounce in drawing texels. Low punches early and
// stays down. Hang shows the ball high before a late, steep push. Both meet
// the original floor on six. The shoulder dips ahead of the ball.
const rhythms = {
  low: {
    ball: [9, 9, 11, 11, 9, 5, 0, 4, 7, 9, 10, 10],
    dip:  [5, 6, 8, 10, 10, 9, 8, 6, 5, 4, 4, 5],
  },
  hang: {
    ball: [-7, -8, -9, -11, -11, -7, 0, -3, -6, -7, -7, -7],
    dip:  [-3, -4, -4, -3, 0, 3, 4, 3, 1, -1, -2, -3],
  },
};

/** Follow through only as far as the arm reaches. Keep the elbow on the
 * same side of the ribs as the wrist turns through the bottom of the push. */
function push(arm: Arm, shoulder: P, ball: P, low: boolean): Arm {
  const drop = Math.min(ball[1] - 15 - shoulder[1], low ? 26 : 20);
  const reach = Math.min(ball[0] - 8 - shoulder[0], Math.sqrt(39 ** 2 - drop ** 2));
  const wrist = sum(shoulder, reach, drop);
  const bend = Math.max(reach * 0.5 - 6, reach - 19);
  // A high hesitation brings the elbow up, shortening its projected length.
  const elbow = sum(shoulder, bend, Math.min(drop + 12, Math.sqrt(20 ** 2 - bend ** 2)));
  const aim = 12 + Math.min(32, (ball[1] - wrist[1] - 15) * 2);
  return { ...arm, shoulder, elbow, wrist, aim };
}

/** Beat is the frame on the twelve-frame dribble reel. */
export function handlePose(base: Pose, style: HandleStyle | undefined, view: View, beat: number): Pose {
  if (!style || style === 'standard') return base;
  const low = style === 'low';
  const rhythm = rhythms[style];
  const ball = sum(base.ball, 0, rhythm.ball[beat]!);
  const dip = rhythm.dip[beat]!;
  const lean = dip * (view === 'side' ? 1 : 0.65);
  const arm = (a: Arm): Arm => {
    const shoulder = sum(a.shoulder, lean, dip);
    if (a.hand === 'palm') return push(a, shoulder, ball, low);
    // Bring the guard up with the feint, keeping the bent arm and inward hand.
    return { ...a, shoulder, elbow: sum(a.elbow, lean, dip), wrist: sum(a.wrist, lean, dip - Math.max(0, dip * 0.5)) };
  };
  return {
    ...base, ball, neck: sum(base.neck, lean, dip), headAngle: dip * 0.6,
    nearArm: arm(base.nearArm), farArm: arm(base.farArm),
  };
}
