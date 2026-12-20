import { afterEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, importSave, setActiveSlot } from '../../src/core/save';
import { getState, loadState } from '../../src/core/state';
import { openingCardAction, openingCardView } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { releaseStaff, staffWage } from '../../src/systems/staff';
import { stubLocalStorage } from '../commercial/memStorage';

afterEach(() => {
  bus.clear();
  __setStorage(null);
  vi.unstubAllGlobals();
});

// #1304. Same pack by design. A starting appointment can block the card
// on day one without making it unplayable after a genuine vacancy.
it('keeps the Academy Assistant Coach card until there is a vacancy and spends it only once', async () => {
  __setStorage(stubLocalStorage());
  __unlockSaves();
  setActiveSlot(1);
  const options = { clubName: 'Wattle Park', roguelite: true, seed: 2, deckVersionForQA: 12 };
  const local = await prepareLeagueCareer(options);
  const academy = await prepareLeagueCareer({ ...options, startingClub: 'academy' });
  const opening = academy.roguelite!.opening;
  const other = local.roguelite!.opening;
  expect(opening.pack.map(c => c.cardId)).toEqual(other.pack.map(c => c.cardId));
  const id = 'assistantCoach';
  const index = opening.pack.findIndex(c => c.cardId === id);
  expect(index).toBeGreaterThanOrEqual(0);
  const card = opening.pack[index]!;
  expect(card).toEqual(other.pack[index]);
  expect(openingCardView(local, card, index).refusal).toBeNull();
  opening.confirmed = true;
  opening.remaining = opening.pack.map(c => c.cardId);
  const preview = previewLeagueEntry(academy, academy.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw Error(preview.message);
  const start = acceptLeagueEntry(academy, preview.preview);
  if (!start.ok) throw Error(start.message);
  const before = JSON.stringify(start.state);
  expect(openingCardView(start.state, card, index).refusal).toBe('You already have an Assistant Coach');
  expect(openingCardAction(start.state, id, 'play')).toBe('You already have an Assistant Coach');
  expect(JSON.stringify(start.state)).toBe(before);
  const reloaded = importSave(before);
  if (!reloaded.ok) throw Error(reloaded.message);
  loadState(reloaded.state);
  expect(releaseStaff('assistantCoach')).toBe(true);
  const vacant = getState();
  expect(vacant.staff).toHaveLength(0);
  expect(vacant.roguelite!.opening.remaining).toHaveLength(8);
  expect(openingCardView(vacant, card, index).refusal).toBeNull();
  const result = openingCardAction(vacant, id, 'play');
  if (typeof result === 'string') throw Error(result);
  expect(result.money).toEqual([]);
  expect(result.state.money).toBe(start.state.money);
  expect(result.state.staff).toMatchObject([{ role: id, wage: staffWage(vacant, id) }]);
  expect(result.state.roguelite!.opening.remaining).toEqual(opening.remaining.filter(c => c !== id));
  const saved = importSave(JSON.stringify(result.state));
  if (!saved.ok) throw Error(saved.message);
  expect(openingCardAction(saved.state, id, 'play')).toBe('That opening card is no longer available.');
});
