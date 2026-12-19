import { type GameState } from '../../src/core/state';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';

export function allowed<T>(result: T | string): T {
  if (typeof result === 'string') throw new Error(result);
  return result;
}

export async function weeklyRoguelite(deckVersionForQA: number, seed = 574): Promise<GameState> {
  const state = await prepareLeagueCareer({ clubName: 'Workers', seed, roguelite: true, deckVersionForQA });
  const opening = state.roguelite!.opening;
  opening.confirmed = true;
  opening.remaining = opening.pack.map(card => card.cardId);
  const preview = previewLeagueEntry(state, state.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw new Error(preview.message);
  const choice = acceptLeagueEntry(state, preview.preview);
  if (!choice.ok) throw new Error(choice.message);
  return choice.state;
}
