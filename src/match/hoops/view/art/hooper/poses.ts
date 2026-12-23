// src/match/hoops/view/art/hooper/poses.ts — how a basketball player moves. An action is
// a few key poses (hips, spine, hands, feet and the ball) solved into joints: knees and
// elbows are found from where the feet and hands are, so a hand on the ball stays on the
// ball. Frames between keys blend the joints. Running is the rugby players' own stride
// (labs/art/chibi/stride.ts), with the arms free or one of them dribbling.
//
// Units are drawing texels, four to a match pixel; y down; he faces right. The body is
// the rugby build: hips 50 up, collar 39 above them, a 60-texel head above that.
import { sum, type P } from '../../../../../labs/art/chibi/ink';
import type { ChibiLook } from '../../../../../labs/art/chibi/identity';
import type { Leg } from '../../../../../labs/art/chibi/limbs';
import { carryStride } from '../../../../../labs/art/chibi/stride';
import { CENTRE as RUGBY_CENTRE, FOOT as RUGBY_FOOT } from '../../../../../art/prototype/player';
import type { HoopsAnim } from '../players';
import { FRAMES, reel, type HooperPicture, type View } from './picture';

/** The drawing: room to stretch both arms and the ball over the biggest man's head. */
export const WIDTH = 224;
export const HEIGHT = 240;
/** Where he stands: the middle of the frame and the floor under his soles. */
export const CENTRE = 112;
export const FLOOR = 220;

export type HandShape = 'fist' | 'palm' | 'open';
export interface Arm {
  shoulder: P;
  elbow: P;
  wrist: P;
  hand: HandShape;
  /** Which way the fingers point, degrees clockwise from along the screen. */
  aim: number;
  /** Behind the body, over the singlet, or over the head and the ball as well. */
  layer: 'behind' | 'over' | 'top';
}
export interface Pose {
  hip: P;
  neck: P;
  near: Leg;
  far: Leg;
  nearArm: Arm;
  farArm: Arm;
  /** Where the ball is while he has it, and how far round it has turned. */
  ball: P;
  spin: number;
  twist: number;
  tilt: number;
  headAngle: number;
  headLift: number;
  hairSway: number;
  mouth?: ChibiLook['restingMouth'];
}

type Foot = readonly [x: number, lift: number, angle: number];
interface Hand {
  /** From his own shoulder, or `ball`: gripping it, offset from its middle. */
  to: P | 'ball';
  grip?: P;
  /** The way the elbow points. */
  bend?: P;
  /** Half the arm's length: shorter hangs straighter. */
  half?: number;
  hand?: HandShape;
  /** Degrees the wrist bends from the line of the forearm, or the way the fingers point whatever the arm does. */
  flex?: number;
  aim?: number;
  layer?: Arm['layer'];
}
interface Key {
  /** Hips down (+) and along, the collar ahead of the hips, the spine's stretch. */
  dip?: number;
  shift?: number;
  lean?: number;
  stretch?: number;
  tilt?: number;
  head?: number;
  nod?: number;
  near?: Foot;
  far?: Foot;
  nearArm: Hand;
  farArm: Hand;
  /** From the collar. */
  ball?: P;
  spin?: number;
  mouth?: ChibiLook['restingMouth'];
}

const girth = (a: ChibiLook): number => (a.build === 'stocky' ? 4 : a.build === 'lean' ? -2 : 0);
const mid = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const mixNum = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The way a forearm points, degrees. */
const along = (elbow: P, wrist: P): number => (Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]) * 180) / Math.PI;

/** The joint between two ends, bent toward `way` (less when `turn` hides the bend); a limb asked to reach further than it is long stretches. */
function joint(from: P, to: P, half: number, way: P, turn = 1): P {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const d = Math.max(0.01, Math.hypot(dx, dy));
  const out = turn * Math.sqrt(Math.max(0, half * half - (d * d) / 4));
  const sign = -dy * way[0] + dx * way[1] >= 0 ? 1 : -1;
  return [(from[0] + to[0]) / 2 + (sign * out * -dy) / d, (from[1] + to[1]) / 2 + (sign * out * dx) / d];
}

