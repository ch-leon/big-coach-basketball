// What each player did in a match, from its box score, as the tallies his record keeps.
import type { StatTally } from '../core/state';
import { emptyTally } from '../data/player';
import type { PlayerBox } from '../sim/events';
import { matchActors, type MatchSide } from '../sim/matchActors';

export { emptyTally };

/** Per-ID tallies for one team. Appearances are awarded separately. */
export function foldBox(players: readonly PlayerBox[], sheet: MatchSide): Map<string, StatTally> {
  const actor = matchActors(sheet);
  const out = new Map<string, StatTally>();
  for (const p of players) {
    const id = actor({ teamId: p.teamId, playerId: p.playerId, player: p.name })?.id;
    if (id === undefined) continue;
    out.set(id, { games: 0, points: p.points, rebounds: p.rebounds, assists: p.assists, steals: p.steals, blocks: p.blocks, threes: p.threesMade });
  }
  return out;
}
