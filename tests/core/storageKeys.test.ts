import { describe, expect, it } from 'vitest';
import {
  LAST_SEEN_VERSION_KEY, LABS_KEY, DEV_SETTINGS_UNLOCK_KEY, DEV_TEST_BACKUP_KEY, DEV_TEST_DISPLACED_KEY, DEV_TEST_PREFIX, CORRUPT_SAVE_KEY, DEVICE_ID_KEY, IOS_INSTALL_HINT_KEY, LEGACY_SAVE_KEY, LIVE_MATCH_PREFIX,
  coachMilestonesKey, liveMatchKey, recoveryKey, RECRUIT_VIEW_KEY, SQUAD_VIEW_KEY, retiredNoticeKey, retiredSaveKey, SAVE_META_PREFIX, SAVE_SLOT_PREFIX, saveMetaKey, slotKey,
  IOS_LOOKUP_KEY, UPDATE_DISMISSED_KEY, SOUND_PREFS_KEY,
  SLOW_MOTION_KEY,
} from '../../src/core/storageKeys';
import { CORRUPT_KEY, SAVE_KEY, slotKey as saveSlotKey } from '../../src/core/save';
import { liveMatchKey as recordKey } from '../../src/systems/liveMatchRecord';

// #360: these keys hold players' careers. They must never follow the
// game's name, nor match a key of the rugby league game this was forked from. If this test fails, a rename is about to wipe saves:
// put the old string back.

describe('frozen storage keys (#360)', () => {
  it('pins every key string', () => {
    expect(LAST_SEEN_VERSION_KEY).toBe('hoops-sim.lastSeenVersion');

    expect(SLOW_MOTION_KEY).toBe('hoops-sim.slowMotion');
    expect(LABS_KEY).toBe('hoops-sim-labs');
    expect(DEV_SETTINGS_UNLOCK_KEY).toBe('hoops-sim-dev-settings-unlocked');
    expect(DEV_TEST_PREFIX).toBe('hoops-sim-devtest:');
    expect(DEV_TEST_BACKUP_KEY).toBe('hoops-sim-devtest-backup');
    expect(DEV_TEST_DISPLACED_KEY).toBe('hoops-sim-devtest-displaced');
    expect(SAVE_SLOT_PREFIX).toBe('hoops-sim-save-slot-');
    expect([1, 2, 3].map(slotKey)).toEqual(['hoops-sim-save-slot-1', 'hoops-sim-save-slot-2', 'hoops-sim-save-slot-3']);
    expect(LEGACY_SAVE_KEY).toBe('hoops-sim-save-v1');
    expect(CORRUPT_SAVE_KEY).toBe('hoops-sim-save-corrupt');
    expect([1, 2, 3].map(recoveryKey)).toEqual(['hoops-sim-save-recovery-1', 'hoops-sim-save-recovery-2', 'hoops-sim-save-recovery-3']);
    expect(retiredSaveKey(1)).toBe('hoops-sim-save-retired-1');
    expect(retiredNoticeKey(1)).toBe('hoops-sim-save-retired-notice-1');
    expect(SAVE_META_PREFIX).toBe('hoops-sim-save-meta-');
    expect([1, 2, 3].map(saveMetaKey)).toEqual(['hoops-sim-save-meta-1', 'hoops-sim-save-meta-2', 'hoops-sim-save-meta-3']);
    expect(coachMilestonesKey(2)).toBe('hoops-sim-coach-milestones-2');
    expect(DEVICE_ID_KEY).toBe('hoops-sim-device-id');
    expect(LIVE_MATCH_PREFIX).toBe('hoops-live-match-');
    expect([1, 2, 3].map(liveMatchKey)).toEqual(['hoops-live-match-1', 'hoops-live-match-2', 'hoops-live-match-3']);
    expect(IOS_INSTALL_HINT_KEY).toBe('hoops-sim.iosInstallHintShown');
    expect(IOS_LOOKUP_KEY).toBe('hoops-sim.iosLookupAt');
    expect(UPDATE_DISMISSED_KEY).toBe('hoops-sim.dismissedUpdate');
    expect(SOUND_PREFS_KEY).toBe('hoops-sim.soundPrefs');
    expect(RECRUIT_VIEW_KEY).toBe('hoops-sim.recruitView');
    expect(SQUAD_VIEW_KEY).toBe('hoops-sim.squadView');
  });

  it('is the one source the save code and the live-match record use', () => {
    expect(SAVE_KEY).toBe('hoops-sim-save-v1');
    expect(CORRUPT_KEY).toBe('hoops-sim-save-corrupt');
    expect(saveSlotKey(2)).toBe('hoops-sim-save-slot-2');
    expect(recordKey(3)).toBe('hoops-live-match-3');
  });
});
