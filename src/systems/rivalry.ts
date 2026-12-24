// src/systems/rivalry.ts — the main rival (#90, docs/specs/basketball-seasons.md §2): the club
// that knocked us out of a finals series or beat us in a close one, and the score between us
// and every club since. Pure: counted in the same state change as the result, so it saves or
// fails with it. No dice, and nothing the match reads.
import type { ClubRivalry, GameState } from '../core/state';
import type { CompetitionFixture, CompetitionInstance } from '../data/competition';
import { divisionForClub } from '../data/competitionDivisions';
import { leagueFinalsRound } from './leagueSeasonView';
import { isLeagueMatch, ownLeague, ownsFixture, playedResult } from './sponsorFixture';

/** A loss by this many or fewer is a close one. */
export const CLOSE_LOSS = 3;

/** Whether `clubId` plays in our league this season. */
const inOurLeague = (state: GameState, clubId: string): boolean => {
  const world = state.competitions?.world;
  const own = ownLeague(state);
  return !!world && !!own && divisionForClub(world, state.competitions!.instances, clubId)?.instance.id === own.id;
};

/**
 * A result of ours in our own league or its finals. It goes on the score between the two
 * clubs, and a loss may make them the main rival: a finals loss always does, a close one only
 * when there is no rival to face this season, so the title does not change hands every month.
 */
export function countRivalry(state: GameState, instance: CompetitionInstance, fixture: CompetitionFixture): GameState {
  const result = fixture.result;
  if (!ownsFixture(state, fixture) || fixture.status !== 'completed' || !result || !result.winnerId || !playedResult(result)
    || instance.id !== ownLeague(state)?.id || !isLeagueMatch(instance, fixture)) return state;
  const home = fixture.homeId === state.clubId;
  const clubId = home ? fixture.awayId : fixture.homeId;
  const won = result.winnerId === state.clubId;
  const was: ClubRivalry = state.rivalry ?? { score: {} };
  const [w, l] = was.score[clubId] ?? [0, 0];
  const score = { ...was.score, [clubId]: [w + (won ? 1 : 0), l + (won ? 0 : 1)] as [number, number] };
  const [ours, theirs] = home ? [result.homeScore, result.awayScore] : [result.awayScore, result.homeScore];
  const final = leagueFinalsRound(instance, fixture)?.name;
  const takes = !won && (final !== undefined
    || (theirs - ours <= CLOSE_LOSS && (!was.main || !inOurLeague(state, was.main.clubId))));
  return { ...state, rivalry: { ...was, score, ...(takes ? { main: { clubId, season: state.season, ours, theirs, ...(final ? { final } : {}) } } : {}) } };
}

/** The main rival's club id, or null before anybody has earned it. */
export const mainRivalId = (state: Pick<GameState, 'rivalry'>): string | null => state.rivalry?.main?.clubId ?? null;

/** What we have won and lost against a club, over every season; null before the first. */
export const scoreBetween = (state: Pick<GameState, 'rivalry'>, clubId: string): readonly [number, number] | null => {
  const score = state.rivalry?.score;
  return score && Object.prototype.hasOwnProperty.call(score, clubId) ? score[clubId]! : null;
};

/** "3 wins to 2, our way." */
export function scoreBetweenText([won, lost]: readonly [number, number]): string {
  const count = (n: number): string => `${n} ${n === 1 ? 'win' : 'wins'}`;
  if (won === lost) return `Level at ${count(won)} each`;
  return won > lost ? `We lead, ${count(won)} to ${lost}` : `They lead, ${count(lost)} to ${won}`;
}

/** Why the main rival is one: "Beat us 31–29 in the Grand Final, season 2". Null for any other club. */
export function rivalReason(state: Pick<GameState, 'rivalry'>, clubId: string): string | null {
  const main = state.rivalry?.main;
  if (!main || main.clubId !== clubId) return null;
  return `Beat us ${main.theirs}–${main.ours}${main.final ? ` in the ${main.final}` : ''}, season ${main.season}`;
}
