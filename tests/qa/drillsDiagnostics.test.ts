import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Browser } from 'playwright-core';
import { describe, expect, it, vi } from 'vitest';
import { withDrillDiagnostics } from '../../scripts/e2e-webkit/screens/drillsDiagnostics.mjs';

const viewport = { width: 844, height: 390 };
const targetClosed = 'page.evaluate: Target page, context or browser has been closed';

function fixture() {
  let pageClosed = false;
  const page = Object.assign(new EventEmitter(), {
    isClosed: () => pageClosed,
    close: () => {
      pageClosed = true;
      page.emit('close');
    },
  });
  const context = Object.assign(new EventEmitter(), {
    newPage: async () => page,
    close: vi.fn(async () => {
      page.close();
      context.emit('close');
    }),
  });
  let connected = true;
  const browser = Object.assign(new EventEmitter(), {
    newContext: vi.fn(async (_options: Parameters<Browser['newContext']>[0]) => context),
    isConnected: () => connected,
    contexts: () => [context],
    browserType: () => ({ name: () => 'webkit' }),
    version: () => 'test',
    disconnect: () => {
      connected = false;
      browser.emit('disconnected');
    },
  });
  const report: Parameters<typeof withDrillDiagnostics>[2] = { problems: [] };
  const screenshot = vi.fn<Parameters<typeof withDrillDiagnostics>[3]>(async () => {});
  const check = (fn: Parameters<typeof withDrillDiagnostics>[4], persistFailure?: () => void) =>
    withDrillDiagnostics(browser as unknown as Browser, viewport, report, screenshot, fn, persistFailure);
  return { page, context, browser, report, screenshot, check };
}

