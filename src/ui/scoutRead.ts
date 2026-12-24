// src/ui/scoutRead.ts — what the club knows of a rival before the match: how it plays, once the
// Film Room or a meeting has shown it (#90), and what the Analyst adds, which is the scout
// report the match shows before the tip (hoops/insight/scout.ts), read off the side the coach
// would send out today, so there is time to change the plan.
import { hoopsSides } from '../match/club/sheets';
import { tacticsLabel } from '../match/club/plans';
import { scoutReport } from '../match/hoops/insight/scout';
import { scoutLines, type ScoutLine } from '../match/hoops/view/scoutCard';
import type { GameState, RivalClub } from '../core/state';
import { kickoffSheet, rivalSheet, rivalStyle } from '../systems/rivalRound';
import { facilityLevel } from '../systems/economy';
import { ownsFixture, playedResult } from '../systems/sponsorFixture';
import { hasStaff } from '../systems/staff';

/** The Film Room level that shows how a rival plays (systems/facilityLevels.ts SCOUT_REPORT_LINES). */
const STYLE_LEVEL = 2;

/** Whether we have played `clubId` this season, in any match: a trial or a cup tie shows as much as a league one. A forfeit shows nothing. */
const met = (state: GameState, clubId: string): boolean => (state.competitions?.instances ?? []).some((i) => i.season === state.season
  && i.fixtures.some((f) => ownsFixture(state, f) && [f.homeId, f.awayId].includes(clubId) && f.status === 'completed' && !!f.result && playedResult(f.result)));

/** Whether we know how `clubId` plays: the Film Room shows it, or we have met this season (a style lasts a season). */
export const knowsStyle = (state: GameState, clubId: string): boolean =>
  facilityLevel(state, 'videoRoom') >= STYLE_LEVEL || met(state, clubId);

/** "Inside · Man", or null until we know. */
export const knownStyle = (state: GameState, club: RivalClub): string | null =>
  (knowsStyle(state, club.id) ? tacticsLabel(rivalStyle(club)) : null);

/** What stands in for it until then. */
export const UNKNOWN_STYLE = 'not known until you play them, or the Film Room is level 2';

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
