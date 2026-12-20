// src/fx/pwa.ts — BAK-204 (WU-16): PWA install UX + service-worker registration.
//
// initPwa() is called once by the orchestrator from main.ts. It:
//   * registers the service worker (plugin's virtual module). Updates are
//     prompted, not forced (N7, GitHub #181): a new build waits until the player
//     taps Reload on the "New version ready" bar (src/ui/updatePrompt.ts). The
//     worker may activate across tabs, but each tab needs its own consent to
//     reload. The bar and reload both wait for any active match to finish,
//   * checks for a new build every UPDATE_CHECK_MS and whenever the app comes
//     back to the foreground (main deploys after every merge),
//   * captures `beforeinstallprompt` so we can offer an Install button
//     (Android/desktop Chromium) via canInstall()/promptInstall(),
//   * on install-incapable iOS Safari, shows a one-time "Add to Home Screen"
//     instruction toast through the typed event bus ('ui:notify'); never inside
//     the native Android or iPhone app (src/platform.ts), which is already installed.
//
// No Phaser import. SW registration uses `virtual:pwa-register`, dynamically
// imported inside initPwa() and wrapped in try/catch so the Vitest node env
// (where the virtual module does not resolve) never fails or eagerly imports it.

/// <reference types="vite-plugin-pwa/vanillajs" />

// #89: set to true in the native Android build (vite.config.ts define). There the
// app is served from the APK, so registering a service worker would only add a
// cache-first copy that could go stale; `typeof` guards the Vitest/node env where
// the define is absent.
declare const __NRL_NATIVE__: boolean | undefined;

import { bus } from '../core/events';
import { domUpdateHooks, scheduleUpdatePrompt, whenNoMatch } from '../ui/updatePrompt';
import { browserStorage } from '../core/storage/local';
import { IOS_INSTALL_HINT_KEY } from '../core/storageKeys';
import { MATCH_PREVIEW } from '../match/preview';
import { isNativeApp } from '../platform';
import { e2eHooksOn } from '../labs/flags';

/** The `beforeinstallprompt` event, typed minimally (not in lib.dom yet). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** How long the install hint stays in view (a tap dismisses it sooner). */
export const IOS_HINT_MS = 8000;
/** How often a running app asks the server whether a new build is up. */
export const UPDATE_CHECK_MS = 15 * 60 * 1000;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let initialised = false;
/** Applies a downloaded update in this tab. */
let applyUpdate: (() => Promise<void>) | null = null;

/** A new build is available to this tab. */
export function updateReady(): boolean {
  return applyUpdate !== null;
}

/** Accept the available update in this tab. */
export function reloadForUpdate(): void {
  void applyUpdate?.();
}

/** True once a `beforeinstallprompt` has been captured and not yet consumed. */
export function canInstall(): boolean {
  return deferredPrompt !== null;
}

/** Running as an installed/standalone app (Android/desktop or iOS Safari). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mm =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  // iOS Safari exposes navigator.standalone (non-standard).
  const iosStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(mm || iosStandalone);
}

/** Heuristic: iOS Safari (which fires no beforeinstallprompt). */
export function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    // iPadOS 13+ reports as Mac; disambiguate via touch points.
    (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  // Exclude in-app browsers / other engines wrapped on iOS.
  const isSafari =
    /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/.test(ua);
  return isSafari;
}

/**
 * Trigger the native install prompt if one was captured. Resolves with the
 * user's choice, or 'unavailable' when no deferred prompt exists.
 */
export async function promptInstall(): Promise<
  'accepted' | 'dismissed' | 'unavailable'
> {
  const dp = deferredPrompt;
  if (!dp) return 'unavailable';
  deferredPrompt = null; // a prompt can only be used once
  await dp.prompt();
  const { outcome } = await dp.userChoice;
  return outcome;
}

let installPromptListening = false;

/** Capture the browser's install offer while the title is up. */
export function captureInstallPrompt(): void {
  if (MATCH_PREVIEW || installPromptListening || typeof window === 'undefined') return;
  installPromptListening = true;
  if (typeof __NRL_NATIVE__ !== 'undefined' && __NRL_NATIVE__) {
    void import('./nativeUpdates').then(m => m.checkNativeUpdate()).catch(() => { /* offline or no store */ });
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // suppress the mini-infobar; we drive the UI ourselves
    deferredPrompt = e as BeforeInstallPromptEvent;
  });

  // Once installed, drop any captured prompt.
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
  });
}

/**
 * Idempotently wire install-prompt capture, SW registration and the iOS hint.
 * Safe to call in any environment; no-ops without a DOM. `holdIosHint` defers
 * the hint (main.ts holds it until the tutorial ends, #337 U4).
 */
