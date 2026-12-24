import { campApplies, withCampStats } from './campWeek';
import { DEFAULT_PLAYER_COLORS } from '../config';
import type { Fixture, GameState, Player } from '../core/state';
import { teamSheetFromSquad } from '../match/league/sheets';
import type { TeamSheet } from '../sim/events';
import { withLentGear } from './gear';
import { withMatchMorale } from '../data/morale';
import { learningProp, type LineupAvailability, type Resolved } from './lineup';
import { validPlays } from './playbook';

/** The player's resolved nine and bench before opponent scouting and single-match boosters. */
export function playerMatchSheet(state: GameState, picked: Resolved, away: LineupAvailability, fixture?: Fixture): TeamSheet {
  const entry = state.league.clubs.find(c => c.id === state.clubId);
  // The set plays he takes in (#326): only ones the club owns, at most three, in his order.
  const plays = validPlays(picked.lineup.plays, state.playbook?.owned);
  const selection = plays.length > 0 ? { ...picked, plays: plays } : picked;
  const adjustStats = campApplies(state, fixture)
    ? (p: Player) => withCampStats(p.stats) : undefined;
  const sheet = teamSheetFromSquad(
    state.squad,
    state.clubId,
    state.clubName,
    entry?.colors ?? DEFAULT_PLAYER_COLORS,
    selection, away, adjustStats, learningProp(state),
  );
  // Gear lends its trait here, in club code, so the sheet carries it (Specials, #1583).
  return withMatchMorale(state, withLentGear(state, sheet));
}

/** Applied after the rival reads the pre-booster squad, on an already detached sheet. */
export function applySheetBoosters(): string | void {
  return;
}

export function coachsOfficeLevel(state: { facilities: readonly { defId: string; level: number }[] }): number {
  return state.facilities.reduce((m, f) => (f.defId === 'coachsOffice' ? Math.max(m, f.level) : m), 0);
}
