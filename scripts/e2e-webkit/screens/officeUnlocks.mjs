// #482, #831, #1075: season-one League CLUB tiles play-through (the Office before #1377); screenshots live in the CI artifact.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { confirmStartingLeague, leagueUnlockProgress, playSkippedWeek, BASE, OUT_ROOT, IPHONE_UA, buildListView, closeWeekSummary, toGrounds, setupStep, openNav } from '../common.mjs';

const HOME_LOCK = 'Opens after your first home game once the trials are done';

async function completedHomeTrial(page) {
  return page.evaluate(() => {
    const s = window.__nrlState();
    return (s.competitions?.instances ?? []).some(i => i.season === s.season
      && i.definition.id.endsWith(':trials')
      && i.fixtures.some(f => f.homeId === s.clubId && f.status === 'completed' && f.result));
  });
}

export async function runOfficeUnlocks(browser) {
  const out = join(OUT_ROOT, 'webkit', 'office-unlocks');
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const [width, height] of [[667, 375], [844, 390]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, userAgent: IPHONE_UA });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const record = { size: `${width}x${height}`, problems: [], rounds: [] };
    page.on('pageerror', (e) => record.problems.push(e.message));
    await page.addInitScript(closeWeekSummary);
    await page.addInitScript(buildListView); // reads the List rows
    const shot = async (tag) => {
      await page.setViewportSize({ width, height });
      // CLUB's tiles (#1377: the tutorial's first tap leaves them up when it is skipped).
      await openNav(page, 'office');
      const tiles = await page.locator('.nrl-nav-sheet [data-screen]').evaluateAll((nodes) => nodes.map((b) => ({ id: b.dataset.screen, locked: b.getAttribute('aria-disabled') === 'true', text: b.textContent, opacity: getComputedStyle(b).opacity })));
      record.rounds.push({ tag, tiles });
      await page.screenshot({ path: join(out, `${width}x${height}-${tag}.png`) });
      await toGrounds(page);
      return tiles;
    };
    const checkCoachsOffice = async (tag, open) => {
      // Coach's Office is a facility under Build. Its separate See calls button
      // is always usable, so check the purchase row and its lock reason instead.
      await openNav(page, 'build');
      const office = page.locator('.nrl-build-row').filter({ has: page.getByText("Coach's Office", { exact: true }) });
      await office.waitFor();
      await office.scrollIntoViewIfNeeded();
      const details = await office.evaluate(row => ({
        buildable: row.getAttribute('data-facility') === 'coachsOffice',
        reason: row.querySelector('.nrl-build-why')?.textContent ?? '',
      }));
      record.rounds.at(-1).coachsOffice = details;
      if (!open && (details.buildable || details.reason !== HOME_LOCK)) {
        record.problems.push(`Coach's Office lacks the home-match lock at ${tag}: "${details.reason}"`);
      }
      // The unlock alone does not guarantee cash to buy it. A funds-only warning
      // is also valid once the home-match lock has gone.
      if (open && !details.buildable && !details.reason.startsWith('Need $')) {
        record.problems.push(`Coach's Office did not unlock at ${tag}: "${details.reason}"`);
      }
      await page.screenshot({ path: join(out, `${width}x${height}-coach-office-${tag}.png`) });
      await toGrounds(page);
    };
    try {
      await page.goto(BASE);
      await setupStep(page);
      await page.locator('[data-nrl-difficulty-easy]').tap();
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      await page.waitForFunction(() => !!window.__nrlState);
      const start = await shot('start');
      const staff = start.find(t => t.id === 'staff');
      if (!staff?.locked || !staff.text.includes('Opens at league round 4')) {
        record.problems.push('Staff did not show its round 4 lock at start');
      }
      for (const id of ['finance', 'contracts']) {
        if (start.find(t => t.id === id)?.locked !== false) {
          record.problems.push(`${id} did not show as available at start`);
          continue;
        }
        await openNav(page, 'office');
        await page.locator(`.nrl-nav-sheet [data-screen="${id}"]`).tap();
        await page.locator(`.nrl-screen-region[data-screen-key="${id}"]`).waitFor();
        await toGrounds(page);
      }
      await checkCoachsOffice('start', false);

      // The dock's balance says Finance at phone landscape (it gives the word up at 620px and
      // under, where the dock's tabs need the room), and still opens Finance at 568×320.
      const financeLabel = page.locator('[data-hud="money"][aria-label$="Tap for Finance"]');
      await financeLabel.waitFor({ state: 'visible' });
      await page.setViewportSize({ width: 568, height: 320 });
      await financeLabel.tap();
      await page.locator('[data-finance-contracts]').tap();
      await page.locator('[data-screen-key="contracts"] [data-contract-renew]').first().waitFor();
      await toGrounds(page);
      await page.setViewportSize({ width, height });

      // Staff opens on league rounds played (#844).
      let homeSeen = false;
      let homeTrialSeen = false;
      for (let i = 0; i < 30 && (await leagueUnlockProgress(page)).round < 12; i++) {
        const before = await leagueUnlockProgress(page);
        console.log(`Office ${width}x${height} playing week ${before.week} (league round ${before.round})`);
        await playSkippedWeek(page);
        const progress = await leagueUnlockProgress(page);
        const state = await page.evaluate(() => window.__nrlState());
        if (!homeTrialSeen && await completedHomeTrial(page)) {
          if (progress.home) record.problems.push('competitive home game preceded the home trial check');
          await shot('home-trial');
          await checkCoachsOffice('home-trial', false);
          homeTrialSeen = true;
        }
        if (!homeSeen && progress.home) {
          await shot('first-home');
          await checkCoachsOffice('first-home', true);
          homeSeen = true;
        }
        // No screens list (or no unlocks record) means every screen is open.
        const staffOpen = state.unlocks?.screens === undefined || state.unlocks.screens.includes('staff');
        if (progress.round >= 4 && !staffOpen) record.problems.push(`Staff not open at league round ${progress.round}`);
      }
      if ((await leagueUnlockProgress(page)).round < 12) record.problems.push('never reached league round 12');
      const end = await shot('round-12');
      for (const id of ['finance', 'staff', 'contracts']) {
        if (end.find(t => t.id === id)?.locked !== false) record.problems.push(`${id} unavailable at round 12`);
      }
      if (!homeTrialSeen) record.problems.push('never completed a home trial');
      if (!homeSeen) record.problems.push('never completed a competitive home game');
      // The guide lines remain readable in News after a run.
      await openNav(page, 'office');
      await page.locator('.nrl-nav-sheet [data-screen="news"]').tap();
      await page.screenshot({ path: join(out, `${width}x${height}-news.png`) });
    } catch (e) {
      record.problems.push(e.message);
      await page.screenshot({ path: join(out, `${width}x${height}-failure.png`) }).catch(() => {});
    } finally { await context.close(); }
    results.push(record);
    console.log(`${record.problems.length ? 'FAIL' : 'ok'} Office unlocks ${record.size}: ${record.problems.join('; ')}`);
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(results, null, 2));
  return results.reduce((sum, r) => sum + r.problems.length, 0);
}
