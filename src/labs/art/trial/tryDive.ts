import { CENTRE, FOOT } from '../../../art/prototype/player';
import type { CarryPose } from '../chibi/carry';
import { sum, type P } from '../chibi/ink';

export const TRY_LANDING = 8;
const SLIDE_STOP = 13;
const GROUND_BALL = 4 * FOOT - 11;
const between = (a: P, b: P, t: number): P => sum(a, (b[0] - a[0]) * t, (b[1] - a[1]) * t);

/** The airborne runner carries his momentum into the turf and then slows to a
 * stop over the last few pixels. The match's own feet continue underneath. */
export function tryDiveTravel(age: number) {
  const launch = Math.max(0, Math.min(1, (age - 2) / (TRY_LANDING - 2)));
  const slide = Math.max(0, Math.min(1, (age - TRY_LANDING) / (SLIDE_STOP - TRY_LANDING)));
  return 5 * launch ** 2 + 4 * slide * (2 - slide);
}

/** The shadow keeps travelling along the turf as the chest lifts and comes down. */
export function tryDiveLift(age: number) {
  const t = Math.max(0, Math.min(1, (age - 2) / (TRY_LANDING - 2)));
  return 6 * 4 * t * (1 - t);
}

interface DiveBeat {
  tick: number;
  hip: P;
  neck: P;
  face: P;
  ball: P;
  brace: P;
  near: [knee: P, ankle: P, bootAngle: number];
  far: [knee: P, ankle: P, bootAngle: number];
  tilt: number;
  head: number;
  roll: number;
}

const diveBeats: readonly DiveBeat[] = [
  { tick: 2, hip: [71, 106], neck: [95, 76], face: [97, 52], ball: [92, 88], brace: [91, 107],
    near: [[79, 122], [67, 138], 0], far: [[62, 121], [43, 135], 29], tilt: 37, head: 15, roll: -36 },
  { tick: 4, hip: [66, 103], neck: [101, 83], face: [107, 60], ball: [123, 93], brace: [118, 111],
    near: [[44, 114], [25, 125], 38], far: [[44, 100], [27, 110], 64], tilt: 60, head: 22, roll: -23 },
  { tick: 6, hip: [63, 106], neck: [107, 98], face: [111, 77], ball: [151, 108], brace: [135, 116],
    near: [[41, 112], [18, 117], 53], far: [[41, 99], [15, 95], 63], tilt: 79, head: 24, roll: -14 },
  { tick: TRY_LANDING, hip: [63, 127], neck: [106, 124], face: [109, 102], ball: [154, GROUND_BALL], brace: [129, 139],
    near: [[43, 134], [21, 131], 40], far: [[42, 124], [18, 117], 52], tilt: 86, head: 26, roll: -6 },
  { tick: 10, hip: [63, 131], neck: [104, 126], face: [107, 105], ball: [154, GROUND_BALL], brace: [123, 139],
    near: [[43, 139], [22, 131], 38], far: [[42, 130], [19, 121], 46], tilt: 83, head: 25, roll: -6 },
  { tick: SLIDE_STOP, hip: [67, 130], neck: [102, 121], face: [104, 99], ball: [153, GROUND_BALL], brace: [117, 139],
    near: [[55, 139], [31, 133], 33], far: [[47, 133], [26, 123], 44], tilt: 76, head: 20, roll: -6 },
  { tick: 15, hip: [73, 125], neck: [97, 106], face: [99, 84], ball: [134, 127], brace: [108, 139],
    near: [[80, 139], [58, 134], 28], far: [[56, 136], [33, 130], 33], tilt: 55, head: 14, roll: -15 },
  { tick: 17, hip: [76, 111], neck: [89, 81], face: [92, 58], ball: [94, 108], brace: [112, 115],
    near: [[95, 124], [90, 137], 0], far: [[63, 130], [54, 137], 0], tilt: 23, head: 6, roll: -35 },
];

