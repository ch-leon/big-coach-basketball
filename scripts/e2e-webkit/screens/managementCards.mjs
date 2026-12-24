import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, log, openNav, pictureProblems, reachProblems } from '../common.mjs';

const SAVE = readFileSync(new URL('../../../tests/fixtures/saves/league-career/v32-au-week-6.json', import.meta.url), 'utf8');

const CASES = [
  [844, 390, 'normal', 1, 'landscape'],
  [667, 375, 'large', 1.15],
  [667, 375, 'larger', 1.3, 'larger'],
];

async function checkLayout(page, screen, scroll, actions) {
  assert.deepEqual(await reachProblems(page, screen, actions), []);
  const issues = await page.locator(screen).evaluate((sheet, { scroll, actions }) => {
    const body = sheet.querySelector(scroll);
    const problems = [];
    if (document.documentElement.scrollWidth > innerWidth || body.scrollWidth > body.clientWidth + 1) {
      problems.push('horizontal scrolling');
    }
    for (const card of sheet.querySelectorAll('.nrl-cardpart')) {
      const content = card.querySelector('.nrl-cardpart-inner');
      if (content.scrollWidth > content.clientWidth + 1 || content.scrollHeight > content.clientHeight + 1) {
        problems.push(`clipped content in ${card.getAttribute('aria-label')}`);
      }
    }
    for (const action of [...actions.map(sel => document.querySelector(sel)), ...sheet.querySelectorAll('.nrl-cardpart')]) {
      const { width, height } = action.getBoundingClientRect();
      if (Math.min(width, height) < 44) problems.push(`small tap target: ${action.textContent}`);
    }
    return problems;
  }, { scroll, actions });
  assert.deepEqual(issues, []);
}

