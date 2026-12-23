// Developer settings' "Prologue & free trial" block: the dev site's way to play Grand Final
// Week and the paywall (test store, no charge) without a commercial build, and to start it
// again. On by default on the dev site, off by default in local dev. Only where commercial/flags.ts devPrologueToggleBuild says so (local dev, the dev
// site), never in a release build. DOM-free, like fieldSelection.ts; panel.ts draws it.
import { lockSaves, saveIfChanged } from '../core/save';
import { FINALS_KEYS, inFinalsTrial } from '../prologue/finalsTrial';
import { getState, hasCareer } from '../core/state';
import { browserStorage, type StorageLike } from '../core/storage/local';
import { ENTITLEMENTS_CACHE_KEY, ENTITLEMENTS_STUB_KEY, PROLOGUE_KEY } from '../core/storageKeys';
import { __resetEntitlementService } from '../commercial/entitlements';
import { devPrologueDefaultOn, devPrologueModeOn, devPrologueToggleBuild, setDevPrologueModeStored, type FlagEnv } from '../commercial/flags';
import { currentProbe, transitionRefusal, type MatchProbe, type SwitchResult } from './devCareer';
import { releaseFrom } from './flags';

/** The keys Reset removes: the prologue checkpoint, its finals club and the test store's purchase. Nothing else. */
export const PROLOGUE_RESET_KEYS: readonly string[] = [PROLOGUE_KEY, ...FINALS_KEYS, ENTITLEMENTS_STUB_KEY, ENTITLEMENTS_CACHE_KEY];

/** The block's words, or null when this build has no block (release, Pages, prod, ordinary builds). */
export function prologueModeModel(env: FlagEnv, on: boolean, wait: string | null = null) {
  if (releaseFrom(env) || !devPrologueToggleBuild(env)) return null;
  return {
    title: 'Prologue & free trial',
    toggle: {
      label: 'Prologue & free-trial mode', on, wait,
      note: devPrologueDefaultOn(env)
        ? 'On by default on the dev site: the title shows Grand Final Week and the paywall (test store, no charge). Turn it off for normal dev play.'
        : 'Turning it on makes the title show Grand Final Week and the paywall (test store, no charge). Off returns to normal dev play.',
      smallPrint: 'On this browser only; never saved in a career. Changing it saves your progress and reloads to the title.',
    },
    reset: {
      label: 'Reset prologue & test purchase', wait,
      note: 'Forgets Grand Final Week progress and the test purchase, then reloads to the title. Your careers stay, and so does the on/off choice above.',
    },
  };
}

/** What the two actions touch, so a test can stand in for the page. */
export interface PrologueModeDeps {
  probe: MatchProbe;
  save: () => boolean;
  storage: StorageLike | null;
  persist: (on: boolean) => boolean;
  forgetEntitlements: () => void;
  reload: () => void;
}

const pageDeps = (): PrologueModeDeps => ({
  probe: currentProbe(),
  save: () => !hasCareer() || saveIfChanged(getState()),
  storage: browserStorage(),
  persist: setDevPrologueModeStored,
  forgetEntitlements: __resetEntitlementService,
  // To the title, not back into a career screen's hash.
  reload: () => location.assign(location.pathname + location.search),
});

/** Turn the mode on or off: refused mid-match, saves the career, stores the choice, reloads to the title. */
export function applyPrologueMode(on: boolean, deps: PrologueModeDeps = pageDeps()): SwitchResult {
  const wait = transitionRefusal(deps.probe);
  if (wait) return { ok: false, why: wait };
  if (!deps.save()) return { ok: false, why: "Your career's latest change didn't save, so the mode wasn't changed." };
  if (!deps.persist(on)) return { ok: false, why: "This browser's storage refused the change, so the mode wasn't changed." };
  deps.reload();
  return { ok: true };
}

/** Remove only the prologue checkpoint and the test purchase, forget the entitlement service, reload to the title. */
export function resetPrologueAndPurchase(deps: PrologueModeDeps = pageDeps()): SwitchResult {
  const wait = transitionRefusal(deps.probe);
  if (wait) return { ok: false, why: wait };
  if (!deps.save()) return { ok: false, why: "Your career's latest change didn't save, so nothing was reset." };
  const storage = deps.storage;
  if (!storage) return { ok: false, why: "This browser's storage can't be reached, so nothing was reset." };
  try {
    for (const key of PROLOGUE_RESET_KEYS) storage.removeItem(key);
  } catch {
    return { ok: false, why: "This browser's storage refused the change. Try again." };
  }
  // Leaving the page would write the finals club straight back.
  if (inFinalsTrial()) lockSaves();
  deps.forgetEntitlements();
  deps.reload();
  return { ok: true };
}

/** Whether the mode is on in this browser (the panel's checkbox): the stored choice, else the build's default. */
export function prologueModeOn(): boolean {
  return devPrologueModeOn();
}
