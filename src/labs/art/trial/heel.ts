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
