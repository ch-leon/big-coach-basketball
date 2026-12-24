// src/analytics/index.ts — anonymous analytics, fail-open (#450).
//
// The game calls track() and nothing else. Nothing here imports the SDK: it is
// fetched as its own chunk once the page goes idle, so neither the first load nor
// the title waits on it. Two starts, both behind the same guard (config.ts):
//  - startErrorReporting(), once the title screen is up (#1663): fetches the SDK so
//    errors and handled failures on the title and slot screens reach Error Tracking
//    before a career is chosen. Curated events still wait.
//  - startAnalytics(), once the title is done (main.ts): checks the guard again (Labs
//    may have been switched on at the title) and only then sends the curated events.
// Until then, events wait in a short queue; when analytics is off (no token, dev,
// tests, the lab, an active Labs session, an automated run, DNT/GPC) or the SDK fails
// to load or start, every call is a no-op and the queue is dropped. No call here
// throws into the game, and nothing here reads or writes a save.
//
// Handled failures (#1663, handledFailures.ts): the save layer reports a failed write or
// read as a fixed code (core/saveFailures.ts), main.ts a failed start. Each operation and
// code goes once per page, at most HANDLED_MAX in all, queued like exceptions until the
// SDK is up.
//
// What may be sent is events.ts's list. Dedup:
//  - once per page: a career start, an email sign-up, and each pop-up's shown,
//    clicked and dismissed;
//  - once per key: a match (by season and round), a season;
//  - push on/off: only a change from the last value sent;
//  - a tab: not again for the same tab within TAB_REPEAT_MS (a double tap).

/// <reference types="vite/client" />
import { buildLabel } from '../ui/buildInfo';
import { labsBlocksAnalytics } from '../labs/flags';
import { analyticsSetup, type AnalyticsEnv, type AnalyticsPage, type AnalyticsSetup } from './config';
import { sanitizeException, EXCEPTION_BURST_MAX, EXCEPTION_WINDOW_MS, type SafeException } from './exceptions';
import { sanitize, type EventContext, type EventName, type EventProps } from './events';
import { APP_PLATFORM } from '../platform';
import { appEnvFrom } from './appEnv';
import { HANDLED_MAX, handledValue, isHandledFailure, type HandledFailure, type HandledOperation } from './handledFailures';
import { observeSaveFailures } from '../core/saveFailures';
import { careerNamespace } from '../core/storage/local';

/** The post-title guard has admitted this page. No local milestone writes on excluded boots. */
export function gameAnalyticsEnabled(): boolean {
  return admitted && (status === 'loading' || status === 'ready');
}

/** What the SDK chunk hands back (posthogClient.ts). */
export interface AnalyticsClient {
  capture(name: EventName, props: Record<string, string | boolean>): void;
  captureException?(error: SafeException, props: EventContext & { exception_source: ExceptionSource }): void;
  captureHandledFailure?(failure: HandledFailure, props: EventContext): void;
}
export type ClientLoader = () => Promise<{ createClient(setup: AnalyticsSetup): AnalyticsClient }>;

export const QUEUE_MAX = 50;
export const TAB_REPEAT_MS = 1000;

type Status = 'idle' | 'loading' | 'ready' | 'off';
type ExceptionSource = 'error' | 'unhandledrejection';
type QueuedException = { error: SafeException; props: EventContext & { exception_source: ExceptionSource } };
let exceptions: QueuedException[] = [];
const exceptionKeys = new Set<string>();
let exceptionWindow = 0;
let removeListeners: (() => void) | null = null;
let exceptionAllowed: (() => boolean) | null = null;
declare const __NRL_CLOSED_TEST__: boolean;
let status: Status = __NRL_CLOSED_TEST__ ? 'off' : 'idle';
/** startAnalytics() (after the title) has passed the guard: curated events may go. */
let admitted = false;
let loading: Promise<void> | null = null;
let client: AnalyticsClient | null = null;
type QueuedFailure = { failure: HandledFailure; props: EventContext };
let failures: QueuedFailure[] = [];
const failureKeys = new Set<string>();
let queue: { name: EventName; props: Record<string, string | boolean> }[] = [];
const sentKeys = new Set<string>();
let lastPush: boolean | null = null;
let lastTab: { tab: string; at: number } | null = null;

