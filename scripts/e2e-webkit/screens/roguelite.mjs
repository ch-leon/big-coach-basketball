import { showOpeningLibrary, skipOpeningReveal } from './rogueliteOpening.mjs';
import { checkRogueliteStart } from './rogueliteStart.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, IPHONE_UA, OUT_ROOT, confirmStartingLeague, openNav, openLeaguePanel, setupStep, toGrounds } from '../common.mjs';

const PACK = '[data-opening-pack-card]';

// Use the ordinary Local club before the academy fixture replaces its save.
// The E2E hook resolves each card through the production match-pick gates.
async function checkSponsorCards(page, out) {
  await page.locator('.nrl-in-play-screen .nrl-screen-x').tap();
  await page.setViewportSize({ width: 667, height: 375 });
  await page.evaluate(() => {
    document.documentElement.dataset.textSize = 'larger';
    document.documentElement.style.setProperty('--nrl-text-scale', '1.3');
  });
  const fits = async locator => {
    await locator.scrollIntoViewIfNeeded();
    assert.ok(await locator.evaluate(node => {
      const box = node.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
    }), 'The deal must fit the phone without horizontal scrolling');
  };
  const pick = page.locator('[data-card-pick]');
  for (const [id, dollars] of [
    ['cleanSheet', '20,000'], ['travellingFans', '12,000'], ['packedHill', '16,000'], ['keepThemQuiet', '12,000'],
    ['benchSpark', '16,000'], ['localDerby', '12,000'], ['steadyHands', '12,000'], ['acrossThePark', '16,000'],
  ]) {
    assert.equal(await page.evaluate(card => window.__nrlShowCardWeek(card), id), null);
    const face = pick.locator(`[data-card-id="${id}"]`);
    await face.tap();
    const terms = face.locator('.nrl-cardpart-effect');
    assert.ok((await terms.textContent()).includes(`Pays $${dollars}`), id);
    assert.match(await face.locator('.nrl-cardpart-facts').textContent(), /W\d+ · (Home|Away) v /);
    if (id === 'localDerby') assert.match(await face.textContent(), /Broken Hill Brollys/);
    await fits(face.locator('.nrl-cardpart-facts'));
    await fits(terms);
    const play = pick.locator('[data-card-play-now]');
    assert.ok(await play.isEnabled(), id);
    assert.ok((await play.boundingBox()).height >= 44);
    if (id === 'steadyHands') await page.screenshot({ path: join(out, 'sponsor-terms.png'), animations: 'disabled' });
  }
  await pick.getByRole('button', { name: 'Play Across the Park now' }).tap();
  await pick.waitFor({ state: 'detached' });
  await page.locator('[data-tray-in-play]').tap();
  const active = page.locator('[data-active-sponsor]');
  assert.match(await active.textContent(), /Best game 0 of 3 try scorers.*3 matches left/);
  await page.locator('.nrl-toast').filter({ hasText: 'Across the Park deal started' }).waitFor({ state: 'detached' });
  await fits(active);
  await page.screenshot({ path: join(out, 'sponsor-progress.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 844, height: 390 });
}

export async function runRoguelite(browser) {
  await checkRogueliteStart(browser);
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, reducedMotion: 'reduce',
    hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
  });
  await context.addInitScript(() => {
    if (location.protocol === 'about:') return;
    localStorage.setItem('hoops-sim-labs', JSON.stringify({ visible: true, on: { 'card-week': true }, hintsSeen: [] }));
    localStorage.setItem('hoops-sim.iosInstallHintShown', '1');
    for (const id of ['assistantCoach', 'analyst', 'welfareManager', 'directAttackCoach', 'cashInjection',
      'playmaker', 'finisher', 'lastLine', 'wreckingBall', 'capBoost', 'training:strength', 'training:stamina'])
      localStorage.setItem('hoops-sim-roguelite-card:' + id, '1');
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  try {
    await page.goto(BASE);
    await setupStep(page);
    await page.locator('[data-nrl-roguelite]').check();
    const academy = page.locator('[data-starting-academy]');
    assert.equal(await academy.isDisabled(), true);
    assert.match(await academy.locator('..').textContent(), /aged 21 or under who each start 6 regular-season matches/i);
    const pin = page.locator('[data-pin-academy]');
    await pin.tap();
    assert.equal(await pin.getAttribute('aria-pressed'), 'true');
    await page.locator('[data-nrl-start]').tap();
    await skipOpeningReveal(page);
    await page.locator(PACK).first().waitFor();
    assert.equal(await page.locator(PACK).count(), 8);
    const readPack = () => page.locator(PACK).evaluateAll(cards => cards.map(card => card.dataset.openingPackCard));
    const pack = await readPack();
    await showOpeningLibrary(page);
    const library = page.locator('[data-opening-library-card]').first();
    const selected = await library.getAttribute('data-opening-library-card');
    await library.tap();

    await page.reload();
    await page.locator('[data-nrl-continue-1]').tap();
    await skipOpeningReveal(page);
    await page.locator(PACK).first().waitFor();
    assert.deepEqual(await readPack(), pack);
    await showOpeningLibrary(page);
    assert.equal(await page.locator(`[data-opening-library-card="${selected}"]`).getAttribute('aria-pressed'), 'true');
    await page.locator('[data-opening-confirm]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await toGrounds(page);
    // #1278: the first-five record sits in "The board wants" on SEASON ▸ Ladder, behind the Board chip (#1378, #1651).
    await openNav(page, 'ladder');
    await openLeaguePanel(page, 'board');
    const firstFive = page.locator('[data-opening-record]');
    assert.match(await firstFive.textContent(), /League start · 0\/5.*Win your first 5 League games/);
    await toGrounds(page);
    await page.locator('[data-tray-in-play]').tap();
    await page.locator('[data-opening-card]').first().waitFor();
    assert.equal(await page.locator('[data-opening-card]').count(), 9);
    await page.locator('[data-opening-card]').first().tap();
    await page.locator('[data-cards-screen]').getByRole('button', { name: 'Discard', exact: true }).tap();
    assert.equal(await page.locator('[data-opening-card]').count(), 8);
    const beforeFinal = await page.evaluate(() => JSON.stringify(window.__nrlState()));
    const out = join(OUT_ROOT, 'webkit', 'roguelite');
    mkdirSync(out, { recursive: true });
    await checkSponsorCards(page, out);
    const folder = mkdtempSync(join(tmpdir(), 'nrl-e2e-academy-'));
    let staged;
    try {
      const source = join(folder, 'before.json');
      const destination = join(folder, 'finals.json');
      writeFileSync(source, beforeFinal);
      const scenario = spawnSync(process.execPath,
        [fileURLToPath(import.meta.resolve('vite-node/cli')), '--script', 'scripts/e2e-webkit/fixtures/academy.ts', source, destination],
        { encoding: 'utf8' });
      assert.equal(scenario.status, 0, scenario.stderr);
      staged = readFileSync(destination, 'utf8');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
    await page.addInitScript(save => {
      const marker = 'e2e-academy-season-staged';
      if (sessionStorage.getItem(marker)) return;
      localStorage.setItem('hoops-sim-save-slot-1', save);
      localStorage.removeItem('hoops-sim-save-meta-1');
      sessionStorage.setItem(marker, '1');
    }, staged);
    await page.reload();
    const slot = page.locator('[data-nrl-slot-1]');
    await slot.waitFor();
    const continueCareer = page.locator('[data-nrl-continue-1]');
    assert.equal(await continueCareer.count(), 1, await slot.textContent());
    await continueCareer.tap();
    // Continue can paint the loader before the tab registry is mounted.
    await page.locator('.nrl-dock').waitFor();
    await page.locator('[data-nrl-league-loading]').waitFor({ state: 'detached' });
    // #1378: the academy goal sits atop SEASON ▸ Ladder now (it was a grounds chip).
    await openNav(page, 'ladder');
    await openLeaguePanel(page, 'board'); // the academy goal sits in the board block, behind its chip (#1651)
    const tracker = page.locator('[data-academy-progress]');
    await tracker.waitFor();
    assert.match(await firstFive.textContent(), /Perfect start · 5–0/);
    await firstFive.scrollIntoViewIfNeeded();
    assert.ok(await firstFive.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.screenshot({ path: join(OUT_ROOT, 'webkit', 'roguelite', 'perfect-start.png'), animations: 'disabled' });
    assert.match(await tracker.textContent(), /Qualified for finals.*2\/2 juniors at 6 starts/s);
    await toGrounds(page);
    await page.locator('[data-hud="advance"]').tap();
    const award = page.locator('[data-academy-review]');
    await award.waitFor();
    assert.match(await award.textContent(), /Academy Club unlocked for new roguelite careers/);
    assert.equal(await page.evaluate(ids => ids.every(id => localStorage.getItem('hoops-sim-roguelite-card:' + id) === '1'), pack), true);
    await award.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(out, 'academy-unlocked.png'), animations: 'disabled' });

    await page.reload();
    await page.locator('[data-nrl-new-2]').tap();
    await setupStep(page);
    await page.locator('[data-nrl-roguelite]').check();
    assert.equal(await academy.isEnabled(), true);
    await page.locator('[data-nrl-mick-preset="thin"]').tap();
    assert.equal(await page.locator('[data-nrl-mick-preset="thin"]').getAttribute('aria-pressed'), 'true');
    await academy.tap();
    assert.equal(await academy.getAttribute('aria-pressed'), 'true');
    const silverCity = page.locator('[data-nrl-mick-preset]');
    assert.equal(await silverCity.count(), 3);
    assert.equal(await page.locator('[data-nrl-mick-preset]:enabled').count(), 0);
    assert.equal(await page.locator('[data-nrl-mick-preset="local"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-nrl-start]').tap();
    await skipOpeningReveal(page);
    await page.locator(PACK).first().waitFor();
    assert.deepEqual(await page.evaluate(() => {
      const state = window.__nrlState();
      return [state.roguelite.startingClub, state.squad.length, state.staff[0].role];
    }), ['academy', 17, 'assistantCoach']);
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
  return 0;
}
