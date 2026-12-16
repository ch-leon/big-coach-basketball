import { ruckPoseAt, readyPoseAt } from '../../../art/match/ruck';
import { CENTRE, FOOT, PAINT_FOOT } from '../../../art/prototype/player';
import type { PlayerPicture } from '../../../match/view/playerPicture';
import { profileTuck } from './plant';
import { stance, type CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';

/** The game ruck art is painted at 35. The chibi player's planted boot is at 37. */
function point([x, y]: readonly [number, number]): P {
  return [4 * x, 4 * (y + FOOT - PAINT_FOOT)];
}

/** Keep the contact stance broad while hands and the ball stay on their authored line. */
function stancePoint([x, y]: readonly [number, number]): P {
  return [4 * (CENTRE + (x - CENTRE) * 1.5), 4 * (y + FOOT - PAINT_FOOT)];
}

function elbow(shoulder: P, wrist: P, side: -1 | 1): P {
  const dx = wrist[0] - shoulder[0]; const dy = wrist[1] - shoulder[1];
  const length = Math.max(1, Math.hypot(dx, dy));
  return [
    (shoulder[0] + wrist[0]) / 2 - (dy / length) * 8 * side,
    (shoulder[1] + wrist[1]) / 2 + (dx / length) * 8 * side,
  ];
}

function readyLeg(hip: P, standingAnkle: P, brace: number, side: -1 | 1, profile = false): CarryPose['near'] {
  // Set the feet just wider than the standing footprint. Flex each knee
  // over its toes and leave room for the sock below it in the lowest beat.
  const joint = sum(hip, side * 9, 1);
  const x = standingAnkle[0] + side * (profile ? 7 : 3);
  const y = 4 * FOOT - 11;
  return {
    hip: joint,
    knee: [x + (profile ? 6 : side * 2) + brace * .25, joint[1] + (y - joint[1]) * .4],
    ankle: [x, y],
    angle: 0,
    left: side === -1 && !profile,
  };
}

// [ankle x/y, knee x/y, toe angle]. The support boot stays on its original mark.
const rake = [
  [120, 137, 109, 118, 0], [122, 135, 111, 118, -6], [119, 124, 111, 114, -16],
  [108, 120, 104, 111, -10], [100, 120, 100, 108, -6], [91, 120, 99, 105, 0],
] as const;

/** Sample the same six-beat game timeline used by the shared match artwork. */
export function ruckPose(a: ChibiLook, p: PlayerPicture): CarryPose | undefined {
  if (p.action !== 'ptb' && p.action !== 'dummyHalf' && p.action !== 'ready') return;

  const sample = p.action === 'ready' ? readyPoseAt(p.frame) : ruckPoseAt(p.action, p.frame);
  const source = sample.pose;
  const gathering = p.action === 'dummyHalf', ready = p.action === 'ready';
  const end = stance(a, false, p.facing);
  if (p.facing === 'side') profileTuck(end);
  const rise = gathering ? [0, .08, .27, .53, .82, 1][p.frame] ?? 0 : 0;
  const blend = (start: P, to: P): P => [
    start[0] + rise * (to[0] - start[0]), start[1] + rise * (to[1] - start[1]),
  ];
  // Transfer weight between the planted boots, then rise as the ball clears.
  const readyRise = ready && p.frame >= 2;
  const brace = ready ? (p.frame < 1 ? -4 : readyRise ? 2 : 4) : 0;
  const sink = ready && !readyRise ? 3 : 0;
  const hip = ready ? sum(end.hip, brace, readyRise ? 8 : p.frame < 1 ? 14 : 12)
    : blend(sum(point(source.hip), 0, -6 - 2 * a.stature), end.hip);
  // Fold at the hips over the mark, then straighten as the heel sweeps back.
  // The receiver stays lower than the markers until the ball reaches his hands.
  const reach = ready ? 0 : gathering ? 8 * (1 - rise) : [3, 8, 12, 9, 4, 0][p.frame] ?? 0;
  const shoulder = sum(stancePoint(source.shoulder), reach + brace, -5 - 2 * a.stature + reach * .45 + sink);
  const neck = blend(sum(shoulder, 0, -8), end.neck);
  const carryShoulder = sum(neck, -16, 10);
  const freeShoulder = sum(neck, 16, 10);
  // The unchanged loose sprite starts at the outgoing four-pixel hand offset.
  // It reaches the receiver's feet, including when he is facing away.
  const heel = (sample.ball[0] - 15) * .5;
  const centre: P = gathering ? blend([4 * CENTRE, 4 * FOOT - 8], end.centre)
    : ready ? point(sample.near)
    : point([CENTRE + 4 + heel, sample.ball[1] + 3]);
  // Pull the hands apart before the studs make contact. At dummy half
  // both palms cup the ball, then the outside elbow clears the rising knee.
  const clear = p.action === 'ptb' ? p.frame - 3 : -1;
  const nearWrist = ready ? sum(point(sample.near), -11 + brace, readyRise ? 6 : 3)
    : clear >= 0 ? sum(neck, -6 - 4 * clear, 23 + 2 * clear) : sum(centre, -13, 5);
  const farWrist = ready ? sum(point(sample.far), (p.facing === 'side' ? 21 : 7) + brace, readyRise ? 2 : -8)
    : clear >= 0 ? sum(neck, 32, 18 + 5 * clear)
    : gathering ? sum(centre, 14, 0) : sum(centre, 12, -4);
  const q: CarryPose = {
    hip,
    neck,
    centre,
    near: ready ? readyLeg(hip, end.far.ankle, brace, 1) : {
      hip: sum(hip, 9, 1),
      knee: sum(stancePoint(source.knee), 1, -8 - a.stature),
      ankle: [stancePoint(source.foot)[0], 4 * FOOT - 11],
      angle: 0,
    },
    far: ready ? readyLeg(hip, end.near.ankle, brace, -1, p.facing === 'side') : {
      hip: sum(hip, -9, 1),
      knee: sum(stancePoint(source.farKnee), -3, -8 - a.stature),
      ankle: [stancePoint(source.farFoot)[0], 4 * FOOT - 11],
      angle: 0,
    },
    carry: {
      shoulder: carryShoulder,
      elbow: elbow(carryShoulder, nearWrist, 1),
      wrist: nearWrist,
    },
    free: {
      shoulder: freeShoulder,
      elbow: elbow(freeShoulder, farWrist, -1),
      wrist: farWrist,
    },
    nearHand: 'palm',
    farHand: 'palm',
    nearAngle: ready ? -26 : clear >= 0 ? 35 + clear * 12 : -4,
    freeAngle: ready ? -55 : clear >= 0 ? 24 + clear * 17 : 166,
    ballAngle: gathering ? -14 - rise * 29 : [-43, -31, -12, -4, 3, 11][p.frame] ?? -43,
  };

  // Tilt the gaze into the pickup without rotating the shirt number or moving the grip.
  if (reach) {
    q.face = sum(neck, (p.facing === 'side' ? 7 : p.facing === 'back' ? 2 : 4) + reach * .5, -22);
    q.headAngle = reach * 1.6;
  }
  if (gathering) {
    q.carry.elbow = blend(sum(q.carry.elbow, -4, 0), end.carry.elbow);
  }
  if (p.action === 'ptb') {
    // Ankle, knee and toe pitch in the 4× drawing. Plant outside the ball as
    // it comes down. The sole meets the top panel only after the hands lift.
    const [x, y, kx, ky, pitch] = rake[p.frame] ?? rake[0];
    q.near.ankle = [x, y];
    q.near.knee = [kx, ky - a.stature];
    q.near.angle = pitch;
  }
  return q;
}
