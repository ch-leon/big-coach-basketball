import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, enableCardWeek, IPHONE_UA, OUT_ROOT, confirmStartingLeague, openNav, setupStep, toGrounds } from '../common.mjs';

export async function runCardTray(browser) {
  const out = join(OUT_ROOT, 'webkit', 'card-tray');
  mkdirSync(out, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, userAgent: IPHONE_UA, reducedMotion: 'reduce',
  });
  await context.addInitScript(enableCardWeek);
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const tray = page.locator('[data-card-tray]');
  const hand = page.locator('[data-card-hand-open]');
  const pick = page.locator('[data-card-pick]');
  const inPlay = page.locator('.nrl-in-play-screen');

  try {
    await page.goto(BASE);
    await setupStep(page);
    await page.locator('[data-nrl-card-week]').check();
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await toGrounds(page);
    await pick.locator('.nrl-screen-x').tap();
    for (const id of ['cashInjection', 'assistantCoach', 'playmaker']) {
      assert.equal(await page.evaluate(card => window.__nrlShowCardWeek(card), id), null);
      await pick.locator(`[data-card-id="${id}"]`).tap();
      await pick.locator('[data-card-choice]').tap();
    }
    if (await pick.count()) await pick.locator('.nrl-screen-x').tap();

    for (const [size, scale] of [['normal', 1], ['large', 1.15], ['larger', 1.3]]) {
      await page.evaluate(([size, scale]) => {
        const root = document.documentElement;
        if (size === 'normal') root.removeAttribute('data-text-size');
        else root.setAttribute('data-text-size', size);
        root.style.setProperty('--nrl-text-scale', String(scale));
      }, [size, scale]);
      // Landscape only: upright phones stay on the rotate card (#690); the hand and pick sheets are checked upright in runCardWeek.
      for (const [width, height] of [[844, 390], [667, 375]]) {
        const name = `${width}x${height}-${size}`;
        await page.setViewportSize({ width, height });
        await openNav(page, 'lineup');
        const pitch = page.locator('.nrl-lineup-field');
        await pitch.waitFor();
        await page.waitForFunction(() => {
          const sheet = document.querySelector('.nrl-screen-region').getBoundingClientRect();
          const tray = document.querySelector('[data-card-tray]').getBoundingClientRect();
          return sheet.height > 0 && sheet.bottom <= tray.top + 1;
        });
        assert.equal(await tray.locator('.nrl-tray-slot').count(), 5);
        assert.equal(await tray.locator('.nrl-tray-slot:empty').count(), 2);
        assert.match(await tray.locator('[data-tray-hand]').textContent(), /Hand 3\/5 · recovery 0\/2/);
        assert.deepEqual(await tray.evaluate(node => {
          const dock = document.querySelector('.nrl-dock').getBoundingClientRect();
          const box = node.getBoundingClientRect();
          const errors = [];
          if (box.left < dock.right - 1 && box.right > dock.left + 1 && box.top < dock.bottom - 1 && box.bottom > dock.top + 1) errors.push('tray covers the dock');
          for (const button of node.querySelectorAll('button')) {
            const b = button.getBoundingClientRect();
            if (b.width < 44 || b.height < 44 || b.left < 0 || b.right > innerWidth + 1
              || button.scrollWidth > button.clientWidth + 1) errors.push(button.getAttribute('aria-label') ?? button.textContent);
          }
          return errors;
        }), [], name);
        const starter = pitch.locator('[data-player-open]').first();
        await starter.scrollIntoViewIfNeeded();
        assert.ok(await starter.evaluate(card => {
          const box = card.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return box.height >= 44 && card.contains(hit);
        }), `${name} lineup card is reachable above the tray`);
        if ((size === 'normal' && (width === 844 || width === 390)) || (size === 'larger' && width === 667)) {
          await page.screenshot({ animations: 'disabled', path: join(out, `${name}-squad-tray.png`) });
        }

        await tray.locator('[data-tray-hand]').tap();
        const mini = hand.locator('[data-hand-select="1"]');
        await mini.tap();
        const miniBounds = await mini.evaluate(card => {
          const { width, height, bottom } = card.getBoundingClientRect();
          const actionsTop = card.closest('[data-card-hand-open]').querySelector('footer').getBoundingClientRect().top;
          return { width, height, bottom, actionsTop };
        });
        assert.ok(miniBounds.width >= 44 && miniBounds.height >= 44 && miniBounds.bottom <= miniBounds.actionsTop + 1,
          `${name} hand chooser stays above the actions: ${JSON.stringify(miniBounds)}`);
        assert.match(await hand.locator('[data-hand-card]').textContent(), /Assistant coach/i);
        for (const action of ['[data-hand-play]', '[data-hand-discard]']) {
          const metrics = await hand.locator(action).evaluate(button => {
            const box = button.getBoundingClientRect();
            return { width: box.width, height: box.height, bottom: box.bottom, viewport: innerHeight };
          });
          assert.ok(metrics.width >= 44 && metrics.height >= 44 && metrics.bottom <= metrics.viewport + 1,
            `${name} ${action} ${JSON.stringify(metrics)}`);
        }
        if (size === 'larger' && width === 375) {
          await page.screenshot({ animations: 'disabled', path: join(out, `${name}-hand.png`) });
        }
        await hand.locator('.nrl-screen-x').tap();
        await tray.locator('[data-tray-in-play]').tap();
        assert.equal(await tray.isHidden(), true);
        assert.ok(await inPlay.locator('[data-cards-screen]').evaluate(node => node.scrollWidth <= node.clientWidth + 1), name);
        if (size === 'larger' && width === 667) {
          await page.screenshot({ animations: 'disabled', path: join(out, `${name}-in-play.png`) });
        }
        await inPlay.locator('.nrl-screen-x').tap();
      }
    }
    assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('cashInjection')), null);
    await pick.getByRole('button', { name: 'Close', exact: true }).tap();
    const prompt = page.locator('.nrl-rotate');
    const lostFocus = [];
    for (const [name, selector, screen] of [
      ['In play', '[data-tray-in-play]', inPlay],
      ['Hand', '[data-tray-hand]', hand],
      ['Pick cards', '[data-tray-picks]', pick],
    ]) {
      const opener = tray.locator(selector);
      await opener.focus();
      await page.keyboard.press('Enter');
      await screen.waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForSelector('html.nrl-rotate-on');
      await screen.getByRole('button', { name: 'Close', exact: true }).focus();
      await page.keyboard.press('Enter');
      await prompt.waitFor();
      await page.waitForFunction(() => document.activeElement?.matches('.nrl-rotate'), null, { timeout: 2000 });
      await opener.evaluate(button => button.focus());
      assert.equal(await prompt.evaluate(node => node === document.activeElement), true, name);
      await page.setViewportSize({ width: 844, height: 390 });
      await prompt.waitFor({ state: 'hidden' });
      if (!(await opener.evaluate(node => node === document.activeElement))) lostFocus.push(name);
    }
    assert.deepEqual(lostFocus, [], 'keyboard focus returns to each card tray opener when turned sideways');
    console.log('ok rotate prompt takes focus on closing In play, Hand and Picks and returns it to their tray buttons in landscape');
    console.log('ok Card Week tray clears the dock and lineup at both landscape phone sizes and all three text sizes');
    return 0;
  } catch (error) {
    await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
    console.log(`FAIL Card Week tray — ${error.message}`);
    return 1;
  } finally {
    await context.close();
  }
}
