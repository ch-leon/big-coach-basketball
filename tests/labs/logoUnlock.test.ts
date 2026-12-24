// Developer settings hidden until five quick taps on the title's logo (Leon, 8 Dec 2026).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLocalStorage, type MemStorage } from '../commercial/memStorage';
import { StubNode, stubDocument } from '../ui/stubDom';
import { bus } from '../../src/core/events';
import { DEV_SETTINGS_UNLOCK_KEY, LABS_KEY } from '../../src/core/storageKeys';
import {
  __setLabs, devSettingsEntryVisible, devSettingsUnlocked, experimentOn, overrideOn, turnAllOff, OPEN_SCREENS,
} from '../../src/labs/flags';
import { DEV_UNLOCKED_TEXT, LOGO_TAP_WINDOW_MS, LOGO_TAPS, logoTapCounter } from '../../src/labs/logoUnlock';
import { TITLE_CSS, showTitleFlow } from '../../src/ui/title';
import { closeModal, getRoot } from '../../src/ui/dom';

describe('the tap counter', () => {
  it('fires on the fifth tap within two seconds of the first', () => {
    expect([LOGO_TAPS, LOGO_TAP_WINDOW_MS]).toEqual([5, 2000]);
    const tap = logoTapCounter();
    expect([0, 400, 800, 1200].map(tap)).toEqual([false, false, false, false]);
    expect(tap(2000)).toBe(true);
    // The count starts again after a hit.
    expect(tap(2100)).toBe(false);
  });
  it('does not fire on four taps, or on five spread over more than two seconds', () => {
    const four = logoTapCounter();
    expect([0, 100, 200, 300].map(four)).toEqual([false, false, false, false]);
    const slow = logoTapCounter();
    expect([0, 501, 1002, 1503, 2004].map(slow)).toEqual([false, false, false, false, false]);
    // A slow start slides out: the last five taps are what count.
    expect(slow(2100)).toBe(true);
  });
});

