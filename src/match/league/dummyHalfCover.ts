// src/match/league/dummyHalfCover.ts — who jumps into dummy-half when the hooker
// can't (#1762, BAK-208 §4.2): he has just been tackled himself, or he is too far away to
// be there as the ball is played. Pure: the live sim (live/positioning.ts) says
// where everyone is and rolls nothing.
import type { Position } from '../../core/state';

/** The dummy-half cover knobs (tuning reference §3). `on` 0: always the hooker, wherever he is, as before. */
export const DH_COVER = {
  on: 1,
  /** The hooker keeps the job while he will be within this many metres of the ruck as the ball is played. */
  reachM: 3,
  /**
   * A half, a centre or winger, or the fullback fills in only when this many metres
   * closer than a forward: the halves are wanted as first receiver, the backs out wide.
   */
  halfM: 3,
  backM: 6,
  fullbackM: 12,
  /** On the last tackle a half is wanted for the kick, so he counts this much further away instead. */
  lastHalfM: 12,
};

/** A teammate who could fill in: how far he has to come, metres. */
export interface CoverOption {
  idx: number;
  role: Position;
  metres: number;
}

/** How much further away than he is a man counts, for the job he would be leaving. */
export function coverCost(role: Position, last: boolean): number {
  switch (role) {
    case 'halfback':
    case 'five-eighth':
      return last ? DH_COVER.lastHalfM : DH_COVER.halfM;
    case 'centre':
    case 'winger':
      return DH_COVER.backM;
    case 'fullback':
      return DH_COVER.fullbackM;
    default:
      return 0;
  }
}

/** The nearest man, forwards first. On a tie, the earlier in the list. */
export function pickCover(options: readonly CoverOption[], last: boolean): number | null {
  let best: number | null = null;
  let bestCost = Infinity;
  for (const o of options) {
    const cost = o.metres + coverCost(o.role, last);
    if (cost < bestCost) {
      best = o.idx;
      bestCost = cost;
    }
  }
  return best;
}
