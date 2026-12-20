import { describe, it, expect, afterEach, vi } from 'vitest';

// This suite runs under the Vitest node runtime, but the project's tsconfig type
// set is ['vitest/globals'] (no @types/node), so we must not statically import
// node builtins or reference Buffer. We reach node APIs through indirect dynamic
// imports (specifier held in a variable) so tsc cannot try to resolve/type them,
// and treat their exports as `any`.

/* eslint-disable @typescript-eslint/no-explicit-any */
async function nodeRequire(spec: string): Promise<any> {
  const dynamicImport: (s: string) => Promise<any> = (s) => import(/* @vite-ignore */ s);
  return dynamicImport(spec);
}

// --- Icon generator: produces spec-valid PNGs ---------------------------------
// Run the prebuild script and assert each emitted file parses as a PNG of the
// declared dimensions (8-byte signature + IHDR with width/height/depth/colour).

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function u32be(bytes: Uint8Array, off: number): number {
  return (
    (bytes[off] << 24) |
    (bytes[off + 1] << 16) |
    (bytes[off + 2] << 8) |
    bytes[off + 3]
  ) >>> 0;
}

describe('gen-icons.mjs', () => {
  it('emits valid 192 and 512 PNGs with correct signature and IHDR dims', async () => {
    const cp = await nodeRequire('node:child_process');
    const fs = await nodeRequire('node:fs');
    const path = await nodeRequire('node:path');
    const url = await nodeRequire('node:url');

    const here = path.dirname(url.fileURLToPath(import.meta.url));
    const root = path.join(here, '..', '..');
    // vite-node: the script reads the brand's TypeScript (#363), as npm's prebuild runs it.
    cp.execFileSync(path.join(root, 'node_modules', '.bin', 'vite-node'), ['scripts/gen-icons.mjs'], { cwd: root });

    for (const size of [192, 512]) {
      const p = path.join(root, 'public', 'icons', `icon-${size}.png`);
      expect(fs.existsSync(p)).toBe(true);
      const bytes: Uint8Array = new Uint8Array(fs.readFileSync(p));

      // Signature.
      for (let i = 0; i < 8; i++) expect(bytes[i]).toBe(PNG_SIG[i]);
      // First chunk must be IHDR.
      const type = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
      expect(type).toBe('IHDR');
      // IHDR data starts at offset 16.
      expect(u32be(bytes, 16)).toBe(size); // width
      expect(u32be(bytes, 20)).toBe(size); // height
      expect(bytes[24]).toBe(8); // bit depth
      expect(bytes[25]).toBe(6); // colour type RGBA
    }

    // The iPhone app's icon (docs/specs/ios.md §2): 1024px with no alpha channel, as App Store Connect requires.
    const ios: Uint8Array = new Uint8Array(fs.readFileSync(path.join(root, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-512@2x.png')));
    for (let i = 0; i < 8; i++) expect(ios[i]).toBe(PNG_SIG[i]);
    expect(u32be(ios, 16)).toBe(1024);
    expect(u32be(ios, 20)).toBe(1024);
    expect(ios[25]).toBe(2); // colour type RGB
  });
});

// --- Detection helpers --------------------------------------------------------
// The vitest env is 'node' (no window/navigator), so we stub globals per case.

afterEach(() => {
  vi.unstubAllGlobals();
});

async function freshPwa() {
  vi.resetModules();
  return import('../../src/fx/pwa');
}

describe('isIosSafari()', () => {
  it('is true for an iPhone Safari UA', async () => {
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
    });
    const { isIosSafari } = await freshPwa();
    expect(isIosSafari()).toBe(true);
  });

  it('is false for Chrome on iOS (CriOS)', async () => {
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1',
      maxTouchPoints: 5,
    });
    const { isIosSafari } = await freshPwa();
    expect(isIosSafari()).toBe(false);
  });

  it('is false for Android Chrome', async () => {
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
      maxTouchPoints: 5,
    });
    const { isIosSafari } = await freshPwa();
    expect(isIosSafari()).toBe(false);
  });

  it('is false when navigator is undefined (node/SSR)', async () => {
    const { isIosSafari } = await freshPwa();
    expect(isIosSafari()).toBe(false);
  });
});

