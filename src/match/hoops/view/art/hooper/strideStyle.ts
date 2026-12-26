import { sum, type P } from '../../../../../labs/art/chibi/ink';
import type { View } from './picture';
import type { Arm, Pose } from './poses';

export type StrideStyle = 'standard' | 'glide' | 'drive';

// Relative to the shared stride in labs/art/chibi/stride.ts. Sink into the
// plant, rise off the toe. The heel only changes height in free flight.
const dip = [0, 2, 2, 0, -2, -2];
const recovery = [0, 0, 0, 0, 2, 4, 5, 5, 4, 3, 1, 0];

/** Change the effort of an off-ball run on the original twelve beats. */
export function stridePose(base: Pose, style: StrideStyle | undefined, view: View, beat: number): Pose {
  if (!style || style === 'standard') return base;
  const phase = ((beat % 12) + 12) % 12;
  const drive = style === 'drive';
  const effort = drive ? 1 : -1;
  const bounce = dip[phase % 6]! * effort;
  const lean = (drive ? 6 : -7) * (view === 'back' ? 0.6 : 1);

  function leg(l: Pose['near'], step: number): Pose['near'] {
    const lift = recovery[step]! * effort;
    return {
      ...l,
      hip: sum(l.hip, 0, bounce),
      knee: sum(l.knee, lift * 0.5, (bounce - lift) * 0.5),
      ankle: sum(l.ankle, 0, -lift),
    };
  }

  function arm(a: Arm, step: number): Arm {
    const swing = Math.cos(step * Math.PI / 6);
    const shoulder = sum(a.shoulder, lean + 2 * effort * swing, bounce);
    // Rotate the upper arm in profile. In the foreshortened views keep
    // the original tuck and let the shoulder carry the hand forward.
    const turn = view === 'side' ? (drive ? 9 : -17) * swing * Math.PI / 180 : 0;
    const x = a.elbow[0] - a.shoulder[0];
    const y = a.elbow[1] - a.shoulder[1];
    const elbow = sum(shoulder, x * Math.cos(turn) + y * Math.sin(turn), y * Math.cos(turn) - x * Math.sin(turn));
    const dx = a.wrist[0] - a.elbow[0];
    const dy = a.wrist[1] - a.elbow[1];
    // At the top of a high pump, open the elbow just enough to clear
    // the chin without changing the length of the forearm.
    const down = Math.max(dy, shoulder[1] + 6 - elbow[1]);
    let wrist: P = sum(elbow, dx, dy);
    let aim = a.aim;
    if (down > dy) {
      const across = Math.sign(dx) * Math.sqrt(dx * dx + dy * dy - down * down);
      wrist = sum(elbow, across, down);
      aim += (Math.atan2(down, across) - Math.atan2(dy, dx)) * 180 / Math.PI;
    }
    return { ...a, shoulder, elbow, wrist, aim };
  }

  const opposite = (phase + 6) % 12;
  return {
    ...base,
    hip: sum(base.hip, 0, bounce),
    neck: sum(base.neck, lean, bounce),
    near: leg(base.near, phase),
    far: leg(base.far, opposite),
    nearArm: arm(base.nearArm, opposite),
    farArm: arm(base.farArm, phase),
  };
}
