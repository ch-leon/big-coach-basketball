import { bentContactArm, contactLeg, type ContactArm } from '../../../art/match/limbs';
import { CONTACT_W, CONTACT_H, standContact, type ContactBody, type ContactPose } from '../../../art/prototype/contact';
import { add, blend, type Point } from '../../../art/prototype/tackle';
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
import type { TrialContactPose } from './hold';

type Facing = 'front' | 'back';
export type Wearer = (p: ContactPlayer) => Uniform;
const radians = Math.PI / 180;

export function pairPose(layout: TrialContactPose, wearer: Wearer, size: Size): ContactPose {
  const pose = standContact(layout, p => wearer(p).look);
  if (size !== 88) return pose;
  if (layout.finish) return finishPose(pose, layout.finish);
  function crouch(a: ContactBody, load: number, tuck: number, drop: number, lookAside = 0): ContactBody {
    if (!load) return a;
    const p = a.pose;
    const hip = add(p.hip, 0, drop * load * .55);
    const toward = a.left && a.role !== 'far' ? -1 : 1;
    const dx = tuck * load, dy = drop * load;
    // Fold both knees into the load and leave the soles and hands on their marks.
    const knee = contactLeg(add(hip, 2, 0), add(p.knee, 2.5 * toward * load, 0), p.foot).knee;
    const farKnee = contactLeg(add(hip, -2, 0), add(p.farKnee, 2 * toward * load, 0), p.farFoot).knee;
    return { ...a, pose: { ...p, hip, knee, farKnee, shoulder: add(p.shoulder, dx, dy), head: add(p.head, dx + lookAside * load, dy) },
      arms: a.arms.map(arm => ({ shoulder: add(arm.shoulder, dx, dy), elbow: add(arm.elbow, dx * .5, dy * .5), hand: arm.hand })) };
  }
  const brace = layout.brace ?? 0;
  const joined = layout.joinedBrace;
  if (!brace && !joined) return pose;
  return { ...pose, carrier: crouch(pose.carrier, brace, -1.25, 3), defenders: pose.defenders.map((d, i) => {
    if (i === 0) return crouch(d, brace, -.5, 3.75);
    const load = joined?.[i] ?? 0;
    // Open a lane for each head while the hands keep the authored grip on the runner.
    if (d.role === 'low') return crouch(d, load, 3, 4.5, 2);
    if (d.role === 'far') return crouch(d, load, -3, 1.25, -2.5);
    return crouch(d, load, 2, 1, 2);
  }) };
}

function restingFarArm(at: Point, oval?: Point): ContactArm {
  return { shoulder: add(at, 3.25, .25), elbow: oval ? add(oval, 2.5, -2.5) : add(at, 4.75, 3),
    hand: oval ? add(oval, 2.75, 1) : add(at, 3, 6) };
}

