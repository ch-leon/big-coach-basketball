// The Player study's standing carry. Every joint is in the 4× drawing's local pixels.
import { drawText, textWidth } from '../../../art/match/font';
import { buildKit, luminance, type Kit } from '../../../art/match/kit';
import { drawLivePlayer } from '../../../art/match/livePlayer';
import { appearanceFor, CENTRE, FOOT, HEIGHT, WIDTH, type Appearance, type Facing } from '../../../art/prototype/player';
import { ball, grasp, rearGrip } from './ball';
import { showEffort, type Effort } from './effort';
import { head } from './head';
import { PixelBuffer, cloth, ink, palette, studyPearl, sum, tools, type P } from './ink';
import { referenceLook, type Carrier, type ChibiLook } from './identity';
import { jersey } from './jersey';
import { callingHand, distant, fist, forearm, leg, pointingHand, tuckedArm, turn, upperArm, type Leg } from './limbs';
import { littleHead } from './mini';
import { reduce } from './scale';

export { CARRIERS, type Carrier } from './identity';
export type Resolution = 44 | 88 | 176;

const harbour = buildKit(0x263f73, 0xe43146, 'v');
const X = 4 * CENTRE;
const Y = 4 * FOOT;

export function releasedCarry({ id, position }: Carrier): PixelBuffer {
  return drawLivePlayer(appearanceFor(id, position), harbour, 'carry', 0, 'front', true, -1);
}

export function stance(a: Appearance, crouch: boolean, facing: Facing) {
  const w = a.build === 'stocky' ? 4 : a.build === 'lean' ? -2 : 0;
  const dip = crouch ? 9 : 0, lean = crouch ? 10 : 3;
  const hip: P = [X, 98 + dip - 2 * a.stature];
  const neck = sum(hip, lean, -39);
  const limb = (side: -1 | 1): Leg => ({
    ...(facing === 'back' && { rear: true as const }),
    hip: sum(hip, side * (8 + 0.5 * w), 1),
    knee: [X + side * (14 + w) + (facing === 'back' ? 1 : 5), hip[1] + 20 + a.stature - dip * 0.28],
    ankle: [X + side * (16 + w), Y - (side === -1 ? 11 : 13)],
    angle: 0,
  });
  // Keep the front hand on the same part of the oval as the chest turns.
  const side = facing === 'side';
  const centre = sum(hip, side ? 12 : facing === 'back' ? -20 - w : -19 - w + lean * 0.5, -11);
  const farShoulder = sum(neck, side ? 8 : 18 + w, 9);
  const shoulder = sum(neck, side ? -8 : -20 - w, 9);
  return {
    hip, neck, centre, near: limb(-1), far: limb(1),
    carry: facing === 'back' ? rearGrip(shoulder, centre) : { shoulder, elbow: sum(centre, side ? -22 : -13, -4), wrist: sum(centre, -8, 8) },
    free: { shoulder: farShoulder, elbow: sum(farShoulder, 7, 18), wrist: sum(farShoulder, 9, 32) },
  };
}

export function chibiCarry({ id, position }: Carrier, resolution: Resolution): PixelBuffer {
  return drawCarry(referenceLook(id, position), { resolution, crouch: position === 'hooker' }).pixels;
}

export type CarryPose = ReturnType<typeof stance> & {
  /** Accessories sit above the jersey and under the gripping hand. */
  equipment?: (out: PixelBuffer) => void;
  twist?: number;
  backswing?: number;
  freeAngle?: number;
  nearAngle?: number;
  nearHand?: 'fist' | 'palm';
  farHand?: 'fist' | 'palm' | 'point' | 'signal';
  ballAngle?: number;
  /** Keep both arms visible for two-handed gathers and the touch judge's flag carry. */
  freeArmOverShirt?: boolean;
  headLift?: number;
  hairSway?: number;
  mouth?: ChibiLook['restingMouth'];
  effort?: Effort;
  /** A lean or fall rotates the collar and the face as independent rigid pieces. */
  tilt?: number;
  face?: P;
  headAngle?: number;
  /** Head turned to profile on square shoulders, toward or away from the sprite's own right. */
  look?: 'ahead' | 'behind';
};

export interface CarryOptions {
  pose?: CarryPose;
  possession?: boolean;
  reverseLegs?: boolean;
  blink?: boolean;
  resolution: Resolution;
  /** Optional fixture-local reuse of an unrotated, full-detail head. */
  face?: PixelBuffer;
  facing?: Facing;
  left?: boolean;
  crouch?: boolean;
  kit?: Kit;
  piping?: number;
  shorts?: number;
}

/**
 * The outer line must fit even on a tall player at the top of a bounce.
 * Limit only the head offset. Moving the whole stance would lift the boots
 * or detach the passing hand from its ball.
 */