function context(): EventContext {
  return { app_build: buildLabel(), platform: APP_PLATFORM, app_env: appEnvFrom(import.meta.env as { VITE_APP_ENV?: string }) };
}

function send(name: EventName, props: Record<string, string | boolean>): void {
  if (status === 'off') return;
  if (status === 'ready' && client && admitted) {
    try {
      client.capture(name, props);
    } catch {
      stop();
    }
    return;
  }
  if (queue.length < QUEUE_MAX) queue.push({ name, props });
}

function stop(): void {
  status = 'off';
  client = null;
  queue = [];
  exceptions = [];
  exceptionKeys.clear();
  failures = [];
  const remove = removeListeners;
  removeListeners = null;
  exceptionAllowed = null;
  try { remove?.(); } catch { /* Listener cleanup never stops the game. */ }
}

/**
 * Send one of the agreed events. `key` makes it once-only for that key on this
 * page (a match's season and round). Never throws; a no-op when analytics is off.
 */
export function track<K extends EventName>(name: K, props: EventProps[K], key?: string): void {
  try {
    if (status === 'off') return;
    const once = key ?? ONCE_PER_PAGE[name]?.(props as Record<string, unknown>);
    if (once !== undefined && sentKeys.has(`${name}:${once}`)) return;
    if (name === 'push_opt_in_changed') {
      const on = (props as EventProps['push_opt_in_changed']).enabled;
      if (on === lastPush) return;
      lastPush = on;
    }
    if (name === 'tab_viewed') {
      const tab = (props as EventProps['tab_viewed']).tab;
      const now = Date.now();
      if (lastTab && lastTab.tab === tab && now - lastTab.at < TAB_REPEAT_MS) return;
      lastTab = { tab, at: now };
    }
    const clean = sanitize(name, { ...props, ...context() });
    if (!clean) return;
    if (once !== undefined) sentKeys.add(`${name}:${once}`);
    send(name, clean);
  } catch {
    // Analytics never stops the game.
  }
}

/** Events that go once per page whatever the caller passes, keyed by what makes them distinct. */
const ONCE_PER_PAGE: Partial<Record<EventName, (p: Record<string, unknown>) => string>> = {
  career_started: () => 'page',
  email_signup_completed: () => 'page',
  popup_shown: (p) => String(p.popup_id),
  popup_clicked: (p) => String(p.popup_id),
  popup_dismissed: (p) => String(p.popup_id),
};

export interface StartOptions {
  env?: AnalyticsEnv;
  page?: AnalyticsPage;
  load?: ClientLoader;
  /** When to fetch the SDK: by default once the page is idle (at most a few seconds after the title is up). */
  defer?: (run: () => void) => void;
}

function readPage(): AnalyticsPage {
  let labs = false;
  try {
    labs = labsBlocksAnalytics();
  } catch {
    labs = true; // can't tell: treat it as Labs, off
  }
  const privacyNavigator = typeof navigator === 'undefined' ? undefined : navigator as Navigator & { msDoNotTrack?: unknown; globalPrivacyControl?: boolean };
  return {
    // The SDK's cookieless always mode can send despite respect_dnt. Enforce
    // its browser privacy signals here too, before any SDK fetch/capture.
    doNotTrack: [privacyNavigator?.doNotTrack, privacyNavigator?.msDoNotTrack,
      (globalThis as { doNotTrack?: unknown }).doNotTrack, privacyNavigator?.globalPrivacyControl]
      .some((v) => v === true || v === 1 || v === '1' || v === 'yes' || v === 'true'),
    hash: typeof location === 'undefined' ? '' : location.hash,
    search: typeof location === 'undefined' ? '' : location.search,
    labs,
    automated: typeof navigator !== 'undefined' && navigator.webdriver === true,
  };
}

