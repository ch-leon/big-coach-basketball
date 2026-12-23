// src/commercial/flags.ts — the `commercial` feature flag (commercial foundations 03, #362).
//
// Everything commercial (the demo gate, the paywall, a login entry) sits behind
// this one switch. On only when the build sets VITE_COMMERCIAL=1, or in a dev
// build (`npm run dev`) opened with `?commercial=1`. The GitHub Pages build sets
// neither, so there it is always off and the game plays as it always has.
//
// The dev site (VITE_APP_ENV=dev) and local dev also offer Developer settings'
// "Prologue & free-trial mode" (DEV_PROLOGUE_MODE_KEY): on, the title shows Grand
// Final Week and the paywall sells through the test store. On the dev site it is ON
// by default (Leon, 18 Dec 2026), so testers land in Grand Final Week; local dev
// (`npm run dev`, vitest) keeps it off by default. A stored '1' or '0' overrides
// either default on this device. A release build (VITE_RELEASE) or one with
// Developer settings off never reads it, and the production, Pages, Android and
// ordinary CI builds do not bundle it at all.

/// <reference types="vite/client" />
import { browserStorage } from '../core/storage/local';
import { DEV_PROLOGUE_MODE_KEY } from '../core/storageKeys';
import { devSettingsFrom, releaseFrom } from '../labs/flags';

/** The bits of the build's env the flag reads (import.meta.env in the game). */
export interface FlagEnv {
  DEV?: boolean;
  VITE_COMMERCIAL?: string;
  VITE_APP_ENV?: string;
  VITE_RELEASE?: string;
  VITE_DEV_SETTINGS?: string;
}

/** Pure: whether a build with `env`, opened at `search`, runs commercial. The URL param counts in DEV only. */
export function commercialFrom(env: FlagEnv, search: string): boolean {
  if (env.VITE_COMMERCIAL === '1') return true;
  return env.DEV === true && new URLSearchParams(search).get('commercial') === '1';
}

/**
 * Pure: whether a build with `env` offers the Developer settings prologue toggle. Local dev
 * or the dev site, never a release build, and only while Developer settings are on.
 */
export function devPrologueToggleBuild(env: FlagEnv): boolean {
  if (env.DEV !== true && env.VITE_APP_ENV !== 'dev') return false;
  return !releaseFrom(env) && devSettingsFrom(env);
}

/**
 * Pure: the toggle's value with nothing stored. On for the dev site (so testers land straight
 * in Grand Final Week), off for local dev, and off wherever the toggle isn't offered.
 */
export function devPrologueDefaultOn(env: FlagEnv): boolean {
  return env.VITE_APP_ENV === 'dev' && devPrologueToggleBuild(env);
}

/**
 * Pure: whether the prologue mode is on for a build with `env` and the stored override
 * (`'1'` on, `'0'` off, anything else falls back to the build's default).
 */
export function devPrologueModeFrom(env: FlagEnv, stored: string | null): boolean {
  if (!devPrologueToggleBuild(env)) return false;
  if (stored === '1') return true;
  if (stored === '0') return false;
  return devPrologueDefaultOn(env);
}

/**
 * Pure: COMMERCIAL_AVAILABLE for a build with `env`. Kept in step with the constant below,
 * which must stay one expression of `import.meta.env` reads so the bundler can fold it.
 */
export function commercialAvailableFrom(env: FlagEnv): boolean {
  return env.DEV === true || env.VITE_COMMERCIAL === '1'
    || (env.VITE_APP_ENV === 'dev' && env.VITE_RELEASE !== '1' && env.VITE_DEV_SETTINGS !== '0');
}

/** A test's forced value; null reads the build. */
let forced: boolean | null = null;
let cached: boolean | null = null;

/**
 * Lets the bundler omit demo screens in builds without the commercial switch. The dev site
 * (VITE_APP_ENV=dev, not a release, Developer settings on) keeps them for the prologue toggle.
 * Same rule as commercialAvailableFrom; no function calls here, or the bundler cannot fold it.
 */
export const COMMERCIAL_AVAILABLE = import.meta.env.DEV || import.meta.env.VITE_COMMERCIAL === '1'
  || (import.meta.env.VITE_APP_ENV === 'dev' && import.meta.env.VITE_RELEASE !== '1' && import.meta.env.VITE_DEV_SETTINGS !== '0');

/** True when this build runs the commercial code paths. Read once per page. */
export function commercialEnabled(): boolean {
  if (!COMMERCIAL_AVAILABLE) return false;
  if (forced !== null) return forced;
  if (cached === null) {
    cached = commercialFrom(import.meta.env, typeof location === 'undefined' ? '' : location.search)
      || devPrologueModeOn();
  }
  return cached;
}

/** Test hook: force the flag on or off (null goes back to reading the build). */
export function __setCommercial(on: boolean | null): void {
  forced = on;
  cached = null;
}

/** This device's stored override: `'1'` on, `'0'` off, null for the build's default (or unreadable storage). */
export function devPrologueModeStored(): string | null {
  try {
    const v = browserStorage()?.getItem(DEV_PROLOGUE_MODE_KEY) ?? null;
    return v === '1' || v === '0' ? v : null;
  } catch { return null; }
}

/** Whether the prologue mode is on in this build and browser (the panel's checkbox). */
export function devPrologueModeOn(): boolean {
  return devPrologueModeFrom(import.meta.env, devPrologueModeStored());
}

/**
 * Store the prologue toggle as an explicit override ('1' on, '0' off), so turning it off
 * sticks on the dev site, where it is on by default. The flag is read again on its next ask.
 * False when storage is missing or refused the write: the toggle stays as it was.
 */
export function setDevPrologueModeStored(on: boolean): boolean {
  let stored = false;
  try {
    const storage = browserStorage();
    if (storage) { storage.setItem(DEV_PROLOGUE_MODE_KEY, on ? '1' : '0'); stored = true; }
  } catch { /* Storage blocked: the toggle stays as it was. */ }
  cached = null;
  return stored;
}
