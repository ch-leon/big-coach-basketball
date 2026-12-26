// src/match/hoops/view/art/hooper/body.ts — puts a basketball player together. The same
// order of work as the rugby match's drawCarry (labs/art/chibi/carry.ts): limbs, kit and
// head painted at four texels to a match pixel, one ink outline round the lot, then one
// reduction to the 88-pixel art's scale. The head, forearms, ramps, outline and
// reduction are the rugby players' own; the kit is kit.ts and the pose is poses.ts.
import { buildKit, type Kit } from '../../../../../art/match/kit';
import { grasp } from '../../../../../labs/art/chibi/ball';
import { reflected, tiltedFace } from '../../../../../labs/art/chibi/carry';
import { head } from '../../../../../labs/art/chibi/head';
import { ink, palette, tools, PixelBuffer, type Colour, type P, type Ramp } from '../../../../../labs/art/chibi/ink';
import type { ChibiLook } from '../../../../../labs/art/chibi/identity';
import { callingHand, distant, fist, forearm, turn } from '../../../../../labs/art/chibi/limbs';
import { reduce } from '../../../../../labs/art/chibi/scale';
import type { Side } from '../../../court';
import { KIT_BASE, type SideColours } from '../look';
import { BALL_R, bareArm, basketball, hoopsLeg, printNumber, seat, singlet } from './kit';
import { holding, type HooperPicture } from './picture';
import { CENTRE, FLOOR, HEIGHT, hooperPose, WIDTH, type Arm, type Pose } from './poses';

/** A painted frame, in the 88-pixel art's pixels: half a match pixel each. */
export const FRAME_W = WIDTH / 2;
export const FRAME_H = HEIGHT / 2;
/** The point under him on the floor. The frame is symmetrical about it, so turning him doesn't move him. */
export const ORIGIN_X = CENTRE / 2;
export const ORIGIN_Y = FLOOR / 2;

export interface Strip {
  side: Side;
  kit: Kit;
  piping: number;
}
/** Each side's kit as the chibi palette wants it: the singlet, its trim, matching shorts, white socks. */
export function stripFor(side: Side, k: SideColours = KIT_BASE[side]): Strip {
  const base = buildKit(k.jersey, k.trim, 'plain');
  const shorts = buildKit(k.shorts, k.trim, 'plain');
  return { side, kit: { ...base, shorts: k.shorts, shortsShade: shorts.jerseyShade, sock: 0xf4f1f8, sockHoop: k.trim }, piping: k.trim };
}

export interface Hooper {
  look: ChibiLook;
  number: number;
  strip: Strip;
}

/** Points on a frame, in its pixels from the floor point (x along the screen, y up is negative). */
export interface Anchors {
  /** The middle of the ball while he has it, or where his hands would take it. */
  ball: { x: number; y: number };
  nearHand: { x: number; y: number };
  farHand: { x: number; y: number };
  /** The middle of the chest. */
  chest: { x: number; y: number };
  /** The top of his head, for anything floating over him. */
  crown: { x: number; y: number };
}

// A loose guard with the fingers together, seen edge-on across the jersey.
function guardHand(b: PixelBuffer, arm: Arm, c: Colour): void {
  const { f, g, l } = tools(b, 0, 0, turn(arm.wrist, arm.aim));
  const s = c.skin;
  g(s[2], s[0], -3, -3, 1, -5, 7, -6, 12, -3, 13, 1, 10, 5, 5, 5, 2, 7, -2, 4);
  f(s[3], -2, -2, 2, -4, 7, -5, 11, -2, 10, 1, 5, 2, 1, 4, -2, 2);
  f(s[0], 6, 0, 12, 1, 11, 3, 6, 2);
  f(s[1], -2, 3, 4, 3, 6, 0, 7, 4, 2, 6);
  l(s[4], 3, -3, 7, -3);
}

function lowerArm(b: PixelBuffer, arm: Arm, c: Colour, a: ChibiLook): void {
  forearm(b, arm.elbow, arm.wrist, c, a);
  // A fist and an open hand are drawn pointing up, the gripping hand pointing right.
  if (arm.hand === 'fist') fist(b, arm.wrist, arm.aim + 90, c);
  else if (arm.hand === 'guard') guardHand(b, arm, c);
  else if (arm.hand === 'open') callingHand(b, arm.wrist, arm.aim + 90, c);
  else grasp(b, arm.wrist, c, arm.aim);
}
function wholeArm(b: PixelBuffer, arm: Arm, c: Colour, a: ChibiLook): void {
  bareArm(b, arm.shoulder, arm.elbow, c, a);
  lowerArm(b, arm, c, a);
}

/** The head's corner relative to the collar in each view, as the rugby players mount it. */
const GAZE = { front: -26, side: -23, back: -28 } as const;

export interface PaintOptions {
  blink?: boolean;
  /** Reuse of a head painted before (frames.ts keeps them). */
  face?: PixelBuffer;
}

