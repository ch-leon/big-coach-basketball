import { toFieldPt } from '../../../match/core/field';
import { clamp, lerp, type Vec } from '../../../match/core/vec';
import type { Runner } from '../../../match/core/engine';
import type { Snapshot } from '../../../match/core/snapshot';

/**
 * Keep the actual release for the roll being watched. A replay may seek into
 * its second tick, when neither snapshot still has the previous holder. The
 * runner already stepped through the release, even when it suppressed effects.
 * Key by the snapshot itself so another seed or a rewind can never reuse it.
 */
const releases = new WeakMap<Snapshot, Snapshot>();

export function watchRoll({ prev, cur }: Pick<Runner, 'prev' | 'cur'>) {
  const flight = cur.ball.flight;
  if (cur.phase?.kind !== 'ruck' || flight?.via !== 'roll' || prev.tick + 1 !== cur.tick) return;
  if (flight.startedTick === cur.tick) {
    if (prev.phase?.kind === 'ruck' && prev.ball.holder) releases.set(cur, prev);
  } else if (prev.ball.flight?.via === 'roll' && prev.ball.flight.startedTick === flight.startedTick) {
    const source = releases.get(prev);
    if (source) releases.set(cur, source);
  }
}

export function rollSource(s: Snapshot) {
  return releases.get(s);
}

type Project = (fx: number, fy: number) => Vec;

/**
 * The simulation stores a held ball at chest height. On this restart the
 * drawing has already lowered it to the grass. Keep it there until the hands
 * close, including the interpolants leading into the pickup snapshot.
 */
export function turfRoll(prev: Snapshot, cur: Snapshot, alpha: number, project: Project) {
  const flight = cur.ball.flight ?? prev.ball.flight;
  if (cur.phase?.kind !== 'ruck' || flight?.via !== 'roll') return;
  const incoming = cur.ball.holder;
  const consecutive = cur.tick === prev.tick + 1;
  const a = consecutive ? clamp(alpha, 0, 1) : 1;
  if (incoming && (a >= 1 || cur.tick !== flight.arrivesTick || incoming.side !== flight.receiver?.side ||
    incoming.slot !== flight.receiver.slot)) return;
  if (!incoming && !cur.ball.flight) return;

  const point = (p: Vec) => {
    const f = toFieldPt(p);
    return project(f.fx, f.fy);
  };
  const from = point(flight.from), to = point(flight.to);
  const dx = to.x - from.x, dy = to.y - from.y;
  const dir = Math.sign(dx) || Math.sign(dy) || 1;
  const t = consecutive ? prev.tick + a : cur.tick;
  const u = clamp((t - flight.startedTick) / Math.max(1, flight.arrivesTick - flight.startedTick), 0, 1);
  // A half-turn per half circumference of the nine by seven pixel loose oval.
  // Start flat under the heel and finish tilted into the palms.
  const turns = Math.max(1, Math.round(Math.hypot(dx, dy) / (4 * Math.PI)));
  const angle = dir * (.2 + u * (turns * Math.PI - .9));
  const pickup = incoming ? lerp(point(prev.ball), to, a) : undefined;
  return { angle, pickup, to, receiver: flight.receiver, follow: clamp(2 * u - 1, 0, 1) };
}
