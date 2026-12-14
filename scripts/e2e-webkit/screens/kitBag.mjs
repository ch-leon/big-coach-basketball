import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, confirmStartingLeague, log, openNav, reachProblems, setupStep, squadMenu } from '../common.mjs';

const BAG = '[data-kit-bag]';
const DIALOG = '.nrl-kit-dialog';
const ITEM = '[data-kit-item="nogginBucket"]';
const BADGE = '[data-worn-gear="nogginBucket"]';
const CATALOGUE_SIZE = 9;

async function openBag(page, owned = 1) {
  await openNav(page, 'squad');
  await page.locator('[data-squad-more]').tap();
  assert.equal((await page.locator('[data-squad-kit-bag]').textContent()).trim(), `Kit bag ${owned} of ${CATALOGUE_SIZE}`);
  await squadMenu(page, '[data-squad-kit-bag]');
  await page.locator(BAG).waitFor();
}

const assignment = page => page.evaluate(() => window.__nrlState().clubLoop.gear.worn.nogginBucket?.playerId ?? null);

async function reloadCareer(page) {
  await page.reload();
  await page.locator('[data-nrl-continue-1]').tap();
  await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
}

async function checkGear(page, shot) {
  const bag = page.locator(BAG);
  const review = page.locator(DIALOG);
  const [first, second] = await page.evaluate(() => {
    const state = window.__nrlState();
    return state.lineup.starters.filter(Boolean).slice(0, 2).map(id => state.squad.find(p => p.id === id));
  });

  await openBag(page);
  const tiles = bag.locator('[data-kit-item]');
  assert.equal(await tiles.count(), CATALOGUE_SIZE);
  const artwork = await tiles.evaluateAll(cards => Promise.all(cards.map(async card => {
    const image = card.querySelector('.nrl-cardpart-art img');
    await image?.decode();
    return image?.dataset.gearIcon === card.dataset.kitItem && image.naturalWidth === 48
      && image.getAttribute('aria-hidden') === 'true' && image.alt === '' ? image.src : '';
  })));
  assert.ok(artwork.every(Boolean) && new Set(artwork).size === CATALOGUE_SIZE, 'every card has its own pixel drawing');
  assert.equal(await tiles.locator('[data-kit-source]', { hasText: 'Not yet' }).count(), 0);
  assert.equal((await bag.locator('[data-kit-item="nansScarf"] [data-kit-source]').textContent()).trim(), 'The Show and Tell mission comes back');
  assert.equal((await bag.locator('[data-kit-item="sportsStoreSpecials"] [data-kit-source]').textContent()).trim(), 'Sign Studs & Duds Sports');
  assert.equal((await bag.locator('[data-kit-item="strappingTape"] [data-kit-source]').textContent()).trim(), "Sign Crackin' Backs Physio");
  assert.equal((await bag.locator('[data-kit-item="goldLaces"] [data-kit-source]').textContent()).trim(), 'Finish first on the regular-season League ladder');
  const clipped = await tiles.evaluateAll(items => items.flatMap(tile => {
    const name = tile.querySelector('.nrl-cardpart-title');
    const effect = tile.querySelector('[data-kit-effect]');
    const source = tile.querySelector('[data-kit-source]');
    const details = tile.querySelector('.nrl-cardpart-body');
    return name?.textContent.trim() && name.scrollHeight <= name.clientHeight + 1
      && effect?.textContent.trim() && source?.textContent.trim() && details
      && tile.scrollWidth <= tile.clientWidth + 1 && details.scrollWidth <= details.clientWidth + 1
      ? [] : [tile.getAttribute('data-kit-item')];
  }));
  assert.deepEqual(clipped, [], 'every item has readable effect and source text');
  const last = tiles.last();
  await last.scrollIntoViewIfNeeded();
  assert.equal(await last.evaluate(tile => {
    const row = tile.getBoundingClientRect();
    const shelf = tile.closest('.nrl-kit-bag-body').getBoundingClientRect();
    const visible = Math.min(row.bottom, shelf.bottom) - Math.max(row.top, shelf.top);
    return visible >= Math.min(row.height, shelf.height) - 1;
  }), true, 'the bottom of the kit bag can be reached');
  const item = bag.locator(ITEM);
  await item.focus();
  await page.keyboard.press('Enter');
  assert.ok(await item.evaluate(node => node === document.activeElement && node.matches('[aria-pressed="true"]')),
    'the keyboard stays on the selected card when the catalogue redraws');
  await bag.locator('.nrl-kit-bag-body').evaluate(body => { body.scrollTop = 0; });
  await shot('catalogue');
  const pick = id => bag.locator(`[data-kit-player="${id}"]`).tap();

  await pick(first.id);
  assert.match(await review.textContent(), /wears no gear now.*Kit bag → .*Works from next week/s);
  const actions = [`${DIALOG} .nrl-btn-outline`, `${DIALOG} .nrl-btn-primary`];
  await review.getByRole('button', { name: 'Cancel' }).tap({ trial: true });
  assert.deepEqual(await reachProblems(page, DIALOG, actions), []);
  await shot('confirm');
  await review.getByRole('button', { name: 'Cancel' }).tap();
  assert.equal(await assignment(page), null);
  await pick(first.id);
  await review.getByRole('button', { name: 'Confirm' }).tap();
  assert.equal(await assignment(page), first.id);
  assert.match(await item.locator('[data-kit-wearer]').textContent(), /Still wearing in/);

  // Squad, the player page and its Change shortcut.
  await bag.locator('[data-back]').tap();
  const row = page.locator(`[data-screen-key="squad"] [data-row-player="${first.id}"]`);
  await row.locator(BADGE).waitFor();
  assert.equal(await row.locator(BADGE).getAttribute('alt'), 'Wearing The Noggin Bucket');
  await row.tap();
  const stats = page.locator('.nrl-player-stats');
  assert.equal(await stats.locator('.nrl-stat-label [data-skill-icon][aria-hidden=true]').count(), 4);
  assert.equal(await stats.locator('[data-skill-icon="captain"]').count(), 0);
  await shot('skills');
  const gearLine = page.locator(`[data-player-gear="${first.id}"]`);
  await gearLine.scrollIntoViewIfNeeded();
  assert.match(await gearLine.textContent(), /The Noggin Bucket.*one week shorter.*Still wearing in/s);
  assert.equal(await gearLine.locator('[data-gear-icon="nogginBucket"]').getAttribute('src'),
    artwork[0], 'the Stats tab shows the same item as the Kit bag');
  await shot('wearer');
  await gearLine.getByRole('button', { name: 'Change gear' }).tap();
  assert.equal(await item.getAttribute('aria-pressed'), 'true');

  // Move the gear, then verify it in the loaded career and on a Lineup tile.
  await pick(second.id);
  assert.ok((await review.textContent()).includes(`${first.name} → ${second.name}`));
  await review.getByRole('button', { name: 'Confirm' }).tap();
  await reloadCareer(page);
  assert.equal(await assignment(page), second.id);
  await openNav(page, 'lineup');
  await page.locator(`[data-screen-key="lineup"] [data-player-open="${second.id}"] ${BADGE}`).first().waitFor();

  await openBag(page);
  await item.tap();
  await bag.getByRole('button', { name: 'Take off' }).tap();
  assert.match(await review.textContent(), /→ Kit bag\. Off straight away\./);
  await review.getByRole('button', { name: 'Confirm' }).tap();
  await reloadCareer(page);
  assert.equal(await assignment(page), null);
}

