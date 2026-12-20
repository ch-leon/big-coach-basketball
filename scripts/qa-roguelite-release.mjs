// #1304. Run after VITE_RELEASE=1 npm run build with a root base path.
// Set QA_WEEKLY_EXPORT to the path of an exported weekly challenge to
// exercise the Settings import warning on top of the offline playthrough.
// QA_DISMISSAL_EXPORT can point to the final club from --profile career --seed 573.
// The recovery check uses a separate context with a temporary storage fault.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { IPHONE_UA, openNav } from './e2e-webkit/common.mjs';
import { confirmStartingLeague, setupStep } from './e2e-webkit/newClub.mjs';
import { checkDismissal } from './qa-roguelite-dismissal.mjs';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' });
let browser;
try {
  const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/';
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium' });
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, userAgent: IPHONE_UA, hasTouch: true, isMobile: true, reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && response.url().startsWith(base)) errors.push(response.status() + ' ' + response.url());
  });
  await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
  const tap = selector => page.locator(selector).tap();
  const bytes = slot => page.evaluate(slot => localStorage.getItem('nrl-sim-save-slot-' + slot), slot);
  const read = async slot => JSON.parse(await bytes(slot));

  await page.goto(base + '?labs=1&weeklyTrial=1&scoutTrial=1&memoryTrial=1&derbyTrial=warning,cover,recap');
  await setupStep(page);
  assert.ok(await page.locator('[data-nrl-management]').isChecked());
  await tap('[data-nrl-roguelite]');
  assert.equal(await page.locator('[data-starting-local]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-start-weekly],[data-nrl-card-week],[data-nrl-mick-preset]').count(), 0,
    'Release switches are visible. Check VITE_RELEASE=1 and rebuild.');
  await tap('[data-nrl-start]');
  await page.locator('[data-roguelite-opening]').getByRole('button', { name: 'Skip', exact: true }).tap();
  assert.equal(await page.locator('[data-opening-pack-card]').count(), 8);
  await tap('[data-opening-library]');
  assert.equal(await page.locator('[data-opening-library-select]').count(), 0);
  await tap('[data-opening-confirm]');
  await confirmStartingLeague(page);
  await tap('[data-expansion-work]');
  await tap('.nrl-tutorial-skip');
  await tap('[data-screen="club"]');
  assert.match(await page.locator('[data-opening-record]').textContent(), /League start · 0\/5/);
  await tap('[data-tray-in-play]');
  const first = await read(1);
  assert.equal(first.roguelite.startingClub, 'local');
  assert.equal(first.roguelite.deckVersion, 12);
  const pack = first.roguelite.opening.pack;
  assert.equal(new Set(pack.map(card => card.cardId)).size, 8);
  const support = pack.find(card => card.kind === 'staff' || card.kind === 'blueprint');
  assert.ok(support, 'Missing guaranteed staff or blueprint');
  await tap(`[data-opening-card="${support.cardId}"]`);
  await tap('[data-opening-play]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('nrl-sim-save-slot-1')).roguelite.opening.remaining.length === 7);

  // Load the ordinary root URL under service-worker control before dropping the network.
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.ready).active));
  await page.goto(base);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  const response = await page.reload();
  assert.ok(response?.fromServiceWorker(), 'Offline reload did not come from the game cache');
  assert.match(await page.locator('[data-nrl-slot-1]').textContent(), /Roguelite/);
  await tap('[data-nrl-continue-1]');
  await page.locator('[data-opening-record]').waitFor();
  const left = pack.map(card => card.cardId).filter(id => id !== support.cardId);
  assert.deepEqual((await read(1)).roguelite.opening.remaining, left);
  if (process.env.QA_WEEKLY_EXPORT) {
    await openNav(page, 'settings');
    const current = await bytes(1);
    await tap('.nrl-audio-settings .nrl-btn:has-text("Import save")');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      tap('.nrl-audio-settings .nrl-settings-import-go'),
    ]);
    await chooser.setFiles(process.env.QA_WEEKLY_EXPORT);
    const note = page.locator('.nrl-settings-import [role=status]').filter({ hasText: /weekly challenge/i });
    await note.waitFor();
    // A notification behind the sheet has size but cannot be read.
    assert.ok(await note.evaluate(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return x >= 0 && x + width <= innerWidth && [0.15, 0.5, 0.85].every(fraction =>
        el.contains(document.elementFromPoint(x + width / 2, y + height * fraction)));
    }), 'The Settings sheet clips or covers the weekly warning');
    assert.equal((await bytes(1)) === current, true, 'A weekly challenge replaced the personal club');
    assert.equal(await bytes(2), null);
    console.log('Passed weekly refusal in Settings with the original slot intact.');
  }
  await page.reload();
  await tap('[data-nrl-new-2]');
  const before = await bytes(1);
  await setupStep(page);
  assert.ok(await page.locator('[data-nrl-management]').isChecked());
  await tap('[data-nrl-start]');
  await confirmStartingLeague(page);
  await page.locator('[data-expansion-work]').waitFor();
  const second = await read(2);
  assert.ok(second && !second.roguelite && !second.cardWeek);
  assert.equal((await bytes(1)) === before, true, 'Management changed the Roguelite save');
  assert.deepEqual(errors, []);
  console.log('Passed release setup, ' + support.cardId + ', offline resume and separate Management slot.');
  if (process.env.QA_DISMISSAL_EXPORT) {
    await context.close();
    await checkDismissal(browser, base, process.env.QA_DISMISSAL_EXPORT);
    console.log('Passed dismissal, partial discovery recovery, keyboard focus and new club.');
  }
} finally {
  await browser?.close();
  await server.close();
}
