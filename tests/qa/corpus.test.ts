import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bus } from '../../src/core/events';
import {
  __setStorage, __unlockSaves, importSave, installImportedSave, loadSlot,
  migrateState, setActiveSlot,
} from '../../src/core/save';
import { SAVE_VERSION, type GameState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { checkState } from '../../src/qa/soak';
import { leagueSlotState } from '../helpers/leagueSlot';

const directory = new URL('../fixtures/saves/league-career/', import.meta.url);
const files = readdirSync(directory).filter(file => file.endsWith('.json')).sort();
const source = (file: string) => readFileSync(new URL(file, directory), 'utf8');

describe('save corpus inventory', () => {
  it('holds one League career at each point the other tests load', () => {
    expect(files).toEqual(['active.json', 'initial-choice.json', 'next-season-choice.json',
      'week-13.json', 'week-19.json', 'week-4.json', 'week-5.json', 'week-6.json', 'week-7.json']);
  });

  it.each(files)('%s is in the current format and passes every check unchanged', file => {
    const raw = JSON.parse(source(file)) as GameState;
    expect(raw.version).toBe(SAVE_VERSION);
    expect(checkState(raw)).toEqual([]);
    const result = migrateState(raw);
    expect(result).toMatchObject({ ok: true, repairs: [] });
    if (result.ok) expect(result.state).toEqual(raw);
  });
});

describe('save slot compatibility', () => {
  let bytes: Map<string, string>;
  beforeEach(() => {
    bytes = new Map();
    __setStorage({
      getItem: key => bytes.get(key) ?? null,
      setItem: (key, value) => { bytes.set(key, value); },
      removeItem: key => { bytes.delete(key); },
    });
    __unlockSaves();
    setActiveSlot(1);
  });
  afterEach(() => {
    bus.clear();
    clearHeldWeek();
    clearSeasonHooks();
    clearTickHooks();
    __setStorage(null);
  });

  it('installs and reloads a current-format League choice unchanged', async () => {
    const current = await leagueSlotState();
    const original = JSON.stringify(current);
    expect(installImportedSave(original, 1)).toMatchObject({ ok: true, repairs: [] });
    const loaded = loadSlot(1);
    expect(loaded).toMatchObject({ status: 'ok', outcome: 'valid', repairs: [] });
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state).toEqual(current);
    expect(checkState(loaded.state)).toEqual([]);
    expect(bytes.get(slotKey(1))).toBe(original);
  });

  it.each([
    { label: 'malformed JSON', text: '{"version":', reason: 'corrupt' },
    { label: 'future format', text: JSON.stringify({ version: SAVE_VERSION + 1 }), reason: 'future' },
  ])('refuses $label at import and slot load without rewriting it', ({ text, reason }) => {
    bytes.set(slotKey(1), text);
    expect(installImportedSave(text, 2)).toMatchObject({ ok: false });
    expect(importSave(text)).toMatchObject({ ok: false, reason });
    expect(loadSlot(1)).toMatchObject({ status: reason });
    expect(bytes.get(slotKey(1))).toBe(text);
    expect(bytes.has(slotKey(2))).toBe(false);
  });
});
