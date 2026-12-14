import { MOMENT_ACTIONS, momentPoseAt, TEE, TEED_BALL, TEE_X, type MomentAction } from '../../../art/match/moments';
import { scrumPoseAt } from '../../../art/match/ruck';
import { CENTRE, FOOT, PAINT_FOOT, WIDTH } from '../../../art/prototype/player';
import type { PlayerPicture } from '../../../match/view/playerPicture';
import type { CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type PixelBuffer, type P } from '../chibi/ink';
import { turn } from '../chibi/limbs';
import type { PitchPicture } from './pose';
import { STRIKE, type Strike } from './strike';

const moments: ReadonlySet<string> = new Set(MOMENT_ACTIONS);
export function isMoment(action: PlayerPicture['action']): action is MomentAction {
  return moments.has(action);
}

function reach(shoulder: P, wrist: P, side: number) {
  const dx = wrist[0] - shoulder[0], dy = wrist[1] - shoulder[1];
  const length = Math.max(1, Math.hypot(dx, dy));
  const bend = side * Math.max(2, 11 - length * .22) / length;
  const elbow = sum(shoulder, dx * .5 + dy * bend, dy * .5 - dx * bend);
  return { shoulder, elbow, wrist };
}

/**
 * The point (18, 3) is the toe of the boot drawing, in four-times pixels.
 * Plant the far foot. Swing the toe into the lower rear edge of the oval
 * before the leg rises. A grubber follows through low along the grass.
 */
function strike(q: CarryPose, kind: Strike, frame: number, through: boolean) {
  const low = kind === 'grubberKick', punt = kind === 'kick';
  const leg = q.near;
  const contact = STRIKE[kind];
  const at: P = [4 * (CENTRE + contact.x), 4 * (FOOT + contact.y)];
  q.far.ankle = [62, 4 * FOOT - 10];
  q.far.angle = 0;
  if (frame < 3) {
    // Draw across from the carrying arm. Open both palms on the drop.
    // Drop the shoulder into the kick. The tilted shirt also places the
    // number in its own layer, under the forearm crossing the chest.
    q.tilt = [4, 10, 7][frame]!;
    q.centre = frame === 0 ? [60, 91] : frame === 1 ? [94, 103] : sum(at, -3, -7);
    q.ballAngle = [-42, -60, -77][frame]!;
    const released = frame === 2;
    const near = released ? sum(q.carry.shoulder, 20, 20) : sum(q.centre, 8, 5);
    const far = released ? sum(q.free.shoulder, -9, 17) : sum(q.centre, -10, 4);
    q.carry = reach(q.carry.shoulder, near, -1);
    q.free = reach(q.free.shoulder, far, 1);
    q.nearAngle = released ? 36 : 142;
    q.freeAngle = released ? 134 : 28;
    q.headAngle = frame * 6;
    leg.ankle = frame === 0 ? [60, 133] : frame === 1 ? [50, 117] : [66, 130];
    leg.angle = [12, 48, 25][frame]!;
    leg.knee = [84 + 3 * frame, 118];
    return;
  }
  q.centre = at;
  if (frame === 3 && !through) {
    leg.angle = low ? -5 : punt ? -24 : -14;
    const toe = turn([0, 0], leg.angle)(18, 3);
    leg.ankle = sum(at, -11 - toe[0], 4 - toe[1]);
    leg.knee = [95, low ? 119 : 114];
    q.headAngle = 8;
  } else if (frame === 3) {
    leg.ankle = low ? [110, 128] : punt ? [116, 96] : [115, 112];
    leg.angle = low ? -9 : punt ? -47 : -29;
    leg.knee = [101, low ? 116 : punt ? 96 : 106];
    q.headAngle = -8;
  } else if (frame === 4) {
    leg.ankle = [101, low ? 135 : 123];
    leg.angle = low ? -4 : -14;
    leg.knee = [94, 113];
  }
}

/** The tee is fixed in the texture. Move the body over the support as
 * the backswing begins, then land on the same studs used on the strike. */
