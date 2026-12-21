import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, enableCardWeek, IPHONE_UA, OUT_ROOT, confirmStartingLeague, log, openNav, setupStep } from '../common.mjs';

const REVIEW = '.nrl-card-play-review';
const CONFIRM = '[data-card-confirm]';
const CANCEL = '[data-card-back]';

async function checkPhones(page, out, name, tile) {
  for (const [width, height] of [[390, 844], [375, 667], [844, 390], [667, 375]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(([width, height]) => innerWidth === width && Math.abs(innerHeight - height) <= 1,
      [width, height], { timeout: 4000 }).catch(async error => {
      const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight,
        layout: document.documentElement.clientWidth, visual: visualViewport.width,
        canvas: document.querySelector('canvas')?.getBoundingClientRect().width,
      }));
      throw new Error(`Viewport ${width}×${height} reported ${JSON.stringify(viewport)}`, { cause: error });
    });
    for (const [size, scale] of [['large', 1.15], ['larger', 1.3]]) {
      await page.evaluate(([size, scale]) => {
        const notch = innerWidth === 844;
        document.documentElement.style.setProperty('--nrl-safe-l', notch ? '47px' : '0px');
        document.documentElement.style.setProperty('--nrl-safe-r', notch ? '47px' : '0px');
        document.documentElement.style.setProperty('--nrl-safe-b', notch ? '21px' : '0px');
        document.documentElement.setAttribute('data-text-size', size);
        document.documentElement.style.setProperty('--nrl-text-scale', String(scale));
      }, [size, scale]);
      if (tile) await tile.scrollIntoViewIfNeeded();
      for (const control of [page.locator(CONFIRM), page.locator(CANCEL), ...(tile ? [tile] : [])]) {
        const box = await control.boundingBox();
        const side = width === 844 ? 47 : 0;
        const bottom = width === 844 ? 21 : 0;
        assert.ok(box && box.x >= side - 1 && box.y >= -1 && box.x + box.width <= width - side + 1 && box.y + box.height <= height - bottom + 1,
          `${name}: ${await control.textContent()} at ${width}×${height} (${size}) ${JSON.stringify(box)}`);
        assert.ok(await control.evaluate(el => el.offsetWidth >= 44 && el.offsetHeight >= 44));
      }
      const scroll = page.locator(`${REVIEW} .nrl-card-review-content`);
      assert.ok(await scroll.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      if (size === 'larger') await page.screenshot({ animations: 'disabled', path: join(out, `${width}x${height}-${size}-${name}.png`) });
    }
  }
}

export async function runCardPlayReview(browser, url = BASE) {
  const out = join(OUT_ROOT, 'webkit', 'card-play-review');
  mkdirSync(out, { recursive: true });
  const context = await browser.newContext({
    isMobile: true, hasTouch: true, userAgent: IPHONE_UA, viewport: { width: 844, height: 390 }, deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await context.addInitScript(enableCardWeek);
    await page.clock.setFixedTime(new Date(573 * 4294967296 + 7));
    await page.goto(url);
    await setupStep(page);
    await page.locator('[data-nrl-card-week]').check();
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();

    const { targetId, fullbackId } = await page.evaluate(() => {
      const s = window.__nrlState();
      const fullbackId = s.lineup.starters[0];
      const targetId = s.lineup.starters.find(id => id !== fullbackId && s.squad.find(p => p.id === id)?.position === 'prop')
        ?? s.lineup.starters.find(id => id && id !== fullbackId);
      s.cardWeek.weeklyFatigue = { [targetId]: 72, [fullbackId]: 30 };
      return { targetId, fullbackId };
    });
    assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('fatigueWipe')), null);
    await page.locator('[data-card-id="fatigueWipe"]').tap();
    const playFatigueWipe = page.getByRole('button', { name: 'Play Fatigue wipe now' });
    await playFatigueWipe.focus();
    await page.keyboard.press('Enter');
    assert.ok(await page.locator(`${REVIEW} h2`).evaluate(heading => document.activeElement === heading));
    // The wide pitch exposes the starter faces. The phone checks below cover the compact pitch.
    await page.setViewportSize({ width: 960, height: 440 });
    const reviewPortrait = page.locator(`[data-card-target="${targetId}"] .nrl-pcard-face img`);
    await reviewPortrait.waitFor({ state: 'visible' });
    const portraitSrc = await reviewPortrait.evaluate(async image => {
      await image.decode();
      return image.currentSrc;
    });
    await page.screenshot({ animations: 'disabled', path: join(out, '960x440-target-portraits.png') });
    await page.setViewportSize({ width: 844, height: 390 });
    assert.ok(await page.locator(CONFIRM).isDisabled());
    const refused = page.locator('[data-card-target-refused]').first();
    assert.match(await refused.textContent(), /Choose a squad player carrying fatigue/);
    const target = page.locator(`[data-card-target="${targetId}"]`);
    await target.tap();
    assert.match(await target.textContent(), /Fatigue 72 → 0/);
    assert.equal(await target.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(id => window.__nrlState().cardWeek.weeklyFatigue[id], targetId), 72);
    await checkPhones(page, out, 'target', target);
    await page.locator(`[data-card-target="${fullbackId}"]`).tap();
    assert.match(await page.locator(`${REVIEW} .nrl-card-review-message`).textContent(), /Fatigue 30 → 0/);
    await page.locator(CANCEL).focus();
    await page.keyboard.press('Escape');
    await page.locator(REVIEW).waitFor({ state: 'detached' });
    assert.ok(await playFatigueWipe.evaluate(button => document.activeElement === button));
    assert.equal(await page.evaluate(id => window.__nrlState().cardWeek.weeklyFatigue[id], targetId), 72);
    await page.locator('[data-card-pick] .nrl-screen-x').tap();
    await openNav(page, 'lineup');
    const lineupPortrait = page.locator(`[data-player-open="${targetId}"] .nrl-pcard-face img`);
    assert.equal(await lineupPortrait.getAttribute('src'), portraitSrc, 'Card target keeps the squad player portrait');
    await openNav(page, 'club');
    await page.evaluate(() => { window.__nrlState().money = 1_000_000; });
    assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('propSigning')), null);
    await page.locator('[data-card-id="propSigning"]').tap();
    await page.getByRole('button', { name: 'Play Prop off the market now' }).tap();
    const signing = page.locator('[data-card-signing]');
    assert.match(await signing.textContent(), /Card fee.*Cash.*Wage on the cap.*Contract.*Lineup/);
    assert.equal(await page.evaluate(() => window.__nrlState().money), 1_000_000);
    await checkPhones(page, out, 'signing');
    await page.locator(CONFIRM).tap();
    assert.equal(await page.evaluate(() => window.__nrlState().money), 992_000);
    assert.deepEqual(errors, []);
    log('ok card targeting and signing reviews on four phone sizes at Large and Larger text');
    return 0;
  } catch (error) {
    await page.screenshot({ animations: 'disabled', path: join(out, 'failure.png') }).catch(() => {});
    log(`FAIL card targeting and signing — ${error.message}`);
    return 1;
  } finally {
    await context.close();
  }
}
