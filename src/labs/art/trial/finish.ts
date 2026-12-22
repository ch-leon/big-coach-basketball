import type { PlayerSnap, Snapshot } from '../../../match/core/snapshot';
import { STRIDE_METRES } from '../../../match/view/playerPicture';
import { stance, type CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import { CENTRE } from '../../../art/prototype/player';
import { MID_X } from '../../../match/core/field';
import type { PitchPicture } from './pose';
import type { Sight } from './sight';
import { tryDivePose, tryDiveLift } from './tryDive';
export { TRY_LANDING, tryDiveTravel } from './tryDive';

const CHEER_START = 20;
const CHEER_END = 29;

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
export function finishPicture(
  p: PitchPicture, player: PlayerSnap, s: Snapshot, screenDir = 1, reduced = false, visualTime = s.tick,
): PitchPicture {
  if (player.tryTick === undefined || s.phase?.kind !== 'try' || !p.possession) return p;
  const age = s.tick - player.tryTick;
  if (age < 0 || s.ball.holder?.side !== player.side || s.ball.holder.slot !== player.slot) return p;
  // A chip regathered in goal can leave the catcher looking across
  // the field. His slide follows the try line he has actually crossed.
  const left = (player.x < MID_X ? -1 : 1) * screenDir < 0;
  const reducedDive = reduced ? { reducedDive: true as const } : undefined;
  if (age < CHEER_START && (p.action === 'dive' || p.action === 'tryRise')) {
    // Half ticks make the launch legible between snapshots and bound texture reuse.
    const sample = Math.floor((visualTime - player.tryTick) * 2) / 2;
    const scoreAge = reduced ? age : Math.max(0, age - 1, Math.min(age, sample));
    if (scoreAge >= (reduced ? 3 : 2)) return { ...p, ...reducedDive, left, scoreAge, lift: reduced ? 0 : tryDiveLift(scoreAge) };
    // A cold seek has the runner's final distance and the recorded take.
    // Start in that grip, even when there was no stride between the two.
    const beat = player.odometer === undefined ? -1 : Math.floor((player.odometer / STRIDE_METRES + player.slot * .37) * 12) % 12;
    const since = player.caughtTick === undefined ? Infinity : player.tryTick - player.caughtTick;
    const high = since >= 0 && since <= 5 && player.aerialCatchTick === player.caughtTick;
    const taking = since >= 0 && since <= 3;
    const frame = Math.max(0, since - 1);
    return { ...p, ...reducedDive, left: scoreAge === 0 ? p.left : left, scoreAge, scoreEntry: {
      beat, action: high ? 'airCatch' : taking ? 'catch' : 'carry',
      frame: high ? frame : taking ? Math.floor(frame * 5 / 3) : 0,
      turn: scoreAge > 0 && left !== p.left,
    } };
  }
  if (age >= CHEER_START && isCheer(p.action)) {
    // Half ticks here too: the reaction plays slowed down, close in (#1568).
    const sample = reduced ? age : Math.max(CHEER_START, Math.min(age, Math.floor((visualTime - player.tryTick) * 2) / 2));
    return { ...p, ...reducedDive, left, scoreAge: Math.min(sample, CHEER_START + CHEER_END), lift: 0 };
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

/** Keep the recorded handoff into the existing celebrations. Reduced motion
 * uses the original compact grounding and rise over the simulation pose. */
export function finishPose(a: ChibiLook, p: PitchPicture, q: CarryPose, entry?: CarryPose): CarryPose {
  const age = p.scoreAge!;
  const upright = stance(a, false, p.facing);
  if (age >= 19) return age > CHEER_START ? celebrate(upright, p, age - CHEER_START) : upright;
  if (!p.reducedDive) return tryDivePose(age, upright, p.facing === 'back', entry, p.scoreEntry?.turn);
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

type Cheer = 'fistPump' | 'celebrate' | 'point' | 'kneeSlide';

/** Arm joints are offsets from the free shoulder. Body shifts are relative to the standing carry. */
interface CheerBeat {
  tick: number;
  elbow: P;
  wrist: P;
  angle: number;
  body?: P;
  lean?: number;
}

const rest = { elbow: [7, 18], wrist: [9, 32], angle: 176 } satisfies Omit<CheerBeat, 'tick'>;
const posedCheer = {
  fistPump: [
    { tick: 0, ...rest },
    { tick: 3, elbow: [24, 13], wrist: [29, -8], angle: 12, body: [-3, 7], lean: -3 },
    { tick: 6, elbow: [29, -22], wrist: [33, -40], angle: 8, body: [2, -3], lean: 2 },
    { tick: 9, elbow: [28, 10], wrist: [24, -9], angle: -15, body: [-2, 6], lean: -4 },
    { tick: 12, elbow: [29, -17], wrist: [35, -39], angle: 12, body: [2, -1], lean: 2 },
    { tick: 16, elbow: [25, 11], wrist: [23, -4], angle: -8, body: [-1, 5], lean: -3 },
    { tick: 23, elbow: [17, 15], wrist: [22, 11], angle: 94, body: [0, 2] },
    { tick: CHEER_END, ...rest },
  ],
  celebrate: [
    { tick: 0, ...rest },
    { tick: 3, elbow: [19, 15], wrist: [35, 17], angle: -14, body: [0, 8], lean: -3 },
    { tick: 6, elbow: [23, -14], wrist: [40, -29], angle: -68, body: [0, -11], lean: -3 },
    { tick: 9, elbow: [18, -23], wrist: [32, -24], angle: -96, body: [2, -16], lean: -3 },
    { tick: 13, elbow: [23, -16], wrist: [39, -33], angle: -67, body: [2, 7], lean: -2 },
    { tick: 18, elbow: [18, -20], wrist: [31, -38], angle: -93, body: [1, 0], lean: -2 },
    { tick: 24, elbow: [24, 3], wrist: [40, -13], angle: -27, lean: -2 },
    { tick: CHEER_END, ...rest },
  ],
  point: [
    { tick: 0, ...rest },
    { tick: 3, elbow: [17, 8], wrist: [16, -13], angle: 20, body: [-3, 4], lean: -3 },
    { tick: 7, elbow: [22, -1], wrist: [38, -8], angle: 76, body: [3, 0], lean: 1 },
    { tick: 11, elbow: [22, 1], wrist: [39, -3], angle: 86, body: [3, 2], lean: 1 },
    { tick: 17, elbow: [22, -1], wrist: [38, -9], angle: 73, body: [2, 0], lean: 1 },
    { tick: 22, elbow: [19, 8], wrist: [31, 5], angle: 90, body: [2, 1], lean: 2 },
    { tick: CHEER_END, ...rest },
  ],
  kneeSlide: [
    { tick: 0, ...rest },
    { tick: 3, elbow: [14, 6], wrist: [27, -8], angle: 46, body: [-5, 8], lean: -5 },
    { tick: 8, elbow: [24, -15], wrist: [38, -32], angle: 34, body: [1, 24], lean: -9 },
    { tick: 15, elbow: [24, -22], wrist: [37, -41], angle: 23, body: [12, 24], lean: -9 },
    { tick: 20, elbow: [23, -13], wrist: [36, -32], angle: 34, body: [13, 24], lean: -7 },
    { tick: 24, elbow: [25, 9], wrist: [40, 16], angle: 107, body: [8, 14], lean: 5 },
    { tick: CHEER_END, ...rest },
  ],
} satisfies Record<Cheer, readonly CheerBeat[]>;

export function isCheer(action: PitchPicture['action']): action is Cheer {
  return Object.prototype.hasOwnProperty.call(posedCheer, action);
}

/** The scorer keeps the oval tucked throughout. Lean through the spine so that
 * the carrying arm can brace the ball and the number stays upright. */
function celebrate(q: CarryPose, p: PitchPicture, age: number): CarryPose {
  if (!isCheer(p.action) || age >= CHEER_END) return q;
  const beats: readonly CheerBeat[] = posedCheer[p.action];
  const next = beats.findIndex(beat => beat.tick > age);
  const a = beats[next - 1]!, b = beats[next]!;
  const t = (age - a.tick) / (b.tick - a.tick);
  const [dx, dy] = between(a.body ?? [0, 0], b.body ?? [0, 0], t);
  const lean = (a.lean ?? 0) * (1 - t) + (b.lean ?? 0) * t;
  const slide = p.action === 'kneeSlide';
  const jump = p.action === 'celebrate' ? Math.min(0, dy) : 0;
  const drop = slide ? dy / 24 : 0;

  for (const joint of [q.hip, q.centre, q.carry.elbow, q.carry.wrist]) {
    joint[0] += dx;
    joint[1] += dy;
  }
  for (const joint of [q.neck, q.carry.shoulder, q.free.shoulder]) {
    joint[0] += dx + lean;
    joint[1] += dy;
  }

  for (const [i, leg] of [q.near, q.far].entries()) {
    leg.hip = sum(leg.hip, dx, dy);
    if (slide) {
      leg.knee = between(leg.knee, [77 + 21 * i + dx * .75, 139], drop);
      leg.ankle = between(leg.ankle, [43 + 22 * i + dx * .55, 122 + 3 * i], drop);
      leg.angle = (i === 0 ? 48 : 57) * drop;
    } else {
      const tuck = jump * (i === 0 ? 1 : .62);
      leg.knee = sum(leg.knee, dx * .6 - tuck * .4, dy * .55 + tuck * .55);
      leg.ankle = sum(leg.ankle, tuck * .5, tuck * 1.35);
      leg.angle = -tuck * 1.5;
    }
  }

  const arm = q.free;
  const [elbowX, elbowY] = between(a.elbow, b.elbow, t);
  const [wristX, wristY] = between(a.wrist, b.wrist, t);
  arm.elbow = sum(arm.shoulder, elbowX, elbowY);
  arm.wrist = sum(arm.shoulder, wristX, wristY);
  q.freeAngle = a.angle * (1 - t) + b.angle * t;
  if (p.action === 'point' && age >= 4 && age <= 23) q.farHand = 'point';
  if (p.action === 'celebrate' && age >= 3 && age <= 26) q.farHand = 'palm';
  return q;
}
