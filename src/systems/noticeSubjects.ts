// src/systems/noticeSubjects.ts — whether what a notice is about is settled (#1645), so a
// toast still queued doesn't show after the fact: "Decision needed" after the card was
// answered (or took its default), "will sit out a week" after the ban was served.
// Pure; main.ts hands it to the toast lane with the live state.
import type { NoticeSubject } from '../core/events';
import type { GameState } from '../core/state';

export function noticeSettled(state: Pick<GameState, 'eventDeck' | 'squad'>, about: NoticeSubject): boolean {
  if ('decision' in about) return !state.eventDeck.pending.some(p => p.id === about.decision);
  const player = state.squad.find(p => p.id === about.ban);
  return !player || (player.suspendedWeeks ?? 0) <= 0;
}
