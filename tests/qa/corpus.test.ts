import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { preparePack } from '../../src/content';
import { bus } from '../../src/core/events';
import {
  __setStorage, __unlockSaves, importSave, installImportedSave, LAST_PRE_FINANCE_VERSION, loadSlot,
  migrateState, setActiveSlot,
} from '../../src/core/save';
import { getState, SAVE_VERSION, type GameState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks } from '../../src/core/time';
import { checkState, runSoak } from '../../src/qa/soak';
import { coachAddress } from '../../src/ui/coachName';
import { leagueSlotState } from '../helpers/leagueSlot';
import { cardWeekPickFile, classicFinanceCases, leagueCases } from './saveCases';

const directory = new URL('../fixtures/saves/', import.meta.url);
const files = readdirSync(directory).filter(file => file.endsWith('.json')).sort();
const source = (file: string) => readFileSync(new URL(file, directory), 'utf8');
const historical = files.map(file => ({ file, raw: JSON.parse(source(file)) as { version: number } }));
const refused = historical.filter(({ raw }) => raw.version <= LAST_PRE_FINANCE_VERSION);

describe('save corpus inventory', () => {
  it('keeps coverage for the 49 historical root saves and all 47 pre-finance refusals', () => {
    expect(files.length).toBeGreaterThanOrEqual(49);
    expect(refused.length).toBeGreaterThanOrEqual(47);
    expect(LAST_PRE_FINANCE_VERSION).toBe(27);
  });

  it('includes both Classic finance cases, both League rollover and parked pairs, and the compressed Card Week decision', () => {
    expect(classicFinanceCases).toHaveLength(2);
    expect(historical.filter(({ raw }) => raw.version > LAST_PRE_FINANCE_VERSION).map(({ file }) => file))
      .toEqual(classicFinanceCases.map(({ file }) => file));
    expect(leagueCases.map(({ pack }) => pack)).toEqual(['au', 'uk']);
    for (const { rollover, parked } of leagueCases) {
      for (const name of [rollover, parked, `live-matches/${parked}`]) {
        expect(source(`league-career/${name}`).length, name).toBeGreaterThan(0);
      }
    }
    expect(readFileSync(new URL(cardWeekPickFile, directory)).length).toBeGreaterThan(0);
  });

  it.each(historical)('$file has the version named in its filename', ({ file, raw }) => {
    expect(file.startsWith(`v${raw.version}-`)).toBe(true);
    expect(raw.version).toBeLessThanOrEqual(SAVE_VERSION);
  });

  it.each(refused)('$file requires a new career and leaves its input unchanged', ({ raw }) => {
    const before = JSON.stringify(raw);
    expect(migrateState(raw)).toMatchObject({
      ok: false, message: expect.stringMatching(/older version.*start a new career/i),
    });
    expect(JSON.stringify(raw)).toBe(before);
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

  it.each(classicFinanceCases)('$file $journey', async ({ file, version, weeks, completedSeasons, finish }) => {
    await preparePack('au');
    const original = source(file);
    const raw = JSON.parse(original) as GameState;
    expect(raw).toMatchObject({ version, pack: 'au', season: 1, week: 1 });
    bytes.set(slotKey(1), original);
    const loaded = loadSlot(1);
    if (loaded.status !== 'ok') throw new Error(JSON.stringify(loaded));
    expect(loaded.state.version).toBe(SAVE_VERSION);
    expect(coachAddress(loaded.state)).toBe('Coach');
    expect(checkState(loaded.state)).toEqual([]);
    expect(bytes.get(slotKey(1))).toBe(original);

    const before = JSON.stringify(raw);
    const result = runSoak({ seed: 1, seasons: 1, mode: 'managed', fromSave: raw, ...(weeks !== undefined ? { weeks } : {}) });
    expect(result.problems).toEqual([]);
    expect(result.seasons.map(({ season }) => season)).toEqual(completedSeasons);
    expect(getState()).toMatchObject({ version: SAVE_VERSION, ...finish });
    expect(getState().history.map(({ season }) => season)).toEqual(completedSeasons);
    expect(JSON.stringify(raw)).toBe(before);
  }, 120_000);

  it('refuses the v27 format at the pre-finance cutoff and retains the slot bytes', () => {
    const raw = { ...JSON.parse(source(classicFinanceCases[0].file)), version: 27 };
    const original = JSON.stringify(raw);
    bytes.set(slotKey(1), original);
    expect(loadSlot(1)).toMatchObject({
      status: 'corrupt', message: expect.stringMatching(/older version.*start a new career/i),
    });
    expect(importSave(original)).toMatchObject({ ok: false, reason: 'corrupt' });
    expect(bytes.get(slotKey(1))).toBe(original);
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
