import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, toGrounds, confirmStartingLeague, openNav, reachProblems, setupStep } from '../common.mjs';

const squad = '.nrl-screen-region[data-screen-key="squad"]';
const view = (id) => `.nrl-screen-region [data-squad-view="${id}"]`;
const dockSquad = '.nrl-nav > [data-screen="squad"]';
// #1377: Squad is Cards / List only (the pitch is MATCHDAY's), with no Training button or ⋯.
const controls = [
  ...['cards', 'list'].map(view),
  ...['.nrl-sq-tabs [data-seg="squad"]', '.nrl-sq-tabs [data-seg="recruit"]', '[data-sort-menu]'].map(selector => `${squad} ${selector}`),
];

async function startClub(page, cardWeek = false) {
  await page.clock.setFixedTime(new Date(cardWeek ? 573 * 4294967296 + 7 : 552321272));
  await page.goto(BASE);
  await setupStep(page);
  if (cardWeek) await page.locator('[data-nrl-card-week]').check();
  await page.locator('[data-nrl-start]').tap();
  await confirmStartingLeague(page);
  await page.locator('[data-expansion-work]').tap();
  await page.locator('.nrl-tutorial-skip').tap();
  await page.waitForSelector('.nrl-tutorial', { state: 'detached' });
}

async function waitForSquad(page) {
  await page.waitForFunction(selector => {
    const sheet = document.querySelector(selector);
    return sheet && !sheet.getAnimations().some(animation => animation.playState === 'running');
  }, squad);
}

async function checkCards(page, inset) {
  assert.equal(await page.locator(view('cards')).getAttribute('aria-pressed'), 'true');
  await waitForSquad(page);
  assert.deepEqual(await reachProblems(page, squad, controls), []);
  const geometry = await page.locator(squad).evaluate(sheet => {
    const browser = sheet.querySelector('.nrl-squad-card-browser');
    const list = sheet.querySelector('.nrl-squad-card-list');
    const cards = [...list.querySelectorAll('[data-squad-card]')];
    const sheetBox = sheet.getBoundingClientRect();
    const dock = document.querySelector('.nrl-nav').getBoundingClientRect();
    return {
      // Clear of the dock: above it, or right of it when it stands as the rail (#1633).
      left: sheetBox.left, right: innerWidth - sheetBox.right, dockGap: Math.max(dock.top - sheetBox.bottom, sheetBox.left - dock.right),
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth || browser.scrollWidth > browser.clientWidth,
      clipped: cards.filter(card => {
        const body = card.querySelector('.nrl-cardpart-body');
        const rect = card.getBoundingClientRect();
        return rect.width < 44 || rect.height < 44 || body.scrollWidth > body.clientWidth ||
          body.getBoundingClientRect().bottom > rect.bottom;
      }).map(card => card.dataset.squadCard),
      ids: cards.map(card => card.dataset.squadCard).sort(),
      players: window.__nrlState().squad.map(player => player.id).sort(),
    };
  });
  assert.ok(geometry.left >= inset && geometry.right >= inset && geometry.dockGap >= 0, JSON.stringify(geometry));
  assert.equal(geometry.horizontalOverflow, false);
  // Check both ends of the roster, including cards initially below a wrapped header. Playwright's
  // boxes are in page pixels: WebKit reports a zoomed card's client rect in its own unzoomed units.
  const browserBox = await page.locator(`${squad} .nrl-squad-card-browser`).boundingBox();
  const initialScroll = await page.locator(`${squad} .nrl-squad-card-browser`).evaluate(browser => browser.scrollTop);
  const fits = [];
  for (const card of [page.locator(`${squad} [data-squad-card]`).first(), page.locator(`${squad} [data-squad-card]`).last()]) {
    await card.evaluate(element => element.scrollIntoView({ block: 'nearest' }));
    const box = await card.boundingBox();
    fits.push(box.y >= browserBox.y - 1 && box.y + box.height <= browserBox.y + browserBox.height + 1);
  }
  await page.locator(`${squad} .nrl-squad-card-browser`).evaluate((browser, top) => { browser.scrollTop = top; }, initialScroll);
  assert.ok(fits.every(Boolean), 'first and last cards can each be brought fully into view');
  const cardWidth = (await page.locator(`${squad} [data-squad-card]`).first().boundingBox()).width;
  assert.ok(Math.abs(cardWidth - 148 * 0.78) < 1, `landscape cards use the compact player card width (${cardWidth}px)`);
  assert.deepEqual(geometry.clipped, []);
  assert.deepEqual(geometry.ids, geometry.players);
  const viewport = page.viewportSize();
  for (const selector of controls) {
    const bounds = await page.locator(selector).boundingBox();
    // WebKit can round a 44px box down by a fraction when converting its corners.
    assert.ok(bounds?.width >= 43.99 && bounds.height >= 43.99, `${selector} is smaller than 44×44: ${JSON.stringify(bounds)}`);
    assert.ok(bounds.x >= inset && bounds.x + bounds.width <= viewport.width - inset, `${selector} crosses a safe inset`);
  }
}

