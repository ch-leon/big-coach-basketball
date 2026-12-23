// The launch demo's two club weeks (#1321) in a real browser: poster, grounds, Squad,
// Matchday, the semi and, when it is won, the grand final. The seeds fix each attempt,
// not its results, so either branch is a pass and the log says which one was played.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { IPHONE_UA, OUT_ROOT, advanceOnce, leaveFullTimeForClub, log, skipFromPill } from '../common.mjs';

const RUN = 'nrl-sim-grand-final-week';
const CLUB = 'nrl-sim-finals:nrl-sim-save-slot-1';

export async function playFinalsTrial(browser, url) {
  let failures = 0;
  for (const { width, height, seed } of [{ width: 844, height: 390, seed: 'daa66d2b' }, { width: 568, height: 320, seed: '22222222' }]) {
    const dir = join(OUT_ROOT, 'webkit', 'finals-trial', `${width}x${height}`);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, userAgent: IPHONE_UA, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(45000);
    const snap = async label => { await page.waitForTimeout(200); await page.screenshot({ path: join(dir, label + '.png') }); };
    const nrl = name => page.locator(`[data-nrl-${name}]`).first();
    const guide = page.locator('[data-nrl-finals-guide]:not([hidden])');
    const read = key => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
    const club = async () => { const s = await read(CLUB); return [s.week, s.money, s.rngSeed, s.reputation]; };
    /** Close the page and pick the club up from the poster, with nothing settled again. */
    const resume = async () => {
      const before = await club();
      await page.reload();
      await nrl('prologue-start').tap();
      return before;
    };
    try {
      await page.goto(url);
      await page.fill('[data-nrl-prologue-name]', 'Sam');
      await snap('01-poster');
      await nrl('prologue-start').tap();
      await guide.waitFor();
      await page.evaluate(([key, id]) => {
        const run = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify({ ...run, id }));
      }, [RUN, seed.padEnd(32, '0')]);
      await page.reload();
      await nrl('prologue-start').tap();
      await guide.waitFor();
      await snap('02-grounds');
      for (const [screen, heading] of [['squad', 'Squad'], ['lineup', 'Matchday']]) {
        const open = guide.locator('button');
        assert.match(await open.innerText(), new RegExp(heading, 'i'));
        const box = await open.boundingBox();
        assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height, 'the prompt leaves the screen');
        await open.tap();
        await page.locator(`[data-screen-key="${screen}"]`).waitFor();
        await snap(`03-${screen}`);
        await page.locator(`.nrl-nav .nrl-btn[data-screen="${screen}"]`).tap();
        await guide.waitFor();
      }
      assert.equal(await guide.locator('button').count(), 0);

      assert.equal(await advanceOnce(page), 'match');
      const lane = page.locator('.nrl-mo-restart [data-restart-lane="middle"]');
      if (await lane.isVisible()) await lane.tap();
      const coach = page.locator('[data-coach]');
      await page.waitForFunction(() => !/no calls/i.test(document.querySelector('[data-coach]').textContent));
      await coach.tap();
      await snap('04-call');
      await page.keyboard.press('Escape');
      assert.deepEqual(await resume(), await club());
      await page.waitForSelector('body.nrl-match-active');
      await snap('05-resumed');
      await skipFromPill(page);
      await page.locator('.nrl-mo-ft [data-back-to-club]').waitFor({ timeout: 90000 });
      await snap('06-semi-report');
      await leaveFullTimeForClub(page);
      await page.waitForFunction(() => window.__nrlState().week === 25);
      const over = page.locator('[data-nrl-trial-over]');
      const ended = kind => page.waitForSelector(`[data-nrl-trial-over="${kind}"]`);
      const won = await page.evaluate(() => {
        const s = window.__nrlState();
        return s.competitions.instances.some(i => i.season === s.season && i.fixtures.some(f => f.slot === 25 && [f.homeId, f.awayId].includes(s.clubId)));
      });
      if (won) {
        await guide.waitFor();
        assert.equal(await over.count(), 0);
        await snap('07-final-week');
        assert.deepEqual(await resume(), await club());
        await guide.waitFor();
        assert.equal(await advanceOnce(page), 'match');
        await skipFromPill(page);
        await page.locator('.nrl-mo-ft [data-back-to-club]').waitFor({ timeout: 90000 });
        await snap('08-final-report');
        await leaveFullTimeForClub(page);
      }
      await ended(won ? 'final' : 'semi');
      await snap('09-over');
      // Looking around cannot play on: the dock only opens the same card.
      const settled = await club();
      await page.locator('[data-confirm="no"]').tap();
      await page.locator('[data-hud="advance"]').tap();
      await over.first().waitFor();
      await page.locator('[data-confirm="yes"]').tap();
      if (won) {
        await page.locator('[data-nrl-gf-result]').waitFor();
        await snap('10-ending');
        const { result } = await read(RUN);
        assert.equal(await nrl('gf-result').getAttribute('data-nrl-gf-result'), result.won ? 'champion' : 'sacked');
        assert.deepEqual(await club(), settled);
        await nrl('gf-answer').tap();
        await nrl('gf-licence').tap();
        await page.locator('[data-nrl-form-1]').waitFor();
      } else {
        await page.locator('[data-nrl-finals-over="semi"]').waitFor();
        await snap('10-knocked-out');
        await nrl('finals-again').tap();
        await guide.waitFor();
        assert.equal((await club())[0], 24);
        assert.notEqual((await read(RUN)).id.slice(0, 8), seed);
      }
      // Two free weeks: no offer on the way, no career slot written.
      assert.equal(await page.locator('.nrl-paywall').count(), 0);
      assert.equal(await page.evaluate(() => [1, 2, 3].some(n => localStorage.getItem('nrl-sim-save-slot-' + n) !== null)), false);
      assert.deepEqual(errors, []);
      log(`ok finals trial ${width}×${height}, seed ${seed}: semi ${won ? 'won, final played' : 'lost, replayed'}`);
    } catch (error) {
      failures++;
      await snap('error').catch(() => {});
      log(`FAIL finals trial ${width}×${height}`, error, errors);
    } finally { await context.close(); }
  }
  return failures;
}
