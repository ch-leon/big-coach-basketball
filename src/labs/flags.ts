// Developer settings (was Labs: match controls, Leon, 30 Oct; #519). Browser-local, never in GameState.
// One JSON value under LABS_KEY: whether the page is shown, the experiments and
// overrides switched on, the hints seen, and the playtest career's marker. Old
// values (visible, on, hintsSeen only) still read as they always did.
//
// The Settings entry needs the build switch (on unless VITE_DEV_SETTINGS is 0, see
// devSettingsFrom) and, since Leon's testing build (8 Dec 2026), five quick taps on
// the title's logo on this device (DEV_SETTINGS_UNLOCK_KEY, its own key, outside this
// JSON). Neither is written into this key, so turning the switch off hides the entry
// again for anyone who never opened ?labs=1.
//
// A release build (VITE_RELEASE, see releaseFrom) has no way in at all: ?labs=1, a
// stored page, a playtest career's marker and the logo taps are all ignored, and every
// experiment and override reads as its default.
// releaseBuild() is that one rule; main.ts and fx/pwa.ts ask it before booting #lab,
// #artlab or the ?e2e hooks.
/// <reference types="vite/client" />
import { browserStorage } from '../core/storage/local';
import { DEV_SETTINGS_UNLOCK_KEY, LABS_KEY } from '../core/storageKeys';

/** The playtest career in use on this browser (#519): what it was set up as, and the slot of the career put away. */
export interface TestCareerMarker {
  preset: 'club';
  /** True until the page that builds the preset has saved it. */
  fresh: boolean;
  /** The normal slot that was active, for the return. */
  from: number;
}

export interface LabsState {
  visible: boolean;
  on: Record<string, boolean>;
  hintsSeen: string[];
  /** Developer overrides (#519), e.g. OPEN_SCREENS. Absent in a value from before them. */
  overrides?: Record<string, boolean>;
  /** Set while the playtest career is the one being played (#519). */
  testCareer?: TestCareerMarker;
}

/** The override that opens the Office screens before their round (#519). Browser-local, never saved. */
export const OPEN_SCREENS = 'open-screens';

/** The override that renders the canvas in CSS pixels, as before #627: the fallback if device-density rendering is slow on a phone. Browser-local, never saved. */
export const CSS_PIXELS = 'css-pixels';

const empty = (): LabsState => ({ visible: false, on: {}, hintsSeen: [] });
const flagMap = (x: unknown): x is Record<string, boolean> =>
  !!x && typeof x === 'object' && !Array.isArray(x) && Object.values(x).every((v) => typeof v === 'boolean');
function readMarker(x: unknown): TestCareerMarker | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const m = x as Partial<TestCareerMarker>;
  if (m.preset !== 'club' || typeof m.fresh !== 'boolean' || typeof m.from !== 'number' || !Number.isInteger(m.from)) return undefined;
  return { preset: m.preset, fresh: m.fresh, from: m.from };
}
export function readLabs(raw: unknown): LabsState {
  try {
    const x = typeof raw === 'string' ? JSON.parse(raw) as unknown : raw;
    if (!x || typeof x !== 'object') return empty();
    const s = x as Partial<LabsState>;
    if (typeof s.visible !== 'boolean' || !flagMap(s.on)
      || !Array.isArray(s.hintsSeen) || s.hintsSeen.some((v) => typeof v !== 'string')) return empty();
    const out: LabsState = { visible: s.visible, on: { ...s.on }, hintsSeen: [...s.hintsSeen] };
    // The newer fields are read on their own: a bad one is dropped, never the rest.
    if (flagMap(s.overrides) && Object.keys(s.overrides).length) out.overrides = { ...s.overrides };
    const marker = readMarker(s.testCareer);
    if (marker) out.testCareer = marker;
    return out;
  } catch { return empty(); }
}
export function labsVisibleFrom(search: string, stored: unknown): boolean {
  // Not the build switch. Remembering that would keep the page after VITE_DEV_SETTINGS=0.
  return new URLSearchParams(search).get('labs') === '1' || readLabs(stored).visible;
}

/** Build env the Developer settings switch reads (`import.meta.env` in the game). */
export interface DevSettingsEnv {
  VITE_DEV_SETTINGS?: string;
  VITE_RELEASE?: string;
}

/**
 * A release build (the production site): `VITE_RELEASE` is `1`, `true`, `on` or `yes`.
 * Unset (or anything else) is a testing build, exactly as before the switch.
 */
