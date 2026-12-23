// Developer settings' Prologue & free trial block: shown on the dev site and in local dev only,
// the toggle saves, stores and reloads to the title, and Reset removes only the prologue
// checkpoint and the test purchase.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyPrologueMode, PROLOGUE_RESET_KEYS, prologueModeModel, prologueModeOn, resetPrologueAndPurchase, type PrologueModeDeps,
} from '../../src/labs/prologueMode';
import { FINALS_KEYS } from '../../src/prologue/finalsTrial';
import { commercialEnabled, setDevPrologueModeStored, __setCommercial } from '../../src/commercial/flags';
import { getEntitlementService, __resetEntitlementService } from '../../src/commercial/entitlements';
import type { MatchProbe } from '../../src/labs/devCareer';
import {
  COMMERCIAL_FIRST_RUN_KEY, DEV_PROLOGUE_MODE_KEY, DEV_SETTINGS_UNLOCK_KEY, DEVICE_ID_KEY, ENTITLEMENTS_CACHE_KEY, ENTITLEMENTS_STUB_KEY,
  LABS_KEY, PROLOGUE_KEY, saveMetaKey, slotKey,
} from '../../src/core/storageKeys';
import { stubLocalStorage } from '../commercial/memStorage';

const idle: MatchProbe = { held: false, parked: false, resumable: false, advancing: false, matchScene: false };
const midMatch: MatchProbe = { ...idle, matchScene: true };

function deps(over: Partial<PrologueModeDeps> = {}): PrologueModeDeps {
  return {
    probe: idle, save: vi.fn(() => true), storage: stubLocalStorage(), persist: vi.fn(setDevPrologueModeStored),
    forgetEntitlements: vi.fn(), reload: vi.fn(), ...over,
  };
}

