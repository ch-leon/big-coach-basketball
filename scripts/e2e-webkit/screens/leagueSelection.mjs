import { checkCareerScore } from './careerScore.mjs';
// #574: production new-game/reload/match proof, then the complete phone text matrix.
// All screenshots and saved evidence belong in CI artifacts, never source control.
import { checkWriterBoundaries } from './writerBoundaries.mjs';
import { checkCareerTabs, checkPendingImport } from './careerTabs.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, IPHONE_UA, closeWeekSummary, openDecisionsFromInbox, openNav, openLeaguePanel, reachProblems, skipFromPill, log, setupStep, toGrounds } from '../common.mjs';

const CHOOSER = '[data-nrl-league-selection]';
const CONFIRM = '[data-nrl-league-confirm]';
const DETAIL = '[data-nrl-league-detail]';
const STATUS = '[data-nrl-league-selection-status]';
const SAVE = 'hoops-sim-save-slot-1';
const SIDECAR = 'hoops-live-match-1';
const assert = (value, message) => { if (!value) throw new Error(message); };
const state = page => page.evaluate(() => window.__nrlState());
const progress = s => s.competitions.leagueCareer;

/** Read the outcome after scrolling the outer card, including every rendered text line. */
export async function checkFinalsOutcome(page) {
  const receipt = page.locator('.nrl-mo-ft [data-finals-result]');
  // The winning confetti temporarily extends the panel's scroll height.
  // Measure the settled receipt, including all its text, on wins and losses.
  await receipt.evaluate(async panel => {
    const reveal = panel.getAnimations({ subtree: true })
      .filter(a => a.id === 'season-receipt' || a.id === 'season-confetti');
    await Promise.all(reveal.map(a => a.finished));
  });
  await receipt.scrollIntoViewIfNeeded();
  const result = await receipt.locator('h2').evaluate(heading => {
    const panel = heading.closest('[data-finals-result]');
    const card = heading.closest('.nrl-ft-card');
    const range = document.createRange(); range.selectNodeContents(heading);
    const lines = [...range.getClientRects()];
    const bounds = [panel, card].map(node => node.getBoundingClientRect());
    bounds.push({ left: 0, top: 0, right: innerWidth, bottom: innerHeight });
    const visible = lines.length > 0 && lines.every(line => line.width > 0 && line.height > 0
      && bounds.every(box => line.left >= box.left - 1 && line.right <= box.right + 1
        && line.top >= box.top - 1 && line.bottom <= box.bottom + 1));
    return { visible, text: heading.textContent, height: panel.clientHeight, content: panel.scrollHeight };
  });
  assert(result.visible && result.content <= result.height + 1,
    `Finals outcome is clipped: ${result.text} (panel ${result.height}px, content ${result.content}px)`);
}

async function resume(page) {
  await page.reload();
  await page.locator('[data-nrl-continue-1]').tap();
  await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
}
async function closeChoice(page) {
  await page.locator(`${CHOOSER} header button`).tap();
  await page.locator(CHOOSER).waitFor({ state: 'detached' });
}
async function openChoice(page) {
  await openNav(page, 'club');
  await page.locator('[data-hud="advance"]').tap();
  await page.locator(CHOOSER).waitFor();
}
async function skipIntro(page) {
  await page.locator('[data-expansion-work]').tap({ timeout: 1500 }).catch(() => {});
  await page.locator('.nrl-tutorial-skip').tap({ timeout: 1500 }).catch(() => {});
}
async function confirmAnnualChoice(page, source, shot) {
  await page.locator(CONFIRM).tap();
  await page.locator(CHOOSER).waitFor({ state: 'detached' });
  const season = source.season + 1;
  const due = source.squad.filter(({ deal }) => deal && deal.endSeason < season
    && !(deal.renewal && deal.renewal.startSeason <= season && deal.renewal.endSeason >= season));
  if (!due.length) return;
  const warning = page.locator('[data-contract-expiry]');
  assert(await warning.getAttribute('aria-label') === `${due.length} of ${source.squad.length} players will leave`, 'Expiry warning has the wrong squad count');
  const names = await warning.getByRole('listitem').allTextContents();
  assert(due.every(p => names.includes(p.name)), 'Expiry warning omits departing players');
  assert(JSON.stringify(await state(page)) === JSON.stringify(source), 'Expiry warning already committed the rollover');
  const actions = ['[data-contract-expiry-review]', '[data-contract-expiry-continue]'];
  assert(!(await reachProblems(page, '[data-contract-expiry]', actions)).length, 'Expiry warning has unreachable actions');
  await shot('contract-expiry');
  await warning.locator(actions[1]).tap();
  await warning.waitFor({ state: 'detached' });
}
async function inspectChoice(page, shot) {
  const source = await state(page);
  const divisions = source.competitions.world.divisions;
  assert(await page.locator('[data-nrl-league-choice]').count() === divisions.length, 'Missing league cards');
  const locked = page.locator('[data-nrl-league-choice][data-eligibility="locked"]').first();
  if (await locked.count()) {
    await locked.tap();
    assert((await page.locator(STATUS).innerText()).includes('finals title'), 'Locked card omits exact title requirement');
    assert(await page.locator(CONFIRM).getAttribute('aria-disabled') === 'true', 'Locked league is confirmable');
    const reasonVisible = await page.locator(STATUS).evaluate(el => { const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; });
    assert(reasonVisible, 'Locked blocking explanation is outside the viewport');
    await shot('locked');
  }
  await page.locator(`[data-nrl-league-choice="${progress(source).accepted?.leagueId ?? source.competitions.world.profile.startingDivisionId}"]`).tap();
  const detail = await page.locator(DETAIL).innerText();
  assert(/cap/i.test(detail) && /Season 1|Season 2|Season 3|Season 4|Season 5/.test(detail), 'Missing dated cap obligations');
  assert(/opponents/i.test(detail) && /Nines/i.test(detail), 'Missing actual opponent/format preview');
  await page.locator(DETAIL).evaluate(el => { el.scrollTop = el.scrollHeight; });
  const problems = await reachProblems(page, CHOOSER, [CONFIRM]);
  const height = await page.locator(CONFIRM).evaluate(el => el.getBoundingClientRect().height);
  assert(height >= 44, `Confirm touch target is ${height}px`);
  assert(!problems.length, problems.join('; '));
  await page.locator(CONFIRM).focus();
  assert(await page.locator(CONFIRM).evaluate(el => document.activeElement === el), 'Confirm cannot receive keyboard focus');
  await page.keyboard.press('Tab');
  assert(await page.locator(CHOOSER).evaluate(el => el.contains(document.activeElement)), 'Keyboard focus escaped chooser');
  assert(await page.locator(CONFIRM).getAttribute('aria-disabled') === 'false', 'Eligible Local confirmation is disabled');
  assert(await page.locator(CONFIRM).isEnabled(), 'Eligible Local confirmation cannot be tapped');
  const dated = page.locator('[data-nrl-league-finance] .nrl-league-row').filter({ hasText: `Season ${source.season}` }).first();
  await dated.evaluate(row => {
    const detail = row.closest('[data-nrl-league-detail]');
    detail.scrollTop += row.getBoundingClientRect().top - detail.getBoundingClientRect().top - 35;
  });
  await page.waitForTimeout(180);
  assert(await dated.evaluate(row => {
    const r = row.getBoundingClientRect(), detail = row.closest('[data-nrl-league-detail]').getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.top >= detail.top && r.bottom <= detail.bottom && row.contains(hit) && /Season/.test(row.innerText);
  }), 'Dated signed obligation is not visibly readable after scrolling');
  await shot('obligations');
  assert(JSON.stringify(await state(page)) === JSON.stringify(source), 'Previewing cards changed the career');
}

