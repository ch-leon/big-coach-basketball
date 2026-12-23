import { highBallAnchor } from '../../../art/match/moments';
import { CENTRE, FOOT } from '../../../art/prototype/player';
import { BOMB_PLANT_TICKS, type PlayerSnap, type Snapshot } from '../../../match/core/snapshot';
import { clamp, type Vec } from '../../../match/core/vec';
import type { HighCatchLift } from '../../../match/view/bombContest';
import { screenPlayerFacing } from '../../../match/view/screenFacing';
import { stance, type CarryPose } from '../chibi/carry';
import type { ChibiLook } from '../chibi/identity';
import { sum, type P } from '../chibi/ink';
import type { PitchPicture } from './pose';

const rise = [0, 4, 11, 18] as const;
const fall = [18, 15, 9, 2, 0, 0] as const;

/** World pixels above the ground shadow. Stretch into the take, then land
 * under control before returning to the runner's gait. */
export const chibiHighCatchLift: HighCatchLift = (action, frame) => action === 'highReach'
  ? rise[Math.min(frame, rise.length - 1)]! : fall[Math.min(frame, fall.length - 1)]!;

/** Clear the larger face on the last free samples and bring the ball down
 * into the palms even if the projected kick would pass below the leap. */
export function approachKick(point: Vec, above: Vec, progress: number, bigLeap = false): Vec {
  if (progress <= 0 || progress >= 1) return point;
  const eased = progress * (2 - progress);
  const y = point.y + clamp(above.y - point.y, -4, 0) * eased;
  return {
    x: point.x + clamp((above.x - point.x) * eased, -4, 4),
    y: bigLeap ? y + Math.min(0, above.y - y) * Math.min(1, 2 * progress) : y,
  };
}

/** Only the flight's named fielder anticipates a kick. A contest is known at the plant,
 * its winner only when possession actually changes. Neither relies on a previous draw. */
export function watchKick(p: PitchPicture, player: PlayerSnap, s: Snapshot, dir: number, bigLeap = true): PitchPicture {
  if (p.action === 'highReach' || p.action === 'airCatch') {
    const cue = s.highCatch ?? s.bombContest;
    if (!cue || (!bigLeap && cue.players.length !== 2) || p.frame === 5) return p;
    const i = cue.players.findIndex(c => c.side === player.side && c.slot === player.slot && c.who === p.who);
    return i < 0 ? p : { ...p, jump: i === 0 && cue.players.length === 2 ? 'chase' : 'receive' };
  }
  const f = s.ball.flight;
  if (f?.via !== 'kick' || f.grubber || s.phase?.kind !== 'play' || s.ball.holder ||
    f.receiver?.who !== p.who || f.receiver.side !== player.side || f.receiver.slot !== player.slot ||
    p.possession || player.binned || (p.action !== 'run' && p.action !== 'idle' && p.action !== 'blowing')) return p;
  const left = f.arrivesTick - s.tick;
  const distance = Math.hypot(player.x - f.to.x, player.y - f.to.y);
  if (left <= BOMB_PLANT_TICKS || left > 12 || distance > 4 || s.ball.lift < 2) return p;
  // Keep a returning runner's legs driving in his real direction until he plants.
  const heading = { headX: f.from.x - f.to.x, headY: f.from.y - f.to.y };
  const facing = p.action === 'run' ? p : screenPlayerFacing(heading, heading, dir);
  return { ...p, facing: facing.facing, left: facing.left, lookUp: left > 7 ? 2 : 1,
    ...(p.action === 'blowing' ? { action: 'idle', frame: 0 } as const : {}) };
}

function between(a: P, b: P, part: number): P {
  return sum(a, (b[0] - a[0]) * part, (b[1] - a[1]) * part);
}

// Ball centre offsets in drawing pixels. Full extension is the shared match anchor.
const reachCentres = [[16, 40], [31, 24], [41, 9], [46, 0]] as const;
const takeCentres = [[46, 0], [39, 7], [26, 15], [11, 23], [0, 29]] as const;

// Hip drop, chest lean, head angle, knee drive and elbow fold. The first
// take reuses the full extension, so an award only adds the oval.
const extendBeat = [-3, -1, -12, 1, 3] as const;
const reachBeats = [
  [12, -8, -14, 0, 16],
  [4, -5, -18, .32, 12],
  [-1, -2, -17, .76, 7],
  extendBeat,
] as const;
const takeBeats = [
  extendBeat,
  [1, 3, -8, .77, 9],
  [6, 8, -1, .36, 14],
  [15, 12, 8, 0, 17],
  [7, 8, 5, 0, 12],
] as const;

