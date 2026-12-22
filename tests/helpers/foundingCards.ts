import type { GameState } from '../../src/core/state';
import { OPENING_CARD_DEFS } from '../../src/data/roguelite';
import { drawRogueliteOpening } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';

export const HALF = 'halfbackSigning';
export const WING = 'rare-signing:winger';

/** Reorder real, already-resolved candidates so the cases don't depend on
 * future changes to the random ordering or to the size of the deck. */
export async function foundingCards(first: string[] = [HALF, WING]): Promise<GameState> {
  const seed = 4;
  const state = await prepareLeagueCareer({ clubName: 'Local', seed, difficulty: 'normal', roguelite: true });
  const career = state.roguelite!;
  career.deckVersion = 0;
  const draw = drawRogueliteOpening(state, seed, OPENING_CARD_DEFS.map(c => c.id));
  const all = [...draw.pack, ...draw.library];
  const additional = all.filter(card => card.kind === 'staff' || card.kind === 'blueprint');
  const pack = [...first.map(id => all.find(c => c.cardId === id)!), ...additional].slice(0, 8);
  career.opening = { ...draw, pack, library: all.filter(c => !pack.includes(c)) };
  return state;
}

export function confirmFoundingCards(state: GameState): GameState {
  const copy = structuredClone(state);
  const opening = copy.roguelite!.opening;
  opening.confirmed = true;
  opening.remaining = [...opening.pack.map(c => c.cardId), ...opening.picks];
  return copy;
}
