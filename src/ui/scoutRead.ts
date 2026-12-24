// src/ui/scoutRead.ts — what the Analyst adds to a rival's card and squad page: the scout
// report the match shows before the tip (hoops/insight/scout.ts), read off the side the coach
// would send out today, so there is time to change the plan.
import { hoopsSides } from '../match/club/sheets';
import { scoutReport } from '../match/hoops/insight/scout';
import { scoutLines, type ScoutLine } from '../match/hoops/view/scoutCard';
import type { GameState, RivalClub } from '../core/state';
import { kickoffSheet, rivalSheet } from '../systems/rivalRound';
import { facilityLevel } from '../systems/economy';
import { hasStaff } from '../systems/staff';

/** Our side against `club`'s, both as they would line up today. Empty without an Analyst, or with nobody fit. */
export function scoutRead(state: GameState, club: RivalClub): ScoutLine[] {
  if (!hasStaff(state, 'analyst')) return [];
  const ours = kickoffSheet(state);
  if (!ours) return [];
  // He names their scorer on his own; a better Film Room gives him more to read.
  const filmRoom = facilityLevel(state, 'videoRoom');
  const sides = hoopsSides(ours, rivalSheet(club));
  return scoutLines(scoutReport(sides.home, sides.away, filmRoom > 1 ? filmRoom : 1));
}