function arm(shoulder: P, wrist: P, bend: number): CarryPose['carry'] {
  const x = wrist[0] - shoulder[0], y = wrist[1] - shoulder[1];
  const length = Math.max(1, Math.hypot(x, y));
  const fold = bend * Math.max(0, 1 - length / 49) / length;
  return { shoulder, elbow: sum(between(shoulder, wrist, .5), -y * fold, x * fold), wrist };
}

function keyed(beat: DiveBeat): CarryPose {
  const { hip, neck, face, ball: centre, brace, head: headAngle, tilt, roll: ballAngle } = beat;
  const horizontal = tilt / 90;
  return {
    hip, neck, face, centre, tilt, headAngle, ballAngle,
    carry: arm(sum(neck, -13 + 15 * horizontal, 7 + 2 * horizontal), sum(centre, -11, -8), 15),
    free: arm(sum(neck, 12 - 17 * horizontal, 7 - 8 * horizontal), brace, 22),
    near: { hip: sum(hip, -7, 4), knee: beat.near[0], ankle: beat.near[1], angle: beat.near[2] },
    far: { hip: sum(hip, -7, -4), knee: beat.far[0], ankle: beat.far[1], angle: beat.far[2] },
    nearHand: 'palm', nearAngle: -6, farHand: 'palm', freeAngle: 14 + (90 - tilt) * 1.4,
  };
}

/** Pose interpolation keeps the ball and both attached wrists in drawing
 * space. At the seams the exact incoming stride and upright grip are reused. */
function join(a: CarryPose, b: CarryPose, t: number, back: boolean, turn: boolean): CarryPose {
  const mix = (from: P, to: P) => between(turn ? [8 * CENTRE - from[0], from[1]] : from, to, t);
  const angle = (from: number, to: number) => from + (to - from) * t;
  const face = (p: CarryPose) => p.face ?? sum(p.neck, back ? 4 : 6, -22 + (p.headLift ?? 0));
  const leg = (from: CarryPose['near'], to: CarryPose['near']) => ({
    hip: mix(from.hip, to.hip), knee: mix(from.knee, to.knee), ankle: mix(from.ankle, to.ankle),
    angle: angle(turn ? -from.angle : from.angle, to.angle), ...((t >= .5 ? to.rear : from.rear) && { rear: true as const }),
  });
  const limb = (from: CarryPose['carry'], to: CarryPose['carry']) => ({
    shoulder: mix(from.shoulder, to.shoulder), elbow: mix(from.elbow, to.elbow), wrist: mix(from.wrist, to.wrist),
  });
  return {
    hip: mix(a.hip, b.hip), neck: mix(a.neck, b.neck), face: mix(face(a), face(b)), centre: mix(a.centre, b.centre),
    carry: limb(a.carry, b.carry), free: limb(a.free, b.free), near: leg(a.near, b.near), far: leg(a.far, b.far),
    nearHand: (t >= .5 ? b.nearHand : a.nearHand) ?? 'palm',
    farHand: (t >= .5 ? b.farHand : a.farHand) ?? 'palm',
    freeArmOverShirt: !!(t < .5 ? a.freeArmOverShirt : b.freeArmOverShirt),
    nearAngle: angle(a.nearAngle ?? -6, b.nearAngle ?? -6),
    freeAngle: angle(a.freeAngle ?? 176, b.freeAngle ?? 176),
    ballAngle: angle((a.ballAngle ?? -43) * (turn ? -1 : 1), b.ballAngle ?? -43),
    tilt: angle(a.tilt ?? 0, b.tilt ?? 0), headAngle: angle(a.headAngle ?? 0, b.headAngle ?? 0),
  };
}

export function tryDivePose(age: number, upright: CarryPose, back: boolean, entry?: CarryPose, turn = false) {
  if (age <= 0) return entry ?? upright;
  if (age >= 19) return upright;
  const index = diveBeats.findIndex(beat => beat.tick > age);
  const before = index === 0 ? undefined : diveBeats[index === -1 ? diveBeats.length - 1 : index - 1];
  const after = diveBeats[index];
  const t = (age - (before?.tick ?? 0)) / ((after?.tick ?? 19) - (before?.tick ?? 0));
  return join(before ? keyed(before) : entry ?? upright, after ? keyed(after) : upright, t, back, !before && turn);
}