const HANG_NEAR: Hand = { to: [-5, 31], hand: 'fist', half: 16.4 };
const HANG_FAR: Hand = { to: [8, 32], hand: 'fist', layer: 'behind', half: 17 };
const STAND_NEAR: Foot = [-16, 0, 0];
const STAND_FAR: Foot = [16, 0, 0];

/** Solve a key pose into joints for this body and this way of turning. */
function solve(a: ChibiLook, view: View, k: Key): Pose {
  const w = girth(a);
  const back = view === 'back';
  const side = view === 'side';
  const hip: P = [CENTRE + (k.shift ?? 0), FLOOR - 50 - 2 * a.stature + (k.dip ?? 0)];
  const neck = sum(hip, k.lean ?? 3, -39 - (k.stretch ?? 0));
  const roll = k.tilt ?? 0;
  const shoulder = (near: boolean): P => sum(neck, near ? (side ? -8 : -19 - w) : side ? 9 : 18 + w, 10 + (near ? -1 : 1) * roll * 0.3);
  const shin = 19.5 + a.stature * 0.5;
  const leg = (near: boolean): Leg => {
    const [x, lift, angle] = (near ? k.near : k.far) ?? (near ? STAND_NEAR : STAND_FAR);
    const h = sum(hip, (near ? -1 : 1) * (8 + 0.5 * w), 1);
    const ankle: P = [CENTRE + (k.shift ?? 0) + x + Math.sign(x) * w * 0.5, FLOOR - (near ? 11 : 13) - lift];
    return { ...(back && { rear: true as const }), hip: h, knee: joint(h, ankle, shin, [back ? Math.sign(x || 1) : 1, back ? -0.2 : 0], back ? 0.5 : 1), ankle, angle };
  };
  const ball = sum(neck, ...(k.ball ?? ([4, 24] as P)));
  const arm = (near: boolean): Arm => {
    const h = near ? k.nearArm : k.farArm;
    const s = shoulder(near);
    const wrist = h.to === 'ball' ? sum(ball, ...(h.grip ?? (near ? [-13, 6] : [13, 4]))) : sum(s, ...h.to);
    // Even a stretched arm keeps a little of its bend.
    const half = h.half ?? Math.max(20.5, 0.53 * Math.hypot(wrist[0] - s[0], wrist[1] - s[1]));
    const elbow = joint(s, wrist, half, h.bend ?? [near ? -0.6 : 0.6, 1]);
    return { shoulder: s, elbow, wrist, hand: h.hand ?? 'palm', aim: h.aim ?? along(elbow, wrist) + (h.flex ?? 0), layer: h.layer ?? (back ? 'behind' : near ? 'top' : 'over') };
  };
  return {
    hip, neck, near: leg(true), far: leg(false), nearArm: arm(true), farArm: arm(false), ball, spin: k.spin ?? 0.5,
    twist: 0, tilt: roll, headAngle: k.head ?? 0, headLift: k.nod ?? 0, hairSway: 0, ...(k.mouth && { mouth: k.mouth }),
  };
}

function blendLeg(a: Leg, b: Leg, t: number): Leg {
  return { ...a, hip: mid(a.hip, b.hip, t), knee: mid(a.knee, b.knee, t), ankle: mid(a.ankle, b.ankle, t), angle: mixNum(a.angle, b.angle, t) };
}
function blendArm(a: Arm, b: Arm, t: number): Arm {
  const nearer = t < 0.5 ? a : b;
  const turn = ((((b.aim - a.aim) % 360) + 540) % 360) - 180;
  return { ...nearer, shoulder: mid(a.shoulder, b.shoulder, t), elbow: mid(a.elbow, b.elbow, t), wrist: mid(a.wrist, b.wrist, t), aim: a.aim + turn * t };
}
/** Joints part of the way from one pose to the next. */
function blend(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const nearer = t < 0.5 ? a : b;
  return {
    ...nearer, hip: mid(a.hip, b.hip, t), neck: mid(a.neck, b.neck, t), near: blendLeg(a.near, b.near, t), far: blendLeg(a.far, b.far, t),
    nearArm: blendArm(a.nearArm, b.nearArm, t), farArm: blendArm(a.farArm, b.farArm, t), ball: mid(a.ball, b.ball, t), spin: mixNum(a.spin, b.spin, t),
    tilt: mixNum(a.tilt, b.tilt, t), headAngle: mixNum(a.headAngle, b.headAngle, t), headLift: mixNum(a.headLift, b.headLift, t),
  };
}