function finishPose(pose: ContactPose, finish: NonNullable<TrialContactPose['finish']>): ContactPose {
  const { carrier, defenders } = pose;
  function lean(body: ContactBody, dx: number, dy: number, tilt: number, look = 0): ContactBody {
    return { ...body, tilt: body.tilt + tilt, pose: { ...body.pose,
      shoulder: add(body.pose.shoulder, dx, dy), head: add(body.pose.head, dx + look, dy) },
      arms: body.arms.map(a => ({ shoulder: add(a.shoulder, dx, dy), elbow: add(a.elbow, dx * .5, dy * .5), hand: a.hand })),
    };
  }
  function freeArm(at: Point, rest: ContactArm, side: number, lift: number, weight: number): ContactArm {
    const shoulder = add(at, 3.25 * side, .25);
    const reach = bentContactArm(shoulder, add(at, 10 * side, lift));
    return { shoulder: blend(rest.shoulder, reach.shoulder, weight), elbow: blend(rest.elbow, reach.elbow, weight),
      hand: blend(rest.hand, reach.hand, weight) };
  }

  if (finish.kind === 'dominant') {
    const hit = finish.impact;
    const runner = lean(carrier, -2.5 * hit, -hit, -15 * hit, -1.5 * hit);
    const at = runner.pose.shoulder;
    const rest = restingFarArm(at, add(pose.ball, 4, 3));
    return { ...pose, carrier: { ...runner, arms: [freeArm(at, rest, 1, -4, hit)] },
      defenders: defenders.map(d => {
        const side = Math.sign(at[0] - d.pose.shoulder[0]) || -1;
        const drive = lean(d, side * hit, 2 * hit, 12 * side * hit);
        const { hip, knee, foot } = d.pose;
        return { ...drive, pose: { ...drive.pose,
          knee: contactLeg(add(hip, 2, 0), add(knee, 2 * side * hit, 0), foot).knee } };
      }),
    };
  }
  if (finish.kind === 'steal') {
    // Reach after the ball, then open the empty arm as the new carrier turns away.
    const pull = finish.pull;
    const side = Math.sign(defenders[0]!.pose.hip[0] - carrier.pose.hip[0]) || 1;
    const twist = side * (1 - 2 * pull);
    const runner = lean(carrier, 2 * twist, pull, 13 * twist, twist);
    const at = runner.pose.shoulder;
    const empty = bentContactArm(add(at, -3.25, .5),
      blend(add(pose.ball, 4, 3), add(at, -9 * side, 4), pull * pull));
    const reach = side * (1 - pull);
    return { ...pose, carrier: { ...runner, arms: [freeArm(at, restingFarArm(at), side, -2, pull), empty] },
      defenders: defenders.map((d, i) => i || !reach ? d : lean(d, -3 * reach, 2 * (1 - pull), -17 * reach)) };
  }

  if (finish.kind === 'break') {
    const { drive, recoil } = finish;
    const runner = lean(carrier, 4.25 * drive, -1.5 * drive, 14 * drive, 1.5 * drive);
    const at = runner.pose.shoulder;
    const rest = restingFarArm(at, add(pose.ball, 4, 3));
    return { ...pose, carrier: { ...runner, arms: [freeArm(at, rest, 1, -3, drive)] },
      defenders: defenders.map(d => {
        const away = Math.sign(d.pose.shoulder[0] - carrier.pose.shoulder[0]) || (d.role === 'far' ? -1 : 1);
        // Once the grip slips, the torso rocks away around the same feet.
        const weight = recoil * (1 - d.grip) * (d.role === 'upper' ? 1 : .7);
        return weight ? lean(d, 5 * away * weight, -1.25 * weight, 24 * away * weight, 2 * away * weight) : d;
      }),
    };
  }

  if (!pose.offloadRelease) return pose;
  const throwArm = carrier.arms[carrier.arms.length - 1]!;
  const side = Math.sign(pose.offloadRelease[0] - throwArm.shoulder[0]) || (carrier.left ? -1 : 1);
  const { follow } = finish;
  // The free arm counterbalances the turn. The throwing hand stays on the shared flick.
  const runner = lean(carrier, 2 * side * follow, -.75 * follow, 14 * side * follow, 1.5 * side * follow);
  const at = runner.pose.shoulder;
  const rest = runner.arms.length > 1 ? runner.arms[0]! : restingFarArm(at);
  const throwing = runner.arms[runner.arms.length - 1]!;
  const flick = { ...throwing, elbow: add(throwing.elbow, 1.25 * side * follow, -1.25 * follow) };
  return { ...pose, carrier: { ...runner, arms: [freeArm(at, rest, -side, 1, follow), flick] } };
}

/** Use every joined defender, the recorded grip, fall, ball owner and release. */
export function drawPair(layout: TrialContactPose, wearer: Wearer, facing: Facing, left: boolean, size: Size, showBall = true) {
  const pose = pairPose(layout, wearer, size);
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
  const get = (a: ContactBody, stanceTilt: number) => {
    const { look, kit } = wearer(a.player);
    const c = palette(look, kit);
    return { a, look, kit, c, shade: distant(c), stanceTilt };
  };
  const runner = get(carrier, layout.carrier.tilt), tacklers = defenders.map((d, i) => get(d, layout.defenders[i]!.tilt));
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
    const { a, c, shade, look, stanceTilt } = who, p = a.pose;
    const hip = local(p.hip), shoulder = local(p.shoulder);
    const side = a.left ? -1 : 1;
    const near = (front: boolean) => {
      const foot = local(front ? p.foot : p.farFoot);
      const ankle = sum(foot, 0, -10);
      const knee = sum(local(front ? p.knee : p.farKnee), 0, -4);
      leg(b, { hip: sum(hip, side * (front ? 4 : -4), 0), knee, ankle, angle: stanceTilt * .28, left: a.left },
        front ? c : shade, look, front);
    };
    near(false);
    const { g, f } = tools(b, ...hip, turn([0, 0], stanceTilt));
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
  // Keep the far arm behind the shirt as the break or offload settles.
  if (carrier.arms[0] && (!offloadRelease || carrier.arms.length > 1)) grip(runner, carrier.arms[0], true);
  else grip(runner, restingFarArm(carrier.pose.shoulder, owner === runner && !offloadRelease ? add(pose.ball, 4, 3) : undefined), true);
  figure(runner);
  for (const d of tacklers) {
    if (d !== owner && d.a.arms[1]) grip(d, d.a.arms[1], false);
  }
  if (owner !== runner && carrier.arms[1]) grip(runner, carrier.arms[1], false);
  else if (owner !== runner) arm(runner, sum(shoulder, -13, 2), sum(shoulder, -7, 19), sum(shoulder, 15, 27), runner.c);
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
