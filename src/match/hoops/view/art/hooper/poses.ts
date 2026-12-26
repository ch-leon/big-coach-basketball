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
import { FRAMES, reel, type HooperPicture, type HoopsAnim, type View } from './picture';

/** The drawing: room to stretch both arms and the ball over the biggest man's head. */
export const WIDTH = 224;
export const HEIGHT = 240;
/** Where he stands: the middle of the frame and the floor under his soles. */
export const CENTRE = 112;
export const FLOOR = 220;

export type HandShape = 'fist' | 'palm' | 'open' | 'guard';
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
  /** Sat with his hips this far off the floor, whatever his height. */
  sat?: number;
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
  const hip: P = [CENTRE + (k.shift ?? 0), k.sat !== undefined ? FLOOR - k.sat : FLOOR - 50 - 2 * a.stature + (k.dip ?? 0)];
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
  dunkOne: [0, 1, 2, 2.5, 3],
  dunkTwo: [0, 1, 2, 2.5, 3],
  dunkMill: [0, 1, 2, 3, 4, 5, 6, 6.5, 7],
  dunkLegs: [0, 1, 2, 3, 4, 5, 5.5, 6],
  dunkBack: [0, 1, 2, 2.5, 3],
  dunkHang: [0, 1, 1.5, 2, 2.5, 3, 4, 4.5],
  lob: [0, 1, 2, 3],
  cower: [0, 1],
  floored: [0, 1, 2, 3],
  swagger: [0, 1, 2, 3, 4, 5, 6, 7],
  spent: [0, 0.5, 1, 0.5],
  lane: [0, 1, 2, 3],
  seat: [0, 1, 2, 3],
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
  /** Over the top of the ring with the arm driving down through it. */
  const slam = (k: Key): Key => ({ dip: -1, lean: 15, tilt: v(9, 10, 0), head: v(6, 6, 0), ball: [v(50, 54, 50), -26], spin: 1.8, mouth: 'smile', ...k });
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
    // ── The show ──
    // Up with it in one hand: rising, cocked behind the ear, spread like a star, and slammed from above the ring.
    case 'dunkOne':
      return [
        { dip: -2, lean: 5, near: [13, 24, 0], far: [-10, 8, 48], ball: [v(-34, -28, -40), v(14, 14, 12)], nearArm: { to: 'ball', grip: [v(2, 2, 6), -12], bend: [-1, 0.3], ...(back && { layer: 'over' as const }) }, farArm: { to: [27, -12], hand: 'open', ...(back && { layer: behind }) }, mouth: 'parted' },
        { dip: -4, lean: -4, stretch: 3, tilt: v(-9, -10, 0), head: v(-6, -6, 0), near: [16, 30, 14], far: [-18, 24, 70], ball: [v(-40, -38, -40), v(-50, -52, -50)], spin: 1.3, nearArm: { to: 'ball', grip: [5, 12], bend: [-1, 0.2] }, farArm: { to: [v(32, 38, 32), -26], hand: 'open', bend: [1, 0.2], layer: behind }, mouth: 'smile' },
        { dip: -4, lean: 1, stretch: 3, near: [-37, 24, 40], far: [37, 26, -24], ball: [v(-26, -22, -26), -71], spin: 1.1, nearArm: { to: 'ball', grip: [4, 13], bend: [-1, 0.1] }, farArm: { to: [42, -22], hand: 'open', bend: [1, 0.1], ...(back && { layer: behind }) }, mouth: 'smile' },
        slam({ near: [-8, 22, 48], far: [-20, 16, 66], nearArm: { to: 'ball', grip: [-11, -9], bend: [-0.3, -1], aim: 48, ...(back && { layer: behind }) }, farArm: { to: [16, 24], hand: 'fist', ...(back && { layer: behind }) } }),
      ];
    // Two hands: rising, balled up (for a spin or a flip), cocked right behind the head, slammed.
    case 'dunkTwo':
      return [
        { dip: -2, lean: 4, near: [13, 24, 0], far: [-10, 8, 48], ball: [v(20, 30, 32), v(14, 12, 10)], nearArm: nearBall, farArm: farBall, mouth: 'parted' },
        { dip: 4, lean: 10, near: [6, 38, 14], far: [-8, 36, 30], ball: [v(16, 26, 32), v(24, 22, 20)], nearArm: nearBall, farArm: farBall, mouth: 'smile' },
        { dip: -4, lean: -9, stretch: 3, tilt: v(-5, -6, 0), head: v(-5, -5, 0), near: [-6, 28, 66], far: [-20, 26, 76], ball: [v(-12, -22, -12), v(-68, -67, -68)], spin: 1.2, nearArm: { ...nearHigh, grip: [-13, 10] }, farArm: { ...farHigh, grip: [14, 9] }, mouth: 'parted' },
        slam({ near: [4, 26, 30], far: [-10, 22, 52], nearArm: { to: 'ball', grip: [-13, -6], bend: [-0.3, -1], aim: 40, ...(back && { layer: behind }) }, farArm: { to: 'ball', grip: [2, -13], bend: [0.4, -1], aim: 60, layer: behind } }),
      ];
    // A whole circle of the arm: down in front, past the hip, up behind and over.
    case 'dunkMill': {
      const wheel = (x: number, y: number, grip: P, bend: P, over: boolean): Key => ({
        dip: -4, lean: 2, stretch: 2, tilt: v(-5, -6, 0), near: [14, 28, 10], far: [-17, 20, 64], ball: [x, y],
        nearArm: { to: 'ball', grip, bend, ...(back && { layer: over ? ('over' as const) : behind }) }, farArm: { to: [v(32, 38, 32), -20], hand: 'open', bend: [1, 0.2], layer: behind }, mouth: 'smile',
      });
      return [
        { ...wheel(v(26, 34, -30), v(20, 20, 26), [-12, -4], [-0.4, 1], true), dip: -2, mouth: 'parted' },
        wheel(v(4, 16, -30), 44, [-7, -11], [-1, 0.3], true),
        wheel(-28, 52, [2, -13], [-1, 0.2], true),
        wheel(-56, 36, [10, -9], [-1, -0.2], true),
        wheel(-64, 2, [13, 1], [-0.4, -1], true),
        wheel(-52, -36, [9, 10], [-1, -0.4], false),
        wheel(v(-24, -20, -24), -68, [3, 13], [-1, 0.1], false),
        slam({ near: [-8, 22, 48], far: [-20, 16, 66], nearArm: { to: 'ball', grip: [-11, -9], bend: [-0.3, -1], aim: 48, ...(back && { layer: behind }) }, farArm: { to: [16, 24], hand: 'fist', ...(back && { layer: behind }) } }),
      ];
    }
    // From one hand, under a raised knee, to the other.
    case 'dunkLegs': {
      const over = back ? { layer: 'over' as const } : { layer: 'top' as const };
      return [
        { dip: -2, lean: 5, near: [15, 26, -4], far: [-12, 10, 50], ball: [v(-32, -24, -36), 26], nearArm: { to: 'ball', grip: [4, -12], bend: [-1, 0.3], ...over }, farArm: { to: [28, 0], hand: 'open', ...(back && { layer: behind }) }, mouth: 'parted' },
        { dip: -2, lean: 12, near: [26, 42, -10], far: [-18, 12, 58], ball: [v(-22, -14, -26), 54], nearArm: { to: 'ball', grip: [2, -13], bend: [-1, 0.3], ...over }, farArm: { to: [26, 22], hand: 'open', ...(back && { layer: behind }) }, mouth: 'parted' },
        { dip: -2, lean: 16, near: [30, 44, -10], far: [-18, 12, 60], ball: [v(8, 12, 8), 62], nearArm: { to: 'ball', grip: [-12, -8], bend: [-1, 0.3], ...over }, farArm: { to: 'ball', grip: [12, -8], bend: [1, 0.3], ...over }, mouth: 'parted' },
        { dip: -2, lean: 10, near: [22, 40, -4], far: [-18, 14, 60], ball: [46, 44], nearArm: { to: [-22, 14], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: { to: 'ball', grip: [-3, -13], bend: [1, 0.2], ...over }, mouth: 'smile' },
        { dip: -4, lean: 4, stretch: 2, near: [14, 32, 4], far: [-18, 18, 62], ball: [v(60, 60, 60), 4], nearArm: { to: [-26, 4], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: { to: 'ball', grip: [-13, 2], bend: [0.4, 1], ...over }, mouth: 'smile' },
        { dip: -4, lean: 0, stretch: 3, near: [6, 26, 20], far: [-18, 20, 64], ball: [v(30, 30, 30), -70], nearArm: { to: [-28, -8], hand: 'open', ...(back && { layer: 'over' as const }) }, farArm: { to: 'ball', grip: [2, 13], bend: [1, 0.1], ...over }, mouth: 'smile' },
        slam({ near: [-6, 22, 44], far: [-20, 18, 64], nearArm: { to: [-24, 12], hand: 'fist', ...(back && { layer: 'over' as const }) }, farArm: { to: 'ball', grip: [-6, -13], bend: [0.2, -1], aim: 55, ...(back ? { layer: behind } : { layer: 'top' as const }) } }),
      ];
    }
    // Turned away from the ring: swung up from the knees and thrown down behind him.
    case 'dunkBack':
      return [
        { dip: -2, lean: 4, near: [13, 24, 0], far: [-10, 8, 48], ball: [v(20, 30, 32), 16], nearArm: nearBall, farArm: farBall, mouth: 'parted' },
        { dip: 2, lean: 14, near: [10, 32, 6], far: [-14, 26, 50], ball: [v(18, 26, 34), 42], nearArm: { ...nearBall, grip: [-15, -6] }, farArm: { ...farBall, grip: [15, -8] }, mouth: 'smile' },
        { dip: -4, lean: -2, stretch: 3, near: [8, 24, 24], far: [-14, 18, 58], ball: [2, -73], nearArm: nearHigh, farArm: farHigh, mouth: 'smile' },
        { dip: -2, lean: -14, stretch: 2, tilt: v(-8, -9, 0), head: v(-8, -8, 0), near: [16, 24, -8], far: [4, 18, 18], ball: [v(-50, -52, -50), -32], nearArm: { to: 'ball', grip: [11, -9], bend: [0.3, -1], aim: 132, ...(back && { layer: behind }) }, farArm: { to: [28, -14], hand: 'open', bend: [1, 0.2], ...(back && { layer: behind }) }, mouth: 'smile' },
      ];
    // The ball gone and the ring in his hands: legs kicked out in front, then behind, then let go.
    case 'dunkHang': {
      const near = { ...nearUp([v(16, 20, 16), -62], 'palm'), aim: -70, layer: behind };
      const far = { ...farUp([v(4, 8, 4), -62], 'palm'), aim: -100 };
      return [
        { ...slam({ near: [4, 26, 30], far: [-10, 22, 52], nearArm: { to: [v(58, 62, 58), -44], bend: [-0.3, -1], flex: 50, layer: behind }, farArm: { to: [26, 4], hand: 'fist', ...(back && { layer: behind }) } }) },
        { dip: -2, lean: -7, stretch: 4, tilt: v(-4, -5, 0), near: [34, 34, -34], far: [28, 22, -22], nearArm: near, farArm: far, mouth: 'smile' },
        { dip: -3, lean: 9, stretch: 4, tilt: v(4, 5, 0), near: [-24, 26, 74], far: [-16, 16, 60], nearArm: near, farArm: far, mouth: 'smile' },
        { dip: -2, lean: 3, near: [-10, 8, 34], far: [10, 11, 30], nearArm: nearUp([-22, -40]), farArm: farUp([24, -40]), mouth: 'smile' },
        { dip: 20, lean: 12, near: [-24, 0, 0], far: [25, 0, 0], nearArm: { to: [v(-18, 12, -18), 22], hand: 'fist', ...(back && { layer: 'over' as const }) }, farArm: { to: [26, 20], hand: 'fist' }, mouth: 'smile' },
        { dip: 2, lean: 4, near: [-19, 0, 0], far: [20, 0, 0], nearArm: { to: [-15, 26], hand: 'fist', ...(back && { layer: 'over' as const }) }, farArm: { to: [20, 26], hand: 'fist' }, mouth: 'smile' },
      ];
    }
    // Going up to meet a lob, and taking it out of the air over his head.
    case 'lob':
      return [
        { dip: 2, lean: 5, near: [12, 18, 6], far: [-10, 6, 44], nearArm: nearUp([-14, -34]), farArm: farUp([20, -38]), mouth: 'parted' },
        { dip: -4, lean: 2, stretch: 3, near: [10, 26, 16], far: [-14, 16, 60], ball: [v(6, 12, 6), -76], nearArm: nearUp([v(9, 12, 9), -70]), farArm: farUp([v(5, 10, 5), -70]), mouth: 'parted' },
        { dip: -4, lean: 2, stretch: 3, near: [12, 28, 14], far: [-15, 18, 62], ball: [v(6, 12, 6), -74], nearArm: nearHigh, farArm: farHigh, mouth: 'parted' },
        { dip: -4, lean: -3, stretch: 3, near: [15, 30, 10], far: [-17, 22, 66], ball: [v(-4, -4, -4), -74], nearArm: nearHigh, farArm: farHigh, mouth: 'smile' },
      ];
    // Under it all, with his arms over his head.
    case 'cower':
      return [-2, 2].map((shift): Key => ({
        dip: 24, shift, lean: 9, nod: 5, near: [-24, 0, 0], far: [24, 0, 0], mouth: 'parted',
        nearArm: { to: [v(6, 8, 6), -46], hand: 'open', bend: [-1, -0.2], aim: -30, layer: 'top' }, farArm: { to: [v(-2, 6, -2), -48], hand: 'open', bend: [1, -0.2], aim: -150, layer: 'top' },
      }));
    // Knocked off his feet, sat there wondering what happened, and getting up again.
    case 'floored':
      return [
        { dip: 14, lean: -20, near: [30, 26, -40], far: [36, 12, -30], tilt: v(-8, -8, 0), nearArm: { to: [-34, -8], hand: 'open', bend: [-0.4, 1], ...(back && { layer: 'over' as const }) }, farArm: farUp([30, -26]), mouth: 'parted' },
        { sat: 15, lean: -11, near: [30, 1, -55], far: [40, 3, -60], head: v(6, 6, 0), nearArm: { to: [-24, 32], hand: 'palm', ...(back && { layer: 'over' as const }) }, farArm: { to: [14, 34], hand: 'palm' }, mouth: 'parted' },
        { sat: 15, lean: -9, near: [30, 1, -55], far: [40, 3, -60], head: v(-6, -6, 0), nearArm: { to: [-24, 32], hand: 'palm', ...(back && { layer: 'over' as const }) }, farArm: { ...farUp([v(12, 14, 12), -26]) }, mouth: 'parted' },
        { dip: 24, lean: 18, near: [-24, 0, 14], far: [26, 0, 0], nearArm: { to: [-10, 36], hand: 'palm', ...(back && { layer: 'over' as const }) }, farArm: { to: [18, 32], hand: 'palm' }, mouth: 'parted' },
      ];
    // Two frames each of flexing, thumping his chest, pointing, and a hand to his ear for the crowd.
    case 'swagger': {
      const stance = { near: [-22, 0, 0] as Foot, far: [23, 0, 0] as Foot, mouth: 'smile' as const };
      const hip: Hand = { to: [-13, 25], hand: 'fist', bend: [-1, 0.2], ...(back && { layer: 'over' as const }) };
      return [
        { ...stance, dip: 6, lean: 2, nearArm: { to: [-19, -24], hand: 'fist', bend: [-1, 0.9], half: 21 }, farArm: { to: [21, -24], hand: 'fist', bend: [1, 0.9], half: 21, layer: behind } },
        { ...stance, dip: 10, lean: 5, tilt: v(4, 4, 0), nearArm: { to: [-15, -21], hand: 'fist', bend: [-1, 0.7], half: 22 }, farArm: { to: [17, -21], hand: 'fist', bend: [1, 0.7], half: 22, layer: behind } },
        { ...stance, dip: 7, lean: 1, head: v(-4, -4, 0), nearArm: { to: [v(16, 14, 8), 14], hand: 'fist', bend: [-1, 0.6] }, farArm: { to: [30, 10], hand: 'open' } },
        { ...stance, dip: 9, lean: 4, nearArm: { to: [v(-8, 4, -10), 6], hand: 'fist', bend: [-1, 0.4] }, farArm: { to: [30, 6], hand: 'open' } },
        { ...stance, dip: 5, lean: 7, nearArm: hip, farArm: { to: [46, -16], hand: 'fist', bend: [0.1, 1], ...(back && { layer: behind }) } },
        { ...stance, dip: 8, lean: 9, tilt: v(4, 4, 0), nearArm: hip, farArm: { to: [48, -10], hand: 'fist', bend: [0.1, 1], ...(back && { layer: behind }) } },
        { ...stance, dip: 8, lean: 9, head: v(8, 8, 0), nearArm: hip, farArm: { ...farUp([v(18, 20, 18), -28]), bend: [1, 0.4] } },
        { ...stance, dip: 11, lean: 12, head: v(12, 12, 0), nearArm: hip, farArm: { ...farUp([v(17, 19, 17), -30]), bend: [1, 0.4] } },
      ];
    }
    // Bent over with his hands on his knees, getting his breath.
    case 'spent':
      return [0, 1].map((u): Key => ({
        dip: 13 + 2 * u, lean: 19, stretch: -7 - 2 * u, nod: 5 + u, near: [-22, 0, 0], far: [23, 0, 0], mouth: 'parted',
        nearArm: { to: [v(-13, 0, -13), 32 - u], half: 17.5, bend: [-1, 0], ...(back && { layer: 'over' as const }) }, farArm: { to: [v(4, 4, 8), 33 - u], half: 17.5, bend: [1, 0], ...(back && { layer: behind }) },
      }));
    // Along the key for a free throw: two frames waiting, down and wide as the shooter sets himself, and up on his toes for it.
    case 'lane': {
      const wait = (u: number): Key => ({
        dip: 11 + u, shift: 2 * u - 1, lean: 11, near: [-25, 0, 0], far: [27, 0, 0],
        nearArm: { to: [v(-16, 8, -16), 21 - u], hand: 'open', bend: [-1, 0.3], ...(back && { layer: 'over' as const }) }, farArm: { to: [v(20, 26, 20), 18 - u], hand: 'open', bend: [1, 0.3] },
      });
      return [
        wait(0), wait(1),
        { dip: 19, lean: 13, near: [-31, 0, 0], far: [33, 0, 0], nearArm: { to: [-29, 9], hand: 'open', bend: [-0.6, 1], ...(back && { layer: 'over' as const }) }, farArm: { to: [32, 7], hand: 'open', bend: [0.6, 1] } },
        { dip: 5, lean: 9, near: [-25, 0, 22], far: [27, 3, 18], nearArm: nearUp([-24, -20]), farArm: farUp([27, -24]), mouth: 'parted' },
      ];
    }
    // On the bench: sat up watching, two frames, then slumped over his knees.
    case 'seat': {
      const sat = (u: number, slump: boolean): Key => ({
        sat: 33, near: [-14, 0, 0], far: [16, 0, 0], lean: slump ? 13 : 4, stretch: (slump ? -10 : -2) - u, nod: slump ? 6 : 0,
        nearArm: { to: [v(-7, 14, -11), slump ? 24 : 27], half: 17, bend: [-1, 0.2], ...(back && { layer: 'over' as const }) }, farArm: { to: [v(10, 18, 11), slump ? 24 : 27], half: 17, bend: [1, 0.2], ...(back && { layer: behind }) },
      });
      return [sat(0, false), sat(1, false), sat(0, true), sat(1.5, true)];
    }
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

/** Counter the opposite leg. Swing from the shoulder and let the forearm follow
 * a little later. Lengths are the arm painters' 21 and 18 texels in profile.
 * Looking up court, the forward hand recedes beside the shirt. */
function runningArm(shoulder: P, view: View, beat: number, near: boolean, build: ChibiLook['build']): Arm {
  const phase = beat * Math.PI / 6 + (near ? Math.PI : 0);
  const swing = Math.cos(phase + 0.3);
  const arc = build === 'stocky' ? 32 : build === 'lean' ? 40 : 37;
  const lower = (-4 - 31 * Math.cos(phase)) * Math.PI / 180;
  if (view === 'front') {
    // Keep the trailing wrist clear of the shirt as the shoulder turns away.
    const drive = arc * swing / 5;
    const elbow = sum(shoulder, (near ? -5 : 5) + drive, 19 - 2 * Math.abs(swing));
    const wrist = sum(elbow, near ? 13 + swing : 10, 13 * Math.sin(lower) - 1);
    return { shoulder, elbow, wrist, hand: 'fist', aim: along(elbow, wrist) - (near ? 7 : 16), layer: near ? 'over' : 'behind' };
  }
  const upper = (-18 + arc * swing) * Math.PI / 180;
  const across = view === 'side' ? 1 : 0.38;
  const outside = near ? -1 : 1;
  const rear = view === 'back';
  const elbow = sum(shoulder, 21 * Math.sin(upper) * across + (rear ? 8 * outside : 0), 21 * Math.cos(upper));
  const wrist = sum(elbow, 18 * Math.cos(lower) * (rear ? 0.5 : across), 18 * Math.sin(lower));
  return { shoulder, elbow, wrist, hand: 'fist', aim: along(elbow, wrist), layer: near && !rear ? 'over' : 'behind' };
}

/** Use the shared stride for the boots and spine. Both arms are free. */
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
  return {
    hip: move(q.hip), neck: move(q.neck), near: leg(q.near), far: leg(q.far),
    nearArm: runningArm(move(q.carry.shoulder), view, beat, true, a.build),
    farArm: runningArm(move(q.free.shoulder), view, beat, false, a.build),
    ball: move(q.centre), spin: 0, twist: q.twist ?? 0, tilt: 0, headAngle: 0, headLift: q.headLift ?? 0, hairSway: q.hairSway ?? 0,
  };
}

/** The same stride with nothing left in it: bent over it, head down, the arms hanging and hardly swinging. */
function trudge(a: ChibiLook, view: View, beat: number): Pose {
  const q = run(a, view, beat);
  const [dx, dy] = [7, 6];
  const hang = (arm: Arm): Arm => {
    const shoulder = sum(arm.shoulder, dx, dy);
    const wrist = sum(shoulder, (arm.wrist[0] - arm.shoulder[0]) * 0.4, 31);
    const elbow = joint(shoulder, wrist, 17.5, [-1, 0.2]);
    return { ...arm, shoulder, elbow, wrist, aim: along(elbow, wrist) };
  };
  return { ...q, neck: sum(q.neck, dx, dy), nearArm: hang(q.nearArm), farArm: hang(q.farArm), headLift: q.headLift + 5, mouth: 'parted' };
}

/** The bounce over the twelve beats: 0 in the hand, 1 on the floor. It leaves the hand pushed and comes back slowing. */
export function bounce(beat: number): number {
  const u = (((beat % 12) + 12) % 12) / 12;
  if (u < 0.12 || u > 0.94) return 0;
  const t = (u - 0.12) / 0.82;
  const floor = (0.5 - 0.12) / 0.82;
  return t < floor ? (t / floor) ** 1.35 : 1 - ((t - floor) / (1 - floor)) ** 0.72;
}

// From the front the free elbow sits outside the ribs, and the hand comes
// back in. As the ball crosses the middle both hands lower to meet it.
function frontHandle(shoulder: P, side: number, active: boolean, ball: P, hip: P, beat: number, pushWrist?: P): Arm {
  const reach = Math.min(1, Math.abs(ball[0] - CENTRE) / 32);
  const lift = Math.cos(beat * Math.PI / 6) * side;
  const ready: P = [CENTRE + 17 * side, hip[1] - 5];
  const target: P = active
    ? pushWrist ?? [ball[0] - 7 * side, Math.min(ball[1] - 18, hip[1] - 5)]
    : sum(shoulder, (1 + lift) * side, 12 - 2 * lift);
  const wrist = mid(ready, target, reach);
  const out = (wrist[0] - shoulder[0]) * side;
  const bend = mixNum(12, active ? Math.max(out * 0.35 - 6, out - 20) : 14 + lift, reach);
  // Lift the elbow as the forearm turns down through the transfer.
  const liftElbow = active ? 4 * Math.sin(reach * Math.PI) : 0;
  const elbow = sum(shoulder, bend * side, 20 - Math.abs(bend) * 0.23 - liftElbow);
  const aim = 90 + side * reach * (active ? -70 + 36 * bounce(beat) : 106 + 9 * lift);
  return { shoulder, elbow, wrist, hand: active ? 'palm' : 'guard', aim, layer: 'top' };
}

// Both hands ready, the free forearm guarding the bounce. Switch which hand
// follows the ball only at the floor, while both palms are open.
function lowHandle(base: Pose, ball: P, dir: number, beat: number, view: View, pushWrist?: P): Pose {
  const arm = (side: number, shoulder: P): Arm => {
    const active = side === dir;
    if (view === 'front') return frontHandle(shoulder, side, active, ball, base.hip, beat, pushWrist);
    const reach = Math.min(1, Math.abs(ball[0] - CENTRE) / 28);
    // Keep the guard up and the elbow inside the hand. As the ball crosses
    // the chest both hands pass through the same low, relaxed ready pose.
    const profile = view === 'side' && side < 0;
    const lift = Math.cos(beat * Math.PI / 6) * side * (pushWrist ? 1.6 : 1);
    const target: P = active
      ? pushWrist ?? [ball[0] - 5 * side, Math.min(ball[1] - 15, base.hip[1] - 6)]
      : sum(shoulder, profile ? 5 + 4 * lift : (11 + 3 * lift) * side, 12 - 4 * lift);
    const wrist = mid([CENTRE + 16 * side, base.hip[1] - 10], target, reach);
    const guard = active ? 0 : reach;
    // A projected bend towards the ribs avoids flipping the elbow when
    // the hand passes directly below the shoulder.
    const reachX = (wrist[0] - shoulder[0]) * side;
    const dx = side * Math.max(reachX * 0.4 - 7, reachX - 20);
    const bend = mixNum(dx, profile ? -13 + lift * 3 : (lift * 2 - 4) * side, guard);
    const elbow = sum(shoulder, bend, 20 - Math.max(0, Math.abs(bend) - 4) * 0.5);
    const aim = pushWrist && active
      ? 14 + 24 * Math.min(1, 2 * bounce(beat))
      : mixNum(side === 1 ? 30 : 150, side === 1 || profile ? 4 : 176, guard);
    return {
      shoulder, wrist, elbow, hand: active ? 'palm' : 'open',
      aim, layer: 'top',
    };
  };
  return { ...base, ball, spin: 0.4 + bounce(beat) * 1.4, nearArm: arm(-1, base.nearArm.shoulder), farArm: arm(1, base.farArm.shoulder) };
}

/** Load the outside foot, drop the shoulder and spring out the other side.
 * The normal bounce still reaches the floor on beat six, in time with the sound. */
function crossover(a: ChibiLook, view: View, base: Pose, beat: number, from: number): Pose {
  const plant = solve(a, view, {
    dip: 17, lean: from * (6 - beat) * 2, tilt: from * (6 - beat) * 2,
    near: [-34, 0, -6], far: [34, 0, 6], nearArm: HANG_NEAR, farArm: HANG_FAR,
  });
  const body = blend(base, plant, Math.min(1, beat / 4, (12 - beat) / 4));
  const t = Math.max(-1, Math.min(1, (6 - beat) / 4));
  const x = CENTRE + from * t * (view === 'side' ? 32 : 42);
  const ball: P = [x, mixNum(body.hip[1], FLOOR - 14, bounce(beat))];
  return lowHandle(body, ball, beat < 6 ? from : -from, beat, view);
}

/** One hand on the bounce ahead of him, the other arm guarding the bounce. */
function dribble(a: ChibiLook, view: View, beat: number, moving: boolean, handle: HooperPicture['handle']): Pose {
  const side = view === 'side';
  const base = moving ? run(a, view, beat) : solve(a, view, {
    dip: 11 + Math.round(2 * bounce(beat)), lean: 9, near: [-21, 0, 0], far: [22, 0, 0],
    nearArm: HANG_NEAR, farArm: HANG_FAR,
  });
  if (handle === 'cross' || handle === 'reverse') return crossover(a, view, base, beat, handle === 'cross' ? 1 : -1);
  if (handle === 'off' || handle === 'shield') {
    const dir = handle === 'off' ? -1 : 1;
    const x = CENTRE + dir * (side ? 32 : 39);
    const top = base.hip[1] + 4;
    const ball: P = [x, mixNum(top, FLOOR - 14, bounce(beat))];
    return lowHandle(base, ball, dir, beat, view);
  }
  // Push the first two strides out into open court. Stretch the leading foot
  // on the swing, without shifting the point at which it meets the floor.
  if (handle === 'push') {
    for (const leg of [base.near, base.far]) {
      const reach = Math.max(0, leg.ankle[0] - CENTRE) * 0.24;
      leg.ankle = sum(leg.ankle, reach, 0);
      leg.knee = sum(leg.knee, 0.6 * reach, -0.35 * reach);
    }
  }
  // Waist high at the top; the hand rides it down a little way, waits, and takes it back.
  const down = bounce(beat);
  const top = base.hip[1] - 5;
  const x = base.neck[0] + (side ? 32 : 40) + (handle === 'push' ? 9 + 10 * down : 0);
  const ball: P = [x + (moving ? 3 : 1) * down, top + (FLOOR - 14 - top) * down];
  const wristY = Math.min(top - 15 + 11 * Math.min(1, 1.6 * down), ball[1] - 15);
  // Keep the pushing hand through stops, starts and crossover entry, even
  // in profile. On a long push the ball travels beyond the fingertips.
  const wrist: P = [Math.min(x - 8, base.farArm.shoulder[0] + 33), wristY];
  return lowHandle(base, ball, 1, beat, view, wrist);
}

/** The joints for a picture. A pure function: the same look and picture, the same pose. */
export function hooperPose(a: ChibiLook, p: HooperPicture): Pose {
  const f = reel(p.anim, p.frame);
  if (p.anim === 'run') return run(a, p.view, f);
  if (p.anim === 'trudge') return trudge(a, p.view, f);
  if (p.anim === 'dribble') return dribble(a, p.view, f, p.moving, p.handle);
  if (p.anim === 'defend') return defend(a, p.view, f, p.moving);
  const t = TIMING[p.anim]?.[f] ?? 0;
  const k = keys(p.anim, p.view);
  if (p.handle === 'scoop' || p.handle === 'centre') {
    const base = k[0]!;
    const first = p.handle === 'scoop';
    return solve(a, p.view, {
      ...base, ball: [(first ? -19 : 12) - (base.lean ?? 3), first ? 38 : 28],
      nearArm: { to: 'ball', grip: [-14, 1], aim: -12, layer: 'top' },
      farArm: { to: 'ball', grip: [14, 0], aim: 175, layer: 'top' },
    });
  }
  const i = Math.min(k.length - 1, Math.floor(t));
  const from = solve(a, p.view, k[i]!);
  return t === i ? from : blend(from, solve(a, p.view, k[i + 1]!), t - i);
}
