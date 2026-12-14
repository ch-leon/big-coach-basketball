import { FOOT } from '../../../art/prototype/player';
import { TICK_S } from '../../../match/core/engine';
import { toFieldPt } from '../../../match/core/field';
import type { Vec } from '../../../match/core/vec';
import type { PlayerSnap } from '../../../match/core/snapshot';
import { STRIDE_METRES } from '../../../match/view/playerPicture';
import type { CarryPose } from '../chibi/carry';
import type { P } from '../chibi/ink';
import type { PitchPicture } from './pose';

export type Project = (fx: number, fy: number) => Vec;

/**
 * Target the middle of this support on the field, then subtract the actor's
 * actual interpolated, rounded foot point. One boot stays over the same turf
 * as the body passes over it. No previous render or future snapshot is needed.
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
  const dx = (Math.round(mark.x) - ground.x) * (p.left ? -1 : 1);
  const dy = Math.round(mark.y) - ground.y;
  // A hard reset or a scripted displacement can put the body out of reach.
  if (Math.abs(dx) > 9 || Math.abs(dy) > 4) return;
  return [4 * dx, 4 * dy];
}

export function movement(p: PitchPicture, player: PlayerSnap, tick: number, ground: Vec, project: Project): PitchPicture {
  const still = (p.strideFrame ?? -1) < 0 && (p.action === 'idle' || p.action === 'carry');
  if (still) {
    const blink = p.facing !== 'back' && (tick + player.slot * 19 + (player.side === 'away' ? 31 : 0)) % 87 < 2;
    const breathe = p.action === 'carry' && Math.floor((tick + player.slot * 5) / 14) % 2;
    return { ...p, ...(blink ? { blink: true } : {}), ...(breathe ? { breathe: true } : {}) };
  }
  const sole = plant(player, p, tick, ground, project);
  return sole ? { ...p, sole } : p;
}

export function groundLeg(q: CarryPose, p: PitchPicture, beat: number) {
  if (!p.sole) return;
  const near = beat < 6;
  const foot = near ? q.near : q.far;
  const [dx, dy] = p.sole;
  const x = foot.hip[0] + dx, y = 4 * FOOT - (near ? 11 : 13) + dy;
  foot.knee[0] += (x - foot.ankle[0]) * .45;
  foot.knee[1] += (y - foot.ankle[1]) * .34;
  foot.ankle = [x, y];
  foot.angle = 0;
}