export async function runManagementCards(browser) {
  const out = join(OUT_ROOT, 'webkit', 'management-cards');
  mkdirSync(out, { recursive: true });
  let failures = 0;
  for (const [width, height, size, scale, capture] of CASES) {
    const tag = `${width}x${height} ${size}`;
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
      userAgent: IPHONE_UA, serviceWorkers: 'block', reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const shot = name => capture && page.screenshot({ path: join(out, `${name}-${capture}.png`) });
    try {
      const save = JSON.parse(SAVE);
      save.settings.textSize = size;
      save.settings.tutorialDone = true;
      save.settings.hintsSeen = [...(save.settings.hintsSeen ?? []), 'expansion-intro'];
      await context.addInitScript(raw => {
        localStorage.setItem('hoops-sim-save-slot-1', raw);
        localStorage.setItem('hoops-sim.iosInstallHintShown', '1');
      }, JSON.stringify(save));
      await page.goto(BASE);
      await page.locator('[data-nrl-continue-1]').tap();
      await page.locator('.nrl-nav [data-nav-more]').waitFor();
      await page.evaluate(({ width, height }) => {
        const state = window.__nrlState();
        state.facilities.push(
          { id: 'cards-paddock', defId: 'trainingPaddock', level: 1, x: 0, y: 0 },
          { id: 'cards-board', defId: 'sponsorBoard', level: 1, x: 5, y: 0 },
        );
        Object.assign(state.clubLoop, { electrolytes: 22, smarts: 14 });
        state.clubLoop.sponsors.signed.push('dazzasUtes');
        state.clubLoop.sponsors.renewed.dazzasUtes = state.season;
        window.__nrlGrantGear('nogginBucket');
        window.__nrlGrantGear('strappingTape');
        const style = document.documentElement.style;
        if (width > height && width === 844) {
          style.setProperty('--nrl-safe-l', '47px');
          style.setProperty('--nrl-safe-r', '47px');
          style.setProperty('--nrl-safe-b', '21px');
        }
      }, { width, height });
      const textScale = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--nrl-text-scale'));
      assert.equal(Number(textScale || 1), scale);

      await page.setViewportSize({ width, height });
      await openNav(page, 'drills'); // TRAINING ▸ Drills (#1377)

      const drills = '[data-drills-screen]';
      const drill = page.locator('[data-drill="chaseTheUte"]');
      assert.equal(await drill.getAttribute('data-family'), 'Matchday');
      assert.equal(await page.locator('[data-drill]').count(), 7);
      assert.deepEqual(await pictureProblems(page, drills), []);
      assert.equal(await drill.locator('s').textContent(), '8');
      assert.equal(await page.locator('[data-drill="hotPotato"] [data-price-form="short"] [data-currency]').count(), 2);
      await page.locator('[data-drill="milkCrateMaxOut"]').tap({ force: true });
      assert.match(await page.locator('[data-drills-status]').textContent(), /build a Weights Room/);
      assert.equal(await page.locator('[data-drills-run]').isDisabled(), true);
      await drill.tap();
      await page.locator('.nrl-drills-body').evaluate(body => { body.scrollTop = 0; });
      await shot('drills');
      await page.locator('[data-drill-player]:not([data-drill-block])').first().tap();
      assert.match(await page.locator('[data-drill-player][aria-checked="true"] [data-drill-change]').textContent(), /\d+\.\d → \d+\.\d/);
      await checkLayout(page, drills, '.nrl-drills-body', [`${drills} [data-drills-run]`, `${drills} [data-drills-clear]`]);
      await shot('drills-players');
      await page.evaluate(() => window.__nrlNotify({ text: 'The club bank has been updated.', kind: 'success', ms: 6000 }));
      const toast = page.locator('.nrl-toast').filter({ hasText: 'The club bank has been updated.' });
      await toast.waitFor();
      assert.deepEqual(await reachProblems(page, drills, [`${drills} [data-drills-run]`, `${drills} [data-drills-clear]`]), []);
      await toast.tap();
      await page.locator('[data-drills-run]').tap();
      const result = page.locator('[data-drills-applied]');
      await result.waitFor();
      assert.equal(await result.locator('[data-drill-applied]').count(), 1);
      await result.locator('[data-drills-done]').tap();

      await openNav(page, 'kitbag'); // TRAINING ▸ Kit bag, its segment beside Drills (#1377)
      const kit = '[data-kit-bag]';
      const tape = page.locator('[data-kit-item="strappingTape"]');
      const locked = page.locator('[data-kit-item="quietMouthguard"]');
      const give = page.locator(kit).getByRole('button', { name: 'Give to a player' });
      assert.equal(await page.locator('[data-kit-item="goldLaces"]').getAttribute('data-state'), 'locked');
      assert.equal(await tape.getAttribute('data-family'), 'Squad');
      assert.equal(await locked.getAttribute('data-state'), 'locked');
      await locked.tap({ force: true });
      assert.equal(await give.isDisabled(), true);
      assert.match(await page.locator('#nrl-kit-why').textContent(), /Win Big Mick/);
      await page.locator('[data-kit-item="nogginBucket"]').tap();
      await page.locator('.nrl-kit-bag-body').evaluate(body => { body.scrollTop = 0; });
      await checkLayout(page, kit, '.nrl-kit-bag-body', [`${kit} .nrl-kit-bar .nrl-btn-primary`]);
      await shot('kit-bag');
      await give.tap();
      const recipient = page.locator('[data-kit-player]:focus');
      assert.equal(await recipient.count(), 1);
      await recipient.tap();
      await page.locator('.nrl-kit-dialog').getByRole('button', { name: 'Confirm' }).tap();
      assert.match(await page.locator('[data-kit-item="nogginBucket"] [data-kit-wearer]').textContent(), /Still wearing in/);
      log(`ok  management cards ${tag}`);
    } catch (error) {
      log(`FAIL management cards ${tag}: ${error.stack ?? error}`);
      await page.screenshot({ path: join(out, `failure-${width}x${height}-${size}.png`) }).catch(() => {});
      failures++;
    } finally {
      await context.close();
    }
  }
  return failures;
}
