import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, reachProblems, setupStep } from '../common.mjs';

/**
 * At 667×375 and 844×390 a fresh match starts at 1× and the pitch is clear between the controls.
 * In a match, ❚❚ → Settings (text size Large)
 * → ✕ comes back to the pause sheet with the clock where it stopped, the sheet laid
 * out afresh and its buttons tappable. Resume plays on (#421).
 */
export async function runPauseSettings(browser) {
  let failed = 0;
  for (const [W, H] of [[667, 375], [844, 390]]) {
    const OUT = join(OUT_ROOT, 'webkit', `pause-settings-${W}x${H}`);
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(OUT, { recursive: true });
    const ctx = await browser.newContext({
      viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
    });
    await ctx.addInitScript(closeWeekSummary);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    const clock = () => page.locator('.nrl-mo-clock').textContent();
    let n = 0;
    const step = async (name, fn) => {
      const file = `${String(++n).padStart(2, '0')}-${name}.png`;
      let problems;
      try {
        problems = (await fn()) ?? [];
      } catch (err) {
        problems = [`threw: ${err.message.split('\n')[0]}`];
      }
      await page.screenshot({ path: join(OUT, file) }).catch(() => {});
      log(`${problems.length ? 'FAIL' : 'ok '} pause-settings ${W}x${H} ${file}${problems.length ? ` — ${problems.join('; ')}` : ''}`);
      failed += problems.length ? 1 : 0;
    };
    await step('kick-off', async () => {
      await page.goto(BASE);
      await setupStep(page);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      await page.evaluate(() => {
        window.__nrlState().settings.playbackSpeed = 8;
        localStorage.setItem('hoops-sim.logMode', 'full');
      });
      await page.locator('.nrl-dock [data-hud="advance"]').tap();
      for (let i = 0; i < 2; i++) {
        const ask = page.locator('[data-confirm-advance], [data-ask-proceed]');
        if (await ask.count()) await ask.first().tap();
      }
      await page.waitForSelector('.nrl-mo-controls', { timeout: 20000 });
      const speed = await page.locator('.nrl-mo-speed').getAttribute('data-speed');
      const chosen = await page.evaluate(() => window.__nrlGame.scene.getScene('Match').playback.getSpeed());
      const start = await clock();
      await page.waitForFunction((t) => document.querySelector('.nrl-mo-clock')?.textContent !== t, start, { timeout: 20000 });
      return speed === '1' && chosen === 1 ? [] : [`kick-off speed ${speed}× in the controls and ${chosen}× in playback`];
    });
    await step('back-pauses-and-resumes', async () => {
      await page.evaluate(() => history.back());
      await page.waitForSelector('.nrl-mo-sheet [data-settings]');
      await page.evaluate(() => history.back());
      await page.waitForSelector('.nrl-mo-sheet', { state: 'detached' });
      await page.waitForSelector('.nrl-mo-controls');
    });
    let held = '';
    await step('settings-closed', async () => {
      await page.locator('.nrl-mo-pause').tap();
      await page.waitForSelector('.nrl-mo-sheet [data-settings]');
      held = await clock();
      await page.locator('.nrl-mo-sheet [data-settings]').tap();
      await page.waitForSelector('.nrl-settings-modal');
      await page.locator('.nrl-settings-seg [data-seg="large"]').tap();
      await page.locator('.nrl-modal .nrl-screen-x').first().tap();
      await page.waitForSelector('.nrl-mo-sheet [data-settings]');
      await page.waitForTimeout(1500);
      const after = await clock();
      return [
        ...(after === held ? [] : [`the clock ran under Settings: ${held} → ${after}`]),
        ...(await reachProblems(page, '.nrl-mo-sheet-card', ['.nrl-mo-sheet .nrl-btn-primary', '.nrl-mo-sheet [data-settings]', '.nrl-mo-sheet [data-save-exit]'])),
      ];
    });
    await step('resumed', async () => {
      await page.locator('.nrl-mo-sheet .nrl-btn-primary').tap();
      await page.waitForFunction((t) => document.querySelector('.nrl-mo-clock')?.textContent !== t, held, { timeout: 10000 });
      return (await page.locator('.nrl-mo-sheet').count()) ? ['the pause sheet stayed up after Resume'] : [];
    });
    await step('open-pitch', async () => {
      return page.evaluate(() => {
        const row = document.querySelector('.nrl-mo-bar');
        const board = row.getBoundingClientRect();
        const pitch = document.querySelector('#game-root canvas');
        const coach = row.querySelector('[data-coach]').getBoundingClientRect();
        const playback = row.querySelector('.nrl-mo-playback').getBoundingClientRect();
        const problems = [];
        if (row.querySelector('.nrl-mo-strip') || document.querySelector('.nrl-mo-full')) problems.push('a commentary panel is still mounted');
        if (coach.right >= innerWidth / 2 || playback.left <= innerWidth / 2) problems.push('the controls reach the middle of the pitch');
        if (!pitch || document.elementFromPoint(innerWidth / 2, (board.top + board.bottom) / 2) !== pitch) problems.push('the bottom row intercepts the pitch');
        return problems;
      });
    });
    for (const e of errors) log(`  error: ${e}`);
    failed += errors.length;
    await ctx.close();
  }
  return failed;
}