/** The head for a look, turned and wearing an expression, before it is mounted. */
export function hooperHead(h: Hooper, p: HooperPicture, pose: Pose, blink = false): PixelBuffer {
  return head(h.look, colours(h), p.view, pose.hairSway, blink, false, pose.mouth);
}
/** The deepest skin has its own warm ramp, as the other four do in the rugby palette. */
const DEEP: Ramp = [0x2a1620, 0x4a2422, 0x6f3b28, 0x935636, 0xc48350];
function colours(h: Hooper): Colour {
  const c = palette(h.look, h.strip.kit, h.strip.piping, h.strip.kit.shorts);
  return h.look.skin === 0x6d4334 ? { ...c, skin: DEEP } : c;
}

export function paintHooper(h: Hooper, p: HooperPicture, { blink = false, face }: PaintOptions = {}): PixelBuffer {
  const a = h.look;
  const pose = hooperPose(a, p);
  const c = colours(h);
  const dim = distant(c);
  const out = new PixelBuffer(WIDTH, HEIGHT);
  const back = p.view === 'back';
  const { hip, neck, nearArm, farArm } = pose;
  const ball = holding(p);
  // From behind, a ball held in front of him is on the far side of his body.
  const ballBehind = ball && back && nearArm.layer !== 'top' && farArm.layer !== 'top' && nearArm.layer !== 'over';
  if (farArm.layer === 'behind') wholeArm(out, farArm, dim, a);
  // Over the far arm even so: past his side it is the ball that has to be seen.
  if (ballBehind) basketball(out, pose.ball, pose.spin);
  if (nearArm.layer === 'behind') wholeArm(out, nearArm, c, a);
  hoopsLeg(out, pose.far, dim, a, false);
  seat(out, hip, c, a);
  hoopsLeg(out, pose.near, c, a, true);
  singlet(out, hip, neck, c, a, p.view, pose.twist, pose.tilt);
  const down = p.view === 'back' ? 0.46 : 0.52;
  const across = p.view === 'back' ? 0 : p.view === 'side' ? 3 : 2;
  printNumber(out, h.number, [neck[0] + (hip[0] - neck[0]) * down + across, neck[1] + (hip[1] - neck[1]) * down], c.top, c.trim, p.left, pose.tilt);
  if (ball && !ballBehind && nearArm.layer === 'over') basketball(out, pose.ball, pose.spin);
  if (farArm.layer === 'over') wholeArm(out, farArm, c, a);
  if (nearArm.layer === 'over') wholeArm(out, nearArm, c, a);
  if (farArm.layer === 'top') bareArm(out, farArm.shoulder, farArm.elbow, c, a);
  if (nearArm.layer === 'top') bareArm(out, nearArm.shoulder, nearArm.elbow, c, a);

  const straight = face ?? hooperHead(h, p, pose, blink);
  const top: P = [neck[0] + GAZE[p.view], neck[1] - 54 + pose.headLift];
  if (pose.headAngle) tiltedFace(out, straight, [top[0] + 30, top[1] + 32], false, pose.headAngle);
  else out.blit(straight, 2 * Math.round(top[0] / 2), 2 * Math.round(top[1] / 2));

  if (ball && !ballBehind && nearArm.layer !== 'over') basketball(out, pose.ball, pose.spin);
  if (farArm.layer === 'top') lowerArm(out, farArm, c, a);
  if (nearArm.layer === 'top') lowerArm(out, nearArm, c, a);
  out.outline(ink);
  const sprite = reduce(out, 2);
  return p.left ? reflected(sprite) : sprite;
}

/** Where the ball, hands, chest and crown are in a frame. Cheap: nothing is painted. */
export function hooperAnchors(a: ChibiLook, p: HooperPicture): Anchors {
  const q = hooperPose(a, p);
  const at = ([x, y]: P): { x: number; y: number } => ({ x: ((p.left ? -1 : 1) * (x - CENTRE)) / 2, y: (y - FLOOR) / 2 });
  return {
    ball: at(q.ball), nearHand: at(q.nearArm.wrist), farHand: at(q.farArm.wrist),
    chest: at([(q.neck[0] + q.hip[0]) / 2, q.neck[1] + 18]), crown: at([q.neck[0] + 4, q.neck[1] - 48]),
  };
}

/** The loose ball's own cell, the same drawing the hands hold. */
export const BALL_CELL = 2 * Math.ceil((BALL_R + 4) / 2);
export const BALL_TURNS = 12;
/** One strip of the ball turning, BALL_TURNS cells of BALL_CELL square. */
export function paintBasketball(): PixelBuffer {
  const strip = new PixelBuffer(BALL_CELL * BALL_TURNS, BALL_CELL);
  for (let i = 0; i < BALL_TURNS; i++) {
    const b = new PixelBuffer(2 * BALL_CELL, 2 * BALL_CELL);
    basketball(b, [BALL_CELL, BALL_CELL], (i / BALL_TURNS) * Math.PI);
    strip.blit(reduce(b, 2), i * BALL_CELL, 0);
  }
  return strip;
}
