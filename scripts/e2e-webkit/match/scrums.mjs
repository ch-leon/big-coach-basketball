import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, IPHONE_UA, closeWeekSummary, confirmStartingLeague, log, reachProblems, setMatchSpeed, setupStep } from '../common.mjs';

const tray = '.nrl-mo-scrum';
const advance = '.nrl-dock [data-hud="advance"]';
const moves = ['long-ball', 'tap-rambo', 'second-man'];
const phone = { viewport: { width: 568, height: 320 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA };
const matchState = page => page.evaluate(() => {
  const pb = window.__nrlGame.scene.getScene('Match').playback;
  return { tick: pb.tick, held: pb.scrumDecision, clock: document.querySelector('.nrl-mo-clock')?.textContent,
    speed: pb.getSpeed(), calls: pb.opts.calls };
});

// A phone passes several sim ticks per frame at 8×. Freeze the actual feed/strike for a photograph.
async function holdForPhoto(page, moment) {
  await page.evaluate(part => {
    const pb = window.__nrlGame.scene.getScene('Match').playback;
    const step = pb.runner.onStep;
    pb.runner.onStep = () => {
      step();
      const snap = pb.controlPicture, flight = snap.ball.flight;
      if (pb.controlPhase !== 'scrum' || flight?.via !== 'roll' || snap.tick < flight.startedTick + 3) return;
      if (snap.players.some(p => p.pose === 'scrumHook') !== (part === 'heel')) return;
      pb.runner.onStep = step;
      window.scrumPhoto = part;
      pb.hold();
    };
  }, moment);
}

/** A real career scrum, with the same parked match used for the two possible decisions. */
export async function runScrums(browser) {
  const out = join(OUT_ROOT, 'webkit', 'scrums');
  mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext(phone);
  await ctx.addInitScript(closeWeekSummary);
  await ctx.addInitScript(() => {
    const now = Date.now;
    Date.now = () => 468;
    window.restoreScrumClock = () => { Date.now = now; };
  });
  const page = await ctx.newPage();
  let second;
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(BASE);
    await page.waitForSelector('[data-nrl-clubname]');
    await setupStep(page);
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    // Club ownership/equipment is covered by the Playbook journey; enter Matchday with these three.
    await page.evaluate(plays => {
      window.restoreScrumClock();
      const s = window.__nrlState();
      s.rngSeed = 482; // 23 Dec 2026: was 479; morale on match day left seed 479's match without a feed of ours to call
      s.playbook.owned = [...plays];
      s.lineup.plays = [...plays];
      s.settings.keyMoments = false;
    }, moves);
    await page.locator(advance).tap();
    for (let i = 0; i < 2; i++) {
      const ask = page.locator('[data-confirm-advance], [data-ask-proceed]');
      if (await ask.count()) await ask.first().tap();
    }
    await page.waitForSelector('.nrl-mo-controls', { timeout: 30000 });
    await setMatchSpeed(page, 8);
    await page.waitForFunction(() => {
      if (document.querySelector('.nrl-mo-scrum')) return true;
      document.querySelector('.nrl-mo-plan .nrl-mo-plan-go')?.click();
      if (window.__nrlGame.scene.getScene('Match').finished) throw Error('Fixture ended before an eligible own feed');
      return false;
    }, null, { timeout: 180000 });
    const held = await matchState(page);
    assert.equal(held.held.tick, held.tick);
    assert.equal(held.speed, 8);
    assert.equal(await page.locator('.nrl-mo-tackle').textContent(), 'Your feed · SCRUM');
    assert.deepEqual(await page.locator(tray + ' [data-play]').evaluateAll(tiles => tiles.map(t => t.dataset.play)), held.held.plays);
    assert.ok(!held.held.plays.includes('second-man'));
    await page.waitForTimeout(1000);
    assert.deepEqual(await matchState(page), held);
    assert.deepEqual(await reachProblems(page, tray, [
      ...held.held.plays.map(id => `${tray} [data-play="${id}"]`), '[data-scrum-delegate]', '.nrl-mo-pause', '[data-skip-pill]',
    ]), []);
    const heights = await page.locator(tray + ' button').evaluateAll(tiles => tiles.map(t => t.getBoundingClientRect().height));
    assert.ok(heights.every(h => h >= 44), `Scrum target heights: ${heights.join(', ')}`);
    const bind = await page.evaluate(() => {
      const scene = window.__nrlGame.scene.getScene('Match');
      const cam = scene.cameras.main, canvas = scene.game.canvas.getBoundingClientRect();
      const panel = document.querySelector('.nrl-mo-scrum');
      const packs = scene.playback.sim.phase.packs;
      return scene.playback.controlPicture.players.filter(p => {
        const pack = packs[p.side];
        return [pack.hooker, pack.prop, pack.secondRow].includes(p.slot);
      }).map(p => {
        const sprite = scene.players[p.side][p.slot].sprite;
        const x = canvas.left + (sprite.x - cam.worldView.x) * cam.zoom * canvas.width / cam.width;
        const y = canvas.top + (sprite.y - cam.worldView.y) * cam.zoom * canvas.height / cam.height;
        return { side: p.side, covered: panel.contains(document.elementFromPoint(x, y)), x, y };
      });
    });
    assert.equal(bind.filter(p => p.side === 'home').length, 3);
    assert.equal(bind.filter(p => p.side === 'away').length, 3);
    assert.ok(bind.every(p => !p.covered), `Scrum tray covers a bound player: ${JSON.stringify(bind)}`);
    await page.screenshot({ path: join(out, 'bound-568x320.png') });

    await page.locator('.nrl-mo-pause').tap();
    await page.locator('.nrl-mo-sheet [data-save-exit]').tap();
    await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock');
    const parked = await ctx.storageState();
    await page.locator(advance).tap();
    await page.locator(tray).waitFor();
    assert.deepEqual(await matchState(page), held);
    const chosen = held.held.plays[0];
    await page.locator(`${tray} [data-play="${chosen}"]`).tap();
    await page.locator(tray).waitFor({ state: 'detached' });
    await page.waitForFunction(t => window.__nrlGame.scene.getScene('Match').playback.tick > t, held.tick);
    const coached = await matchState(page);
    assert.equal(coached.speed, 8);
    assert.deepEqual(coached.calls.at(-1), { tick: held.tick + 1, side: held.held.side, call: 'set-play', play: chosen });

    second = await browser.newContext({ ...phone, viewport: { width: 844, height: 390 }, storageState: parked });
    const reopened = await second.newPage();
    reopened.on('pageerror', e => errors.push(e.message));
    await reopened.goto(BASE);
    await reopened.locator('[data-nrl-continue-1]').tap();
    await reopened.locator(tray).waitFor({ timeout: 30000 });
    assert.deepEqual(await matchState(reopened), held);
    await reopened.screenshot({ path: join(out, 'resumed-844x390.png') });
    await holdForPhoto(reopened, 'feed');
    await reopened.getByRole('button', { name: 'Leave to halfback', exact: true }).tap();
    await reopened.locator(tray).waitFor({ state: 'detached' });
    await reopened.waitForFunction(t => window.__nrlGame.scene.getScene('Match').playback.tick > t, held.tick);
    const delegated = await matchState(reopened);
    assert.equal(delegated.speed, 8);
    assert.deepEqual(delegated.calls.at(-1), { tick: held.tick + 1, side: held.held.side, call: 'scrum-delegate' });
    for (const part of ['feed', 'heel']) {
      await reopened.waitForFunction(p => window.scrumPhoto === p, part);
      assert.equal(await reopened.locator('.nrl-mo-tackle').textContent(), 'Your feed · SCRUM');
      await reopened.screenshot({ path: join(out, `${part}-844x390.png`) });
      if (part === 'feed') await holdForPhoto(reopened, 'heel');
      await reopened.evaluate(() => window.__nrlGame.scene.getScene('Match').playback.release());
    }
    await reopened.waitForFunction(() => window.__nrlGame.scene.getScene('Match').playback.controlPhase !== 'scrum');
    assert.deepEqual(errors, []);
    log(`ok  scrums — held at tick ${held.tick} at 8×, parked and resumed, ${chosen} and halfback both played on`);
    return 0;
  } catch (error) {
    await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
    log(`FAIL scrums — ${error.message}`);
    return 1;
  } finally {
    await second?.close();
    await ctx.close();
  }
}