async function checkEmptyBag(page, shot) {
  await openBag(page, 0);
  assert.equal(await page.locator('[data-kit-item][data-state="locked"]').count(), CATALOGUE_SIZE);
  const bucket = page.locator(ITEM);
  await bucket.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.nrl-kit-bar .nrl-btn-primary').isDisabled(), true);
  assert.match(await page.locator('#nrl-kit-why').textContent(), /Open Cup/);
  const outline = await bucket.locator('[data-gear-icon]').getAttribute('src');
  await shot('empty-locked');
  await page.evaluate(() => window.__nrlGrantGear('nogginBucket'));
  assert.notEqual(await bucket.locator('[data-gear-icon]').getAttribute('src'), outline);
  await page.locator(`${BAG} [data-back]`).tap();
}

async function checkFullBag(page, shot) {
  await openBag(page);
  const cards = page.locator('[data-kit-item]');
  const ids = await cards.evaluateAll(tiles => tiles.map(tile => tile.dataset.kitItem));
  await page.evaluate(ids => {
    for (const id of ids) window.__nrlGrantGear(id);
    window.__nrlGrantGear('nogginBucket');
  }, ids);
  assert.equal(await page.evaluate(() => window.__nrlState().clubLoop.gear.owned.length), ids.length);
  assert.equal(await page.locator('[data-kit-item][data-state="locked"]').count(), 0);
  assert.deepEqual(await cards.evaluateAll(tiles => tiles.flatMap(tile => {
    const title = tile.querySelector('.nrl-cardpart-title');
    return title.scrollHeight <= title.clientHeight + 1 && tile.scrollWidth <= tile.clientWidth + 1
      && tile.querySelector('[data-gear-icon]')?.dataset.gearIcon === tile.dataset.kitItem ? [] : [tile.dataset.kitItem];
  })), [], 'all nine items keep their names and art at large type');
  await shot('full');
  await cards.last().evaluate(tile => tile.scrollIntoView({ block: 'start' }));
  await shot('full-last');
  await cards.last().evaluate(tile => tile.scrollIntoView({ block: 'end' }));
  assert.ok(await cards.last().evaluate(tile => {
    const shelf = tile.closest('.nrl-kit-bag-body').getBoundingClientRect();
    return tile.getBoundingClientRect().bottom <= shelf.bottom + 1;
  }), 'the bottom of the last item is reachable at large type');
}

