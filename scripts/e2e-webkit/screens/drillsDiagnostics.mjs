import { readFileSync } from 'node:fs';
import { freemem, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';

function read(path) {
  try { return readFileSync(path, 'utf8').trim(); } catch { return undefined; }
}

function memorySnapshot() {
  const memory = { nodeRssBytes: process.memoryUsage.rss(), hostFreeBytes: freemem(), hostTotalBytes: totalmem() };
  if (process.platform !== 'linux') return memory;

  const available = read('/proc/meminfo')?.match(/^MemAvailable:\s+(\d+) kB/m)?.[1];
  const oomKills = read('/proc/vmstat')?.match(/^oom_kill (\d+)/m)?.[1];
  const cgroupPath = read('/proc/self/cgroup')?.match(/^0::(.*)$/m)?.[1];
  if (available !== undefined) memory.hostAvailableBytes = Number(available) * 1024;
  if (oomKills !== undefined) memory.hostOomKills = Number(oomKills);
  if (cgroupPath) {
    const dir = join('/sys/fs/cgroup', cgroupPath);
    memory.cgroup = {
      path: cgroupPath,
      currentBytes: read(join(dir, 'memory.current')),
      maxBytes: read(join(dir, 'memory.max')),
      events: read(join(dir, 'memory.events')),
    };
  }
  return memory;
}

const errorText = error => error?.stack ?? String(error);

/** Capture Drills evidence in Node so a missing page cannot prevent reporting. */
export async function withDrillDiagnostics(browser, viewport, rec, screenshot, check, persistFailure) {
  const startTime = performance.now();
  const memoryAtStart = memorySnapshot();
  const browserContextsAtStart = browser.contexts().length;
  let activeStep = 'create browser context';
  let cleaningUp = false;
  let ctx, page;
  const events = [];
  const step = name => { activeStep = name; };
  const state = () => ({ browserConnected: browser.isConnected(), pageClosed: page?.isClosed() ?? null, browserContexts: browser.contexts().length });
  const event = name => events.push({ name, step: activeStep, elapsedMs: Math.round(performance.now() - startTime), cleaningUp });
  const onDisconnect = () => event('browser.disconnected');
  const onCrash = () => event('page.crash');
  const onPageClose = () => event('page.close');
  const onContextClose = () => event('context.close');
  const saw = name => events.some(event => event.name === name && !event.cleaningUp);
  // A disconnect can emit page and context close events before browser.disconnected.
  const failureKind = error => {
    if (error?.code === 'ERR_ASSERTION') return 'assertion';
    if (saw('page.crash') || /\bTarget crashed\b/.test(error?.message)) return 'page-crash';
    if (!browser.isConnected() || saw('browser.disconnected')) return 'browser-disconnect';
    if (page?.isClosed() || saw('page.close') || saw('context.close')) return 'early-close';
    if (/\bTarget page, context or browser has been closed\b/.test(error?.message)) return 'target-closed';
    return 'step-error';
  };
  const record = (kind, message) => {
    rec.problems.push(message);
    const detail = { kind, step: activeStep, message, ...state() };
    if (rec.failure) return detail;
    rec.failure = {
      ...detail, browserContextsAtStart, memoryAtStart, memoryAtFailure: memorySnapshot(),
      runner: { platform: process.platform, arch: process.arch, release: release(), image: process.env.ImageVersion, node: process.version },
      browser: { type: browser.browserType().name(), version: browser.version() },
      events,
    };
    try { persistFailure?.(); } catch (error) { rec.reportWriteError = errorText(error); }
    return detail;
  };
  const problem = (...problems) => {
    for (const message of problems) record('assertion', message);
  };
  const onPageError = error => record('page-error', errorText(error));

  browser.on('disconnected', onDisconnect);
  try {
    ctx = await browser.newContext({ viewport, hasTouch: true, serviceWorkers: 'block' });
    ctx.on('close', onContextClose);
    const openPage = async () => {
      step('open page');
      page = await ctx.newPage();
      page.on('crash', onCrash);
      page.on('close', onPageClose);
      page.on('pageerror', onPageError);
      return page;
    };
    const shot = async (...args) => {
      const [name] = args;
      const previousStep = activeStep;
      step('screenshot ' + name);
      await screenshot(page, ...args);
      step(previousStep);
    };
    await check({ ctx, openPage, step, problem, shot });
    if (events.length) record(failureKind(), 'Unexpected ' + events[0].name);
  } catch (error) {
    const kind = failureKind(error);
    const hadFailure = !!rec.failure;
    const detail = record(kind, errorText(error));
    if (hadFailure) rec.operationFailure = { ...detail, memoryAtFailure: memorySnapshot() };
    if (page && browser.isConnected() && !page.isClosed() && kind !== 'page-crash' && kind !== 'target-closed') {
      step('take failure screenshot');
      try { await screenshot(page, 'failure'); } catch (screenshotError) { rec.failure.screenshotError = errorText(screenshotError); }
    }
  } finally {
    const failedOperation = rec.operationFailure ?? rec.failure;
    const closeFailure = failedOperation?.kind === 'target-closed' || failedOperation?.kind === 'early-close';
    // Playwright can reject an operation before its queued lifecycle callbacks run.
    if (closeFailure) await setImmediate();
    cleaningUp = true;
    step('close browser context');
    try {
      await ctx?.close();
    } catch (error) {
      rec.cleanupError = errorText(error);
      record(browser.isConnected() ? 'cleanup-error' : 'browser-disconnect', rec.cleanupError);
    }
    if (closeFailure) await setImmediate();
    const afterCleanup = state();
    if (!afterCleanup.browserConnected && !rec.failure) record('browser-disconnect', 'Browser disconnected during context cleanup');
    if (rec.failure) rec.afterCleanup = afterCleanup;
    // Viewport teardown closes its page and context. A browser disconnect during it is unexpected.
    if (closeFailure && !afterCleanup.browserConnected) failedOperation.outcome = 'browser-disconnect';
    else if (failedOperation?.kind === 'target-closed' && (saw('page.close') || saw('context.close'))) failedOperation.outcome = 'early-close';
    browser.off('disconnected', onDisconnect);
    ctx?.off('close', onContextClose);
    page?.off('crash', onCrash);
    page?.off('close', onPageClose);
    page?.off('pageerror', onPageError);
  }
}
