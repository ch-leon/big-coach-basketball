import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/** Exercise a real dismissed career. Only this fresh page loses its fourth discovery write. */
export async function checkDismissal(browser, base, exportPath) {
  const save = JSON.parse(await readFile(exportPath, 'utf8'));
  assert.ok(save.sacked && save.roguelite?.libraryEarned, 'Expected a dismissed club with earned cards');
  const ids = save.roguelite.opening.pack.map(card => card.cardId);
  assert.equal(new Set(ids).size, 8);
  const keys = ids.map(id => 'nrl-sim-roguelite-card:' + id);
  const context = await browser.newContext({ viewport: { width: 568, height: 320 }, hasTouch: true, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.status() >= 400 && response.url().startsWith(base)) errors.push(response.status() + ' ' + response.url());
    });
    await context.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.addInitScript(key => {
      if (localStorage.getItem(key) === '1') return;
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (this === localStorage && k === key) throw new DOMException('Storage full', 'QuotaExceededError');
        return original.call(this, k, v);
      };
      window.restoreCardWrites = () => { Storage.prototype.setItem = original; };
    }, keys[3]);

    const slot = () => page.evaluate(() => localStorage.getItem('nrl-sim-save-slot-1'));
    await page.goto(String(base));
    await page.locator('[data-nrl-back]').tap();
    const chooser = page.waitForEvent('filechooser');
    await page.locator('[data-nrl-import]').tap();
    await (await chooser).setFiles(exportPath);
    const resume = page.locator('[data-nrl-continue-1]');
    await resume.waitFor();
    const original = await slot();
    assert.equal(JSON.parse(original).clubName, save.clubName);
    await resume.tap();

    const dialog = page.getByRole('alertdialog');
    const toggle = dialog.locator('[data-sacked-library]');
    const retry = dialog.locator('[data-library-retry]');
    const newClub = dialog.getByRole('button', { name: /new club/i });
    const panel = dialog.locator('[data-sacked-panel]:visible');
    await toggle.waitFor();
    assert.ok(await newClub.evaluate(node => node === document.activeElement), 'New club should have initial focus');
    const dock = page.locator('[data-screen="events"]');
    await dock.waitFor({ state: 'attached' });
    assert.ok(await dock.evaluate(node => !!node.closest('[inert]')), 'The dock mounted behind dismissal must be inert');
    await dock.evaluate(node => node.focus());
    assert.ok(await newClub.evaluate(node => node === document.activeElement), 'The covered dock must not take focus');
    const bounds = await dock.boundingBox();
    assert.ok(bounds, 'Expected a dock control behind dismissal');
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.keyboard.press('Escape');
    await page.waitForURL(url => url.hash === '#nrl-back');
    await page.evaluate(() => new Promise(resolve => {
      window.addEventListener('hashchange', () => resolve(), { once: true });
      history.back();
    }));
    await page.waitForURL(url => url.hash === '#nrl-back');
    assert.equal(await dialog.isVisible(), true, 'Tap, Escape, and system Back must leave dismissal open');
    assert.ok((await slot()) === original, 'Covered input changed the dismissed career');
    // Office Settings is inaccessible after dismissal. Apply its Larger display scale without changing the save.
    await page.evaluate(async () => {
      document.documentElement.dataset.textSize = 'larger';
      document.documentElement.style.setProperty('--nrl-text-scale', '1.3');
      await document.fonts.ready;
    });

    async function checkControls(needsRetry) {
      assert.equal(await panel.evaluate(el => el.scrollTop), 0, 'Panel should open at the top');
      assert.equal(await retry.isVisible(), needsRetry);
      for (const control of [toggle, newClub]) {
        assert.ok(await control.evaluate(el => {
          const b = el.getBoundingClientRect();
          return b.height >= 44 && b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth
            && el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
        }), 'Dismissal action is covered or offscreen');
      }
      const stops = needsRetry ? [panel, retry, toggle, newClub] : [panel, toggle, newClub];
      for (const key of ['Tab', 'Shift+Tab']) {
        const seen = new Set();
        for (let i = 0; i < stops.length; i++) {
          await page.keyboard.press(key);
          const focused = await Promise.all(stops.map(el => el.evaluate(node => node === document.activeElement)));
          assert.ok(focused.includes(true), key + ' left the dismissal or reached a hidden control');
          seen.add(focused.indexOf(true));
        }
        assert.equal(seen.size, stops.length, key + ' skipped a dismissal control');
      }
    }

    async function checkCards(count) {
      const expected = ids.map((_, i) => i < count);
      assert.deepEqual(await page.evaluate(keys => keys.map(key => localStorage.getItem(key) === '1'), keys), expected);
      const rows = dialog.locator('[data-library-discovery]');
      assert.deepEqual(await rows.evaluateAll(list => list.map(el => el.dataset.libraryDiscovery)), ids);
      assert.deepEqual((await rows.allInnerTexts()).map(s => /·\s*Saved$/i.test(s)), expected);
      assert.ok((await slot()) === original, 'Library retry changed the career save');
    }

    assert.match(await toggle.innerText(), /3\/8/);
    await checkControls(false);
    await toggle.press('Enter');
    await retry.waitFor();
    await checkControls(true);
    await checkCards(3);
    await retry.tap();
    await dialog.getByText(/check device storage/i).waitFor();
    await checkCards(3);
    await page.evaluate(() => window.restoreCardWrites());
    await retry.tap();
    await retry.waitFor({ state: 'hidden' });
    await checkCards(8);
    await checkControls(false);
    await toggle.press('Enter');
    assert.match(await toggle.innerText(), /8\/8/);
    await checkControls(false);
    await newClub.focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-nrl-new-2]').tap();
    await page.locator('[data-nrl-next]').tap();
    assert.ok(await page.locator('[data-nrl-management]').isChecked(), 'New club should default to Management');
    assert.ok((await slot()) === original, 'New club changed the dismissed career');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
