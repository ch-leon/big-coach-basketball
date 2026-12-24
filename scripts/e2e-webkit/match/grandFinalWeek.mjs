// Launch acceptance (#1328). Fix only the prologue and Local seeds. No score,
// draw, transfer, building, eligibility or save edits. Use the test store.
// Nobody starts the five days any more (#1321, finalsTrial.mjs). These routes play
// a week an older version left behind, which still has to work to its end.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  IPHONE_UA, OUT_ROOT, advanceOnce, closeWeekSummary, leaveFullTimeForClub,
  log, openNav, openLeaguePanel, playSkippedWeek, skipFromPill, startServer, watchPage,
} from '../common.mjs';
import { playFinalsTrial } from './finalsTrial.mjs';

const RUN = 'hoops-sim-grand-final-week';
const SLOT = 'hoops-sim-save-slot-1';

export async function runGrandFinalWeek(browser) {
  const url = await startServer({ commercial: true });
  const runs = process.env.E2E_PROLOGUE_NORMAL === '1'
    ? [{ width: 568, height: 320, seed: 3, option: 1, path: 'normal' }]
    : [{ width: 844, height: 390, seed: 28, option: 0, path: 'fast' },
       // The skip has to lose, so the loss board stays covered. Revision 48 (dummy-half cover, #1762)
       // turned seed 4's skip into a 32–16 win, as revision 46 did seed 2's. Revision 50 (morale on match
       // day: this route goes on the radio, so the Reapers play at 57) did the same to seed 10's; seed 12 loses.
       { width: 568, height: 320, seed: 12, option: 1, path: 'skip' }];
  let failures = await playFinalsTrial(browser, url);
  for (const route of runs) {
    const { width, height, seed, option, path } = route;
    const dir = join(OUT_ROOT, 'webkit', 'grand-final-week', path);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true,
      isMobile: true, userAgent: IPHONE_UA, serviceWorkers: 'block' });
    const page = await context.newPage();
    const pageState = watchPage(browser, page);
    const errors = [];
    const timeline = [];
    const evidence = { ...route, timeline, errors };
    const started = Date.now();
    const mark = stage => timeline.push({ stage, seconds: (Date.now() - started) / 1000 });
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(45000);
    const run = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), RUN);
    const club = () => page.evaluate(key => {
      const s = JSON.parse(localStorage.getItem(key));
      return s && { club: s.clubName, ground: s.groundName, coach: s.coachName, money: s.money, week: s.week,
        building: s.facilities.map(f => f.id), players: s.squad.map(p => p.id), story: s.prologue };
    }, SLOT);
    const visible = (selector, timeout = 45000) => page.waitForSelector(selector, { timeout });
    const snap = async label => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(120);
      await page.screenshot({ path: join(dir, label + '.png') });
      mark(label);
    };
    // A tap must reach a real button. A long sheet may scroll vertically.
    const tap = async selector => {
      const target = page.locator(selector).first();
      await target.waitFor({ state: 'visible' });
      await target.scrollIntoViewIfNeeded();
      const check = () => target.evaluate(button => {
        const r = button.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const prologue = button.closest('.gf-entry, .gf-stop, .gf-local, .gf-reunion, .biff');
        const minimum = prologue ? 44 : 35;
        if (r.left < -1 || r.right > innerWidth + 1 || r.width < minimum || r.height < minimum) {
          return 'bounds ' + JSON.stringify(r);
        }
        const hit = document.elementFromPoint(x, y);
        return button.contains(hit) ? null : 'centre obscured by ' + (hit?.className ?? 'viewport');
      });
      // A club notice may cover the button for a moment: dismiss it or let it expire, then look again.
      let issue = await check();
      for (let i = 0; i < 24 && issue?.includes('obscured by nrl-toast'); i++) {
        await page.locator('.nrl-toast').first().click({ timeout: 1000 }).catch(() => {});
        await page.waitForTimeout(500);
        issue = await check();
      }
      assert.equal(issue, null, selector + ' ' + issue);
      await target.tap();
    };
    const nrl = name => tap('[data-nrl-' + name + ']');
    const gf = name => nrl('gf-' + name);
    const rotateDialog = async (selector, whileCovered) => {
      const button = page.locator(selector);
      const prompt = page.getByRole('alertdialog', { name: 'Turn your phone sideways' });
      const save = await run();
      await button.focus();
      await page.setViewportSize({ width: height, height: width });
      await prompt.waitFor();
      await page.waitForFunction(() => document.activeElement?.matches('.nrl-rotate'));
      await prompt.locator('.nrl-rotate-card').tap();
      assert.equal(await page.locator('dialog:modal').count(), 0, 'covered match dialog is still modal');
      assert.ok(await button.isHidden(), 'covered match control is visible');
      await button.evaluate(el => el.focus());
      assert.equal(await button.evaluate(el => el === document.activeElement), false);
      for (const key of ['Escape', 'Tab', 'Enter', 'Space']) await page.keyboard.press(key);
      assert.deepEqual(await run(), save, 'covered input changed the Grand Final');
      await whileCovered?.();
      await page.setViewportSize({ width, height });
      await prompt.waitFor({ state: 'hidden' });
      await button.waitFor();
      assert.equal(await button.evaluate(el => !!el.closest('dialog:modal') && el === document.activeElement), true,
        'landscape did not restore the focused match control');
      mark('rotated ' + selector);
    };
    const size = async () => {
      if (option) await page.evaluate(() => {
        document.documentElement.style.setProperty('--nrl-text-scale', '1.3');
        document.documentElement.setAttribute('data-text-size', 'larger');
      });
    };
    const biffGuideFits = async () => {
      const [content, room, top] = await page.locator('.biff .guide').evaluate(g => [g.scrollHeight, g.clientHeight, g.scrollTop]);
      assert.ok(content <= room && top === 0, 'BIFF controls overflow: ' + content + ' in ' + room);
    };
    // The first Square up opens the controls. Neither a double tap nor Escape counts as reading them.
    const checkBiffGuide = async () => {
      const seen = () => page.evaluate(() => localStorage.getItem('hoops-sim-biff-guide-seen'));
      const guide = page.locator('.biff .guide');
      // At Larger text the controls' own button opens under this tap, so only the guard stops the second one.
      const scale = await page.evaluate(() => {
        const {style} = document.documentElement;
        const old = style.getPropertyValue('--nrl-text-scale');
        style.setProperty('--nrl-text-scale', '1.3');
        return old;
      });
      const box = await page.locator('[data-hb-start]').boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await Promise.all([page.touchscreen.tap(x, y), page.touchscreen.tap(x, y)]);
      await page.waitForTimeout(500);
      assert.ok(await guide.isVisible(), 'a double tap went through the BIFF controls');
      assert.ok(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-biff-guide]'), [x, y]),
        'the double tap no longer lands on the BIFF controls button');
      await biffGuideFits();
      await snap('07-controls-larger');
      await page.evaluate(old => document.documentElement.style.setProperty('--nrl-text-scale', old), scale);
      await biffGuideFits();
      await page.keyboard.press('Escape');
      await guide.waitFor({ state: 'hidden' });
      assert.equal(await seen(), null, 'Escape marked the BIFF controls as read');
      await page.waitForTimeout(400);
      await tap('[data-biff-help]');
      await page.waitForTimeout(400);
      await tap('[data-biff-guide]');
      assert.equal(await seen(), '1');
      await page.waitForTimeout(1200);
    };
    const resume = async () => {
      await page.reload();
      await visible('[data-nrl-prologue-start]');
      await size();
      await nrl('prologue-start');
    };
    const loadClub = async () => {
      await page.reload();
      await nrl('continue-1');
      await visible('[data-nrl-local]');
      await size();
    };
    try {
      await page.goto(url);
      await visible('[data-nrl-prologue-start]');
      await size();
      await snap('01-entry');
      const free = page.locator('[data-nrl-prologue] .gf-small');
      assert.match(await free.innerText(), /free.*pay once/i);
      assert.ok(await free.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
      await page.fill('[data-nrl-prologue-name]', 'Sam');
      await page.evaluate(([key, seed]) => localStorage.setItem(key, JSON.stringify({
        version: 1, id: seed.toString(16).padStart(8, '0').padEnd(32, '0'), coachName: 'Sam', replay: false, choices: [],
      })), [RUN, seed]);
      await resume();
      for (let day = 0; day < 5; day++) {
        await visible('[data-nrl-gf-day="' + day + '"]');
        if (day === 0) {
          await gf('grounds');
          await snap('02-grounds');
          await gf('return');
        }
        await snap('03-day-' + day);
        const picks = page.locator('.gf-picks');
        assert.ok(await picks.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Choices overflow on day ' + day);
        if (await picks.evaluate(el => el.getBoundingClientRect().bottom > el.parentElement.getBoundingClientRect().bottom)) {
          await picks.scrollIntoViewIfNeeded();
          await snap('03-day-' + day + '-options');
        }
        await gf('choice-' + option);
        assert.deepEqual((await run()).choices, Array(day + 1).fill(option));
        if (day === 2) await resume();
        else await gf('next');
      }
      await visible('[data-nrl-gf-kickoff]');
      await snap('04-team');
      await gf('squad');
      const sheet = await page.locator('.gf-squad').first().innerText();
      assert.ok(sheet.includes(option ? 'Hunter Quartermaine' : 'Angus Rewiti'));
      assert.ok(sheet.includes(option ? 'Deakin Penhallow' : 'Ken Kettledrum'));
      await snap('04-nine');
      await gf('return');
      await gf('playbook');
      const rehearsed = page.locator('[data-nrl-gf-rehearsed]');
      assert.equal(await rehearsed.getAttribute('data-nrl-gf-rehearsed'), option ? 'block-play' : 'second-man');
      assert.ok(await rehearsed.locator('b').evaluate(title => title.getBoundingClientRect().bottom <
        document.querySelector('.gf-story').getBoundingClientRect().bottom), 'The chosen play needs a scroll');
      await snap('04-playbook');
      await gf('return');
      await gf('kickoff');
      await visible('[data-nrl-gf-call]', 90000);
      await snap('05-move');
      if (path === 'fast') await rotateDialog('[data-nrl-gf-play-on]');
      await gf(path === 'normal' ? 'play-on' : 'call');
      if (path === 'skip') {
        // The first tap arms Skip. WebKit can send two taps inside the
        // 300 ms repeat guard, which leaves the coach waiting at half-time.
        await skipFromPill(page);
      } else {
        if (path === 'fast') for (let i = 0; i < 3; i++) await tap('.nrl-mo-speed');
        await visible('[data-nrl-gf-stick]', 420000);
        await snap('06-half');
        await gf(option ? 'stick' : 'switch');
        await visible('[data-hb-start]', 90000);
        await snap('07-surprise');
        if (path === 'fast') await rotateDialog('[data-hb-start]');
        const clock = await page.locator('.nrl-mo-clock').first().textContent();
        if (path === 'normal') {
          // A coach's first BIFF stops on the controls before the clock runs (#1764).
          await tap('[data-hb-start]');
          await visible('.biff[data-mode=intro] [data-biff-guide]');
          await page.waitForTimeout(400); // The guide ignores a double tap's second tap.
          await biffGuideFits();
          await snap('07-controls');
          await tap('[data-biff-guide]');
          await visible('.biff[data-mode=fight]');
          const fightClock = page.locator('.biff .clock');
          await rotateDialog('.biff .clock', async () => {
            const time = await fightClock.textContent();
            await page.waitForTimeout(1100);
            assert.equal(await fightClock.textContent(), time, 'BIFF advanced while covered');
          });
          await tap('[data-biff-punch]');
          await page.waitForFunction(() => {
            const bar = document.querySelector('.biff .player .legs i');
            return bar && bar.style.transform.startsWith('scaleX(0.');
          });
          await tap('[data-biff-block]');
        } else {
          await checkBiffGuide();
          await tap('[data-hb-skip]');
        }
        await visible('[data-hb-continue]');
        assert.equal(await page.locator('.nrl-mo-clock').first().textContent(), clock);
        const decision = (await run()).parked.scuffles.decision;
        assert.ok(decision);
        await snap('08-whistle');
        await tap('[data-hb-continue]');
        await visible('[data-nrl-gf-goal]');
        if (path === 'fast') {
          await resume();
          await gf('kickoff');
          await visible('[data-nrl-gf-goal]', 90000);
          assert.deepEqual((await run()).parked.scuffles.decision, decision);
        }
        await snap('09-penalty');
        await gf(option ? 'goal' : 'tap');
      }
      await visible('[data-nrl-gf-board]', path === 'skip' ? 90000 : 420000);
      assert.equal(await club(), null);
      const result = (await run()).result;
      assert.ok(result);
      evidence.result = result;
      // Fast wins and skip loses, so both the trophy and the loss board stay covered. Revision 46
      // (quick play-the-ball edge, #1630): fast was 15–10, skip was seed 2 at 8–10. Revision 44
      // (goal-line hold, #1629): fast was 34–18 and skip 0–39 (0–33 before #1634's late-lead tighten).
      // Revision 48 (dummy-half cover, #1762): fast was 22–10, skip was seed 4 at 8–24.
      // Revision 50 (morale on match day): fast stays at 50 and is unchanged, skip was seed 10 at 12–22.
      // Revision 51 (kick-off and drop-out chase, #1796): fast was 23–14, skip 4–14. Fast still wins and skip still loses.
      if (path === 'fast') assert.deepEqual([result.scored, result.conceded], [42, 18]);
      if (path === 'skip') assert.deepEqual([result.scored, result.conceded], [6, 26]);
      if (result.won) {
        assert.ok(await page.locator('.gf-cup').evaluate(cup => {
          const copy = document.querySelector('.gf-poster-copy');
          return copy.getBoundingClientRect().right <= cup.getBoundingClientRect().left;
        }), 'The trophy covers the result');
      }
      await snap('10-board');
      await resume();
      assert.deepEqual((await run()).result, result);
      await gf('board');
      await snap('10-kev');
      await gf('answer');
      await snap('11-mick');
      // As in openCupEntry.mjs. Both seeds draw the Reapers in Week 7,
      // at opposite venues. Date.now() >>> 0 is read when the form opens.
      evidence.clubSeed = result.won ? 50 : 24;
      await page.clock.setFixedTime(new Date(573 * 4294967296 + evidence.clubSeed));
      await gf('licence');
      await visible('[data-nrl-clubname]');
      await page.fill('[data-nrl-clubname]', 'Toowoomba Bandits');
      await page.fill('[data-nrl-groundname]', 'The Patch');
      await nrl('next');
      await nrl('start');
      await visible('[data-nrl-local-build]');
      await size();
      await page.waitForTimeout(2100);
      await snap('12-local');
      assert.equal(await page.locator('.gf-local-ground.nrl-toast-reserve, .nrl-toast-lane:not([hidden]) .nrl-toast').count(), 0);
      const start = await club();
      assert.equal(start.story.ending, result.won ? 'champion' : 'sacked');
      assert.equal(start.coach, 'Sam');
      assert.equal(start.building.length, 0);
      assert.equal(start.week, 1);
      for (const step of option ? ['sign', 'build'] : ['build', 'sign']) {
        assert.equal(await page.locator('[data-nrl-paywall]').count(), 0);
        await nrl('local-' + step);
        await visible('.gf-local-choice');
        await snap('13-' + step);
        await tap('.gf-local-choice');
        const saved = await club();
        assert.ok(saved.story[step === 'build' ? 'firstFacility' : 'firstSigning']);
        if (!saved.story.firstSigning || !saved.story.firstFacility) {
          await loadClub();
          assert.deepEqual(await club(), saved);
        }
      }
      // Nothing is offered until the coach asks to play on, straight away or after a reload.
      await visible('[data-nrl-local-play-on]');
      assert.equal(await page.locator('[data-nrl-paywall]').count(), 0);
      await snap('14-ready');
      await nrl('local-play-on');
      await visible('[data-nrl-paywall]');
      const waiting = await club();
      assert.equal(waiting.club, 'Toowoomba Bandits');
      assert.equal(waiting.ground, 'The Patch');
      assert.deepEqual(waiting.building, [waiting.story.firstFacility]);
      assert.equal(waiting.players.length, start.players.length + 1);
      assert.ok(waiting.players.includes(waiting.story.firstSigning));
      assert.ok(waiting.money < start.money);
      assert.equal(waiting.week, 1);
      await snap('14-offer');
      const later = page.locator('[data-nrl-paywall-later]');
      assert.ok(await later.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
      }), 'Not now should be visible without a scroll');
      await nrl('paywall-later');
      await visible('[data-nrl-local-play-on]');
      assert.equal(await page.locator('[data-nrl-paywall]').count(), 0);
      await nrl('local-exit');
      await nrl('continue-1');
      await nrl('local-play-on');
      await visible('[data-nrl-paywall]');
      assert.deepEqual(await club(), waiting);
      await nrl('paywall-replay');
      await nrl('prologue-start');
      await visible('[data-nrl-finals-guide]:not([hidden])');
      assert.equal((await run()).replay, true);
      await loadClub();
      assert.deepEqual(await club(), waiting);
      await nrl('local-play-on');
      await nrl('paywall-restore');
      await visible('.nrl-paywall-status:not(:empty)');
      assert.deepEqual(await club(), waiting);
      if (path === 'skip') {
        // The test storefront now recognises the owner. Only Restore
        // can update the still-unowned session's cached answer.
        await page.evaluate(() => localStorage.setItem('hoops-sim-entitlements-stub', 'standard'));
        await nrl('paywall-restore');
      } else await nrl('paywall-buy="standard"');
      await page.waitForSelector('[data-nrl-local]', { state: 'detached' });
      assert.deepEqual(await club(), waiting);
      await snap('15-unlocked');
      await tap('[data-hud="advance"]');
      await visible('.nrl-mo-controls', 90000);
      const restart = page.locator('.nrl-mo-restart [data-restart-lane="middle"]');
      if (await restart.isVisible()) await restart.tap();
      await tap('.nrl-mo-controls [data-pause]');
      await tap('.nrl-mo-sheet [data-skip]');
      await visible('.nrl-mo-ft [data-back-to-club]', 90000);
      await page.waitForFunction(() => window.__nrlState().week === 2);
      assert.equal((await club()).week, 2);
      await snap('16-week-two');
      if (path !== 'normal') {
        await page.evaluate(closeWeekSummary);
        await leaveFullTimeForClub(page);
        for (let i = 2; i < 6; i++) await playSkippedWeek(page);
        assert.equal((await club()).week, 6);
        await openNav(page, 'fixtures');
        await openLeaguePanel(page, 'extras');
        await tap('[data-open-cup-details]');
        await tap('[data-open-cup-action="enter"]');
        await page.locator('.nrl-cup-dialog button').filter({ hasText: 'Close' }).tap();
        await openNav(page, 'club');
        await playSkippedWeek(page);
        assert.equal((await club()).week, 7);
        await openNav(page, 'news');
        const line = result.won ? 'won them a premiership' : 'old board will be watching';
        const news = page.locator('.nrl-news-item').filter({ hasText: line });
        await news.first().waitFor({ state: 'visible' });
        assert.equal(await news.count(), 1);
        await news.scrollIntoViewIfNeeded();
        await snap('17-news');
        await openNav(page, 'club');
        const [kind] = await Promise.all([advanceOnce(page), (async () => {
          const reunion = page.locator('[data-nrl-reunion]');
          const copy = await reunion.innerText();
          assert.ok(copy.includes(line));
          const fixture = result.won ? 'Toowoomba Bandits vs Redcliffe Reapers' : 'Redcliffe Reapers vs Toowoomba Bandits';
          assert.equal(await reunion.getAttribute('aria-label'), fixture);
          await snap('18-reunion');
          assert.equal(await reunion.locator('.nrl-toast-reserve').count(), 0);
          await nrl('reunion-play');
        })()]);
        assert.equal(kind, 'match');
        await skipFromPill(page);
        await leaveFullTimeForClub(page);
        await page.waitForFunction(() => window.__nrlState().week === 8);
        const after = await club();
        assert.equal(after.week, 8);
        assert.ok(after.story.reunion);
        evidence.reunion = after.story.ending;
      }
      // After purchase or restore, a second career can skip the story.
      const saved = await club();
      await page.reload();
      await nrl('new-2');
      await visible('[data-nrl-form-2]');
      assert.equal(await page.locator('[data-nrl-prologue-start]').count(), 0);
      assert.deepEqual(await club(), saved);
      assert.deepEqual(errors, []);
      log(`ok Grand Final Week ${path} ${width}×${height}, seed ${seed}, ${result.scored}–${result.conceded}, ${waiting.story.ending}, saved Week ${(await club()).week}`);
    } catch (error) {
      failures++;
      const state = await pageState();
      evidence.failure = `${error} ${state}`;
      await snap('error').catch(() => {});
      log(`FAIL Grand Final Week ${path} after ${timeline.at(-2)?.stage || 'start'} ${state}`, error, errors);
    } finally {
      writeFileSync(join(dir, 'journey.json'), JSON.stringify(evidence, null, 2));
      await context.close();
    }
  }
  return failures;
}
