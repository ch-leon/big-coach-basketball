import { highBallAnchor } from '../../../art/match/moments';
import { CENTRE, FOOT } from '../../../art/prototype/player';
import { BOMB_PLANT_TICKS, type PlayerSnap, type Snapshot } from '../../../match/core/snapshot';
import { clamp, type Vec } from '../../../match/core/vec';
import { screenPlayerFacing } from '../../../match/view/screenFacing';
import { stance, type CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import type { PitchPicture } from './pose';

/** Clear the larger face with the last free samples. Ease towards the hands a
 * fraction sooner and approach from above, even when the projected kick would
 * undershoot them. At most a ball radius, never on the plant, take or bounce. */
export function approachKick(point: Vec, above: Vec, progress: number): Vec {
  if (progress <= 0 || progress >= 1) return point;
  return {
    x: point.x + clamp((above.x - point.x) * progress * (2 - progress), -4, 4),
    y: point.y + clamp(above.y - point.y, -4, 0) * progress * (2 - progress),
  };
}

/** Only the flight's named fielder anticipates a kick. A contest is known at the plant,
 * its winner only when possession actually changes. Neither relies on a previous draw. */
export function watchKick(p: PitchPicture, player: PlayerSnap, s: Snapshot, dir: number): PitchPicture {
  if (p.action === 'highReach' || p.action === 'airCatch') {
    const cue = s.highCatch ?? s.bombContest;
    if (cue?.players.length !== 2 || p.frame === 5) return p;
    const i = cue.players.findIndex(c => c.side === player.side && c.slot === player.slot && c.who === p.who);
    return i < 0 ? p : { ...p, jump: i === 0 ? 'chase' : 'receive' };
  }
  const f = s.ball.flight;
  if (f?.via !== 'kick' || f.grubber || s.phase?.kind !== 'play' || s.ball.holder ||
    f.receiver?.who !== p.who || f.receiver.side !== player.side || f.receiver.slot !== player.slot ||
    p.possession || player.binned || (p.action !== 'run' && p.action !== 'idle' && p.action !== 'blowing')) return p;
  const left = f.arrivesTick - s.tick;
  const distance = Math.hypot(player.x - f.to.x, player.y - f.to.y);
  if (left <= BOMB_PLANT_TICKS || left > 12 || distance > 4 || s.ball.lift < 2) return p;
  // Keep a returning runner's legs driving in his real direction until he plants.
  const heading = { headX: f.from.x - f.to.x, headY: f.from.y - f.to.y };
  const facing = p.action === 'run' ? p : screenPlayerFacing(heading, heading, dir);
  return { ...p, facing: facing.facing, left: facing.left, lookUp: left > 7 ? 2 : 1,
    ...(p.action === 'blowing' ? { action: 'idle', frame: 0 } as const : {}) };
}

function between(a: P, b: P, part: number): P {
  return sum(a, (b[0] - a[0]) * part, (b[1] - a[1]) * part);
}

// The shared match anchor is fixed beside the face. The shorter player has a higher
// chest. Cup the underside of the oval, then move it inwards while the knees absorb
// the landing. The final offset is relative to the actual travelling arm.
const approach = [
  // horizontal reach, height below take, load in knees, head angle
  [16, 40, 9, -14], [31, 24, 5, -16], [41, 9, 1, -14], [46, 0, -2, -10],
] as const;
const gather = [
  [46, 0, -2, -10], [39, 7, 1, -5], [26, 15, 5, 0], [11, 23, 8, 4], [0, 29, 4, 2],
] as const;

/** Four empty beats and five beats into travel. Lift and shadow stay with LiveView.
 * The final reach and first touch have identical joints, with or without the ball. */
export function aerialPose(a: ChibiLook, p: PitchPicture, travel?: CarryPose): CarryPose {
  const taking = p.action === 'airCatch';
  const age = taking ? p.frame : 0;
  const frame = Math.min(p.frame, taking ? 4 : 3);
  const [extend, down, dip, tilt] = (taking ? gather : approach)[frame]!;
  const q: CarryPose = stance(a, false, p.facing);
  const lift = p.jump ? (taking ? [1, .8, .45, 0, 0] : [0, .18, .6, 1])[frame]! : 0;
  const anchor = highBallAnchor(a);
  const target: P = [4 * (CENTRE + anchor.x) + extend - 46, 4 * (FOOT + anchor.y) + down];
  // A back-facing return can turn either way on its first step. Hold nearer
  // the middle of the shirt until the new shoulder is established.
  q.centre = travel ? between(target, travel.centre, p.facing === 'back' ? .22 : .43) : target;
  q.hip[1] += dip;
  const leanBack = taking ? (age ? 0 : 3) : [5, 10, 8, 3][frame]!;
  q.neck = sum(q.hip, 3 + dip * .36 - leanBack, -39);
  q.face = sum(q.neck, 3 + tilt * .35, -22);
  q.face[1] = Math.max(34, q.face[1]);
  // Twist the shoulder into the catch. The shirt number is painted on the
  // turning jersey before the arms and oval cross it.
  q.tilt = taking ? [-4, -3, 2, 4, 5][frame]! : [-2, -5, -5, -4][frame]!;
  q.headAngle = tilt;
  for (const leg of [q.near, q.far]) {
    const forward = (leg === q.far) === (p.jump !== 'chase');
    leg.hip[1] += dip;
    leg.knee = sum(leg.knee, dip * .65 + (forward ? 9 : -3) * lift, dip * .5 - (forward ? 18 : 3) * lift);
    leg.ankle = sum(leg.ankle, (forward ? 1 : -6) * lift, -(forward ? 22 : 4) * lift);
    leg.angle = (forward ? 24 : 14) * lift;
    if (travel) {
      const end = leg === q.near ? travel.near : travel.far;
      leg.knee = between(leg.knee, end.knee, .55);
      leg.ankle = between(leg.ankle, end.ankle, .55);
      leg.angle = end.angle * .55;
    }
  }

  const miss = !p.possession && age > 0;
  const spread = miss ? Math.min(age * 7, 18) : 0;
  const reach = clamp((q.centre[0] - q.neck[0]) / 46, 0, 1);
  const arm = (near: boolean) => {
    const shoulder = sum(q.neck, near ? -17 + reach * 22 : 17, 9);
    const wrist = sum(q.centre, near ? -13 - spread : 13 + spread, (near ? 9 : 3) + (miss ? age * 3 : 0));
    const elbow = sum(between(shoulder, wrist, .5), near ? -5 : 6, 11 - 3 * reach);
    return { shoulder, wrist, elbow };
  };
  q.carry = arm(true);
  q.free = arm(false);
  q.nearHand = q.farHand = 'palm';
  q.nearAngle = miss ? 58 : -8;
  q.freeAngle = miss ? -20 : -100;
  q.ballAngle = -12 - age * 6;
  return q;
}
