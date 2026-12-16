import { CENTRE, FOOT } from '../../../art/prototype/player';
import { momentHandoff } from '../../../art/match/moments';
import { finishPose } from './finish';
import { aerialPose } from './aerial';
import { expression, isMoment, momentPose } from './moments';
import type { PlayerSnap } from '../../../match/core/snapshot';
import { STRIDE_METRES, type PlayerPicture } from '../../../match/view/playerPicture';
import { stance, type CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import { carryStride } from '../chibi/stride';
import { groundLeg, profileTuck } from './plant';
import { ruckPose } from './ruck';

export interface PitchPicture extends PlayerPicture {
  jump?: 'receive' | 'chase';
  sole?: P;
  stop?: 'near' | 'far';
  followThrough?: true;
  runUp?: 1 | 2;
  scoreAge?: number;
  scoreEntry?: { action: 'carry' | 'airCatch' | 'catch'; frame: number; beat: number; turn: boolean };
  jink?: 0 | 1 | 2 | 3;
  blink?: true;
  breathe?: true;
  turn?: true;
  release?: { x: number; y: number };
}

const actions = new Set<PlayerPicture['action']>([
  'idle', 'run', 'carry', 'pass', 'catch', 'receive', 'call', 'guard', 'wrongFoot', 'fend', 'dummyPass', 'intercept',
  'ready', 'ptb', 'dummyHalf', 'scrumBind', 'scrumHook', 'tackled', 'tackle', 'down', 'handsOnHead', 'handsOnHips', 'armsFolded',
]);

/** Unknown pictures use the ordinary scene, never a substitute drawing of the wrong action. */
export function supported(p: PlayerPicture): boolean {
  if (isMoment(p.action)) return true;
  if (p.teeFlip || p.lift || (p.lookUp && p.action !== 'idle' && p.action !== 'run')) return false;
  if (p.possession && ['pass', 'call', 'run', 'receive', 'ready', 'guard', 'wrongFoot'].includes(p.action)) return false;
  return actions.has(p.action);
}

/** Split the game's six beats at half-distance. No wall clock, even when scrubbing. */
export function substep(player: Pick<PlayerSnap, 'odometer' | 'slot'>, p: PlayerPicture): number {
  if (player.odometer === undefined || (p.strideFrame ?? -1) < 0 || p.movement) return 0;
  return Math.floor((player.odometer / STRIDE_METRES + player.slot * .37) * 12) % 2;
}

function blend(a: P, b: P, weight: number): P {
  return [a[0] + (b[0] - a[0]) * weight, a[1] + (b[1] - a[1]) * weight];
}

function handAngle({ wrist, elbow }: CarryPose['carry']) {
  return Math.round(90 + Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]) * 180 / Math.PI);
}

/** The nearer arm swings opposite the nearer leg. A short jog drops the wrist. */
function arm(q: CarryPose, a: ChibiLook, p: PlayerPicture, beat: number, running: boolean, pace: number, buildMotion: boolean) {
  const s = q.carry.shoulder;
  if (running) {
    const opposite = carryStride(a, p.facing, beat + 6, buildMotion).free;
    const project = (end: P, dy: number): P => sum(s,
      (end[0] - opposite.shoulder[0]) * pace - (p.facing === 'side' ? 0 : 3),
      (end[1] - opposite.shoulder[1]) * pace + (1 - pace) * dy);
    q.carry = { shoulder: s, elbow: project(opposite.elbow, 17), wrist: project(opposite.wrist, 29) };
  } else {
    const dx = p.facing === 'side' ? 1 : -7;
    q.carry = { shoulder: s, elbow: sum(s, dx, 15), wrist: sum(s, dx + 2, 29) };
  }
  q.nearHand = 'fist';
  q.nearAngle = handAngle(q.carry);
}