describe('isStandalone()', () => {
  it('is true when display-mode:standalone matches', async () => {
    vi.stubGlobal('navigator', { userAgent: 'x', maxTouchPoints: 0 });
    vi.stubGlobal('window', {
      matchMedia: (q: string) => ({ matches: q.includes('standalone') }),
    });
    const { isStandalone } = await freshPwa();
    expect(isStandalone()).toBe(true);
  });

  it('is true when navigator.standalone is set (iOS)', async () => {
    vi.stubGlobal('navigator', { userAgent: 'x', maxTouchPoints: 0, standalone: true });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    const { isStandalone } = await freshPwa();
    expect(isStandalone()).toBe(true);
  });

  it('is false in a normal browser tab', async () => {
    vi.stubGlobal('navigator', { userAgent: 'x', maxTouchPoints: 0 });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    const { isStandalone } = await freshPwa();
    expect(isStandalone()).toBe(false);
  });

  it('is false when window is undefined', async () => {
    const { isStandalone } = await freshPwa();
    expect(isStandalone()).toBe(false);
  });
});

describe('wantsIosHint()', () => {
  const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

  it('offers Add to Home Screen in iPhone Safari on the web', async () => {
    vi.stubGlobal('navigator', { userAgent: SAFARI, maxTouchPoints: 5 });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    const { wantsIosHint } = await freshPwa();
    expect(wantsIosHint(false)).toBe(true);
  });

  it('never in the native app, even where its web view reads as Safari', async () => {
    vi.stubGlobal('navigator', { userAgent: SAFARI, maxTouchPoints: 5 });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    const { wantsIosHint } = await freshPwa();
    expect(wantsIosHint(true)).toBe(false);
  });

  it('the test build is the web, so the default asks the browser', async () => {
    vi.stubGlobal('navigator', { userAgent: SAFARI, maxTouchPoints: 5 });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    const { wantsIosHint } = await freshPwa();
    expect(wantsIosHint()).toBe(true);
  });
});

describe('canInstall() / promptInstall()', () => {
  it('reports no install available before any beforeinstallprompt', async () => {
    const { canInstall } = await freshPwa();
    expect(canInstall()).toBe(false);
  });

  it("promptInstall() returns 'unavailable' with no deferred prompt", async () => {
    const { promptInstall } = await freshPwa();
    await expect(promptInstall()).resolves.toBe('unavailable');
  });
});

