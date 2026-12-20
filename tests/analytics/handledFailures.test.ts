// #1663: handled game failures (save write / load, startup) as fixed codes through Error Tracking.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { CaptureResult } from 'posthog-js/dist/module.slim';
import {
  __analyticsStatus, __resetAnalytics, gameAnalyticsEnabled, installExceptionTracking, reportHandledFailure,
  startAnalytics, startErrorReporting, track, type AnalyticsClient, type ClientLoader,
} from '../../src/analytics';
import { beforeSend } from '../../src/analytics/clientConfig';
import { sanitizeExceptionProperties } from '../../src/analytics/exceptions';
import { HANDLED_MAX, HANDLED_TYPE, sanitizeHandledProperties } from '../../src/analytics/handledFailures';
import type { AnalyticsEnv, AnalyticsPage } from '../../src/analytics/config';
import { noteSaveFailure, observeSaveFailures, writeFailureCode, type SaveFailure } from '../../src/core/saveFailures';
import { __setStorage, captureSlot, getSlotSummaries, setActiveSlot, slotKey, writeSlot, type StorageLike } from '../../src/core/save';
import { bus } from '../../src/core/events';
import { createNewGame, SAVE_VERSION } from '../../src/core/state';

const PROD: AnalyticsEnv = { DEV: false, MODE: 'production', VITE_POSTHOG_KEY: 'phc_TESTtoken0123456789abcdef', VITE_APP_ENV: 'dev' };
const PAGE: AnalyticsPage = { hash: '', search: '', labs: false, automated: false };
const CONTEXT = { app_build: '2026-12-19 abc1234', platform: 'web', app_env: 'dev' };
const domError = (name: string, code = 0): Error => Object.assign(new Error(`${name}: Coach Leon me@example.com`), { name, code });

describe('the save layer names a failure by its kind only (core/saveFailures.ts)', () => {
  it('reads quota and blocked storage from the DOMException, anything else as unknown', () => {
    expect(writeFailureCode(domError('QuotaExceededError', 22))).toBe('quota');
    expect(writeFailureCode(domError('NS_ERROR_DOM_QUOTA_REACHED', 1014))).toBe('quota');
    expect(writeFailureCode({ name: 'Error', code: 22 })).toBe('quota'); // old WebKit
    expect(writeFailureCode(domError('SecurityError', 18))).toBe('unavailable');
    expect(writeFailureCode(domError('NotAllowedError'))).toBe('unavailable');
    expect(writeFailureCode(new TypeError('x'))).toBe('unknown');
    expect(writeFailureCode('QuotaExceededError')).toBe('unknown');
    expect(writeFailureCode(null)).toBe('unknown');
    const hostile = { get name(): string { throw new Error('nope'); } };
    expect(writeFailureCode(hostile)).toBe('unknown');
  });

  it('a throwing listener never reaches the save', () => {
    const off = observeSaveFailures(() => { throw new Error('listener'); });
    expect(() => noteSaveFailure({ operation: 'save_write', code: 'quota' })).not.toThrow();
    off();
  });
});