function runUp(q: CarryPose, beat: 1 | 2) {
  const plant = beat === 2;
  const shift = (p: P): P => sum(p, plant ? 12 : 6, plant ? -3 : -7);
  q.neck = shift(q.neck);
  q.hip = shift(q.hip);
  if (q.face) q.face = shift(q.face);
  q.headAngle = plant ? 8 : 4;
  q.tilt = plant ? 6 : 9;
  q.near.hip = shift(q.near.hip);
  q.far.hip = shift(q.far.hip);
  q.near.knee = plant ? [88, 116] : [81, 122];
  q.near.ankle = plant ? [55, 119] : [77, 137];
  q.near.angle = plant ? 43 : 17;
  q.far.knee = plant ? [66, 117] : [64, 108];
  q.far.ankle = plant ? [62, 4 * FOOT - 10] : [51, 128];
  const near = shift(q.carry.shoulder), far = shift(q.free.shoulder);
  q.carry = reach(near, sum(near, plant ? 17 : -18, 21), -1);
  q.free = reach(far, sum(far, plant ? -18 : 24, 13), 1);
}

/**
 * Follow the game's authored plant, strike, jump, dive and rise. Its skeleton
 * lives on a 35px ground line. Keep each foot, ball and palm on the field and
 * give the shorter torso and larger head their own collar and shoulder span.
 */
export function momentPose(look: ChibiLook, p: PitchPicture): CarryPose | undefined {
  const { action, frame, possession } = p;
  const bind = action === 'scrumBind' || action === 'scrumHook';
  const down = action === 'down';
  const sample = bind ? { ...scrumPoseAt(action, frame), tilt: 24 } :
    down ? momentPoseAt('dive', 5, possession) : isMoment(action) ? momentPoseAt(action, frame, possession) : null;
  if (!sample) return;
  const { tilt, pose: body } = sample;
  const falling = Math.max(0, Math.cos(tilt * Math.PI / 180));
  const grounded = down || action === 'groundPickup' && (frame === 1 || frame === 2) ||
    action === 'dive' && frame >= 2 || action === 'tryRise' && frame === 0;
  const stature = grounded ? 0 : Math.round(look.stature * falling);
  const point = ([x, y]: readonly [number, number], lift = 0): P =>
    [4 * x, 4 * (y + FOOT - PAINT_FOOT - lift)];
  const hip = sum(point(body.hip), 0, -16 * falling - 2 * stature);
  const neck = sum(point(body.shoulder, stature), 0, -8 - 18 * falling);
  const face = sum(point(body.head, stature), 32, 24 - 6 * falling);
  face[1] = Math.max(34, face[1]);
  const shoulder = turn(neck, tilt);
  const near = shoulder(15, 8), far = shoulder(-15, 8);
  const centre = sum(point(sample.ball, stature), 18, 14);
  const goal = action === 'goalRoutine' || action === 'teeKick';
  if (goal) {
    centre[0] = 4 * (CENTRE + STRIKE.teeKick.x);
    centre[1] = 4 * (FOOT + STRIKE.teeKick.y);
  }
  const diving = down || action === 'dive' || action === 'tryRise';
  const kicking = action === 'kick' || action === 'grubberKick' || action === 'dropKick' || action === 'teeKick';
  const frontFoot = point(body.foot), backFoot = point(body.farFoot);
  const nearHand = point(sample.near, stature);
  const farHand = point(sample.far, stature);
  // Keep the near fingers on the bottom edge of the oval. During a try
  // one palm reaches for the ground as the other brings the ball back up.
  if (possession && !goal && (diving || action === 'groundPickup' || action === 'quickTap')) {
    nearHand[0] = centre[0] + (diving ? -11 : 9);
    nearHand[1] = centre[1] + (diving ? -8 : -3);
  }
  const lifted = action === 'celebrate' || action === 'fistPump' || action === 'chestBump';
  const handsOpen = !!possession || bind || diving || action === 'groundPickup' || action === 'point' || action === 'celebrate';
  if (lifted && frame > 0) {
    nearHand[0] += 11;
    if (!possession) farHand[0] -= 11;
  }
  const q: CarryPose = {
    hip, neck, centre, face, tilt,
    headAngle: tilt * .78,
    near: {
      hip: sum(hip, 7, 1), knee: sum(point(body.knee), 0, -10 * falling - stature),
      ankle: sum(frontFoot, 0, -10), angle: diving ? tilt * .32 : 0,
    },
    far: {
      hip: sum(hip, -7, 1), knee: sum(point(body.farKnee), 0, -10 * falling - stature),
      ankle: sum(backFoot, 0, -10), angle: diving ? tilt * .38 : 0,
    },
    carry: reach(near, nearHand, -1), free: reach(far, farHand, 1),
    nearHand: handsOpen ? 'palm' : 'fist', ...(handsOpen ? { farHand: 'palm' as const } : {}),
    nearAngle: diving ? -6 : lifted ? -30 : 135,
    freeAngle: lifted ? 16 : -20,
    ballAngle: diving ? -12 : -52,
  };
  if (action === 'chestBump' && !possession) {
    // The shared action is also usable without a partner: bring both fists to
    // his own chest so this stays a single-player authored pose.
    const beat = [0, 1, 2, 3, 2, 1][Math.max(0, Math.min(5, Math.floor(frame)))]!;
    q.neck[1] += beat * 2;
    q.carry = reach(near, sum(q.neck, -7, 10 + beat), -1);
    q.free = reach(far, sum(q.neck, 7, 10 + beat), 1);
    q.nearHand = q.farHand = 'fist';
    q.nearAngle = -14;
    q.freeAngle = 166;
    face[1] += beat;
  }
  if (action === 'goalRoutine' && p.runUp) runUp(q, p.runUp);
  if (kicking) strike(q, action, frame, !!p.followThrough);
  return q;
}

