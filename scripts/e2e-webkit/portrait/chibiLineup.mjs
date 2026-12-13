// #1400. Both the Chromium rehearsal and the WebKit portrait shard capture this comparison.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { BASE, OUT_ROOT, log } from '../common.mjs';

export async function checkLineupDrawings(page, out) {
  const pixels = selector => page.locator(selector).evaluate(c => c.toDataURL());
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#chibi').click();
  assert.equal(await page.locator('#rehearsal').isVisible(), false);
  const released = await pixels('.actual-size [data-version=released][data-player="0"] canvas');
  const half = '.actual-size [data-version=chibi][data-player="0"] canvas';
  const sizes = new Set();
  for (const width of [44, 88, 176]) {
    await page.locator(`[data-chibi="${width}"]`).click();
    sizes.add(await pixels(half));
    assert.equal(await pixels('.actual-size [data-version=released][data-player="0"] canvas'), released);
    for (const facing of ['left', 'right']) {
      await page.locator(`[data-facing="${facing}"]`).click();
      const zoom = width === 176 ? 8 : 4;
      await page.locator(`[data-detail="${zoom}"]`).click();
      // Mirroring about the texture centre would shift these non-centred players by 6px.
      const aligned = await page.locator('.carrier canvas').evaluateAll((canvases, { width, facing, zoom }) =>
        canvases.length === 16 && canvases.every(canvas => {
          const target = canvas.parentElement.getBoundingClientRect();
          const frame = canvas.getBoundingClientRect();
          const scale = canvas.closest('.actual-size') ? 1 : zoom;
          const source = canvas.parentElement.dataset.version === 'released' ? 44 : width;
          return canvas.width === source && canvas.height === source * 42 / 44
            && frame.width === 44 * scale && frame.height === 42 * scale
            && Math.abs(frame.x + (facing === 'left' ? 25 : 19) * scale - (target.x + target.width / 2)) < 0.1
            && frame.y === target.y;
        }), { width, facing, zoom });
      assert.equal(aligned, true, `same ground point for ${width}, ${facing}, ${zoom}×`);
      assert.equal(await pixels(half), await pixels('.detail-grid [data-version=chibi][data-player="0"] canvas'));
      await page.screenshot({ path: `${out}/chibi-${width}-${facing}.png`, fullPage: true });
    }
  }
  assert.equal(sizes.size, 3);
  await page.locator('[data-facing=left]').click();
}

export async function checkLineupLayout(page, out) {
  for (const [width, height] of [[320, 640], [390, 844], [844, 390], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    for (const zoom of [8, 4]) {
      await page.locator(`[data-detail="${zoom}"]`).click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'lineup fits');
      await page.screenshot({ path: `${out}/chibi-${width}x${height}-${zoom}x.png`, fullPage: true });
    }
    if (width === 390) {
      await page.locator('.detail-grid figure').last().scrollIntoViewIfNeeded();
      assert.ok((await page.locator('.actual-size').boundingBox()).y >= 0, '1× lineup stays visible');
    }
  }
}

export async function runChibiLineup(browser) {
  const out = join(OUT_ROOT, 'webkit', 'chibi-lineup');
  await mkdir(out, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    const url = new URL(BASE);
    url.search = '';
    url.hash = 'artlab';
    await page.goto(url.href);
    await page.locator('#new-pitch').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await checkLineupDrawings(page, out);
    await checkLineupLayout(page, out);
    assert.deepEqual(errors, []);
    log('ok  chibi lineup — four carriers, both directions, three resolutions and a pinned 1× row');
    return 0;
  } catch (error) {
    await page.screenshot({ path: join(out, 'failure.png'), fullPage: true }).catch(() => {});
    log('FAIL chibi lineup — ' + error.stack);
    return 1;
  } finally { await page.close(); }
}
