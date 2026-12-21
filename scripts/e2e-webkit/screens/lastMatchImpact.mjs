import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  BASE, enableCardWeek, IPHONE_UA, OUT_ROOT, advanceToMatch, confirmStartingLeague,
  leaveFullTimeForClub, log, openNav, setupStep, skipFromPill,
} from '../common.mjs';

const IMPACT = '[data-last-match-impact]';
const FULL_TIME = '.nrl-mo-ft [data-back-to-club]';

async function skipMatch(page) {
  await openNav(page, 'club');
  await advanceToMatch(page);
  const before = await page.evaluate(() => {
    const state = window.__nrlState();
    return [state.season, state.week, state.preseason].join(':');
  });
  await skipFromPill(page);
  await page.locator(FULL_TIME).waitFor({ timeout: 60000 });
  await page.waitForFunction(stamp => {
    const state = window.__nrlState();
    return [state.season, state.week, state.preseason].join(':') !== stamp;
  }, before);
}

async function checkLayout(page, out) {
  for (const [width, height] of [[390, 844], [375, 667], [844, 390], [667, 375]]) {
    for (const [size, scale] of [['normal', 1], ['large', 1.15], ['larger', 1.3]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(([size, scale]) => {
        document.documentElement.setAttribute('data-text-size', size);
        document.documentElement.style.setProperty('--nrl-text-scale', String(scale));
        document.querySelector('.nrl-impact-scroll').scrollTop = 0;
      }, [size, scale]);
      assert.ok(await page.locator(IMPACT).evaluate(screen => {
        const scroll = screen.querySelector('.nrl-impact-scroll');
        const region = scroll.getBoundingClientRect();
        const footer = screen.querySelector('footer').getBoundingClientRect();
        const buttons = [...screen.querySelectorAll('button')].map(btn => btn.getBoundingClientRect());
        return region.height > 44 && scroll.scrollWidth <= scroll.clientWidth + 1
          && region.bottom <= footer.top + 1 && footer.bottom <= innerHeight + 1
          && buttons.every(b => b.width >= 44 && b.height >= 44 && b.left >= 0 && b.right <= innerWidth + 1);
      }), `Impact layout at ${width}×${height}, ${size}`);
      if (((width === 390 || width === 844) && size === 'normal') || (width === 667 && size === 'larger')) {
        await page.screenshot({ animations: 'disabled', path: join(out, `${width}x${height}-${size}.png`) });
      }
      await page.locator(`${IMPACT} [data-card-last-row]`).last().scrollIntoViewIfNeeded();
      assert.ok(await page.locator(`${IMPACT} [data-card-last-row]`).last().evaluate(row => {
        const box = row.getBoundingClientRect();
        const scroll = row.closest('.nrl-impact-scroll').getBoundingClientRect();
        return box.top >= scroll.top - 1 && box.bottom <= scroll.bottom + 1;
      }), 'The final player row can be read above the action bar');
    }
  }
}

export async function runLastMatchImpact(browser) {
  const out = join(OUT_ROOT, 'webkit', 'last-match-impact');
  mkdirSync(out, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 667, height: 375 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    userAgent: IPHONE_UA, reducedMotion: 'reduce',
  });
  await context.addInitScript(enableCardWeek);
  const page = await context.newPage();
  try {
    await page.clock.setFixedTime(new Date(573 * 4294967296 + 7));
    await page.goto(BASE);
    await setupStep(page);
    await page.locator('[data-nrl-card-week]').check();
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await openNav(page, 'club');
    await page.locator('[data-card-pick] .nrl-screen-x').tap();
    await page.evaluate(() => {
      const state = window.__nrlState();
      state.settings.weekSummary = false;
      state.cardWeek.offers = [];
      state.cardWeek.starterLeft = 0;
    });

    // The first trial awards no pick.
    await skipMatch(page);
    assert.equal(await page.locator(FULL_TIME).textContent(), 'Back to club ▸');
    await leaveFullTimeForClub(page);
    assert.equal(await page.locator(IMPACT).count(), 0);

    // Keep playing through any remaining trials until the week grants a League pick.
    for (let i = 0; i < 8; i++) {
      await skipMatch(page);
      if (await page.locator(FULL_TIME).textContent() === 'Pick cards ▸') break;
      await leaveFullTimeForClub(page);
    }
    await page.evaluate(() => {
      const { cardWeek, season, week } = window.__nrlState();
      cardWeek.decree = { season, id: 'width' };
      cardWeek.active.push({ kind: 'decree', cardId: 'width', level: 1, season, week });
    });
    await page.locator(FULL_TIME).tap();
    const impact = page.locator(IMPACT);
    await impact.waitFor();
    const expected = await page.evaluate(() => {
      const cw = window.__nrlState().cardWeek;
      return { rows: cw.lastMatch.rows.map(r => [r.playerId, r.tries, r.lineBreaks, r.tackles, cw.weeklyFatigue[r.playerId] ?? 0]),
        strikes: cw.strikes.count, grants: cw.offers.length };
    });
    assert.ok(expected.rows.length > 0);
    assert.ok(expected.grants > 0);
    assert.deepEqual(await impact.locator('[data-card-last-row]').evaluateAll(rows => rows.map(row => [
      row.dataset.cardLastRow, ...[...row.querySelectorAll('td')].slice(0, 3).map(cell => Number(cell.textContent)),
      Number(row.querySelector('[data-card-fatigue]').dataset.cardFatigue),
    ])), expected.rows);
    assert.match(await impact.locator('[data-impact-in-play]').textContent(), /Width.*\+3 attack/);
    assert.match(await impact.locator('[data-impact-strikes]').textContent(), new RegExp(`^${expected.strikes} strike`));
    await checkLayout(page, out);

    await page.setViewportSize({ width: 375, height: 667 });
    await impact.getByRole('button', { name: 'Report', exact: true }).tap();
    await page.getByRole('button', { name: 'Back to last match ▸', exact: true }).tap();
    await impact.locator('[data-impact-pick]').tap();
    const pick = page.locator('[data-card-pick]');
    await pick.waitFor();
    assert.equal(await pick.locator('[data-card-last-match]').count(), 0);
    await pick.getByRole('button', { name: 'Close', exact: true }).tap();
    await page.setViewportSize({ width: 667, height: 375 });

    await skipMatch(page);
    await page.locator(FULL_TIME).tap();
    await impact.waitFor();
    const waiting = await page.evaluate(() => window.__nrlState().cardWeek.offers.map(offer => offer.grant));
    await impact.locator('[data-impact-later]').tap();
    await impact.waitFor({ state: 'detached' });
    assert.ok(await page.evaluate(() => window.__nrlState().cardWeek.offers.every(offer => offer.seen)));
    assert.equal(await pick.count(), 0);
    await openNav(page, 'club');
    await page.locator('[data-tray-picks]').tap();
    await pick.waitFor();
    const offers = pick.locator('[data-pick-offer]');
    const reachable = waiting.length === 1 ? [Number(await pick.getAttribute('data-card-grant'))]
      : await offers.evaluateAll(nodes => nodes.map(node => Number(node.dataset.pickOffer)));
    assert.deepEqual(reachable, waiting);
    log('ok Last match impact, Report, Pick cards and Later at iPhone sizes and text scales');
    return 0;
  } catch (error) {
    log(`FAIL Last match impact: ${error.stack ?? error}`);
    await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
    return 1;
  } finally {
    await context.close();
  }
}
