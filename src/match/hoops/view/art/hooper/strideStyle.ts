import { sum } from '../../../../../labs/art/chibi/ink';
import type { View } from './picture';
import type { Arm, Pose } from './poses';

export type StrideStyle = 'standard' | 'glide' | 'drive';

// Offsets from the shared stride in labs/art/chibi/stride.ts. Glide levels
// out the hips. Drive loads on contact, then springs up off the toe.
const glideDip = [0, -3, -2, 0, 2, 2];
const driveDip = [1, 4, 3, 0, -3, -3];
// The heel folds first. The knee leads the return a couple of beats later.
const heel = [0, 0, 0, 0, 3, 7, 10, 10, 7, 4, 2, 0];
const knee = [0, 0, 0, 0, 0, 1, 3, 6, 9, 8, 4, 0];
const radians = Math.PI / 180;

/** Change the effort of an off-ball run on the original twelve beats. */
export function stridePose(base: Pose, style: StrideStyle | undefined, view: View, beat: number): Pose {
  if (!style || style === 'standard') return base;
  const phase = ((beat % 12) + 12) % 12;
  const drive = style === 'drive';
  const bounce = (drive ? driveDip : glideDip)[phase % 6]!;
  const lean = view === 'back' ? (drive ? 8 : -6) : (drive ? 12 : -11);
  const collar = bounce + (drive ? 5 : -2);

  function leg(l: Pose['near'], step: number): Pose['near'] {
    const lift = heel[step]! * (drive ? 1 : -0.75);
    const lead = knee[step]! * (drive ? 1 : -0.6);
    return {
      ...l,
      hip: sum(l.hip, 0, bounce),
      knee: sum(l.knee, lead * (view === 'back' ? 0.2 : 0.5), bounce * 0.5 - lead),
      ankle: sum(l.ankle, 0, -lift),
      // A low heel needs a flatter shoe to clear the floor in flight.
      angle: l.angle + (drive ? 0 : 5.5 * lift),
    };
  }

  function arm(a: Arm, step: number): Arm {
    const swing = Math.cos(step * Math.PI / 6);
    const shoulder = sum(a.shoulder, lean + (drive ? 3 : -2) * swing, collar);
    // Rotate only in profile. From the front and back the elbow stays
    // tucked against the ribs, with the hand following the shoulder.
    const x = a.elbow[0] - a.shoulder[0];
    const y = a.elbow[1] - a.shoulder[1];
    let elbow = sum(shoulder, x, y);
    if (view === 'side') {
      // Accentuate the ends of the pump. Limit backswing so the elbow
      // still points down on the leanest build.
      const turn = (drive ? 13 * Math.abs(swing) : -23) * swing * radians;
      const angle = Math.max(-72 * radians, Math.atan2(x, y) + turn);
      const upper = Math.hypot(x, y);
      elbow = sum(shoulder, upper * Math.sin(angle), upper * Math.cos(angle));
    }
    const dx = a.wrist[0] - a.elbow[0];
    const dy = a.wrist[1] - a.elbow[1];
    // Keep the easy runner's hands down by the waist. Pump nearer the
    // chest on the drive, stopping below the chin on every build.
    const length = Math.hypot(dx, dy);
    const pump = drive ? dy - 3 * Math.max(0, swing) : 0.35 * length + 0.25 * dy;
    const down = Math.max(shoulder[1] + 6 - elbow[1], -0.8 * length, pump);
    const across = (dx < 0 ? -1 : 1) * Math.sqrt(Math.max(0, length * length - down * down));
    const wrist = sum(elbow, across, down);
    const aim = a.aim + (Math.atan2(down, across) - Math.atan2(dy, dx)) / radians;
    return { ...a, shoulder, elbow, wrist, aim };
  }

  const opposite = (phase + 6) % 12;
  return {
    ...base,
    hip: sum(base.hip, 0, bounce),
    neck: sum(base.neck, lean, collar),
    near: leg(base.near, phase),
    far: leg(base.far, opposite),
    nearArm: arm(base.nearArm, opposite),
    farArm: arm(base.farArm, phase),
  };
}
