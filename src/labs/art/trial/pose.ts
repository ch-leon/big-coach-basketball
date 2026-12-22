import { CENTRE, FOOT } from '../../../art/prototype/player';
import { momentHandoff } from '../../../art/match/moments';
import { finishPose } from './finish';
import { aerialPose } from './aerial';
import { expression, isMoment, momentPose, palmOff } from './moments';
import type { PlayerSnap } from '../../../match/core/snapshot';
import { STRIDE_METRES, type PlayerPicture } from '../../../match/view/playerPicture';
import { stance, type CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import { carryStride } from '../chibi/stride';
import { groundLeg, profileTuck } from './plant';
import { ruckPose } from './ruck';
import { standPose, type Stand } from './standing';

export interface PitchPicture extends PlayerPicture {
  jump?: 'receive' | 'chase';
  sole?: P;
  stop?: 'near' | 'far';
  followThrough?: true;
  restartKick?: true;
  kickLanding?: true;
  runUp?: 1 | 2;
  scoreAge?: number;
  reducedDive?: true;
  showBall?: 1 | 2;
  scoreEntry?: { action: 'carry' | 'airCatch' | 'catch'; frame: number; beat: number; turn: boolean };
  lowEscape?: boolean;
  jink?: 0 | 1 | 2 | 3;
  blink?: true;
  breathe?: true;
  /** A small movement by a man standing out of the play (standing.ts). */
  stand?: Stand;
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
      (end[0] - opposite.shoulder[0]) * pace * (p.facing === 'back' ? -1 : 1) - (p.facing === 'front' ? 3 : 0),
      (end[1] - opposite.shoulder[1]) * pace + (1 - pace) * dy);
    q.carry = { shoulder: s, elbow: project(opposite.elbow, 17), wrist: project(opposite.wrist, 29) };
  } else {
    const dx = p.facing === 'side' ? 1 : -7;
    q.carry = { shoulder: s, elbow: sum(s, dx, 15), wrist: sum(s, dx + 2, 29) };
  }
  q.nearHand = 'fist';
  q.nearAngle = handAngle(q.carry);
}

function turnShoulders(q: CarryPose, facing: PitchPicture['facing'], lean: number, sink: number, roll: number) {
  const side = facing === 'side';
  q.neck = sum(q.neck, lean, sink);
  q.carry.shoulder = sum(q.carry.shoulder, lean + (side ? 2 : 4) * roll / 12, sink - roll * .32);
  q.free.shoulder = sum(q.free.shoulder, lean - (side ? 1 : 3) * roll / 12, sink + roll * .32);
  // Rear shirt digits use the upright lettering after the torso mirror.
  if (facing !== 'back') q.tilt = roll;
  q.twist = (q.twist ?? 0) + Math.round(roll * .4);
}

function reach(limb: CarryPose['carry'], target: P, bendX: number, bendY: number, recovery = 0) {
  const span = Math.hypot(target[0] - limb.shoulder[0], target[1] - limb.shoulder[1]);
  const wrist = blend(limb.shoulder, target, Math.min(1, 53 / Math.max(1, span)));
  limb.elbow = blend(sum(blend(limb.shoulder, wrist, .5), bendX, bendY), limb.elbow, recovery);
  limb.wrist = blend(wrist, limb.wrist, recovery);
}

