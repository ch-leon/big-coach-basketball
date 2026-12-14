import assert from 'node:assert/strict';
import { join } from 'node:path';
import { advanceOnce, openNav } from '../common.mjs';

export async function checkCardMotionFit(page, out) {
  async function capture(locator, name) {
    const box = await locator.boundingBox();
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 668 && box.y + box.height <= 376,
      `${name} at 667×375: ${JSON.stringify(box)}`);
    assert.ok(await locator.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    await page.screenshot({ path: join(out, `667x375-larger-${name}.png`) });
  }

  // Finish the paused Fatigue wipe before capturing the next play.
  await page.evaluate(() => document.getAnimations().find(a => a.id === 'card-onto-player')?.finish());
  assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('booster:speed')), null);
  await page.locator('[data-card-id="booster:speed"]').tap();
  await page.getByRole('button', { name: 'Play Speed booster now' }).tap();
  const target = page.locator('[data-card-target]').first();
  const id = await target.getAttribute('data-card-target');
  const effect = await target.locator('.nrl-card-target-level').textContent();
  await target.tap();
  await page.locator('[data-card-confirm]').evaluate(button => {
    button.click();
    for (const animation of document.getAnimations()) {
      if (animation.id === 'card-effect-tag') {
        animation.pause();
        const { delay, duration } = animation.effect.getTiming();
        animation.currentTime = delay + duration / 2;
      }
    }
  });
  const tag = page.locator('.nrl-card-motion-stamp').filter({ hasText: effect });
  assert.equal(await tag.textContent(), effect);
  await capture(tag, 'review-booster');
  await page.evaluate(() => document.getAnimations().find(a => a.id === 'card-effect-tag').finish());
  const close = page.locator('[data-card-pick] .nrl-screen-x');
  if (await close.count()) await close.tap();
  await openNav(page, 'lineup');
  const label = page.locator(`[data-lineup-booster="${id}"]`);
  await page.locator('.nrl-toast').first().waitFor({ state: 'hidden' });
  await label.scrollIntoViewIfNeeded();
  assert.equal(await label.textContent(), effect);
  assert.equal(await label.evaluate(node => getComputedStyle(node, '::before').content), 'none');
  assert.ok(await label.evaluate(node => {
    const card = node.closest('.nrl-pcard');
    const dot = card.querySelector('.nrl-pcard-fit');
    return card.offsetHeight >= 44 && card.offsetWidth >= 44 &&
      (!dot || node.getBoundingClientRect().bottom <= dot.getBoundingClientRect().top);
  }));
  await capture(label, 'lineup-booster');

  await openNav(page, 'club');
  await page.evaluate(() => {
    const state = window.__nrlState();
    // Fill the Australian squad to capacity, with a long forwards lane.
    const prop = structuredClone(state.squad.find(p => p.position === 'prop'));
    delete prop.catalogueId;
    prop.deal.salary = 1; // Synthetic reserves must fit under the opening salary cap.
    while (state.squad.length < 30) {
      const index = state.squad.length;
      state.squad.push({ ...structuredClone(prop), id: `reserve-${index}`, name: `Reserve ${index}` });
    }
    state.cardWeek.weeklyFatigue = Object.fromEntries(state.squad.map(p => [p.id, 80]));
    const observer = new MutationObserver(() => {
      const receipt = document.getAnimations().find(a => a.id === 'card-fatigue-receipt');
      if (receipt) {
        receipt.pause();
        receipt.currentTime = 0;
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await advanceOnce(page);
  const panel = page.locator('.nrl-card-motion-fatigue');
  assert.match(await panel.textContent(), /Weekly recovery.*\+\d+ more/);
  await capture(panel, 'weekly-recovery');
}
