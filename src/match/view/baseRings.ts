// src/match/view/baseRings.ts — whose players stand on a team ring. The coached side
// keeps its rings so the coach can pick out his men; the opposition's go (Leon: the
// rival's little rings read as clutter). With no coached side (the lab, a neutral
// watch) both keep theirs. The carrier ring and kick-contest rings are not these.
import type { Side } from '../core/snapshot';

/** Whether `side`'s players show the team ring under their feet. */
export function baseRingShown(side: Side, mine: Side | null | undefined): boolean {
  return !mine || side === mine;
}