/** Hands stay tied to one centre from the incoming pass until the ball tucks under the arm. */
function handle(q: CarryPose, p: PitchPicture) {
  if (p.release) {
    const ball: P = [4 * (CENTRE + p.release.x * (p.left !== !!p.turn ? -1 : 1)), 4 * (FOOT + p.release.y)];
    for (const arm of [q.carry, q.free]) {
      const near = arm === q.carry;
      const target = sum(ball, near ? -12 : 10, 5);
      const span = Math.hypot(arm.shoulder[0] - target[0], arm.shoulder[1] - target[1]);
      arm.wrist = blend(arm.shoulder, target, Math.min(1, 41 / Math.max(1, span)));
      arm.elbow = sum(blend(arm.shoulder, arm.wrist, .5), near ? -6 : 6, Math.max(3, 13 - span * .22));
    }
    q.nearHand = q.farHand = 'palm';
    q.nearAngle = -10;
    q.freeAngle = 172;
    return;
  }
  const side = p.facing === 'side';
  const receiving = p.action === 'receive';
  const taking = p.action === 'catch';
  const reaching = taking ? [1, .9, .75, .46, .18, 0][p.frame] ?? 0
    : receiving ? (p.frame ? 1 : .72)
    : [1, 1, .93, .76, .50, .28][p.frame] ?? .28;
  if (!reaching) return;
  const target = sum(q.neck, side ? 30 : 16, taking || receiving ? 17 : 11 + p.frame);
  const aim = blend(q.centre, target, reaching);
  if (taking) {
    q.centre = aim;
    q.ballAngle = -40 + 36 * reaching;
  }
  const hand = sum(aim, -10, 7);
  const elbow = sum(blend(q.carry.shoulder, hand, .5), -3, 10);
  q.carry.elbow = blend(q.carry.elbow, elbow, taking ? Math.min(1, reaching * 2) : 1);
  q.carry.wrist = hand;
  q.nearHand = 'palm';
  q.nearAngle = taking ? -6 : -17;
  const support = sum(target, 6, -2);
  q.free.elbow = blend(q.free.elbow, sum(blend(q.free.shoulder, support, .5), 3, 10), reaching);
  q.free.wrist = blend(q.free.wrist, support, reaching);
  if (reaching > .44) {
    q.farHand = 'palm';
    q.freeAngle = taking || receiving ? -45 : -18;
  } else q.freeAngle = handAngle(q.free);
}

/** Sell the first lane with the shoulders, then push off the planted boot. */
function sidestep(q: CarryPose, phase: 0 | 1 | 2 | 3, side: -1 | 1) {
  const drop = [4, 11, 5, 0][phase]!;
  const shift = side * [-3, -5, 5, 2][phase]!;
  const spine = side * [-8, -15, 19, 7][phase]!;
  const weight = [1, 1, 1, .55][phase]!;
  const lean = shift + (spine - (q.neck[0] - q.hip[0])) * weight;
  const roll = side * [-8, -14, 12, 4][phase]!;
  q.hip[0] += shift;
  q.hip[1] += drop;
  for (const leg of [q.near, q.far]) {
    leg.hip[0] += shift;
    leg.hip[1] += drop;
    leg.knee[0] += shift * .55 + side * [1, 4, 5, 0][phase]!;
    leg.knee[1] += drop * .45;
  }
  q.neck = sum(q.neck, lean, drop);
  q.tilt = roll;
  q.carry.shoulder = sum(q.carry.shoulder, lean, drop - roll * .35);
  q.free.shoulder = sum(q.free.shoulder, lean, drop + roll * .35);
  // The elbow follows the shoulder partway. The grip, oval and boots stay put.
  q.carry.elbow = sum(q.carry.elbow, lean * .5, (drop - roll * .35) * .5);
  const braceX = side * [15, 24, -24, -12][phase]!;
  const braceY = [22, 16, 16, 24][phase]!;
  const shoulder = q.free.shoulder;
  q.free.elbow = blend(sum(q.free.elbow, lean, drop + roll * .35),
    sum(shoulder, braceX * .55, braceY * .5 + 8), weight);
  q.free.wrist = blend(sum(q.free.wrist, lean, drop + roll * .35), sum(shoulder, braceX, braceY), weight);
  q.freeAngle = handAngle(q.free);
}

