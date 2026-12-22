import { toFieldPt } from '../core/field';
import type { PlayerSnap, Snapshot } from '../core/snapshot';
import { clamp, lerp, type Vec } from '../core/vec';
import { defaultHighCatchLift, highCatch, type HighCatchPicture } from './bombContest';
import { flightPlayer } from './handling';
import type { ViewSurface } from './liveView';
import { pictureContext, playerPicture, type PictureContext } from './playerPicture';
import { screenPlayerFacing } from './screenFacing';

/** MatchBall draws its seven-pixel loose oval this far above its ground point and lift. */
export const BALL_CENTRE_Y = -1.5;
export const LIFT_PX_PER_M = 10;

export function plantWeight(cue: HighCatchPicture, tick: number): number {
  return clamp((cue.arrivesTick - 2 - tick) / 2, 0, 1);
}

/** Screen centre of a high kick near the hands. The field trajectory still drives the shadow and camera. */
export function aerialBallPoint(surface: ViewSurface, dir: number, s: Snapshot, previous = s, cue = highCatch(s, surface.highCatchLift), context?: PictureContext): Vec | undefined {
  const flight = s.ball.flight;
  const spill = flight?.spill;
  if ((!cue && !spill) || (s.phase && s.phase.kind !== 'play')) return;
  const world = (pos: Vec) => {
    const f = toFieldPt(pos);
    const w = surface.fieldToWorld(f.fx, f.fy);
    return { x: Math.round(w.x), y: Math.round(w.y) };
  };
  const free = world(s.ball);
  free.y += BALL_CENTRE_Y - Math.round(s.ball.lift * LIFT_PX_PER_M);
  const liftAtTouch = surface.highCatchLift ?? defaultHighCatchLift;

  // The knock-on carries the actual touch point so a seek halfway into its bounce also draws the same drop.
  if (spill && flight?.via === 'bounce') {
    const age = s.tick - flight.startedTick;
    if (age < 0 || age >= 4) return;
    const face = screenPlayerFacing(spill, spill, dir);
    const anchor = surface.players[spill.player.side][spill.player.slot]?.ballAnchor?.({
      who: spill.player.who, action: 'airCatch', frame: 0, possession: false, ...face,
    });
    if (!anchor) return;
    const feet = world(spill);
    const from = { x: feet.x + anchor.x, y: feet.y + anchor.y - liftAtTouch('airCatch', 0, spill.contested) };
    return lerp(from, free, age / 4);
  }

  if (!cue || cue.releasedTick !== undefined || s.tick > cue.arrivesTick) return;
  const take = s.tick === cue.arrivesTick;
  if (take ? !s.ball.holder : flight?.via !== 'kick' || flight.arrivesTick !== cue.arrivesTick) return;
  const p = flightPlayer(s, cue.primary);
  if (!p || (take && (s.ball.holder!.side !== p.side || s.ball.holder!.slot !== p.slot))) return;
  if (s.contact && [s.contact.carrier, ...s.contact.defenders].some(v => v.side === p.side && v.slot === p.slot && v.who === p.who)) return;
  const before: PlayerSnap = flightPlayer(previous, cue.primary) ?? p;
  const picture = playerPicture(p, before, s.tick, s.ball.holder, dir,
    context ?? (take ? pictureContext(s, previous, surface.highCatchLift) : { highCatch: cue }));
  if (picture.action !== 'highReach' && picture.action !== 'airCatch' && !(take && picture.action === 'catch')) return;
  const late = picture.action === 'catch';
  const anchor = surface.players[p.side][p.slot]?.ballAnchor?.({ ...picture, action: late ? 'catch' : 'airCatch', frame: 0 });
  if (!anchor) return;
  const plant = cue.contenders.find(c => c.side === p.side && c.slot === p.slot && c.who === p.who);
  const feet = world(plant ? lerp(p, plant, plantWeight(cue, s.tick)) : p);
  const lift = take ? picture.lift ?? 0 : liftAtTouch('airCatch', 0, cue.contenders.length > 1);
  const hand = { x: feet.x + anchor.x, y: feet.y + anchor.y - lift };
  if (take) return hand;

  // Approach from above. At the last free tick the ball is still descending into the palms.
  const left = cue.arrivesTick - s.tick;
  const u = clamp(1 - left / (cue.arrivesTick - cue.plantTick), 0, 1);
  const aboveHands = { x: hand.x, y: hand.y - left * 2 };
  const point = lerp(free, aboveHands, u);
  return surface.approachKick?.(point, aboveHands, u) ?? point;
}