export async function runLeagueSelection(browser) {
  const out = join(OUT_ROOT, 'webkit', 'league-selection');
  mkdirSync(out, { recursive: true });
  const reports = [];
  const initialSaves = new Map();
  const record = async (tag, viewport, body) => {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, userAgent: IPHONE_UA, serviceWorkers: 'block' });
    const page = await context.newPage();
    const report = { tag, evidence: 'production-ui', ok: false, errors: [] };
    page.on('pageerror', error => report.errors.push(error.message));
    await page.addInitScript(closeWeekSummary);
    const shot = async name => {
      // WebKit's overflow compositor and colour transitions need a rendered frame after a card swap.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await page.waitForTimeout(180);
      await page.screenshot({ path: join(out, `${tag}-${name}.png`), animations: 'disabled' });
      assert(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'Horizontal page overflow');
    };
    try { await body(page, report, shot); assert(!report.errors.length, report.errors.join('; ')); report.ok = true; }
    catch (error) { report.error = error.stack ?? String(error); await shot('failure').catch(() => {}); }
    finally { await context.close(); }
    reports.push(report);
    log(`${report.ok ? 'ok ' : 'FAIL'} League career ${tag}${report.error ? `: ${report.error}` : ''}`);
  };
  {
    const pack = 'au';
    await record('au-fresh-reload-match', { width: 844, height: 390 }, async (page, report, shot) => {
      await page.clock.setFixedTime(new Date(573 * 4294967296 + 7));
      await page.goto(BASE);
      await page.waitForFunction(() => !document.querySelector('[data-nrl-start]')?.disabled);
      await setupStep(page);
      await shot('new-game');
      await page.evaluate(() => {
        window.__leagueLoadingObserved = false;
        const observer = new MutationObserver(() => {
          if (document.querySelector('[data-nrl-league-loading]')) { window.__leagueLoadingObserved = true; observer.disconnect(); }
        });
        observer.observe(document, { childList: true, subtree: true });
      });
      await page.locator('[data-nrl-start]').tap();
      await page.locator(CHOOSER).waitFor({ timeout: 60000 });
      assert(await page.evaluate(() => window.__leagueLoadingObserved), 'Production League loading transition was not shown');
      assert(!await page.locator('[data-nrl-league-loading]').count(), 'Loader remained over the initial choice');
      const initial = await state(page);
      assert(initial.pack === pack && progress(initial).phase === 'initial-choice', 'Production setup opened the wrong competition or phase');
      assert(initial.freeAgents.length === 12, 'Missing bounded opening unsigned pool');
      assert(initial.competitions.world.divisions.length === 3, 'Missing regional world');
      const initialRaw = await page.evaluate(key => localStorage.getItem(key), SAVE);
      assert(initialRaw, 'Initial choice was not saved in the normal slot');
      initialSaves.set(pack, initialRaw);
      writeFileSync(join(out, `${pack}-initial-normal-save.json`), initialRaw);
      await inspectChoice(page, shot);
      const rewards = ["Old Bluey's Scrum Cap", 'The Milk-Crate Pennant', 'The Big Tin Lid'];
      for (const division of initial.competitions.world.divisions) {
        await page.locator(`[data-nrl-league-choice="${division.id}"]`).tap();
        const reward = await page.locator('[data-nrl-title-reward-preview]').innerText();
        assert(reward.includes(rewards[division.rank]), 'League card omits its title reward');
        assert(!reward.includes('In your Kit Bag'), 'Fresh preview describes the cap as earned');
      }
      await closeChoice(page);
      assert(JSON.stringify(await state(page)) === JSON.stringify(initial), 'Closing the initial chooser advanced time');
      await openChoice(page);
      await resume(page);
      await page.locator(CHOOSER).waitFor();
      assert(JSON.stringify(await state(page)) === JSON.stringify(initial), 'Initial gate reload changed people, money or phase');
      await page.locator(CONFIRM).tap();
      await page.locator(CHOOSER).waitFor({ state: 'detached' });
      await skipIntro(page);
      const accepted = await state(page);
      assert(progress(accepted).phase === 'active' && progress(accepted).accepted.leagueId === initial.competitions.world.profile.startingDivisionId,
        'Explicit Local confirmation failed');
      await resume(page); await skipIntro(page);
      await page.locator('[data-nrl-league-loading]').waitFor({ state: 'detached' });
      assert(JSON.stringify(progress(await state(page))) === JSON.stringify(progress(accepted)), 'Accepted entry changed on reload');
      // #1378: the career path lives on SEASON's league sheet (the grounds' shortcut card is gone).
      await openNav(page, 'ladder');
      await openLeaguePanel(page, 'about'); // behind the strip's Career path chip (#1651)
      const path = page.locator('[data-league-career-path]');
      assert((await path.innerText()).includes('unlock Championship'), 'The career path omits the Local title goal');
      assert(await path.getByRole('listitem').count() === 4, 'The career path is missing a step');
      assert((await path.innerText()).includes('$40,000'), 'League omits the current title prize');
      await shot('accepted-schedule'); await openNav(page, 'club');
      await page.locator('[data-hud="advance"]').tap();
      await page.waitForFunction(() => document.querySelector('[data-ask-proceed]') || document.querySelector('.nrl-mo-controls'));
      const proceed = page.locator('[data-ask-proceed]'); if (await proceed.isVisible()) await proceed.tap();
      await page.locator('.nrl-mo-controls').waitFor({ timeout: 60000 });
      await page.waitForFunction(key => !!localStorage.getItem(key), SIDECAR);
      const held = await page.evaluate(([key, save]) => ({ match: JSON.parse(localStorage.getItem(key)), save: JSON.parse(localStorage.getItem(save)) }), [SIDECAR, SAVE]);
      await shot('held-match');
      await resume(page);
      await page.locator('.nrl-mo-controls').waitFor({ timeout: 60000 });
      const reheld = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), SIDECAR);
      for (const key of ['season', 'week', 'competitionId', 'fixtureId', 'homeId', 'awayId', 'seed']) assert(reheld[key] === held.match[key], `Held reload changed ${key}`);
      await skipFromPill(page);
      await page.locator('.nrl-mo-ft [data-report]').waitFor({ timeout: 120000 });
      const settled = await state(page);
      const receipt = settled.matchIncome.filter(r => r.fixture.id === held.match.fixtureId && r.fixture.competitionId === held.match.competitionId);
      assert(receipt.length === 1 && receipt[0].receipt, 'Watched skip did not settle exactly one cash receipt');
      assert(settled.competitions.calendar.elapsedIntervals === held.save.competitions.calendar.elapsedIntervals + 1, 'Watched skip advanced wrong interval');
      await page.locator('.nrl-mo-ft [data-report]').tap();
      await page.locator('.nrl-report').waitFor(); await shot('watched-report');
      await resume(page);
      const restored = await state(page);
      assert(restored.money === settled.money && JSON.stringify(restored.matchIncome) === JSON.stringify(settled.matchIncome), 'Reload paid the match twice');
      assert(restored.competitions.calendar.elapsedIntervals === settled.competitions.calendar.elapsedIntervals, 'Reload advanced the fixture again');
      report.pack = pack; report.fixtureId = held.match.fixtureId; report.money = restored.money;
      report.receipts = restored.matchIncome.length; report.elapsedIntervals = restored.competitions.calendar.elapsedIntervals;
    });
  }
  // Controlled sporting outcomes exercise deliberate annual choices through the real UI.
  // Their normal saves are generated anew; they are never counted as actual season simulation.
  const controlledOut = join(out, 'controlled-sporting-fixtures');
  try {
    await promisify(execFile)('npx', ['vite-node', 'scripts/qa-league-career.ts', '--controlled-only', '--out', controlledOut],
      { timeout: 180000, maxBuffer: 2 * 1024 * 1024 });
    const rewardsOut = join(out, 'title-reward-fixtures');
    await promisify(execFile)('npx', ['vite-node', 'scripts/qa-league-career.ts', '--controlled-only',
      '--title-rewards', '--pack', 'au', '--seasons', '4', '--out', rewardsOut], { timeout: 180000 });
    await record('au-champions-series-invitation', { width: 844, height: 390 }, async (page, report, shot) => {
      report.evidence = 'controlled-sporting-results';
      const source = JSON.parse(readFileSync(join(rewardsOut, 'au-season-3-closed.json'), 'utf8'));
      source.settings.tutorialDone = true;
      await page.addInitScript(([key, raw]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, raw); }, [SAVE, JSON.stringify(source)]);
      await page.goto(BASE);
      await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      await skipIntro(page);
      if (!(await page.locator(CHOOSER).isVisible())) await openChoice(page);
      await closeChoice(page);
      await openNav(page, 'ladder'); // the career path, on SEASON's league sheet (#1378)
      await openLeaguePanel(page, 'about'); // behind the strip's Career path chip (#1651)
      const path = page.locator('[data-league-career-path]');
      assert((await path.innerText()).includes('Invitation ready'), 'League omits the earned Series invitation');
      await page.locator('[data-choose-league]').tap();
      const premier = source.competitions.world.divisions.find(d => d.rank === 2);
      const local = source.competitions.world.divisions.find(d => d.rank === 0);
      await page.locator(`[data-nrl-league-choice="${local.id}"]`).tap();
      const invitation = page.locator('[data-nrl-league-champions-series]');
      const decline = await invitation.innerText();
      assert(decline.includes('passes up this year') && decline.includes('stays unlocked'), 'Moving down omits the invitation consequence');
      await page.locator(`[data-nrl-league-choice="${premier.id}"]`).tap();
      const accepted = JSON.parse(readFileSync(join(rewardsOut, 'au-season-4-accepted.json'), 'utf8'));
      const rivalId = accepted.competitions.instances.find(i => i.season === 4 && i.definition.format.kind === 'series').entrantIds[1];
      const rivalName = source.league.clubs.find(c => c.id === rivalId).name;
      assert((await invitation.innerText()).includes(rivalName), 'Premier preview omitted the strongest rival');
      assert((await invitation.innerText()).includes('Week 3 away'), 'Premier preview omitted the away game');
      assert(!(await reachProblems(page, CHOOSER, [CONFIRM])).length, 'Series confirmation is unreachable');
      await shot('premier-series-invitation');
      await confirmAnnualChoice(page, source, shot);
      const played = await state(page);
      const series = played.competitions.instances.find(i => i.season === 4 && i.definition.format.kind === 'series');
      assert(series?.entrantIds[1] === rivalId, 'Confirmation changed the invited rival');
      const scoreboard = await path.locator('[data-champions-series-score]').innerText();
      assert(scoreboard.includes(rivalName) && scoreboard.includes('0–0 · Game 1, Week 1 home'), 'The path omits the live fixture');
      assert(await page.getByText('Week 4 · Champions Series · Game 3 if needed', { exact: true }).count() === 1, 'Decider is not marked conditional');
      await shot('active-career-path');
    });
    for (const [width, height] of [[667, 375], [844, 390]]) {
      await record(`au-career-score-${width}`, { width, height }, async (page, report, shot) => {
        report.evidence = 'controlled-sporting-results';
        const source = JSON.parse(readFileSync(join(rewardsOut, 'au-season-4-before-series-game-2.json'), 'utf8'));
        await checkCareerScore(page, source, shot, width === 844);
      });
    }
    await record('au-champions-series-banner', { width: 844, height: 390 }, async (page, report, shot) => {
      report.evidence = 'controlled-sporting-results';
      const source = JSON.parse(readFileSync(join(rewardsOut, 'au-season-4-series-week-4.json'), 'utf8'));
      source.settings.tutorialDone = true;
      await page.addInitScript(([key, raw]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, raw); }, [SAVE, JSON.stringify(source)]);
      await page.goto(BASE);
      await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      await skipIntro(page);
      await openNav(page, 'ladder'); // the career path, on SEASON's league sheet (#1378)
      await openLeaguePanel(page, 'about'); // behind the strip's Career path chip (#1651)
      await page.getByRole('button', { name: 'View first Series win' }).tap();
      const banner = page.locator('[data-champions-series-banner="4"]');
      await banner.waitFor();
      assert(await banner.count() === 1 && (await banner.innerText()).includes('Won 2–0'), 'The Series banner omitted the saved sweep');
      await shot('champions-series-banner');
    });
    await record('au-title-rewards', { width: 844, height: 390 }, async (page, report, shot) => {
      report.evidence = 'controlled-sporting-results';
      const source = JSON.parse(readFileSync(join(rewardsOut, 'au-season-4-accepted.json'), 'utf8'));
      source.settings.tutorialDone = true;
      await page.addInitScript(([key, raw]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, raw); }, [SAVE, JSON.stringify(source)]);
      await page.goto(BASE);
      await page.locator('[data-nrl-continue-1]').tap();
      const gateHasPennant = () => page.evaluate(() => window.__nrlGame?.scene.getScene('Grounds').entrance?.texture.key === 'decor-gate-pennant-s2');
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      await skipIntro(page);
      assert(await gateHasPennant(), 'Championship season is missing from the entrance pennant');
      await shot('championship-pennant');
      await openNav(page, 'history');
      await page.getByRole('button', { name: 'Trophies', exact: true }).tap();
      const trophy = page.locator('[data-premier-trophy]');
      await trophy.first().waitFor();
      const trophyText = await trophy.first().textContent();
      assert(await trophy.count() === 1 && trophyText.includes('The Big Tin Lid') &&
        trophyText.includes('Season 3'), 'Premier trophy is missing or duplicated in History');
      await shot('premier-trophy-history');
      await page.getByRole('button', { name: 'Seasons', exact: true }).tap();
      await page.locator('[data-history-season="3"] .nrl-history-review').tap();
      assert((await page.locator('[data-nrl-title-reward-earned]').innerText()).includes('The Big Tin Lid'),
        'Premier season review omits the trophy');
      await resume(page); await skipIntro(page);
      assert(await gateHasPennant(), 'Reload removed the gate pennant');
      await openNav(page, 'build');
      await page.locator('[data-build-card="grandstand"]').tap();
      await page.locator('[data-place-facility="grandstand"]').tap();
      const stadium = page.locator('[data-stadium-popup]');
      for (const level of [1, 2, 3]) {
        await stadium.locator('[data-stadium-upgrade]').press('Enter');
        await page.waitForFunction(level => window.__nrlState().facilities.some(
          facility => facility.defId === 'grandstand' && facility.level === level), level);
      }
      await stadium.getByRole('button', { name: 'Close' }).tap();
      const before = await state(page);
      const fixture = before.competitions.instances.filter(i => i.season === before.season).flatMap(i => i.fixtures)
        .find(f => f.slot === before.week && f.status === 'scheduled' && (f.homeId === before.clubId || f.awayId === before.clubId));
      assert(fixture?.homeId === before.clubId && !fixture.neutral, 'Expected a home preseason match in the accepted season');
      await page.locator('[data-hud="advance"]').tap();
      await page.waitForFunction(() => document.querySelector('[data-ask-proceed]') || document.querySelector('.nrl-mo-controls'));
      const proceed = page.locator('[data-ask-proceed]'); if (await proceed.isVisible()) await proceed.tap();
      await page.locator('.nrl-mo-controls').waitFor({ timeout: 60000 });
      await page.waitForFunction(key => !!localStorage.getItem(key), SIDECAR);
      const held = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), SIDECAR);
      assert(held.fixtureId === fixture.id, 'The UI started a different fixture');
      assert(await page.evaluate(() => {
        const scene = window.__nrlGame.scene.getScene('Match');
        const scoreboard = scene.children.getByName('match-scoreboard');
        const trophy = scene.children.getByName('premier-trophy');
        if (scene.ground.stand !== 3 || !scoreboard || !trophy) return false;
        const bounds = trophy.getBounds();
        const canvas = scoreboard.texture.getSourceImage();
        const pixels = canvas.getContext('2d').getImageData(bounds.x - scoreboard.x, bounds.y - scoreboard.y,
          bounds.width, bounds.height).data;
        if (pixels.some((value, index) => index % 4 === 3 && value > 0)) return false;
        // Frame both objects for the evidence screenshot instead of following the ball.
        scene.scene.pause();
        scene.cameras.main.setZoom(2).centerOn(trophy.x, scoreboard.y + 70);
        return true;
      }), 'Home trophy is missing or overlaps the scoreboard');
      await shot('premier-trophy-match');
    });
    await record('au-minor-premiership', { width: 568, height: 320 }, async (page, report, shot) => {
      const source = JSON.parse(readFileSync(join(controlledOut, 'au-season-1-last-regular-round.json'), 'utf8'));
      source.settings.tutorialDone = true;
      source.settings.textSize = 'larger';
      await page.addInitScript(([key, raw]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, raw); }, [SAVE, JSON.stringify(source)]);
      await page.goto(BASE);
      await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      await skipIntro(page);
      await openNav(page, 'club');
      await page.locator('[data-hud="advance"]').tap();
      await page.waitForFunction(() => document.querySelector('[data-ask-proceed]') || document.querySelector('.nrl-mo-controls'));
      const proceed = page.locator('[data-ask-proceed]'); if (await proceed.isVisible()) await proceed.tap();
      await page.locator('.nrl-mo-controls').waitFor({ timeout: 60000 });
      assert(!(await page.locator('[data-minor-premiership]').count()), 'Minor premiership was revealed before full time');
      await skipFromPill(page);
      await page.locator('.nrl-mo-ft [data-back-to-club]').tap();
      const celebration = page.locator('[data-minor-premiership]');
      await celebration.waitFor();
      assert(await celebration.locator('[data-minor-reward="goldLaces"] [data-gear-icon="goldLaces"]').count(), 'Celebration omits the Kit Bag reward');
      await shot('minor-premiership');
      await celebration.getByRole('button', { name: 'Back to club' }).tap();
      // Week Start follows the celebration. The finals card heads SEASON ▸ Fixtures (#1378),
      // and SEASON wears its dot.
      const weekStart = page.locator('[data-week-start]');
      await weekStart.waitFor({ state: 'visible' });
      await weekStart.waitFor({ state: 'detached' });
      assert(await page.locator('.nrl-nav [data-screen="events"] .nrl-nav-dot').count(), 'SEASON has no dot with finals on');
      await openNav(page, 'fixtures');
      const finals = page.locator('[data-fixtures-finals]');
      await finals.waitFor({ state: 'visible' });
      assert(/semi final/i.test(await finals.innerText()), 'SEASON ▸ Fixtures omits the upcoming Semi Final');
      await shot('finals-on-fixtures');
      await toGrounds(page);
      const earned = (await state(page)).clubLoop.gear.owned.filter(gear => gear.gearId === 'goldLaces');
      assert(earned.length === 1 && earned[0].season === source.season, 'Last regular round did not save exactly one reward');
      await resume(page);
      assert((await state(page)).clubLoop.gear.owned.filter(gear => gear.gearId === 'goldLaces').length === 1, 'Reload changed the kit bag reward');
      report.reward = earned[0];
    });
    await record('au-controlled-live-final-review', { width: 844, height: 390 }, async (page, report, shot) => {
      report.evidence = 'controlled-sporting-setup-with-real-final';
      const source = JSON.parse(readFileSync(join(controlledOut, 'au-season-1-before-final.json'), 'utf8'));
      source.settings.tutorialDone = true;
      const expectedFixture = source.competitions.instances.flatMap(i => i.fixtures).find(f => f.slot === source.week
        && f.status === 'scheduled' && (f.homeId === source.clubId || f.awayId === source.clubId));
      assert(expectedFixture && progress(source).phase === 'active' && !source.history.length,
        'Automatic review setup must be an active, unclosed final interval');
      await page.addInitScript(([key, raw]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, raw); }, [SAVE, JSON.stringify(source)]);
      await page.goto(BASE); await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      await skipIntro(page);
      assert(!(await page.locator(CHOOSER).count()), 'Review setup prematurely opened an annual chooser');
      await page.locator('[data-hud="advance"]').tap();
      await page.waitForFunction(() => document.querySelector('[data-ask-proceed]') || document.querySelector('.nrl-mo-controls'));
      const proceed = page.locator('[data-ask-proceed]'); if (await proceed.isVisible()) await proceed.tap();
      await page.locator('.nrl-mo-controls').waitFor({ timeout: 60000 });
      const held = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), SIDECAR);
      assert(held.fixtureId === expectedFixture.id && held.competitionId === expectedFixture.competitionId,
        'The UI played a different final fixture');
      await skipFromPill(page);
      await page.locator('.nrl-mo-ft [data-back-to-club]').waitFor({ timeout: 120000 });
      // The card comes with the result; the season's close is published a few tasks later (#1626).
      await page.waitForFunction(() => window.__nrlState().competitions.leagueCareer.phase !== 'active', null, { timeout: 30000 });
      const closed = await state(page);
      const close = progress(closed).close;
      assert(progress(closed).phase === 'next-season-choice' && closed.season === source.season
        && closed.history.length === 1 && closed.history[0].league.closeId === close.id
        && close.id === `${source.competitions.world.profile.id}:close:s${source.season}`,
        'Live final did not produce the exact once-only closed source identity');
      assert(progress(closed).accepted.receiptId === progress(source).accepted.receiptId,
        'Closing the final accepted next year without a choice');
      const receipts = closed.matchIncome.filter(r => r.fixture.id === expectedFixture.id);
      assert(receipts.length === 1 && receipts[0].receipt, 'Real final payment did not settle exactly once');
      await checkFinalsOutcome(page);
      await page.setViewportSize({ width: 568, height: 320 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => document.documentElement.setAttribute('data-text-size', 'larger'));
      await checkFinalsOutcome(page);
      await shot('finals-outcome-larger');
      await page.setViewportSize({ width: 844, height: 390 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.evaluate(() => document.documentElement.setAttribute('data-text-size', 'normal'));
      await page.locator('.nrl-mo-ft [data-back-to-club]').tap();
      await page.locator('[data-review-choose-league]').waitFor();
      assert(!(await page.locator(CHOOSER).count()), 'A chooser bypassed the automatic season review');
      assert(await page.locator('[data-season-honour="minor-premiership"]').count(), 'Review omits the minor premiership');
      assert(!!(await page.locator('[data-season-honour="premiership"]').count()) === closed.history[0].premiership,
        'Review disagrees with the premiership result');
      await shot('automatic-review');
      await page.locator('[data-review-choose-league]').tap();
      if (closed.history[0].premiership) {
        const invitation = page.locator('[data-nrl-league-invitation]');
        await invitation.waitFor();
        assert((await invitation.innerText()).includes('$40,000'), 'Invitation omits the Local title prize');
        assert((await invitation.locator('[data-nrl-title-reward-earned]').innerText()).includes("Old Bluey's Scrum Cap"),
          'Local invitation omits the cap');
        await shot('title-invitation');
        await invitation.getByRole('button', { name: 'Not yet' }).tap();
        await invitation.waitFor({ state: 'detached' });
        assert(await page.locator('[data-nrl-league-choice="au-championship"]').getAttribute('data-eligibility') === 'eligible',
          'Declining the invitation lost access to Championship');
      }
      await page.locator(CHOOSER).waitFor();
      assert(progress(await state(page)).close.id === close.id, 'League choice opened a different source year');
      const leagueId = progress(source).accepted.leagueId;
      await page.locator(`[data-nrl-league-choice="${leagueId}"]`).tap();
      assert(await page.locator(CONFIRM).getAttribute('aria-disabled') === 'false', 'Current league is not confirmable');
      await shot('review-cta-choice');
      await confirmAnnualChoice(page, closed, shot);
      const entered = await state(page), receipt = progress(entered).accepted;
      assert(entered.season === source.season + 1 && entered.week === 1 && entered.history.length === 1
        && entered.money === closed.money && receipt.leagueId === leagueId
        && receipt.receiptId === `${source.competitions.world.profile.id}:entry:s2:${source.clubId}:${leagueId}`
        && receipt.startInterval === close.endingInterval, 'Review CTA did not accept exactly one correct annual entry');
      await resume(page); const restored = await state(page);
      assert(restored.money === entered.money && restored.history.length === 1
        && JSON.stringify(progress(restored).accepted) === JSON.stringify(receipt), 'Automatic review acceptance replayed on reload');
      await shot('review-cta-accepted');
      report.fixtureId = expectedFixture.id; report.closeId = close.id; report.entryId = receipt.receiptId;
      report.money = restored.money; report.actualFinalResult = closed.competitions.instances.flatMap(i => i.fixtures).find(f => f.id === expectedFixture.id).result;
    });
    // #1644: Review contracts from the leaving-players warning keeps the league, and one more tap
    // starts the season. Meanwhile the waiting decision cards look locked and say why on the card.
    await record('au-review-contracts-keeps-league', { width: 844, height: 390 }, async (page, report, shot) => {
      report.evidence = 'controlled-sporting-results';
      const source = JSON.parse(readFileSync(join(controlledOut, 'au-season-1-closed.json'), 'utf8'));
      source.settings.tutorialDone = true;
      source.money += 500_000;
      const leaving = source.squad.slice(0, 3);
      for (const p of leaving) { p.deal.endSeason = source.season; delete p.deal.renewal; }
      await page.addInitScript(([key, raw]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, raw); }, [SAVE, JSON.stringify(source)]);
      await page.goto(BASE); await page.locator('[data-nrl-continue-1]').tap(); await page.locator(CHOOSER).waitFor();
      await closeChoice(page);

      assert(await page.evaluate(() => window.__nrlShowCard('fanDay')), 'Could not plant a decision');
      await openDecisionsFromInbox(page);
      const cards = page.locator('[data-event-choice]');
      assert(await cards.count() === 2, 'Waiting decision has no choice cards');
      for (const card of await cards.all()) {
        assert(await card.getAttribute('data-state') === 'locked', 'Waiting choice card is not marked locked');
        const look = await card.evaluate(node => {
          const reason = node.querySelector('.nrl-cardpart-reason');
          const art = node.querySelector('.nrl-cardpart-art');
          const r = reason?.getBoundingClientRect();
          const line = reason && parseFloat(getComputedStyle(reason).lineHeight || '0');
          return { text: reason?.textContent, filter: art && getComputedStyle(art).filter,
            visible: !!r && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight,
            lines: r && line ? Math.round((r.height - 6) / line) : 0 };
        });
        assert(look.text === 'Choose a league first' && look.visible, `Locked reason is not on the card: ${JSON.stringify(look)}`);
        assert(look.lines <= 1, `Locked reason wraps to ${look.lines} lines`);
        assert(/grayscale/.test(look.filter ?? ''), `Locked card is not greyed out: ${look.filter}`);
      }
      await shot('locked-decision-cards');
      const pending = () => page.evaluate(() => window.__nrlState().eventDeck.pending.map(p => p.id).join());
      const waiting = await pending();
      await cards.first().tap({ force: true }); // aria-disabled: Playwright would not tap it unforced
      assert(await pending() === waiting, 'A locked card answered the decision');
      await page.getByRole('button', { name: 'Later', exact: true }).tap();

      await openChoice(page);
      const before = await state(page);
      const current = progress(before).accepted.leagueId;
      const other = before.competitions.world.divisions.find(d => d.id !== current
        && before.competitions.world.divisions.length > 1);
      let leagueId = current;
      if (other && await page.locator(`[data-nrl-league-choice="${other.id}"]`).getAttribute('data-eligibility') === 'eligible') leagueId = other.id;
      report.keptLeague = leagueId; report.nonDefault = leagueId !== current;
      await page.locator(`[data-nrl-league-choice="${leagueId}"]`).tap();
      await page.locator(CONFIRM).tap();
      const warning = page.locator('[data-contract-expiry]');
      await warning.waitFor();
      const due = before.squad.filter(({ deal }) => deal && deal.endSeason <= before.season
        && !(deal.renewal && deal.renewal.startSeason <= before.season + 1 && deal.renewal.endSeason > before.season));
      assert(await warning.getAttribute('aria-label') === `${due.length} of ${before.squad.length} players will leave`, 'Warning has the wrong count');
      await shot('warning');
      await warning.locator('[data-contract-expiry-review]').tap();
      const sheet = page.locator('.nrl-screen-region[data-screen-key="contracts"]');
      await sheet.waitFor();
      const back = sheet.locator('[data-back]').first();
      assert((await back.textContent()).includes('League'), 'Contracts does not lead back to the league');
      await sheet.locator(`[data-contract-renew="${leaving[0].id}"]`).tap();
      // A deal in its last season is replaced on the spot (no queued renewal): it now ends after this season.
      await page.waitForFunction(([id, season]) => {
        const deal = window.__nrlState().squad.find(p => p.id === id)?.deal;
        return !!deal && (deal.endSeason > season || !!deal.renewal);
      }, [leaving[0].id, before.season]);
      await shot('contracts-renewed');
      await back.tap();
      await page.locator(CHOOSER).waitFor();
      assert(await page.locator(`[data-nrl-league-choice="${leagueId}"]`).getAttribute('aria-pressed') === 'true', 'League choice was not kept');
      const status = await page.locator(STATUS).innerText();
      assert(status.includes('Contracts reviewed') && status.includes(`Season ${before.season + 1}`), `Status does not explain the next tap: ${status}`);
      assert((await state(page)).season === before.season, 'Coming back started the season on its own');
      await shot('league-kept');

      await page.locator(CONFIRM).tap();
      await page.locator(CHOOSER).waitFor({ state: 'detached' });
      assert(!(await warning.count()), 'The warning asked again about players already reviewed');
      const entered = await state(page);
      assert(entered.season === before.season + 1 && progress(entered).accepted.leagueId === leagueId,
        `The next tap did not start Season ${before.season + 1} in the kept league`);
      assert(entered.squad.some(p => p.id === leaving[0].id) && !entered.squad.some(p => p.id === leaving[1].id),
        'Rollover kept the wrong players');
      report.season = entered.season;
    });
    for (const pack of ['au', 'uk']) {
      for (const [season, rank, name] of [[1, 0, 'title-stay'], [2, 1, 'title-up'], [3, 0, 'retained-cap-down'],
        [4, 1, 'losing-year-return-up'], [4, 0, 'losing-year-stay']]) {
        const small = season >= 3;
        await record(`${pack}-controlled-${name}`, { width: small ? 568 : 844, height: small ? 320 : 390 }, async (page, report, shot) => {
          report.evidence = 'controlled-sporting-results';
          const source = JSON.parse(readFileSync(join(controlledOut, `${pack}-season-${season}-closed.json`), 'utf8'));
          if (small) source.settings.textSize = 'larger';
          await page.addInitScript(([key, raw]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, raw); }, [SAVE, JSON.stringify(source)]);
          await page.goto(BASE); await page.locator('[data-nrl-continue-1]').tap(); await page.locator(CHOOSER).waitFor();
          const access = JSON.stringify(progress(source).access);
          const gate = await state(page);
          assert(progress(gate).phase === 'next-season-choice' && JSON.stringify(progress(gate).access) === access,
            'Annual normal admission changed the gate or earned access');
          await closeChoice(page); await openNav(page, 'history');
          const row = page.locator(`[data-history-season="${season}"]`);
          const savedLeague = source.history.find(entry => entry.season === season).league;
          const division = source.competitions.world.divisions.find(d => d.id === savedLeague.leagueId);
          const leagueDetails = row.locator('.nrl-history-league');
          await leagueDetails.scrollIntoViewIfNeeded();
          const historyText = await leagueDetails.innerText();
          const prize = savedLeague.titlePrize;
          assert(historyText.includes(division.name), 'Season history omits the league played');
          assert(prize ? historyText.includes(`Title prize $${prize.amount.toLocaleString('en-US')}`) : !historyText.includes('Title prize'),
            'Season history disagrees with the saved title prize');
          assert(await leagueDetails.evaluate(detail => {
            const bounds = detail.getBoundingClientRect();
            const row = detail.parentElement.getBoundingClientRect();
            const viewport = detail.closest('.nrl-history-rows').getBoundingClientRect();
            return detail.scrollWidth <= detail.clientWidth && bounds.bottom <= row.bottom
              && bounds.top >= viewport.top - 1 && bounds.bottom <= viewport.bottom + 1;
          }), 'Season history clips the league or prize text');
          if (season === 1 || season === 3) await shot('history-league');
          await row.locator('.nrl-history-review').tap();
          await page.locator('.nrl-review-body').waitFor();
          await shot('review-unlock');
          await openNav(page, 'club');
          if (season === 4) {
            await openNav(page, 'kit');
            await page.locator('[data-club-rename]').fill('Renamed League Club');
            await page.locator('[data-club-rename]').locator('..').locator('.nrl-rename-save').tap();
            assert((await state(page)).clubName === 'Renamed League Club', 'Club rename did not save');
          }
          await openChoice(page); await resume(page); await page.locator(CHOOSER).waitFor();
          const reopened = await state(page);
          assert(reopened.season === season && reopened.money === source.money && JSON.stringify(progress(reopened).access) === access,
            'Annual close/rename/reload changed cash, cursor or permanent access');
          if (season === 4) assert(reopened.clubName === 'Renamed League Club', 'Renamed club did not survive reload');
          const target = source.competitions.world.divisions.find(d => d.rank === rank);
          const card = page.locator(`[data-nrl-league-choice="${target.id}"]`);
          assert(await card.getAttribute('data-eligibility') === 'eligible', 'Earned choice became locked');
          await card.tap();
          const copy = await page.locator(DETAIL).innerText();
          if (rank > 0) assert(/Permanently unlocked/.test(copy), 'Unlocked league omits earned-title evidence');
          if (season >= 3) assert(/450,000/.test(copy), 'Downward/return preview lost retained 450,000 cap');
          await page.locator(DETAIL).evaluate(el => { el.scrollTop = el.scrollHeight; });
          assert(!(await reachProblems(page, CHOOSER, [CONFIRM])).length, 'Annual confirm is unreachable');
          assert(await page.locator(CONFIRM).evaluate(el => el.getBoundingClientRect().height) >= 44, 'Annual confirm is below 44px');
          const capRow = page.locator('[data-nrl-league-finance] .nrl-league-row').first();
          await capRow.evaluate(row => {
            const detail = row.closest('[data-nrl-league-detail]');
            detail.scrollTop += row.getBoundingClientRect().top - detail.getBoundingClientRect().top - 15;
          });
          assert(await page.locator(CONFIRM).getAttribute('aria-disabled') === 'false', 'Eligible annual choice is disabled');
          await shot('annual-preview');
          await confirmAnnualChoice(page, reopened, shot);
          const entered = await state(page);
          const receipt = progress(entered).accepted;
          assert(entered.season === season + 1 && receipt.leagueId === target.id && entered.money === source.money,
            'Annual confirmation changed the wrong league, year or cash');
          assert(JSON.stringify(progress(entered).access) === access, 'Annual selection revoked permanent access');
          if (season >= 3) assert(entered.capAccount.tier === 'championship', 'Downward selection reduced retained salary cap');
          assert(receipt.quote.commitments[0].tier === entered.capAccount.tier && receipt.annualChanges.commitments[0].tier === entered.capAccount.tier,
            'Saved entry commitments disagree with retained cap');
          const acceptedMoney = entered.money;
          await resume(page);
          const reloaded = await state(page);
          assert(reloaded.money === acceptedMoney && JSON.stringify(progress(reloaded).accepted) === JSON.stringify(receipt),
            'Accepted annual entry changed on normal reload');
          await skipIntro(page);
          await openNav(page, 'fixtures'); await shot('accepted-schedule');
          if (season >= 3) { await openNav(page, 'finance'); await shot('accepted-finance'); }
          report.season = season; report.leagueId = target.id; report.cap = receipt.quote.commitments[0].cap;
          report.entryId = receipt.receiptId; report.closeId = progress(source).close.id; report.money = acceptedMoney;
        });
      }
    }
  } catch (error) {
    reports.push({ tag: 'controlled-fixture-generation', evidence: 'controlled-sporting-results', ok: false, error: String(error) });
    log(`FAIL League career controlled fixture generation: ${error}`);
  }
  for (const [width, height] of [[844, 390], [667, 375], [568, 320]]) {
    for (const size of ['normal', 'large', 'larger']) {
      await record(`${width}x${height}-${size}`, { width, height }, async (page, report, shot) => {
        const raw = initialSaves.get('au'); assert(raw, 'Fresh production initial save is unavailable');
        // This is the actual earlier UI-created save. Set text through Settings below.
        await page.addInitScript(([key, raw]) => { localStorage.setItem(key, raw); }, [SAVE, raw]);
        await page.goto(BASE); await page.locator('[data-nrl-continue-1]').tap(); await page.locator(CHOOSER).waitFor();
        await closeChoice(page);
        await openNav(page, 'settings'); await page.locator('.nrl-settings-modal').waitFor();
        await page.locator(`.nrl-settings-textsize [data-seg="${size}"]`).tap();
        await page.locator('.nrl-settings-modal .nrl-screen-x').tap();
        assert(await page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? 'normal') === size, 'Settings text size did not apply');
        await openChoice(page); await inspectChoice(page, shot);
        report.textSize = size;
      });
    }
  }
  await record('save-rollback-delete-writers', { width: 667, height: 375 }, checkWriterBoundaries);
  await record('pending-import-slot-filled', { width: 844, height: 390 }, checkPendingImport);
  await record('same-career-in-two-tabs', { width: 667, height: 375 }, checkCareerTabs);
  writeFileSync(join(out, 'report.json'), JSON.stringify(reports, null, 2));
  return reports.filter(report => !report.ok).length;
}