describe('save.ts reports failed writes and reads, never refusals, empties or recoveries', () => {
  let map: Map<string, string>;
  let failSet: Error | null;
  let failGet: Error | null;
  let seen: SaveFailure[];
  let off: () => void;
  const storage = (): StorageLike => ({
    getItem: (k) => { if (failGet) throw failGet; return map.has(k) ? map.get(k)! : null; },
    setItem: (k, v) => { if (failSet) throw failSet; map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  });
  beforeEach(() => {
    bus.clear();
    map = new Map();
    failSet = null;
    failGet = null;
    seen = [];
    __setStorage(storage());
    setActiveSlot(1);
    off = observeSaveFailures((f) => void seen.push(f));
  });
  afterEach(() => { off(); __setStorage(null); bus.clear(); });

  it('a full store: save_write quota, the message unchanged, the existing save untouched', () => {
    const notices: string[] = [];
    bus.on('ui:notify', (n) => void notices.push(n.text));
    const state = createNewGame('Quota FC', 7);
    expect(writeSlot(1, state)).toBe(true);
    const before = map.get(slotKey(1));
    failSet = domError('QuotaExceededError', 22);
    expect(writeSlot(1, { ...state, week: state.week + 1 })).toBe(false);
    expect(map.get(slotKey(1))).toBe(before);
    expect(seen).toEqual([{ operation: 'save_write', code: 'quota' }]);
    expect(notices).toContain('Save failed: storage full');
  });

  it('blocked storage and no storage at all: unavailable; an unknown throw: unknown', () => {
    failSet = domError('SecurityError', 18);
    expect(writeSlot(1, createNewGame('Blocked FC', 1))).toBe(false);
    failSet = new Error('something odd');
    expect(writeSlot(1, createNewGame('Odd FC', 1))).toBe(false);
    __setStorage(null);
    expect(writeSlot(1, createNewGame('None FC', 1))).toBe(false);
    expect(seen).toEqual([
      { operation: 'save_write', code: 'unavailable' },
      { operation: 'save_write', code: 'unknown' },
      { operation: 'save_write', code: 'unavailable' },
    ]);
  });

  it('an expected conflict (the slot changed) is not a failure', () => {
    const state = createNewGame('Conflict FC', 3);
    expect(writeSlot(1, state)).toBe(true);
    expect(writeSlot(1, state, 'not what is there')).toBe(false);
    expect(seen).toEqual([]);
  });

  it('reads: unreadable storage, a corrupt save and a later version; an empty slot reports nothing', () => {
    expect(captureSlot(1).result.status).toBe('empty');
    expect(seen).toEqual([]);
    map.set(slotKey(1), '{not json');
    expect(captureSlot(1).result.status).toBe('corrupt');
    map.set(slotKey(2), JSON.stringify({ ...createNewGame('Future FC', 2), version: SAVE_VERSION + 50 }));
    expect(captureSlot(2).result.status).toBe('future');
    failGet = domError('SecurityError', 18);
    expect(captureSlot(1).result.status).toBe('corrupt');
    expect(seen).toEqual([
      { operation: 'save_load', code: 'corrupt' },
      { operation: 'save_load', code: 'unsupported' },
      { operation: 'save_load', code: 'unreadable' },
    ]);
    failGet = null;
    // Reading never changes the bytes.
    expect(map.get(slotKey(1))).toBe('{not json');
  });

  it('the title inspection of a good save reports nothing', () => {
    expect(writeSlot(1, createNewGame('Good FC', 4))).toBe(true);
    getSlotSummaries();
    expect(seen).toEqual([]);
  });
});

describe('reportHandledFailure and the early start (index.ts)', () => {
  let failures: { failure: { operation: string; code: string }; props: Record<string, unknown> }[];
  let events: string[];
  let exceptions: number;
  let load: Mock<ClientLoader>;
  const client = (): AnalyticsClient => ({
    capture: (name) => void events.push(name),
    captureException: () => void exceptions++,
    captureHandledFailure: (failure, props) => void failures.push({ failure, props: props as unknown as Record<string, unknown> }),
  });
  const opts = (page: AnalyticsPage = PAGE, env: AnalyticsEnv = PROD) => ({ env, page, load, defer: (run: () => void) => run() });
  beforeEach(() => {
    __resetAnalytics();
    failures = [];
    events = [];
    exceptions = 0;
    load = vi.fn<ClientLoader>(async () => ({ createClient: client }));
  });
  afterEach(() => { __resetAnalytics(); });

  it('queues a failure before the SDK, sends it once the title is up, with only the agreed context', async () => {
    installExceptionTracking({ env: PROD, page: PAGE }, new EventTarget());
    reportHandledFailure('save_load', 'corrupt');
    expect(load).not.toHaveBeenCalled();
    await startErrorReporting(opts());
    expect(load).toHaveBeenCalledTimes(1);
    expect(failures).toEqual([{ failure: { operation: 'save_load', code: 'corrupt' }, props: { app_build: expect.any(String), platform: 'web', app_env: 'local' } }]);
  });

  it('the save layer\'s failures arrive by themselves', async () => {
    await startErrorReporting(opts());
    noteSaveFailure({ operation: 'save_write', code: 'quota' });
    expect(failures.map((f) => f.failure)).toEqual([{ operation: 'save_write', code: 'quota' }]);
  });

  it('each operation and code once per page, and at most HANDLED_MAX in all', async () => {
    await startErrorReporting(opts());
    for (let i = 0; i < 3; i++) reportHandledFailure('save_write', 'quota');
    for (const code of ['unavailable', 'unknown'] as const) reportHandledFailure('save_write', code);
    for (const code of ['unreadable', 'corrupt', 'unsupported', 'unknown'] as const) reportHandledFailure('save_load', code);
    reportHandledFailure('startup', 'failed');
    expect(failures).toHaveLength(HANDLED_MAX);
    expect(failures.map((f) => `${f.failure.operation}_${f.failure.code}`)).toEqual([
      'save_write_quota', 'save_write_unavailable', 'save_write_unknown', 'save_load_unreadable', 'save_load_corrupt',
    ]);
  });

  it('nothing off the list: an unknown operation or code, or a message for a code', async () => {
    await startErrorReporting(opts());
    reportHandledFailure('save_write', 'Coach Leon me@example.com');
    reportHandledFailure('purchase' as never, 'failed');
    reportHandledFailure('startup', 'quota');
    expect(failures).toEqual([]);
  });

  it.each([
    ['no token', { ...PROD, VITE_POSTHOG_KEY: '' }, PAGE],
    ['not a public token', { ...PROD, VITE_POSTHOG_KEY: 'phx_secret' }, PAGE],
    ['dev', { ...PROD, DEV: true }, PAGE],
    ['test', { ...PROD, MODE: 'test', VITE_POSTHOG_DEV: '1' }, PAGE],
    ['lab', PROD, { ...PAGE, hash: '#lab' }],
    ['Labs', PROD, { ...PAGE, labs: true }],
    ['?labs=1', PROD, { ...PAGE, search: '?labs=1' }],
    ['?e2e', PROD, { ...PAGE, search: '?e2e&analytics-probe=handled' }],
    ['automated', PROD, { ...PAGE, automated: true }],
    ['DNT/GPC', PROD, { ...PAGE, doNotTrack: true, search: '?analytics-probe=handled' }],
  ])('%s: nothing loads or sends, the probe included', async (_label, env, page) => {
    installExceptionTracking({ env, page }, new EventTarget());
    await startErrorReporting(opts(page, env));
    reportHandledFailure('save_write', 'quota');
    noteSaveFailure({ operation: 'save_load', code: 'corrupt' });
    expect(load).not.toHaveBeenCalled();
    expect(failures).toEqual([]);
    expect(__analyticsStatus().status).toBe('idle'); // the title start leaves a refused page as it was
  });

  it('the early start sends errors and failures but holds curated events until after the title', async () => {
    track('tab_viewed', { tab: 'squad' });
    await startErrorReporting(opts());
    reportHandledFailure('save_load', 'unreadable');
    track('career_started', { difficulty: 'easy' });
    expect(failures).toHaveLength(1);
    expect(events).toEqual([]);
    expect(gameAnalyticsEnabled()).toBe(false);
    await startAnalytics(opts());
    expect(gameAnalyticsEnabled()).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['tab_viewed', 'career_started']);
    track('season_finished', {}, '1');
    expect(events).toEqual(['tab_viewed', 'career_started', 'season_finished']);
  });

  it('the later start reads the guard again: Labs switched on at the title stops everything', async () => {
    await startErrorReporting(opts());
    track('career_started', { difficulty: 'easy' });
    await startAnalytics(opts({ ...PAGE, labs: true }));
    expect(__analyticsStatus()).toEqual({ status: 'off', queued: 0 });
    expect(gameAnalyticsEnabled()).toBe(false);
    reportHandledFailure('save_write', 'quota');
    expect(events).toEqual([]);
    expect(failures).toEqual([]);
  });

  it('a page refused on the title (Labs on) can still start after it, once Labs is off', async () => {
    await startErrorReporting(opts({ ...PAGE, labs: true }));
    expect(load).not.toHaveBeenCalled();
    await startAnalytics(opts());
    expect(load).toHaveBeenCalledTimes(1);
    expect(__analyticsStatus().status).toBe('ready');
  });

  it('starting again while loading shares the one load', async () => {
    let idle: (() => void) | null = null;
    const deferred = { env: PROD, page: PAGE, load, defer: (run: () => void) => { idle = run; } };
    const early = startErrorReporting(deferred);
    const later = startAnalytics(deferred);
    track('career_started', { difficulty: 'hard' });
    idle!();
    await Promise.all([early, later]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['career_started']);
  });

  it('?analytics-probe=handled sends one synthetic report, only on a page the guard admits', async () => {
    const page = { ...PAGE, search: '?analytics-probe=handled' };
    await startErrorReporting(opts(page));
    await startAnalytics(opts(page));
    expect(failures.map((f) => f.failure)).toEqual([{ operation: 'probe', code: 'synthetic_probe' }]);
  });

  it('fails open: a client that throws turns analytics off without throwing into the game', async () => {
    load = vi.fn(async () => ({ createClient: () => ({ capture: () => undefined, captureHandledFailure: () => { throw new Error('network'); } }) }));
    await startErrorReporting(opts());
    expect(() => reportHandledFailure('save_write', 'quota')).not.toThrow();
    expect(__analyticsStatus().status).toBe('off');
    expect(() => noteSaveFailure({ operation: 'save_write', code: 'unknown' })).not.toThrow();
  });
});

