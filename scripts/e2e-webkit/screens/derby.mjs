// Real new-game setup and watched/skip result, with screenshots in the CI artifact only.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { advanceOnce, confirmStartingLeague, playTrials, BASE, OUT_ROOT, openNav, closeWeekSummary, log, setupStep } from '../common.mjs';

export async function runFormerDerby(browser) {
  const out = join(OUT_ROOT, 'webkit', 'former-derby');
  mkdirSync(out, { recursive: true });
  const reports = [];
  for (const [width, height] of [[667, 375], [844, 390]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true });
    const page = await context.newPage();
    const tag = `${width}x${height}`;
    const report = { tag, ok: false };
    const shot = async (name) => {
      await page.waitForTimeout(350);
      await page.screenshot({ path: join(out, `${tag}-${name}.png`) });
    };
    try {
      await page.addInitScript(closeWeekSummary);
      // Setup uses Date.now() >>> 0: seed 7 has Launceston at home in round one.
      await page.clock.setFixedTime(new Date(417 * 4294967296 + 7));
      await page.goto(BASE);
      await page.waitForFunction(() => !document.querySelector('[data-nrl-start]')?.disabled);
      await setupStep(page);
      await page.locator('[data-nrl-open-all]').check(); // expose Staff & Board for its screenshot
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.waitForFunction(() => window.__nrlState);
      await page.locator('.nrl-tutorial-skip').tap();
      await playTrials(page);
      const state = await page.evaluate(() => window.__nrlState());
      if (state.home || state.objectives.some(o => /derby rival/i.test(o.text))) throw new Error('Geographic setup or objective is still active');
      await openNav(page, 'staff');
      await page.locator('.nrl-staff [data-seg="board"]').tap();
      const objective = page.locator('[data-board-wants="staff"] .nrl-board-goal').filter({ hasText: 'our derby rival' });
      if (await objective.count()) throw new Error('Geographic Board objective is visible');
      await shot('board');
      // Launceston is not always week 1. Walk the calendar until that week, then play it.
      let found = false;
      for (let i = 0; i < 20 && !found; i++) {
        const next = await page.locator('[data-hud="next"]').innerText();
        if (/Launceston/i.test(next)) {
          await openNav(page, 'news');
          const preview = page.getByText(/Derby week against Launceston/i).last();
          if (await preview.count()) throw new Error('Geographic derby preview is visible');
          await openNav(page, 'club');
          if (await advanceOnce(page) !== 'match') throw new Error('Launceston fixture did not start a match');
          found = true;
          break;
        }
        await openNav(page, 'club');
        if (await advanceOnce(page) === 'match') {
          await page.locator('.nrl-mo-controls [data-pause]').tap();
          await page.locator('.nrl-mo-sheet [data-skip]').tap();
          await page.locator('[data-back-to-club]:visible').first().tap({ timeout: 60000 });
          await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock');
        }
      }
      if (!found) throw new Error('No week against Launceston Larrikins');
      await page.locator('.nrl-mo-controls [data-pause]').waitFor();
      if (await page.locator('[data-occasion="derby"]').count()) throw new Error('Geographic derby tag on the score bug');
      await shot('ordinary-score-bug');
      await page.locator('.nrl-mo-controls [data-pause]').tap();
      await page.locator('.nrl-mo-sheet [data-skip]').tap();
      await page.locator('.nrl-mo-ft [data-back-to-club]').evaluate(n => n.click());
      await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock');
      await openNav(page, 'news');
      const result = page.getByText(/Derby (win over|loss to|draw with) Launceston Larrikins/).last();
      if (await result.count()) throw new Error('Geographic derby result posted to News');
      await shot('news-after');
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('Horizontal overflow');
      report.ok = true;
    } catch (e) {
      report.error = e.stack ?? String(e);
      await shot('failure').catch(() => {});
    } finally { await context.close(); }
    reports.push(report);
    log(`${report.ok ? 'ok ' : 'FAIL'} derby ${tag}${report.error ? `: ${report.error}` : ''}`);
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(reports, null, 2));
  return reports.filter(r => !r.ok).length;
}
