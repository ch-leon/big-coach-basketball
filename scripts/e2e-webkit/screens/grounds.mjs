// The club grounds. On a phone they open close in, on people, an empty plot and (once there is
// one) a building, the same again back from a match, and the tutorial's first build lands where
// the coach can see it (#1727). At each grandstand level nothing beyond the far fence draws over
// the stand (#1721). Leaves pictures of a new club, of one with every building at level 3, of the
// return from a match and of each stand.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { advanceOnce, BASE, closeWeekSummary, confirmStartingLeague, IPHONE_UA, leaveFullTimeForClub, OUT_ROOT, setupStep } from '../common.mjs';

/** What the opening view shows clear of the side navigation and the top strip. */
function openingView(page) {
  return page.evaluate(() => {
    const scene = window.__nrlGame.scene.getScene('Grounds');
    const cam = scene.cameras.main;
    const canvas = window.__nrlGame.canvas.getBoundingClientRect();
    const css = canvas.width / cam.width;
    const size = name => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
    const [left, top] = [size('--nrl-rail-w'), size('--nrl-hud-h')];
    /** Whole object on screen, off the navigation and the strip. */
    const clear = (o) => {
      const b = o.getBounds();
      const x = v => ((v - cam.midPoint.x) * cam.zoom + cam.width / 2) * css;
      const y = v => ((v - cam.midPoint.y) * cam.zoom + cam.height / 2) * css;
      return x(b.x) >= left && x(b.right) <= canvas.width && y(b.y) >= top && y(b.bottom) <= canvas.height;
    };
    return {
      zoom: cam.zoom,
      scale: cam.zoom * css,
      people: scene.life.live.filter(l => clear(l.sprite)).length,
      markers: scene.plotMarkers.filter(({ icon }) => icon.visible && clear(icon)).length,
      buildings: [...scene.facilitySprites.values()].filter(clear).length,
      ghost: scene.placement.active && (() => {
        const { x, y } = scene.placement.aim;
        const p = scene.cellToWorld(x + 1, y + 1); // the paddock is 2×2
        return clear({ getBounds: () => ({ x: p.x - 64, right: p.x + 64, y: p.y - 32, bottom: p.y + 32 }) });
      })(),
    };
  });
}

function checkOpening(view, name) {
  assert.ok(Number.isInteger(view.zoom), `${name}: opens at a whole zoom, got ${view.zoom}`);
  assert.ok(view.scale >= 0.6, `${name}: art pixels cover ${view.scale} CSS px`);
}

async function openingAt(browser, out, [width, height]) {
  const name = `${width}x${height}`;
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2,
    hasTouch: true, isMobile: true, userAgent: IPHONE_UA, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  try {
    await page.goto(BASE);
    await setupStep(page, 2);
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    const fresh = await openingView(page);
    checkOpening(fresh, `${name} new club`);
    assert.ok(fresh.people >= 3, `${name}: ${fresh.people} people in a new club's opening view`);
    assert.ok(fresh.markers >= 1, `${name}: no empty plot in a new club's opening view`);

    // The squad waits to board until the coach has read the welcome screen.
    const clock = () => page.evaluate(() => window.__nrlGame.scene.getScene('Grounds').life.occasion.elapsed);
    const before = await clock();
    await page.waitForTimeout(1200);
    assert.equal(await clock(), before, `${name}: the week's scene ran on behind the welcome screen`);

    // The tutorial's first building.
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-nav-sheet button:has-text("Build")').first().tap();
    await page.locator('[data-screen-key="build"] [data-facility="trainingPaddock"]').first().tap();
    await page.locator('[data-place-facility="trainingPaddock"]').tap();
    await page.locator('.nrl-placebar:not([hidden])').waitFor();
    await page.waitForFunction(() => !window.__nrlGame.scene.getScene('Grounds').cameras.main.panEffect.isRunning);
    assert.equal((await openingView(page)).ghost, true, `${name}: the tutorial's paddock is off screen`);
    await page.screenshot({ path: join(out, `tutorial-${name}.png`) });
    await page.locator('.nrl-placebar-cancel').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await page.addStyleTag({ content: '.nrl-nav-sheet, .nrl-screen-region { visibility: hidden !important; }' });
    const reopen = async (facilities) => {
      await page.evaluate((list) => {
        window.__nrlState().facilities = list;
        const scene = window.__nrlGame.scene.getScene('Grounds');
        const ready = new Promise(resolve => scene.events.once('create', resolve));
        scene.scene.restart();
        return ready;
      }, facilities);
      await page.waitForTimeout(600);
      return openingView(page);
    };
    await reopen([]);
    await page.screenshot({ path: join(out, `new-club-${name}.png`) });
    const kinds = ['trainingPaddock', 'teamGym', 'academy', 'medicalBay', 'videoRoom', 'physioCentre', 'weightsRoom',
      'coachsOffice', 'canteen', 'scoutOffice', 'sponsorBoard'];
    const plots = [13, 17].flatMap(y => [5, 9, 13, 20, 24, 28].map(x => ({ x, y })));
    const full = await reopen([
      { id: 'stand', defId: 'grandstand', level: 3, x: 15, y: 0 },
      ...kinds.map((defId, i) => ({ id: `b${i}`, defId, level: 3, ...plots[i] })),
    ]);
    await page.screenshot({ path: join(out, `every-building-${name}.png`) });
    checkOpening(full, `${name} every building`);
    assert.ok(full.buildings >= 1, `${name}: no whole building in the opening view`);
    console.log(`ok grounds: opening view at ${name}`);
  } finally { await ctx.close(); }
}

/** Back from a match the navigation has only just returned: the club's one building must clear it. */
async function afterMatch(browser, out) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2,
    hasTouch: true, isMobile: true, userAgent: IPHONE_UA, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  await page.addInitScript(closeWeekSummary);
  try {
    await page.goto(BASE);
    await setupStep(page, 2);
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await page.evaluate(() => { window.__nrlState().facilities = [{ id: 'gym', defId: 'teamGym', level: 3, x: 5, y: 13 }]; });
    let played = false;
    for (let i = 0; i < 8 && !played; i++) played = await advanceOnce(page) === 'match';
    assert.ok(played, 'no match to come back from');
    await page.locator('.nrl-mo-controls [data-pause]').tap();
    await page.locator('.nrl-mo-sheet [data-skip]').tap();
    await leaveFullTimeForClub(page);
    await page.waitForFunction(() => window.__nrlGame.scene.isActive('Grounds'));
    await page.waitForTimeout(600);
    const view = await openingView(page);
    await page.screenshot({ path: join(out, 'after-match.png') });
    checkOpening(view, 'after a match');
    assert.equal(view.buildings, 1, "after a match: the club's only building is behind the navigation");
    console.log('ok grounds: opening view after a match');
  } finally { await ctx.close(); }
}

export async function runGrounds(browser) {
  const out = join(OUT_ROOT, 'webkit', 'grounds');
  mkdirSync(out, { recursive: true });
  await Promise.all([...[[844, 390], [667, 375]].map(size => openingAt(browser, out, size)), afterMatch(browser, out)]);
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
