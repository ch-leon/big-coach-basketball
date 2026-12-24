// #1775: a signing and a building, paid for and kept, on an iPhone held sideways (844×390, touch).
// A fresh Local career signs the first player Recruit offers and builds a Training Paddock through
// the real buttons. Cash must fall by exactly the price on screen each time, read from the sign bar
// and the placement bar, so a discounted price is held to the same rule. Then the page reloads with
// no week played (nothing but the page's own save has run) and Continue must bring back the same
// player once, the building once and the same cash, in the career and on the screens.
// Screenshots go to e2e-output/webkit/sign-build-reload/.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, confirmStartingLeague, openNav, setupStep, toGrounds } from '../common.mjs';

const RECRUIT = '[data-screen-key="recruit"]';
const BAR = `${RECRUIT} .nrl-recruit-signbar`;
const PLACEMENT = '.nrl-placebar:not([hidden])';
const FACILITY = 'trainingPaddock';

/** The one dollar amount in a price's text; a price that shows none, or two, fails here. */
function dollars(text) {
  const amounts = text.match(/\$[\d,]+/g) ?? [];
  assert.equal(amounts.length, 1, `one price in "${text}"`);
  const amount = Number(amounts[0].replace(/[$,]/g, ''));
  assert.ok(amount > 0, `"${text}" is a price, not free`);
  return amount;
}

/** What the career holds: its cash, how many times it has the player and the building, and what is where. */
const holdings = (page, playerId) => page.evaluate(([id, defId]) => {
  const s = window.__nrlState();
  return {
    cash: s.money,
    squad: s.squad.map((p) => p.id).sort(),
    signed: s.squad.filter((p) => p.id === id).length,
    player: JSON.parse(JSON.stringify(s.squad.find((p) => p.id === id) ?? null)), // as a save keeps him: no undefined fields
    inPool: s.freeAgents.filter((p) => p.id === id).length,
    built: s.facilities.filter((f) => f.defId === defId).length,
    facilities: s.facilities.map((f) => ({ id: f.id, defId: f.defId, level: f.level, x: f.x, y: f.y })),
    week: `${s.season}:${s.week}:${s.preseason}`,
  };
}, [playerId, FACILITY]);

/** The strip at the top reads `cash`, once it has counted there. */
async function cashShown(page, cash, when) {
  const want = `$${cash.toLocaleString('en-US')}`;
  const strip = '[data-hud="money"] .nrl-resource-number';
  await page.waitForFunction(([sel, text]) => document.querySelector(sel)?.textContent === text, [strip, want])
    .catch(async () => assert.fail(`${when} the strip shows ${await page.locator(strip).textContent()}, not ${want}`));
}

export async function runSignBuildReload(browser) {
  const out = join(OUT_ROOT, 'webkit', 'sign-build-reload');
  mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, userAgent: IPHONE_UA });
  await ctx.addInitScript(() => {
    localStorage.setItem('hoops-sim.iosInstallHintShown', '1');
    // A new club's seed is the clock when its setup opens. This is Recruit Cards' seed: its pool has
    // someone the club can sign. First load only, so the reload runs on the real clock.
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    const now = Date.now;
    Date.now = () => 552321272;
    window.__restoreClock = () => { Date.now = now; };
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`), animations: 'disabled' });
  let step = 'start a career';
  try {
    await page.goto(BASE);
    await setupStep(page);
    await page.evaluate(() => window.__restoreClock());
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await page.locator('.nrl-tutorial').waitFor({ state: 'detached' });
    await toGrounds(page);

    step = 'sign a player';
    await openNav(page, 'recruit');
    await page.locator(`${RECRUIT} [data-recruit-which="canSign"]`).tap();
    const signable = page.locator(`${RECRUIT} [data-recruit-card]:not([aria-disabled])`).first();
    await signable.waitFor();
    const playerId = await signable.getAttribute('data-recruit-card');
    const start = await holdings(page, playerId);
    assert.deepEqual([start.signed, start.inPool, start.built], [0, 1, 0], 'he starts in the pool, and there is no Paddock');
    await signable.tap();
    await page.locator(`${BAR}:not([hidden])`).waitFor();
    const fee = dollars(await page.locator(`${BAR} [data-signbar-fee] strong`).textContent());
    await shot('1-sign-bar');
    await page.locator(`${BAR} .nrl-recruit-sign`).tap();
    await page.locator(`${RECRUIT} [data-recruit-card="${playerId}"]`).waitFor({ state: 'detached' });
    const signed = await holdings(page, playerId);
    assert.deepEqual([signed.signed, signed.inPool], [1, 0], 'signed: in the squad once, out of the pool');
    assert.deepEqual(signed.squad, [...start.squad, playerId].sort(), 'the rest of the squad is untouched');
    assert.equal(start.cash - signed.cash, fee, 'the signing charges the fee on the sign bar');

    step = 'put up a building';
    await toGrounds(page);
    await cashShown(page, signed.cash, 'after the signing');
    await openNav(page, 'build');
    await page.locator(`[data-build-card="${FACILITY}"]`).tap();
    await page.locator(`[data-place-facility="${FACILITY}"]`).tap();
    const go = page.locator(`${PLACEMENT} [data-place-go]`);
    await go.waitFor();
    const price = dollars(await go.textContent());
    await shot('2-build-here');
    await go.tap(); // the ghost starts on a free plot (#395)
    await page.locator(PLACEMENT).waitFor({ state: 'detached' });
    const before = await holdings(page, playerId);
    assert.equal(before.built, 1, 'built once');
    assert.equal(signed.cash - before.cash, price, 'the building charges the price on Build here');
    await cashShown(page, before.cash, 'after the building');

    step = 'reload and Continue';
    await page.reload();
    await page.locator('[data-nrl-continue-1]').tap();
    await page.locator('.nrl-dock').waitFor();
    const after = await holdings(page, playerId);
    assert.deepEqual(after, before, 'the career after the reload');
    assert.deepEqual([after.signed, after.inPool, after.built, after.cash], [1, 0, 1, start.cash - fee - price], 'one player, one building, each paid for once');
    await cashShown(page, after.cash, 'after the reload');
    await openNav(page, 'build');
    await page.locator(`[data-build-card="${FACILITY}"]`, { hasText: 'Built' }).waitFor();
    await shot('3-built-after-reload');
    await openNav(page, 'squad');
    const row = page.locator(`[data-screen-key="squad"] [data-player-open="${playerId}"]`);
    await row.first().waitFor();
    assert.equal(await row.count(), 1, 'one row for him in Squad');
    await row.scrollIntoViewIfNeeded();
    await shot('4-squad-after-reload');
    assert.deepEqual(errors, [], 'no page errors');
    console.log(`ok sign, build, reload 844x390: $${fee} fee and $${price} building charged as shown; player, building and $${after.cash} kept`);
    return 0;
  } catch (error) {
    console.log(`FAIL sign, build, reload 844x390 (${step}) — ${error.message}`);
    await shot('failure').catch(() => {});
    return 1;
  } finally {
    await ctx.close();
  }
}
