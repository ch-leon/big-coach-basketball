// #451 offline witness. Injects test messages at the real title/club entry in
// a disposable Vite browser. The normal app doesn't import the presenter.
// Run: CHROMIUM_PATH=/path/to/chrome node scripts/e2e-announcement.mjs
//   or node scripts/e2e-announcement.mjs --webkit
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { createServer } from 'vite';
import { toGrounds } from './e2e-webkit/common.mjs';
import { confirmStartingLeague, setupStep } from './e2e-webkit/newClub.mjs';

const useWebKit = process.argv.includes('--webkit');
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64');
const bulletin = {
  title: 'Club bulletin',
  body: 'A note for the club. <b>Text, not formatting.</b>',
  image: { src: '/promo/test-shield.png', alt: 'Test badge' },
  cta: { kind: 'link', label: 'Read the note', url: 'https://example.test/guide' },
};
const server = await createServer({ base: '/', server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = useWebKit ? await webkit.launch() : await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
  });

  async function install(page) {
    await page.evaluate(async () => {
      const { createAnnouncementPresenter, ANNOUNCEMENT_SEEN_KEY } = await import('/src/ui/announcement.ts');
      const { openGuideScreen } = await import('/src/ui/guide/guide.ts');
      const { applyTextSize } = await import('/src/ui/textSize.ts');
      applyTextSize('larger');
      window.calls = [];
      window.seenKey = ANNOUNCEMENT_SEEN_KEY;
      window.announcement = createAnnouncementPresenter({
        appBase: new URL('/', location.origin),
        surface: () => document.querySelector('.nrl-title') ? 'title'
          : window.__nrlGame?.scene.isActive('Grounds') ? 'between-matches' : 'unavailable',
        openAction: action => { window.calls.push(action); if (action === 'guide') openGuideScreen(); },
        openLink: url => { window.calls.push(url); },
      });
    });
  }

  async function open(width, height, touch = true) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: touch, isMobile: touch });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    const errors = [], outbound = [], imageRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) { outbound.push(url.origin); return route.abort(); }
      if (url.pathname === '/promo/test-shield.png') {
        imageRequests.push(url.pathname);
        return route.fulfill({ status: 200, contentType: 'image/png', body: image });
      }
      if (url.pathname === '/promo/missing.png') return route.fulfill({ status: 404 });
      return route.continue();
    });
    await page.goto(origin + '/?e2e');
    await page.locator('[data-nrl-clubname]').waitFor();
    assert.equal(await page.getByRole('dialog', { name: bulletin.title }).count(), 0, 'nothing shown at real startup');
    await install(page);
    return {
      page, imageRequests,
      finish: async () => {
        assert.deepEqual(errors, [], 'no uncaught browser errors');
        assert.deepEqual(outbound, [], 'no real outbound request');
        await ctx.close();
      },
    };
  }

  async function fit(locator) {
    assert.equal(await locator.isVisible(), true);
    const box = await locator.boundingBox(), vp = locator.page().viewportSize();
    assert.ok(box.width >= 43.99 && box.height >= 43.99, JSON.stringify(box));
    assert.ok(box.x >= -0.1 && box.y >= -0.1 && box.x + box.width <= vp.width + 0.1 && box.y + box.height <= vp.height + 0.1);
  }

  // The game blocks coarse-pointer portrait. A narrow desktop viewport still tests portrait layout.
  const portrait = await open(375, 667, false);
  const page = portrait.page;
  const opener = page.locator('.nrl-title button:visible').first();
  await opener.focus();
  assert.equal(await page.evaluate(msg => window.announcement.show(msg), bulletin), true);
  const dialog = page.getByRole('dialog', { name: bulletin.title });
  await dialog.waitFor();
  await page.waitForFunction(() => document.querySelector('.nrl-announcement img')?.naturalWidth > 0);
  assert.deepEqual(portrait.imageRequests, ['/promo/test-shield.png']);
  assert.equal(await dialog.locator('b').count(), 0);
  assert.equal(await dialog.locator('p').textContent(), bulletin.body);
  const close = dialog.getByRole('button', { name: 'Close announcement' });
  const cta = dialog.getByRole('button', { name: bulletin.cta.label });
  // Tab cycles through Close, scrollable message, then CTA.
  assert.equal(await close.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await dialog.locator('.nrl-announcement-details').evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await cta.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await close.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await cta.evaluate(el => el === document.activeElement), true);
  await fit(close);
  await fit(cta);
  await cta.click();
  await dialog.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => window.calls), [bulletin.cta.url]);
  assert.equal(await opener.evaluate(el => el === document.activeElement), true);
  assert.equal(await page.evaluate(msg => window.announcement.show({ ...msg, title: 'Second' }), bulletin), false);
  await page.reload();
  await page.locator('[data-nrl-clubname]').waitFor();
  await install(page);
  assert.equal(await page.evaluate(msg => window.announcement.show(msg), bulletin), false);
  assert.equal(await page.evaluate(() => sessionStorage.getItem(window.seenKey)), '1');
  await portrait.finish();
  console.log('✓ 375×667 larger text: title, art, literal copy, keyboard, link button, focus, one per session after reload');

  const landscape = await open(568, 320);
  const club = landscape.page;
  await setupStep(club, 1);
  await club.fill('[data-nrl-clubname]', 'Test Club');
  await setupStep(club, 2);
  await club.locator('[data-nrl-start]').tap();
  await club.locator('[data-nrl-league-selection]').waitFor();
  assert.equal(await club.evaluate(msg => window.announcement.show(msg), bulletin), false, 'never interrupts a league choice');
  await confirmStartingLeague(club);
  await club.locator('[data-expansion-work]').tap();
  if (await club.locator('.nrl-tutorial-skip').count()) await club.locator('.nrl-tutorial-skip').tap();
  await toGrounds(club);
  await club.waitForFunction(() => window.__nrlGame?.scene.isActive('Grounds') && !document.querySelector('.nrl-screen-region, .nrl-expansion'));
  await club.evaluate(async () => (await import('/src/ui/textSize.ts')).applyTextSize('larger'));
  const snapshot = () => club.evaluate(() => JSON.stringify({ state: window.__nrlState(), storage: { ...localStorage } }));
  const before = await snapshot();
  await club.evaluate(() => document.documentElement.style.setProperty('--nrl-safe-l', '42px'));
  const short = { ...bulletin, body: ('A detailed announcement for a small phone. '.repeat(23)).trim(),
    image: { src: '/promo/missing.png', alt: 'Missing art' },
    cta: { kind: 'action', action: 'guide', label: 'Open the guide' } };
  assert.equal(await club.evaluate(msg => window.announcement.show(msg), short), true);
  const clubDialog = club.getByRole('dialog', { name: short.title });
  await clubDialog.waitFor();
  await clubDialog.locator('img').waitFor({ state: 'detached' });
  const modalBox = await club.locator('.nrl-announcement-modal').boundingBox();
  assert.ok(modalBox.x >= 54 && modalBox.x + modalBox.width <= 556, 'card within asymmetric safe area');
  assert.equal(await clubDialog.locator('.nrl-announcement-details').evaluate(el => el.scrollHeight > el.clientHeight), true);
  await fit(clubDialog.getByRole('button', { name: 'Close announcement' }));
  const guide = clubDialog.getByRole('button', { name: short.cta.label });
  await fit(guide);
  await guide.tap();
  await club.locator('[data-guide]').waitFor();
  assert.deepEqual(await club.evaluate(() => window.calls), ['guide']);
  assert.equal(await snapshot(), before, 'show and dispatch do not change the installed state or RNG');
  await landscape.finish();
  console.log('✓ 568×320 larger text: actual club route, no interruption, long-copy scroll, safe area, failed art, 44px buttons, real Guide screen, same state and local saves');

  const rotation = await open(375, 667);
  const rotated = rotation.page;
  const rotate = rotated.getByRole('alertdialog', { name: 'Turn your phone sideways' });
  await rotate.waitFor();
  assert.equal(await rotated.evaluate(msg => window.announcement.show(msg), bulletin), false);
  assert.equal(await rotated.evaluate(() => sessionStorage.getItem(window.seenKey)), null);
  await rotated.setViewportSize({ width: 667, height: 375 });
  await rotate.waitFor({ state: 'hidden' });
  await rotated.waitForFunction(() => !matchMedia('(orientation: portrait) and (pointer: coarse)').matches
    && !document.documentElement.classList.contains('nrl-rotate-on'));
  assert.equal(await rotated.evaluate(msg => window.announcement.show(msg), bulletin), true);
  await rotated.setViewportSize({ width: 375, height: 667 });
  await rotate.waitFor();
  await rotated.getByRole('dialog', { name: bulletin.title }).waitFor({ state: 'detached' });
  assert.deepEqual(await rotated.evaluate(() => window.calls), []);
  await rotation.finish();
  console.log('✓ coarse pointer: preserves the portrait gate, no seen mark until shown, rotate dismisses without dispatch');

  const escape = await open(667, 375);
  const test = escape.page;
  const titleButton = test.locator('.nrl-title button:visible').first();
  await titleButton.focus();
  assert.equal(await test.evaluate(msg => window.announcement.show({ ...msg, image: undefined }), bulletin), true);
  await test.keyboard.press('Escape');
  await test.getByRole('dialog', { name: bulletin.title }).waitFor({ state: 'detached' });
  assert.equal(await titleButton.evaluate(el => el === document.activeElement && !el.closest('[inert]')), true);
  assert.deepEqual(await test.evaluate(() => window.calls), []);
  await escape.finish();
  console.log('✓ 667×375: Escape dismisses without dispatch and releases title focus');
} finally {
  await browser?.close();
  await server.close();
}