/** The tee stays at the spot even when the kicker turns in the follow-through. */
export function tee(pixels: PixelBuffer, p: PlayerPicture) {
  if (p.action !== 'goalRoutine' && p.action !== 'teeKick') return;
  const image = p.action === 'goalRoutine' && p.possession ? TEED_BALL : TEE;
  const x0 = p.teeFlip ? 2 * CENTRE - TEE_X - image.w : TEE_X;
  const scale = pixels.w / WIDTH;
  for (let y = 0; y < image.h; y++) for (let x = 0; x < image.w; x++) {
    const colour = image.get(x, y);
    if (colour.alpha) pixels.fillRect((x0 + x) * scale, (FOOT - 8 + y) * scale, scale, scale, colour.color);
  }
}

/** Keep the same distance-driven feet under an upper-body reaction. */
export function expression(q: CarryPose, p: PlayerPicture) {
  const n = q.neck, near = q.carry.shoulder, far = q.free.shoulder;
  const beat = p.frame % 2;
  if (p.lookUp) {
    q.face = sum(n, 5, -21);
    q.headAngle = -8 * p.lookUp;
  }
  if (p.action === 'handsOnHead') {
    q.carry = reach(near, sum(n, -22, -25 + beat), -1);
    q.free = reach(far, sum(n, 24, -25 + beat), 1);
    q.nearHand = q.farHand = 'palm'; q.nearAngle = -82; q.freeAngle = -92;
  } else if (p.action === 'handsOnHips') {
    q.carry = reach(near, sum(q.hip, -16, -6), -1);
    q.free = reach(far, sum(q.hip, 16, -6), 1);
    q.headLift = 3 + beat;
  } else if (p.action === 'armsFolded') {
    q.carry = { shoulder: near, elbow: sum(near, 1, 17), wrist: sum(far, -12, 9 + beat) };
    q.free = { shoulder: far, elbow: sum(far, 0, 17), wrist: sum(near, 12, 10 + beat) };
  } else if (p.action === 'fend' || p.action === 'tackled' || p.action === 'tackle') {
    const extension = [19, 26, 34, 36, 28, 17][p.frame] ?? 17;
    q.free = reach(far, sum(far, extension, -7), 1);
    q.farHand = 'palm'; q.freeAngle = -48;
    if (!p.possession) {
      q.carry = reach(near, sum(near, extension, 15), 1);
      q.nearHand = 'palm'; q.nearAngle = -17;
    }
  }
}
