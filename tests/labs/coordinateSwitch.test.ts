import { afterEach, expect, it, vi } from 'vitest';
import { stubLocalStorage } from '../commercial/memStorage';
import { setCareerNamespace } from '../../src/core/storage/local';
import { __setLabs, setExperiment } from '../../src/labs/flags';
import { DEV_TEST_PREFIX, LABS_KEY } from '../../src/core/storageKeys';
import {
  acquireSlotWriterSession, canWriteSlot, slotWriterLockName,
} from '../../src/core/storage/writerSession';
import { currentCareerMode, withCareerSwitch } from '../../src/labs/coordinateSwitch';
import { installLocks } from '../helpers/writerLocks';

it.each([null, DEV_TEST_PREFIX])('does not touch a busy slot during a developer switch (%s)', async namespace => {
  const { held } = installLocks();
  const busy = slotWriterLockName(3, namespace);
  held.add(busy);
  const switchCareer = vi.fn(() => ({ ok: true as const }));
  const result = await withCareerSwitch(switchCareer, () => true);
  expect(result).toMatchObject({ ok: false, why: expect.stringMatching(/another tab/) });
  expect(switchCareer).not.toHaveBeenCalled();
  expect(held).toEqual(new Set([busy]));
});

it('holds all affected slots during the switch and retains the existing active session', async () => {
  const { held } = installLocks();
  await acquireSlotWriterSession(2, null);
  const result = await withCareerSwitch(() => {
    for (const namespace of [null, DEV_TEST_PREFIX]) {
      for (const slot of [1, 2, 3]) expect(canWriteSlot(slot, namespace)).toBe(true);
    }
    return { ok: true };
  }, () => true);
  expect(result).toEqual({ ok: true });
  expect(held).toEqual(new Set([slotWriterLockName(2, null)]));
});

it('rechecks the confirmation after acquiring the slots', async () => {
  const { held } = installLocks();
  let connected = true;
  const switchCareer = vi.fn(() => ({ ok: true as const }));
  const pending = withCareerSwitch(switchCareer, () => connected);
  connected = false;
  expect((await pending).ok).toBe(false);
  expect(switchCareer).not.toHaveBeenCalled();
  expect(held.size).toBe(0);
});

afterEach(() => {
  __setLabs(null);
  setCareerNamespace(null);
});

it('rejects a stale playtest boot when another page has already built the preset', () => {
  const storage = stubLocalStorage();
  const testCareer = { preset: 'club' as const, fresh: true, from: 1 };
  const labs = { visible: true, on: {}, hintsSeen: [], testCareer };
  __setLabs(labs);
  setCareerNamespace(DEV_TEST_PREFIX);
  storage.setItem(LABS_KEY, JSON.stringify(labs));
  expect(currentCareerMode()).toBe(true);
  storage.setItem(LABS_KEY, JSON.stringify({ ...labs, testCareer: { ...testCareer, fresh: false } }));
  expect(currentCareerMode()).toBe(false);
});

it('a stale title cannot erase the playtest marker when changing another preference', () => {
  const storage = stubLocalStorage();
  const labs = { visible: true, on: {}, hintsSeen: [] };
  __setLabs(labs);
  const testCareer = { preset: 'club', fresh: true, from: 2 };
  storage.setItem(LABS_KEY, JSON.stringify({ ...labs, testCareer }));
  setExperiment('test-toggle', true);
  expect(JSON.parse(storage.getItem(LABS_KEY)!).testCareer).toEqual(testCareer);
  expect(currentCareerMode()).toBe(false);
});