/** The view supplies the world lift. These poses drive the knees, catch the
 * ball, and sink into the landing over the same ground point. */
export function aerialPose(a: ChibiLook, p: PitchPicture, travel?: CarryPose): CarryPose {
  const taking = p.action === 'airCatch';
  const frame = Math.min(p.frame, taking ? 4 : 3);
  const [extend, down] = (taking ? takeCentres : reachCentres)[frame]!;
  const [dip, lean, head, drive, fold] = (taking ? takeBeats : reachBeats)[frame]!;
  const q: CarryPose = stance(a, false, p.facing);
  const spring = p.jump ? drive : 0;
  const chase = p.jump === 'chase';
  const handoff = .55;
  const anchor = highBallAnchor(a);
  const target: P = [4 * (CENTRE + anchor.x) + extend - 46, 4 * (FOOT + anchor.y) + down];
  // A back-facing return can turn either way on its first step. Hold nearer
  // the middle of the shirt until the new shoulder is established.
  q.centre = travel ? between(target, travel.centre, p.facing === 'back' ? .22 : .43) : target;
  const shift = (chase ? 4 : -2) * spring;
  q.hip = sum(q.hip, shift, dip);
  q.neck = sum(q.hip, 3 + lean + (chase ? 7 : -3) * spring, -39 - 2 * spring);
  q.tilt = (lean + (chase ? 9 : -6) * spring) * .7;
  q.headAngle = head + (chase ? -4 : 0) * spring;
  if (travel) {
    q.hip = between(q.hip, travel.hip, handoff);
    q.neck = between(q.neck, travel.neck, handoff);
    q.tilt += ((travel.tilt ?? 0) - q.tilt) * handoff;
    q.headAngle += ((travel.headAngle ?? 0) - q.headAngle) * handoff;
  }
  q.face = sum(q.neck, 3 + q.headAngle * .23, -22);
  // The head fits a 64-pixel square before rotation. Leave one native
  // pixel above its rotated corners for the silhouette outline.
  const radians = q.headAngle * Math.PI / 180;
  const headTop = 32 * (Math.cos(radians) + Math.abs(Math.sin(radians)));
  q.face[1] = Math.max(Math.ceil(headTop) + 4, q.face[1]);

  for (const side of ['near', 'far'] as const) {
    const leg = q[side];
    const leading = side === (chase ? 'near' : 'far');
    const load = Math.max(0, dip);
    leg.hip = sum(leg.hip, shift, dip);
    leg.knee = sum(leg.knee, load * (side === 'near' ? .9 : .66) + (leading ? 19 : -7) * spring,
      load * .23 - (leading ? 20 : 4) * spring);
    leg.ankle = sum(leg.ankle, (leading ? 3 : -14) * spring, -(leading ? 29 : 7) * spring);
    leg.angle += (leading ? -16 : 26) * spring;
    if (travel) {
      const end = travel[side];
      leg.hip = between(leg.hip, end.hip, handoff);
      leg.knee = between(leg.knee, end.knee, handoff);
      leg.ankle = between(leg.ankle, end.ankle, handoff);
      leg.angle += (end.angle - leg.angle) * handoff;
    }
  }

  const age = taking ? frame : 0;
  const miss = !p.possession && age > 0;
  const spread = miss ? Math.min(age * 7, 18) : taking ? 0 : [8, 5, 2, 0][frame]!;
  const reach = clamp((q.centre[0] - q.neck[0]) / 46, 0, 1);
  const arm = (near: boolean) => {
    const lead = (near === chase ? 1 : -1) * spring;
    const shoulder = sum(q.neck, near ? -17 + reach * 22 : 17 + lead * 2, 9 - lead * 5);
    const wrist = sum(q.centre, near ? -13 - spread : 13 + spread,
      (near ? 9 : 3) + (miss ? age * (near ? 4 : 3) : 0));
    const elbow = sum(between(shoulder, wrist, .5), near ? -5 - spread * .2 : 6 + spread * .2, fold - lead * 3);
    if (travel && miss) {
      const end = near ? travel.carry : travel.free;
      return { shoulder: between(shoulder, end.shoulder, handoff), elbow: between(elbow, end.elbow, handoff),
        wrist: between(wrist, end.wrist, handoff) };
    }
    return { shoulder, wrist, elbow };
  };
  q.carry = arm(true);
  q.free = arm(false);
  q.nearHand = q.farHand = 'palm';
  q.nearAngle = miss ? 30 + age * 12 : -34 + age * 7;
  q.freeAngle = miss ? -68 + age * 13 : -140 + age * 7;
  q.ballAngle = -12 - age * 6;
  return q;
}