describe('update prompt (N7, #181)', () => {
  it('reports no update waiting until a build is', async () => {
    const { updateReady, reloadForUpdate } = await freshPwa();
    expect(updateReady()).toBe(false);
    expect(() => reloadForUpdate()).not.toThrow();
  });

  it('startUpdateChecks polls on the interval and when the app is shown again', async () => {
    vi.useFakeTimers();
    try {
      const { startUpdateChecks } = await freshPwa();
      const check = vi.fn(() => Promise.resolve());
      const handlers = new Map<string, () => void>();
      const doc = {
        visibilityState: 'hidden' as DocumentVisibilityState,
        addEventListener: (type: string, cb: EventListenerOrEventListenerObject) => handlers.set(type, cb as () => void),
        removeEventListener: (type: string) => handlers.delete(type),
      };
      const stop = startUpdateChecks(check, { intervalMs: 1000, doc });
      expect(check).not.toHaveBeenCalled();
      vi.advanceTimersByTime(2500);
      expect(check).toHaveBeenCalledTimes(2);
      handlers.get('visibilitychange')?.(); // hidden: nothing
      expect(check).toHaveBeenCalledTimes(2);
      doc.visibilityState = 'visible';
      handlers.get('visibilitychange')?.();
      expect(check).toHaveBeenCalledTimes(3);
      stop();
      vi.advanceTimersByTime(5000);
      expect(check).toHaveBeenCalledTimes(3);
      expect(handlers.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('startUpdateChecks swallows a failed check (offline, mid-deploy)', async () => {
    vi.useFakeTimers();
    try {
      const { startUpdateChecks } = await freshPwa();
      const check = vi.fn(() => Promise.reject(new Error('offline')));
      const stop = startUpdateChecks(check, { intervalMs: 10, doc: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} } });
      vi.advanceTimersByTime(25);
      await vi.runAllTicks();
      expect(check).toHaveBeenCalledTimes(2);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('service worker update consent', () => {
  async function openTab(controlled = true) {
    type RegisterOptions = NonNullable<Parameters<typeof import('virtual:pwa-register').registerSW>[0]>;
    const workers = Object.assign(new EventTarget(), { controller: (controlled ? {} : null) as object | null });
    const reload = vi.fn();
    const activateWaitingWorker = vi.fn(async () => {});
    const register = vi.fn<(options: RegisterOptions) => typeof activateWaitingWorker>(() => activateWaitingWorker);
    const matches = new Set<() => void>();
    let matchActive = false;
    let promptReload: (() => void) | undefined;
    vi.stubGlobal('window', { addEventListener() {}, location: { reload } });
    vi.stubGlobal('navigator', { serviceWorker: workers, userAgent: '' });
    vi.stubGlobal('location', { search: '' });
    vi.doMock('virtual:pwa-register', () => ({ registerSW: register }));
    vi.doMock('../../src/ui/updatePrompt', async (importOriginal) => {
      const original = await importOriginal<typeof import('../../src/ui/updatePrompt')>();
      const hooks = (show: () => void) => ({
        matchActive: () => matchActive,
        onMatchFlagChange: (cb: () => void) => {
          matches.add(cb);
          return () => matches.delete(cb);
        },
        show,
      });
      return {
        ...original,
        domUpdateHooks: (onReload: () => void) => hooks(() => { promptReload = onReload; }),
        whenNoMatch: (show: () => void) => original.scheduleUpdatePrompt(hooks(show)),
      };
    });
    const pwa = await freshPwa();
    pwa.initPwa();
    await vi.waitFor(() => expect(register).toHaveBeenCalledOnce());

    const options = register.mock.calls[0][0];
    expect(options.onNeedReload).toBeTypeOf('function');
    return {
      ...pwa,
      reload,
      activateWaitingWorker,
      notifyWaiting: () => options.onNeedRefresh?.(),
      notifyControlling: () => options.onNeedReload?.(),
      activateWorker: (dispatch = true) => {
        workers.controller = {};
        if (dispatch) workers.dispatchEvent(new Event('controllerchange'));
      },
      get promptReload() { return promptReload; },
      setMatchActive(active: boolean) {
        matchActive = active;
        for (const cb of [...matches]) cb();
      },
    };
  }

  afterEach(() => {
    vi.doUnmock('virtual:pwa-register');
    vi.doUnmock('../../src/ui/updatePrompt');
  });

  it('ignores a first install taking control without an update', async () => {
    const tab = await openTab(false);
    tab.activateWorker();
    expect(tab.updateReady()).toBe(false);
    expect(tab.promptReload).toBeUndefined();
    expect(tab.reload).not.toHaveBeenCalled();
  });

  it('waits for activation after the local Reload button is clicked', async () => {
    const tab = await openTab();
    tab.notifyWaiting();
    expect(tab.promptReload).toBeDefined();
    expect(tab.activateWaitingWorker).not.toHaveBeenCalled();
    tab.promptReload?.();
    expect(tab.activateWaitingWorker).toHaveBeenCalledOnce();
    expect(tab.reload).not.toHaveBeenCalled();

    tab.activateWorker(false);
    tab.notifyControlling();
    expect(tab.reload).toHaveBeenCalledOnce();
  });

  it('offers an update activated elsewhere only after the local match ends', async () => {
    const tab = await openTab();
    tab.setMatchActive(true);
    tab.notifyWaiting();
    tab.activateWorker();
    tab.notifyControlling();
    expect(tab.promptReload).toBeUndefined();
    expect(tab.reload).not.toHaveBeenCalled();
    expect(tab.activateWaitingWorker).not.toHaveBeenCalled();

    tab.setMatchActive(false);
    expect(tab.promptReload).toBeDefined();
    expect(tab.reload).not.toHaveBeenCalled();
    tab.promptReload?.();
    expect(tab.reload).toHaveBeenCalledOnce();
    expect(tab.activateWaitingWorker).not.toHaveBeenCalled();
  });

  it('offers a version activated before the tab received a waiting notification', async () => {
    const tab = await openTab();
    tab.activateWorker();
    expect(tab.updateReady()).toBe(true);
    expect(tab.reload).not.toHaveBeenCalled();
    tab.reloadForUpdate(); // The Guide uses the same consent flow.
    expect(tab.reload).toHaveBeenCalledOnce();
    expect(tab.activateWaitingWorker).not.toHaveBeenCalled();
  });

  it('defers a consented reload if a match starts before the worker takes control', async () => {
    const tab = await openTab();
    tab.notifyWaiting();
    tab.promptReload?.();
    tab.setMatchActive(true);
    tab.activateWorker();
    tab.notifyControlling();
    expect(tab.reload).not.toHaveBeenCalled();
    tab.setMatchActive(false);
    expect(tab.reload).toHaveBeenCalledOnce();
  });
});
