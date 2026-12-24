// A match result with nothing in its box score, for tests that only need who won.
import type { MatchResult, PlayerBox, TeamBox } from '../../src/sim/events';

export const NO_STATS: TeamBox = {
  shotsMade: 0, shotsTaken: 0, threesMade: 0, threesTaken: 0, freeMade: 0, freeTaken: 0, rebounds: 0, offensiveRebounds: 0,
  assists: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0,
};

/** Spread into a result beside its scores, events and injuries. */
export const EMPTY_MATCH: Pick<MatchResult, 'periods' | 'players' | 'stats'> = {
  periods: { home: [], away: [] }, players: [], stats: { home: NO_STATS, away: NO_STATS },
};

/** One man's line, with only what the test gives it. */
export function playerBox(over: Partial<PlayerBox> & Pick<PlayerBox, 'teamId' | 'name'>): PlayerBox {
  const { offensiveRebounds: _team, ...line } = NO_STATS;
  return { ...line, position: 'SF', num: 1, starter: true, seconds: 600, points: 0, score: 0, ...over };
}