async function checkWeekRecovery(context, reduced) {
  await context.addInitScript(() => {
    localStorage.setItem('hoops-sim-labs', JSON.stringify({ visible: true, on: { 'card-week': true }, hintsSeen: [] }));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await startClub(page, true);
  const id = await page.evaluate(() => {
    const state = window.__nrlState();
    const id = state.lineup.starters[0];
    state.cardWeek.weeklyFatigue = { [id]: 72 };
    return id;
  });
  await page.locator(dockSquad).tap();
  const meter = page.locator(`[data-squad-card="${id}"] [data-weekly-fatigue="${id}"]`);
  assert.equal(await meter.getAttribute('aria-valuenow'), '72');
  const recovery = await page.evaluate((id) => {
    const animate = Element.prototype.animate;
    const captured = [];
    Element.prototype.animate = function (frames, options) {
      const animation = animate.call(this, frames, options);
      const meter = this.closest(`[data-weekly-fatigue="${id}"]`);
      if (meter?.closest('[data-squad-card]')) captured.push({ animation, value: Number(meter.getAttribute('aria-valuenow')) });
      return animation;
    };
    try {
      // Capture the card's animation even when kick-off closes Squad in this turn.
      document.querySelector('.nrl-dock-advance').click();
      document.querySelector('[data-advance-confirm]')?.click();
      const match = captured.find(({ animation }) => animation.id === 'card-fatigue-bar');
      return match && { value: match.value, frames: match.animation.effect.getKeyframes() };
    } finally {
      Element.prototype.animate = animate;
    }
  }, id);
  assert.ok(recovery && recovery.value < 72, 'week start animates the reduced value on the Squad card');
  assert.equal(recovery.frames.some(frame => 'width' in frame), !reduced);
  assert.equal(recovery.frames.some(frame => 'opacity' in frame), reduced);
}

// #1413. Compare the same saved squad without revealing the names in review images.
export async function compareSquadPortraits(browser, out) {
  const context = await browser.newContext({
    viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true,
    deviceScaleFactor: 2, userAgent: IPHONE_UA, reducedMotion: 'reduce',
  });
  await context.addInitScript(() => localStorage.setItem('hoops-sim.iosInstallHintShown', '1'));
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  try {
    await startClub(page);
    const capture = async (mode, width) => {
      const shot = async (label, selector) => {
        const images = page.locator(selector);
        await images.first().waitFor();
        const art = await images.evaluateAll(async nodes => {
          await document.fonts.ready;
          await Promise.all(nodes.map(node => node.decode()));
          return nodes.map(node => ({ src: node.currentSrc, width: node.naturalWidth }));
        });
        assert.ok(art.every(image => image.width === width), mode + ' ' + label);
        await page.screenshot({
          path: join(out, 'portraits-' + mode + '-' + label + '.png'), animations: 'disabled',
          style: '.nrl-row-name, .nrl-cardpart-title, .nrl-player-name { visibility: hidden !important }',
        });
        return art.map(image => image.src);
      };
      await openNav(page, 'squad');
      const rows = await shot('list', '.nrl-squad-list .nrl-squad-face');
      await page.locator(view('cards')).tap();
      const cards = await shot('cards', '.nrl-squad-card-grid .nrl-cardpart-portrait');
      assert.equal(cards.length, rows.length);
      assert.ok(cards.every((src, i) => src === rows[i]), 'same faces in squad order');
      await page.locator(view('list')).tap();
      await page.locator('.nrl-squad-list .nrl-squad-face').first().tap();
      const detail = await shot('detail', '.nrl-player-portrait');
      assert.ok(detail[0] === rows[0], 'first row opens the same portrait');
      return page.evaluate(() => window.__nrlState().squad.map(p => p.id));
    };
    const current = await capture('chibi', 84);
    await page.locator('.nrl-player-modal .nrl-back').tap();
    await toGrounds(page);
    await page.goto(BASE + '&portraitTrial=game');
    await page.locator('[data-nrl-continue-1]').tap();
    await page.locator(dockSquad).waitFor();
    assert.deepEqual(await capture('original', 48), current);
  } finally {
    await context.close();
  }
}

export async function runSquadCards(browser) {
  const out = join(OUT_ROOT, 'webkit', 'squad-cards');
  mkdirSync(out, { recursive: true });
  let failures = 0;
  for (const [width, height, inset] of [[844, 390, 47], [667, 375, 0]]) {
    const context = await browser.newContext({
      viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, userAgent: IPHONE_UA,
    });
    await context.addInitScript((inset) => {
      localStorage.setItem('hoops-sim.iosInstallHintShown', '1');
      document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.setProperty('--nrl-safe-l', `${inset}px`);
        document.documentElement.style.setProperty('--nrl-safe-r', `${inset}px`);
        document.documentElement.style.setProperty('--nrl-safe-b', inset ? '21px' : '0px');
      });
    }, inset);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const tap = (selector) => page.locator(selector).tap();
    try {
      await startClub(page);
      await toGrounds(page);
      for (const size of ['normal', 'large', 'larger']) {
        if (size !== 'normal') {
          await toGrounds(page);
          await tap('[data-nav-gear]'); // Settings is in the ⚙ menu (#1377)
          await tap('.nrl-gear-menu [data-screen="settings"]');
          await tap(`.nrl-settings-textsize [data-seg="${size}"]`);
          await tap('.nrl-settings-modal .nrl-screen-x');
          await page.waitForFunction(id => document.documentElement.dataset.textSize === id, size);
        }
        await tap(dockSquad);
        await page.locator(`${squad} [data-squad-card]`).first().waitFor();
        await checkCards(page, inset);
        if (size !== 'large') await page.screenshot({ path: join(out, `${width}x${height}-${size}.png`), animations: 'disabled' });
      }
      await tap('[data-sort-menu]');
      await tap('[data-sort="age"]');
      const rosterOrder = (attr) => page.locator(`${squad} .nrl-grid-body`).evaluate((list, attr) =>
        [...list.querySelectorAll(`[data-group], [${attr}]`)].map(node => node.getAttribute('data-group') ?? node.getAttribute(attr)), attr);
      const cardOrder = await rosterOrder('data-squad-card');
      const card = page.locator(`${squad} [data-squad-card]`).first();
      const id = await card.getAttribute('data-squad-card');
      await card.tap();
      await page.locator(`[data-player-page="${id}"]`).waitFor();
      await tap('.nrl-player-modal .nrl-back');
      await tap(view('list'));
      assert.deepEqual(await rosterOrder('data-row-player'), cardOrder);
      assert.equal(await page.locator(view('list')).getAttribute('aria-pressed'), 'true');
      assert.deepEqual(await reachProblems(page, squad, controls), []);
      await toGrounds(page);
      await tap(dockSquad);
      assert.equal(await page.locator(view('list')).getAttribute('aria-pressed'), 'true');
      await page.reload();
      await tap('[data-nrl-continue-1]');
      await tap(dockSquad);
      assert.equal(await page.locator(view('list')).getAttribute('aria-pressed'), 'true');
      await tap(view('cards'));
      await page.locator(`${squad} [data-squad-card]`).first().waitFor();
      console.log(`ok Squad Cards ${width}×${height} at Normal, Large and Larger`);
    } catch (error) {
      failures++;
      console.log(`FAIL Squad Cards ${width}×${height} — ${error.message}`);
      await page.screenshot({ path: join(out, `failure-${width}x${height}.png`), animations: 'disabled' }).catch(() => {});
    } finally {
      await context.close();
    }

    const reduced = width === 667;
    const cardWeek = await browser.newContext({
      viewport: { width, height }, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    await cardWeek.addInitScript(() => localStorage.setItem('hoops-sim.iosInstallHintShown', '1'));
    try {
      await checkWeekRecovery(cardWeek, reduced);
      console.log(`ok Squad Cards week-start fatigue ${reduced ? 'cross-fades' : 'drops'}`);
    } catch (error) {
      failures++;
      console.log(`FAIL Squad Cards week-start fatigue at ${width}×${height} — ${error.message}`);
    } finally {
      await cardWeek.close();
    }
  }
  try {
    await compareSquadPortraits(browser, out);
    console.log('ok Squad portraits at 568×320');
  } catch (error) {
    failures++;
    console.log('FAIL Squad portraits — ' + error.message);
  }
  return failures;
}

/** U2: the player drill-in belongs to Squad and must leave with its source screen. */
export async function runSquadDialog(browser) {
  const out = join(OUT_ROOT, 'webkit', 'squad-dialog');
  mkdirSync(out, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, deviceScaleFactor: 2,
    hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
  });
  await context.addInitScript(() => localStorage.setItem('hoops-sim.iosInstallHintShown', '1'));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const failures = [];
  const assertGone = async (cause, target, expectScreen = false) => {
    await page.waitForTimeout(400);
    const state = await page.evaluate(() => ({
      modal: document.querySelector('.nrl-player-modal') !== null,
      screen: document.querySelector('.nrl-screen-region')?.getAttribute('data-screen-key') ?? null,
      focusControl: document.activeElement instanceof HTMLElement && document.activeElement.isConnected &&
        document.activeElement.matches('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      focus: document.activeElement?.getAttribute('data-screen') ?? document.activeElement?.closest('[data-screen]')?.getAttribute('data-screen') ?? null,
    }));
    assert.equal(state.modal, false, `${cause}: player dialog remained open`);
    if (expectScreen) assert.equal(state.screen, target, `${cause}: expected ${target} screen`);
    else assert.equal(state.screen, null, `${cause}: Squad screen remained open`);
    assert.equal(state.focusControl, true, `${cause}: focus was not returned to a connected control`);
    return state;
  };
  const openPlayer = async (keyboard = false) => {
    if (!(await page.locator(squad).count())) await page.locator(dockSquad).tap();
    // Reopening Squad retains Cards. Wait for the sheet before targeting a player.
    await waitForSquad(page);
    const cards = page.locator(view('cards'));
    if (await cards.getAttribute('aria-pressed') !== 'true') await cards.tap();
    const first = page.locator(`${squad} [data-squad-card]`).first();
    await first.waitFor();
    const id = await first.getAttribute('data-squad-card');
    if (keyboard) {
      await first.focus();
      await page.keyboard.press('Enter');
    } else await first.tap();
    await page.locator(`.nrl-player-modal [data-player-page="${id}"]`).waitFor();
  };
  try {
    await startClub(page);
    // #1377: no home tab. CLUB brings its tiles up over the grounds, so Squad and the dialog go.
    await openPlayer();
    await page.locator('.nrl-nav [data-nav-more]').tap();
    await assertGone('CLUB tap', null);

    await openPlayer();
    await page.locator(dockSquad).tap();
    await assertGone('Squad toggle', null);

    await openPlayer();
    await page.locator('.nrl-nav [data-screen="events"]').tap();
    const switched = await assertGone('different tab', 'events', true);
    assert.equal(switched.focus, 'events', 'focus stayed on the previous dock tab');

    // Keyboard focus stays on the card until openScreen removes the outgoing
    // Squad. Activation without pointer focus must use the new dock selection.
    await openPlayer(true);
    await page.locator('.nrl-nav [data-screen="events"]').evaluate(button => button.click());
    const season = await assertGone('keyboard navigation', 'events', true);
    assert.equal(season.focus, 'events', 'focus did not follow the new SEASON tab');

    for (const keyboard of [false, true]) {
      await openPlayer(keyboard);
      await page.locator('.nrl-player-modal .nrl-back').tap();
      await page.waitForSelector('.nrl-player-modal', { state: 'detached' });
      assert.equal(await page.locator(squad).count(), 1, 'Back closed Squad along with the player dialog');
      assert.equal(await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.isConnected &&
        document.activeElement.matches('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')),
      true, 'Back did not restore focus to a connected control');
      if (keyboard) assert.ok(await page.locator('[data-squad-card]').first().evaluate(card => card === document.activeElement),
        'Back did not return to the opening card');
    }
    await openNav(page, 'fixtures'); // SEASON ▸ Fixtures (#1377)
    const openRivalPlayer = async (list = false) => {
      await page.locator('[data-next-row]').tap();
      await page.locator('[data-next-opponent] button').tap();
      await page.locator('[data-rival-squad]').waitFor();
      if (list) await page.locator('[data-rival-view="list"]').tap();
      const players = page.locator('[data-rival-squad] [data-player-open]');
      const player = list ? players.last() : players.first();
      await player.waitFor();
      const id = await player.getAttribute('data-player-open');
      await player.focus();
      await page.keyboard.press('Enter');
      await page.locator(`.nrl-player-modal [data-player-page="${id}"]`).waitFor();
      return id;
    };
    for (const list of [false, true]) {
      const id = await openRivalPlayer(list);
      await page.locator('.nrl-player-modal .nrl-back').tap();
      await page.waitForSelector('.nrl-player-modal', { state: 'detached' });
      const restored = page.locator(`[data-rival-squad] [data-player-open="${id}"]`);
      await restored.waitFor();
      assert.ok(await restored.evaluate(element => element === document.activeElement),
        `Back did not focus the rival player in ${list ? 'List' : 'Pitch'} view`);
      if (list) assert.ok(await restored.evaluate(row => {
        const bounds = row.getBoundingClientRect();
        const view = row.closest('.nrl-rival-scroll').getBoundingClientRect();
        return bounds.top >= view.top - 1 && bounds.bottom <= view.bottom + 1;
      }), 'Back left the focused player outside the visible roster');
      await page.locator('.nrl-rival-modal .nrl-screen-x').tap();
    }
    await openRivalPlayer();
    await page.locator('.nrl-nav [data-nav-more]').tap();
    await page.waitForSelector('.nrl-player-modal', { state: 'detached' });
    assert.equal(await page.locator('.nrl-rival-modal').count(), 0,
      'navigation reopened the rival squad after replacing its player page');
    // CLUB's tiles come up (#1377): focus on CLUB or in its sheet, not on the page it replaced.
    assert.ok(await page.evaluate(() => { const a = document.activeElement; return !!a && a.isConnected && !!a.closest('.nrl-nav, #nrl-nav-sheet'); }),
      'navigation lost focus to the replaced rival player page');
    console.log('ok Squad and rival player dialogs restore their invoking controls');
  } catch (error) {
    failures.push(error.message);
    console.log(`FAIL Squad player dialog ownership — ${error.message}`);
    await page.screenshot({ path: join(out, 'failure.png'), animations: 'disabled' }).catch(() => {});
  } finally {
    await context.close();
  }
  return failures.length;
}
