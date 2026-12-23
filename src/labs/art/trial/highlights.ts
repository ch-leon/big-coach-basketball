import { noise2 } from '../../../art/pixel';
import type { Side } from '../../../match/core/snapshot';

// A long wrestle won by the runner is already rare. Keep routine takes quiet
// much more often than a contested leap. Use one draw for the whole action.
const rates = {
  hit: .10, bump: .12, dummy: .16, dive: .09, catch: .03, contest: .16, wrestle: .45,
};

export function highlight(move: keyof typeof rates, tick: number, player: { side: Side; slot: number }): boolean {
  return noise2(tick, player.slot, player.side === 'home' ? 17 : 31) < rates[move];
}
