import { TEE, TEE_X } from '../../../art/match/moments';
import { CENTRE } from '../../../art/prototype/player';
import { toFieldPt } from '../../../match/core/field';
import type { PlayerSnap, Snapshot } from '../../../match/core/snapshot';
import { clamp, lerp } from '../../../match/core/vec';
import { BALL_CENTRE_Y, LIFT_PX_PER_M } from '../../../match/view/aerialBall';
import { screenFacing } from '../../../match/view/screenFacing';
import type { Project } from './plant';
import type { PitchPicture } from './pose';

/** Centre of the ball at contact, relative to the planted player in world pixels.
 * Use the same spot for the drop, the toe, the independent oval and its trail. */
export const STRIKE = {
  kick: { x: 10, y: -6 },
  grubberKick: { x: 9.5, y: -3.5 },
  dropKick: { x: 10, y: -4 },
  teeKick: { x: TEE_X + TEE.w / 2 - CENTRE, y: -4.5 },
} as const;

export type Strike = keyof typeof STRIKE;

/** The last fifth of the goal routine already belongs to the run-up.
 * Divide that final beat into a drive, a stride and a plant. Hold the
 * contact frame for just the strike tick, even on a long tee follow-through. */
export function kickBeat(p: PitchPicture, player: PlayerSnap, tick: number): PitchPicture {
  const g = player.goalKick;
  if (p.action === 'goalRoutine' && g && p.frame === 5 && tick < g.strikeTick) {
    const span = (g.strikeTick - g.readyTick) / 5;
    const remaining = g.strikeTick - tick;
    if (remaining <= span / 3) return { ...p, runUp: 2 };
    if (remaining <= 2 * span / 3) return { ...p, runUp: 1 };
  }
  if (player.kick && p.frame === 3 && p.action in STRIKE && tick > player.kick.strikeTick) {
    return { ...p, followThrough: true };
  }
  return p;
}

/**
 * The shot crosses from a held picture into flight on the strike snapshot.
 * A replay can start there or partway through the follow-through, so calculate
 * the correction from the recorded kick itself, independent of the hand cache.
 * The pitch coordinates, velocity, flight height and bounce remain the sim's.
 */
export function bootRelease(prev: Snapshot, cur: Snapshot, alpha: number, screenDir: number, project: Project) {
  const flight = cur.ball.flight;
  if (cur.ball.holder || flight?.via !== 'kick') return;
  const age = cur.tick - flight.startedTick;
  const span = Math.min(4, flight.arrivesTick - flight.startedTick);
  if (age < 0 || age > span || span <= 0) return;
  const a = cur.tick === prev.tick + 1 ? clamp(alpha, 0, 1) : 1;
  const elapsed = Math.max(0, age - 1 + a);
  if (elapsed >= span) return;
  const player = cur.players.find(p => !p.absent && p.kick?.strikeTick === flight.startedTick);
  if (!player?.kick || player.pose !== 'kick') return;
  const goal = player.goalKick?.strikeTick === flight.startedTick;
  const kind = player.kick.kind;
  const contact = goal ? STRIKE.teeKick : kind === 'grubber' ? STRIKE.grubberKick : kind === 'drop' ? STRIKE.dropKick : STRIKE.kick;
  const heading = goal ? { headX: player.goalKick!.toward, headY: 0 } : player;
  const left = screenFacing(heading, heading, screenDir).left;
  const weight = 1 - elapsed / span;
  // During the first interpolant the preceding snapshot still has the ball
  // at chest height. Both ends of that step are already down at the boot.
  const ground = toFieldPt(age === 0 ? flight.from : lerp(prev.ball, cur.ball, a));
  const point = project(ground.fx, ground.fy);
  const lift = age === 0 ? flight.fromLift : prev.ball.lift + a * (cur.ball.lift - prev.ball.lift);
  return {
    x: Math.round(point.x) + (left ? -contact.x : contact.x) * weight,
    y: Math.round(point.y) - Math.round(lift * LIFT_PX_PER_M) + BALL_CENTRE_Y
      + (contact.y - BALL_CENTRE_Y + Math.round(flight.fromLift * LIFT_PX_PER_M)) * weight,
  };
}