export async function runKitBag(browser) {
  const out = join(OUT_ROOT, 'webkit', 'kit-bag');
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const [width, height] of [[667, 375], [844, 390]]) {
    for (const size of ['normal', 'large']) {
      const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, userAgent: IPHONE_UA, serviceWorkers: 'block' });
      const page = await ctx.newPage();
      page.setDefaultTimeout(30_000);
      const tag = `${width}x${height}-${size}`;
      const problems = [];
      page.on('pageerror', error => problems.push(error.message));
      const shot = name => page.screenshot({ path: join(out, `${tag}-${name}.png`) });
      try {
        await page.goto(BASE);
        await setupStep(page, 1);
        await page.locator('[data-nrl-clubname]').fill('Kit Bag FC');
        await setupStep(page, 2);
        await page.locator('[data-nrl-start]').tap();
        await confirmStartingLeague(page);
        await page.locator('[data-expansion-work]').tap();
        await page.locator('.nrl-tutorial-skip').tap();
        await page.evaluate(size => {
          window.__nrlState().settings.textSize = size;
          if (size === 'large') {
            document.documentElement.setAttribute('data-text-size', size);
            document.documentElement.style.setProperty('--nrl-text-scale', '1.15');
          }
        }, size);
        const catalogue = width === 667 && size === 'large';
        if (catalogue) await checkEmptyBag(page, shot);
        else await page.evaluate(() => window.__nrlGrantGear('nogginBucket'));
        await checkGear(page, shot);
        if (catalogue) await checkFullBag(page, shot);
      } catch (error) {
        problems.push(error.stack ?? String(error));
        await shot('failure').catch(() => {});
      } finally {
        await ctx.close();
      }
      results.push({ tag, problems });
      log(problems.length ? `FAIL kit bag ${tag}: ${problems.join('\n')}` : `ok  kit bag ${tag}`);
    }
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(results, null, 2));
  return results.reduce((total, result) => total + result.problems.length, 0);
}
