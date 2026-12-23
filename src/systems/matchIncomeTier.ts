import type { GameState } from '../core/state';
import { divisionForClub } from '../data/competitionDivisions';
import { tierForRank, type FinanceTier } from '../data/financeRules';

// Kept apart from matchIncome.ts so sponsors.ts can price renewals without
// importing the game store (and, through it, weekly settlement in clubLoop.ts).

/** Selectable League careers may retain a higher salary cap after moving divisions. */
export function matchIncomeTier(state: GameState, clubId: string = state.clubId): FinanceTier {
  const competitions = state.competitions;
  if (competitions?.leagueCareer) {
    const membership = competitions.world && divisionForClub(competitions.world, competitions.instances, clubId);
    if (!membership || membership.instance.season !== state.season) throw new Error('Missing current division for match income');
    return tierForRank(membership.division.rank);
  }
  const account = clubId === state.clubId ? state.capAccount : state.league.clubs.find(c => c.id === clubId)?.capAccount;
  return account?.tier ?? 'premier';
}