/** Animate the shoulders and hands over the existing stride and ball anchors. */
function handle(q: CarryPose, p: PitchPicture) {
  const side = p.facing === 'side';
  if (p.release) {
    const ball: P = [4 * (CENTRE + p.release.x * (p.left !== !!p.turn ? -1 : 1)), 4 * (FOOT + p.release.y)];
    // The ball can leave from either hip. Bring the shoulder line over the
    // recorded carry point, with the pushing hand behind the guiding hand.
    turnShoulders(q, p.facing, Math.max(-6, Math.min(6, (ball[0] - q.hip[0]) * .3)), 2, -11);
    reach(q.carry, sum(ball, -13, 6), -7, 9);
    reach(q.free, sum(ball, 11, -5), 5, 5);
    q.nearHand = q.farHand = 'palm';
    q.nearAngle = -22;
    q.freeAngle = 151;
    return;
  }
  if (p.action === 'pass') {
    // The empty pushing hand sweeps across the chest and the guide drops
    // away. The last beat has already rejoined the ordinary arm swing.
    const weight = [1, 1, .91, .65, .32, 0][p.frame] ?? 0;
    if (!weight) return;
    turnShoulders(q, p.facing, 12 * weight, -2 * weight, 12 * weight);
    const drop = [0, -3, 0, 8, 17][p.frame] ?? 17;
    reach(q.carry, sum(q.neck, side ? 38 : 30, 12 + drop), -4, 6, 1 - weight);
    reach(q.free, sum(q.neck, side ? 30 : 35, 25 + drop * .5), 6, 9, 1 - weight);
    q.nearHand = 'palm';
    q.nearAngle = -24 + drop * 2;
    if (weight > .65) {
      q.farHand = 'palm';
      q.freeAngle = 28 + drop * 2;
    } else q.freeAngle = handAngle(q.free);
    return;
  }
  const taking = p.action === 'catch';
  const reaching = taking ? [1, .9, .75, .46, .18, 0][p.frame] ?? 0 : p.frame ? 1 : .72;
  if (!reaching) return;
  // Keep the original centre before moving the collar. This point also
  // supplies the incoming flight's endpoint and the held ball's tuck path.
  const target = sum(q.neck, side ? 30 : 16, 17);
  const aim = blend(q.centre, target, reaching);
  const cushion = taking ? [0, 1, .84, .54, .22][p.frame] ?? 0 : 0;
  turnShoulders(q, p.facing, 8 * reaching - 12 * cushion, 5 * cushion, 9 * reaching - 13 * cushion);
  if (taking) {
    q.centre = aim;
    q.ballAngle = -40 + 36 * reaching;
  }
  // Spread the waiting hands, meet the oval, then fold the elbows before
  // letting the guide hand return to its stride.
  const spread = taking ? 0 : 4;
  reach(q.carry, sum(aim, -11 - spread, 7), -5 - 5 * cushion, 5 + 8 * cushion);
  q.nearHand = 'palm';
  q.nearAngle = taking ? -10 - 8 * (1 - reaching) : -30;
  if (!taking) {
    // Lower the signalling hand into the top of the catch. Keep the palm
    // outside the cheek even in profile, with space for the arriving oval.
    const waiting = p.frame === 0;
    const guide = sum(target, side ? 18 : 22, waiting ? -15 : -6);
    reach(q.free, guide, 3, waiting ? 10 : 7);
    q.farHand = 'palm';
    q.freeAngle = waiting ? -78 : 143;
    return;
  }
  reach(q.free, sum(aim, 14, -3), 7 + 5 * cushion, 7 + 9 * cushion, 1 - reaching);
  if (reaching > .44) {
    q.farHand = 'palm';
    q.freeAngle = 153 - 20 * cushion;
  } else q.freeAngle = handAngle(q.free);
}

/** Set both hands, sell the release, then pull the same oval back to the ribs. */
function dummyPass(q: CarryPose, p: PitchPicture) {
  const beat = p.frame % 3;
  if (!p.possession) return;
  const showing = beat === 1;
  if (showing) {
    const stretch = p.showBall === 2 ? 1 : p.showBall === 1 ? .5 : 0;
    q.centre = sum(q.hip, 42 + 10 * stretch, -21 - 5 * stretch);
    turnShoulders(q, p.facing, 13 + 7 * stretch, 2 + 5 * stretch, 15 + 8 * stretch);
    q.ballAngle = -10 + 14 * stretch;
  } else if (beat === 0) {
    q.centre = sum(q.centre, p.frame < 3 ? 10 : 2, -10);
    turnShoulders(q, p.facing, -5, 4, -7);
    q.ballAngle = -49;
  } else {
    turnShoulders(q, p.facing, -4, 1, -5);
    q.carry.elbow = sum(q.carry.elbow, p.facing === 'back' ? 0 : -3, 5);
    q.free.elbow = blend(q.free.elbow, sum(q.centre, 16, -1), .31);
    q.free.wrist = blend(q.free.wrist, sum(q.centre, 8, -4), .31);
    q.freeAngle = handAngle(q.free);
    return;
  }
  reach(q.carry, sum(q.centre, -12, 7), showing ? -3 : -12, showing ? 4 : 11);
  reach(q.free, sum(q.centre, 11, -4), showing ? 6 : 13, showing ? 6 : 9);
  q.freeArmOverShirt = true;
  q.nearHand = q.farHand = 'palm';
  q.nearAngle = showing ? -29 : -16;
  q.freeAngle = 154;
}

/** Pick the pass off one-handed, secure it with the other hand and turn upfield. */
function intercept(q: CarryPose, p: PitchPicture) {
  const beat = p.frame % 3;
  if (beat === 2) return;
  if (beat === 0) {
    const target: P = [Math.min(q.hip[0] + 49, 4 * CENTRE + 48), q.neck[1] + 11];
    turnShoulders(q, p.facing, 19, -1, 12);
    reach(q.carry, sum(target, -12, 5), -3, 1);
    reach(q.free, sum(q.free.shoulder, -12, 30), 7, 5);
    q.nearHand = 'palm';
    q.nearAngle = -16;
    q.freeAngle = handAngle(q.free);
    if (p.possession) {
      q.centre = target;
      q.ballAngle = 19;
    }
  } else {
    const target = sum(q.hip, 16, -21);
    turnShoulders(q, p.facing, -7, 8, -13);
    reach(q.carry, sum(target, -11, 7), -8, 10);
    reach(q.free, sum(target, 9, -6), 9, 8);
    q.nearHand = q.farHand = 'palm';
    q.nearAngle = -22;
    q.freeAngle = 143;
    q.freeArmOverShirt = true;
    if (p.possession) {
      q.centre = target;
      q.ballAngle = -27;
    }
  }
}

