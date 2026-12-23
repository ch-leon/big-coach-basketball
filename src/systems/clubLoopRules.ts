import type { ClubLoopState, GameState } from '../core/state';

/** The club loop runs in League careers with Card Week off. Card Week careers keep the old XP bonus instead. */
export function clubLoopOn(state: Pick<GameState, 'competitions' | 'cardWeek'>): boolean {
  return !!state.competitions?.leagueCareer && !state.cardWeek;
}

export type PaidSlot = ClubLoopState['lastPaidSlot'];

/** `slot` comes after `paid`: a later season, or a later calendar count in the same season. */
export function slotAfter(slot: PaidSlot, paid: PaidSlot): boolean {
  return slot.season > paid.season || (slot.season === paid.season && slot.elapsedIntervals > paid.elapsedIntervals);
}
