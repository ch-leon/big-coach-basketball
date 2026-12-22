// The club grounds at each grandstand level (#1721): nothing beyond the far fence
// draws over the stand. Leaves an overview and a close-up of each level.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, confirmStartingLeague, IPHONE_UA, OUT_ROOT, setupStep } from '../common.mjs';

export async function runGrounds(browser) {
  const out = join(OUT_ROOT, 'webkit', 'grounds');
  mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2,
    hasTouch: true, isMobile: true, userAgent: IPHONE_UA, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  try {
    await page.goto(BASE);
    await setupStep(page, 2);
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    // The pictures are of the grounds alone.
    await page.addStyleTag({ content: '#ui-root { visibility: hidden !important; }' });
    for (const level of [1, 2, 3]) {
      const over = await page.evaluate((lv) => {
        const scene = window.__nrlGame.scene.getScene('Grounds');
        scene.previewStadium(lv);
        const { stand } = scene;
        const box = stand.getBounds();
        const meets = (p, q) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
        // The far fence and the woods behind it, wherever they meet the stand's picture.
        const top = scene.cellToWorld(0, 0);
        return scene.children.list.filter((o) => {
          if (!o.texture?.key.startsWith('decor-')) return false;
          const a = (o.x - top.x) / 32, b = (o.y - top.y) / 16; // gx − gy, gx + gy
          return (b - a) / 2 < 0 && o.depth >= stand.depth && meets(o.getBounds(), box);
        }).map((o) => `${o.texture.key} at ${o.x},${o.y}`);
      }, level);
      assert.deepEqual(over, [], `level ${level}: drawn over the grandstand`);
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, `stand-${level}.png`) });
      const before = await page.evaluate(() => {
        const scene = window.__nrlGame.scene.getScene('Grounds');
        const cam = scene.cameras.main;
        const was = { zoom: cam.zoom, x: cam.scrollX, y: cam.scrollY };
        const at = scene.cellToWorld(23, 0); // the end the fence used to cross
        cam.setZoom(1.5).centerOn(at.x, at.y);
        return was;
      });
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, `stand-${level}-close.png`) });
      await page.evaluate((was) => window.__nrlGame.scene.getScene('Grounds').cameras.main.setZoom(was.zoom).setScroll(was.x, was.y), before);
    }
    console.log('ok grounds: grandstand levels 1 to 3');
  } finally { await ctx.close(); }
  return 0;
}