/** Pure pose calculation is shared by the texture and the flight's synthetic hand samples. */
export function matchPose(a: ChibiLook, p: PitchPicture, half: number): CarryPose {
  if (p.action === 'highReach' || p.action === 'airCatch') {
    if (p.action === 'highReach' || p.frame < 4) return aerialPose(a, p);
    const action = p.possession ? 'carry' : (p.strideFrame ?? -1) < 0 ? 'idle' : 'run';
    const travel = matchPose(a, { ...p, action, frame: 0 }, half);
    return p.frame === 4 ? aerialPose(a, p, travel) : travel;
  }
  if (isMoment(p.action)) {
    const end = momentHandoff(p.action, p.frame, p.possession, p.strideFrame);
    if (end) return matchPose(a, { ...p, action: end, frame: 0 }, half);
  }
  const moment = p.action === 'blowing' ? undefined : momentPose(a, p);
  if (moment && p.scoreAge !== undefined) {
    const e = p.scoreEntry;
    const entry = e && matchPose(a, { who: p.who, facing: p.facing, left: p.left, possession: true,
      action: e.action, frame: e.frame, strideFrame: Math.floor(e.beat / 2) }, e.beat > 0 ? e.beat % 2 : 0);
    return finishPose(a, p, moment, entry);
  }
  if (moment) return moment;
  const ruck = ruckPose(a, p);
  if (ruck) return ruck;
  const stride = p.strideFrame ?? -1;
  const running = stride >= 0;
  const beat = Math.max(0, stride % 6) * 2 + half;
  const buildMotion = !p.movement && (p.action === 'run' || p.action === 'carry');
  const q: CarryPose = running ? carryStride(a, p.facing, beat, buildMotion) : stance(a, p.action === 'guard', p.facing);
  if (p.facing === 'side' && p.possession) profileTuck(q);
  const move = p.movement;
  const reverse = move === 'backpedal' || move === 'shuffleBack';
  const short = reverse || move === 'shuffleForward' || move === 'brake';
  const pace = short ? .52 : stride >= 6 ? .72 : 1;
  const bend = p.jink !== undefined ? 0 : move === 'drive' || move === 'shoulder' || move === 'cutForward' ? 5
    : move === 'brake' || move === 'cutBack' || reverse ? -7 : 0;
  if (running) {
    for (const leg of [q.near, q.far]) {
      const k = (reverse ? -1 : 1) * pace * (p.facing === 'side' ? 1 : .82);
      leg.knee[0] = leg.hip[0] + (leg.knee[0] - leg.hip[0]) * k;
      leg.ankle[0] = leg.hip[0] + (leg.ankle[0] - leg.hip[0]) * k;
      leg.ankle[1] += (4 * FOOT - 11 - leg.ankle[1]) * (1 - pace);
      leg.angle *= pace;
    }
  }
  groundLeg(q, p, beat);
  // A jog has a shorter arm swing as well as a shorter leg swing.
  if (running && pace < 1) {
    const arm = q.free;
    arm.elbow = blend(sum(arm.shoulder, 3, 17), arm.elbow, pace);
    arm.wrist = blend(sum(arm.shoulder, 5, 29), arm.wrist, pace);
    q.freeAngle = handAngle(arm);
  }
  if (p.jink !== undefined) sidestep(q, p.jink, move === 'cutBack' ? -1 : 1);
  if (p.stop) {
    // Sink into the last support before straightening into the idle stance.
    q.hip[1] += 4;
    for (const leg of [q.near, q.far]) {
      leg.hip[1] += 4;
      leg.knee[0] += 5;
      leg.knee[1] += 2;
    }
  }
  const breath = p.action === 'idle' ? p.frame : p.breathe ? 1 : 0;
  const sag = (p.tired ?? 0) * 2 + breath * 2 + (p.stop ? 4 : p.action === 'guard' ? 3 : 0);
  for (const joint of [q.neck, q.carry.shoulder, q.free.shoulder, q.free.elbow, q.free.wrist]) {
    joint[0] += bend;
    joint[1] += sag;
  }
  if (p.tired) q.headLift = (q.headLift ?? 0) + p.tired;
  if (!p.possession) arm(q, a, p, beat, running, pace, buildMotion);
  if (p.action === 'pass' || p.action === 'catch' || p.action === 'receive') handle(q, p);
  if (p.action === 'dummyPass' || p.action === 'intercept') {
    // The first three beats feint or gather. The next three use the other lane.
    const beats = p.action === 'dummyPass' ? [4, 0, 3] : [0, 2, 4];
    handle(q, { ...p, action: 'catch', frame: beats[p.frame % 3]! });
  }
  if (p.action === 'wrongFoot') {
    // Chase the vacated lane, rock back onto the heels, then regain the stance.
    const shift = [2, 5, 3, -4, -2, 0][p.frame] ?? 0;
    const drop = [5, 9, 6, 4, 2, 0][p.frame] ?? 0;
    const lean = [10, 20, 13, -12, -4, 0][p.frame] ?? 0;
    const roll = [8, 16, 11, -14, -5, 0][p.frame] ?? 0;
    const reach = [28, 39, 36, 19, 8, 0][p.frame] ?? 0;
    const weight = [1, 1, 1, .85, .45, 0][p.frame] ?? 0;
    q.hip = sum(q.hip, shift, drop);
    for (const leg of [q.near, q.far]) {
      leg.hip = sum(leg.hip, shift, drop);
      leg.knee = sum(leg.knee, shift * .6, drop * .45);
    }
    q.neck = sum(q.neck, lean, drop);
    if (roll) q.tilt = roll;
    for (const arm of [q.carry, q.free]) {
      const near = arm === q.carry;
      const dip = drop + (near ? -1 : 1) * roll * .35;
      arm.shoulder = sum(arm.shoulder, lean, dip);
      const wrist = sum(arm.shoulder, reach - (near ? 10 : 0), near ? 16 : 3);
      arm.elbow = blend(sum(arm.elbow, lean, dip), sum(blend(arm.shoulder, wrist, .5), near ? -5 : 0, 11), weight);
      arm.wrist = blend(sum(arm.wrist, lean, dip), wrist, weight);
    }
    if (weight) {
      q.nearHand = q.farHand = 'palm';
      // Open palms point along the forearm. The fist artwork has a different origin.
      q.nearAngle = handAngle(q.carry) - 90;
      q.freeAngle = handAngle(q.free) - 90;
    }
  }
  if (p.action === 'call' || p.action === 'guard') {
    const calling = p.action === 'call';
    const far = q.free.shoulder;
    q.free.elbow = sum(far, 15, calling ? 0 : 8);
    q.free.wrist = sum(far, calling ? 22 : 20 + p.frame * 5, calling ? -14 - p.frame * 6 : -5);
    q.freeAngle = calling ? -78 : -20;
    q.farHand = 'palm';
    if (!calling) {
      const near = q.carry.shoulder;
      q.carry.elbow = sum(near, -4, 14);
      q.carry.wrist = sum(near, 12 + p.frame * 5, 8);
      q.nearAngle = -20;
      q.nearHand = 'palm';
    }
  }
  if (running && a.runningRole && !p.movement && (p.action === 'run' || p.action === 'carry')) {
    specialistStride(q, a.runningRole, p.possession, pace);
  }
  fatigue(q, p, running);
  expression(q, p);
  return q;
}

