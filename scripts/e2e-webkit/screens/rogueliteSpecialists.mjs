import assert from 'node:assert/strict';
import { join } from 'node:path';
import { BASE, IPHONE_UA, confirmStartingLeague, setupStep, toGrounds } from '../common.mjs';

const specialists = [
  'link-man', 'gatekeeper', 'impact-prop', 'apprentice', 'dummy-half-sniper', 'pocket-picker', 'wide-forward',
  'sweeper', 'support-runner', 'corner-post', 'ball-hawk', 'left-boot', 'footwork-kid',
  'flying-winger', 'human-wrecking-ball', 'old-general', 'wonderkid', 'utility',
].map(key => 'specialist:' + key);

async function phone(page, width, height, scale) {
  await page.setViewportSize({ width, height });
  await page.evaluate(scale => {
    document.documentElement.dataset.textSize = scale > 1 ? 'larger' : 'normal';
    document.documentElement.style.setProperty('--nrl-text-scale', String(scale));
  }, scale);
}

async function checkFace(page, card, face) {
  const text = await face.textContent();
  assert.ok(text.includes(card.player.name), card.cardId);
  assert.ok(text.includes('$' + card.salary.toLocaleString('en-US') + ' a year'), card.cardId);
  assert.match(text, /Weak spot · /);
  assert.match(text, /Your best |Nobody plays there now/);
  const overflow = await page.locator('.nrl-opening-scroll').evaluate(pane =>
    pane.scrollWidth > pane.clientWidth + 1 || [...pane.querySelectorAll('.nrl-cardpart-facts, .nrl-opening-pack-facts')]
      .some(el => el.scrollWidth > el.clientWidth + 1));
  assert.equal(overflow, false, card.cardId);
}

async function signAndReload(page, card, out) {
  await page.locator('[data-opening-confirm]').tap();
  await phone(page, 844, 390, 1);
  await confirmStartingLeague(page);
  await page.locator('[data-expansion-work]').tap();
  await page.locator('.nrl-tutorial-skip').tap();
  await toGrounds(page);
  await page.locator('[data-tray-in-play]').tap();
  await phone(page, 375, 667, 1.3);
  await page.locator(`[data-opening-card="${card.cardId}"]`).tap();
  await page.locator('[data-opening-play]').tap();
  const review = page.locator('[data-card-signing]');
  const copy = await review.textContent();
  assert.match(copy, /Weak spot · .*Card fee.*Cash.*Wage on the cap.*Contract.*Lineup/s);
  assert.ok(copy.includes(card.player.name));
  for (const [width, height] of [[667, 375], [375, 667]]) {
    await phone(page, width, height, 1.3);
    const scroll = page.locator('.nrl-card-review-content');
    assert.ok(await scroll.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.clientHeight >= 86));
    const confirm = page.locator('[data-card-confirm]');
    assert.ok(await confirm.evaluate(el => {
      const b = el.getBoundingClientRect();
      return b.width >= 44 && b.height >= 44 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1;
    }));
    await page.screenshot({ path: join(out, `specialist-signing-${width}.png`), animations: 'disabled' });
  }
  await page.locator('[data-card-confirm]').tap();
  const key = card.player.catalogueId;
  const signed = () => page.evaluate(key => window.__nrlState().squad.filter(p => p.catalogueId === key), key);
  const [player] = await signed();
  assert.equal(player?.deal?.salary, card.salary);
  assert.deepEqual(player?.traits, card.player.traits);
  await phone(page, 844, 390, 1);
  await page.reload();
  await page.locator('[data-nrl-continue-1]').tap();
  await page.waitForFunction(() => !!window.__nrlState?.()?.roguelite?.opening?.confirmed);
  assert.deepEqual(await signed(), [player]);
}

// Two different standout positions cover every draw without weakening the
// club's incumbent. Banked players may land in the pack or in the library.
export async function checkRogueliteSpecialists(browser, out) {
  const unseen = new Set(specialists);
  let signed = false;
  for (const seed of [7, 30, 60, 574]) {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 }, deviceScaleFactor: 2,
      reducedMotion: 'reduce', hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
    });
    try {
      await context.addInitScript(ids => {
        localStorage.setItem('nrl-sim-labs', JSON.stringify({ visible: true, on: { 'card-week': true }, hintsSeen: [] }));
        localStorage.setItem('nrlsim.iosInstallHintShown', '1');
        for (const id of ids) localStorage.setItem('nrl-sim-roguelite-card:' + id, '1');
      }, specialists);
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.clock.setFixedTime(new Date(573 * 4294967296 + seed));
      await page.goto(BASE);
      await setupStep(page);
      await page.locator('[data-nrl-roguelite]').check();
      await page.locator('[data-nrl-start]').tap();
      const screen = page.locator('[data-roguelite-opening]');
      await screen.getByRole('button', { name: 'Skip', exact: true }).tap();
      const { pack, library } = await page.evaluate(() => window.__nrlState().roguelite.opening);
      await phone(page, 375, 667, 1.3);
      for (const card of pack.filter(c => unseen.has(c.cardId))) {
        await checkFace(page, card, screen.locator(`[data-opening-pack-card="${card.cardId}"]`));
        unseen.delete(card.cardId);
      }
      await screen.locator('[data-opening-library]').tap();
      const preview = screen.locator('.nrl-opening-preview');
      let chosen;
      for (const card of library.filter(c => unseen.has(c.cardId))) {
        await screen.locator(`[data-opening-library-select="${card.cardId}"]`).tap();
        await checkFace(page, card, preview);
        assert.match(await preview.textContent(), /(?:Common|Rare|Gold) fee · \$/);
        chosen = card;
        unseen.delete(card.cardId);
      }
      if (!signed && chosen) {
        await preview.scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(out, 'specialist-library.png'), animations: 'disabled' });
        await screen.locator('[data-opening-library-card]').tap();
        await signAndReload(page, chosen, out);
        signed = true;
      }
      assert.deepEqual(errors, []);
      if (!unseen.size && signed) break;
    } finally { await context.close(); }
  }
  assert.deepEqual([...unseen], []);
  assert.ok(signed);
  console.log(`ok ${specialists.length} specialist previews and signing in portrait, then reload`);
}