/** Where each action's frames fall along its key poses. */
const TIMING: Readonly<Partial<Record<HoopsAnim, readonly number[]>>> = {
  idle: [0, 0.5, 1, 0.5],
  hold: [0, 0.5, 1, 0.5],
  pass: [0, 0.6, 1, 2, 3, 4],
  jumpShot: [0, 0.5, 1, 1.55, 2, 3, 4, 5],
  layup: [0, 0.5, 1, 1.6, 2, 3, 4, 5],
  dunk: [0, 1, 1.6, 2, 2.6, 3, 4, 5, 6],
  rebound: [0, 0.6, 1, 2, 3, 3.5, 4],
  contest: [0, 0.6, 1, 2, 2.6, 3],
  steal: [0, 0.6, 1, 2, 2.6, 3],
  celebrate: [0, 0.5, 1, 0.5, 2, 2.5, 3, 2.5],
};

/** The key poses of each action, for one view. `v` picks a number by view: front, side, back. */
function keys(anim: HoopsAnim, view: View): readonly Key[] {
  const at = view === 'front' ? 0 : view === 'side' ? 1 : 2;
  const v = (front: number, side: number, back: number): number => [front, side, back][at]!;
  const back = view === 'back';
  const behind: Arm['layer'] = 'behind';
  // Two hands on the ball: the near hand under and behind it, the far one on its other side.
  const nearBall: Hand = { to: 'ball', grip: [-17, 6], aim: -12 };
  const farBall: Hand = { to: 'ball', grip: [18, 1], bend: [0.7, 1], aim: 172 };
  // Up beside the head: elbows out, clear of the face.
  const nearUp = (to: P, hand: HandShape = 'open'): Hand => ({ to, hand, bend: [-1, 0.1] });
  const farUp = (to: P, hand: HandShape = 'open'): Hand => ({ to, hand, bend: [1, 0.1], layer: behind });
  const nearHigh: Hand = { to: 'ball', grip: [-13, 12], bend: [-1, 0.1], aim: -66 };
  const farHigh: Hand = { to: 'ball', grip: [15, 11], bend: [1, 0.1], aim: -112, layer: behind };
  switch (anim) {
    case 'idle':
      return [
        { nearArm: HANG_NEAR, farArm: HANG_FAR },
        { stretch: -2, nearArm: { ...HANG_NEAR, to: [-6, 31] }, farArm: { ...HANG_FAR, to: [9, 32] } },
      ];
    case 'hold':
      return [
        { dip: 8, lean: 5, near: [-19, 0, 0], far: [20, 0, 0], ball: [v(4, 25, 31), v(24, 24, 20)], nearArm: nearBall, farArm: farBall },
        { dip: 10, lean: 6, near: [-19, 0, 0], far: [20, 0, 0], ball: [v(7, 28, 33), v(26, 26, 22)], nearArm: nearBall, farArm: farBall },
      ];
    case 'pass':
      return [
        { dip: 9, lean: -1, near: [-19, 0, 0], far: [17, 0, 0], ball: [v(2, 19, 29), 22], nearArm: { ...nearBall, bend: [-1, 0.6] }, farArm: { ...farBall, bend: [1, 0.6] } },
        { dip: 7, lean: 10, near: [-21, 0, 8], far: [28, 5, -14], ball: [v(20, 34, 36), v(18, 18, 14)], nearArm: nearBall, farArm: farBall },
        { dip: 9, lean: 15, near: [-22, 0, 24], far: [31, 0, 0], tilt: v(4, 5, 0), mouth: 'parted', nearArm: { to: [v(54, 48, 50), v(6, 6, 0)], hand: 'open' }, farArm: { to: [v(26, 38, 30), v(3, 2, -4)], hand: 'open', ...(back && { layer: behind }) } },
        { dip: 10, lean: 14, near: [-22, 0, 28], far: [31, 0, 0], tilt: v(3, 4, 0), nearArm: { to: [v(50, 45, 46), v(12, 12, 6)], flex: 24 }, farArm: { to: [v(25, 36, 28), v(10, 10, 2)], flex: 24 } },
        { dip: 5, lean: 7, near: [-19, 0, 6], far: [23, 0, 0], nearArm: { to: [v(12, 18, 6), 26], hand: 'fist' }, farArm: { to: [v(16, 18, 18), 25], hand: 'fist' } },
      ];
    case 'jumpShot':
      return [
        { dip: 15, lean: 8, near: [-18, 0, 0], far: [19, 0, 0], ball: [v(10, 27, 31), v(24, 24, 20)], nearArm: nearBall, farArm: farBall },
        { dip: 5, lean: 5, near: [-16, 0, 6], far: [17, 0, 6], ball: [v(33, 42, 36), v(-4, -8, -8)], nearArm: { ...nearBall, grip: [-11, 11] }, farArm: farBall },
        { dip: -2, lean: 2, stretch: 1, near: [-13, 0, 30], far: [13, 0, 30], ball: [v(10, 16, 10), v(-63, -61, -63)], spin: 0.8, nearArm: nearHigh, farArm: farHigh },
        { dip: -3, lean: 3, stretch: 2, near: [-12, 0, 40], far: [12, 0, 40], nearArm: nearUp([v(12, 20, 12), v(-74, -72, -74)]), farArm: farUp([v(13, 14, 13), -58]) },
        { dip: -2, lean: 3, stretch: 1, near: [-13, 0, 34], far: [13, 0, 34], nearArm: { ...nearUp([v(14, 24, 14), v(-70, -67, -70)], 'palm'), flex: 85 }, farArm: farUp([v(18, 22, 18), -40]) },
        { dip: 12, lean: 8, near: [-20, 0, 0], far: [21, 0, 0], nearArm: { to: [v(-14, 20, -14), v(10, 8, 12)] , ...(back && { layer: 'over' as const }) }, farArm: { to: [v(24, 26, 24), 10] } },
      ];
    case 'layup':
      return [
        { dip: 11, lean: 12, near: [-24, 7, 40], far: [16, 0, 0], ball: [v(12, 26, 31), 25], nearArm: nearBall, farArm: farBall },
        { dip: 1, lean: 9, near: [14, 20, -4], far: [-7, 0, 26], ball: [v(34, 42, 36), v(4, 0, 0)], nearArm: nearBall, farArm: farBall },
        { dip: -3, lean: 5, tilt: v(-5, -5, 0), near: [15, 25, 4], far: [-12, 2, 48], ball: [v(16, 28, 16), v(-61, -60, -61)], spin: 1, nearArm: { to: 'ball', grip: [-9, 15], bend: [-1, 0.1] }, farArm: { to: [27, v(-4, 2, -4)], hand: 'open', ...(back && { layer: behind }) }, mouth: 'parted' },
        { dip: -4, lean: 6, stretch: 2, tilt: v(-6, -6, 0), near: [13, 21, 10], far: [-14, 3, 54], nearArm: nearUp([v(22, 30, 22), v(-73, -72, -73)]), farArm: { to: [29, 4], hand: 'open', ...(back && { layer: behind }) }, mouth: 'parted' },
        { dip: -1, lean: 5, near: [2, 9, 18], far: [-10, 3, 34], nearArm: nearUp([v(18, 34, 18), v(-50, -44, -50)]), farArm: { to: [26, 14], hand: 'open' } },
        { dip: 14, lean: 11, near: [-18, 0, 0], far: [21, 0, 0], nearArm: { to: [v(-15, 16, -15), 19], ...(back && { layer: 'over' as const }) }, farArm: { to: [24, 17] } },
      ];
    case 'dunk':
      return [
        { dip: 14, lean: 14, near: [-22, 5, 36], far: [17, 0, 0], ball: [v(8, 24, 31), 26], nearArm: nearBall, farArm: farBall, mouth: 'parted' },
        { dip: 0, lean: 6, near: [15, 24, -2], far: [-8, 3, 36], ball: [v(-38, -26, -47), v(2, 4, 8)], nearArm: { to: 'ball', grip: [v(2, 2, 6), -12], bend: [v(-1, -1, 1), v(0.3, 0.3, 1)], ...(back && { layer: 'over' as const }) }, farArm: { to: [27, -14], hand: 'open', ...(back && { layer: behind }) }, mouth: 'parted' },
        { dip: -3, lean: 0, stretch: 2, tilt: v(-8, -9, 0), head: v(-6, -6, 0), near: [9, 27, 22], far: [-14, 21, 62], ball: [v(-34, -32, -34), v(-52, -54, -52)], spin: 1.3, nearArm: { to: 'ball', grip: [4, 12], bend: [-1, 0.2] }, farArm: { to: [v(26, 32, 26), -30], hand: 'open', bend: [1, 0.2], layer: behind }, mouth: 'smile' },
        { dip: -4, lean: 7, stretch: 3, near: [8, 23, 24], far: [-15, 17, 60], ball: [v(16, 22, 16), v(-70, -69, -70)], spin: 1.8, nearArm: { to: 'ball', grip: [-9, 14], bend: [-1, 0.1] }, farArm: { to: [28, -18], hand: 'open', ...(back && { layer: behind }) }, mouth: 'smile' },
        { dip: -1, lean: 15, tilt: v(9, 10, 0), head: v(5, 6, 0), near: [-3, 17, 32], far: [-19, 12, 56], nearArm: { to: [v(68, 62, 66), v(-34, -36, -38)], bend: [-0.3, -1], flex: 50, layer: behind }, farArm: { to: [27, 2], hand: 'open', ...(back && { layer: behind }) }, mouth: 'smile' },
        { dip: 0, lean: 6, near: [-8, 7, 30], far: [9, 10, 30], nearArm: { to: [v(58, 52, 56), -14], bend: [-0.3, -1], flex: 40, layer: behind }, farArm: { to: [24, 10], hand: 'fist' }, mouth: 'smile' },
        { dip: 17, lean: 11, near: [-22, 0, 0], far: [23, 0, 0], nearArm: { to: [v(-15, 14, -15), 20], hand: 'fist', ...(back && { layer: 'over' as const }) }, farArm: { to: [24, 18], hand: 'fist' }, mouth: 'smile' },
      ];
    case 'rebound':
      return [
        { dip: 16, lean: 9, near: [-21, 0, 0], far: [21, 0, 0], nearArm: { to: [-16, 18], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: { to: [20, 14], hand: 'open' } },
        { dip: -3, lean: 3, stretch: 2, near: [-10, 5, 42], far: [13, 11, 30], ball: [v(8, 14, 8), -76], nearArm: nearUp([v(9, 6, 9), -68]), farArm: farUp([v(6, 12, 6), -68]), mouth: 'parted' },
        { dip: -3, lean: 3, stretch: 2, near: [-10, 6, 46], far: [14, 13, 32], ball: [v(8, 14, 8), -69], spin: 0.9, nearArm: nearHigh, farArm: farHigh, mouth: 'parted' },
        { dip: 4, lean: 4, near: [-20, 4, 26], far: [20, 6, 18], ball: [v(6, 24, 28), 17], nearArm: { ...nearBall, bend: [-1, -0.1] }, farArm: { ...farBall, bend: [1, -0.1] } },
        { dip: 15, lean: 7, near: [-26, 0, 0], far: [27, 0, 0], ball: [v(5, 24, 29), 20], nearArm: { ...nearBall, bend: [-1, -0.1] }, farArm: { ...farBall, bend: [1, -0.1] } },
      ];
    case 'contest':
      return [
        { dip: 13, lean: 7, near: [-22, 0, 0], far: [23, 0, 0], nearArm: { to: [-21, 12], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: { ...farUp([24, -26]) } },
        { dip: -3, lean: 6, stretch: 2, near: [-15, 3, 38], far: [11, 7, 34], nearArm: { to: [-25, 4], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: farUp([v(20, 30, 20), -68]), mouth: 'parted' },
        { dip: -4, lean: 7, stretch: 3, near: [-14, 5, 44], far: [10, 9, 40], nearArm: nearUp([v(-4, 16, -4), -66]), farArm: farUp([v(18, 28, 18), -72]), mouth: 'parted' },
        { dip: 13, lean: 7, near: [-23, 0, 0], far: [24, 0, 0], nearArm: nearUp([-19, -20]), farArm: farUp([24, -26]) },
      ];
    case 'steal':
      return [
        { dip: 14, lean: 8, near: [-23, 0, 0], far: [23, 0, 0], nearArm: { to: [-16, 18], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: { to: [24, 12], hand: 'open' } },
        { dip: 20, lean: 22, tilt: v(12, 13, 0), head: v(5, 6, 0), near: [-31, 0, 26], far: [35, 0, 0], nearArm: { to: [-22, 2], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: { to: [v(42, 44, 42), 20], hand: 'open', bend: [0.2, 1] }, mouth: 'parted' },
        { dip: 21, lean: 23, tilt: v(14, 15, 0), head: v(6, 7, 0), near: [-32, 0, 30], far: [36, 0, 0], nearArm: { to: [-24, -5], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: { to: [v(32, 36, 34), 36], hand: 'open', bend: [1, -0.2], flex: 14 }, mouth: 'parted' },
        { dip: 10, lean: 10, near: [-22, 0, 6], far: [24, 0, 0], nearArm: { to: [-14, 20], hand: 'fist', ...(back && { layer: 'over' as const }) }, farArm: { to: [20, 18], hand: 'fist' } },
      ];
    case 'celebrate':
      return [
        { dip: 5, lean: 3, near: [-17, 0, 0], far: [18, 0, 0], nearArm: nearUp([-20, -34], 'fist'), farArm: farUp([22, -34], 'fist'), mouth: 'smile' },
        { dip: -3, lean: 3, stretch: 2, near: [-15, 6, 34], far: [16, 8, 30], nearArm: nearUp([-22, -58], 'fist'), farArm: farUp([25, -58], 'fist'), mouth: 'smile' },
        { dip: 3, lean: 4, near: [-19, 0, 0], far: [20, 0, 0], nearArm: { to: [-15, 22], hand: 'fist', ...(back && { layer: 'over' as const }) }, farArm: farUp([25, -46], 'fist'), mouth: 'smile' },
        { dip: 11, lean: 8, tilt: v(5, 5, 0), near: [-21, 0, 0], far: [22, 0, 0], nearArm: { to: [-19, 16], hand: 'fist', ...(back && { layer: 'over' as const }) }, farArm: { to: [27, 6], hand: 'fist', bend: [0.6, 1] }, mouth: 'smile' },
      ];
    default:
      return [{ nearArm: HANG_NEAR, farArm: HANG_FAR }];
  }
}

/** Low, wide and square, hands working; sliding, the feet reach and close without crossing. */
function defend(a: ChibiLook, view: View, frame: number, moving: boolean): Pose {
  const u = (frame / FRAMES.defend) * 2 * Math.PI;
  const back = view === 'back';
  const over = back ? { layer: 'over' as const } : {};
  const wave = Math.sin(u);
  const step = moving ? Math.max(0, Math.sin(u)) : 0;
  const close = moving ? Math.max(0, -Math.sin(u)) : 0;
  const spread = moving ? 1 - 0.38 * (1 - Math.cos(u)) * 0.5 : 1;
  return solve(a, view, {
    dip: 14 + (moving ? 2 * Math.cos(2 * u) : wave), shift: moving ? 0 : 2 * wave, lean: view === 'side' ? 13 : 7,
    near: [-28 * spread, 6 * close, 0], far: [29 * spread, 6 * step, 0],
    nearArm: { to: [-24 + 3 * wave, 2 - 11 * wave], hand: 'open', bend: [-0.4, 1], ...over },
    farArm: { to: [view === 'side' ? 36 : 28, 1 + 11 * wave], hand: 'open', bend: [0.4, 1] },
  });
}

/** The rugby runner's legs, spine and far arm, moved to this frame, with the near arm pumping against them. */
function run(a: ChibiLook, view: View, beat: number): Pose {
  const q = carryStride(a, view, beat);
  const [dx, dy] = [CENTRE - 4 * RUGBY_CENTRE, FLOOR - 4 * RUGBY_FOOT];
  const move = (p: P): P => [p[0] + dx, p[1] + dy];
  const reach = view === 'side' ? 1 : 0.82;
  const leg = (l: Leg): Leg => {
    const hip = move(l.hip);
    const pull = (p: P): P => [hip[0] + (p[0] - l.hip[0]) * reach, p[1] + dy];
    return { ...l, hip, knee: pull(l.knee), ankle: pull(l.ankle) };
  };
  // The near arm is the far arm half a stride later.
  const other = carryStride(a, view, beat + 6).free;
  const shoulder = move(q.carry.shoulder);
  const back = view === 'back';
  const swing = (end: P): P => sum(shoulder, (end[0] - other.shoulder[0]) * (back ? -1 : 1) - (view === 'front' ? 3 : 0), end[1] - other.shoulder[1]);
  const pump = (from: P, elbow: P, wrist: P, layer: Arm['layer']): Arm => ({ shoulder: from, elbow, wrist, hand: 'fist', aim: along(elbow, wrist), layer });
  return {
    hip: move(q.hip), neck: move(q.neck), near: leg(q.near), far: leg(q.far),
    nearArm: pump(shoulder, swing(other.elbow), swing(other.wrist), back ? 'over' : 'top'),
    farArm: pump(move(q.free.shoulder), move(q.free.elbow), move(q.free.wrist), 'behind'),
    ball: move(q.centre), spin: 0, twist: q.twist ?? 0, tilt: 0, headAngle: 0, headLift: q.headLift ?? 0, hairSway: q.hairSway ?? 0,
  };
}

/** The bounce over the twelve beats: 0 in the hand, 1 on the floor. It leaves the hand pushed and comes back slowing. */
export function bounce(beat: number): number {
  const u = (((beat % 12) + 12) % 12) / 12;
  if (u < 0.12 || u > 0.94) return 0;
  const t = (u - 0.12) / 0.82;
  const floor = (0.5 - 0.12) / 0.82;
  return t < floor ? (t / floor) ** 1.35 : 1 - ((t - floor) / (1 - floor)) ** 0.72;
}

/** One hand on the bounce ahead of him, the other arm up as a guard (standing) or pumping (running). */
function dribble(a: ChibiLook, view: View, beat: number, moving: boolean): Pose {
  const side = view === 'side';
  const base = moving ? run(a, view, beat) : solve(a, view, {
    dip: 11 + Math.round(2 * bounce(beat)), lean: 9, near: [-21, 0, 0], far: [22, 0, 0],
    nearArm: side ? { to: [20, 24] } : { to: [view === 'back' ? -14 : 8, view === 'back' ? 20 : 22], hand: 'open', ...(view === 'back' && { layer: 'over' as const }) },
    farArm: side ? { to: [26, 10], hand: 'open' } : { to: [16, 22] },
  });
  // Waist high at the top; the hand rides it down a little way, waits, and takes it back.
  const down = bounce(beat);
  const top = base.hip[1] - 5;
  const x = base.neck[0] + (side ? 32 : 40);
  const ball: P = [x + (moving ? 3 : 1) * down, top + (FLOOR - 14 - top) * down];
  const wrist: P = [x - 6, Math.min(top - 15 + 11 * Math.min(1, 1.6 * down), ball[1] - 15)];
  const arm = side ? base.nearArm : base.farArm;
  const shoulder = arm.shoulder;
  // Fingers over the top of the ball, then following it down.
  const hand: Arm = { shoulder, elbow: joint(shoulder, wrist, 20.5, [side ? -1 : 0.5, 1]), wrist, hand: 'palm', aim: 14 + 24 * Math.min(1, 2 * down), layer: 'top' };
  return { ...base, ball, spin: 0.4 + down * 1.4, ...(side ? { nearArm: hand } : { farArm: hand }) };
}

/** The joints for a picture. A pure function: the same look and picture, the same pose. */
export function hooperPose(a: ChibiLook, p: HooperPicture): Pose {
  const f = reel(p.anim, p.frame);
  if (p.anim === 'run') return run(a, p.view, f);
  if (p.anim === 'dribble') return dribble(a, p.view, f, p.moving);
  if (p.anim === 'defend') return defend(a, p.view, f, p.moving);
  const t = TIMING[p.anim]?.[f] ?? 0;
  const k = keys(p.anim, p.view);
  const i = Math.min(k.length - 1, Math.floor(t));
  const from = solve(a, p.view, k[i]!);
  return t === i ? from : blend(from, solve(a, p.view, k[i + 1]!), t - i);
}