function whenIdle(run: () => void): void {
  const w = globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 2000);
}

/** Tiny listeners only: no SDK/network until the title is up (startErrorReporting). */
export function installExceptionTracking(opts: Pick<StartOptions, 'env' | 'page'> = {}, target: Pick<Window, 'addEventListener' | 'removeEventListener'> | undefined = typeof window === 'undefined' ? undefined : window): void {
  try {
    if (removeListeners || status === 'off') return;
    const allowed = (): boolean => !('off' in analyticsSetup(opts.env ?? (import.meta.env as AnalyticsEnv), opts.page ?? readPage()));
    if (!allowed()) return;
    // Handled failures (#1663) use the same live guard, with or without a window to listen on.
    exceptionAllowed = allowed;
    if (!target) return;
    const onError = (event: ErrorEvent): void => {
      try { captureException(event.error, 'error', event); } catch { /* Fail-open. */ }
    };
    const onRejection = (event: PromiseRejectionEvent): void => {
      try { captureException(event.reason, 'unhandledrejection'); } catch { /* Fail-open. */ }
    };
    removeListeners = () => {
      target.removeEventListener('error', onError as EventListener);
      target.removeEventListener('unhandledrejection', onRejection as EventListener);
    };
    target.addEventListener('error', onError as EventListener);
    target.addEventListener('unhandledrejection', onRejection as EventListener);
  } catch { stop(); }
}

function sendException(event: QueuedException): void {
  try {
    if (!exceptionAllowed?.()) { exceptions = []; return; }
    client?.captureException?.(event.error, event.props);
  } catch { stop(); }
}

function captureException(error: unknown, source: ExceptionSource, fallback?: ErrorEvent): void {
  try {
    if (status === 'off' || !exceptionAllowed?.()) return;
    const now = Date.now();
    if (now - exceptionWindow >= EXCEPTION_WINDOW_MS) {
      exceptionWindow = now;
      exceptionKeys.clear();
    }
    if (exceptionKeys.size >= EXCEPTION_BURST_MAX) return;
    const clean = sanitizeException(error, fallback);
    const key = JSON.stringify(clean);
    if (exceptionKeys.has(key)) return;
    exceptionKeys.add(key);
    const event = { error: clean, props: { ...context(), exception_source: source } };
    if (status === 'ready') sendException(event);
    else if (exceptions.length < EXCEPTION_BURST_MAX) exceptions.push(event);
  } catch { /* Analytics never stops the game. */ }
}

function sendFailure(event: QueuedFailure): void {
  try {
    if (!exceptionAllowed?.()) { failures = []; return; }
    client?.captureHandledFailure?.(event.failure, event.props);
  } catch { stop(); }
}

/**
 * A failure the game handled (#1663): a fixed operation and code, nothing else. Each one
 * once per page, at most HANDLED_MAX in all; queued until the SDK is up, dropped when
 * analytics is off on this page. Never throws.
 */
export function reportHandledFailure<O extends HandledOperation>(operation: O, code: HandledFailure['code']): void {
  try {
    if (status === 'off' || !exceptionAllowed?.() || !isHandledFailure(operation, code)) return;
    const key = handledValue(operation, code);
    if (failureKeys.has(key) || failureKeys.size >= HANDLED_MAX) return;
    failureKeys.add(key);
    const event = { failure: { operation, code }, props: context() };
    if (status === 'ready') sendFailure(event);
    else failures.push(event);
  } catch { /* Analytics never stops the game. */ }
}

// The save layer's failures, as codes; the gates above decide whether any goes.
observeSaveFailures((f) => reportHandledFailure(f.operation, f.code));