export function initPwa(opts: { holdIosHint?: (show: () => void) => void } = {}): void {
  if (MATCH_PREVIEW) return;
  if (initialised || typeof window === 'undefined') return;
  initialised = true;

  captureInstallPrompt();

  // Register the service worker. The virtual module only exists in a Vite
  // build/dev graph, so guard against environments (Vitest) where it cannot be
  // resolved.
  void registerServiceWorker();

  (opts.holdIosHint ?? ((show) => show()))(maybeShowIosHint);

  // `?e2e` (scripts/e2e-season.mjs): let the playthrough raise the update bar
  // without deploying a build, so it can check the bar waits for full time.
  // Never in a release build (VITE_RELEASE).
  if (e2eHooksOn(location.search)) {
    const w = window as unknown as { __nrlUpdateReady?: () => void };
    w.__nrlUpdateReady = () => onUpdateAvailable(() => Promise.resolve());
  }
}

/** Remember how to apply the update and prompt after any match. */
function onUpdateAvailable(apply: () => Promise<void>): void {
  if (applyUpdate === apply) return;
  applyUpdate = apply;
  scheduleUpdatePrompt(domUpdateHooks(reloadForUpdate));
}

/**
 * Ask the browser to look for a new service worker every UPDATE_CHECK_MS and
 * whenever the page becomes visible again. Pure wiring so a test can drive it
 * with fake timers; returns a disposer.
 */
export function startUpdateChecks(
  check: () => Promise<unknown>,
  opts: { intervalMs?: number; doc?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'> } = {},
): () => void {
  const run = (): void => {
    void check().catch(() => {
      // Offline, or the server is mid-deploy: the next check will try again.
    });
  };
  const timer = setInterval(run, opts.intervalMs ?? UPDATE_CHECK_MS);
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  const onVisible = (): void => {
    if (doc?.visibilityState === 'visible') run();
  };
  doc?.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(timer);
    doc?.removeEventListener('visibilitychange', onVisible);
  };
}

async function registerServiceWorker(): Promise<void> {
  // #89: never register a SW inside the native Android app.
  if (typeof __NRL_NATIVE__ !== 'undefined' && __NRL_NATIVE__) return;
  try {
    const workers = navigator.serviceWorker;
    let controller = workers?.controller;
    const { registerSW } = await import('virtual:pwa-register');
    let acceptedHere = false;
    let updateActivated = false;
    const reloadWhenSafe = () => whenNoMatch(() => window.location.reload());

    const offerUpdate = () => onUpdateAvailable(apply);
    const onControllerChange = () => {
      const next = workers?.controller;
      if (!next || next === controller || updateActivated) return;
      const initialControl = !controller && applyUpdate !== apply;
      controller = next;
      if (initialControl) return;
      updateActivated = true;
      if (acceptedHere) reloadWhenSafe();
      else offerUpdate();
    };
    const apply = async () => {
      if (acceptedHere) return;
      // Another tab may have activated the update before its event reaches us.
      onControllerChange();
      acceptedHere = true;
      if (updateActivated) reloadWhenSafe();
      else await update();
    };
    const update = registerSW({
      immediate: true,
      onNeedRefresh: offerUpdate,
      // Workbox reports activation across tabs. Suppress its default reload.
      onNeedReload: onControllerChange,
      onRegisteredSW: (_url, reg) => {
        if (reg) startUpdateChecks(() => reg.update());
      },
    });
    // Workbox can miss a waiting worker if another tab activates it quickly.
    workers?.addEventListener('controllerchange', onControllerChange);
    onControllerChange();
  } catch {
    // Virtual module unavailable (test/unsupported env) — SW simply not registered.
  }
}

/**
 * Whether to offer "Add to Home Screen": only in iOS Safari, never once installed, and
 * never in the native app (its web view can look like Safari, and it is already an app).
 */
export function wantsIosHint(native = isNativeApp()): boolean {
  return !native && isIosSafari() && !isStandalone();
}

function maybeShowIosHint(): void {
  if (!wantsIosHint()) return;
  try {
    const storage = browserStorage();
    if (storage?.getItem(IOS_INSTALL_HINT_KEY)) return;
    storage?.setItem(IOS_INSTALL_HINT_KEY, '1');
  } catch {
    // localStorage blocked (private mode) — show the hint anyway, once per load.
  }
  // A toast like any other (#339): in the lane, never over a screen's header; it stays a while.
  bus.emit('ui:notify', {
    text: 'Tap Share → Add to Home Screen to install',
    kind: 'info',
    ms: IOS_HINT_MS,
  });
}
