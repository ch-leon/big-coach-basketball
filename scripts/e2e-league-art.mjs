// #1515. On demand, one fresh club, three full runs. No premade save or sandbox match.
// CHROMIUM_PATH=/usr/bin/chromium node scripts/e2e-league-art.mjs
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import {
  BASE, OUT_ROOT, advanceOnce, closeWeekSummary, leaveFullTimeForClub, setMatchSpeed,
  setupStep, skipFromPill, startServer, stopServer,
} from './e2e-webkit/common.mjs';

const out = join(OUT_ROOT, 'league-art');
const slot = 'hoops-sim-save-slot-1';
const phone = { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' };

async function open(browser, size, saved) {
  const page = await browser.newPage(phone);
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(closeWeekSummary);
  if (saved) await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [slot, saved]);
  else await page.clock.setFixedTime(new Date(1797154911325)); // Stable new-club draw.
  const url = new URL(BASE);
  if (size !== 88) url.searchParams.set('artTrial', size ? String(size) : 'game');
  await page.goto(url.href);
  if (saved) await page.locator('[data-nrl-continue-1]').tap();
  else {
    await page.waitForSelector('[data-nrl-setup-step], [data-nrl-new-1]');
    if (!await page.locator('[data-nrl-setup-step]').count()) await page.locator('[data-nrl-new-1]').tap();
    await setupStep(page);
    await page.locator('[data-nrl-start]').tap();
    const confirm = page.locator('[data-nrl-league-confirm]');
    await confirm.waitFor();
    await page.clock.setFixedTime(new Date());
    await confirm.tap();
    await confirm.waitFor({ state: 'detached' });
    await page.locator('[data-expansion-work]').tap({ timeout: 5000 }).catch(() => {});
    await page.locator('.nrl-tutorial-skip').tap({ timeout: 5000 }).catch(() => {});
  }
  await page.locator('.nrl-dock [data-hud="advance"]').waitFor();
  return { page, errors };
}

// Snapshot the game's own slot immediately before Play Week. Skip only earlier exhibitions.
async function schedule(browser) {
  const { page, errors } = await open(browser);
  try {
    for (let week = 0; week < 16; week++) {
      const save = await page.evaluate(k => localStorage.getItem(k), slot);
      if (await advanceOnce(page) !== 'match') continue;
      const accepted = await page.evaluate(() => {
        const { competitions } = window.__nrlState();
        const { fixture } = window.__nrlGame.scene.getScene('Match');
        const league = competitions.instances.find(i => i.id === fixture.competitionId);
        const stage = league?.definition.stages.find(s => s.id === fixture.stageId);
        if (league?.id === competitions.leagueCareer.accepted.quote.definitionInstanceId &&
            league?.definition.format.kind === 'league' && stage?.kind === 'league') return fixture.id;
      });
      if (accepted) {
        assert.ok(save);
        assert.deepEqual(errors, []);
        return { save, fixtureId: accepted, week: JSON.parse(save).week };
      }
      await skipFromPill(page);
      await leaveFullTimeForClub(page);
    }
    throw new Error('No accepted League fixture appeared');
  } finally { await page.close(); }
}

async function play(browser, scheduled, size) {
  const { page, errors } = await open(browser, size, scheduled.save);
  const label = String(size || 'original');
  const photo = name => page.screenshot({ path: join(out, label + '-' + name + '.png') });
  try {
    assert.equal(await advanceOnce(page), 'match');
    assert.equal(await page.evaluate(() => window.__nrlGame.scene.getScene('Match').fixture.id), scheduled.fixtureId);
    await page.evaluate(() => {
      new MutationObserver(() => {
        const b = document.querySelector('[data-scrum-delegate]');
        if (b && !b.disabled) b.click();
      }).observe(document, { childList: true, subtree: true });
    });
    await setMatchSpeed(page, 8);
    await page.waitForFunction(() => window.__nrlGame.scene.getScene('Match').playback.tick > 180);
    await photo('play');
    // At the final whistle the HUD is hidden under the result card. Wait for its live button.
    const final = page.locator('.nrl-mo-ft [data-back-to-club]');
    const go = page.locator('.nrl-mo-plan-go');
    const next = go.or(final).first();
    let intervals = 0;
    for (;;) {
      await next.waitFor({ timeout: 720000 });
      if (await final.isVisible()) break;
      assert.ok(++intervals <= 2, 'Unexpected extra interval');
      console.log(label, intervals === 1 ? 'half-time' : 'golden point');
      await go.tap();
      await go.waitFor({ state: 'detached' });
    }
    await photo('full-time');
    const { art, ...game } = await page.evaluate(() => {
      const { home, away, playback: pb } = window.__nrlGame.scene.getScene('Match');
      const teams = [home, away].map(({ name, clubId, colors, roster, bench }) => ({ name, clubId, colors, roster, bench }));
      return { teams, seed: pb.opts.seed, tick: pb.tick, inputs: pb.simOpts,
        events: pb.recordedEvents, score: pb.score, art: pb.view.drawing?.report() };
    });
    assert.ok(Number.isSafeInteger(game.seed));
    assert.equal(game.events.at(-1).kind, 'full-time');
    assert.equal(intervals, game.events.at(-1).detail === 'golden-point' ? 2 : 1);
    if (size) {
      assert.equal(art?.size, size);
      assert.ok(art.draws > 0 && art.pairs > 0);
      assert.equal(art.trials, art.draws, 'Trial fell back during this fixture');
      assert.equal(art.failure, '');
    } else assert.equal(art, undefined);
    await leaveFullTimeForClub(page);
    await page.waitForFunction(w => window.__nrlState().week > w, scheduled.week);
    const result = await page.evaluate(id => {
      const state = window.__nrlState(), game = window.__nrlGame;
      const fixture = state.competitions.instances.flatMap(i => i.fixtures).find(f => f.id === id);
      return { week: state.week, status: fixture.status, result: fixture.result,
        textures: game.textures.getTextureKeys().filter(key => key.includes('lab-chibi-')) };
    }, scheduled.fixtureId);
    assert.deepEqual(result.textures, []);
    assert.equal(result.status, 'completed');
    assert.deepEqual([result.result.homeScore, result.result.awayScore], [game.score.home, game.score.away]);
    assert.deepEqual(errors, []);
    console.log(label, game.teams.map(t => t.name).join(' v '), game.seed, game.score, game.events.length, 'events', art?.trials ?? 0, 'trial draws');
    await writeFile(join(out, label + '.json'), JSON.stringify({ ...game, result, art }, null, 2));
    return { ...game, result };
  } catch (error) {
    await photo('failure').catch(() => {});
    throw error;
  } finally { await page.close(); }
}

let browser;
try {
  await mkdir(out, { recursive: true });
  await startServer();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', args: ['--disable-webgl'] });
  const scheduled = await schedule(browser);
  console.log('Week', scheduled.week, scheduled.fixtureId);
  const original = await play(browser, scheduled, 0);
  for (const size of [44, 88]) assert.deepEqual(await play(browser, scheduled, size), original);
  console.log('Same inputs, events, score and saved fixture in all three runs.');
} finally {
  await browser?.close();
  stopServer();
}
