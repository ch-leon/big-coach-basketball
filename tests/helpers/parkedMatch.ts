import { getState, type GameState } from '../../src/core/state';
import { getCurrentFixture } from '../../src/systems/fixtures';
import type { LiveMatchRecord } from '../../src/systems/liveMatchRecord';
import { matchEngineIdentity } from '../../src/systems/matchEngineIdentity';

/** The saved text of the club's match this week, left part way through. */
export function parkedMatch(state: GameState = getState()): string {
  const f = getCurrentFixture(state, state.clubId);
  if (!f) throw Error('The club has no match this week');
  const record: LiveMatchRecord = {
    competitionId: f.competitionId!, fixtureId: f.id!, slot: f.slot!,
    season: state.season, week: state.week, round: f.round, homeId: f.homeId, awayId: f.awayId,
    seed: 4207, plans: [], tick: 80, engineId: matchEngineIdentity(),
  };
  return JSON.stringify(record);
}
