import { showOpeningLibrary, skipOpeningReveal } from './rogueliteOpening.mjs';
// Production contest commands, saved clash playback and the club's real weekly clock.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, IPHONE_UA, closeWeekSummary, leaveFullTimeForClub, openNav, openLeaguePanel, skipFromPill, setupStep, confirmStartingLeague, slotMenu, log } from '../common.mjs';

const SAVE = 'nrl-sim-save-slot-1';
const SIDECAR = 'nrl-live-match-1';
const DIALOG = '[data-challenge-dialog]';
const state = page => page.evaluate(() => window.__nrlState());
const record = (s, edition = 'showground') => s.competitions.individualChallenges?.find(r => r.season === s.season && r.editionId === edition);
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const fixture = (pack, week) => JSON.parse(readFileSync(`tests/fixtures/saves/v34-challenges/v34-${pack}-week-${week}.json`, 'utf8'));

async function continueCareer(page, raw) {
  await page.locator('[data-nrl-continue-1]').click();
  await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
  const s = JSON.parse(raw);
  if (!s.settings.hintsSeen?.includes('expansion-intro')) await page.locator('[data-expansion-work]').click();
  if (!s.settings.tutorialDone) await page.locator('.nrl-tutorial-skip').click();
}
async function install(page, s) {
  const raw = JSON.stringify(s);
  await page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [SAVE, raw]);
  await page.goto(BASE);
  await continueCareer(page, raw);
}
async function reload(page) {
  const raw = await page.evaluate(key => localStorage.getItem(key), SAVE);
  await page.reload();
  await continueCareer(page, raw);
}
async function open(page, edition = 'showground') {
  // A booked contest presents itself at its week; if its entry is already up, the dock is covered
  // (a tap on League then waits out the 30s). Use it as it is.
  if (await page.locator('[data-challenge-start]').waitFor({ timeout: 1500 }).then(() => true, () => false)) return;
  await openNav(page, 'fixtures');
  await openLeaguePanel(page, 'extras');
  const opener = page.locator(`[data-challenge-open="${edition}"]`);
  await opener.evaluate(el => el.scrollIntoView({block:'center'}));
  await opener.click();
  await page.locator(DIALOG).waitFor();
}
async function stableToastAim(page, selector, label) {
  // Layout-only regression: the real toast system left an 86px reserve in
  // these dialogs, then removed it. Reproduce that spacing change in one
  // task, without changing any career data or contest command.
  const aim = await page.evaluate(selector => {
    const body = document.querySelector('[data-challenge-dialog] .duel-body');
    const button = document.querySelector(selector);
    body.classList.add('nrl-toast-reserve');
    body.style.setProperty('--nrl-toast-pad', '86px');
    const before = button.getBoundingClientRect();
    const x = before.x + before.width / 2, y = before.y + before.height / 2;
    body.classList.remove('nrl-toast-reserve');
    body.style.removeProperty('--nrl-toast-pad');
    const after = button.getBoundingClientRect();
    return { x, y, movement: Math.max(...['x','y','width','height'].map(k => Math.abs(before[k] - after[k]))),
      hittable: button.contains(document.elementFromPoint(x, y)) };
  }, selector);
  assert(aim.movement <= 1, `Toast reserve moved ${label} by ${aim.movement}px`);
  assert(aim.hittable, `Original ${label} aim no longer hits its button`);
  return aim;
}
async function leave(page) {
  // Cover both booked entries and earned reports in the genuine journeys.
  // Detachment alone is insufficient: a missed aim can close the backdrop.
  const aim = await stableToastAim(page, '[data-challenge-leave]', 'Back to club');
  await page.mouse.click(aim.x, aim.y);
  await page.locator(DIALOG).waitFor({ state: 'detached' });
}
async function confirm(page, checkToastReserve = false) {
  if (checkToastReserve) {
    const aim = await stableToastAim(page, '[data-challenge-confirm]', 'Confirm booking');
    await page.mouse.click(aim.x, aim.y);
  } else await page.locator('[data-challenge-confirm]').click();
  await page.waitForFunction(() => !document.querySelector('[data-challenge-confirm]'));
}
async function book(page, id, checkToastReserve = false) {
  await page.locator(`[data-challenge-player="${id}"]`).click();
  await confirm(page, checkToastReserve);
}
async function controls(page) {
  for (const control of await page.locator(`${DIALOG} button`).all()) {
    if (!await control.isVisible() || await control.isDisabled()) continue;
    await control.scrollIntoViewIfNeeded();
    const issue = await control.evaluate(el => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.width < 44 || r.height < 44 ? 'target below 44px' : r.left < -1 || r.right > innerWidth + 1 ? 'horizontal overflow'
        : !hit || !el.contains(hit) ? 'obscured' : null;
    });
    assert(!issue, `${await control.textContent()}: ${issue}`);
  }
}
async function advance(page, inspectMatch) {
  const s = await state(page);
  await openNav(page, 'club');
  await page.locator('[data-hud="advance"]').click();
  const next = () => page.waitForFunction(n => {
    if (document.querySelector('[data-skip-events]')) return 'event';
    if (document.querySelector('[data-ask-proceed]')) return 'ask';
    // A won match can leave a Card Week match pick waiting; it opens over Play week and holds it.
    if (document.querySelector('[data-card-pick]')) return 'pick';
    if (document.querySelector('.nrl-mo-controls [data-skip-pill]')) return 'match';
    return window.__nrlState().competitions.calendar.elapsedIntervals > n ? 'done' : false;
  }, s.competitions.calendar.elapsedIntervals, { timeout: 60000 }).then(h => h.jsonValue());
  let stage = await next();
  for (let picks = 0; stage === 'ask' || stage === 'event' || stage === 'pick'; ) {
    // This journey deliberately advances past unrelated optional entries.
    if (stage === 'pick') {
      // The pick stays waiting (the tray keeps its pick badge). Close it with its own close button,
      // then press Play week again only if the week has not already advanced.
      if (++picks > 3) throw new Error('A Card Week pick kept reopening over Play week');
      // A plain DOM click: a Playwright tap would run the startMickPreset locator handler first, which closes the pick itself.
      await page.evaluate(() => document.querySelector('[data-card-pick] .nrl-screen-x')?.click());
      await page.locator('[data-card-pick]').waitFor({ state: 'detached' });
      if ((await state(page)).competitions.calendar.elapsedIntervals === s.competitions.calendar.elapsedIntervals) {
        await openNav(page, 'club');
        await page.locator('[data-hud="advance"]').click();
      }
    } else {
      await page.locator(stage === 'event' ? '[data-skip-events]' : '[data-ask-proceed]').click();
    }
    stage = await next();
  }
  if (stage === 'match') {
    await page.waitForFunction(k => !!localStorage.getItem(k), SIDECAR);
    if (inspectMatch) await inspectMatch();
    await skipFromPill(page);
    await leaveFullTimeForClub(page);
  }
  await page.waitForFunction(n => window.__nrlState().competitions.calendar.elapsedIntervals === n + 1, s.competitions.calendar.elapsedIntervals);
}
async function startDue(page, firstGuide = true, shot) {
  const before = await state(page);
  // Mandatory contest entry belongs to Play week, including while a sheet hides
  // Events. Closing it must return focus to the visible initiating control.
  for (const screen of ['club', 'squad', 'fixtures']) {
    await openNav(page, screen);
    await page.locator('[data-hud="advance"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-challenge-start]').waitFor();
    // Escape preserves an underlying sheet so the check catches focus attempts
    // on the hidden Events card, as well as the normal bare-club entry path.
    await page.keyboard.press('Escape');
    await page.locator(DIALOG).waitFor({ state: 'detached' });
    assert(await page.evaluate(() => {
      const el = document.activeElement;
      if (!(el instanceof HTMLButtonElement)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
        && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), `Mandatory contest from ${screen} lost focus to a hidden or obscured control`);
    assert((await state(page)).competitions.calendar.elapsedIntervals === before.competitions.calendar.elapsedIntervals,
      'Closing the due contest advanced the club clock');
  }
  await openNav(page, 'club');
  await page.locator('[data-hud="advance"]').click();
  await page.locator('[data-challenge-start]').waitFor();
  assert((await state(page)).competitions.calendar.elapsedIntervals === before.competitions.calendar.elapsedIntervals, 'Due contest advanced the club clock');
  await page.locator('[data-challenge-start]').click();
  await page.locator('[data-challenge-call]').first().waitFor();
  const guide = page.locator('[data-challenge-guide]');
  if (firstGuide) {
    await guide.waitFor();
    assert((await guide.innerText()).includes('What beats what'), 'Opening guide omitted the matchup chart');
    await page.keyboard.press('Tab');
    assert(await guide.evaluate(el => el.contains(document.activeElement)), 'Focus left the rules popup');
    await shot?.('how-to-play');
    await page.locator('[data-challenge-help-close]').click();
  } else assert(!await guide.isVisible(), 'The guide repeated in the same career');
}
async function finishByPicking(page, edition = 'showground', picks = []) {
  for (let i = 0; i < 7; i++) {
    const before = record(await state(page), edition);
    if (before.status !== 'coaching') break;
    const at = before.contest.progress.clashIndex;
    const choice = picks[at] ? page.locator(`[data-challenge-call="${picks[at]}"]`) : page.locator('[data-challenge-call]').first();
    const call = await choice.getAttribute('data-challenge-call');
    await choice.click();
    await page.locator('[data-challenge-skip]').click();
    const { clashes } = record(await state(page), edition).contest;
    assert(clashes.length === at + 1 && clashes[at].playerCall === call, 'A manual pick must play exactly one clash');
  }
  await page.locator('[data-challenge-podium]').waitFor();
}

async function startMickPreset(page, preset) {
  // League matches also offer unrelated cards. Leave those picks waiting so the
  // preset roster remains comparable when the coach returns from a fixture.
  const matchPick = page.locator('[data-card-pick]');
  await page.addLocatorHandler(matchPick, () => matchPick.locator('.nrl-screen-x').tap());
  await page.addInitScript(() => {
    localStorage.setItem('nrl-sim-labs', JSON.stringify({ visible: true, on: { 'card-week': true }, hintsSeen: [] }));
    localStorage.setItem('nrlsim.iosInstallHintShown', '1');
  });
  await page.goto(BASE);
  await setupStep(page);
  await page.locator('[data-nrl-roguelite]').check();
  await page.locator('[data-nrl-mick-preset]').selectOption(preset);
  await page.locator('[data-nrl-start]').tap();
  await skipOpeningReveal(page);
  await showOpeningLibrary(page);
  await page.locator('[data-opening-confirm]').tap();
  await confirmStartingLeague(page);
  await page.locator('[data-expansion-work]').tap();
  await page.locator('.nrl-tutorial-skip').tap();
}

export async function runIndividualChallenges(browser) {
  const out = join(OUT_ROOT, 'webkit', 'individual-challenges');
  mkdirSync(out, { recursive: true });
  const reports = [];
  const journey = async (name, size, fn) => {
    const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, serviceWorkers: 'block', hasTouch: true,
      isMobile: true, userAgent: IPHONE_UA });
    const page = await context.newPage();
    await page.addInitScript(closeWeekSummary);
    const report = { name, ok: false, errors: [], evidence: 'genuine v34 career, production migration and head-to-head commands, actual club match simulation' };
    page.on('pageerror', e => report.errors.push(e.message));
    const shot = label => page.screenshot({ path: join(out, `${name}-${label}.png`), animations: 'disabled' });
    try {
      await fn(page, report, shot);
      assert(!report.errors.length, report.errors.join('; '));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Page overflows horizontally');
      report.ok = true;
    } catch (error) { report.error = error.stack ?? String(error); await shot('failure').catch(() => {}); }
    finally { await context.close(); }
    reports.push(report);
    log(`${report.ok ? 'ok' : 'FAIL'} Individual challenge ${name}${report.error ? ': '+report.error : ''}`);
  };

  await journey('au-manual-reload-568x320', [568, 320], async (page, report, shot) => {
    const s = fixture('au', 5), after = fixture('au', 6);
    const id = after.lineup.starters.find(id => s.squad.some(p => p.id === id && !p.injuredWeeks && !p.suspendedWeeks)
      && after.squad.some(p => p.id === id && !p.injuredWeeks && !p.suspendedWeeks));
    assert(id, 'No fit recorded starter');
    await install(page, s);
    await open(page);
    await page.locator(`[data-challenge-player="${id}"]`).click();
    await controls(page);
    await page.locator('.duel-body').evaluate(body => { body.scrollTop = 0; });
    await shot('entry');
    await book(page, id); await leave(page); await advance(page); await startDue(page, true, shot);
    await page.locator('[data-challenge-help]').click();
    await page.locator('[data-challenge-guide]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-challenge-guide]').waitFor({ state: 'hidden' });
    assert(await page.locator('[data-challenge-help]').evaluate(el => document.activeElement === el), 'Closing help lost focus');
    await shot('full-width-coaching');
    const start = await state(page);
    const calls = ['power','shoot','angle','track','controlled','wrap'];
    for (let i = 0; i < calls.length; i++) {
      const laysOut = await page.locator(DIALOG).evaluate(dialog => {
        const frame = dialog.getBoundingClientRect();
        const lane = dialog.querySelector('[data-challenge-lane]').getBoundingClientRect();
        const picks = Array.from(dialog.querySelectorAll('[data-challenge-call]'), el => el.getBoundingClientRect());
        return Math.abs(lane.width - frame.width) <= 1 && picks.length === 3
          && picks.every(pick => pick.top >= lane.bottom && pick.bottom <= frame.bottom && pick.top === picks[0].top);
      });
      assert(laysOut, 'The full-width lane and three move buttons do not fit at 568×320');
      await controls(page);
      assert(!await page.locator('[data-challenge-attack], [data-challenge-defence]').count(), 'A move was revealed before lock-in');
      assert(!await page.locator('[data-challenge-watch], [data-challenge-options], [data-challenge-finish]').count(), 'Manual play showed automatic coaching controls');
      await page.locator(`[data-challenge-call="${calls[i]}"]`).click();
      if (i === 0) {
        await page.waitForFunction(() => {
          const scene = window.__nrlGame.scene.getScene('IndividualChallenge');
          const picks = document.querySelectorAll('[data-challenge-attack], [data-challenge-defence]');
          if (!scene.active?.playback.lane.clash || picks.length !== 2 || scene.elapsed >= 0) return false;
          document.querySelector('[data-challenge-pause]').click();
          return true;
        });
        await shot('revealed-picks');
        await page.locator('[data-challenge-pause]').click();
        // Pause in the contact frame, in the same browser task that detects
        // it. Waiting for an actionability check can span the whole hit on CI.
        const paused = await page.waitForFunction(() => {
          const scene = window.__nrlGame.scene.getScene('IndividualChallenge');
          const pause = document.querySelector('[data-challenge-pause]');
          if (!pause || !scene.active?.playback.lane.clash || scene.elapsed < 820) return false;
          pause.click();
          return scene.elapsed;
        }).then(h => h.jsonValue());
        await page.waitForTimeout(450);
        assert(await page.evaluate(() => window.__nrlGame.scene.getScene('IndividualChallenge').elapsed) === paused,
          'The clash clock advanced while paused');
        assert(!await page.locator('[data-challenge-outcome]').textContent(), 'The paused clash revealed its result early');
      }
      await page.locator('[data-challenge-skip]').waitFor();
      const committed = record(await state(page));
      assert(committed.contest.clashes.length === i + 1, 'Clash was not durably committed before playback');
      const { attack, defence } = committed.contest.clashes[i];
      assert(await page.locator('[data-challenge-attack]').getAttribute('data-challenge-attack') === attack
        && await page.locator('[data-challenge-defence]').getAttribute('data-challenge-defence') === defence,
      'The two revealed moves differ from the saved clash');
      if (i === 0) {
        await shot('paused-carry');
        await page.setViewportSize({ width: 320, height: 568 });
        await page.waitForSelector('html.nrl-rotate-on');
        await shot('portrait');
        await page.setViewportSize({ width: 568, height: 320 });
        await page.waitForSelector('html:not(.nrl-rotate-on)');
        const saved = JSON.stringify(committed.contest.clashes);
        await reload(page); await open(page);
        assert(JSON.stringify(record(await state(page)).contest.clashes) === saved, 'Reload changed committed clash');
        assert(!await page.locator('[data-challenge-guide]').isVisible(), 'Reload showed the dismissed rules again');
      } else if (i === 2) {
        await page.locator('[data-challenge-call="track"]').waitFor({ timeout: 10000 });
        assert(record(await state(page)).contest.clashes.length === 3, 'Natural playback did not stop at the next coaching decision');
        await shot('natural-completion');
      } else {
        if (i === 1) {
          const { score } = committed.contest.clashes[i];
          const outcome = page.locator(`[data-challenge-outcome][data-score="${score}"]`);
          await page.waitForFunction(() => {
            const result = document.querySelector('[data-challenge-outcome][data-score]');
            if (!result) return false;
            document.querySelector('[data-challenge-pause]').click();
            return true;
          });
          assert((await outcome.textContent()).includes(`+${score} · Mick’s crew`), 'Defence awarded the carry points to the wrong side');
          const { playerScore, crewScore } = committed.contest.progress;
          assert(await page.locator('[data-challenge-tally]').textContent() === `You ${playerScore} – ${crewScore} Crew`,
            'The live tally differs from the saved clash');
          await shot('paused-defence-outcome');
        }
        await page.locator('[data-challenge-skip]').click();
      }
      assert((await state(page)).competitions.calendar.elapsedIntervals === start.competitions.calendar.elapsedIntervals, 'Coaching ticked the club clock');
    }
    if (record(await state(page)).status === 'coaching') {
      await page.locator('[data-challenge-call="power"]').click();
      await page.locator('[data-challenge-skip]').click();
    }
    await page.locator('[data-challenge-podium]').waitFor(); await controls(page); await shot('earned');
    const earned = record(await state(page));
    assert(!earned.award, 'Contest paid before club interval');
    await leave(page);
    await advance(page, async () => {
      const raw = JSON.parse(await page.evaluate(k => localStorage.getItem(k), SIDECAR));
      assert(!JSON.stringify(raw).includes('"id":"'+id+'"'), 'Participant appeared in club live sidecar');
    });
    const settled = record(await state(page));
    assert(settled.status === 'completed' && settled.award, 'Player did not return with award');
    const receipt = JSON.stringify(settled.award);
    await reload(page); await open(page); await shot('returned');
    assert(JSON.stringify(record(await state(page)).award) === receipt, 'Reload changed award receipt');
    report.result = { participant: id, clashes: settled.contest.clashes.length, result: settled.contest.progress.result, award: settled.award };
  });

  await journey('uk-manual-667x375', [667, 375], async (page, report, shot) => {
    const s = fixture('uk', 5), after = fixture('uk', 6);
    const id = s.squad.find(p => !p.injuredWeeks && !p.suspendedWeeks && after.squad.some(q => q.id === p.id && !q.injuredWeeks && !q.suspendedWeeks))?.id;
    assert(id, 'No fit recorded UK entrant');
    await install(page, s); await open(page); await book(page, id); await leave(page); await advance(page); await startDue(page);
    await controls(page); await shot('manual-coaching');
    await finishByPicking(page); await shot('earned');
    await leave(page); await advance(page);
    assert(record(await state(page)).status === 'completed', 'UK contest failed to return');
    report.award = record(await state(page)).award;
  });

  await journey('both-editions-larger-844x390', [844, 390], async (page, report, shot) => {
    const s = fixture('au', 5);
    const later = fixture('au', 6);
    const p = s.squad.filter(p => !p.injuredWeeks && !p.suspendedWeeks && later.squad.some(q => q.id === p.id && !q.injuredWeeks && !q.suspendedWeeks))
      .sort((a, b) => (b.stats.strength + b.stats.speed + b.stats.footyIQ) - (a.stats.strength + a.stats.speed + a.stats.footyIQ))[0];
    assert(p, 'No fit qualification entrant in the genuine fixture');
    await install(page, s);
    await openNav(page, 'settings');
    await page.locator('.nrl-settings-textsize [data-seg="larger"]').click();
    await page.locator('.nrl-settings-modal .nrl-screen-x').click();
    await open(page); await book(page, p.id, true); await controls(page); await shot('larger-booked');
    await leave(page); await advance(page); await startDue(page, true, shot);
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); assert(await page.locator(DIALOG).evaluate(el => el.contains(document.activeElement)), 'Focus left contest dialog'); }
    await controls(page); await shot('larger-coaching');
    // This saved AU fixture earns the invitation through six counter picks.
    await finishByPicking(page, 'showground', ['angle','shoot','power','shoot','power','wrap']);
    assert(record(await state(page)).contest.progress.result === 'won', 'Qualification fixture did not win');
    await leave(page); await advance(page);
    while ((await state(page)).week < 8) await advance(page);
    // Begin before the Invitational opens in Week 13. A genuine earned title
    // qualifies this club; no fixture, honour or contest result is manufactured.
    const reminder = page.locator('[data-event-reminder]');
    async function reviewInvitationalReminder() {
      if (/Invitational/.test(await reminder.innerText())) return true;
      // Missions can lapse before Week 13. Keep running past those reminders.
      await page.locator('[data-skip-events]').click();
      return false;
    }
    let reminded = false;
    for (let attempt = 0; attempt < 12 && !reminded; attempt++) {
      const beforeRun = await state(page);
      assert(beforeRun.week <= 13, 'Long advance silently crossed the Invitational deadline');
      await openNav(page, 'club');
      await page.locator('.nrl-hud-menu-toggle').click();
      await page.locator('.nrl-hud-menu-item').filter({ hasText: 'To season end' }).click();
      for (let step = 0; step < 8; step++) {
        const stage = await page.waitForFunction(n => {
          if (document.querySelector('[data-event-reminder]')) return 'event';
          if (document.querySelector('[data-confirm-advance]')) return 'confirm';
          if (document.querySelector('[data-ask-proceed]')) return 'ask';
          if (window.__nrlState().competitions.calendar.elapsedIntervals > n) return 'started';
          return false;
        }, beforeRun.competitions.calendar.elapsedIntervals, { timeout: 120000 }).then(h => h.jsonValue());
        if (stage === 'event') {
          reminded = await reviewInvitationalReminder();
          if (reminded) break;
          continue;
        }
        if (stage === 'started') break;
        await page.locator(stage === 'confirm' ? '[data-confirm-advance]' : '[data-ask-proceed]').click();
      }
      if (!reminded) {
        await page.waitForFunction(() => !document.querySelector('.nrl-dock[data-advancing]'), null, { timeout: 120000 });
        while (!reminded && await reminder.count()) {
          reminded = await reviewInvitationalReminder();
          if (!reminded) await page.waitForFunction(() => !document.querySelector('.nrl-dock[data-advancing]'), null, { timeout: 120000 });
        }
      }
      assert((await state(page)).week <= 13, 'Long advance silently skipped later-opening entry');
      if (!reminded) await page.keyboard.press('Escape'); // close an unrelated new decision; next run asks before defaulting it
    }
    assert(reminded, 'Long advances never surfaced the newly open Invitational');
    const held = (await state(page)).competitions.calendar.elapsedIntervals;
    await shot('later-opening-reminder');
    await page.locator('[data-review-events]').click();
    await page.locator('[data-open-opportunity="invitational"]').click();
    await page.locator(DIALOG).waitFor();
    assert((await state(page)).competitions.calendar.elapsedIntervals === held, 'Review resumed the cancelled long advance');
    report.laterOpeningReminderWeek = (await state(page)).week;
    assert(report.laterOpeningReminderWeek === 13, 'The Invitational warning appeared outside Week 13');
    await page.locator('[data-challenge-player]').first().waitFor();
    const now = await state(page);
    const entrant = now.squad.find(q => !q.injuredWeeks && !q.suspendedWeeks);
    await book(page, entrant.id); await shot('invitation'); await leave(page);
    while ((await state(page)).week < 14) await advance(page);
    await startDue(page, false); await finishByPicking(page, 'invitational'); await leave(page); await advance(page);
    const end = await state(page);
    assert(record(end).status === 'completed' && record(end, 'invitational').status === 'completed', 'Both annual editions were not completed');
    await reload(page); await open(page, 'invitational'); await shot('invitation-return');
    report.awards = end.competitions.individualChallenges.map(r => ({edition: r.editionId, award: r.award}));
  });

  for (const preset of ['thin', 'ready']) {
    await journey('mick-derby-' + preset, [844, 390], async (page, report, shot) => {
      report.evidence = 'Preset selected through new career setup, genuine League fixtures and contest commands';
      await startMickPreset(page, preset);
      const initial = await state(page);
      const branch = initial.roguelite.mick;
      const half = initial.squad.find(player => player.id === branch.participantId);
      assert(branch.preset === preset && half?.name === 'Finn Marlow', 'Preset did not start the named half');
      assert(initial.lineup.starters.includes(half.id), 'The named half must start in both scenarios');
      await openNav(page, 'fixtures');
      assert(!await page.locator('[data-challenge-open="showground"]').count(), 'Derby offer appeared before Week 5');
      while ((await state(page)).week < 5) await advance(page);
      await open(page);
      const offer = await page.locator(DIALOG).innerText();
      assert(offer.includes(half.name) && /Invitational/i.test(offer), 'Offer omitted the participant or invitation');
      // Both ten-player presets have one named cover player with the authored position.
      const replacement = preset === 'thin' ? 'Reg Tie-Up' : 'Clancy Tacklebox';
      assert(preset === 'thin' ? /\(PR\) covers halfback out of position/.test(offer) : /\(HB\) covers halfback\./.test(offer), 'Offer did not show the preset cover');
      assert(offer.includes(replacement) && offer.includes('Broken Hill'), 'Offer omitted the actual derby or projected cover');
      report.offer = offer;
      await shot('decision');
      if (preset === 'thin') {
        await page.locator('[data-challenge-keep]').click();
        await page.waitForFunction(() => window.__nrlState().roguelite.mick.decision === 'keep');
        await reload(page);
        const kept = await state(page);
        assert(kept.roguelite.mick.decision === 'keep' && kept.lineup.starters.includes(half.id), 'Keep was lost on reload');
        assert(!record(kept), 'Keep created a Showground booking');
        await openNav(page, 'events'); // SEASON ▸ Events (#1378: the grounds' Events card is gone)
        const listing = page.locator('[data-opportunity="showground"]');
        assert(/closed/i.test(await listing.innerText()), 'The ordinary Events screen reopened the camp offer');
        await page.keyboard.press('Escape');
        while ((await state(page)).week < 6) await advance(page);
        let played = false;
        await advance(page, async () => {
          const raw = await page.evaluate(key => localStorage.getItem(key), SIDECAR);
          assert(raw.includes('"id":"' + half.id + '"'), 'Keep omitted Finn from the live derby roster');
          played = true;
          await shot('derby-with-finn');
        });
        assert(played, 'Keep never reached the derby');

        return;
      }
      await confirm(page);
      await reload(page);
      const booked = await state(page);
      assert(booked.roguelite.mick.decision === 'send' && record(booked)?.participantId === half.id, 'Send booking was lost on reload');
      while ((await state(page)).week < 6) await advance(page);
      await open(page);
      await page.locator('[data-challenge-start]').tap();
      await page.locator('[data-challenge-call]').first().waitFor();
      // The rules popup opens on the first clash of a career.
      await page.locator('[data-challenge-guide]').waitFor();
      await page.locator('[data-challenge-help-close]').click();
      await finishByPicking(page);
      await leave(page);
      await advance(page, async () => {
        const match = await page.evaluate(key => localStorage.getItem(key), SIDECAR);
        assert(!JSON.stringify(JSON.parse(match)).includes('"id":"' + half.id + '"'), 'The half played the derby while away');
        await shot('derby');
      });
      await open(page);
      await page.locator('[data-challenge-podium="completed"]').waitFor();
      await shot('return');
      const camp = record(await state(page));
      assert(camp.award && camp.participantId === half.id, 'Camp did not settle for the named player');
      await leave(page);
      while ((await state(page)).week < 13) await advance(page);
      await open(page, 'invitational');
      const invitation = await page.locator(DIALOG).textContent();
      assert(invitation.includes(half.name) && /four points across your three regular carries to unlock Finn’s card for future careers/i.test(invitation), 'Invitation omitted the player or target');
      await shot('target');
      await confirm(page);
      await leave(page);
      while ((await state(page)).week < 14) await advance(page);
      await open(page, 'invitational');
      await page.locator('[data-challenge-start]').tap();
      await page.locator('[data-challenge-call]').first().waitFor();
      // Finn's saved Invitational draw is fixed: these six picks bank four carry points
      // (the card's target) even though the crew still wins the contest.
      await finishByPicking(page, 'invitational', ['power', 'shoot', 'angle', 'shoot', 'controlled', 'shoot']);
      await leave(page);
      await advance(page);
      await reload(page);
      await open(page, 'invitational');
      const final = record(await state(page), 'invitational');
      assert(final?.participantId === half.id && final.status === 'completed', 'Invitational result did not survive reload');
      await shot('result');
      report.invitational = final.contest.progress;
      assert(final.contest.progress.result === 'won' || final.contest.progress.playerScore >= 4, 'The reference run must earn the card');

      // This browser profile belongs only to this journey. Delete the originating
      // save through the title UI and recruit Finn into a standard roguelite start.
      await page.reload();
      await slotMenu(page, 1);
      await page.locator('[data-nrl-delete-1]').tap();
      await page.locator('[data-nrl-delete-1][data-armed]').tap();
      await page.locator('[data-nrl-new-1]').tap();
      await setupStep(page);
      await page.locator('[data-nrl-roguelite]').check();
      await page.locator('[data-nrl-start]').tap();
      await skipOpeningReveal(page);
      await showOpeningLibrary(page);
      await page.locator('[data-opening-library-select="finnMarlow"]').tap();
      const pick = page.locator('[data-opening-library-card="finnMarlow"]');
      await pick.waitFor();
      await pick.scrollIntoViewIfNeeded();
      await shot('future-library');
      await pick.tap();
      await page.locator('[data-opening-confirm]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      await openNav(page, 'club');
      await page.locator('[data-tray-in-play]').tap();
      await page.locator('[data-opening-card="finnMarlow"]').tap();
      await page.locator('[data-opening-play]').tap();
      await page.locator('[data-card-confirm]').tap();
      await page.waitForFunction(() => window.__nrlState().squad.some(p => p.name === 'Finn Marlow'));
      const future = await state(page);
      const fresh = future.squad.filter(p => p.name === half.name);
      assert(!future.roguelite.mick && fresh.length === 1 && fresh[0].id !== half.id, 'Card failed to recruit one fresh player in an ordinary roguelite career');
    });
  }

  writeFileSync(join(out, 'report.json'), JSON.stringify(reports, null, 2));
  if (reports.some(r => !r.ok)) throw new Error('Individual challenge journeys failed; see '+join(out, 'report.json'));
  return 0;
}