export function mountHead(out: PixelBuffer, face: PixelBuffer, at: P, resolution: Resolution) {
  const step = out.w / resolution;
  const block = face.w === 15 ? 4 : 1;
  let pixel = 3;
  while (pixel < face.data.length && !face.data[pixel]) pixel += 4;
  const first = pixel < face.data.length ? pixel : -1;
  const top = Math.floor(first / (4 * face.w)) * block;
  const x = Math.round(at[0] / step) * step;
  const safeRow = Math.ceil((2 * step - top) / step);
  const y = Math.max(safeRow, Math.round(at[1] / step)) * step;
  if (block === 1) out.blit(face, x, y);
  else {
    for (let v = 0; v < face.h; v++) {
      for (let u = 0; u < face.w; u++) {
        const { color, alpha } = face.get(u, v);
        if (alpha) out.fillRect(x + u * block, y + v * block, block, block, color);
      }
    }
  }
  return [x, y] as P;
}

export function reflected(b: PixelBuffer) {
  const out = new PixelBuffer(b.w, b.h);
  const from = b.words ?? new Uint32Array(b.data.slice().buffer);
  const to = out.words!;
  for (let row = 0; row < from.length; row += b.w) {
    let source = row + b.w - 1;
    for (let i = row; source >= row; i++, source--) to[i] = from[source];
  }
  return out;
}

/** Letter after turning. Even a double-digit bench number gets a full 3 × 5 grid per digit at 1×. */
function shirtNumber(pixels: PixelBuffer, number: number, at: P, shirt: number, left: boolean) {
  const label = String(number);
  const scale = pixels.w / WIDTH;
  const dx = label.length === 1 ? scale : Math.ceil(0.75 * scale);
  const span = textWidth(label) * dx;
  const start = Math.round(at[0] * scale - span / 2);
  // Mirror the whole box, not individual strokes. Round once for both directions.
  const x0 = left ? pixels.w - start - span : start;
  const y0 = Math.round((at[1] - 2.5) * scale);
  const light = luminance(shirt) < 145;
  const stamp = (colour: number, margin: number) => drawText(label, (x, y) => {
    const x1 = x0 + x * dx;
    const y1 = y0 + y * scale;
    for (let row = y1 - margin; row < y1 + scale + margin; row++) {
      for (let col = x1 - margin; col < x1 + dx + margin; col++) {
        // Where a double-digit keyline just touches the outside of a narrow
        // waist, the outer edge already has an outline. Never paint on grass.
        if (pixels.get(col, row).alpha) pixels.set(col, row, colour);
      }
    }
  });
  if (scale > 1) stamp(light ? 0x23192c : 0xfff7dc, 1);
  stamp(light ? 0xfff9df : 0x24192c, 0);
}

/** Spin the authored head around its centre. Preserve the hand-pixelled native face. */
export function tiltedFace(b: PixelBuffer, face: PixelBuffer, centre: P, left: boolean, tilt: number) {
  const scale = 64 / face.h;
  const cos = Math.cos(tilt * Math.PI / 180), sin = Math.sin(tilt * Math.PI / 180);
  const x0 = Math.round(centre[0]), y0 = Math.round(centre[1]);
  const radius = tilt ? 45 : 32;
  for (let dy = -radius; dy < radius; dy++) for (let dx = -radius; dx < radius; dx++) {
    const vx = (dx + .5) * cos + (dy + .5) * sin;
    const vy = (dy + .5) * cos - (dx + .5) * sin;
    const p = face.get(face.w / 2 + (left ? -vx : vx) / scale, face.h / 2 + vy / scale);
    if (p.alpha) b.set(x0 + dx, y0 + dy, p.color);
  }
}

/** Draw the digits before the shoulder wrap, compensating for the final scene flip. */
export function tiltedNumber(b: PixelBuffer, at: P, n: number, shirt: number, left: boolean, tilt: number) {
  const label = String(n), width = textWidth(label), step = n < 10 ? 4 : 3;
  const map = turn(at, tilt);
  const { r } = tools(b, 0, 0, (x, y) => map((left ? -x : x), y));
  drawText(label, (x, y) => r(luminance(shirt) < 145 ? 0xfff9df : ink, (x - width / 2) * step, (y - 2.5) * 4, step, 4));
}

