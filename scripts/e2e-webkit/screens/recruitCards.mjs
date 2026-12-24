import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, toGrounds, confirmStartingLeague, reachProblems, setupStep } from '../common.mjs';

export async function runRecruitCards(browser) {
  const out = join(OUT_ROOT, 'webkit', 'recruit-cards');
  mkdirSync(out, { recursive: true });
  let failures = 0;
  for (const [width, height] of [[390, 844], [375, 667], [844, 390], [667, 375]]) {
    const landscape = width > height;
    // The game shows the rotate prompt on coarse-pointer portrait devices.
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: landscape, isMobile: landscape, deviceScaleFactor: 2, userAgent: IPHONE_UA });
    await context.addInitScript(() => {
      localStorage.setItem('hoops-sim.iosInstallHintShown', '1');
      const now = Date.now;
      Date.now = () => 552321272;
      window.__restoreRecruitClock = () => { Date.now = now; };
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const screen = '[data-screen-key="recruit"]';
    const bar = `${screen} .nrl-recruit-signbar`;
    const sign = `${bar} .nrl-recruit-sign`;
    const press = (selector) => page.locator(selector).click();
    const browserPane = page.locator(`${screen} .nrl-recruit-browser`);
    const checkLayout = async () => {
      await browserPane.evaluate((el) => { el.scrollTop = 0; });
      const controls = [`${screen} [data-recruit-layout="cards"]`, `${screen} [data-recruit-layout="list"]`,
        ...['upgrades', 'canSign', 'all'].map((id) => `${screen} [data-recruit-which="${id}"]`), `${screen} [data-sort-menu]`,
        ...['all', 'halves', 'hooker', 'forwards', 'outside-backs'].map((group) => `${screen} [data-recruit-group="${group}"]`),
        `${bar} .nrl-btn-outline`, sign];
      if (await page.locator('[data-recruit-scouts]').isVisible() && await page.locator('[data-recruit-scouts]').isEnabled()) controls.push('[data-recruit-scouts]');
      const problems = await reachProblems(page, screen, controls);
      assert.deepEqual(problems, []);
      for (const selector of controls) {
        const bounds = await page.locator(selector).boundingBox();
        assert.ok(bounds && bounds.height >= 44 && bounds.width >= 44, `${selector} is smaller than 44×44`);
      }
      const grid = await browserPane.evaluate((el) => ({
        width: el.clientWidth, scrollWidth: el.scrollWidth, height: el.clientHeight,
      }));
      assert.ok(grid.height >= 44 && grid.scrollWidth <= grid.width, `card grid ${JSON.stringify(grid)}`);
      // The sign bar takes the dock's place (docs/specs/recruit-redesign.md §5): the dock is hidden under it.
      const actions = await page.locator(bar).boundingBox();
      assert.ok(actions && actions.y + actions.height <= height + 1 && actions.y >= height / 2, `sign bar ${JSON.stringify(actions)} is not at the foot`);
      // The dock fades out; its visibility turns hidden at the end of the fade. On the rail (#1633) the
      // rail stays and the bar is the sheet's foot, beside it.
      const onRail = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nrl-rail-w')) > 0);
      if (onRail) {
        const rail = await page.locator('.nrl-dock').boundingBox();
        assert.ok(rail && actions.x >= rail.x + rail.width - 1, `sign bar ${JSON.stringify(actions)} is under the rail`);
      } else {
        await page.waitForFunction(() => getComputedStyle(document.querySelector('.nrl-dock-wrap')).visibility === 'hidden', null, { timeout: 2000 })
          .catch(() => assert.fail('the dock shows under the sign bar'));
      }
    };
    try {
      await page.goto(BASE);
      await setupStep(page);
      await press('[data-nrl-start]');
      await page.evaluate(() => window.__restoreRecruitClock());
      await confirmStartingLeague(page, press);
      await press('[data-expansion-work]');
      await press('.nrl-tutorial-skip');
      await page.waitForSelector('.nrl-tutorial', { state: 'detached' });
      // #1377: no home tab; the lit tab (or CLUB, for its tiles) closes what is up. Clicks: portrait has no touch.
      const home = () => toGrounds(page, (loc) => loc.click());
      await home();
      for (const size of ['normal', 'large', 'larger']) {
        if (size !== 'normal') {
          await home();
          await press('[data-nav-gear]'); // Settings is in the ⚙ menu (#1377)
          await press('.nrl-gear-menu [data-screen="settings"]');
          await press(`.nrl-settings-textsize [data-seg="${size}"]`);
          await press('.nrl-settings-modal .nrl-screen-x');
          await page.waitForFunction((id) => document.documentElement.dataset.textSize === id, size);
        }
        await press('.nrl-nav > [data-screen="squad"]');
        await press('.nrl-sq-tabs [data-seg="recruit"]');
        // Recruit opens on Cards, in Upgrades (docs/specs/recruit-redesign.md); Can sign when there is no upgrade.
        assert.equal(await page.locator('[data-recruit-layout="cards"]').getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator(`${screen} [data-recruit-which="upgrades"]`).getAttribute('aria-pressed'), 'true');
        if (width === 667 && size === 'normal') {
          await press('[data-sort-menu]');
          await press('[data-sort="rating"]');
        }
        if (!await page.locator(`${screen} [data-recruit-card]`).count()) await press(`${screen} [data-recruit-which="canSign"]`);
        const card = page.locator(`${screen} [data-recruit-card]:not([aria-disabled])`).first();
        await card.click();
        assert.equal(await card.getAttribute('aria-pressed'), 'true');
        await page.waitForTimeout(300); // the picked card's rise and the sign bar's fade
        assert.match(await page.locator(`${bar} [data-signbar-fee]`).textContent(), /^Fee · from cash\$[\d,]+/, 'the fee, labelled, in the sign bar');
        assert.match(await page.locator(`${bar} [data-signbar-wage]`).textContent(), /^Wage · on the cap\$[\d,]+/, 'the wage, labelled, in the sign bar');
        await checkLayout();
        if ((width === 390 && size === 'normal') || (width === 844 && size === 'normal') || (width === 667 && size === 'larger')) {
          const name = size === 'larger' ? 'larger' : landscape ? 'landscape' : 'portrait';
          if (landscape) await browserPane.evaluate((el) => {
            const grid = el.querySelector('.nrl-screen-body');
            el.scrollTop += grid.getBoundingClientRect().top - el.getBoundingClientRect().top;
          });
          await page.screenshot({ path: join(out, `${name}.png`), animations: 'disabled' });
        }
        // A second tap on the picked card puts the dock back, so the walk can leave Recruit.
        if (!(width === 667 && size === 'larger')) {
          await card.click();
          await page.locator(`${bar}[hidden]`).waitFor({ state: 'attached' });
          await page.waitForFunction(() => getComputedStyle(document.querySelector('.nrl-dock-wrap')).visibility === 'visible', null, { timeout: 2000 }); // the dock fades back
        }
        if (width === 667 && size === 'larger') {
          const id = await card.getAttribute('data-recruit-card');
          await press(`${bar} .nrl-btn-outline`);
          await page.locator('.nrl-player-modal.nrl-player-free').waitFor();
          await press('.nrl-player-modal.nrl-player-free .nrl-back');
          const cash = await page.evaluate(() => window.__nrlState().money);
          const fee = Number((await page.locator(`${bar} [data-signbar-fee] strong`).innerText()).replace(/[^0-9]/g, ''));
          assert.ok(fee > 0 && fee <= cash);
          // Read in the same trusted click, after the game handler. Waiting for the press to finish
          // would hide a lost signing when the player backgrounds the app immediately (#1439).
          const atTap = await page.locator(sign).evaluateHandle((button, playerId) => {
            const result = {};
            button.addEventListener('click', (event) => {
              const state = window.__nrlState();
              result.trusted = event.isTrusted;
              result.signed = state.squad.filter((p) => p.id === playerId).length;
              result.cash = state.money;
            }, { once: true });
            return result;
          }, id);
          await page.locator(sign).tap();
          assert.deepEqual(await atTap.jsonValue(), { trusted: true, signed: 1, cash: cash - fee });
          await atTap.dispose();
          await page.locator('.nrl-toast-btn', { hasText: 'Undo' }).click();
          await page.locator(`[data-recruit-card="${id}"]`).waitFor();
          assert.equal(await page.evaluate(() => window.__nrlState().money), cash);
        }
      }
      console.log(`ok Recruit Cards ${width}x${height} at Normal, Large and Larger`);
    } catch (error) {
      failures++;
      console.log(`FAIL Recruit Cards ${width}x${height} — ${error.message}`);
      await page.screenshot({ path: join(out, `failure-${width}x${height}.png`), animations: 'disabled' }).catch(() => {});
    } finally {
      await context.close();
    }
  }
  return failures;
}
