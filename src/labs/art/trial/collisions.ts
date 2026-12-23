import { bentContactArm, fitLegs } from '../../../art/match/limbs';
import { CONTACT_BEATS, type ContactBody, type ContactPose } from '../../../art/prototype/contact';
import type { Appearance } from '../../../art/prototype/player';
import { add, blend, type Point } from '../../../art/prototype/tackle';
import type { ContactPlayer } from '../../../match/core/snapshot';
import { clamp } from '../../../match/core/vec';
import type { ContactAnimation } from '../../../match/view/contactAnimation';
import { BUMP_TICKS } from '../../../match/view/contactLayout';

export type CollisionFinish =
  | { kind: 'dominant'; hit: number; kick: number }
  | { kind: 'bump'; load: number; shrug: number; recoil: number; side: number }
  | { kind: 'break'; drag: number; tear: number; age: number };

function sample(values: readonly number[], at: number): number {
  const start = Math.floor(at);
  const from = values[start] ?? 0;
  return from + ((values[start + 1] ?? 0) - from) * (at - start);
}

/** An instant bust is a shoulder bump. A release after the hold is a wrestle escape. */
export function collisionFinish(state: ContactAnimation): CollisionFinish | undefined {
  if (state.resolvedTick === null || state.tick < state.resolvedTick || state.phase === 'ptb') return;
  const age = state.tick - state.resolvedTick;
  if (state.kind === 'dominant') {
    const ruck = (state.contact.releaseTick ?? state.resolvedTick + 21) - state.resolvedTick - 1;
    const end = Math.min(7, ruck * CONTACT_BEATS.supportAt);
    if (age >= end) return;
    return { kind: 'dominant', hit: sample([.68, 1, .96, .79, .58, .32, .13, 0], age * 7 / end),
      kick: sample([.42, 1, .76, .33, 0], age) };
  }
  if (state.kind !== 'break' || age >= BUMP_TICKS) return;
  if (state.resolvedTick === state.contact.startedTick) {
    return { kind: 'bump', side: state.approach === 'behind' ? -1 : 1,
      load: sample([.72, 1, .48, 0], age), shrug: sample([.24, .67, 1, .84, .60, .36, .14, 0], age),
      recoil: sample([.18, .51, .88, 1, .96, .90, .83, .76], age) };
  }
  return { kind: 'break', age, drag: sample([1, .88, .58, .15, 0], age),
    tear: sample([.13, .37, .75, 1, .84, .57, .28, 0], age) };
}

export function collisionWeight(finish: CollisionFinish, carrier: boolean): number {
  if (finish.kind === 'dominant') return finish.hit;
  if (finish.kind === 'bump') return carrier ? Math.max(finish.load, finish.shrug) : finish.recoil;
  return carrier ? Math.max(finish.drag, finish.tear) : Math.max(finish.drag, spillWeight(finish.age));
}

const spillWeight = (age: number) => sample([.06, .24, .55, .86, 1, .95, .89, .82], Math.max(0, age));

function hinge(actor: ContactBody, target: Point, angle: number, weight: number, look = 0): ContactBody {
  const p = actor.pose;
  const shoulder = blend(p.shoulder, target, weight);
  const head = add(p.head, shoulder[0] - p.shoulder[0] + look * weight, shoulder[1] - p.shoulder[1]);
  return { ...actor, tilt: actor.tilt + (angle - actor.tilt) * weight, pose: { ...p, shoulder, head } };
}

function stride(actor: ContactBody, near: Point, far: Point): ContactBody {
  const p = actor.pose;
  return { ...actor, pose: fitLegs({ ...p,
    knee: add(p.knee, near[0] * .67, near[1] * .75), foot: add(p.foot, ...near),
    farKnee: add(p.farKnee, far[0] * .67, far[1] * .75), farFoot: add(p.farFoot, ...far),
  }) };
}

function sleeve(actor: ContactBody, x: number, y: number, roll = 1): Point {
  const angle = actor.tilt * roll * Math.PI / 180;
  return add(actor.pose.shoulder, x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle));
}

function counterarm(actor: ContactBody, side: number, reach: number, lift: number, weight: number): ContactBody {
  const at = actor.pose.shoulder;
  const shoulder = blend(add(at, 3.25, .25), sleeve(actor, 3 * side, .75), weight);
  const hand = blend(add(at, 3, 6), add(at, side * reach, lift), weight);
  return { ...actor, arms: [bentContactArm(shoulder, hand, -1)] };
}

export function collisionBallArm(runner: ContactBody, ball: Point, roll: number) {
  return bentContactArm(sleeve(runner, runner.left ? 2.75 : -2.75, .5, roll), add(ball, 1.25, 5));
}

function carry(pose: ContactPose, runner: ContactBody, defenders: ContactBody[], roll: number, guard: number): ContactPose {
  const from = pose.carrier.pose.shoulder;
  const at = runner.pose.shoulder;
  const ball = add(pose.ball, (at[0] - from[0]) * .8 + guard, (at[1] - from[1]) * .8);
  const arm = collisionBallArm(runner, ball, roll);
  return { ...pose, carrier: runner, defenders, ball: roll ? add(arm.hand, -1.25, -5) : pose.ball };
}

