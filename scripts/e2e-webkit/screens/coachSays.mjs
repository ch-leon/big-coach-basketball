// Standard League has no Coach says row or weekly summary modal, at phone landscape.
// Evidence goes to the existing screens CI artifact, never into git.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { advanceOnce, confirmStartingLeague, OUT_ROOT, BASE, IPHONE_UA, skipFromPill, setupStep, toGrounds } from '../common.mjs';

export async function runCoachSays(browser) {
  const out = join(OUT_ROOT, 'webkit', 'coach-says');
  mkdirSync(out, { recursive: true });
  const records = [];
  for (const [width, height] of [[667, 375], [844, 390]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, userAgent: IPHONE_UA });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const rec = { size: `${width}x${height}`, problems: [], lines: [] };
    page.on('pageerror', (e) => rec.problems.push(e.message));
    const shot = async (name) => {
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, `${rec.size}-${name}.png`) });
    };
    try {
      await page.goto(BASE);
      await setupStep(page);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      // Set up complete, fit starters and enough natural cover. All changes are
      // to this test game's in-memory state, exposed by the existing ?e2e hook.
      await page.evaluate(() => {
        const s = window.__nrlState();
        // Keep the generated nines lineup. Rewriting every player onto the nine
        // positions makes the career fail its own checks, and Play Week does nothing.
        s.squad.forEach((p) => { p.injuredWeeks = 0; p.suspendedWeeks = 0; });
        s.objectives = [];
        s.eventDeck.pending = [];
        s.settings.weekSummary = true;
        s.money = 200000;
        // These planted scenarios exercise rules 3/4 after their destinations open.
        s.unlocks.screens = ['finance', 'staff'];
      });
      {
        await page.evaluate(() => {
          const s = window.__nrlState();
          s.money = 1000;
          s.eventDeck.pending = [];
        });
        await toGrounds(page);
        if (await page.locator('.nrl-club-home-coach').count()) throw new Error('Coach row leaked into landscape HUD');
        if (await advanceOnce(page) !== 'match') throw new Error('the first week did not start a match');
        await skipFromPill(page);
        await page.waitForSelector('.nrl-mo-ft [data-back-to-club]', { timeout: 120000 });
        // Clear generated cards so the summary has one known line. Salaries no
        // longer leave the bank, so a $1,000 balance is not a short runway:
        // the week finishes in the black and the coach says so.
        await page.evaluate(() => {
          const s = window.__nrlState();
          s.eventDeck.pending = [];
          s.squad.forEach((p) => { p.injuredWeeks = 0; p.suspendedWeeks = 0; });
          s.money = 1000;
          s.objectives = [];
          // A 10-player start leaves empty bench spots, and that tip would outrank the money line this check pins.
          const on = new Set([...s.lineup.starters, ...s.lineup.bench].filter(Boolean));
          while (s.lineup.bench.length < 4) {
            const src = s.squad[s.lineup.bench.length % s.squad.length];
            const id = `coach-depth-${s.lineup.bench.length}`;
            s.squad.push({ ...structuredClone(src), id, name: `Depth ${s.lineup.bench.length}`, injuredWeeks: 0, suspendedWeeks: 0 });
            s.lineup.bench.push(id);
          }
        });
        await page.locator('.nrl-mo-ft [data-back-to-club]').tap();
        await page.waitForSelector('[data-week-start]');
        if (await page.locator('[data-week-summary]').count()) throw new Error('The old summary still opens in Standard League');
        await shot('week-start');
      }
    } catch (e) {
      rec.problems.push(e.message);
      await shot('failure').catch(() => {});
    } finally { await context.close(); }
    records.push(rec);
    console.log(`${rec.problems.length ? 'FAIL' : 'ok'} Coach says ${rec.size}: ${rec.problems.join('; ')}`);
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(records, null, 2));
  return records.reduce((n, r) => n + r.problems.length, 0);
}
