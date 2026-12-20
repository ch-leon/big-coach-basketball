import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, loadCareer, saveIfChanged, setActiveSlot, slotKey } from '../../src/core/save';
import { getState, loadState, type GameState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { ACADEMY_CLUB_KEY, ROGUELITE_CARD_PREFIX } from '../../src/core/storageKeys';
import { cardFor } from '../../src/data/rogueliteDeck';
import { closeLeagueSeason } from '../../src/systems/leagueCareer';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { previewLeagueEntry, acceptLeagueEntry } from '../../src/systems/leagueEntry';
import { closeScreen } from '../../src/ui/dom';
import { openSeasonReview } from '../../src/ui/screens/seasonReview';
import { stubLocalStorage, type MemStorage } from '../commercial/memStorage';
import { academySeasonFixture } from '../helpers/academyCareer';
import { stubDocument, type StubNode } from './stubDom';

async function close(startingClub: 'local' | 'academy', reachesFinals = false) {
  const state = await prepareLeagueCareer({ clubName: 'Library', seed: 574, roguelite: true, startingClub });
  const pack = state.roguelite!.opening;
  pack.confirmed = true;
  pack.remaining = pack.pack.map(card => card.cardId);
  const preview = previewLeagueEntry(state, state.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw Error(preview.message);
  const entered = acceptLeagueEntry(state, preview.preview);
  if (!entered.ok) throw Error(entered.message);
  return closeLeagueSeason(academySeasonFixture(entered.state, reachesFinals));
}

let local: GameState;
let storage: MemStorage;
beforeAll(async () => { local = await close('local'); });
beforeEach(() => {
  storage = stubLocalStorage();
  __setStorage(storage);
  setActiveSlot(1);
  loadState(structuredClone(local));
  stubDocument();
});
afterEach(() => {
  closeScreen();
  setCareerNamespace(null);
  setActiveSlot(1);
  __setStorage(null);
  bus.clear();
  vi.unstubAllGlobals();
});

function receipt(history = false, entry = getState().history[0]!) {
  const review = openSeasonReview(entry, history ? { back: vi.fn() } : {}) as unknown as StubNode;
  return review.querySelector('[data-library-review]');
}

it.each(['local', 'academy'] as const)('shows actual ownership after finishing at %s, including an already owned card and reopened History', async club => {
  if (club === 'academy') loadState(await close(club));
  const state = getState();
  const { pack } = state.roguelite!.opening;
  storage.map.set(ROGUELITE_CARD_PREFIX + pack[0]!.cardId, '1');
  storage.map.set(ROGUELITE_CARD_PREFIX + 'offloadKing', '1');
  expect(saveIfChanged(state, true)).toBe(true);
  const saved = storage.getItem(slotKey(1));
  const first = receipt()!;
  expect(first.words()).toContain('8 of 8 opening cards');
  expect(first.words()).toContain('up to 3');
  expect(first.querySelector('[data-library-retry]')?.hidden).toBe(true);
  const rows = first.querySelectorAll('[data-library-discovery]');
  expect(rows.map(row => row.getAttribute('data-library-discovery'))).toEqual(pack.map(card => card.cardId));
  for (const card of pack) expect(first.words()).toContain(cardFor(state, card.cardId)!.title);
  const loaded = loadCareer();
  if (loaded.status !== 'ok') throw Error(loaded.status);
  loadState(loaded.state);
  const writes = storage.writes.length;
  expect(receipt(true)!.words()).toContain('8 of 8 opening cards');
  expect(storage.writes).toHaveLength(writes);
  expect(storage.getItem(slotKey(1))).toBe(saved);
});

function partial() {
  const pack = getState().roguelite!.opening.pack;
  const blocked = ROGUELITE_CARD_PREFIX + pack[3]!.cardId;
  const put = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === blocked) throw Error('profile quota');
    put(key, value);
  };
  expect(saveIfChanged(getState(), true)).toBe(true);
  expect(storage.getItem(blocked)).toBeNull();
  const view = receipt()!;
  const retry = view.querySelector('[data-library-retry]')!;
  return { view, retry, blocked, restore: () => { storage.setItem = put; } };
}

it('retries a partial write without replacing the saved season or assuming the retry worked', () => {
  const { view, retry, blocked, restore } = partial();
  const saved = storage.getItem(slotKey(1));
  expect(view.words()).toContain('3 of 8 opening cards');
  expect(retry.hidden).toBe(false);
  retry.click();
  expect(view.words()).toContain('3 of 8 opening cards');
  expect(retry.hidden).toBe(false);
  restore();
  storage.writes.length = 0;
  retry.click();
  expect(view.words()).toContain('8 of 8 opening cards');
  expect(retry.hidden).toBe(true);
  expect(storage.writes).toContain(blocked);
  expect(storage.writes).not.toContain(slotKey(1));
  expect(storage.getItem(slotKey(1))).toBe(saved);
});

it.each(['library', 'academy'])('updates both earned awards after retrying the %s save', async award => {
  loadState(await close('local', true));
  const put = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === ACADEMY_CLUB_KEY || key.startsWith(ROGUELITE_CARD_PREFIX)) throw Error('profile quota');
    put(key, value);
  };
  expect(saveIfChanged(getState(), true)).toBe(true);
  const library = receipt()!;
  const body = document.body as unknown as StubNode;
  const academy = body.querySelector('[data-academy-review-verdict]')!;
  expect(academy.words()).toContain('Goal met');
  expect(library.words()).toContain('0 of 8');
  storage.setItem = put;
  const retry = award === 'library' ? library.querySelector('[data-library-retry]')
    : body.querySelector('[data-academy-review]')!.querySelector('.nrl-btn-outline');
  retry!.click();
  expect(academy.words()).toContain('Academy Club unlocked');
  expect(library.words()).toContain('8 of 8');
});

it('ignores stale controls after a slot change, storage switch or reload', () => {
  const { retry, restore } = partial();
  restore();
  const writes = storage.writes.length;
  setActiveSlot(2);
  retry.click();
  setActiveSlot(1);
  setCareerNamespace('isolated');
  retry.click();
  setCareerNamespace(null);
  loadState(structuredClone(local));
  retry.click();
  expect(storage.writes).toHaveLength(writes);
});

it('stays out of other careers, unearned profiles, isolated tests and later reviews', () => {
  const { roguelite, ...regular } = local;
  const { deckVersion: _pin, ...legacy } = roguelite!;
  const { cardWeek: _week, ...management } = regular;
  const { libraryEarned: _award, ...unearned } = roguelite!;
  for (const state of [management, regular, { ...regular, roguelite: legacy }, { ...regular, roguelite: unearned }]) {
    loadState(state);
    expect(receipt()).toBeNull();
  }
  loadState(structuredClone(local));
  const first = local.history[0]!;
  expect(receipt(true, { ...first, season: 2 })).toBeNull();
  expect(receipt(true, { ...first, league: { ...first.league!, closeId: 'other' } })).toBeNull();
  setCareerNamespace('isolated');
  expect(receipt()).toBeNull();
  expect(storage.writes).toHaveLength(0);
});
