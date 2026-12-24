// The launch demo's two club weeks (#1321) in a real browser: poster, grounds, Squad,
// Matchday, the semi and, when it is won, the grand final. The seeds fix each attempt,
// not its results, so either branch is a pass and the log says which one was played.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { IPHONE_UA, OUT_ROOT, advanceOnce, leaveFullTimeForClub, log, setMatchSpeed, skipFromPill, watchPage } from '../common.mjs';

const RUN = 'hoops-sim-grand-final-week';
const CLUB = 'hoops-sim-finals:hoops-sim-save-slot-1';
const LIVE = 'hoops-sim-finals:hoops-live-match-1';

export async function playFinalsTrial(browser, url) {
  let failures = 0;
  for (const { width, height, seed, answer, fight } of [
    { width: 844, height: 390, seed: 'daa66d2b', answer: 1, fight: 'skip' }, { width: 568, height: 320, seed: '22222222', answer: 0, fight: 'whistle' }]) {
    const dir = join(OUT_ROOT, 'webkit', 'finals-trial', `${width}x${height}`);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, userAgent: IPHONE_UA, serviceWorkers: 'block' });
    const page = await context.newPage();
    const pageState = watchPage(browser, page);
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
      // The one club event: answered once, and still answered after a reload.
      const event = () => page.evaluate(() => { const s = window.__nrlState(); return [s.reputation, s.boardPatience, s.squad.map(p => p.morale), s.eventDeck.pending.length]; });
      const before = await event();
      assert.equal(before[3], 1);
      await guide.locator('button').tap();
      await page.locator('[data-event-id] .nrl-event-choice').first().waitFor();
      await snap('04-radio');
      await page.locator(`[data-event-choice="${answer}"]`).tap();
      await page.waitForFunction(() => window.__nrlState().eventDeck.pending.length === 0);
      const after = await event();
      if (answer === 0) assert.equal(after[0], before[0] + 2);
      else assert.deepEqual(after[2], before[2].map(m => m + 7));
      await page.waitForTimeout(600); // The debounced save.
      await resume();
      await guide.waitFor();
      assert.deepEqual(await event(), after);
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
      // BIFF at the first real opening. A page closed on it meets the same fight; once the
      // verdict is in, a reload does not offer another.
      const biff = page.locator('.biff');
      const verdict = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).scuffles, LIVE);
      await setMatchSpeed(page, 8);
      await biff.waitFor({ timeout: 90000 });
      assert.equal(await page.locator('[data-hb-skip]').isVisible(), true);
      await snap('05-biff');
      await resume();
      await biff.waitFor({ timeout: 90000 });
      assert.equal((await verdict()).decision, undefined);
      if (fight === 'skip') await page.locator('[data-hb-skip]').tap();
      else {
        await page.locator('[data-hb-start]').tap();
        await page.waitForTimeout(500);
        const controls = page.locator('button[data-biff-guide]');
        if (await controls.isVisible()) await controls.tap();
      }
      await page.locator('[data-hb-continue]').waitFor({ timeout: 45000 });
      await snap('05-biff-verdict');
      const ruling = await verdict();
      assert.ok(ruling.decision);
      await resume();
      await page.waitForSelector('body.nrl-match-active');
      await page.waitForTimeout(2500);
      assert.equal(await biff.count(), 0, 'a settled fight was offered again');
      assert.deepEqual(await verdict(), ruling);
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
        await nrl('gf-board').tap();
        await snap('11-kev');
        await nrl('gf-answer').tap();
        await snap('12-mick');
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
      assert.equal(await page.evaluate(() => [1, 2, 3].some(n => localStorage.getItem('hoops-sim-save-slot-' + n) !== null)), false);
      assert.deepEqual(errors, []);
      log(`ok finals trial ${width}×${height}, seed ${seed}: semi ${won ? 'won, final played' : 'lost, replayed'}`);
    } catch (error) {
      failures++;
      const state = await pageState();
      await snap('error').catch(() => {});
      log(`FAIL finals trial ${width}×${height} ${state}`, error, errors);
    } finally { await context.close(); }
  }
  return failures;
}
