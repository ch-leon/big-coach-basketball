// Variations on solved poses. The action's reel, lift and ball still belong to the original move.
import { sum } from '../../../../../labs/art/chibi/ink';
import type { HoopsAnim, View } from './picture';
import type { Arm, Pose } from './poses';

export type ActionStyle = 'standard' | 'power' | 'spring' | 'spark';

/** Sit deeper over the same shoes. Knees bend forward in profile and apart when square. */
function load(base: Pose, view: View, depth: number): Pose {
  const leg = (l: Pose['near'], side: number): Pose['near'] => ({
    ...l, hip: sum(l.hip, 0, depth), knee: sum(l.knee, (view === 'side' ? 0.6 : side * 0.5) * depth, depth / 2),
  });
  const shoulder = (a: Arm): Arm => ({ ...a, shoulder: sum(a.shoulder, 0, depth) });
  return {
    ...base, hip: sum(base.hip, 0, depth), neck: sum(base.neck, 0, depth),
    near: leg(base.near, -1), far: leg(base.far, 1),
    nearArm: shoulder(base.nearArm), farArm: shoulder(base.farArm),
  };
}

/** Brace with elbows out, then protect the ball on landing. Leave both hands exactly where they were. */
function power(base: Pose, view: View, beat: number): Pose {
  const depth = [8, 2, 0, 0, 0, 4, 8][beat];
  if (!depth) return base;
  const q = load(base, view, depth);
  const brace = (a: Arm, side: number): Arm => {
    // Bend outward from the midpoint, keeping both halves of the arm at their usual length.
    const dx = a.wrist[0] - a.shoulder[0];
    const dy = a.wrist[1] - a.shoulder[1];
    const length = Math.max(1, Math.hypot(dx, dy));
    const bend = side * (dy < 0 ? -1 : 1) * Math.sqrt(Math.max(0, 20.5 ** 2 - length ** 2 / 4)) / length;
    return { ...a, elbow: sum(a.shoulder, dx / 2 + bend * dy, dy / 2 - bend * dx) };
  };
  return { ...q, nearArm: brace(q.nearArm, -1), farArm: brace(q.farArm, 1), headAngle: -depth / 2 };
}

/** Frame 1 is held while the shooter gathers. Sweep the free arm back and drive up to
 * the original contest on frame 2, already a contact frame on a block. */
function spring(base: Pose, view: View, beat: number): Pose {
  if (beat >= 2) return base;
  const q = load(base, view, beat === 1 ? 14 : 10);
  const reach = view === 'side' ? 38 : 35;
  return {
    ...q, headAngle: -7,
    nearArm: { ...q.nearArm, elbow: sum(q.nearArm.shoulder, -18, 9), wrist: sum(q.nearArm.shoulder, -reach, 5), aim: -165 },
    farArm: { ...q.farArm, elbow: sum(q.farArm.shoulder, 19, beat === 1 ? -5 : 3), wrist: sum(q.farArm.shoulder, 25, beat === 1 ? -24 : -15), aim: -85 },
  };
}

/** Two alternating fist pumps over the same eight beats, cocking both fists between punches. */
function spark(base: Pose, view: View, beat: number): Pose {
  const punch = (a: Arm, side: number, up: number): Arm => {
    // Shoulder to elbow, then shoulder to fist. In profile punch a bit wider to clear the face.
    const [x, y, handX, handY] = up === 0 ? [18, 10, 12, 28]
      : up === 0.5 ? [20, 4, 31, -13]
      : view === 'side' ? [18, -10, 30, -26] : [16, -12, 20, -32];
    return {
      ...a, elbow: sum(a.shoulder, x * side, y), wrist: sum(a.shoulder, handX * side, handY),
      aim: Math.atan2(handY - y, (handX - x) * side) * 180 / Math.PI,
    };
  };
  const near = Math.max(0, 1 - Math.abs(beat - 2) / 2);
  const far = Math.max(0, 1 - Math.abs(beat - 6) / 2);
  return {
    ...base, headAngle: (near - far) * 9,
    nearArm: punch(base.nearArm, -1, near), farArm: punch(base.farArm, 1, far),
  };
}

/** Pass the frame already selected by reel(), just as for the neutral pose. */
export function actionPose(base: Pose, style: ActionStyle | undefined, anim: HoopsAnim, view: View, beat: number): Pose {
  if (style === 'power' && anim === 'rebound') return power(base, view, beat);
  if (style === 'spring' && anim === 'contest') return spring(base, view, beat);
  if (style === 'spark' && anim === 'celebrate') return spark(base, view, beat);
  return base;
}