/** Lower the shoulders and relax the arm drive while keeping the ground and grip anchors. */
function fatigue(q: CarryPose, p: PitchPicture, running: boolean) {
  const blowing = p.action === 'blowing';
  const level = blowing ? 2 : p.tired;
  if (!level || p.lookUp || p.jink !== undefined || p.stop || p.release || p.movement === 'cutForward' ||
      p.movement === 'cutBack' || (!blowing && p.action !== 'idle' && p.action !== 'run' && p.action !== 'carry')) return;

  const spent = level === 2;
  const breath = running ? 0 : (blowing || p.action === 'idle' ? p.frame % 2 : Number(!!p.breathe));
  q.effort = !spent ? 'tired' : blowing && breath ? 'exhale' : 'spent';
  const side = p.facing === 'side';
  // Tip the chest over the knees. Leave room for both digits from behind.
  const lean = blowing ? (side ? 23 : p.facing === 'back' ? 6 : 18)
    : side ? (spent ? 9 : 4) : spent ? 3 : 1;
  // Add to the small droop shared with calls, passing and catches.
  const sink = (blowing ? 20 : spent ? 9 : 4) - breath * (spent ? 4 : 1);
  const dip = blowing ? 8 : spent ? 6 : 2;
  q.hip = sum(q.hip, 0, dip);
  for (const leg of [q.near, q.far]) {
    leg.hip = sum(leg.hip, 0, dip);
    leg.knee = sum(leg.knee, side ? dip : 0, dip * .5);
  }
  q.neck = sum(q.neck, lean, sink);
  q.headLift = (q.headLift ?? 0) + (blowing ? 8 : spent ? 4 : 1) - breath;

  for (const arm of [q.carry, q.free]) {
    const near = arm === q.carry;
    const roll = near ? 0 : level * 1.5;
    arm.shoulder = sum(arm.shoulder, lean, sink + roll);
    if (near && p.possession) {
      arm.elbow = sum(arm.elbow, lean * .35, sink * .45);
      continue;
    }
    const knee = (near ? q.near : q.far).knee;
    const elbow = sum(arm.elbow, lean, sink + roll);
    const wrist = sum(arm.wrist, lean, sink + roll);
    const slack = spent ? .65 : .33;
    if (blowing) {
      arm.wrist = sum(knee, side ? 2 : 0, -4);
      arm.elbow = sum(blend(arm.shoulder, arm.wrist, .55), near ? -5 : 6, 0);
    } else {
      arm.elbow = blend(elbow, sum(arm.shoulder, near ? -3 : 5, 18), slack);
      arm.wrist = blend(wrist, sum(arm.shoulder, near ? -4 : 5, 31), slack);
    }
    if (near) q.nearAngle = handAngle(arm);
    else q.freeAngle = handAngle(arm);
  }
}

