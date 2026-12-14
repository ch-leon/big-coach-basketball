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
  const hip = blend(sum(point(source.hip), 0, -6 - 2 * a.stature), end.hip);
  const shoulder = sum(stancePoint(source.shoulder), 0, -5 - 2 * a.stature);
  const neck = blend(sum(shoulder, 0, -8), end.neck);
  const carryShoulder = sum(neck, -16, 10);
  const freeShoulder = sum(neck, 16, 10);
  // The unchanged loose sprite starts at the outgoing four-pixel hand offset.
  // It reaches the receiver's feet, including when he is facing away.
  const heel = (sample.ball[0] - 15) * .5;
  const centre: P = gathering ? blend([4 * CENTRE, 4 * FOOT - 8], end.centre)
    : ready ? point(sample.near)
    : point([CENTRE + 4 + heel, sample.ball[1] + 3]);
  const release = !gathering && (ready || p.frame >= 3);
  const nearWrist = release ? sum(point(sample.near), -13, -4) : sum(centre, -13, 5);
  const farWrist = release ? sum(point(sample.far), 8, -4) : sum(centre, 12, -4);
  const q: CarryPose = {
    hip,
    neck,
    centre,
    near: {
      hip: sum(hip, 9, 1),
      knee: sum(stancePoint(source.knee), 1, -8 - a.stature),
      ankle: [stancePoint(source.foot)[0], 4 * FOOT - 11],
      angle: 0,
    },
    far: {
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
    nearAngle: release ? -18 : -4,
    freeAngle: release ? -35 : 166,
    ballAngle: p.action === 'ptb' && p.frame >= 3 ? -12 : -43,
  };

  // The heel follows the source foot back as it rakes the grounded ball.
  if (p.action === 'ptb' && p.frame >= 3) q.near.angle = -18;
  if (p.action === 'ptb') {
    q.near.ankle[0] = centre[0] + 4;
    q.near.ankle[1] -= [0, 3, 10, 12, 11, 8][p.frame] ?? 0;
  }
  return q;
}
