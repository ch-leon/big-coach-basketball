// #1104: the real Sponsors sheet, with a scrollable catalogue and a pinned action.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, confirmStartingLeague, log, pictureProblems, reachProblems, setupStep } from '../common.mjs';

const SCREEN = '[data-sponsors-screen]';
const LIST = '[data-sponsors-list]';
const SIT = '[data-sponsors-sit]';

export async function runSponsorCards(browser) {
  const out = join(OUT_ROOT, 'webkit', 'sponsor-cards');
  mkdirSync(out, { recursive: true });
  // Use a fine pointer so the app's existing touch-only landscape guard leaves
  // the sheet exposed at portrait widths. runSponsors exercises landscape taps.
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  let failures = 0;
  try {
    await page.goto(BASE);
    await setupStep(page, 1);
    await page.locator('[data-nrl-clubname]').fill('Sign Club');
    await setupStep(page, 2);
    await page.locator('[data-nrl-start]').click();
    await confirmStartingLeague(page, selector => page.locator(selector).click());
    await page.locator('[data-expansion-work]').click();
    await page.locator('.nrl-tutorial-skip').click();

    await page.evaluate(() => {
      const state = window.__nrlState();
      state.facilities.push({ id: 'e2e-sponsor-board', defId: 'sponsorBoard', level: 1, x: 0, y: 14 });
      state.clubLoop.snags = 34;
      state.clubLoop.sponsors.signed = ['dazzasUtes'];
      state.clubLoop.sponsors.renewed = { dazzasUtes: state.season };
      state.clubLoop.supporters.reached = ['regulars'];
    });
    // The skipped tutorial's first step left CLUB's tiles up (#1377): open them only if they're down.
    if (!(await page.locator('.nrl-nav-sheet:not([hidden])').count())) await page.locator('.nrl-nav [data-nav-more]').click();
    await page.locator('.nrl-nav-sheet [data-screen="sponsors"]').click();
    const screen = page.locator(SCREEN);
    const cards = screen.locator(LIST).locator('[data-sponsor]');
    const dimSim = screen.locator('[data-sponsor="wanderingDimSim"]');
    await dimSim.click();

    for (const [width, height, size, scale, shot] of [
      [844, 390, 'normal', 1, 'landscape.png'],
      [667, 375, 'large', 1.15],
      [667, 375, 'larger', 1.3, 'larger.png'],
      [390, 844, 'normal', 1, 'portrait.png'],
      [375, 667, 'larger', 1.3],
    ]) {
      const tag = `${width}×${height} ${size}`;
      await page.setViewportSize({ width, height });
      await page.evaluate(([size, scale]) => {
        document.documentElement.setAttribute('data-text-size', size);
        document.documentElement.style.setProperty('--nrl-text-scale', scale);
      }, [size, scale]);
      await screen.locator(LIST).evaluate(list => { list.scrollTop = 0; });
      await page.evaluate(async () => { await document.fonts.ready; });
      if (shot) await page.screenshot({ path: join(out, shot) });

      const problems = await reachProblems(page, SCREEN, [`${SCREEN} ${SIT}`]);
      problems.push(...await pictureProblems(page, SCREEN));
      const count = await cards.count();
      if (count !== 8) problems.push(`expected eight cards, found ${count}`);
      const sit = screen.locator(SIT);
      const target = await sit.boundingBox();
      if (!target || target.width < 44 || target.height < 44) problems.push('Sit down is smaller than 44×44');
      for (const card of await cards.all()) {
        await card.evaluate(node => node.scrollIntoView({ block: 'center' }));
        const problem = await card.evaluate((node, selector) => {
          const list = node.closest(selector);
          const card = node.getBoundingClientRect();
          const shelf = list.getBoundingClientRect();
          const overlap = Math.min(shelf.bottom, card.bottom) - Math.max(shelf.top, card.top);
          if (overlap < 44) return `${node.dataset.sponsor} has only ${overlap}px reachable`;
          if (list.scrollWidth > list.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth) return 'horizontal overflow';
          const title = node.querySelector('.nrl-cardpart-title');
          const range = document.createRange();
          range.selectNodeContents(title);
          const lines = new Set([...range.getClientRects()].map(rect => Math.round(rect.top)));
          if (lines.size > 2) return `${node.dataset.sponsor} title needs more than two lines`;
        }, LIST);
        if (problem) problems.push(problem);
      }
      const last = cards.last();
      await last.press('Enter');
      const selected = screen.locator('[data-sponsor="bigRegs"]');
      if ((await selected.getAttribute('aria-pressed')) !== 'true'
        || !(await selected.evaluate(card => document.activeElement === card))
        || !(await screen.locator(SIT).isDisabled())
        || !/Opens at 3,000 supporters/.test(await screen.locator('[data-sponsors-status]').textContent())) {
        problems.push('the last card cannot be selected by keyboard with its reason visible');
      }
      await dimSim.click();
      failures += problems.length;
      log(problems.length ? `FAIL sponsor cards ${tag}: ${problems.join('; ')}` : `ok sponsor cards ${tag}`);
    }
  } catch (error) {
    failures++;
    log(`FAIL sponsor cards: ${error.stack ?? error}`);
  } finally {
    await page.close();
  }
  return failures;
}
