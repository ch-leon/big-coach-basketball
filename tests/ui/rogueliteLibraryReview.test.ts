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
import { closeModal, closeScreen } from '../../src/ui/dom';
import { openSackedScreen } from '../../src/ui/screens/board';
import { openSeasonReview } from '../../src/ui/screens/seasonReview';
import { stubLocalStorage, type MemStorage } from '../commercial/memStorage';
import { academySeasonFixture } from '../helpers/academyCareer';
import { stubDocument, type StubNode } from './stubDom';

async function close(startingClub: 'local' | 'academy', reachesFinals = false, lastChance = false) {
  const state = await prepareLeagueCareer({ clubName: 'Library', seed: 574, roguelite: true, startingClub });
  const pack = state.roguelite!.opening;
  pack.confirmed = true;
  pack.remaining = pack.pack.map(card => card.cardId);
  const preview = previewLeagueEntry(state, state.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw Error(preview.message);
  const entered = acceptLeagueEntry(state, preview.preview);
  if (!entered.ok) throw Error(entered.message);
  const season = academySeasonFixture(entered.state, reachesFinals);
  if (lastChance) season.boardPatience = 1;
  return closeLeagueSeason(season);
}

let local: GameState;
let dismissed: GameState;
let storage: MemStorage;
beforeAll(async () => {
  local = await close('local');
  dismissed = await close('local', false, true);
  expect(dismissed.sacked).toBeDefined();
});
beforeEach(() => {
  storage = stubLocalStorage();
  __setStorage(storage);
  setActiveSlot(1);
  loadState(structuredClone(local));
  stubDocument();
});
afterEach(() => {
  closeModal();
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

function blockFourth() {
  const pack = getState().roguelite!.opening.pack;
  const blocked = ROGUELITE_CARD_PREFIX + pack[3]!.cardId;
  const put = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === blocked) throw Error('profile quota');
    put(key, value);
  };
  expect(saveIfChanged(getState(), true)).toBe(true);
  expect(storage.getItem(blocked)).toBeNull();
  return { blocked, restore: () => { storage.setItem = put; } };
}

function partial() {
  const blocked = blockFourth();
  const view = receipt()!;
  const retry = view.querySelector('[data-library-retry]')!;
  return { view, retry, ...blocked };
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

function dismiss(state: GameState = structuredClone(local)) {
  loadState({ ...state, sacked: { season: state.season, reason: 'Board targets missed.' } });
}

function result() {
  const board = openSackedScreen() as unknown as StubNode;
  const toggle = board.querySelector('[data-sacked-library]')!;
  return { board, toggle };
}

it.each(['local', 'academy'] as const)('keeps the first opening accessible at dismissal for %s without reopening the season', async club => {
  const state = await close(club);
  state.season = 3;
  state.history.unshift({ ...state.history[0]!, season: 2 });
  dismiss(state);
  const pack = state.roguelite!.opening.pack;
  for (const card of pack) storage.map.set(ROGUELITE_CARD_PREFIX + card.cardId, '1');
  const { board, toggle } = result();
  expect(toggle.words()).toContain('8/8 saved');
  expect(board.words()).toContain('Sacked · end of season 3');
  expect(board.words()).toContain('Bring up to 3 saved cards to a new Roguelite club');
  expect(board.querySelector('[data-sacked-panel]')).not.toBeNull();
  expect(board.querySelector('[data-library-review]')).toBeNull();
  toggle.click();
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(board.querySelectorAll('[data-library-discovery]').map(row => row.getAttribute('data-library-discovery')))
    .toEqual(pack.map(card => card.cardId));
  expect(board.querySelector('[data-library-retry]')!.hidden).toBe(true);
  expect(board.words()).toContain('New club');
  toggle.click();
  expect(board.words()).toContain('Board targets missed.');
  expect(board.querySelector('[data-library-review]')).toBeNull();
  expect(getState().sacked?.season).toBe(3);
  expect(storage.writes).toHaveLength(0);
});

it('shows the saved count, retries only the profile and updates the result after recovery', () => {
  loadState(structuredClone(dismissed));
  const { restore, blocked } = blockFourth();
  const slot = storage.getItem(slotKey(1));
  storage.writes.length = 0;
  const { board, toggle } = result();
  expect(toggle.words()).toContain('3/8 saved');
  const summary = board.querySelector('[data-sacked-panel]');
  toggle.click();
  expect(storage.writes).toHaveLength(0);
  const retry = board.querySelector('[data-library-retry]')!;
  retry.click();
  expect(board.words()).toContain('Check device storage');
  expect(retry.hidden).toBe(false);
  restore();
  retry.click();
  expect(board.words()).toContain('8 of 8 opening cards');
  expect(retry.hidden).toBe(true);
  toggle.click();
  expect(toggle.words()).toContain('8/8 saved');
  expect(board.querySelector('[data-sacked-panel]')).toBe(summary);
  expect(storage.writes).toContain(blocked);
  expect(storage.writes).not.toContain(slotKey(1));
  expect(storage.getItem(slotKey(1))).toBe(slot);
});

it('cannot grant cards from an unsaved dismissal or a stale retry control', () => {
  loadState(structuredClone(dismissed));
  const { board, toggle } = result();
  toggle.click();
  const retry = board.querySelector('[data-library-retry]')!;
  retry.click();
  expect(storage.writes).toHaveLength(0);
  const { restore } = blockFourth();
  restore();
  storage.writes.length = 0;
  setActiveSlot(2);
  retry.click();
  setActiveSlot(1);
  setCareerNamespace('isolated');
  retry.click();
  setCareerNamespace(null);
  toggle.click();
  retry.click();
  toggle.click();
  loadState(structuredClone(dismissed));
  retry.click();
  expect(storage.writes).toHaveLength(0);
});

it('leaves the ordinary dismissal untouched outside earned personal Roguelite saves', () => {
  const { roguelite, ...regular } = local;
  const { deckVersion: _pin, ...legacy } = roguelite!;
  const { cardWeek: _week, ...management } = regular;
  const { libraryEarned: _award, ...unearned } = roguelite!;
  const derby = { ...roguelite!, mick: { preset: 'thin', participantId: 'mick', decision: 'keep' } as const };
  for (const state of [management, regular, { ...regular, roguelite: legacy }, { ...regular, roguelite: unearned },
    { ...regular, roguelite: derby }, { ...local, history: [] }]) {
    dismiss(state);
    const { board, toggle } = result();
    expect(toggle).toBeNull();
    expect(board.words()).toContain('Your save in slot 1 is kept. Start a new club in any slot.');
  }
  dismiss();
  setCareerNamespace('isolated');
  expect(result().toggle).toBeNull();
  expect(storage.writes).toHaveLength(0);
});
