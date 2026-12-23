// #476: the actual three taps, two weeks and every speaker channel at phone sizes.
// Included in the screens shard so screenshots are PR CI artifacts, never commits.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { advanceOnce, confirmStartingLeague, OUT_ROOT, BASE, IPHONE_UA, leaveFullTimeForClub, openNav, recruitListView, setupStep, toGrounds } from '../common.mjs';

export async function runCoachVoice(browser) {
  const out = join(OUT_ROOT, 'webkit', 'coach-voice');
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const [width, height] of [[667, 375], [844, 390]]) {
    const tag = `${width}x${height}`;
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, userAgent: IPHONE_UA });
    await ctx.addInitScript(recruitListView); // signs from the Recruit List rows
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const rec = { tag, problems: [], channels: [] };
    page.on('pageerror', (e) => rec.problems.push(e.message));
    const faces = {};
    let phase = 'setup';
    const shot = async (channel, selector) => {
      const block = page.locator(`${selector} [data-coach-line]`).first();
      await block.waitFor();
      const image = await block.locator('img').getAttribute('src');
      const name = await block.locator('.nrl-coach-name').textContent();
      if (name !== 'Mick Dorney' || !image?.startsWith('data:image/png')) rec.problems.push(`${channel}: missing identity`);
      // One drawing per mood, and his face matches the line: a fan day pleases him (#1726).
      const mood = await block.locator('img').getAttribute('data-mood');
      if (mood !== (channel === 'event' ? 'pleased' : 'straight')) rec.problems.push(`${channel}: ${mood} face`);
      if (faces[mood] && faces[mood] !== image) rec.problems.push(`${channel}: different portrait`);
      faces[mood] = image;
      rec.channels.push(channel);
      // Let the sheet's entry animation finish before taking the evidence.
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, `${tag}-${channel}.png`) });
    };
    const home = async () => {
      if (await page.locator('.nrl-screen-region').count()) {
        await toGrounds(page);
        await page.waitForFunction(() => !document.querySelector('.nrl-screen-region'));
      }
    };
    const playWeek = async () => {
      await home();
      if (await advanceOnce(page) !== 'match') return;
      const restartMenu = page.getByRole('button', { name: 'Match menu', exact: true });
      if (await restartMenu.isVisible()) await restartMenu.tap();
      else await page.locator('.nrl-mo-controls [data-pause]').tap();
      await page.locator('.nrl-mo-sheet [data-skip]').tap();
      await leaveFullTimeForClub(page);
      await page.locator('.nrl-hud-actions > [data-hud="advance"]').waitFor({ state: 'visible' });
    };
    const receipt = async (week) => {
      phase = `week-${week}-receipt`;
      // A decision after settlement takes precedence over the payout.
      const deadline = Date.now() + 15000;
      for (;;) {
        const ready = await page.waitForFunction(() => {
          if (document.querySelector('[data-week-start]')) return 'receipt';
          if (document.querySelector('[data-event-choice]')) return 'decision';
          return null;
        }, null, { timeout: Math.max(1, deadline - Date.now()) });
        const kind = await ready.jsonValue();
        await ready.dispose();
        if (kind === 'receipt') break;
        await page.locator('[data-event-choice]').first().tap({ timeout: Math.max(1, deadline - Date.now()) });
      }
      if (await page.locator('[data-week-summary]').count()) rec.problems.push(`week ${week}: the summary modal opened`);
      await page.screenshot({ path: join(out, `${tag}-receipt-${week}.png`) });
    };
    try {
      phase = 'tutorial';
      await page.goto(BASE);
      await setupStep(page);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.waitForSelector('[data-step="build"]');
      await shot('tutorial', '.nrl-tutorial-bubble');
      await page.locator('#nrl-nav-sheet:not([hidden]) .nrl-btn[data-screen="build"]').tap(); // tap 1 opens CLUB's tiles (#1377)
      await page.locator('[data-screen-key="build"] [data-facility="trainingPaddock"]').tap();
      await page.locator('[data-screen-key="build"] [data-place-facility="trainingPaddock"]').tap(); // Build opens in Cards (#1115)
      await page.waitForSelector('[data-step="place"]');
      await page.locator('.nrl-placebar [data-place-go]').tap();
      await page.waitForSelector('[data-step="recruit"]');
      await page.locator('[data-screen-key="recruit"] .nrl-row-action:not(:disabled)').first().tap();
      await page.waitForSelector('[data-step="advance"]');
      phase = 'week-1-play';
      await playWeek();
      await page.waitForFunction(() => window.__nrlState().settings.tutorialDone);
      if (await page.locator('.nrl-tutorial').count()) rec.problems.push('tutorial did not finish after the three taps');
      await receipt(1);
      phase = 'hint';
      await openNav(page, 'lineup');
      await shot('hint', '.nrl-hint');
      await home();
      phase = 'news';
      await openNav(page, 'news');
      await shot('news', '.nrl-news');
      const news = await page.locator('.nrl-news').textContent();
      if (!news.includes("what the board wants") || !news.includes("That's the weekly job done")) rec.problems.push('board/tutorial coach news missing');
      await home();
      phase = 'event';
      await page.evaluate(() => window.__nrlShowCard('fanDay'));
      await openNav(page, 'news');
      await page.locator('[data-decisions-open]').tap();
      await shot('event', '.nrl-event-card');
      // A League career does not resolve a planted classic card. The portrait was the check; take it
      // back out. Only the planted one: the week's own decision stays (PLAY WEEK asks, advanceOnce goes
      // ahead). Clearing them all orphaned a mini-mission invitation on a rival-unsettled card, and the
      // career check then refused the advance without a word (#1549).
      await page.evaluate(() => {
        const deck = window.__nrlState().eventDeck;
        deck.pending = deck.pending.filter((e) => e.id !== 'fanDay-show');
      });
      if (await page.locator('.nrl-decisions-modal .nrl-screen-x').count()) await page.locator('.nrl-decisions-modal .nrl-screen-x').tap();
      phase = 'week-2-play';
      await playWeek();
      await receipt(2);
      rec.week = await page.evaluate(() => window.__nrlState().week);
      if (rec.week < 2) rec.problems.push(`expected the week to move on, got week ${rec.week}`);
    } catch (e) {
      rec.problems.push(`${phase}: ${e.message}`);
      rec.failure = await page.evaluate(() => ({
        viewport: [innerWidth, innerHeight],
        screen: document.querySelector('.nrl-screen-region')?.getAttribute('data-screen-key'),
        dialog: document.querySelector('.nrl-dialog-region')?.textContent,
        body: document.body.className,
        week: window.__nrlState?.().week,
        pending: window.__nrlState?.().eventDeck.pending.map((e) => e.id),
        invitation: window.__nrlState?.().miniMissions?.invitation?.terms.eventId ?? null,
      })).catch(() => null);
      await page.screenshot({ path: join(out, `${tag}-failure.png`) }).catch(() => {});
    } finally { await ctx.close(); }
    results.push(rec);
    console.log(`${rec.problems.length ? 'FAIL' : 'ok'} coach voice ${tag}: ${rec.problems.join('; ')}`);
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(results, null, 2));
  return results.reduce((n, r) => n + r.problems.length, 0);
}
