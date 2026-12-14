import type { PlayerSnap, Snapshot } from '../../../match/core/snapshot';
import { STRIDE_METRES } from '../../../match/view/playerPicture';
import { stance, type CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import { CENTRE } from '../../../art/prototype/player';
import { MID_X } from '../../../match/core/field';
import type { PitchPicture } from './pose';
import type { Sight } from './sight';

interface Sideline extends Sight {
  visible: boolean;
  setDepth(z: number): unknown;
}

/** A foreground flag or touch judge can cover the entire grounding. Sort
 * those immediately behind the scorer for this draw only. Restore before
 * the next draw, seek, renderer switch or fallback to ordinary players. */
export class CornerView {
  private readonly changed = new Map<Sideline, number>();

  show(scorer: Sight, sideline: readonly Sideline[]) {
    for (const item of sideline) {
      if (!item.visible || item.depth <= scorer.depth || Math.abs(item.x - scorer.x) > 32 ||
          item.y - scorer.y > 38) continue;
      this.changed.set(item, item.depth);
      item.setDepth(scorer.depth - .01);
    }
  }

  restore() {
    if (!this.changed.size) return;
    for (const [item, depth] of this.changed) item.setDepth(depth);
    this.changed.clear();
  }
}

/** Only the awarded scorer gets this sequence. A held-up carrier or a dive
 * in open play keeps the action supplied by the game. No looking ahead. */
export function finishPicture(p: PitchPicture, player: PlayerSnap, s: Snapshot, screenDir = 1): PitchPicture {
  if (player.tryTick === undefined || s.phase?.kind !== 'try' || !p.possession) return p;
  const age = s.tick - player.tryTick;
  if (age < 0 || s.ball.holder?.side !== player.side || s.ball.holder.slot !== player.slot) return p;
  // A chip regathered in goal can leave the catcher looking across
  // the field. His slide follows the try line he has actually crossed.
  const left = (player.x < MID_X ? -1 : 1) * screenDir < 0;
  if (age < 20 && (p.action === 'dive' || p.action === 'tryRise')) {
    if (age > 2) return { ...p, left, scoreAge: age };
    // A cold seek has the runner's final distance and the recorded take.
    // Start in that grip, even when there was no stride between the two.
    const beat = player.odometer === undefined ? -1 : Math.floor((player.odometer / STRIDE_METRES + player.slot * .37) * 12) % 12;
    const since = player.caughtTick === undefined ? Infinity : player.tryTick - player.caughtTick;
    const high = since >= 0 && since <= 5 && player.aerialCatchTick === player.caughtTick;
    const taking = since >= 0 && since <= 3;
    const frame = Math.max(0, since - 1);
    return { ...p, left: age === 0 ? p.left : left, scoreAge: age, scoreEntry: {
      beat, action: high ? 'airCatch' : taking ? 'catch' : 'carry',
      frame: high ? frame : taking ? Math.floor(frame * 5 / 3) : 0,
      turn: age > 0 && left !== p.left,
    } };
  }
  if (age >= 20 && (p.action === 'point' || p.action === 'celebrate' || p.action === 'fistPump' || p.action === 'kneeSlide')) {
    return { ...p, left, scoreAge: 20 };
  }
  return p;
}

const between = (a: P, b: P, t: number): P => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
const line = (a: P, b: P, bend: number): CarryPose['carry'] => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const dist = Math.max(1, Math.hypot(dx, dy));
  const offset = bend * Math.max(0, 1 - dist / 48) / dist;
  return { shoulder: a, elbow: sum(between(a, b, .5), -dy * offset, dx * offset), wrist: b };
};

/** Four-times artwork coordinates. The palm stays on top of the ball during
 * the reach. The other palm takes the weight as the knee comes underneath.
 * The long axis of the oval rolls flat before the turf contact at y = 148. */
const reach: readonly P[] = [
  [0, 0], [65, 93], [79, 97], [94, 105], [111, 117], [126, 131],
  [135, 137], [136, 137], [136, 137], [136, 137],
  [136, 137], [134, 137], [130, 136], [121, 133], [110, 127],
  [99, 119], [89, 110],
];

/** The game supplies the knee and boot poses, including the actual slide.
 * Match both seams exactly. The scorer is still down on the first rise
 * tick and has already tucked the oval at the first celebration tick. */
