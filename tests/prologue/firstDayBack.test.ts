import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { __resetDemo, demoBlocked } from '../../src/commercial/demo';
import { __resetEntitlementService, getEntitlementService } from '../../src/commercial/entitlements';
import { __setCommercial } from '../../src/commercial/flags';
import { bus } from '../../src/core/events';
import { getState } from '../../src/core/state';
import { commitFirstChoice, firstChoices } from '../../src/prologue/firstDay';
import { closeTopMost } from '../../src/ui/back';
import { closeModal, dialogOpen } from '../../src/ui/dom';
import { showFirstDay } from '../../src/ui/prologue/firstDay';
import { stubDocument, type StubNode } from '../ui/stubDom';
import { localClub, localStore } from './local';

let reload: ReturnType<typeof vi.fn>;
beforeEach(() => { localStore(); });
// The career saves first; only then the page stands in for the app.
function page() {
  stubDocument();
  reload = vi.fn();
  vi.stubGlobal('location', { reload, pathname: '/', search: '', hash: '' });
  vi.stubGlobal('history', { replaceState: vi.fn() });
}
afterEach(() => {
  closeModal();
  bus.clear();
  __setCommercial(null);
  __resetDemo();
  __resetEntitlementService();
  vi.unstubAllGlobals();
});

const sheet = () => (document.body as unknown as StubNode).querySelector('[data-nrl-local]')!;

// Android Back (and the browser's) closed the full-screen first day like any
// dialog, leaving a locked club playable underneath: signings, builds, a dock.
it('Back on the first day steps back or leaves to the title, never into the locked club', async () => {
  const club = await localClub();
  page();
  const shown = showFirstDay();
  expect(dialogOpen()).toBe(true);

  // On the ground: Back is "‹ Careers".
  expect(closeTopMost()).toBe(true);
  expect(dialogOpen()).toBe(true);
  expect(reload).toHaveBeenCalledOnce();

  // In a list of choices: Back returns to the ground.
  sheet().querySelector('[data-nrl-local-build]')!.click();
  expect(sheet().textContent).toContain('First facility');
  expect(closeTopMost()).toBe(true);
  expect(sheet().textContent).not.toContain('First facility');
  expect(reload).toHaveBeenCalledOnce();

  // Both done: the ground again, and no offer until the coach asks to play on.
  expect(commitFirstChoice(firstChoices(club).builds[0]!).ok).toBe(true);
  sheet().querySelector('[data-nrl-local-sign]')!.click();
  sheet().querySelector('[data-nrl-local-sign-' + firstChoices(getState()).signings[0]!.id + ']')!.click();
  expect(sheet().querySelector('[data-nrl-paywall]')).toBeNull();
  // Back and "Not now" both return to the ground, with the club still locked.
  for (const leave of [() => closeTopMost(), () => sheet().querySelector('[data-nrl-paywall-later]')!.click()]) {
    sheet().querySelector('[data-nrl-local-play-on]')!.click();
    expect(sheet().querySelector('[data-nrl-paywall-buy]')!.textContent).toBe('Unlock full career');
    expect(sheet().querySelector('[data-nrl-paywall-later]')!.textContent).toBe('Not now');
    leave();
    expect(sheet().querySelector('[data-nrl-paywall]')).toBeNull();
    expect(demoBlocked()).toBe(true);
  }
  expect(reload).toHaveBeenCalledOnce();
  expect(closeTopMost()).toBe(true);
  expect(dialogOpen()).toBe(true);
  expect(reload).toHaveBeenCalledTimes(2);

  // Anything else that closes it while the career is locked also leaves.
  closeModal();
  expect(reload).toHaveBeenCalledTimes(3);
  await shown;
  expect(demoBlocked()).toBe(true);
});

it('a purchase still opens the club without a reload', async () => {
  await localClub();
  page();
  const shown = showFirstDay();
  await getEntitlementService().purchase('standard');
  await shown;
  expect(dialogOpen()).toBe(false);
  expect(demoBlocked()).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});