export function releaseFrom(env: DevSettingsEnv): boolean {
  const v = (env.VITE_RELEASE ?? '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'on' || v === 'yes';
}

/**
 * This is a release build: Developer settings and every developer back door are shut,
 * whatever the address or storage says. Read on each call so a test can stub the env.
 */
export function releaseBuild(): boolean {
  return releaseFrom({ VITE_RELEASE: import.meta.env.VITE_RELEASE });
}

/**
 * Developer settings in Settings. On unless the build sets `VITE_DEV_SETTINGS`
 * to `0`, `false`, `off` or `no`. Unset (GitHub Pages, the Android test APK,
 * local dev) is on. Before launch, set it to `0`.
 */
export function devSettingsFrom(env: DevSettingsEnv): boolean {
  const v = (env.VITE_DEV_SETTINGS ?? '').trim().toLowerCase();
  return v !== '0' && v !== 'false' && v !== 'off' && v !== 'no';
}

/** This build shows the Settings entry. Never in a release build. Read on each call so a test can stub the env. */
export function devSettingsBuildOn(): boolean {
  return !releaseBuild() && devSettingsFrom({ VITE_DEV_SETTINGS: import.meta.env.VITE_DEV_SETTINGS });
}

/**
 * Which dev tool the address boots instead of the game: `#artlab`, the match lab
 * (`isLabHash`, passed in so this file does not pull in the lab), or none. Always
 * none in a release build, where the normal game boots.
 */
export function devBootTarget(hash: string, isLabHash: (hash: string) => boolean): 'artlab' | 'lab' | null {
  if (releaseBuild()) return null;
  if (hash === '#artlab') return 'artlab';
  return isLabHash(hash) ? 'lab' : null;
}

/** `?e2e` installs the window.__nrl* hooks for the browser check (scripts/e2e-club.mjs). Never in a release build. */
export function e2eHooksOn(search: string): boolean {
  return !releaseBuild() && new URLSearchParams(search).has('e2e');
}
let cached: LabsState | null = null;
function state(): LabsState {
  if (!cached) {
    let raw: string | null = null;
    try { raw = browserStorage()?.getItem(LABS_KEY) ?? null; } catch { /* Storage blocked. */ }
    cached = readLabs(raw);
    // A release build never takes ?labs=1, nor writes it down.
    if (!releaseBuild() && labsVisibleFrom(typeof location === 'undefined' ? '' : location.search, raw)) {
      cached.visible = true;
      persist();
    }
  }
  return cached;
}
/**
 * What applies on this page. In a release build only the hints seen: every developer
 * field (page shown, experiments, overrides, the playtest career's marker) reads as unset, whatever is stored. Readers use this; the setters
 * below refuse in a release build.
 */
function applied(): LabsState {
  const s = state();
  return releaseBuild() ? { ...empty(), hintsSeen: s.hintsSeen } : s;
}
/** A title tab may still have the marker from before a switch or preset build. */
export function currentTestCareer(marker: TestCareerMarker | undefined): boolean {
  try {
    const stored = readLabs(browserStorage()?.getItem(LABS_KEY)).testCareer;
    return stored?.preset === marker?.preset && stored?.from === marker?.from && stored?.fresh === marker?.fresh;
  } catch { return false; }
}

/** Write the value only if this page is still in the same career. */
function persist(changingCareer = false): boolean {
  try {
    const s = browserStorage();
    if (!s || (!changingCareer && !currentTestCareer(cached?.testCareer))) return false;
    const text = JSON.stringify(cached);
    s.setItem(LABS_KEY, text);
    return s.getItem(LABS_KEY) === text;
  } catch { return false; /* Local session still works. */ }
}
/** The old unlock: ?labs=1 was opened here, or a playtest career is on (its way back is here). */
export function labsVisible(): boolean { const s = applied(); return s.visible || s.testCareer !== undefined; }
/**
 * Five quick taps on the title's logo showed Developer settings on this device (Leon, 8 Dec 2026).
 * Read from storage on each call; false when storage is blocked.
 */
export function devSettingsUnlocked(): boolean {
  if (releaseBuild()) return false;
  try { return browserStorage()?.getItem(DEV_SETTINGS_UNLOCK_KEY) === '1'; } catch { return false; }
}
/** Show (the logo taps) or hide (Hide developer settings) the entry. Touches no other value. */
export function setDevSettingsUnlocked(on: boolean): void {
  if (releaseBuild()) return;
  try {
    const s = browserStorage();
    if (on) s?.setItem(DEV_SETTINGS_UNLOCK_KEY, '1');
    else s?.removeItem(DEV_SETTINGS_UNLOCK_KEY);
  } catch { /* Storage blocked: the entry stays as it was. */ }
}
/**
 * The Settings entry: this build after the logo unlock, or the old unlock (?labs=1, a playtest
 * career). Showing or hiding it writes nothing else.
 */
export function devSettingsEntryVisible(): boolean { return (devSettingsBuildOn() && devSettingsUnlocked()) || labsVisible(); }
export function experimentOn(id: string): boolean {
  const s = applied();
  // A stored experiment stays inert while the page is hidden and the build switch is off.
  return (s.visible || devSettingsBuildOn()) && s.on[id] === true;
}
export function setExperiment(id: string, on: boolean): void { if (releaseBuild()) return; state().on[id] = on; persist(); }
/** A developer override (#519): while the page is unlocked, or while this build shows it. Off until switched on. */
export function overrideOn(id: string): boolean {
  const s = applied();
  return (labsVisible() || devSettingsBuildOn()) && s.overrides?.[id] === true;
}

/** An override, experiment or playtest career is actually on. The entry being listed is not. */
function developerChangesOn(): boolean {
  const s = applied();
  if (s.testCareer !== undefined) return true;
  if (Object.values(s.overrides ?? {}).some((v) => v === true)) return true;
  return Object.values(s.on).some((v) => v === true);
}

/**
 * Analytics treats this browser as Labs. With the build switch on, only
 * `developerChangesOn` does — seeing the entry does not. `?labs=1` is the
 * analytics guard's own URL check. With the switch off, today's rule: the page
 * having been shown, or a playtest career. In a release build nothing stored
 * counts, so this is false: a player there is a normal player. The guard's own
 * `?labs=1` URL check still keeps that one page load out (a release player has
 * no reason to type it, and the team checking the site does).
 */
export function labsBlocksAnalytics(): boolean {
  if (!devSettingsBuildOn()) return labsVisible();
  return developerChangesOn();
}
export function setOverride(id: string, on: boolean): void {
  if (releaseBuild()) return;
  const s = state();
  s.overrides = { ...s.overrides, [id]: on };
  persist();
}
/** Experiments and overrides off and the page hidden; hints seen and the playtest career's marker stay (the reset flow clears that one). */
export function turnAllOff(): void {
  if (releaseBuild()) return;
  const s = state();
  cached = { ...empty(), hintsSeen: [...s.hintsSeen], ...(s.testCareer ? { testCareer: s.testCareer } : {}) };
  persist();
}
export function hintSeen(id: string): boolean { return state().hintsSeen.includes(id); }
export function markHintSeen(id: string): void {
  if (!hintSeen(id)) state().hintsSeen.push(id);
  persist();
}
/** The playtest career on this browser, or null when the normal careers are in use (#519). */
export function testCareer(): TestCareerMarker | null { return applied().testCareer ?? null; }
/** Set or clear the playtest career's marker. False when it did not land, so a switch must not go ahead. */
export function setTestCareer(marker: TestCareerMarker | null): boolean {
  if (releaseBuild()) return false;
  const s = state();
  if (marker) s.testCareer = { ...marker };
  else delete s.testCareer;
  return persist(true);
}

/**
 * The developer/test session marker (#519), for anything that must leave testing
 * out. Null on a normal career. With the build switch on, the entry being shown
 * is not a session: null until an override, experiment or playtest
 * career is on. With the switch off, non-null whenever the page has been shown.
 * Analytics uses `labsBlocksAnalytics` (and the `?labs=1` URL check), not this.
 * The contract is in docs/specs/developer-settings.md.
 */
export interface DeveloperSession {
  /** A playtest career is the one being played. */
  testCareer: boolean;
  /** Overrides switched on (ids). */
  overrides: string[];
  /** Experiments switched on (ids). */
  experiments: string[];
}
export function developerSession(): DeveloperSession | null {
  // Switch on: a shown page with nothing switched on is a normal career (no DEV tag).
  // Switch off: any shown page is a session, as before, even with every control off.
  if (devSettingsBuildOn()) {
    if (!developerChangesOn()) return null;
  } else if (!labsVisible()) return null;
  const s = applied();
  const on = (m: Record<string, boolean> | undefined): string[] => Object.keys(m ?? {}).filter((k) => m![k] === true).sort();
  return { testCareer: s.testCareer !== undefined, overrides: on(s.overrides), experiments: on(s.on) };
}

/** Null restores browser state; an object supplies isolated test state. */
export function __setLabs(value: LabsState | null): void { cached = value === null ? null : readLabs(value); }
