import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { __flushSaveMeta, __setStorage, __unlockSaves, importIntoSlotForPlayer, importSave, installImportedSave, loadSlot, setActiveSlot, writeSlot } from '../../src/core/save';
import { getState, loadState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { stubLocalStorage, type MemStorage } from '../commercial/memStorage';

// Reproduce the trial's 7 December 2026 draw on the original, unpinned deck.
const weekly = { week: '2026-12-07', openingId: '54DC278B', rules: 1, catalogue: 1, deck: 0 };
async function local(seed = 1410892853) {
  const state = await prepareLeagueCareer({
    seed, clubName: 'Weekly Wanderers', groundName: 'Weekly Oval', difficulty: 'normal',
    roguelite: true, startingClub: 'local', deckVersionForQA: 0,
  });
  const opening = state.roguelite!.opening;
  opening.confirmed = true;
  opening.remaining = opening.pack.map(c => c.cardId);
  const preview = previewLeagueEntry(state, 'au-local');
  if (!preview.ok) throw Error(preview.message);
  const entry = acceptLeagueEntry(state, preview.preview);
  if (!entry.ok) throw Error(entry.message);
  return entry.state;
}

let storage: MemStorage;
beforeEach(() => {
  storage = stubLocalStorage();
  __setStorage(storage);
  __unlockSaves();
  setActiveSlot(1);
});
afterEach(() => {
  __setStorage(null);
  setActiveSlot(1);
  vi.unstubAllGlobals();
});

it('cannot replace a personal club or award progress from a weekly challenge file', async () => {
  const personal = await prepareLeagueCareer({ seed: 811, clubName: 'Home club', difficulty: 'normal' });
  const state = await local();
  const file = JSON.stringify({ ...state, version: 65, roguelite: { ...state.roguelite!, weeklyChallenge: weekly } });
  loadState(personal);
  expect(writeSlot(1, personal, null, true)).toBe(true);
  __flushSaveMeta(); // Finish the personal club's pending metadata before measuring the import.
  const before = new Map(storage.map);
  storage.writes.length = 0;
  expect(installImportedSave(file, 1)).toMatchObject({ ok: false, message: expect.stringMatching(/weekly challenge/i) });
  const inline = vi.fn();
  expect(await importIntoSlotForPlayer(file, 1, inline)).toBeNull();
  expect(inline).toHaveBeenCalledWith(expect.stringMatching(/weekly challenge/i));
  expect(storage.map).toEqual(before);
  expect(storage.writes).toEqual([]);
  expect(getState()).toBe(personal);
});

it('directs a weekly file to the challenge build even if a slot is free', async () => {
  const state = await local();
  const before = new Map(storage.map);
  for (const weeklyChallenge of [weekly, null]) {
    const file = JSON.stringify({ ...state, version: 65, roguelite: { ...state.roguelite!, weeklyChallenge } });
    expect(importSave(file)).toMatchObject({ ok: false, message: expect.stringMatching(/challenge build/i) });
    expect(installImportedSave(file, 2).ok).toBe(false);
    expect(storage.map).toEqual(before);
  }
});

it('rejects a mismatched weekly marker even in an empty slot and on a direct write', async () => {
  const state = await local(1452);
  const marked = { ...state, roguelite: { ...state.roguelite!, weeklyChallenge: weekly } };
  const before = new Map(storage.map);
  const file = JSON.stringify(marked);
  expect(importSave(file).ok).toBe(false);
  expect(installImportedSave(file, 2).ok).toBe(false);
  expect(writeSlot(2, marked)).toBe(false);
  expect(storage.map).toEqual(before);
  expect(storage.getItem(slotKey(2))).toBeNull();
});

it('still imports the same unversioned Local club without a weekly identity', async () => {
  const state = await local();
  expect(state.roguelite!.deckVersion).toBeUndefined();
  const file = JSON.stringify({ ...state, version: 65 });
  const inline = vi.fn();
  expect(await importIntoSlotForPlayer(file, 2, inline)).toBeTruthy();
  expect(inline).not.toHaveBeenCalled();
  expect(loadSlot(2)).toMatchObject({ status: 'ok', state: { clubName: 'Weekly Wanderers' } });
});
