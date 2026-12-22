// Project every known club commitment against the same fixture and cover pool.
import type { GameState } from '../core/state';
import type { CompetitionFixture } from '../data/competition';
import { CHALLENGE_EDITIONS } from '../data/individualChallengeRules';
import { MISSIONS, missionReservationId } from '../data/missions';
import { CAMP_RULES } from '../data/playerAssignmentRules';

export type ClubRoster = Pick<GameState, 'season' | 'clubId' | 'competitions'> & Partial<Pick<GameState, 'week' | 'clubLoop'>>;

/** The club's known fixtures across all competitions, including trials and Cup games. */
export function scheduledClubFixtures(state: ClubRoster, fromWeek: number) {
  return (state.competitions?.instances ?? [])
    .filter(i => i.season === state.season && (i.status === 'scheduled' || i.status === 'active'))
    .flatMap(i => i.fixtures.filter((f): f is CompetitionFixture & {slot: number} =>
      f.status === 'scheduled' && !f.result && f.slot !== undefined && f.slot >= fromWeek
      && (f.homeId === state.clubId || f.awayId === state.clubId)));
}

/** One player's trip: the camp, a contest or a mission. It covers `week` to `lastWeek`, both counted. */
export interface PlayerReservation {
  id: string;
  playerId: string;
  week: number;
  /** The last week away. The camp and the contests cover one week; a mission one or two (#995). */
  lastWeek: number;
  title: string;
  away: boolean;
}

/** Whether `r` keeps its player away from the club in `week`. */
export function reservationCovers(r: Pick<PlayerReservation, 'week' | 'lastWeek'>, week: number): boolean {
  return week >= r.week && week <= r.lastWeek;
}

export function clubReservations(state: ClubRoster): PlayerReservation[] {
  const result: PlayerReservation[] = [];
  for (const r of state.competitions?.assignments ?? []) {
    if (r.season === state.season && r.clubId === state.clubId && r.booking && (r.status === 'booked' || r.status === 'away'))
      result.push({id:r.id,playerId:r.booking.participantId,week:r.rules.departureWeek,lastWeek:r.rules.departureWeek,title:CAMP_RULES.title,away:r.status==='away'});
  }
  for (const r of state.competitions?.individualChallenges ?? []) {
    if (r.season !== state.season || r.clubId !== state.clubId || !['booked','coaching','ready-for-interval'].includes(r.status)) continue;
    const edition = CHALLENGE_EDITIONS[r.editionId];
    result.push({id:r.id,playerId:r.participantId,week:edition.eventWeek,lastWeek:edition.eventWeek,title:edition.name,away:r.status!=='booked'});
  }
  // A mission is away from the moment it leaves, for the weeks it still has to go
  // (docs/specs/club-loop-stage-3a.md, Save section).
  const out = state.clubLoop?.missions?.out;
  if (out && out.season === state.season && state.week !== undefined)
    result.push({id:missionReservationId(out.season,out.missionId),playerId:out.playerId,week:state.week,
      lastWeek:state.week+out.weeksToGo-1,title:MISSIONS[out.missionId].name,away:true});
  return result;
}

export function awayPlayerIds(state: ClubRoster): ReadonlySet<string> {
  return new Set(clubReservations(state).filter(r=>r.away).map(r=>r.playerId));
}

/** Being left out does not stop training, gear or any other club activity.
 * Only this kick-off and its lineup previews must skip the fit reserve. */
type SelectionState = ClubRoster & Partial<Pick<GameState,'miniMissions'>>;
export function curfewOmitted(state: SelectionState) {
  const run = state.miniMissions?.active;
  if (run?.terms.kind === 'missedCurfew' && !run.won && run.curfew?.omitAt !== undefined
    && run.curfew.omitAt === (state.competitions?.calendar?.elapsedIntervals ?? -1) + 1) return run.terms.people[0].id;
  return;
}

export function lineupAbsences(state: SelectionState, away = awayPlayerIds(state)): ReadonlySet<string> {
  const omitted = curfewOmitted(state);
  return omitted ? new Set([...away,omitted]) : away;
}
