import { CapacitorHttp } from '@capacitor/core';
import config from '../../capacitor.config';
import { APP_VERSION, newerRelease } from '../content/releases';
import { browserStorage, type StorageLike } from '../core/storage/local';
import { IOS_LOOKUP_KEY, UPDATE_DISMISSED_KEY } from '../core/storageKeys';
import { APP_PLATFORM } from '../platform';
import { button, el, ensureStyles, getRoot, mount } from '../ui/dom';
import { domMatchHooks, scheduleUpdatePrompt } from '../ui/updatePrompt';

// Apple publishes marketing versions. Play supplies integer version codes.
type Version = string | number;

export function shouldShowUpdate(installed: Version, latest: Version | null, dismissed: string | null,
  matchActive: boolean, notesOpen = false): boolean {
  if (!latest || String(latest) === dismissed || matchActive || notesOpen) return false;
  if (typeof installed === 'number' && typeof latest === 'number') {
    return Number.isSafeInteger(latest) && latest > installed;
  }
  return typeof installed === 'string' && typeof latest === 'string' && newerRelease(latest, installed);
}

const DAY = 24 * 60 * 60 * 1000;

/** Count even failed attempts so an offline launch loop cannot hammer the store. */
export function claimLookup(storage: StorageLike, now: number): boolean {
  const last = Number(storage.getItem(IOS_LOOKUP_KEY));
  if (last > 0 && now >= last && now - last < DAY) return false;
  storage.setItem(IOS_LOOKUP_KEY, String(now));
  return true;
}

interface StoreUpdate {
  installed: Version;
  version: Version;
  restart?: boolean;
  accept(): Promise<void>;
}

type Offer = (update: StoreUpdate) => void;

const offer: Offer = ({ version, installed, accept, restart }) => {
  const storage = browserStorage();
  if (!storage) return;
  const dismissed = storage.getItem(UPDATE_DISMISSED_KEY);
  if (!shouldShowUpdate(installed, version, dismissed, false)) return;
  const hooks = domMatchHooks(() => {
    ensureStyles();
    const run = button(restart ? 'Restart' : 'Update', () => {
      bar.remove();
      void accept().catch(() => { /* Play may no longer offer the update. */ });
    }, { class: 'nrl-btn-primary' });
    const later = button('Later', () => {
      bar.remove();
      try { storage.setItem(UPDATE_DISMISSED_KEY, String(version)); } catch { /* storage full */ }
    });
    const bar = el('div', { class: 'nrl-update-toast nrl-store-update', attrs: { role: 'status' } },
      el('span', { class: 'nrl-update-text', text: restart ? 'Update ready' : 'Update available' }), run, later);
    mount(bar);
  });
  // The same match scheduler also waits for the release card or history to close.
  scheduleUpdatePrompt({
    ...hooks,
    matchActive: () => !shouldShowUpdate(installed, version, dismissed, hooks.matchActive(),
      !!document.querySelector('.nrl-release-notes')),
    onMatchFlagChange(cb) {
      const observer = new MutationObserver(cb);
      observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      observer.observe(getRoot(), { childList: true });
      return () => observer.disconnect();
    },
  });
};

export async function checkIphone(storage: StorageLike, show: Offer): Promise<void> {
  if (!claimLookup(storage, Date.now())) return;
  const response = await CapacitorHttp.get({
    url: `https://itunes.apple.com/lookup?bundleId=${config.appId}&country=au`,
    responseType: 'json', connectTimeout: 8000, readTimeout: 8000,
  });
  if (response.status !== 200) return;
  const app = response.data?.results?.[0];
  if (app?.bundleId !== config.appId || typeof app.version !== 'string'
    || !Number.isSafeInteger(app.trackId) || app.trackId <= 0) return;
  show({
    installed: APP_VERSION, version: app.version,
    async accept() { window.open(`https://apps.apple.com/au/app/id${app.trackId}`, '_blank'); },
  });
}

export async function checkPlay(show: Offer): Promise<void> {
  const { AppUpdate, AppUpdateAvailability, FlexibleUpdateInstallStatus: Status, AppUpdateResultCode } =
    await import('@capawesome/capacitor-app-update');
  const info = await AppUpdate.getAppUpdateInfo();
  // Google Play exposes version codes, not the new build's marketing version.
  const versions = { installed: Number(info.currentVersionCode), version: Number(info.availableVersionCode) };
  const restart = () => show({ ...versions, restart: true, accept: () => AppUpdate.completeFlexibleUpdate() });
  if (info.installStatus === Status.DOWNLOADED) return restart();

  const watch = async (resuming: boolean) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = (downloaded: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      void listener.then(l => l.remove()).catch(() => {});
      if (downloaded) restart();
    };
    const listener = AppUpdate.addListener('onFlexibleUpdateStateChange', ({ installStatus }) => {
      if (installStatus === Status.DOWNLOADED) finish(true);
      if (installStatus === Status.FAILED || installStatus === Status.CANCELED) finish(false);
    });
    await listener;
    // In plugin 8.1 the Java listener is registered by startFlexibleUpdate.
    // After process death a JS subscription alone cannot restore that listener.
    const refresh = async () => {
      try {
        const latest = await AppUpdate.getAppUpdateInfo();
        if (done) return;
        if (latest.availableVersionCode !== info.availableVersionCode) return finish(false);
        if (latest.installStatus === Status.PENDING || latest.installStatus === Status.DOWNLOADING) {
          timer = setTimeout(refresh, 30000);
        } else finish(latest.installStatus === Status.DOWNLOADED);
      } catch { finish(false); }
    };
    if (resuming && !done) timer = setTimeout(refresh, 30000);
    return () => finish(false);
  };
  if (info.installStatus === Status.PENDING || info.installStatus === Status.DOWNLOADING) {
    await watch(true);
    return;
  }
  if (info.updateAvailability !== AppUpdateAvailability.UPDATE_AVAILABLE || !info.flexibleUpdateAllowed) return;
  const accept = async () => {
    const stop = await watch(false);
    try {
      const result = await AppUpdate.startFlexibleUpdate();
      if (result.code !== AppUpdateResultCode.OK) stop();
    } catch { stop(); }
  };
  show({ ...versions, accept });
}

export async function checkNativeUpdate(): Promise<void> {
  const storage = browserStorage();
  if (!storage) return;
  if (APP_PLATFORM === 'ios') await checkIphone(storage, offer);
  if (APP_PLATFORM === 'android') await checkPlay(offer);
}
