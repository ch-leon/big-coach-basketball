import { describe, expect, it } from 'vitest';
import { DEV_PROLOGUE_MODE_KEY, FINALS_PREFIX, FINALS_RUN_KEY, PROLOGUE_KEY } from '../../src/core/storageKeys';
import {
  LAST_SEEN_VERSION_KEY, LABS_KEY, DEV_SETTINGS_UNLOCK_KEY, ACADEMY_CLUB_KEY, ACADEMY_PIN_KEY, ROGUELITE_CARD_PREFIX, DEV_TEST_BACKUP_KEY, DEV_TEST_DISPLACED_KEY, DEV_TEST_PREFIX, CORRUPT_SAVE_KEY, DEVICE_ID_KEY, IOS_INSTALL_HINT_KEY, LEGACY_SAVE_KEY, LIVE_MATCH_PREFIX,
  coachMilestonesKey, liveMatchKey, recoveryKey, RECRUIT_VIEW_KEY, SQUAD_VIEW_KEY, retiredNoticeKey, retiredSaveKey, SAVE_META_PREFIX, SAVE_SLOT_PREFIX, saveMetaKey, slotKey,
  IOS_LOOKUP_KEY, UPDATE_DISMISSED_KEY, SOUND_PREFS_KEY, BIFF_GUIDE_KEY, MATCH_INTRO_KEY, MATCH_OPENER_KEY,
} from '../../src/core/storageKeys';
import { CORRUPT_KEY, SAVE_KEY, slotKey as saveSlotKey } from '../../src/core/save';
import { liveMatchKey as recordKey } from '../../src/systems/liveMatchRecord';

// #360: these keys hold players' careers. They are historical identifiers and must
// never follow the game's name. If this test fails, a rename is about to wipe saves:
// put the old string back.

describe('frozen storage keys (#360)', () => {
  it('pins every key string', () => {
    expect(LAST_SEEN_VERSION_KEY).toBe('nrlsim.lastSeenVersion');

    expect(PROLOGUE_KEY).toBe('nrl-sim-grand-final-week');
    expect(FINALS_PREFIX).toBe('nrl-sim-finals:');
    expect(FINALS_RUN_KEY).toBe('nrl-sim-finals:run');
    expect(DEV_PROLOGUE_MODE_KEY).toBe('nrl-sim-dev-prologue-mode');
    expect(LABS_KEY).toBe('nrl-sim-labs');
    expect(BIFF_GUIDE_KEY).toBe('nrl-sim-biff-guide-seen');
    expect(DEV_SETTINGS_UNLOCK_KEY).toBe('nrl-sim-dev-settings-unlocked');
    expect(ROGUELITE_CARD_PREFIX).toBe('nrl-sim-roguelite-card:');
    expect(ACADEMY_CLUB_KEY).toBe('nrl-sim-roguelite-club:academy');
    expect(ACADEMY_PIN_KEY).toBe('nrl-sim-roguelite-pin:academy');
    expect(DEV_TEST_PREFIX).toBe('nrl-sim-devtest:');
    expect(DEV_TEST_BACKUP_KEY).toBe('nrl-sim-devtest-backup');
    expect(DEV_TEST_DISPLACED_KEY).toBe('nrl-sim-devtest-displaced');
    expect(SAVE_SLOT_PREFIX).toBe('nrl-sim-save-slot-');
    expect([1, 2, 3].map(slotKey)).toEqual(['nrl-sim-save-slot-1', 'nrl-sim-save-slot-2', 'nrl-sim-save-slot-3']);
    expect(LEGACY_SAVE_KEY).toBe('nrl-sim-save-v1');
    expect(CORRUPT_SAVE_KEY).toBe('nrl-sim-save-corrupt');
    expect([1, 2, 3].map(recoveryKey)).toEqual(['nrl-sim-save-recovery-1', 'nrl-sim-save-recovery-2', 'nrl-sim-save-recovery-3']);
    expect(retiredSaveKey(1)).toBe('nrl-sim-save-retired-1');
    expect(retiredNoticeKey(1)).toBe('nrl-sim-save-retired-notice-1');
    expect(SAVE_META_PREFIX).toBe('nrl-sim-save-meta-');
    expect([1, 2, 3].map(saveMetaKey)).toEqual(['nrl-sim-save-meta-1', 'nrl-sim-save-meta-2', 'nrl-sim-save-meta-3']);
    expect(coachMilestonesKey(2)).toBe('nrl-sim-coach-milestones-2');
    expect(DEVICE_ID_KEY).toBe('nrl-sim-device-id');
    expect(LIVE_MATCH_PREFIX).toBe('nrl-live-match-');
    expect([1, 2, 3].map(liveMatchKey)).toEqual(['nrl-live-match-1', 'nrl-live-match-2', 'nrl-live-match-3']);
    expect(IOS_INSTALL_HINT_KEY).toBe('nrlsim.iosInstallHintShown');
    expect(IOS_LOOKUP_KEY).toBe('nrlsim.iosLookupAt');
    expect(UPDATE_DISMISSED_KEY).toBe('nrlsim.dismissedUpdate');
    expect(SOUND_PREFS_KEY).toBe('nrlsim.soundPrefs');
    expect(MATCH_INTRO_KEY).toBe('nrlsim.matchIntro');
    expect(MATCH_OPENER_KEY).toBe('nrlsim.matchOpener');
    expect(RECRUIT_VIEW_KEY).toBe('nrlsim.recruitView');
    expect(SQUAD_VIEW_KEY).toBe('nrlsim.squadView');
  });

  it('is the one source the save code and the live-match record use', () => {
    expect(SAVE_KEY).toBe('nrl-sim-save-v1');
    expect(CORRUPT_KEY).toBe('nrl-sim-save-corrupt');
    expect(saveSlotKey(2)).toBe('nrl-sim-save-slot-2');
    expect(recordKey(3)).toBe('nrl-live-match-3');
  });
});