describe('the handled envelope (before_send)', () => {
  const sdk = (props: Record<string, unknown>): CaptureResult => ({ event: '$exception', uuid: 'u', timestamp: new Date(), properties: props } as unknown as CaptureResult);
  const raw = {
    ...CONTEXT,
    exception_source: 'handled', failure_operation: 'save_write', failure_code: 'quota',
    $exception_list: [{ type: 'QuotaExceededError', value: 'Coach Leon me@example.com save blob', mechanism: { type: 'onerror', handled: false },
      stacktrace: { type: 'raw', frames: [{ filename: 'https://game.test/assets/index-AbCd1234.js?coach=Leon', lineno: 1, colno: 2 }] } }],
    $exception_message: 'Coach Leon', $exception_type: 'QuotaExceededError', $exception_personURL: 'https://x/person',
    $current_url: 'https://play.test/?coach=Leon', $lib: 'web', $lib_version: '1.2.3', token: 'phc_TESTtoken0123456789abcdef',
    distinct_id: 'someone', save: '{"clubName":"Cavehole"}', $set: { email: 'me@example.com' },
  };

  it('is rebuilt from the allowlist alone: fixed type and value, handled, no stack, no message', () => {
    const out = beforeSend(sdk(raw));
    expect(out!.properties).toEqual({
      ...CONTEXT,
      failure_operation: 'save_write',
      failure_code: 'quota',
      $exception_level: 'error',
      $exception_fingerprint: 'save_write_quota',
      $exception_list: [{ type: HANDLED_TYPE, value: 'save_write_quota', mechanism: { type: 'generic', handled: true } }],
      $lib: 'web',
      $lib_version: '1.2.3',
      token: 'phc_TESTtoken0123456789abcdef',
      distinct_id: '$posthog_cookieless',
      $process_person_profile: false,
      $cookieless_mode: true,
    });
    expect(JSON.stringify(out)).not.toMatch(/Leon|example|Cavehole|blob|coach=|someone|personURL|stacktrace|frames|\$set|\$current_url/);
    expect(Object.keys(out!).sort()).toEqual(['event', 'properties', 'timestamp', 'uuid']);
  });

  it('refuses a handled report off the list or without its context', () => {
    expect(sanitizeHandledProperties({ ...raw, failure_code: 'Coach Leon' })).toBeNull();
    expect(sanitizeHandledProperties({ ...raw, failure_operation: 'save_load' })).toBeNull(); // quota is a write code
    expect(sanitizeHandledProperties({ ...raw, app_env: 'production!' })).toBeNull();
    expect(beforeSend(sdk({ ...raw, failure_operation: undefined }))).toBeNull();
  });

  it('leaves the unhandled path (#548) as it was', () => {
    const unhandled = { ...raw, exception_source: 'error' };
    const out = sanitizeExceptionProperties(unhandled)!;
    expect(out.$exception_list).toEqual([{ type: 'Error', value: 'JavaScript error (message removed)', mechanism: { type: 'onerror', handled: false },
      stacktrace: { type: 'raw', frames: [{ filename: 'app:///assets/index.js', lineno: 1, colno: 2, platform: 'web:javascript' }] } }]);
    expect(out).not.toHaveProperty('failure_code');
    expect(out).not.toHaveProperty('$exception_fingerprint');
  });
});
