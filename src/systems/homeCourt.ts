// src/systems/homeCourt.ts — which home court a fixture is played in, and how full it is
// (docs/specs/basketball-grounds.md §1). Your own level comes from the building; a rival's from
// its league and its name, the same all season. The hosts' share of the home edge
// (`homeEdge`) goes on their team sheet; the rest is a picture.
import type { Fixture, GameState } from '../core/state';
import type { FinanceTier } from '../data/financeRules';
import type { Venue } from '../match/hoops/view/art/hall';
import { hashString } from '../art/match/kit';
import { facilityLevel, homeGate } from './economy';
import { matchIncomeTier } from './matchIncomeTier';
import { competitionHonours } from './competitionRewards';
import { courtsideSigns } from './sponsors';

/** A rival's two levels by league, the likelier first: two clubs in three have it. */
const RIVAL_LEVELS: Readonly<Record<FinanceTier, readonly [Venue['level'], Venue['level']]>> = {
  local: [0, 1], championship: [1, 2], premier: [3, 2],
};
/** Never quite empty and never quite every seat: somebody is always at the canteen. */
const FEWEST = 0.06;
const MOST = 0.97;
const share = (key: string): number => (hashString(key) % 1000) / 1000;
const seats = (fill: number): number => Math.max(FEWEST, Math.min(MOST, fill));

/** The level of a rival club's home court. */
export function rivalCourtLevel(clubId: string, tier: FinanceTier): Venue['level'] {
  return RIVAL_LEVELS[tier][share(`home-court|${clubId}`) < 0.67 ? 0 : 1];
}

function tierOf(state: GameState, clubId: string): FinanceTier {
  try {
    return matchIncomeTier(state, clubId);
  } catch {
    // A side in none of the leagues: its court suits the league your club is in.
    return state.capAccount.tier;
  }
}

/** What each level's court is worth when it is full, of the most there is. */
export const COURT_EDGE: Readonly<Record<Venue['level'], number>> = { 0: 0.25, 1: 0.5, 2: 0.75, 3: 1 };

const isNeutral = (state: GameState, fixture: Fixture): boolean => state.competitions?.instances.find(i => i.id === fixture.competitionId)?.fixtures.find(f => f.id === fixture.id)?.neutral === true;

/** The part of a court's edge that is the building; the rest comes with the crowd. A bigger court is emptier with the same supporters, and has to be worth having. */
const BUILDING = 0.5;

/** The hosts' home edge, 0 to 1: their court's level and how full it is. Nothing at a neutral venue, or with the gates shut. */
export function homeEdge(state: GameState, fixture: Fixture): number {
  if (isNeutral(state, fixture)) return 0;
  const { level, fill } = matchVenue(state, fixture);
  return fill > 0 ? COURT_EDGE[level] * (BUILDING + (1 - BUILDING) * fill) : 0;
}

/** The court and the crowd for a fixture the player's club is in. */
export function matchVenue(state: GameState, fixture: Fixture): Venue {
  const crowd = 0.45 + 0.5 * share(`crowd|${fixture.homeId}|${fixture.awayId}|${state.season}|${fixture.round}`);
  if (isNeutral(state, fixture)) return { level: 3, fill: seats(crowd) };
  if (fixture.homeId === state.clubId) {
    const gate = homeGate(state, fixture);
    const signs = courtsideSigns(state);
    const cups = competitionHonours(state, state.clubId).length;
    return { level: facilityLevel(state, 'grandstand'), fill: gate.attendance === 0 ? 0 : seats(gate.attendance / gate.capacity), ...(signs.length ? { signs } : {}), ...(cups ? { cups } : {}) };
  }
  return { level: rivalCourtLevel(fixture.homeId, tierOf(state, fixture.homeId)), fill: seats(crowd) };
}
