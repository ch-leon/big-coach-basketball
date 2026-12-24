// #1313. A new device, without a Labs flag or anything in the card library.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, confirmStartingLeague, setupStep, toGrounds } from '../common.mjs';
import { showOpeningLibrary, skipOpeningReveal } from './rogueliteOpening.mjs';

const management = '[data-nrl-management]';
const rogue = '[data-nrl-roguelite]';
const local = '[data-starting-local]';
const start = '[data-nrl-start]';

async function checkTargets(page, targets) {
  const problems = await page.evaluate(selectors => {
    const issues = [];
    const title = document.querySelector('.nrl-title');
    if (title.scrollTop !== 0) issues.push('header scrolled out of view');
    for (const item of title.querySelectorAll('.nrl-title-panel-start, .nrl-title-mode, .nrl-title-starting-clubs, .nrl-title-setupfoot')) {
      if (item.scrollWidth > item.clientWidth + 1) issues.push(item.className + ' overflows');
    }
    for (const selector of selectors) {
      const item = document.querySelector(selector);
      const r = item.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (r.width < 44 || r.height < 44 || !item.contains(hit)) issues.push(selector + ' is small or covered');
    }
    return issues;
  }, targets);
  assert.deepEqual(problems, []);
}

export async function checkRogueliteStart(browser) {
  const out = join(OUT_ROOT, 'webkit', 'roguelite');
  mkdirSync(out, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 568, height: 320 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, userAgent: IPHONE_UA, reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const shot = name => page.screenshot({ path: join(out, name + '.png'), animations: 'disabled' });
  const firstSave = () => page.evaluate(() => localStorage.getItem('hoops-sim-save-slot-1'));
  try {
    await page.clock.setFixedTime(new Date(573 * 4294967296 + 7));
    await page.goto(BASE);
    await setupStep(page);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator(management).isChecked(), true);
    assert.equal(await page.locator(local).isVisible(), false);
    assert.equal(await page.locator('[data-nrl-card-week], [data-nrl-mick-preset]').count(), 0);
    await checkTargets(page, [management, rogue, start]);
    await shot('new-career-568');
    await page.locator(management).press('ArrowRight');
    assert.equal(await page.locator(rogue).isChecked(), true);
    await checkTargets(page, [management, rogue, local, start]);
    await page.locator(rogue).press('ArrowLeft');
    assert.equal(await page.locator(management).isChecked(), true);
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-text-size', 'larger');
      document.documentElement.style.setProperty('--nrl-text-scale', '1.3');
    });
    await checkTargets(page, [management, rogue, start]);
    await page.locator(rogue).tap();
    await checkTargets(page, [management, rogue, local, start]);
    assert.equal(await page.locator('[data-starting-academy]').isDisabled(), true);
    await shot('new-run-568-larger');
    await page.locator('[data-pin-academy]').scrollIntoViewIfNeeded();
    await checkTargets(page, ['[data-pin-academy]', start]);

    await page.setViewportSize({ width: 844, height: 390 });
    await page.reload();
    await setupStep(page);
    assert.equal(await page.locator(management).isChecked(), true);
    await page.locator(rogue).tap();
    await shot('new-run-844');
    await page.locator(start).tap();
    await skipOpeningReveal(page);
    assert.equal(await page.locator('[data-opening-pack-card]').count(), 8);
    await showOpeningLibrary(page);
    await page.locator('[data-opening-confirm]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    // CLUB is the tile sheet since the five-tab dock (#1549); the card tray shows on the grounds.
    await toGrounds(page);
    await page.locator('[data-tray-in-play]').tap();
    const pack = await page.evaluate(() => window.__nrlState().roguelite.opening.pack);
    // Every founding pack guarantees a staff card or blueprint. Play it straight from the pack.
    const { cardId } = pack.find(card => card.kind === 'staff' || card.kind === 'blueprint');
    await page.locator(`[data-opening-card="${cardId}"]`).tap();
    await page.locator('[data-opening-play]').tap();
    const remaining = pack.map(c => c.cardId).filter(id => id !== cardId);
    assert.deepEqual(await page.evaluate(() => window.__nrlState().roguelite.opening.remaining), remaining);
    await page.reload();
    await page.locator('[data-nrl-continue-1]').waitFor();
    assert.match(await page.locator('[data-nrl-slot-1]').textContent(), /Roguelite/);
    await page.locator('[data-nrl-continue-1]').tap();
    await page.waitForFunction(() => typeof window.__nrlState === 'function');
    assert.deepEqual(await page.evaluate(() => window.__nrlState().roguelite.opening.remaining), remaining);
    await page.reload();
    await page.locator('[data-nrl-new-2]').tap();
    const before = await firstSave();
    assert.ok(before);
    await setupStep(page);
    assert.equal(await page.locator(management).isChecked(), true);
    await page.locator(start).tap();
    await confirmStartingLeague(page);
    assert.equal(await page.evaluate(() => {
      const s = window.__nrlState();
      return !s.cardWeek && !s.roguelite && !Object.keys(localStorage).some(key => key.startsWith('hoops-sim-roguelite-'));
    }), true);
    assert.equal(await firstSave(), before);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
