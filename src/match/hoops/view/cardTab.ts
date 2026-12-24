// src/match/hoops/view/cardTab.ts — what a tab on the full-time card is, and what it is
// given: the finished match, added up once. Each tab keeps its model, its drawing and its
// styles in its own file; summary.ts only lists them.
import type { Side } from '../court';
import type { HoopsEvent, HoopsSnapshot } from '../snapshot';
import { playerLines, playerOfMatch, teamTotals, type PlayerLine, type TeamTotals } from '../totals';

/** A finished match, as every tab reads it. */
export interface FullTime {
  /** The last snapshot, and every event of the match in order. */
  snap: HoopsSnapshot;
  events: readonly HoopsEvent[];
  totals: Record<Side, TeamTotals>;
  /** A line for each of the twenty, by id. */
  lines: readonly PlayerLine[];
  /** The player of the match. */
  best: PlayerLine;
  about: About;
}

/** What the match itself doesn't say: its number, for the back page to deal its lines by, and how good each side is on paper. */
export interface About {
  issue: number;
  ratings?: Record<Side, number>;
}

/** The space a tab has before it scrolls, CSS px. */
export interface Room {
  w: number;
  h: number;
}

export interface CardTab {
  /** One short word: six tabs share the width of a phone. */
  label: string;
  /** Called when the tab is opened, and again if the card changes size. */
  draw(ft: FullTime, room: Room): HTMLElement;
  /** The tab's own styles, added to the card's. */
  css?: string;
}

export function fullTime(snap: HoopsSnapshot, events: readonly HoopsEvent[], about: About = { issue: snap.tick }): FullTime {
  const lines = playerLines(events, snap.men);
  return { snap, events, totals: teamTotals(events), lines, best: playerOfMatch(lines, snap.score), about };
}
