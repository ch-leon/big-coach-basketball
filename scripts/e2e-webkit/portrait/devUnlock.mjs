import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { OUT_ROOT, BASE, IPHONE_UA, log } from '../common.mjs';

const UNLOCK_KEY = 'hoops-sim-dev-settings-unlocked';
const LOGO = '.nrl-title-brand .nrl-title-name';

/**
 * Developer settings behind the title logo (Leon, 8 Dec 2026), on WebKit as an iPhone in
 * landscape (844×390 and 667×375):
 *   - a new device's Settings has no Developer settings;
 *   - the logo does not look like a control (no cursor, role or tab stop) and five quick taps on it
 *     select no text, zoom nothing and open nothing; they show "Developer settings unlocked"
 *     and the entry is in Settings;
 *   - a reload keeps it; Hide developer settings, on the page, takes it out; a reload keeps that.
 */
export async function runDevUnlock(browser) {
  let failed = 0;
  for (const [W, H] of [[844, 390], [667, 375]]) failed += await devUnlockAt(browser, W, H);
  return failed;
}

async function devUnlockAt(browser, W, H) {
  const started = Date.now();
  const tag = `${W}x${H}`;
  const OUT = join(OUT_ROOT, 'webkit', 'dev-unlock');
  mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const step = (s) => log(`  dev unlock ${tag}: ${s}`);
  /** The title's save slots: a new device opens New club, whose Back is the slots. */
  const toSlots = async () => {
    // The title is up before either is drawn: it reads the saves first.
    const back = page.locator('[data-nrl-back]');
    await page.locator(LOGO).or(back).waitFor();
    if (await back.isVisible()) await back.tap();
    await page.locator(LOGO).waitFor();
  };
  /** Whether the title's Settings lists Developer settings. Leaves Settings open when `keepOpen`. */
  const entryShown = async (keepOpen = false) => {
    await page.locator('.nrl-title-foot [data-nrl-settings]').tap();
    await page.locator('.nrl-settings-modal').waitFor();
    const shown = (await page.locator('.nrl-settings-modal .nrl-labs-open').count()) > 0;
    if (!keepOpen) {
      await page.locator('.nrl-settings-modal .nrl-screen-x').tap();
      await page.locator('.nrl-settings-modal').waitFor({ state: 'detached' });
    }
    return shown;
  };
  try {
    // 1. A new device: no Developer settings.
    await page.goto(BASE);
    await toSlots();
    if (await entryShown()) throw new Error('Developer settings shows on a new device');
    step('hidden by default');

    // 2. The logo is a heading, not a control.
    const look = await page.locator(LOGO).evaluate((n) => {
      const s = getComputedStyle(n);
      return { cursor: s.cursor, select: s.webkitUserSelect || s.userSelect, callout: s.webkitTouchCallout ?? 'none', touch: s.touchAction,
        role: n.getAttribute('role'), tab: n.getAttribute('tabindex'), deco: s.textDecorationLine };
    });
    if (look.cursor === 'pointer') throw new Error('the logo has a pointer cursor');
    if (look.select !== 'none') throw new Error(`the logo's text can be selected (${look.select})`);
    if (look.callout !== 'none') throw new Error(`the logo has a callout (${look.callout})`);
    if (look.touch !== 'manipulation') throw new Error(`the logo allows double-tap zoom (${look.touch})`);
    if (look.role || look.tab) throw new Error(`the logo is a control (role ${look.role}, tabindex ${look.tab})`);
    if (look.deco !== 'none') throw new Error(`the logo is underlined (${look.deco})`);

    // 3. Five quick taps.
    const url = page.url();
    const t0 = Date.now();
    for (let i = 0; i < 5; i++) await page.locator(LOGO).tap();
    const took = Date.now() - t0;
    if (took > 2000) throw new Error(`five taps took ${took}ms, over the 2s window: the check proves nothing`);
    const toast = page.locator('.nrl-toast-lane .nrl-toast', { hasText: 'Developer settings unlocked' });
    await toast.waitFor({ timeout: 5000 });
    await page.waitForTimeout(400); // its entrance
    const onTop = await toast.evaluate((t) => {
      const r = t.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.width > 0 && r.bottom <= innerHeight && !!hit && t.contains(hit);
    });
    if (!onTop) throw new Error('the unlocked toast is covered or off screen');
    await page.screenshot({ path: join(OUT, `unlocked-toast-${tag}.png`) });
    const after = await page.evaluate(() => ({ sel: String(getSelection()), scale: visualViewport?.scale ?? 1, modal: !!document.querySelector('.nrl-modal') }));
    if (after.sel) throw new Error(`the taps selected "${after.sel}"`);
    if (after.scale !== 1) throw new Error(`the taps zoomed the page (${after.scale})`);
    if (after.modal) throw new Error('the taps opened something');
    if (page.url() !== url) throw new Error(`the taps navigated to ${page.url()}`);
    if (await page.evaluate((k) => localStorage.getItem(k), UNLOCK_KEY) !== '1') throw new Error('the unlock was not stored');
    if (!(await entryShown(true))) throw new Error('Developer settings is missing after five quick taps');
    await page.screenshot({ path: join(OUT, `settings-unlocked-${tag}.png`) });
    await page.locator('.nrl-settings-modal .nrl-screen-x').tap();
    step(`five taps in ${took}ms: toast, entry in Settings, no selection/zoom/navigation`);

    // 4. A reload keeps it.
    await page.reload();
    await toSlots();
    if (!(await entryShown(true))) throw new Error('a reload lost the unlock');
    step('kept over a reload');

    // 5. Hide developer settings takes it out, and a reload keeps that. Labs' own value is untouched.
    const labsBefore = await page.evaluate(() => localStorage.getItem('hoops-sim-labs'));
    await page.locator('.nrl-settings-modal .nrl-labs-open').tap();
    await page.locator('.nrl-labs-panel').waitFor();
    await page.locator('.nrl-dev-hide').scrollIntoViewIfNeeded();
    const box = await page.locator('.nrl-dev-hide').boundingBox();
    if (!box || box.height < 44 - 0.5) throw new Error(`Hide developer settings is ${box?.height}px tall`);
    await page.screenshot({ path: join(OUT, `hide-${tag}.png`) });
    await page.locator('.nrl-dev-hide').tap();
    await page.locator('.nrl-labs-panel').waitFor({ state: 'detached' });
    if (await entryShown()) throw new Error('Developer settings still shows after Hide');
    if (await page.evaluate((k) => localStorage.getItem(k), UNLOCK_KEY) !== null) throw new Error('Hide left the unlock stored');
    if (await page.evaluate(() => localStorage.getItem('hoops-sim-labs')) !== labsBefore) throw new Error('Hide changed the Labs value');
    await page.reload();
    await toSlots();
    if (await entryShown()) throw new Error('Developer settings came back after a reload');
    if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
    step('Hide: entry gone, kept gone over a reload');
    log(`ok  dev unlock ${tag} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    return 0;
  } catch (err) {
    log(`FAIL dev unlock ${tag} — ${err.message}`);
    await page.screenshot({ path: join(OUT, `failure-${tag}.png`) }).catch(() => {});
    return 1;
  } finally { await ctx.close(); }
}
