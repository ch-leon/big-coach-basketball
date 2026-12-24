import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { __setStorage, deleteSlotForPlayer, importSave, inspectSlots, retireClassicSaves, SLOT_COUNT, writeSlot } from '../../src/core/save';
import { initLeague } from '../../src/systems/fixtures';
import { createNewGame, SAVE_VERSION } from '../../src/core/state';
import { LEGACY_SAVE_KEY, liveMatchKey, slotKey, saveMetaKey } from '../../src/core/storageKeys';
import { LocalSaveStore, type StorageLike } from '../../src/core/storage/local';
import { metaFor } from '../../src/core/storage/meta';

function fakeStorage(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => { map.set(key, value); }, removeItem: (key) => { map.delete(key); } };
}

let storage: ReturnType<typeof fakeStorage>;
let payloads: string[];

function seedThree(matchingMeta: boolean): void {
  payloads = [];
  const fixtures = ['week-19', 'week-7', 'active'];
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    const imported = importSave(readFileSync(`tests/fixtures/saves/league-career/${fixtures[slot - 1]}.json`, 'utf8'));
    if (!imported.ok) throw new Error(imported.message);
    const payload = JSON.stringify(imported.state);
    payloads.push(payload);
    storage.map.set(slotKey(slot), payload);
    if (matchingMeta) {
      // Let the normal writer make a matching sidecar without changing the payload bytes.
      const store = new LocalSaveStore(storage, SLOT_COUNT);
      store.write(slot, payload, metaFor(payload, null, 'test-device'), undefined, false);
      store.flush();
      expect(storage.map.has(saveMetaKey(slot))).toBe(true);
    }
  }
}

function countPayloadParses(run: () => void): number {
  const real = JSON.parse;
  let count = 0;
  vi.spyOn(JSON, 'parse').mockImplementation(function (text: string, reviver?: (this: unknown, key: string, value: unknown) => unknown) {
    if (payloads.includes(text)) count++;
    return real.call(JSON, text, reviver as never);
  });
  try { run(); } finally { vi.restoreAllMocks(); }
  return count;
}

beforeEach(() => {
  storage = fakeStorage();
  __setStorage(storage);
});

afterEach(() => {
  __setStorage(null);
  vi.restoreAllMocks();
});

describe('title slot inspection (#1248)', () => {
  it.each([false, true])('shares migrated slot classification and metadata in one inspection (matching meta: %s)', (matchingMeta) => {
    seedThree(matchingMeta);
    const reads = countPayloadParses(() => {
      let ranked = 0;
      const inspection = inspectSlots(() => ++ranked);
      expect(inspection.summaries.map((slot) => slot.status)).toEqual(['ok', 'ok', 'ok']);
      expect(inspection.summaries.every((slot) => slot.clubName)).toBe(true);
      expect(inspection.summaries.map((slot) => slot.ladder)).toEqual([1, 2, 3]);
      expect(inspection.listings.map((slot) => slot.meta?.saveVersion)).toEqual(Array(SLOT_COUNT).fill(SAVE_VERSION));
    });
    expect(reads).toBeLessThanOrEqual(SLOT_COUNT);
    expect(payloads.map((_, i) => storage.map.get(slotKey(i + 1))).every((raw, i) => raw === payloads[i])).toBe(true);
  });

  it('a new inspection rechecks changed slots and does not authorize a write', () => {
    seedThree(false);
    const first = inspectSlots();
    expect(first.summaries[0]?.status).toBe('ok');
    const before = storage.map.get(slotKey(1));
    const candidate = importSave(readFileSync('tests/fixtures/saves/league-career/week-19.json', 'utf8'));
    if (!candidate.ok) throw new Error(candidate.message);
    expect(writeSlot(1, candidate.state)).toBe(false);
    expect(storage.map.get(slotKey(1))).toBe(before);

    storage.map.set(slotKey(2), '{');
    const after = inspectSlots();
    expect(first.summaries[1]?.status).toBe('ok');
    expect(after.summaries[1]?.status).toBe('corrupt');
  });

  it.each([false, true])('bounds full-save parsing across retirement and a whole paint (matching meta: %s)', matchingMeta => {
    seedThree(matchingMeta);
    // 58d53aca took 27 parses without stored metadata, 24 with it. Retirement
    // needs a separate look for Classic saves before drawing each slot.
    const reads = countPayloadParses(() => {
      retireClassicSaves();
      expect(inspectSlots().summaries).toHaveLength(SLOT_COUNT);
    });
    expect(reads).toBeLessThanOrEqual(2 * SLOT_COUNT);
  });

  it.each(['legacy', 'metadata', 'match'] as const)('rejects a changed %s behind a Classic card during inspection', field => {
    seedThree(false);
    const classic = createNewGame('Classic Club', 54);
    classic.league = initLeague(classic);
    storage.map.set(slotKey(1), JSON.stringify(classic));
    storage.map.set(LEGACY_SAVE_KEY, payloads[0]!);
    storage.map.set(liveMatchKey(1), 'previous checkpoint');
    storage.map.set(saveMetaKey(1), 'previous metadata');
    const key = { legacy: LEGACY_SAVE_KEY, metadata: saveMetaKey(1), match: liveMatchKey(1) }[field];
    const newer = field === 'legacy' ? payloads[2]! : 'newer ' + field;
    const get = storage.getItem;
    storage.getItem = k => {
      if (k === slotKey(2)) storage.map.set(key, newer);
      return get(k);
    };
    const view = inspectSlots();
    expect(view.summaries[0]).toMatchObject({ classic: true });
    expect(() => deleteSlotForPlayer(1, view.deleteTargets.get(1) ?? null)).toThrow(/changed/);
    expect(storage.map.get(key)).toBe(newer);
    expect(storage.map.has(slotKey(1))).toBe(true);
  });

  it('never promotes a different legacy career on the strength of an earlier classification', () => {
    seedThree(false);
    storage.map.delete(slotKey(1));
    storage.map.set(LEGACY_SAVE_KEY, payloads[0]!);
    const future = JSON.stringify({ version: SAVE_VERSION + 1 });
    const get = storage.getItem;
    let swapped = false;
    storage.getItem = k => {
      const raw = get(k);
      if (k === LEGACY_SAVE_KEY && !swapped) {
        swapped = true;
        storage.map.set(LEGACY_SAVE_KEY, future);
      }
      return raw;
    };
    const view = inspectSlots();
    expect(storage.map.get(LEGACY_SAVE_KEY)).toBe(future);
    expect(storage.map.has(slotKey(1))).toBe(false);
    expect(view.deleteTargets.get(1)?.current()).not.toBe(true);
  });

  it('never authorizes deleting a replacement that arrived during inspection', () => {
    seedThree(false);
    const get = storage.getItem;
    let changed = false;
    storage.getItem = key => {
      const raw = get(key);
      if (!changed && key === slotKey(2)) {
        changed = true;
        storage.map.set(key, payloads[0]!);
      }
      return raw;
    };
    const view = inspectSlots();
    expect(view.summaries[1]?.week).toBe(7);
    expect(view.listings[1]?.meta?.week).toBe(7);
    expect(view.deleteTargets.get(2)).toBeNull();
    expect(inspectSlots().summaries[1]?.week).toBe(19);
  });
});
