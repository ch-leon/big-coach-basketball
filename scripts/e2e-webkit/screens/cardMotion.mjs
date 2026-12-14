import { checkCardMotionFit } from './cardMotionFit.mjs';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, confirmStartingLeague, setupStep } from '../common.mjs';

const pick = '[data-card-pick]';
const layer = '.nrl-card-motion-layer';

async function start(browser, viewport, reducedMotion) {
  const context = await browser.newContext({ viewport, reducedMotion, isMobile: true, hasTouch: true,
    userAgent: IPHONE_UA, deviceScaleFactor: 2 });
  await context.addInitScript(() => {
    localStorage.setItem('nrl-sim-labs', JSON.stringify({ visible: true, on: { 'card-week': true }, hintsSeen: [] }));
    localStorage.setItem('nrlsim.iosInstallHintShown', '1');
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.clock.setFixedTime(new Date(573 * 4294967296 + 7));
  await page.goto(BASE);
  await setupStep(page);
  await page.locator('[data-nrl-card-week]').check();
  await page.locator('[data-nrl-start]').tap();
  await confirmStartingLeague(page);
  await page.locator('[data-expansion-work]').tap();
  await page.locator('.nrl-tutorial-skip').tap();
  return { context, page };
}

async function pauseMotion(page, name, time = 0) {
  return page.evaluate(({ name, time }) => {
    const animation = document.getAnimations().find(animation => animation.id === name);
    if (!animation) return null;
    animation.pause();
    animation.currentTime = time;
    return { timing: animation.effect.getTiming(), frames: animation.effect.getKeyframes() };
  }, { name, time });
}

export async function runCardMotion(browser) {
  const out = join(OUT_ROOT, 'webkit', 'card-motion');
  mkdirSync(out, { recursive: true });
  for (const [width, height, size, scale, preference] of [
    [667, 375, 'larger', 1.3, 'no-preference'],
    [844, 390, 'large', 1.15, 'reduce'],
  ]) {
    const reduced = preference === 'reduce';
    const { context, page } = await start(browser, { width, height }, preference);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      const initial = await page.evaluate(({ size, scale, width }) => {
        const root = document.documentElement;
        root.dataset.textSize = size;
        root.style.setProperty('--nrl-text-scale', String(scale));
        root.style.setProperty('--nrl-safe-l', width === 844 ? '47px' : '0px');
        root.style.setProperty('--nrl-safe-r', width === 844 ? '47px' : '0px');
        const state = window.__nrlState();
        const player = state.lineup.starters[0];
        state.cardWeek.weeklyFatigue = { [player]: 72 };
        const error = window.__nrlShowCardWeek('fatigueWipe');
        for (const animation of document.getAnimations()) {
          if (!/^card-(deal|turn|reveal|gold|staff)/.test(animation.id)) continue;
          animation.pause();
          animation.currentTime = 160;
        }
        return { player, error, hand: state.cardWeek.hand.length };
      }, { size, scale, width });
      assert.equal(initial.error, null);
      const deal = await pauseMotion(page, 'card-deal', 160);
      assert.ok(deal);
      assert.equal(deal.timing.duration, reduced ? 180 : 320);
      assert.ok(deal.frames.every(frame => 'opacity' in frame));
      assert.equal(deal.frames.some(frame => 'transform' in frame), !reduced);
      assert.equal(await page.locator(pick).evaluate(screen => {
        const scroll = screen.querySelector('.nrl-pick-scroll');
        return scroll.scrollWidth <= scroll.clientWidth + 1;
      }), true);
      if (!reduced) await page.screenshot({ path: join(out, `${width}x${height}-larger-deal.png`) });

      const card = page.locator(`${pick} [data-card-id="fatigueWipe"]`);
      await card.tap();
      assert.equal(await card.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator(`${layer}.nrl-card-motion-reveal`).count(), 0);
      assert.equal(await card.evaluate(node => getComputedStyle(node).opacity), '1');
      await page.getByRole('button', { name: 'Play Fatigue wipe now' }).tap();

      const target = page.locator(`[data-card-target="${initial.player}"]`);
      await target.tap();
      const selected = await target.boundingBox();
      assert.ok(selected?.height >= 44);
      const play = page.locator('[data-card-confirm]');
      assert.ok(await play.isEnabled());
      if (!reduced) await page.screenshot({ path: join(out, `${width}x${height}-larger-target.png`) });
      const result = await play.evaluate(button => {
        button.click();
        const animation = document.getAnimations().find(animation => animation.id === 'card-onto-player');
        animation?.pause();
        return { active: !!animation, frames: animation?.effect.getKeyframes(),
          fatigue: Object.values(window.__nrlState().cardWeek.weeklyFatigue) };
      });
      assert.deepEqual(result.fatigue.filter(Boolean), []);
      assert.equal(result.active, true);
      assert.equal(result.frames.some(frame => 'transform' in frame), !reduced);
      assert.equal(await play.count(), 0);
      assert.equal(await page.evaluate(() => window.__nrlState().cardWeek.hand.length), initial.hand);
      if (!reduced) await checkCardMotionFit(page, out);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  console.log('ok Card Week motion takes taps mid-deal and reduces travel to opacity');
  return 0;
}
