import type { ContactArm } from '../../../art/match/limbs';
import { CONTACT_W, CONTACT_H, standContact, type ContactBody, type ContactPose } from '../../../art/prototype/contact';
import type { Point } from '../../../art/prototype/tackle';
import { contactPlayerKey } from '../../../match/view/contactAnimation';
import type { ContactPlayer } from '../../../match/core/snapshot';
import { tiltedFace, tiltedNumber } from '../chibi/carry';
import { ball, grasp } from '../chibi/ball';
import { head } from '../chibi/head';
import { ink, palette, PixelBuffer, sum, tools, type Colour, type P } from '../chibi/ink';
import { jersey } from '../chibi/jersey';
import { distant, forearm, leg, turn, upperArm } from '../chibi/limbs';
import { littleHead } from '../chibi/mini';
import { reduce } from '../chibi/scale';
import type { Size, Uniform } from './frame';

type Facing = 'front' | 'back';
export type Wearer = (p: ContactPlayer) => Uniform;
const radians = Math.PI / 180;

/** Use every joined defender, the recorded grip, fall, ball owner and release. */
export function drawPair(layout: ContactPose, wearer: Wearer, facing: Facing, left: boolean, size: Size, showBall = true) {
  const pose = standContact(layout, p => wearer(p).look);
  const { carrier, defenders, offloadRelease } = pose;
  const points = [carrier, ...defenders].flatMap(a => [
    ...Object.values(a.pose) as Point[], ...a.arms.flatMap(arm => [arm.shoulder, arm.elbow, arm.hand]),
  ]);
  points.push(pose.ball);
  // Keep the shared pivot. Allocate the 4× buffer only for occupied pixels.
  const x = Math.max(0, Math.floor(Math.min(...points.map(p => p[0]))) - 23);
  const y = Math.max(0, Math.floor(Math.min(...points.map(p => p[1]))) - 14);
  const w = Math.min(CONTACT_W, Math.ceil(Math.max(...points.map(p => p[0]))) + 26) - x;
  const h = Math.min(CONTACT_H, Math.ceil(Math.max(...points.map(p => p[1]))) + 16) - y;
  const b = new PixelBuffer(4 * w, 4 * h);
  const local = ([u, v]: Point): P => [4 * (u - x), 4 * (v - y)];
  const get = (a: ContactBody) => {
    const { look, kit } = wearer(a.player);
    const c = palette(look, kit);
    return { a, look, kit, c, shade: distant(c) };
  };
  const runner = get(carrier), tacklers = defenders.map(get);
  const owner = [runner, ...tacklers].find(w => contactPlayerKey(w.a.player) === contactPlayerKey(pose.owner))!;
  const contact = Math.min(1, Math.max(0, ...defenders.map(d => d.grip)));

  function arm(who: ReturnType<typeof get>, shoulder: P, elbow: P, wrist: P, colour: Colour, angle?: number) {
    upperArm(b, shoulder, elbow, colour, who.look);
    forearm(b, elbow, wrist, colour, who.look);
    grasp(b, wrist, colour, angle ?? (90 + Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]) / radians));
  }
  const grip = (who: ReturnType<typeof get>, a: ContactArm, far: boolean) =>
    arm(who, local(a.shoulder), local(a.elbow), local(a.hand), far ? who.shade : who.c);
  const figure = (who: ReturnType<typeof get>) => {
    const { a, c, shade, look } = who, p = a.pose;
    const hip = local(p.hip), shoulder = local(p.shoulder);
    const side = a.left ? -1 : 1;
    const near = (front: boolean) => {
      const foot = local(front ? p.foot : p.farFoot);
      const ankle = sum(foot, 0, -10);
      const knee = sum(local(front ? p.knee : p.farKnee), 0, -4);
      leg(b, { hip: sum(hip, side * (front ? 4 : -4), 0), knee, ankle, angle: a.tilt * .28, left: a.left },
        front ? c : shade, look, front);
    };
    near(false);
    const { g, f } = tools(b, ...hip, turn([0, 0], a.tilt));
    g(c.pants[1], ink, -17, -6, 14, -6, 17, 6, 11, 11, -13, 10, -17, 4);
    f(c.pants[2], -13, -3, 12, -4, 14, 4, 8, 7, -10, 6);
    near(true);
    // Under pressure the head turns away from the grip. Keep the chin on its own collar.
    const beside = p.shoulder[0] - carrier.pose.shoulder[0];
    const outside = beside < 0 || a.role === 'far' ? -1 : 1;
    const lean = (p.head[0] + 8 - p.shoulder[0]) * 4;
    const push = a === carrier ? -7 * contact : outside * (3 + Math.max(0, 9 - Math.abs(beside))) * a.grip;
    const low = a.role === 'low' || a.role === 'ankle' ? 5 * a.grip : 0;
    const center = sum(shoulder, lean * .75 + push, -29 + low + Math.abs(a.tilt) * .085);
    const neck = sum(shoulder, (center[0] - shoulder[0]) * .53, -6);
    // A small patch of skin links the angled collar to the jaw as the players fall.
    const collar = tools(b, ...neck);
    collar.g(c.skin[1], c.skin[0], -9, -10, 8, -10, 9, 3, 0, 8, -8, 3);
    // A square tackler faces the runner. A chaser comes in facing his way.
    const view = a.left === carrier.left ? facing : facing === 'back' ? 'front' : 'back';
    jersey(b, hip, neck, c, look, view, 0, a.tilt);
    if (view === 'back' && look.number) {
      tiltedNumber(b, [(hip[0] + neck[0]) / 2, (hip[1] + neck[1]) / 2], look.number, c.top[2], left, a.tilt);
    }
    const shut = Math.abs(a.tilt) > (a === carrier ? 45 : 24);
    const face = size === 44 ? littleHead(look, c, view, shut, true) : head(look, c, view, 0, shut, true);
    tiltedFace(b, face, center, a.left, a.tilt);
  };

  // Each far sleeve passes behind the runner. Near forearms hook round the runner last.
  tacklers.sort((u, v) => Number(v.a.role === 'far') - Number(u.a.role === 'far'));
  for (const d of tacklers) {
    if (d.a.arms[0]) grip(d, d.a.arms[0], true);
    figure(d);
  }
  const shoulder = local(carrier.pose.shoulder);
  const oval = sum(local(pose.ball), 16, 12);
  if (carrier.arms[0] && (!offloadRelease || carrier.arms.length > 1)) grip(runner, carrier.arms[0], true);
  else if (owner === runner && !offloadRelease) arm(runner, sum(shoulder, 13, 1), sum(oval, 10, -10), sum(oval, 11, 4), runner.shade);
  else arm(runner, sum(shoulder, 13, 1), sum(shoulder, 19, 12), sum(shoulder, 12, 24), runner.shade);
  figure(runner);
  for (const d of tacklers) {
    if (d !== owner && d.a.arms[1]) grip(d, d.a.arms[1], false);
  }
  if (owner !== runner) arm(runner, sum(shoulder, -13, 2), sum(shoulder, -7, 19), sum(shoulder, 15, 27), runner.c);
  if (offloadRelease) {
    // LiveView supplies the single flying oval, even while the thrower is still in the hold.
    grip(runner, carrier.arms[carrier.arms.length - 1]!, false);
  } else {
    const joint = local(owner.a.pose.shoulder);
    const wrist = sum(oval, -11, 8);
    const start = sum(joint, owner.a.left ? 11 : -11, 2);
    const elbow: P = [(start[0] + wrist[0]) / 2 - 6, (start[1] + wrist[1]) / 2 + 11];
    upperArm(b, start, elbow, owner.c, owner.look);
    if (showBall) ball(b, oval, -29 + owner.a.tilt * .45);
    forearm(b, elbow, wrist, owner.c, owner.look);
    grasp(b, wrist, owner.c, -7);
  }
  b.outline(ink);
  const k = size / 44, reduced = reduce(b, size === 44 ? 4 : 2);
  const frame = new PixelBuffer(CONTACT_W * k, CONTACT_H * k);
  for (let v = 0; v < reduced.h; v++) {
    const start = v * reduced.w * 4;
    frame.data.set(reduced.data.subarray(start, start + reduced.w * 4), ((v + y * k) * frame.w + x * k) * 4);
  }
  return frame;
}