function hitPose(pose: ContactPose, { hit, kick }: Extract<CollisionFinish, { kind: 'dominant' }>): ContactPose {
  const { carrier } = pose;
  // The shoulders snap behind the pelvis as the legs come through together.
  const folded = hinge(carrier, add(carrier.pose.hip, -11, -1), -83, hit, -1.5);
  const runner = counterarm(stride(folded, [5 * kick, -3 * kick], [3.5 * kick, -4 * kick]), -1, 7 + 4 * hit, 4 - 8 * hit, hit);
  const defenders = pose.defenders.map(d => {
    const side = Math.sign(carrier.pose.hip[0] - d.pose.hip[0]) || -1;
    const drive = hinge(d, add(d.pose.hip, 7 * side, -3.5), 32 * side, hit, -1.75 * side);
    const delta: Point = [drive.pose.shoulder[0] - d.pose.shoulder[0], drive.pose.shoulder[1] - d.pose.shoulder[1]];
    return { ...drive, arms: d.arms.map((a, i) => {
      const target = blend(add(a.hand, ...delta), add(runner.pose.hip, -side * (i ? 2.5 : 4.5), i ? -2 : -4), hit * .8);
      return bentContactArm(add(a.shoulder, ...delta), target, i ? 1 : -1);
    }) };
  });
  return carry(pose, runner, defenders, hit, -.65 * hit);
}

function bumpPose(pose: ContactPose, f: Extract<CollisionFinish, { kind: 'bump' }>, advantage: number): ContactPose {
  const { carrier } = pose, { side, load, shrug } = f;
  const weight = collisionWeight(f, true);
  // Dip the shoulder, shrug up into the hit, then get the lead knee through.
  const roll = hinge(carrier, add(carrier.pose.hip, side * (4.5 + 2.25 * load), -7 + 4 * load - 2 * shrug),
    (29 + 8 * load) * side, weight, -side * load);
  const runner = weight ? counterarm(stride(roll, [3.5 * shrug, -3.5 * shrug], [-2 * shrug, 0]), side,
    8.5 + 3 * load, 5 - 7 * shrug, weight) : carrier;
  const defenders = pose.defenders.map((d, i) => {
    const away = i ? Math.sign(d.pose.hip[0] - carrier.pose.hip[0]) || -1 : side;
    const recoil = f.recoil * (i ? .67 : 1);
    const spin = hinge(d, add(d.pose.hip, (9.5 + advantage) * away, -5 + 4 * recoil), 79 * away, recoil, away * recoil);
    const rocked = stride(spin, [-away * 4 * recoil, -2.25 * recoil], [away * 2 * recoil, 0]);
    const at = rocked.pose.shoulder;
    return { ...rocked, grip: d.grip * (1 - shrug), arms: d.arms.map((a, j) => {
      const from = sleeve(rocked, (j ? 2 : -1.5) * away, j ? 2 : 0);
      const release = add(at, (j ? 8 : -6) * away, j ? -5 : 4 - 6 * recoil);
      return bentContactArm(from, blend(a.hand, release, Math.max(recoil, shrug)), j ? 1 : -1);
    }) };
  });
  return carry(pose, runner, defenders, weight, -side * 1.1 * load);
}

function breakPose(pose: ContactPose, f: Extract<CollisionFinish, { kind: 'break' }>): ContactPose {
  const { carrier } = pose, { tear, drag } = f;
  const weight = collisionWeight(f, true);
  // The carrier is already driving forward while the hands are still on him.
  // He rips his free elbow back and high as the lead knee comes through.
  const drive = hinge(carrier, add(carrier.pose.hip, 6.5 + 3 * tear, -5.5 - 1.25 * tear), 39, weight, 1);
  const runner = weight ? counterarm(stride(drive, [3.5 * tear, -4 * tear], [-3.5 * weight, -drag]), -1,
    7.5 + 3.5 * tear, 5 - 11 * tear, weight) : carrier;
  const defenders = pose.defenders.map((d, i) => {
    const grip = drag * clamp((2.8 + i * .45 - f.age) / 2, 0, 1);
    const away = Math.sign(d.pose.hip[0] - carrier.pose.hip[0]) || -1;
    const low = d.role === 'low' || d.role === 'ankle' || i === 1;
    const slip = spillWeight(f.age - i * .6);
    const target = blend(add(d.pose.hip, -7.5 * away, -4 + (low ? 2 : 0)), add(d.pose.hip, 10 * away, -1), slip);
    const dragged = hinge(d, target, away * (68 * slip - 38 * grip), Math.max(grip, slip), away);
    const at = dragged.pose.shoulder;
    const spill = stride(dragged, [-away * (3 * grip + 2.5 * slip), -2 * slip], [away * 3.25 * slip, 0]);
    return { ...spill, left: away > 0, grip, arms: d.arms.map((_, j) => {
      const shoulder = sleeve(spill, (j ? 2 : -1.5) * away, j ? 2 : 0);
      const waist = add(runner.pose.hip, away * (j ? 3.25 : 1.5), low ? 0 : -2.25);
      const free = add(at, (j ? 6 : -5) * away, j ? 6 - slip * 7 : 4 + slip * 3);
      return bentContactArm(shoulder, blend(free, waist, grip), j ? 1 : -1);
    }) };
  });
  return carry(pose, runner, defenders, weight, 1.35 * tear);
}

export function collisionPose(pose: ContactPose, finish: CollisionFinish, lookFor: (p: ContactPlayer) => Appearance): ContactPose {
  if (finish.kind === 'dominant') return hitPose(pose, finish);
  if (finish.kind === 'break') return breakPose(pose, finish);
  const first = pose.defenders[0];
  return bumpPose(pose, finish, first ? shoulderAdvantage(lookFor(pose.carrier.player), lookFor(first.player)) : 0);
}

export function shoulderAdvantage(runner: Appearance, defender: Appearance): number {
  return clamp((runner.stature - defender.stature) * .6 + (runner.build === 'stocky' ? .85 : 0)
    + (defender.build === 'lean' ? .65 : 0), 0, 2.5);
}
