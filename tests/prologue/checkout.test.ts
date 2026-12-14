import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { __resetAnalytics, startAnalytics } from '../../src/analytics';
import { initGameAnalytics } from '../../src/analytics/gameEvents';
import { __resetDemo, demoBlocked, demoStops } from '../../src/commercial/demo';
import {
  __resetEntitlementService, entitlementsFor, EntitlementService, getEntitlementService, type StorePurchase,
} from '../../src/commercial/entitlements';
import { __setCommercial } from '../../src/commercial/flags';
import { bus } from '../../src/core/events';
import { getState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { commitFirstChoice, firstChoices } from '../../src/prologue/firstDay';
import { buildPaywall } from '../../src/ui/screens/paywall';
import { stubDocument, type StubNode } from '../ui/stubDom';
import { localClub, localStore, reopen } from './local';

const events: { name: string; props: Record<string, string | boolean> }[] = [];
const names = () => events.map(e => e.name);
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  localStore();
  events.length = 0;
  await startAnalytics({
    env: { MODE: 'production', VITE_POSTHOG_KEY: 'phc_fake0000000000000000' },
    page: { hash: '', search: '', labs: false, automated: false, doNotTrack: false }, defer: run => run(),
    load: async () => ({ createClient: () => ({ capture: (name, props) => { events.push({ name, props }); } }) }),
  });
});
afterEach(() => {
  bus.clear();
  __resetAnalytics();
  __setCommercial(null);
  __resetDemo();
  __resetEntitlementService();
  vi.unstubAllGlobals();
});

it('records completion once on the second durable action, never on an early advance or isolated replay', async () => {
  // No career observer during Saturday.
  bus.emit('facility:built', undefined);
  const start = await localClub();
  const off = initGameAnalytics(start, true);
  demoStops();
  expect(commitFirstChoice(firstChoices(start).signings[0]!).ok).toBe(true);
  demoStops();
  expect(names()).toEqual(['career_started', 'first_signing']);
  off();
  const half = reopen();
  const stop = initGameAnalytics(half, false);
  expect(commitFirstChoice(firstChoices(half).builds[0]!).ok).toBe(true);
  stop();
  initGameAnalytics(reopen(), false);
  bus.emit('commercial:clubReady', undefined);
  demoStops();
  expect(names()).toEqual(['career_started', 'first_signing', 'first_facility_built', 'demo_completed']);
  expect(JSON.stringify(events)).not.toMatch(/Sam|Bandits|Patch|runId|fixtureId|slot|playerId|firstFacility|seed/i);
});

it('offers a web checkout from a test club only with a destination and eligible storefront', () => {
  stubDocument();
  const offer = (country: 'AU' | 'US', url?: string) => buildPaywall({
    reason: 'demo', country, storefront: 'ios', webCheckoutUrl: url,
    club: { name: 'Bandits', ground: 'The Patch', jersey: 'data:', later: vi.fn(), replay: vi.fn() },
  }, vi.fn()) as unknown as StubNode;
  const stub = offer('US');
  expect(stub.textContent).toContain('Test store · No charge.');
  expect(stub.querySelector('[data-nrl-paywall-web]')).toBeNull();
  expect(stub.querySelector('[data-nrl-paywall-webprice]')).toBeNull();
  const url = 'https://example.invalid/checkout';
  expect(offer('US', url).querySelector('[data-nrl-paywall-web]')).not.toBeNull();
  expect(offer('AU', url).querySelector('[data-nrl-paywall-web]')).toBeNull();
});

it('retains the same slot through cancellation, offline failure, repeated taps, restore and a test purchase', async () => {
  const start = await localClub();
  initGameAnalytics(start, true);
  expect(commitFirstChoice(firstChoices(start).builds[0]!).ok).toBe(true);
  expect(commitFirstChoice(firstChoices(getState()).signings[0]!).ok).toBe(true);
  const before = localStorage.getItem(slotKey(1));
  const service = getEntitlementService();
  const demo = service.snapshot();
  const request = vi.spyOn(service, 'purchaseWithResult')
    .mockResolvedValueOnce({ outcome: 'cancelled', entitlements: demo })
    .mockResolvedValueOnce({ outcome: 'failed', entitlements: demo });
  stubDocument();
  const close = vi.fn();
  const later = vi.fn();
  const replay = vi.fn();
  const root = buildPaywall({
    reason: 'demo', country: 'AU', storefront: 'ios', service,
    prices: { storePrice: t => t === 'standard' ? 'AUD store price' : 'Upgrade price', webPrice: () => 'web only' },
    club: { name: 'Bandits', ground: 'The Patch', jersey: 'data:', later, replay },
  }, close) as unknown as StubNode;
  expect(root.textContent).toContain('Your club. Your legacy.');
  expect(root.textContent).toContain('The Patch');
  expect(root.textContent).toContain('AUD store price');
  expect(root.textContent).not.toContain('web only');
  const buy = root.querySelector('[data-nrl-paywall-buy]')!;
  buy.click(); buy.click();
  await tick();
  expect(request).toHaveBeenCalledTimes(1);
  buy.click();
  await tick();
  root.querySelector('[data-nrl-paywall-restore]')!.click();
  await tick();
  root.querySelector('[data-nrl-paywall-later]')!.click();
  root.querySelector('[data-nrl-paywall-replay]')!.click();
  expect(later).toHaveBeenCalledOnce();
  expect(replay).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  expect(demoBlocked(reopen())).toBe(true);
  buy.click();
  await tick();
  expect(close).toHaveBeenCalledOnce();
  expect(demoBlocked(reopen())).toBe(false);
  expect(localStorage.getItem(slotKey(1))).toBe(before);
  expect(events.filter(e => e.name === 'purchase_result').map(e => e.props.outcome)).toEqual(['cancelled', 'failed', 'test']);
  expect(names().filter(name => name === 'purchase_tapped')).toHaveLength(3);
  expect(JSON.stringify(events)).not.toMatch(/Sam|Bandits|Patch|slot|runId/i);
});

it('separates verified new store replies, a retried receipt, upgrades and restored ownership', async () => {
  const owned = entitlementsFor('standard', 'revenuecat');
  const current = async () => owned;
  const service = new EntitlementService({
    current, restore: current, refresh: current, onChange: () => () => {},
    purchase: async (tier): Promise<StorePurchase> => ({ entitlements: entitlementsFor(tier, 'revenuecat'), disposition: 'purchased' }),
  }, entitlementsFor('demo', 'revenuecat'));
  expect((await service.purchaseWithResult('standard')).outcome).toBe('confirmed');
  expect((await service.purchaseWithResult('standard')).outcome).toBe('already_owned');
  expect((await service.purchaseWithResult('allPlatforms')).outcome).toBe('confirmed');
  await service.restore();
  expect((await service.purchaseWithResult('standard')).outcome).toBe('already_owned');
});