/** Sell the first lane with the shoulders, then push off the planted boot. */
function sidestep(q: CarryPose, phase: 0 | 1 | 2 | 3, side: -1 | 1, low = false) {
  const drop = (low ? [7, 17, 10, 1] : [4, 11, 5, 0])[phase]!;
  const shift = side * [-3, -5, 5, 2][phase]!;
  const spine = side * (low ? [-4, -11, 24, 12] : [-8, -15, 19, 7])[phase]!;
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
  // Keep the carrier's exact gait, planted foot and fatigue through the action.
  if (p.action === 'fend' || p.action === 'dummyPass' || p.action === 'intercept') {
    const q = matchPose(a, { ...p, action: p.possession ? 'carry' : 'run' }, half);
    if (p.action === 'dummyPass') dummyPass(q, p);
    else if (p.action === 'intercept') intercept(q, p);
    else {
      palmOff(q, p);
      if (p.lowEscape && (p.frame === 3 || p.frame === 4)) {
        const down = p.frame === 3 ? 16 : 8;
        q.free.elbow = sum(q.free.elbow, -2, down * .45);
        q.free.wrist = sum(q.free.wrist, -5, down);
        q.freeAngle = (q.freeAngle ?? 0) + 22;
      }
    }
    return q;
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
  const buildMotion = !p.movement && (p.action === 'run' || p.action === 'carry' || p.action === 'call');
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
    if (q.backswing) q.backswing *= pace;
    const arm = q.free;
    arm.elbow = blend(sum(arm.shoulder, 3, 17), arm.elbow, pace);
    arm.wrist = blend(sum(arm.shoulder, 5, 29), arm.wrist, pace);
    q.freeAngle = handAngle(arm);
  }
  if (p.jink !== undefined) sidestep(q, p.jink, move === 'cutBack' ? -1 : 1, p.lowEscape);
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
  if (p.action === 'call') {
    // Lift from the elbow, then show the open hand beside the head.
    // Keep the other arm bent in front, ready to take the pass.
    const high = p.frame > 0;
    const profile = p.facing === 'side';
    turnShoulders(q, p.facing, high ? -4 : -2, -1, high ? -9 : -5);
    const far = q.free.shoulder;
    q.free.elbow = sum(far, profile ? 24 : 19, high ? -11 : -3);
    q.free.wrist = sum(far, (profile ? 9 : 0) + (high ? 27 : 33), high ? -31 : -18);
    q.freeAngle = high ? 12 : 35;
    q.farHand = 'signal';
    if (p.facing === 'back') {
      // The inside arm stays beside the shirt number as the torso opens.
      reach(q.carry, sum(q.carry.shoulder, -5, high ? 24 : 29), -7, 2);
      q.nearAngle = handAngle(q.carry);
    } else {
      reach(q.carry, sum(q.carry.shoulder, profile ? 24 : 19, high ? 19 : 25), -10, 6);
      q.nearHand = 'palm';
      q.nearAngle = high ? -38 : -12;
    }
  }
  if (p.action === 'guard') {
    // The recorded close-range frame checks the stride. Shift toward the
    // lower boot without changing either foot's recorded contact.
    const close = p.frame > 0;
    const support = q.near.ankle[1] >= q.far.ankle[1] ? q.near : q.far;
    const shift = (support.ankle[0] - q.hip[0]) * (close ? .25 : .15);
    const drop = close ? 8 : 5;
    const lean = p.facing === 'side' ? (close ? 6 : 4) : 2;
    q.hip = sum(q.hip, shift, drop);
    for (const leg of [q.near, q.far]) {
      leg.hip = sum(leg.hip, shift, drop);
      leg.knee = sum(leg.knee, shift * .5 + lean, drop * .45);
    }
    q.neck = sum(q.neck, shift + lean, drop);
    q.carry.shoulder = sum(q.carry.shoulder, shift + lean, drop + 3);
    q.free.shoulder = sum(q.free.shoulder, shift + lean, drop - 3);
    const near = q.carry.shoulder;
    const far = q.free.shoulder;
    q.carry.elbow = sum(near, -7, 18);
    q.carry.wrist = sum(near, close ? 14 : 10, 13);
    q.free.elbow = sum(far, 13, 12);
    q.free.wrist = sum(far, close ? 30 : 23, close ? -10 : -3);
    q.nearHand = q.farHand = 'palm';
    q.nearAngle = -28;
    q.freeAngle = close ? -63 : -52;
  }
  if (running && a.runningRole && !p.movement && (p.action === 'run' || p.action === 'carry')) {
    specialistStride(q, a.runningRole, p.possession, pace);
  }
  fatigue(q, p, running);
  expression(q, p);
  standPose(q, p);
  return q;
}

/** Lower the shoulders and relax the arm drive while keeping the ground and grip anchors. */
function fatigue(q: CarryPose, p: PitchPicture, running: boolean) {
  const blowing = p.action === 'blowing';
  const level = blowing ? 2 : p.tired;
  if (!level || p.lookUp || p.jink !== undefined || p.stop || p.release || p.movement === 'cutForward' ||
      p.movement === 'cutBack' || (!blowing && p.action !== 'idle' && p.action !== 'run' && p.action !== 'carry')) return;

  const spent = level === 2;
  if (q.backswing) q.backswing *= spent ? .65 : .85;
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
