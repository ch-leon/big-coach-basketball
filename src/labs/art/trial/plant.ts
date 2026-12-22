import { FOOT } from '../../../art/prototype/player';
import { TICK_S } from '../../../match/core/engine';
import { toFieldPt } from '../../../match/core/field';
import type { Vec } from '../../../match/core/vec';
import type { PlayerSnap } from '../../../match/core/snapshot';
import { FACING_BAND, screenHeading } from '../../../match/view/screenFacing';
import { movementStride } from '../../../match/view/playerMotion';
import { STRIDE_METRES } from '../../../match/view/playerPicture';
import type { CarryPose } from '../chibi/carry';
import type { P } from '../chibi/ink';
import type { PitchPicture } from './pose';

export type Project = (fx: number, fy: number) => Vec;

/**
 * Target the middle of this support on the field, then subtract the actor's
 * actual interpolated, rounded foot point. One boot stays over the same turf
 * as the body passes over it. No previous render or future snapshot is needed.
 * The offset steps on a 2 px grid so consecutive renders share a cached frame.
 * The boot may sit up to 1 px from its exact turf point (Leon, 20 Dec 2026, #1708).
 */
export function plant(player: PlayerSnap, p: PitchPicture, tick: number, ground: Vec, project: Project): P | undefined {
  const gait = p.strideFrame ?? -1;
  const { odometer, slot, headX, headY = 0 } = player;
  if (gait < 0 || odometer === undefined || Math.hypot(headX, headY) < .01) return;
  const cut = p.movement === 'cutForward' || p.movement === 'cutBack';
  const compact = p.movement && !cut;
  // The movement pictures take two one-metre steps. The ordinary gait takes
  // two two-metre steps. The free leg gets a longer flight in a sprint.
  const cycle = compact ? 2 : STRIDE_METRES;
  const travel = ((odometer / cycle + slot * .37) * 2 % 1) * cycle / 2;
  const contact = compact ? 1 : gait >= 6 ? cycle / 3 : cycle / 4;
  if (travel >= contact && !cut) return;
  let advance = cut ? cycle / 4 - travel : contact / 2 - travel, across = 0;
  const step = player.step;
  if (cut && step?.role === 'carrier' && tick >= step.startedTick && tick < step.untilTick) {
    // The explicit step adds signed lateral travel outside the odometer.
    // Its two half-steps change feet at exactly the same point as playerPicture.
    const ticks = step.untilTick - step.startedTick;
    const untilPlant = (gait === 0 ? .25 : .75) * ticks - (tick - step.startedTick);
    advance = untilPlant * TICK_S * player.speed;
    across = untilPlant * step.lateral / ticks;
  }
  const at = toFieldPt({ x: player.x + headX * advance, y: player.y + headY * advance + across });
  const mark = project(at.fx, at.fy);
  const dx = 2 * Math.round((mark.x - ground.x) / 2) * (p.left ? -1 : 1);
  const dy = 2 * Math.round((mark.y - ground.y) / 2);
  // A hard reset or a scripted displacement can put the body out of reach.
  if (Math.abs(dx) > 9 || Math.abs(dy) > 4) return;
  return [4 * dx, 4 * dy];
}

/**
 * The large shirt changes from a back number to a face at profile. Keep
 * that transition inside the horizontal dead band. A slight arc out to
 * touch should not flash a face for a tick while still running upfield.
 * Mirroring the pitch changes x only. Keep the original left/right flip.
 */
export function travelView(p: PitchPicture, heading: Pick<PlayerSnap, 'headX' | 'headY'>): PitchPicture {
  if (p.facing !== 'side' || (p.action !== 'carry' && p.action !== 'run' && p.action !== 'idle')) return p;
  const { y } = screenHeading(heading.headX, heading.headY ?? 0);
  return Math.abs(y) > FACING_BAND ? { ...p, facing: y < 0 ? 'back' : 'front' } : p;
}

export function movement(p: PitchPicture, player: PlayerSnap, tick: number, ground: Vec, project: Project): PitchPicture {
  p = travelView(p, player);
  const still = (p.strideFrame ?? -1) < 0 && (p.action === 'idle' || p.action === 'carry');
  if (still) {
    // The final brake can arrive on the first tick below the idle threshold.
    // Preserve its last compact support without starting another run cycle.
    if (p.movement === 'brake' && player.odometer !== undefined) {
      const strideFrame = movementStride(0, p.movement, player.odometer, player.slot);
      const sole = plant(player, { ...p, strideFrame }, tick, ground, project);
      if (sole) return { ...p, sole, stop: strideFrame < 3 ? 'near' : 'far' };
    }
    const blink = p.facing !== 'back' && (tick + player.slot * 19 + (player.side === 'away' ? 31 : 0)) % 87 < 2;
    const breathe = p.action === 'carry' && Math.floor((tick + player.slot * 5) / 14) % 2;
    return { ...p, ...(blink ? { blink: true } : {}), ...(breathe ? { breathe: true } : {}) };
  }
  const sole = plant(player, p, tick, ground, project);
  const step = player.step;
  if (p.action === 'carry' && p.possession && (p.movement === 'cutForward' || p.movement === 'cutBack') &&
      step?.role === 'carrier' && step.lateral && tick >= step.startedTick && tick < step.untilTick) {
    const t = (tick - step.startedTick) / (step.untilTick - step.startedTick);
    const jink = t < .25 ? 0 : t < .5 ? 1 : t < .75 ? 2 : 3;
    return { ...p, jink, ...(sole ? { sole } : {}) };
  }
  return sole ? { ...p, sole } : p;
}

export function groundLeg(q: CarryPose, p: PitchPicture, beat: number) {
  if (!p.sole) return;
  const near = p.stop ? p.stop === 'near' : beat < 6;
  const foot = near ? q.near : q.far;
  const [dx, dy] = p.sole;
  const x = foot.hip[0] + dx, y = 4 * FOOT - (near ? 11 : 13) + dy;
  foot.knee[0] += (x - foot.ankle[0]) * .45;
  foot.knee[1] += (y - foot.ankle[1]) * .34;
  foot.ankle = [x, y];
  foot.angle = 0;
}

/** The study's isolated profile presents the ball in front. In a live turn
 * that would switch the carrying arm twice as a runner skirts a touchline.
 * Keep the tuck between the front and back grips, on the same side of the hip. */
export function profileTuck(q: CarryPose) {
  q.centre[0] = q.hip[0] - 21;
  q.carry.shoulder[0] = q.neck[0] - 17;
  q.carry.elbow = [q.centre[0] - 11, q.centre[1] - 6];
  q.carry.wrist = [q.centre[0] - 9, q.centre[1] + 8];
}
