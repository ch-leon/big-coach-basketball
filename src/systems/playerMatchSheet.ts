import { campApplies, withCampStats } from './campWeek';
import { DEFAULT_PLAYER_COLORS } from '../config';
import type { Fixture, GameState, Player } from '../core/state';
import { teamSheetFromSquad } from '../match/club/sheets';
import type { TeamSheet } from '../sim/events';
import { withLentGear } from './gear';
import { withStartingLegs } from './legs';
import { withMatchMorale } from '../data/morale';
import { learningCentre, matchUpsFor, type LineupAvailability, type Resolved } from './lineup';

/** The player's resolved five and bench. */
export function playerMatchSheet(state: GameState, picked: Resolved, away: LineupAvailability, fixture?: Fixture): TeamSheet {
  const entry = state.league.clubs.find(c => c.id === state.clubId);
  const adjustStats = campApplies(state, fixture)
    ? (p: Player) => withCampStats(p.stats) : undefined;
  const sheet = teamSheetFromSquad(
    state.squad,
    state.clubId,
    state.clubName,
    entry?.colors ?? DEFAULT_PLAYER_COLORS,
    picked, away, adjustStats, learningCentre(state),
  );
  const rival = fixture && (fixture.homeId === state.clubId ? fixture.awayId : fixture.homeId);
  const matchUps = rival ? matchUpsFor(picked.lineup, rival) : undefined;
  if (matchUps) sheet.matchUps = matchUps;
  // Gear lends its trait here, in club code, so the sheet carries it (Specials, #1583).
  return withStartingLegs(state, withMatchMorale(state, withLentGear(state, sheet)));
}

export function coachsOfficeLevel(state: { facilities: readonly { defId: string; level: number }[] }): number {
  return state.facilities.reduce((m, f) => (f.defId === 'coachsOffice' ? Math.max(m, f.level) : m), 0);
}