/** Return all attachments in 44 × 42 match space, independent of texture resolution. */
export function drawCarry(a: ChibiLook, {
  resolution, pose, face: preparedFace, possession = true, reverseLegs = false, blink = false, facing = 'front', left = false, crouch = false, kit, piping, shorts,
}: CarryOptions) {
  const { hip, neck, centre, near, far, carry, free } = pose ?? stance(a, crouch, facing);
  const out = new PixelBuffer(4 * WIDTH, 4 * HEIGHT);
  const c = kit ? palette(a, kit, piping, shorts) : palette(a, harbour, studyPearl, studyPearl);
  const shade = distant(c);
  function freeArm(colour: typeof c) {
    upperArm(out, free.shoulder, free.elbow, colour, a);
    forearm(out, free.elbow, free.wrist, colour, a);
    if (pose?.farHand === 'palm') grasp(out, free.wrist, colour, pose.freeAngle ?? 0);
    else if (pose?.farHand === 'signal') callingHand(out, free.wrist, pose.freeAngle ?? 0, colour);
    else if (pose?.farHand === 'point') pointingHand(out, free.wrist, pose.freeAngle ?? 0, colour);
    else fist(out, free.wrist, pose?.freeAngle ?? 176, colour);
  }
  if (!pose?.freeArmOverShirt) freeArm(shade);
  const lower = reverseLegs ? new PixelBuffer(out.w, out.h) : out;
  leg(lower, far, shade, a, false);
  const { f, g } = tools(lower, ...hip);
  const w = a.build === 'stocky' ? 20 : a.build === 'lean' ? 15 : 17;
  g(c.pants[1], ink, -w, -6, w - 2, -5, w, 5, 9, 12, -11, 11, -w, 5);
  f(c.pants[2], -w + 5, -4, w - 3, -4, w - 2, 5, 9, 9, -9, 8);
  leg(lower, near, c, a, true);
  if (reverseLegs) out.blit(reflected(lower), 2 * X - out.w, 0);
  // Keep the grip behind the shirt. Only the returning elbow clears the ribs.
  const tucked = facing === 'back' && possession && !pose?.nearHand;
  if (tucked) tuckedArm(out, carry, c, a, pose?.backswing);
  jersey(out, hip, neck, c, a, facing, pose?.twist, pose?.tilt);
  if (pose?.tilt && facing === 'back' && a.number !== undefined) {
    tiltedNumber(out, [(neck[0] + hip[0]) / 2, (neck[1] + hip[1]) / 2], a.number, c.top[2], left, pose.tilt);
  }
  if (pose?.freeArmOverShirt) freeArm(c);
  if (!tucked) upperArm(out, carry.shoulder, carry.elbow, c, a);

  const turned = pose?.look ? 'side' : facing;
  const behind = pose?.look === 'behind';
  const gaze = behind ? -37 : turned === 'side' ? -23 : turned === 'back' ? -28 : -26;
  const straight = resolution === 44 ? littleHead(a, c, turned, blink) : preparedFace ?? head(a, c, turned, pose?.hairSway, blink, false, pose?.mouth);
  const face = behind ? reflected(straight) : straight;
  if (pose?.face) tiltedFace(out, face, pose.face, false, pose.headAngle ?? pose.tilt ?? 0);
  else {
    const at = mountHead(out, face, sum(neck, gaze, -54 + (pose?.headLift ?? 0)), resolution);
    if (pose?.effort && facing !== 'back' && !pose.look) showEffort(out, at, c, facing, pose.effort, blink, resolution === 44);
  }

  pose?.equipment?.(out);
  if (!tucked) {
    if (possession) ball(out, centre, pose?.ballAngle ?? -43);
    forearm(out, carry.elbow, carry.wrist, c, a);
    if (pose?.nearHand === 'fist') fist(out, carry.wrist, pose.nearAngle ?? 176, c);
    else grasp(out, carry.wrist, c, pose?.nearAngle ?? -6);
  }
  // Turn about the foot point before reduction. Otherwise equally close shades
  // break ties in reverse order and the planted boot shimmers during a pass.
  const drawing = reverseLegs ? new PixelBuffer(out.w, out.h) : out;
  if (reverseLegs) drawing.blit(reflected(out), 2 * X - out.w, 0);
  const torsoX = (x: number) => reverseLegs ? 2 * X - x : x;
  drawing.outline(ink);
  const sprite = resolution === 176 ? drawing : reduce(drawing, resolution === 88 ? 2 : 4);
  // The narrow band on the free wrist falls between rows at native size.
  if (a.tape && resolution === 44) {
    const wx = Math.floor(torsoX(free.wrist[0]) / 4), wy = Math.floor(free.wrist[1] / 4);
    sprite.fillRect(wx - 1, wy - 2, 3, 1, cloth[3]);
    sprite.set(wx - 1, wy - 2, cloth[1]);
  }
  // The match sprite origin is a point on the continuous tile, not a pixel index.
  const point = ([x, y]: P): P => [(left ? out.w - torsoX(x) : torsoX(x)) / 4, y / 4];
  const pixels = left ? reflected(sprite) : sprite;
  if (!pose?.tilt && facing === 'back' && a.number !== undefined) {
    // The shoulder moves ahead of the waist in a sprint. Follow the centre of
    // the shirt at the printed line so both digits stay on the back.
    const dy = Math.min(23, (hip[1] - neck[1]) * .64);
    const x = neck[0] + (hip[0] - neck[0]) * dy / Math.max(1, hip[1] - neck[1]);
    shirtNumber(pixels, a.number, [torsoX(x) / 4, (neck[1] + dy) / 4], c.top[2], left);
  }
  const anchors = {
    ground: point([X, Y]), neck: point(neck), carryingHand: point(carry.wrist),
    freeHand: point(free.wrist), heldBall: point(centre),
  };
  return { pixels, anchors };
}