export function finishPose(a: ChibiLook, p: PitchPicture, q: CarryPose, entry?: CarryPose): CarryPose {
  const age = p.scoreAge!;
  const upright = stance(a, false, p.facing);
  if (age >= 19) return age === 19 || p.frame === 0 ? upright : celebrate(upright, p);
  if (age === 0) return entry ?? upright;
  const start = entry ?? upright;
  if (entry && p.scoreEntry?.turn) start.centre[0] = 8 * CENTRE - start.centre[0];
  const onFeet = age >= 17;
  const catchEntry = entry && p.scoreEntry?.action !== 'carry';
  q.centre = catchEntry ? between(start.centre, reach[3]!, age / 3)
    : age === 1 ? between(start.centre, reach[2]!, .48)
    : onFeet ? between(reach[16]!, upright.centre, (age - 16) / 3) : [...reach[age]!];
  const push = age < 6 ? age / 6 : age <= 11 ? 1 : (19 - age) / 8;
  const top = 1 - push;
  const shoulder = sum(q.neck, -18 + 24 * push, 9 + 6 * push);
  const wrist = sum(q.centre, -9 - 2 * push, 8 - 16 * push);
  q.carry = line(shoulder, wrist, 19);
  q.nearHand = 'palm';
  q.nearAngle = -6;
  q.ballAngle = -43 + 37 * push;
  if (catchEntry) {
    const angle = (entry.ballAngle ?? -43) * (p.scoreEntry?.turn ? -1 : 1);
    q.ballAngle = angle + (-24 - angle) * age / 3;
  }
  const support = sum(q.neck, 18 - 25 * push, 9 - 5 * push);
  const brace = between(sum(support, 9, 30), [93, 138], push);
  q.free = line(support, brace, 15);
  q.freeAngle = 8 + 150 * top;
  q.farHand = push >= .5 ? 'palm' : 'fist';

  if (age < 3 || onFeet) {
    const target = age < 3 ? start : upright;
    const weight = age === 1 || age === 18 ? .67 : .33;
    for (const side of ['near', 'far'] as const) {
      const to = target[side], leg = q[side];
      leg.hip = between(leg.hip, to.hip, weight);
      leg.knee = between(leg.knee, to.knee, weight);
      leg.ankle = between(leg.ankle, to.ankle, weight);
      leg.angle += (to.angle - leg.angle) * weight;
    }
    q.hip = between(q.hip, target.hip, weight);
    q.neck = between(q.neck, target.neck, weight);
    if (q.face) q.face = between(q.face, sum(target.neck, p.facing === 'back' ? 2 : 4, -22), weight);
    q.carry.shoulder = between(q.carry.shoulder, target.carry.shoulder, weight);
    q.free.shoulder = between(q.free.shoulder, target.free.shoulder, weight);
    q.free.wrist = between(q.free.wrist, target.free.wrist, weight);
    q.free.elbow = between(q.free.elbow, target.free.elbow, weight);
  }
  return q;
}

/** Keep the hand on the oval. Use the other arm to show the chosen reaction. */
function celebrate(q: CarryPose, p: PitchPicture) {
  const frame = p.frame;
  const slide = p.action === 'kneeSlide';
  const point = p.action === 'point';
  const up = [0, .4, .84, 1, .78, .28][frame] ?? 0;
  if (slide) {
    const down = [0, .25, .78, 1, 1, 1][frame] ?? 1;
    for (const joint of [q.hip, q.neck, q.centre, q.carry.shoulder, q.carry.elbow, q.carry.wrist, q.free.shoulder]) {
      joint[1] += 24 * down;
      joint[0] -= 4 * down;
    }
    for (const [i, leg] of [q.near, q.far].entries()) {
      leg.hip[1] += 24 * down;
      leg.hip[0] -= 4 * down;
      leg.knee = between(leg.knee, [77 + 21 * i, 139], down);
      leg.ankle = between(leg.ankle, [43 + 22 * i, 135], down);
      leg.angle = 52 * down;
    }
    q.headLift = -4 * down;
  }
  const arm = q.free;
  const lift = slide ? Math.max(up, frame >= 3 ? .93 : 0) : up;
  const aim: P = point ? [42, -11] : p.action === 'fistPump' ? [16, -37] : [29, -31];
  const wrist = sum(arm.shoulder, 10 + (aim[0] - 10) * lift, 29 + (aim[1] - 29) * lift);
  q.free = line(arm.shoulder, wrist, -23);
  q.farHand = point && frame >= 2 && frame <= 4 ? 'point' : p.action === 'celebrate' ? 'palm' : 'fist';
  q.freeAngle = point ? 140 - 65 * lift : (p.action === 'celebrate' ? 110 - 155 * lift : 168 - 148 * lift);
  return q;
}
