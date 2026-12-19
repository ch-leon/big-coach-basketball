import { selectPack } from '../../src/content';
import type { Fixture, GameState } from '../../src/core/state';
import { importSave } from '../../src/core/save';
import { deckCards, deckVersion } from '../../src/data/rogueliteDeck';
import type { PreparationId } from '../../src/data/roguelitePreparations';
import { drawOffer, playPickCard } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { leagueSeasonView } from '../../src/systems/leagueSeasonView';
import { resolveLineup } from '../../src/systems/lineup';
import { awayPlayerIds } from '../../src/systems/playerAvailability';
import { playerMatchSheet } from '../../src/systems/playerMatchSheet';

export function action<T>(result: T | string): T {
  if (typeof result === 'string') throw new Error(result);
  return result;
}

export function reload(state: GameState): GameState {
  const out = importSave(JSON.stringify(state));
  if (!out.ok) throw new Error(out.message);
  return out.state;
}

export async function eligibleSide(startingClub: 'local' | 'academy' = 'local') {
  selectPack('au');
  const prepared = await prepareLeagueCareer({ clubName: 'Sheet FC', seed: 874, roguelite: true, startingClub });
  prepared.roguelite!.opening.confirmed = true;
  const preview = previewLeagueEntry(prepared, prepared.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw new Error(preview.message);
  const started = acceptLeagueEntry(prepared, preview.preview);
  if (!started.ok) throw new Error(started.message);
  const state = started.state;
  const ids = state.lineup.starters;
  // Deliberately include the age boundaries and a caller in the actual halfback slot.
  return { ...state, squad: state.squad.map(p => ({ ...p,
    age: ids.slice(0, 3).includes(p.id) ? 21 : p.id === ids[3] ? 30 : 22,
    traits: p.id === ids[5] ? [{ id: 'playmaker' as const, level: 1 as const }] : p.traits,
  })) };
}

/** Use an actual seeded pick rather than planting a Decree in an ordinary offer. */
export function offeredDecree(state: GameState, id: string) {
  const cw = state.cardWeek!;
  for (let rng = 0; rng < 200; rng++) {
    const draw = drawOffer({ ...state, cardWeek: { ...cw, rng } }, 'decree');
    const offer = draw.offer!;
    const index = offer.cards.findIndex(c => c.cardId === id);
    if (index < 0) continue;
    const next: GameState = { ...state, cardWeek: { ...cw,
      offers: [{ ...offer, grant: cw.grants + 1 }], grants: cw.grants + 1, owed: 1, rng: draw.rng,
    } };
    return { state: next, index };
  }
  throw new Error(`No Decree offer for ${id}`);
}

export function preparedLineup(state: GameState): GameState {
  return { ...state, playbook: { owned: ['short-side-raid'] },
    lineup: { ...state.lineup, plays: ['short-side-raid'], kicker: state.lineup.starters[5]!,
      tactics: { ...state.lineup.tactics, defence: 'slide' } } };
}

export function offeredPreparation(state: GameState, id: PreparationId): GameState {
  const cw = state.cardWeek!;
  const exclude = deckCards(deckVersion(state), 'match').filter(c => c.id !== id).map(c => c.id);
  const draw = drawOffer(state, 'match', [], { exclude, size: 1 });
  if (draw.offer?.cards[0]?.cardId !== id) throw new Error(`No match offer for ${id}`);
  return { ...state, cardWeek: { ...cw, starterLeft: 0, owed: 1, grants: cw.grants + 1, rng: draw.rng,
    offers: [{ ...draw.offer, grant: cw.grants + 1 }] } };
}

export function adopt(state: GameState, id: string, playerId?: string): GameState {
  const offer = offeredDecree(state, id);
  return action(playPickCard(offer.state, offer.index, playerId)).state;
}

export function sheet(state: GameState, fixture: Fixture = leagueSeasonView(state)!.next!.bridge) {
  const away = awayPlayerIds(state);
  return playerMatchSheet(state, resolveLineup(state.lineup, state.squad, away), away, fixture);
}
