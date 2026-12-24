import assert from 'node:assert/strict';
import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { advanceOnce, BASE, confirmStartingLeague, IPHONE_UA, leaveFullTimeForClub, openNav, OUT_ROOT, setupStep, skipFromPill, toGrounds } from '../common.mjs';

const viewport = { width: 844, height: 390 };
const report = '[data-week-start]';
const squadPoints = '.nrl-dock [data-squad-points]';
const effects = '.nrl-week-effects';

async function settle(page) {
  if (await advanceOnce(page) !== 'match') return;
  await skipFromPill(page);
  await page.locator('.nrl-mo-ft [data-back-to-club]').waitFor({ timeout: 120000 });
  await leaveFullTimeForClub(page);
}

export async function runWeekStart(browser) {
  const out = join(OUT_ROOT, 'webkit', 'week-start');
  mkdirSync(out, { recursive: true });
  let failures = 0;
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const context = await browser.newContext({
      viewport, reducedMotion, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
      ...(reducedMotion === 'no-preference' ? { recordVideo: { dir: out, size: viewport } } : {}),
    });
    await context.addInitScript(() => {
      localStorage.setItem('hoops-sim.iosInstallHintShown', '1');
      const animate = Element.prototype.animate;
      window.weekAnimations = [];
      window.weekPortraits = [];
      Element.prototype.animate = function (...args) {
        const effect = animate.apply(this, args);
        const counters = [...document.querySelectorAll('.nrl-resource-number')].map(node => node.textContent);
        window.weekAnimations.push({ effect, counters, at: performance.now() });
        return effect;
      };
      document.addEventListener('load', ({ target }) => {
        if (!(target instanceof HTMLImageElement) || !target.matches('.nrl-week-effects .nrl-cardpart-portrait')) return;
        const piece = target.closest('.nrl-card-motion-piece');
        const rise = window.weekAnimations.find(({ effect }) => effect.id === 'week-level-rise' && effect.effect.target === piece)?.effect;
        if (rise) {
          window.weekPortraits.push({ width: target.naturalWidth, loadedAt: rise.currentTime ?? 0, riseAt: rise.effect.getTiming().delay });
        }
      }, true);
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const video = page.video();
    try {
      await page.goto(BASE);
      await setupStep(page);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      const strip = page.locator('.nrl-resource-strip');
      await strip.waitFor();
      assert.deepEqual(await strip.locator('[data-resource]').evaluateAll(nodes => nodes.map(node => node.dataset.resource)),
        ['cash', 'electrolytes', 'smarts', 'snags']);
      assert.equal(await page.locator('.nrl-dock [data-hud="money"]').count(), 0);
      await openNav(page, 'squad');
      const sheet = await page.locator('.nrl-screen-region').boundingBox();
      const bar = await strip.boundingBox();
      assert.ok(sheet.y >= bar.y + bar.height, 'Squad sheet starts below the resource strip');
      await openNav(page, 'club');
      // The second slot is a rest. Plant one level-up there so the match's moment XP
      // cannot add a second recipient or make the badge assertion seed-dependent.
      await page.evaluate(() => { window.__nrlState().settings.weekSummary = false; });
      await settle(page);
      await openNav(page, 'build');
      await page.locator('[data-build-layout="list"]').tap();
      await page.locator('[data-screen-key="build"] [data-facility="trainingPaddock"]').tap();
      await page.locator('.nrl-placebar [data-place-go]').tap();
      const paddock = await page.evaluate(() => window.__nrlState().facilities.find(f => f.defId === 'trainingPaddock').id);
      await page.waitForFunction(id => {
        const sprite = window.__nrlGame.scene.getScene('Grounds').facilitySprites.get(id);
        return sprite?.alpha === 1 && sprite.scaleX === 1;
      }, paddock);
      const player = await page.evaluate(() => {
        const state = window.__nrlState();
        // The paddock went up on the free plot nearest the middle of the view. Plant these on others.
        const taken = state.facilities.filter(f => f.y === 13).map(f => f.x);
        const free = [13, 20, 24, 28].filter(x => !taken.includes(x));
        for (const [i, defId] of ['videoRoom', 'canteen', 'sponsorBoard'].entries()) {
          state.facilities.push({ id: `payout-${i + 1}`, defId, x: free[i], y: 13, level: 1 });
        }
        state.squad.forEach(p => { p.xp = 0; p.unspentPoints = 0; });
        const p = state.squad.find(p => p.id === state.lineup.starters[0]);
        p.xp = 99.9; // A level is due even if this player was injured in the trial.
        state.settings.weekSummary = true;
        delete state.settings.spendPointsMyself;
        // Park an unanswered card, so the ✉ inbox is its red pill through the payout (#1378). It is
        // not due for weeks, so the advance ignores it.
        state.eventDeck.pending.push({ id: 'week-start-panel', cardId: 'fanDay', season: state.season, week: state.week, expiresAt: 10000 });
        return p.id;
      });
      await openNav(page, 'squad');
      await openNav(page, 'club');

      const notices = page.locator('.nrl-toast-lane');
      // #1378: the grounds carry no chip column to clear during the payout any more.
      assert.equal(await page.locator('.nrl-hub-chips').count(), 0, 'The grounds mount no chip column');
      await page.evaluate(() => window.__nrlNotify({ text: 'Already waiting at Week Start', kind: 'info' }));
      await settle(page);
      if (reducedMotion === 'no-preference') {
        await page.locator(effects).waitFor();
        assert.equal(await notices.isVisible(), false, 'An existing toast waits during the payout');
        const beats = await page.evaluate(() => window.weekAnimations.map(({ effect: a, counters }) => {
          const { duration, delay } = a.effect.getTiming();
          return [a.id, duration, counters, delay, a.effect.target.textContent];
        }));
        const chip = beats.find(([id, duration]) => id === 'week-chip' && duration >= 180);
        assert.ok(chip);
        assert.equal(chip[2][1], '0', 'The Protein count waits for the flight to land');
        const labels = beats.filter(([id]) => id === 'week-income-label');
        const buildings = labels.slice(0, 3);
        assert.equal(buildings.length, 3);
        for (let i = 1; i < buildings.length; i++) {
          assert.ok(buildings[i][3] - buildings[i - 1][3] >= 200, 'Give each building at least 200ms before the next fires');
        }
        const cash = labels.find(([, , , , label]) => label.includes('$'));
        assert.ok(cash, 'Seeded week has a cash beat');
        assert.ok(cash[3] > Math.max(...labels.filter(label => label !== cash).map(label => label[3])) + 400,
          'Cash waits until the resource counters have settled');
        assert.ok(beats.some(([id, duration]) => id === 'week-income-flight' && duration >= 600));
        assert.ok(beats.some(([id, duration]) => id === 'week-level-stamp' && duration >= 200));
        const stamp = beats.find(([id]) => id === 'week-level-stamp');
        const squadFlight = beats.find(([id]) => id === 'week-level-flight');
        assert.ok(squadFlight[3] - stamp[3] - stamp[1] >= 450, 'The level stamp is readable before the card flies');
        await page.waitForFunction(id => {
          const sprite = window.__nrlGame.scene.getScene('Grounds').facilitySprites.get(id);
          return sprite?.scaleX > 1 && sprite.scaleY < 1;
        }, paddock, { timeout: 4000 });
        const firstLanding = () => window.weekAnimations.find(({ effect }) => effect.id === 'week-slot-glow'
          && effect.effect.target.dataset.resource === 'electrolytes');
        await page.waitForFunction(firstLanding);
        const countAt = await page.evaluate(firstLandingSource => {
          const chip = window.weekAnimations.find(({ effect }) => effect.id === 'week-chip');
          const landing = window.weekAnimations.find(({ effect }) => effect.id === 'week-slot-glow'
            && effect.effect.target.dataset.resource === firstLandingSource);
          return landing.at - chip.at;
        }, 'electrolytes');
        assert.ok(countAt >= 1500 && countAt < 1840, 'Protein starts counting with the leading icon (got ' + countAt + ' ms)');
      }
      await page.locator(report).waitFor();
      // The four-second hold starts with the receipt, before the checks below.
      const receiptSeen = await page.evaluate(() => performance.now());
      if (reducedMotion === 'no-preference') {
        const portrait = await page.evaluate(() => window.weekPortraits[0]);
        assert.ok(portrait?.width > 0 && portrait.loadedAt < portrait.riseAt, 'The player portrait is ready before the level card rises');
        const payoutFinished = await page.evaluate(() => {
          const flight = window.weekAnimations.find(({ effect }) => effect.id === 'week-level-flight');
          const receipt = window.weekAnimations.find(({ effect }) => effect.id === 'week-receipt');
          const { delay, duration } = flight.effect.effect.getTiming();
          return receipt.at - flight.at >= delay + duration;
        });
        assert.ok(payoutFinished, 'The receipt waits for the level card to arrive at Squad');
      }
      await page.evaluate(() => window.__nrlNotify({ text: 'Arrived during the receipt', kind: 'info' }));
      assert.equal(await notices.isVisible(), false, 'New notices wait until the receipt closes');
      assert.equal(await strip.isVisible(), true);
      assert.equal(await page.locator('.nrl-dock').isVisible(), true);
      assert.equal(await page.evaluate(id => window.__nrlGame.scene.getScene('Grounds').facilitySprites.get(id)?.scaleX, paddock), 1);
      assert.equal(await page.locator('[data-week-summary]').count(), 0);
      assert.equal(await page.locator(effects).count(), 0);
      assert.match(await page.locator(report).textContent(), /The club made 4 Protein, 4 Electrolytes and [1-9]\d* Snags\./);
      assert.match(await page.locator(report).textContent(), /1 point to spend/);
      assert.equal(await page.locator(squadPoints).textContent(), '1');
      const badge = await page.locator(squadPoints).boundingBox();
      const tab = await page.locator('.nrl-dock [data-screen="squad"]').boundingBox();
      assert.ok(
        badge && tab && badge.x >= tab.x && badge.y >= tab.y
          && badge.x + badge.width <= tab.x + tab.width && badge.y + badge.height <= tab.y + tab.height,
        'The full stat-point badge fits inside the Squad tab',
      );
      const balances = await page.evaluate(() => {
        const s = window.__nrlState();
        return [s.money, s.clubLoop.electrolytes, s.clubLoop.smarts, s.clubLoop.snags];
      });
      const shown = await strip.locator('.nrl-resource-number').allTextContents();
      assert.deepEqual(shown.map(t => Number(t.replace(/[^0-9-]/g, ''))), balances);
      if (reducedMotion === 'reduce') {
        const animations = await page.evaluate(() => window.weekAnimations.map(({ effect: a }) => a).filter(a => a.id.startsWith('week-')).map(a => a.effect.getKeyframes()));
        assert.ok(animations.flat().every(frame => !frame.transform && !frame.offsetPath), 'Reduced motion uses opacity only');
      }
      await page.waitForFunction(seen => performance.now() - seen >= 3000, receiptSeen);
      assert.equal(await page.locator(report).isVisible(), true, 'The receipt stays readable past the old timeout');
      assert.equal(await notices.isVisible(), false);
      if (video) await page.waitForTimeout(500); // Keep the receipt readable in the recording.
      if (reducedMotion === 'reduce') {
        await page.locator(report).waitFor({ state: 'detached' });
        await openNav(page, 'squad');
        assert.equal(await page.locator(`[data-row-player="${player}"] .nrl-squad-banked`).textContent(), '+1');
        await page.locator('.nrl-screen-region [data-squad-view="cards"]').tap();
        const card = page.locator(`[data-squad-card="${player}"]`);
        assert.equal(await card.locator('.nrl-squad-banked').textContent(), '+1');
        await page.getByRole('button', { name: 'Show 1 player with stat points to spend' }).tap();
        assert.equal(await page.locator('[data-squad-card]').count(), 1);
        await page.screenshot({ path: join(out, 'squad-stat-points-844x390.png'), animations: 'disabled' });
        await card.tap();
        await page.locator('[data-spend-open]').tap();
      } else {
        await page.locator(`[data-week-spend="${player}"]`).tap();
      }
      await page.locator(`[data-player-page="${player}"] [data-spend-stat]:enabled`).first().tap();
      assert.equal(await page.locator(squadPoints).count(), 0);
      await page.locator('.nrl-player-modal [data-back]').tap();
      if (reducedMotion === 'reduce') {
        assert.equal(await page.locator('[data-squad-card]').count(), 0);
        await page.getByText('No players have stat points to spend.').waitFor();
      }
      await openNav(page, 'club');
      await page.locator('[data-nav-inbox][data-inbox-pending]').waitFor(); // the parked card: the ✉ pill (#1378)
      await notices.getByText('Already waiting at Week Start', { exact: true }).waitFor();
      await notices.getByText('Arrived during the receipt', { exact: true }).waitFor();

      await settle(page);
      if (reducedMotion === 'no-preference') {
        await page.locator(effects).waitFor();
        await page.locator('.nrl-dock [data-screen="squad"]').tap();
        await page.locator('.nrl-screen-region').waitFor();
        assert.equal(await page.locator(effects).count(), 0, 'The tap skips motion and opens the tab');
        await openNav(page, 'club');
        // Keep the report gate closed while the week settles, as when a dock menu is open.
        await page.evaluate(() => {
          const gate = document.createElement('span');
          gate.id = 'week-start-test-menu';
          gate.hidden = true;
          gate.setAttribute('data-nav-more', '');
          gate.setAttribute('aria-expanded', 'true');
          document.body.append(gate);
          const player = window.__nrlState().squad.find(p => p.id === window.__nrlState().lineup.starters[0]);
          player.xp = 99.9;
        });
        await settle(page);
        await page.waitForFunction(() => {
          const shown = document.querySelector('[data-resource="electrolytes"] .nrl-resource-number').textContent;
          return Number(shown) === window.__nrlState().clubLoop.electrolytes;
        }, null, { timeout: 2200 });
        assert.equal(await page.locator(report).count(), 0, 'Balances catch up while the menu blocks the receipt');
        await openNav(page, 'build');
        // Only the first queued toast shows. On a slow runner the week's own notices can still be
        // queued here, so let them play out before adding this one, and give it longer to show.
        await page.waitForFunction(() => !document.querySelector('.nrl-toast-lane')?.children.length, null, { timeout: 60000 })
          .catch(() => {});
        await page.evaluate(() => window.__nrlNotify({ text: 'Build feedback while the receipt waits', kind: 'info' }));
        await notices.getByText('Build feedback while the receipt waits', { exact: true }).waitFor({ timeout: 45000 });
        await openNav(page, 'club');
        assert.equal(await notices.isVisible(), false, 'Returning to the grounds puts the notice on hold again');
        await page.locator('#week-start-test-menu').evaluate(node => node.remove());
        await page.locator(effects).waitFor();
        await page.setViewportSize({ width: 844, height: 379 });
        await page.waitForFunction(() => innerHeight === 379);
        assert.equal(await page.locator(report).count(), 0, 'A small Safari-height change does not skip the motion');
        assert.equal(await page.locator(effects).count(), 1);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator(report).waitFor({ state: 'attached', timeout: 2000 });
        await page.setViewportSize(viewport);
        await page.locator(report).waitFor({ timeout: 2000 });
        assert.equal(await page.locator(effects).count(), 0, 'A real rotation finishes the motion');
        assert.match(await page.locator(report).textContent(), /point[s]? to spend/, 'Resize preserves the receipt action');
      } else {
        await page.locator(report).waitFor();
        await page.locator(report).waitFor({ state: 'detached' });
      }
      const paid = await page.evaluate(() => {
        const { electrolytes, smarts, snags } = window.__nrlState().clubLoop;
        return { electrolytes, smarts, snags };
      });
      await page.reload();
      await page.locator('[data-nrl-continue-1]').tap();
      await page.locator('.nrl-dock').waitFor();
      await page.locator('[data-nrl-league-loading]').waitFor({ state: 'detached' });
      assert.deepEqual(await page.evaluate(() => {
        const { electrolytes, smarts, snags } = window.__nrlState().clubLoop;
        return { electrolytes, smarts, snags };
      }), paid);
      if (reducedMotion === 'no-preference') {
        await page.evaluate(() => {
          const state = window.__nrlState();
          state.facilities.length = 0;
          window.weekAnimations.length = 0;
        });
        await settle(page);
        await page.locator(effects).waitFor();
        const labelDelays = await page.evaluate(() => window.weekAnimations
          .filter(({ effect }) => effect.id === 'week-income-label')
          .map(({ effect }) => [effect.effect.target.textContent, effect.effect.getTiming().delay]));
        const snags = labelDelays.find(([label]) => !label.includes('$'));
        const cash = labelDelays.find(([label]) => label.includes('$'));
        assert.ok(snags && cash && cash[1] - snags[1] >= 400, 'Cash waits for supporter Snags in a week with no producing buildings');
        await page.setViewportSize({ width: 844, height: 485 });
        await page.locator(report).waitFor({ timeout: 2000 });
        assert.equal(await page.locator(effects).count(), 0, 'A large height change settles stale flight targets');
      }
      assert.deepEqual(errors, []);
      console.log(`ok week start 844×390 (${reducedMotion})`);
    } catch (error) {
      failures++;
      console.error(`FAIL week start 844×390 (${reducedMotion}):`, error);
      await page.screenshot({ path: join(out, `failure-${reducedMotion}.png`) }).catch(() => {});
    } finally {
      await context.close();
      if (video) renameSync(await video.path(), join(out, 'week-start-844x390.webm'));
    }
  }
  const cardWeek = await browser.newContext({ viewport, hasTouch: true, isMobile: true, userAgent: IPHONE_UA, reducedMotion: 'reduce' });
  await cardWeek.addInitScript(() => {
    localStorage.setItem('hoops-sim.iosInstallHintShown', '1');
    localStorage.setItem('hoops-sim-labs', JSON.stringify({ visible: true, on: { 'card-week': true }, hintsSeen: [] }));
  });
  const page = await cardWeek.newPage();
  page.setDefaultTimeout(15000);
  try {
    await page.goto(BASE);
    await setupStep(page);
    await page.locator('[data-nrl-card-week]').check();
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await toGrounds(page);
    await page.locator('[data-card-pick] .nrl-screen-x').tap();
    assert.deepEqual(await page.locator('.nrl-resource-slot:visible').evaluateAll(nodes => nodes.map(node => node.dataset.resource)), ['cash']);
    await settle(page);
    const summary = page.locator('[data-week-summary]');
    await summary.waitFor();
    assert.equal(await summary.locator('[data-summary-close]').count(), 1);
    assert.equal(await page.locator(report).count(), 0);
    await summary.locator('[data-summary-close]').tap();
    await page.evaluate(() => {
      for (const chip of document.querySelectorAll('[data-card-pick] .nrl-screen-x')) chip.click();
      window.__nrlNotify({ text: 'Card Week notices are still visible', kind: 'info' });
    });
    await page.locator('.nrl-toast-lane').getByText('Card Week notices are still visible', { exact: true }).waitFor();
    console.log('ok Card Week keeps its weekly summary, notices and cash-only strip at 844×390');
  } catch (error) {
    failures++;
    console.error('FAIL Card Week summary', error);
    await page.screenshot({ path: join(out, 'failure-card-week.png') }).catch(() => {});
  } finally { await cardWeek.close(); }
  return failures;
}