/** The SDK, for errors and handled failures; curated events wait for startAnalytics(). */
function begin(opts: StartOptions, setup: AnalyticsSetup, page: AnalyticsPage): Promise<void> {
  // Both title error reporting and career analytics load the SDK here.
  if (__NRL_CLOSED_TEST__) return Promise.resolve();
  installExceptionTracking(opts);
  if (status !== 'idle') return loading ?? Promise.resolve();
  status = 'loading';
  // A person checking the pipeline (docs/qa/posthog-error-reporting.md); only on a page the guard admitted.
  if (new URLSearchParams(page.search).get('analytics-probe') === 'handled') reportHandledFailure('probe', 'synthetic_probe');
  const load: ClientLoader = opts.load ?? (() => import('./posthogClient'));
  loading = new Promise<void>((resolve) => {
    (opts.defer ?? whenIdle)(() => {
      Promise.resolve()
        .then(load)
        .then((m) => {
          if (status !== 'loading') return;
          client = m.createClient(setup);
          status = 'ready';
          flush();
        })
        .catch(() => stop())
        .finally(resolve);
    });
  });
  return loading;
}

function flush(): void {
  if (status !== 'ready') return;
  if (admitted) {
    const waiting = queue;
    queue = [];
    for (const e of waiting) send(e.name, e.props);
  }
  const waitingExceptions = exceptions;
  exceptions = [];
  for (const e of waitingExceptions) {
    if (status !== 'ready') break;
    sendException(e);
  }
  const waitingFailures = failures;
  failures = [];
  for (const e of waitingFailures) {
    if (status !== 'ready') break;
    sendFailure(e);
  }
}

/**
 * Start error reporting once the title screen is up (#1663), if this page may send
 * analytics at all: errors and handled failures on the title and slot screens then
 * reach PostHog without waiting for a career. A page the guard refuses is left as it
 * was (startAnalytics() asks again after the title). Never rejects.
 */
export function startErrorReporting(opts: StartOptions = {}): Promise<void> {
  if (status !== 'idle') return loading ?? Promise.resolve();
  try {
    const page = opts.page ?? readPage();
    const setup = analyticsSetup(opts.env ?? (import.meta.env as AnalyticsEnv), page);
    if ('off' in setup) return Promise.resolve();
    return begin(opts, setup, page);
  } catch {
    stop();
    return Promise.resolve();
  }
}

/**
 * Start analytics if this page may send it: after the title screen (main.ts), never
 * before. The guard is read again here, so a page that started error reporting on the
 * title but is now excluded (Labs switched on) stops. Resolves once the SDK is up, or
 * analytics is off; never rejects. Safe to call more than once.
 */
export function startAnalytics(opts: StartOptions = {}): Promise<void> {
  if (status === 'off') return Promise.resolve();
  try {
    const page = opts.page ?? readPage();
    const setup = analyticsSetup(opts.env ?? (import.meta.env as AnalyticsEnv), page);
    if ('off' in setup) {
      stop();
      return Promise.resolve();
    }
    // The launch demo's finals club (#1321), like any namespaced career, sends no curated
    // events. Error reports, already running since the title, are left as they are.
    if (careerNamespace() !== null) return Promise.resolve();
    admitted = true;
    if (status === 'ready') {
      flush();
      return Promise.resolve();
    }
    return begin(opts, setup, page);
  } catch {
    stop();
    return Promise.resolve();
  }
}

/** Test hook: back to a fresh page. */
export function __resetAnalytics(): void {
  stop();
  exceptionWindow = 0;
  status = 'idle';
  admitted = false;
  loading = null;
  failureKeys.clear();
  client = null;
  queue = [];
  sentKeys.clear();
  lastPush = null;
  lastTab = null;
}

/** Test hook: where it stands. */
export function __analyticsStatus(): { status: Status; queued: number } {
  return { status, queued: queue.length };
}

// Installed on module evaluation; off sessions install nothing. The SDK still waits for the title.
installExceptionTracking();
