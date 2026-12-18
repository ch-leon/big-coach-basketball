import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  COMMERCIAL_AVAILABLE, commercialAvailableFrom, commercialEnabled, commercialFrom, devPrologueDefaultOn, devPrologueModeFrom, devPrologueModeOn,
  devPrologueModeStored, devPrologueToggleBuild,
  setDevPrologueModeStored, __setCommercial, type FlagEnv,
} from '../../src/commercial/flags';
import { DEV_PROLOGUE_MODE_KEY } from '../../src/core/storageKeys';
import { stubLocalStorage } from './memStorage';

afterEach(() => {
  __setCommercial(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('commercial flag (#362)', () => {
  it('is off by default: no env, no URL param', () => {
    expect(commercialEnabled()).toBe(false);
    expect(commercialFrom({ DEV: false }, '')).toBe(false);
    expect(commercialFrom({ DEV: true }, '')).toBe(false);
  });

  it('is on when the build sets VITE_COMMERCIAL=1, dev or production', () => {
    expect(commercialFrom({ DEV: false, VITE_COMMERCIAL: '1' }, '')).toBe(true);
    expect(commercialFrom({ DEV: true, VITE_COMMERCIAL: '1' }, '')).toBe(true);
    expect(commercialFrom({ DEV: false, VITE_COMMERCIAL: '0' }, '')).toBe(false);
    vi.stubEnv('VITE_COMMERCIAL', '1');
    __setCommercial(null); // read the build again
    expect(commercialEnabled()).toBe(true);
  });

  it('takes ?commercial=1 in a dev build only', () => {
    expect(commercialFrom({ DEV: true }, '?commercial=1')).toBe(true);
    expect(commercialFrom({ DEV: true }, '?e2e&commercial=1')).toBe(true);
    expect(commercialFrom({ DEV: true }, '?commercial=0')).toBe(false);
    expect(commercialFrom({ DEV: false }, '?commercial=1')).toBe(false);
    // The test run is a dev build: the page's own URL is read.
    vi.stubGlobal('location', { search: '?commercial=1' });
    __setCommercial(null);
    expect(commercialEnabled()).toBe(true);
  });

  it('can be forced by a test either way', () => {
    __setCommercial(true);
    expect(commercialEnabled()).toBe(true);
    vi.stubEnv('VITE_COMMERCIAL', '1');
    __setCommercial(false);
    expect(commercialEnabled()).toBe(false);
  });
});

// The dev site's Developer settings toggle: Grand Final Week and the paywall (test store)
// without a commercial build. Never in prod, Pages, Android or an ordinary build.
const DEV_SITE: FlagEnv = { DEV: false, VITE_APP_ENV: 'dev' };
const ORDINARY: FlagEnv = { DEV: false };
const PROD: FlagEnv = { DEV: false, VITE_APP_ENV: 'prod', VITE_RELEASE: '1', VITE_DEV_SETTINGS: '0' };
const PAGES: FlagEnv = { DEV: false, VITE_APP_ENV: 'pages' };
const ANDROID: FlagEnv = { DEV: false, VITE_APP_ENV: 'android-test' };
const LOCAL_DEV: FlagEnv = { DEV: true };

describe('the dev prologue toggle', () => {
  it('is offered by the dev site and local dev only', () => {
    expect(devPrologueToggleBuild(DEV_SITE)).toBe(true);
    expect(devPrologueToggleBuild(LOCAL_DEV)).toBe(true);
    for (const env of [ORDINARY, PROD, PAGES, ANDROID]) expect(devPrologueToggleBuild(env)).toBe(false);
  });

  it('is never offered in a release build or with Developer settings off', () => {
    for (const v of ['1', 'true', 'on', 'yes']) {
      expect(devPrologueToggleBuild({ ...DEV_SITE, VITE_RELEASE: v })).toBe(false);
      expect(devPrologueToggleBuild({ ...LOCAL_DEV, VITE_RELEASE: v })).toBe(false);
    }
    for (const v of ['0', 'false', 'off', 'no']) expect(devPrologueToggleBuild({ ...DEV_SITE, VITE_DEV_SETTINGS: v })).toBe(false);
    expect(devPrologueToggleBuild({ ...DEV_SITE, VITE_DEV_SETTINGS: '1', VITE_RELEASE: '0' })).toBe(true);
  });

  it('bundles the commercial screens on the dev site, never in prod, Pages, Android or an ordinary build', () => {
    expect(commercialAvailableFrom(DEV_SITE)).toBe(true);
    expect(commercialAvailableFrom(LOCAL_DEV)).toBe(true);
    expect(commercialAvailableFrom({ DEV: false, VITE_COMMERCIAL: '1' })).toBe(true);
    for (const env of [ORDINARY, PROD, PAGES, ANDROID]) expect(commercialAvailableFrom(env)).toBe(false);
    expect(commercialAvailableFrom({ ...DEV_SITE, VITE_RELEASE: '1' })).toBe(false);
    expect(commercialAvailableFrom({ ...DEV_SITE, VITE_DEV_SETTINGS: '0' })).toBe(false);
    // The constant the bundler folds follows the same rule for this (test) build.
    expect(COMMERCIAL_AVAILABLE).toBe(commercialAvailableFrom(import.meta.env));
  });

  it('keeps the address and build switch as they were', () => {
    expect(commercialFrom(DEV_SITE, '?commercial=1')).toBe(false);
    expect(commercialFrom(PROD, '?commercial=1')).toBe(false);
    expect(commercialFrom({ ...DEV_SITE, VITE_COMMERCIAL: '1' }, '')).toBe(true);
  });

  it('is on by default on the dev site only; local dev and every other build default off', () => {
    expect(devPrologueDefaultOn(DEV_SITE)).toBe(true);
    expect(devPrologueDefaultOn({ ...DEV_SITE, DEV: true })).toBe(true);
    for (const env of [LOCAL_DEV, ORDINARY, PROD, PAGES, ANDROID]) expect(devPrologueDefaultOn(env)).toBe(false);
    expect(devPrologueDefaultOn({ ...DEV_SITE, VITE_RELEASE: '1' })).toBe(false);
    expect(devPrologueDefaultOn({ ...DEV_SITE, VITE_DEV_SETTINGS: '0' })).toBe(false);
  });

  it('follows the stored override, else the default, and only where the toggle is offered', () => {
    // Dev site: default on, '0' turns it off, '1' back on.
    expect(devPrologueModeFrom(DEV_SITE, null)).toBe(true);
    expect(devPrologueModeFrom(DEV_SITE, '0')).toBe(false);
    expect(devPrologueModeFrom(DEV_SITE, '1')).toBe(true);
    expect(devPrologueModeFrom(DEV_SITE, 'junk')).toBe(true);
    // Local dev: default off, '1' turns it on.
    expect(devPrologueModeFrom(LOCAL_DEV, null)).toBe(false);
    expect(devPrologueModeFrom(LOCAL_DEV, '1')).toBe(true);
    expect(devPrologueModeFrom(LOCAL_DEV, '0')).toBe(false);
    // Nowhere else, whatever is stored.
    for (const env of [ORDINARY, PROD, PAGES, ANDROID, { ...DEV_SITE, VITE_RELEASE: '1' }, { ...DEV_SITE, VITE_DEV_SETTINGS: '0' }]) {
      for (const stored of [null, '1', '0']) expect(devPrologueModeFrom(env, stored)).toBe(false);
    }
  });

  it('local dev (vitest): off by default, stored on this device as an explicit 1 or 0', () => {
    const storage = stubLocalStorage();
    expect(devPrologueModeStored()).toBeNull();
    expect(devPrologueModeOn()).toBe(false);
    expect(commercialEnabled()).toBe(false);
    setDevPrologueModeStored(true);
    expect(storage.map.get(DEV_PROLOGUE_MODE_KEY)).toBe('1');
    expect(devPrologueModeOn()).toBe(true);
    expect(commercialEnabled()).toBe(true);
    setDevPrologueModeStored(false);
    expect(storage.map.get(DEV_PROLOGUE_MODE_KEY)).toBe('0');
    expect(devPrologueModeOn()).toBe(false);
    expect(commercialEnabled()).toBe(false);
  });

  it('dev site: on with nothing stored, off once switched off (survives a reload), and back on', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_APP_ENV', 'dev');
    const storage = stubLocalStorage();
    __setCommercial(null);
    expect(commercialEnabled()).toBe(true);
    setDevPrologueModeStored(false);
    expect(storage.map.get(DEV_PROLOGUE_MODE_KEY)).toBe('0');
    expect(commercialEnabled()).toBe(false);
    __setCommercial(null); // a fresh page
    expect(commercialEnabled()).toBe(false);
    setDevPrologueModeStored(true);
    expect(storage.map.get(DEV_PROLOGUE_MODE_KEY)).toBe('1');
    expect(commercialEnabled()).toBe(true);
  });

  it('survives a reload in local dev: a stored 1 is read on a fresh page', () => {
    stubLocalStorage({ [DEV_PROLOGUE_MODE_KEY]: '1' });
    __setCommercial(null);
    expect(commercialEnabled()).toBe(true);
  });

  it('ignores the stored toggle and the dev-site default in a release build or with Developer settings off', () => {
    stubLocalStorage({ [DEV_PROLOGUE_MODE_KEY]: '1' });
    for (const appEnv of ['', 'dev']) {
      vi.stubEnv('VITE_APP_ENV', appEnv);
      vi.stubEnv('VITE_RELEASE', '1');
      __setCommercial(null);
      expect(commercialEnabled()).toBe(false);
      vi.unstubAllEnvs();
      vi.stubEnv('VITE_APP_ENV', appEnv);
      vi.stubEnv('VITE_DEV_SETTINGS', '0');
      __setCommercial(null);
      expect(commercialEnabled()).toBe(false);
      vi.unstubAllEnvs();
    }
  });

  it('ignores the stored toggle on a non-dev build (Pages, prod stamp, ordinary)', () => {
    for (const stored of [{}, { [DEV_PROLOGUE_MODE_KEY]: '1' }]) {
      stubLocalStorage(stored);
      vi.stubEnv('DEV', false);
      for (const appEnv of ['pages', 'prod', 'android-test', '']) {
        vi.stubEnv('VITE_APP_ENV', appEnv);
        __setCommercial(null);
        expect(commercialEnabled()).toBe(false);
      }
    }
    vi.stubEnv('VITE_APP_ENV', 'dev');
    __setCommercial(null);
    expect(commercialEnabled()).toBe(true);
  });

  it('only a stored "1" or "0" counts, and blocked storage reads as the build default', () => {
    stubLocalStorage({ [DEV_PROLOGUE_MODE_KEY]: 'true' });
    expect(devPrologueModeStored()).toBeNull();
    expect(devPrologueModeOn()).toBe(false);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } });
    expect(devPrologueModeStored()).toBeNull();
    expect(() => setDevPrologueModeStored(true)).not.toThrow();
    __setCommercial(null);
    expect(commercialEnabled()).toBe(false); // local dev default
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_APP_ENV', 'dev');
    __setCommercial(null);
    expect(commercialEnabled()).toBe(true); // dev-site default
  });
});
