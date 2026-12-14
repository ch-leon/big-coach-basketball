import type { GameState, Player } from '../core/state';
import { isSelectable } from './lineup';
import { awayPlayerIds } from './playerAvailability';
import { recoveryTape, weeksUntilFit } from './training';

/** Project one injury step only. Suspensions run after the match, and trips still apply. */
export function fitByKickoff(player: Player, state: GameState, away = awayPlayerIds(state)): boolean {
  if (player.injuredWeeks <= 0) return isSelectable(player, away);
  if (!isSelectable({ ...player, injuredWeeks: 0 }, away)) return false;
  return weeksUntilFit(player.injuredWeeks - Number(!!recoveryTape(state, player.id)), state.facilities) <= 1;
}

/** Selection view only. Keep the actual squad for training, events and saves. */
export function kickoffSquad(state: GameState): Player[] {
  const away = awayPlayerIds(state);
  return state.squad.map(p => p.injuredWeeks > 0 && fitByKickoff(p, state, away)
    ? { ...p, injuredWeeks: 0 } : p);
}