afterEach(() => { __setCommercial(null); __resetEntitlementService(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('the panel block', () => {
  it('shows on the dev site and in local dev, with the toggle and the reset', () => {
    for (const env of [{ DEV: false, VITE_APP_ENV: 'dev' }, { DEV: true }]) {
      const model = prologueModeModel(env, false);
      expect(model).toMatchObject({
        title: 'Prologue & free trial',
        toggle: { label: 'Prologue & free-trial mode', on: false, wait: null },
        reset: { label: 'Reset prologue & test purchase', wait: null },
      });
      expect(model!.toggle.note).toMatch(/Grand Final Week/);
      expect(model!.toggle.note).toMatch(/test store, no charge/);
      expect(model!.toggle.smallPrint).toMatch(/reloads to the title/);
      expect(model!.reset.note).toMatch(/Your careers stay/);
    }
    expect(prologueModeModel({ DEV: true }, true)!.toggle.on).toBe(true);
  });

  it('says the mode is on by default on the dev site, and off by default in local dev', () => {
    expect(prologueModeModel({ DEV: false, VITE_APP_ENV: 'dev' }, true)!.toggle.note).toMatch(/^On by default on the dev site.*Turn it off/);
    expect(prologueModeModel({ DEV: true }, false)!.toggle.note).toMatch(/^Turning it on/);
  });

  it('is absent in release, prod, Pages, Android and ordinary builds, and with Developer settings off', () => {
    for (const env of [
      { DEV: false },
      { DEV: false, VITE_APP_ENV: 'prod', VITE_RELEASE: '1', VITE_DEV_SETTINGS: '0' },
      { DEV: false, VITE_APP_ENV: 'pages' },
      { DEV: false, VITE_APP_ENV: 'android-test' },
      { DEV: false, VITE_APP_ENV: 'dev', VITE_RELEASE: '1' },
      { DEV: true, VITE_RELEASE: 'true' },
      { DEV: false, VITE_APP_ENV: 'dev', VITE_DEV_SETTINGS: '0' },
    ]) expect(prologueModeModel(env, true)).toBeNull();
  });

  it('carries the reason to wait to both controls', () => {
    const wait = 'Finish the match first, then come back here.';
    expect(prologueModeModel({ DEV: true }, false, wait)).toMatchObject({ toggle: { wait }, reset: { wait } });
  });

  it('reads the stored toggle for its checkbox, else the build default', () => {
    stubLocalStorage();
    expect(prologueModeOn()).toBe(false); // local dev: off by default
    setDevPrologueModeStored(true);
    expect(prologueModeOn()).toBe(true);
  });

  it('ticks the checkbox on the dev site with nothing stored, and unticks it once switched off', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_APP_ENV', 'dev');
    stubLocalStorage();
    expect(prologueModeOn()).toBe(true);
    setDevPrologueModeStored(false);
    expect(prologueModeOn()).toBe(false);
  });
});

describe('switching the mode', () => {
  it('saves the career, stores the choice and reloads, in that order', () => {
    const order: string[] = [];
    const d = deps({
      save: vi.fn(() => { order.push('save'); return true; }),
      persist: vi.fn((on: boolean) => { order.push(`persist:${on}`); return setDevPrologueModeStored(on); }),
      reload: vi.fn(() => { order.push('reload'); }),
    });
    expect(applyPrologueMode(true, d)).toEqual({ ok: true });
    expect(order).toEqual(['save', 'persist:true', 'reload']);
    expect((d.storage as Storage).getItem(DEV_PROLOGUE_MODE_KEY)).toBe('1');
    expect(commercialEnabled()).toBe(true);

    expect(applyPrologueMode(false, d)).toEqual({ ok: true });
    expect((d.storage as Storage).getItem(DEV_PROLOGUE_MODE_KEY)).toBe('0');
    expect(commercialEnabled()).toBe(false);
  });

  it('on the dev site, switching off stores an explicit 0 over the default, and on again a 1', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_APP_ENV', 'dev');
    const d = deps();
    expect(commercialEnabled()).toBe(true);
    expect(applyPrologueMode(false, d)).toEqual({ ok: true });
    expect((d.storage as Storage).getItem(DEV_PROLOGUE_MODE_KEY)).toBe('0');
    expect(commercialEnabled()).toBe(false);
    expect(applyPrologueMode(true, d)).toEqual({ ok: true });
    expect((d.storage as Storage).getItem(DEV_PROLOGUE_MODE_KEY)).toBe('1');
    expect(commercialEnabled()).toBe(true);
  });

  it('refuses mid-match without saving, storing or reloading', () => {
    const d = deps({ probe: midMatch });
    expect(applyPrologueMode(true, d)).toEqual({ ok: false, why: 'Finish the match first, then come back here.' });
    expect(d.save).not.toHaveBeenCalled();
    expect(d.persist).not.toHaveBeenCalled();
    expect(d.reload).not.toHaveBeenCalled();
  });

  it('reports a refused write instead of reloading as if the mode changed', () => {
    const d = deps();
    (d.storage as Storage).setItem = () => { throw new Error('QuotaExceededError'); };
    expect(applyPrologueMode(true, d)).toMatchObject({ ok: false, why: expect.stringMatching(/refused/) });
    expect(d.persist).toHaveBeenCalledWith(true);
    expect(d.reload).not.toHaveBeenCalled();
    expect(commercialEnabled()).toBe(false);
  });

  it('leaves the mode alone when the career did not save', () => {
    const d = deps({ save: vi.fn(() => false) });
    expect(applyPrologueMode(true, d)).toMatchObject({ ok: false, why: expect.stringMatching(/didn't save/) });
    expect(d.persist).not.toHaveBeenCalled();
    expect(d.reload).not.toHaveBeenCalled();
    expect((d.storage as Storage).getItem(DEV_PROLOGUE_MODE_KEY)).toBeNull();
  });
});

describe('Reset prologue & test purchase', () => {
  const others: Record<string, string> = {
    [slotKey(1)]: '{"career":1}', [slotKey(2)]: '{"career":2}', [saveMetaKey(1)]: '{"meta":1}',
    [LABS_KEY]: '{"visible":true,"on":{},"hintsSeen":[]}', [DEV_SETTINGS_UNLOCK_KEY]: '1',
    [COMMERCIAL_FIRST_RUN_KEY]: '{"slots":[]}', [DEVICE_ID_KEY]: 'abc', [DEV_PROLOGUE_MODE_KEY]: '1',
  };

  it('removes exactly the prologue checkpoint, its finals club, the stub tier and the entitlement cache', () => {
    expect([...PROLOGUE_RESET_KEYS].sort()).toEqual([ENTITLEMENTS_CACHE_KEY, ENTITLEMENTS_STUB_KEY, PROLOGUE_KEY, ...FINALS_KEYS].sort());
    const storage = stubLocalStorage({
      ...others, [PROLOGUE_KEY]: '{"step":3}', [ENTITLEMENTS_STUB_KEY]: 'standard', [ENTITLEMENTS_CACHE_KEY]: '{"tier":"standard"}',
    });
    const d = deps({ storage });
    expect(resetPrologueAndPurchase(d)).toEqual({ ok: true });
    for (const key of PROLOGUE_RESET_KEYS) expect(storage.map.has(key)).toBe(false);
    // Careers, their meta, Developer settings, the first run, the device and the toggle itself all stay.
    for (const [key, value] of Object.entries(others)) expect(storage.map.get(key)).toBe(value);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect([...new Set(storage.writes)].sort()).toEqual([...PROLOGUE_RESET_KEYS].sort());
    expect(d.forgetEntitlements).toHaveBeenCalledOnce();
    expect(d.reload).toHaveBeenCalledOnce();
  });

  it('keeps a dev-site tester\'s "off" choice: Reset does not switch the mode back on', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_APP_ENV', 'dev');
    const d = deps(); // stubs the page's storage
    const storage = d.storage as ReturnType<typeof stubLocalStorage>;
    storage.setItem(DEV_PROLOGUE_MODE_KEY, '0');
    storage.setItem(PROLOGUE_KEY, '{"step":3}');
    expect(resetPrologueAndPurchase(d)).toEqual({ ok: true });
    expect(storage.map.get(DEV_PROLOGUE_MODE_KEY)).toBe('0');
    __setCommercial(null);
    expect(commercialEnabled()).toBe(false);
  });

  it('forgets the test purchase: the next entitlement service starts in the demo again', () => {
    const storage = stubLocalStorage();
    __setCommercial(true);
    void getEntitlementService().purchase('standard');
    expect(getEntitlementService().snapshot().tier).toBe('standard');
    expect(storage.map.get(ENTITLEMENTS_STUB_KEY)).toBe('standard');
    expect(resetPrologueAndPurchase(deps({ storage, forgetEntitlements: __resetEntitlementService }))).toEqual({ ok: true });
    expect(storage.map.has(ENTITLEMENTS_STUB_KEY)).toBe(false);
    expect(storage.map.has(ENTITLEMENTS_CACHE_KEY)).toBe(false);
    expect(getEntitlementService().snapshot().tier).toBe('demo');
  });

  it('does nothing mid-match or when the career did not save', () => {
    const initial = { ...others, [PROLOGUE_KEY]: '{"step":3}', [ENTITLEMENTS_STUB_KEY]: 'standard' };
    for (const over of [{ probe: midMatch }, { save: vi.fn(() => false) }]) {
      const storage = stubLocalStorage(initial);
      const d = deps({ storage, ...over });
      const res = resetPrologueAndPurchase(d);
      expect(res.ok).toBe(false);
      expect(storage.writes).toEqual([]);
      expect(d.forgetEntitlements).not.toHaveBeenCalled();
      expect(d.reload).not.toHaveBeenCalled();
    }
  });

  it('says so when storage cannot be reached or refuses, and does not reload', () => {
    const none = deps({ storage: null });
    expect(resetPrologueAndPurchase(none)).toMatchObject({ ok: false, why: expect.stringMatching(/can't be reached/) });
    expect(none.reload).not.toHaveBeenCalled();
    const refusing = deps({ storage: { getItem: () => null, setItem: () => {}, removeItem: () => { throw new Error('blocked'); } } });
    expect(resetPrologueAndPurchase(refusing)).toMatchObject({ ok: false, why: expect.stringMatching(/refused/) });
    expect(refusing.forgetEntitlements).not.toHaveBeenCalled();
    expect(refusing.reload).not.toHaveBeenCalled();
  });
});