describe('WebKit Drills diagnostics', () => {
  it('ignores normal teardown and removes the viewport listeners', async () => {
    const { browser, page, context, report, screenshot, check } = fixture();
    await check(async ({ openPage, shot }) => {
      await openPage();
      await shot('chase-the-ute');
    });

    expect(report).toEqual({ problems: [] });
    expect(browser.newContext.mock.calls).toEqual([[{ viewport, hasTouch: true, serviceWorkers: 'block' }]]);
    expect(context.close).toHaveBeenCalledTimes(1);
    expect(screenshot.mock.calls).toEqual([[page, 'chase-the-ute']]);
    expect(browser.listenerCount('disconnected')).toBe(0);
    expect(context.listenerCount('close')).toBe(0);
    expect(page.listenerCount('crash')).toBe(0);
    expect(page.listenerCount('close')).toBe(0);
    expect(page.listenerCount('pageerror')).toBe(0);
  });

  it('retains the exact native assertion and its state when the screenshot and context close fail', async () => {
    const { context, page, report, screenshot, check } = fixture();
    let persisted: typeof report | undefined;
    let persistedBeforeScreenshot = false;
    let persistedBeforeCleanup = false;
    screenshot.mockImplementationOnce(async () => {
      persistedBeforeScreenshot = !!persisted?.failure;
      throw new Error('screenshot failed');
    });
    context.close.mockImplementationOnce(async () => {
      persistedBeforeCleanup = !!persisted?.failure;
      throw new Error('cleanup failed');
    });
    await check(async ({ openPage, step }) => {
      await openPage();
      step('stairwellOfRegret: check Skip reach');
      assert.deepEqual(['Skip covered'], []);
    }, () => { persisted = structuredClone(report); });

    expect(persistedBeforeScreenshot).toBe(true);
    expect(persistedBeforeCleanup).toBe(true);
    expect(persisted?.failure).toMatchObject({
      kind: 'assertion', step: 'stairwellOfRegret: check Skip reach', message: report.problems[0],
    });
    expect(report.problems).toHaveLength(2);
    expect(report.problems[0]).toContain('AssertionError');
    expect(report.problems[0]).toContain('Skip covered');
    expect(report.failure).toMatchObject({
      kind: 'assertion', step: 'stairwellOfRegret: check Skip reach',
      message: report.problems[0], browserConnected: true, pageClosed: false,
      screenshotError: expect.stringContaining('screenshot failed'),
    });
    expect(report.failure?.memoryAtStart.hostTotalBytes).toBeGreaterThan(0);
    expect(report.failure?.memoryAtFailure.nodeRssBytes).toBeGreaterThan(0);
    expect(report.cleanupError).toContain('cleanup failed');
    expect(screenshot.mock.calls).toEqual([[page, 'failure']]);
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('recognizes a crash during the Chase the Ute screenshot without attempting another screenshot', async () => {
    const { context, page, report, screenshot, check } = fixture();
    screenshot.mockImplementationOnce(async () => {
      page.emit('crash');
      throw new Error('page.screenshot: Target crashed');
    });
    await check(async ({ openPage, shot }) => {
      await openPage();
      await shot('chase-the-ute');
    });

    expect(report.problems).toHaveLength(1);
    expect(report.failure).toMatchObject({
      kind: 'page-crash', step: 'screenshot chase-the-ute', browserConnected: true, pageClosed: false,
      message: expect.stringContaining('page.screenshot: Target crashed'),
      events: [
        { name: 'page.crash', step: 'screenshot chase-the-ute', cleaningUp: false },
        { name: 'page.close', step: 'close browser context', cleaningUp: true },
        { name: 'context.close', step: 'close browser context', cleaningUp: true },
      ],
    });
    expect(screenshot.mock.calls).toEqual([[page, 'chase-the-ute']]);
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('identifies a page close while the browser stays connected', async () => {
    const { page, report, screenshot, check } = fixture();
    await check(async ({ openPage, step }) => {
      await openPage();
      step('pauseItThereGaz: check Skip reach');
      page.close();
      throw new Error(targetClosed);
    });

    expect(report.failure).toMatchObject({
      kind: 'early-close', step: 'pauseItThereGaz: check Skip reach', browserConnected: true, pageClosed: true,
      message: expect.stringContaining(targetClosed),
    });
    expect(report.failure?.events[0]).toMatchObject({ name: 'page.close', cleaningUp: false });
    expect(screenshot).not.toHaveBeenCalled();
  });

  it('records a page close even if the final operation has already resolved', async () => {
    const { page, report, check } = fixture();
    await check(async ({ openPage, step }) => {
      await openPage();
      step('iceBaths: check applied gains');
      page.close();
    });

    expect(report.problems).toEqual(['Unexpected page.close']);
    expect(report.failure).toMatchObject({
      kind: 'early-close', step: 'iceBaths: check applied gains', browserConnected: true, pageClosed: true,
    });
  });

  it('identifies a browser disconnect even if the page and context close events arrive first', async () => {
    const { browser, context, report, screenshot, check } = fixture();
    await check(async ({ openPage, step }) => {
      await openPage();
      step('iceBaths: check canvas motion');
      await context.close();
      browser.disconnect();
      throw new Error(targetClosed);
    });

    expect(report.failure).toMatchObject({
      kind: 'browser-disconnect', step: 'iceBaths: check canvas motion', browserConnected: false, pageClosed: true,
    });
    expect(report.failure?.events.filter(event => !event.cleaningUp).map(event => event.name)).toEqual([
      'page.close', 'context.close', 'browser.disconnected',
    ]);
    expect(screenshot).not.toHaveBeenCalled();
  });

  it('keeps the rejected step and resolves a disconnect delivered after cleanup returns', async () => {
    const { browser, context, page, report, screenshot, check } = fixture();
    context.close.mockImplementationOnce(async () => {
      page.close();
      context.emit('close');
      setImmediate(() => browser.disconnect());
    });
    await check(async ({ openPage, step }) => {
      await openPage();
      step('stairwellOfRegret: check Skip reach');
      throw new Error(targetClosed);
    });

    expect(report.problems).toHaveLength(1);
    expect(report.failure).toMatchObject({
      kind: 'target-closed', outcome: 'browser-disconnect', step: 'stairwellOfRegret: check Skip reach',
      message: report.problems[0], browserConnected: true, pageClosed: false,
    });
    expect(report.afterCleanup).toMatchObject({ browserConnected: false, pageClosed: true });
    expect(report.failure?.events.slice(-1)[0]).toMatchObject({ name: 'browser.disconnected', cleaningUp: true });
    expect(screenshot).not.toHaveBeenCalled();
  });

  it('distinguishes a queued page close from the context close the harness requested', async () => {
    const { page, report, check } = fixture();
    await check(async ({ openPage, step }) => {
      await openPage();
      step('pauseItThereGaz: check Skip reach');
      setImmediate(() => page.close());
      throw new Error(targetClosed);
    });

    expect(report.failure).toMatchObject({
      kind: 'target-closed', outcome: 'early-close', step: 'pauseItThereGaz: check Skip reach',
      browserConnected: true, pageClosed: false,
    });
    expect(report.afterCleanup).toMatchObject({ browserConnected: true, pageClosed: true });
    expect(report.failure?.events[0]).toMatchObject({
      name: 'page.close', step: 'pauseItThereGaz: check Skip reach', cleaningUp: false,
    });
  });

  it('keeps an earlier layout assertion as the first failure when a later operation loses the browser', async () => {
    const { browser, context, report, check } = fixture();
    context.close.mockImplementationOnce(async () => {
      setImmediate(() => browser.disconnect());
    });
    await check(async ({ openPage, step, problem }) => {
      await openPage();
      step('check Chase the Ute selection at large text');
      problem('Chase the Ute labels are cut');
      step('stairwellOfRegret: check Skip reach');
      throw new Error(targetClosed);
    });

    expect(report.failure).toMatchObject({
      kind: 'assertion', step: 'check Chase the Ute selection at large text', message: 'Chase the Ute labels are cut',
    });
    expect(report.failure?.outcome).toBeUndefined();
    expect(report.operationFailure).toMatchObject({
      kind: 'target-closed', outcome: 'browser-disconnect', step: 'stairwellOfRegret: check Skip reach',
    });
  });

  it('keeps the first reported layout failure and records a later ambiguous close separately', async () => {
    const { report, screenshot, check } = fixture();
    await check(async ({ openPage, step, problem }) => {
      await openPage();
      step('check Chase the Ute selection at large text');
      problem('Chase the Ute labels are cut');
      step('stairwellOfRegret: check Skip reach');
      throw new Error(targetClosed);
    });

    expect(report.failure).toMatchObject({
      kind: 'assertion', step: 'check Chase the Ute selection at large text', message: 'Chase the Ute labels are cut',
    });
    expect(report.operationFailure).toMatchObject({
      kind: 'target-closed', step: 'stairwellOfRegret: check Skip reach', browserConnected: true, pageClosed: false,
      message: expect.stringContaining(targetClosed),
    });
    expect(report.operationFailure?.outcome).toBeUndefined();
    expect(report.afterCleanup).toMatchObject({ browserConnected: true, pageClosed: true });
    expect(screenshot).not.toHaveBeenCalled();
  });
});