// Layer the natural role on the same distance cycle. Never move a planted
// ankle or the hand that the release and tackle pictures sample.
function specialistStride(q: CarryPose, role: 'hooker' | 'halfback', holding: boolean, pace: number) {
  const low = role === 'hooker';
  const turn = (q.twist ?? 0) * pace;
  const dx = low ? 6 * pace : -7 + turn;
  const dy = low ? 8 * pace : 0;
  if (low) {
    // Flex through the knees to run low out of dummy half.
    q.hip[1] += 4 * pace;
    for (const leg of [q.near, q.far]) {
      leg.hip[1] += 4 * pace;
      leg.knee[0] += 4 * pace;
      leg.knee[1] += 2 * pace;
    }
  } else {
    // An upright half opens each shoulder in turn, ready to distribute.
    q.twist = 2 * turn;
  }
  q.neck = sum(q.neck, dx, dy);
  function swing(arm: CarryPose['free'], side: number) {
    const roll = low ? 0 : side * turn;
    arm.shoulder = sum(arm.shoulder, dx + roll, dy - roll);
    if (holding && arm === q.carry) return;
    arm.elbow = sum(arm.elbow, dx + roll, dy - roll - 2);
    arm.wrist = sum(arm.wrist, dx + roll, dy - roll - (low ? 3 : 8) * pace);
  }
  swing(q.carry, -1);
  swing(q.free, 1);
  q.freeAngle = handAngle(q.free);
  if (!holding) q.nearAngle = handAngle(q.carry);
}

export function centreOffset(q: CarryPose, left: boolean) {
  return { x: (q.centre[0] / 4 - CENTRE) * (left ? -1 : 1), y: q.centre[1] / 4 - FOOT };
}
