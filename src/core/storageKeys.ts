// src/core/storageKeys.ts — every key the game keeps in browser storage (#360).
//
// They name this repository, not the brand, and differ from every key of the rugby league game
// this was forked from: the two share a web address on GitHub Pages, and so their browser
// storage. Careers live under them, so once a build with the club game is out they must NEVER
// change: a new key would show every player an empty title screen. tests/core/storageKeys.test.ts pins
// each string, so renaming one fails CI. A new key gets a new name here and a pin
// there; an existing one never changes.
//
// No imports: save.ts, the live-match record and the PWA all read from here.

/** One save slot: `hoops-sim-save-slot-<1..3>`. */
export const SAVE_SLOT_PREFIX = 'hoops-sim-save-slot-';
/** The single save from before slots (GitHub #34). Kept until its data is safely in slot 1. */
export const LEGACY_SAVE_KEY = 'hoops-sim-save-v1';
/** The raw payload of the last corrupt save, kept for forensics. */
export const CORRUPT_SAVE_KEY = 'hoops-sim-save-corrupt';
/** A slot's metadata sidecar (#360): `hoops-sim-save-meta-<slot>`. Never inside the save JSON. */
export const SAVE_META_PREFIX = 'hoops-sim-save-meta-';
/** A random id for this browser, made once (#360). Not personal data. */
export const DEVICE_ID_KEY = 'hoops-sim-device-id';
/** The live match in progress beside a slot (coach calls #73): `hoops-live-match-<slot>`. */
export const LIVE_MATCH_PREFIX = 'hoops-live-match-';
/** Set once the iOS "Add to Home Screen" hint has shown (BAK-204). */
export const IOS_INSTALL_HINT_KEY = 'hoops-sim.iosInstallHintShown';

/** Store prompts are device preferences, independent of the current career. */
export const IOS_LOOKUP_KEY = 'hoops-sim.iosLookupAt';
export const UPDATE_DISMISSED_KEY = 'hoops-sim.dismissedUpdate';
/** The last mute and volume the game used, for the title song before a career loads (#977). */
export const SOUND_PREFS_KEY = 'hoops-sim.soundPrefs';

export function slotKey(slot: number): string {
  return `${SAVE_SLOT_PREFIX}${slot}`;
}

export function saveMetaKey(slot: number): string {
  return `${SAVE_META_PREFIX}${slot}`;
}

/** Device-local progress counters; never exported in a career or sent to PostHog. */
export function coachMilestonesKey(slot: number): string {
  return `hoops-sim-coach-milestones-${slot}`;
}

export function liveMatchKey(slot: number): string {
  return `${LIVE_MATCH_PREFIX}${slot}`;
}

/** Local experiments, never part of a career (Labs: match controls (Leon, 30 Oct)). */
export const LABS_KEY = 'hoops-sim-labs';
/**
 * Developer settings shown in Settings on this device (Leon, 8 Dec 2026): `'1'` after five quick
 * taps on the title's logo, removed by Hide developer settings. A device preference of its own,
 * outside LABS_KEY, so Reset all never touches it, and never in a save.
 */
export const DEV_SETTINGS_UNLOCK_KEY = 'hoops-sim-dev-settings-unlocked';

/**
 * Developer settings' playtest career (#519). Its whole career (slots, meta, live
 * match, device id) lives under this prefix, so a normal slot key never sees a
 * test write: `hoops-sim-devtest:hoops-sim-save-slot-1` and so on.
 */
export const DEV_TEST_PREFIX = 'hoops-sim-devtest:';
/** The normal career's keys, byte for byte, as they were when a playtest career was set up (#519). */
export const DEV_TEST_BACKUP_KEY = 'hoops-sim-devtest-backup';
/** A normal key found changed on the way back, kept here before the backup is put back (#519). */
export const DEV_TEST_DISPLACED_KEY = 'hoops-sim-devtest-displaced';

/** The commercial build's entitlement cache, dev stub and first run (#362, #364). */
export const ENTITLEMENTS_CACHE_KEY = 'hoops-sim-entitlements-cache';
export const ENTITLEMENTS_STUB_KEY = 'hoops-sim-entitlements-stub';
export const COMMERCIAL_FIRST_RUN_KEY = 'hoops-sim-commercial-first-run';
/** Big moments of a match slowed or not on this device: `'0'` is off. */
export const SLOW_MOTION_KEY = 'hoops-sim.slowMotion';
/** Recruit's Cards / List preference on this device. */
export const RECRUIT_VIEW_KEY = 'hoops-sim.recruitView';
/** Build's Cards / List preference on this device. */
export const BUILD_VIEW_KEY = 'hoops-sim.buildView';
/** Squad's Pitch / Cards / List preference on this device. */
export const SQUAD_VIEW_KEY = 'hoops-sim.squadView';

/** Original payloads preserved before migration/repair, scoped to a slot and career. */
export function recoveryKey(slot: number): string {
  return `hoops-sim-save-recovery-${slot}`;
}

/** Retired Classic saves and their title notice, outside the playable slot. */
export const RETIRED_SAVE_PREFIX = 'hoops-sim-save-retired-';
export const RETIRED_NOTICE_PREFIX = 'hoops-sim-save-retired-notice-';

export function retiredSaveKey(slot: number): string {
  return `${RETIRED_SAVE_PREFIX}${slot}`;
}

export function retiredNoticeKey(slot: number): string {
  return `${RETIRED_NOTICE_PREFIX}${slot}`;
}

/** Latest release seen on this device, shared across careers. */
export const LAST_SEEN_VERSION_KEY = 'hoops-sim.lastSeenVersion';