describe('the title logo', () => {
  let storage: MemStorage;
  let toasts: string[];
  let stop: () => void;
  beforeEach(() => {
    storage = stubLocalStorage();
    stubDocument();
    __setLabs(null);
    vi.stubEnv('VITE_DEV_SETTINGS', '1');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
    toasts = [];
    stop = bus.on('ui:notify', (n) => { toasts.push(n.text); });
  });
  afterEach(() => {
    stop();
    closeModal();
    __setLabs(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /** The title's save-slot view, and its logo. */
  const slots = (): { root: StubNode; logo: StubNode } => {
    const host = getRoot();
    const root = host as unknown as StubNode;
    root.children.length = 0;
    void showTitleFlow(host);
    // No career yet: the title opens New club; Back is the slots.
    root.querySelector('[data-nrl-back]')?.click();
    const logo = root.querySelector('.nrl-title-brand')!.querySelector('.nrl-title-name')!;
    return { root, logo };
  };
  const tapLogo = (logo: StubNode, times: number, gapMs: number): void => {
    for (let i = 0; i < times; i++) {
      if (i) vi.advanceTimersByTime(gapMs);
      logo.click();
    }
  };
  const entryInSettings = async (root: StubNode): Promise<boolean> => {
    root.querySelector('.nrl-title-foot')!.querySelector('[data-nrl-settings]')!.click();
    await vi.dynamicImportSettled();
    const shown = root.querySelector('.nrl-labs-open') !== null;
    closeModal();
    return shown;
  };

  it('is a plain heading that keeps taps to itself', () => {
    const { logo } = slots();
    expect(logo.tagName).toBe('H1');
    for (const attr of ['role', 'tabindex', 'href']) expect(logo.getAttribute(attr)).toBeNull();
    const rule = TITLE_CSS.slice(TITLE_CSS.indexOf('.nrl-title-name, .nrl-title-name *'));
    const block = rule.slice(0, rule.indexOf('}'));
    for (const css of ['user-select: none', '-webkit-user-select: none', '-webkit-touch-callout: none', 'touch-action: manipulation']) expect(block).toContain(css);
    expect(block).not.toContain('cursor');
  });

  it('hides Developer settings by default and shows it after five quick taps, with a toast', async () => {
    const { root, logo } = slots();
    expect(devSettingsEntryVisible()).toBe(false);
    expect(await entryInSettings(root)).toBe(false);
    tapLogo(logo, 5, 400);
    expect(storage.map.get(DEV_SETTINGS_UNLOCK_KEY)).toBe('1');
    expect(toasts).toEqual([DEV_UNLOCKED_TEXT]);
    expect(await entryInSettings(root)).toBe(true);
    // Later taps do nothing more.
    tapLogo(logo, 5, 100);
    expect(toasts).toEqual([DEV_UNLOCKED_TEXT]);
  });

  it('stays hidden after four taps, or five spread over more than two seconds', async () => {
    const { root, logo } = slots();
    tapLogo(logo, 4, 100);
    expect(devSettingsUnlocked()).toBe(false);
    vi.advanceTimersByTime(5000);
    tapLogo(logo, 5, 600);
    expect(devSettingsUnlocked()).toBe(false);
    expect(toasts).toEqual([]);
    expect(storage.writes).not.toContain(DEV_SETTINGS_UNLOCK_KEY);
    expect(await entryInSettings(root)).toBe(false);
  });

  it('does nothing with the build switch off', async () => {
    vi.stubEnv('VITE_DEV_SETTINGS', '0');
    const { root, logo } = slots();
    tapLogo(logo, 5, 100);
    expect(devSettingsUnlocked()).toBe(false);
    expect(toasts).toEqual([]);
    expect(await entryInSettings(root)).toBe(false);
  });

  it('persists across a reload until Hide developer settings, and touches no setting', async () => {
    const labs = JSON.stringify({
      visible: false, on: { 'match-controls': true }, hintsSeen: ['match-controls'],
      overrides: { [OPEN_SCREENS]: true },
    });
    storage.map.set(LABS_KEY, labs);
    const applied = () => [experimentOn('match-controls'), overrideOn(OPEN_SCREENS)];
    const before = applied();
    expect(before).toEqual([true, true]);

    tapLogo(slots().logo, 5, 300);
    // A reload: the Labs state is read again; the unlock is still there.
    __setLabs(null);
    const { root } = slots();
    expect(await entryInSettings(root)).toBe(true);
    expect(applied()).toEqual(before);

    // Reset all leaves the unlock alone.
    turnAllOff();
    expect(devSettingsUnlocked()).toBe(true);
    storage.map.set(LABS_KEY, labs);
    __setLabs(null);

    // Hide developer settings, from the page.
    root.querySelector('.nrl-title-foot')!.querySelector('[data-nrl-settings]')!.click();
    await vi.dynamicImportSettled();
    root.querySelector('.nrl-labs-open')!.click();
    await vi.dynamicImportSettled();
    const hide = root.querySelector('.nrl-dev-hide')!;
    expect(hide.textContent).toBe('Hide developer settings');
    hide.click();
    expect(root.querySelector('.nrl-labs-panel')).toBeNull();
    expect(storage.map.has(DEV_SETTINGS_UNLOCK_KEY)).toBe(false);
    expect(storage.map.get(LABS_KEY)).toBe(labs);
    expect(applied()).toEqual(before);
    __setLabs(null);
    expect(await entryInSettings(slots().root)).toBe(false);
  });

  it('?labs=1 still shows the page, without unlocking the logo route, and offers no Hide', async () => {
    vi.stubGlobal('location', { search: '?labs=1' });
    __setLabs(null);
    expect(devSettingsEntryVisible()).toBe(true);
    const { root } = slots();
    root.querySelector('.nrl-title-foot')!.querySelector('[data-nrl-settings]')!.click();
    await vi.dynamicImportSettled();
    root.querySelector('.nrl-labs-open')!.click();
    await vi.dynamicImportSettled();
    expect(root.querySelector('.nrl-labs-panel')).not.toBeNull();
    expect(root.querySelector('.nrl-dev-hide')).toBeNull();
    expect(storage.map.has(DEV_SETTINGS_UNLOCK_KEY)).toBe(false);
  });
});
