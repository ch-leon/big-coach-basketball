import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { advanceToMatch, confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, reachProblems, setupStep, setupStepNow, topRightProblems } from '../common.mjs';

// A phone that opens already upright (390×844, the portrait pair of 844×390).
// The rotate card covers the title, the menus, the grounds and the match, and
// the loop sleeps until the phone is sideways. Clicks while the card is up go
// through element.click(): a Playwright tap never lands on what the card covers.
export async function runPortrait(browser) {
  const OUT = join(OUT_ROOT, 'webkit', '390x844-boot');
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const report = { size: '390x844-boot', steps: [], errors: [] };
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
  });
  await ctx.addInitScript(closeWeekSummary);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => report.errors.push(`pageerror: ${e.message}`));
  let n = 0;
  const step = async (name, fn) => {
    n++;
    const rec = { n, name, ok: true, notes: [] };
    try {
      const problems = (await fn(rec)) ?? [];
      if (problems.length) { rec.ok = false; rec.notes.push(...problems); }
    } catch (err) {
      rec.ok = false;
      rec.notes.push(`threw: ${err.message.split('\n')[0]}`);
    }
    rec.file = `${String(n).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: join(OUT, rec.file) }).catch(() => {});
    report.steps.push(rec);
    log(`${rec.ok ? 'ok ' : 'FAIL'} 390x844 ${rec.file}${rec.notes.length ? ` — ${rec.notes.join('; ')}` : ''}`);
  };
  const press = (sel) => page.locator(sel).first().evaluate((el) => el.click());
  const state = () => page.evaluate(() => {
    const g = window.__nrlGame;
    const card = document.querySelector('.nrl-rotate');
    const canvas = document.querySelector('#game-root canvas');
    const box = canvas?.getBoundingClientRect();
    return {
      coarse: matchMedia('(pointer: coarse)').matches,
      portrait: matchMedia('(orientation: portrait)').matches,
      card: !!card && getComputedStyle(card).display !== 'none',
      started: !!g?.loop.started,
      running: g ? g.loop.running : null,
      // In CSS px: the canvas renders at the screen's density, scale.zoom is 1 / it (#627).
      game: g ? `${Math.round(g.scale.gameSize.width * g.scale.zoom)}x${Math.round(g.scale.gameSize.height * g.scale.zoom)}` : '',
      canvas: box ? `${Math.round(box.width)}x${Math.round(box.height)}` : '',
      viewport: `${innerWidth}x${innerHeight}`,
      clock: document.querySelector('.nrl-mo-clock')?.textContent?.trim() ?? '',
      // PLAY WEEK's words, less the decisions count beside them.
      advance: (() => {
        const l = document.querySelector('.nrl-dock-advance-label')?.cloneNode(true);
        l?.querySelector('.nrl-hud-alert')?.remove();
        return l?.textContent?.trim() ?? '';
      })(),
      controls: document.querySelectorAll('.nrl-mo-controls').length,
    };
  });
  // `started` stays true once the loop has been started; `running` drops when it sleeps.
  // Waiting only on `running === false` would pass in the gap before Phaser starts it.
  const asleep = (label) => page.waitForFunction(() => {
    const loop = window.__nrlGame?.loop;
    const card = document.querySelector('.nrl-rotate');
    return !!loop?.started && loop.running === false && !!card && getComputedStyle(card).display !== 'none';
  }, null, { timeout: 15000 }).catch(async () => {
    throw new Error(`${label}: loop not asleep under the rotate card (${JSON.stringify(await state())})`);
  });
  const awake = (label) => page.waitForFunction(() => {
    const g = window.__nrlGame;
    if (!g?.loop.running) return false;
    const card = document.querySelector('.nrl-rotate');
    if (card && getComputedStyle(card).display !== 'none') return false;
    const canvas = document.querySelector('#game-root canvas')?.getBoundingClientRect();
    if (!canvas) return false;
    const size = `${Math.round(g.scale.gameSize.width * g.scale.zoom)}x${Math.round(g.scale.gameSize.height * g.scale.zoom)}`;
    const fills = size === `${innerWidth}x${innerHeight}`
      && Math.abs(canvas.width - innerWidth) <= 1
      && Math.abs(canvas.height - innerHeight) <= 1;
    return fills;
  }, null, { timeout: 8000 }).catch(async () => {
    throw new Error(`${label}: loop did not resume with the canvas filling the screen (${JSON.stringify(await state())})`);
  });
  const turn = (width, height) => page.setViewportSize({ width, height });
  /** PLAY WEEK's label (uppercase in the DOM) while a match is parked. */
  const RESUME = 'RESUME MATCH ▸';

  const prompt = page.locator('.nrl-rotate');
  const next = page.locator('[data-nrl-next]');
  const coveredSetup = async () => {
    await next.evaluate(node => node.focus());
    assert.equal(await next.evaluate(node => node === document.activeElement), false);
    for (const key of ['Tab', 'Enter', 'Tab', 'Space', 'Shift+Tab', 'Enter']) {
      await page.keyboard.press(key);
      assert.equal(await page.evaluate(() => !!document.activeElement?.closest('#ui-root')), false,
        `${key} left focus in the covered UI`);
      assert.equal(await setupStepNow(page), 1, `${key} advanced the covered setup`);
    }
  };
  await step('portrait-startup-keyboard', async () => {
    await page.goto(BASE);
    await page.waitForSelector('[data-nrl-clubname]', { state: 'attached' });
    await page.waitForFunction(() => !document.querySelector('[data-nrl-start]')?.disabled);
    await prompt.waitFor();
    assert.equal((await state()).coarse, true, 'touch browser did not report a coarse pointer');
    assert.equal(await prompt.evaluate(node => node === document.activeElement), true, 'prompt did not take focus');
    await coveredSetup();
  });
  await step('setup-rotation-keyboard', async () => {
    await turn(844, 390);
    await next.waitFor();
    await next.focus();
    assert.equal(await next.evaluate(node => node === document.activeElement), true);
    await turn(390, 844);
    await prompt.waitFor();
    await coveredSetup();
    await turn(844, 390);
    await prompt.waitFor({ state: 'hidden' });
    assert.equal(await next.evaluate(node => node === document.activeElement), true, 'rotation lost focus on Next');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-nrl-setup-step]')?.getAttribute('data-nrl-setup-step') === '2');
  });
  await step('portrait-boot', async (rec) => {
    await turn(390, 844);
    await prompt.waitFor();
    await setupStep(page, 2, { dom: true });
    await press('[data-nrl-start]');
    await confirmStartingLeague(page, press);
    await press('[data-expansion-work]');
    await page.waitForSelector('.nrl-dock', { state: 'attached' });
    await asleep('opened upright');
    const o = await state();
    rec.notes.push(`card over the title and the club, loop asleep, canvas ${o.canvas} in ${o.viewport}`);
  });
  await step('landscape-boot', async (rec) => {
    await turn(844, 390);
    await awake('turned sideways from boot');
    await page.getByRole('button', { name: 'Fit grounds', includeHidden: true }).waitFor({ state: 'detached' });
    const o = await state();
    rec.notes.push(`loop awake, canvas ${o.canvas}`);
  });
  await step('tutorial-skipped', async () => {
    const skip = page.locator('.nrl-tutorial-skip');
    if (!(await skip.count())) return [];
    await skip.tap();
    await page.waitForSelector('.nrl-tutorial', { state: 'detached' });
    // The tour's first step opened Build (#370); back to the grounds, where the decisions chip shows.
    await page.keyboard.press('Escape');
    await page.waitForSelector('.nrl-screen-region', { state: 'detached', timeout: 5000 }).catch(() => {});
    if (await page.locator('.nrl-screen-region').count()) throw new Error('Build stayed open after the tour was skipped');
  });
  // SQUAD opens its Lineup or its list, whichever was last used (SuperCOOKED 30–31).
  const squadSheet = page.locator(':is([data-screen-key="squad"], [data-screen-key="lineup"])');
  let squadView;
  await step('menu-portrait', async (rec) => {
    await page.locator('.nrl-nav > .nrl-btn[data-screen="squad"]').tap();
    await squadSheet.waitFor();
    squadView = await squadSheet.getAttribute('data-screen-key');
    await page.waitForFunction(() => location.hash === '#nrl-back');
    await turn(390, 844);
    await asleep('squad upright');
    assert.equal(await squadSheet.isHidden(), true, 'the rotate card is not covering Squad');
    // Browser Back is a same-document navigation. Wait for the departure from
    // the game's marker so the assertion runs after its Back handler.
    await page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('hashchange', () => resolve(), { once: true });
      history.back();
    }));
    assert.equal(await squadSheet.getAttribute('data-screen-key', { timeout: 3000 }), squadView,
      'browser Back dismissed Squad behind the rotate card');
    assert.equal(await page.evaluate(() => location.hash), '#nrl-back');
    rec.notes.push('card over Squad, loop asleep, browser Back kept Squad open');
  });
  await step('menu-landscape', async () => {
    await turn(844, 390);
    await awake('squad sideways');
    await squadSheet.waitFor();
    assert.equal(await squadSheet.getAttribute('data-screen-key'), squadView);
    await page.evaluate(() => history.back());
    await page.waitForSelector('.nrl-screen-region', { state: 'detached' });
  });
  await step('grounds-portrait', async (rec) => {
    await turn(390, 844);
    await asleep('grounds upright');
    if (await page.locator('.nrl-screen-region').count()) throw new Error('a sheet is still up over the grounds');
    rec.notes.push('card over the grounds, loop asleep');
  });
  await step('grounds-landscape', async () => {
    await turn(844, 390);
    await awake('grounds sideways');
  });
  // The event card, at phone landscape. Portrait is the rotate card, so the choices are not measured there.
  await step('bali-choices-fit', async (rec) => {
    const problems = [];
    for (const [w, h] of [[667, 375], [844, 390]]) {
      for (const choice of [0, 1]) {
        await turn(w, h);
        if (!(await page.evaluate(() => window.__nrlShowCard?.('baliTrip')))) throw new Error('Bali hook failed');
        // #1378: the card is due this week, so PLAY WEEK is red (ANSWER 1 FIRST) and the ✉ is the
        // red pill; both fit, and one tap on PLAY WEEK opens the card. (Needs you in the inbox is
        // checked in runScreens' news-decision-banner.)
        const red = '.nrl-dock [data-hud="advance"][data-answer-first]';
        await page.waitForSelector(red);
        await page.waitForSelector('[data-nav-inbox][data-inbox-pending]');
        problems.push(...(await topRightProblems(page)).map((p) => `${w}×${h} pill: ${p}`));
        problems.push(...(await reachProblems(page, '.nrl-dock', [red])).map((p) => `${w}×${h} PLAY WEEK: ${p}`));
        const label = await page.locator(`${red} .nrl-dock-advance-label`).evaluate((e) => ({ text: e.textContent.trim(), clipped: e.scrollWidth > e.clientWidth + 1 }));
        if (label.text !== 'ANSWER 1 FIRST ▸') problems.push(`${w}×${h}: PLAY WEEK reads "${label.text}"`);
        if (label.clipped) problems.push(`${w}×${h}: "${label.text}" is cut off`);
        if (choice === 0) await page.screenshot({ path: join(OUT, `answer-first-${w}x${h}.png`) });
        await page.locator(red).tap();
        await page.waitForSelector('.nrl-decisions-modal .nrl-event-card');
        await page.waitForTimeout(250); // past the card's entrance (#606): the choices are measured at full size
        const found = await reachProblems(page, '.nrl-decisions-modal', ['[data-event-choice="0"]', '[data-event-choice="1"]', '.nrl-decisions-modal .nrl-screen-x']);
        found.push(...await page.evaluate(() => {
          const box = document.querySelector('.nrl-decisions-modal').getBoundingClientRect();
          const out = [...document.querySelectorAll('.nrl-event-choice')].flatMap((b) => {
            const r = b.getBoundingClientRect();
            const out = [];
            if (r.height < 44 || r.width < 44) out.push(`choice ${b.dataset.eventChoice} is ${r.width}×${r.height}`);
            if (r.top < box.top - 1 || r.bottom > box.bottom + 1) out.push(`choice ${b.dataset.eventChoice} clipped by the popup (${r.top.toFixed(1)}–${r.bottom.toFixed(1)} vs ${box.top.toFixed(1)}–${box.bottom.toFixed(1)})`);
            if (b.scrollHeight > b.clientHeight + 1) out.push(`choice ${b.dataset.eventChoice} clips its text`);
            return out;
          });
          // The trip gives a squad boost and lists the possible incident separately.
          const go = document.querySelector('[data-event-choice="0"]');
          if (!/^Sure: squad morale \+8/.test(go?.querySelector('.nrl-cardpart-pill[data-tone="positive"]')?.textContent ?? '')) out.push('The trip has no squad boost');
          if (!/20% risk: a 1-week ban/.test(go?.querySelector('.nrl-cardpart-pill[data-tone="caution"]')?.textContent ?? '')) out.push('The trip has no incident risk');
          if (go?.querySelector('[data-price-tone="free"]')?.textContent !== 'No upfront cost') out.push('The trip does not disclose the upfront price');
          return out;
        }));
        problems.push(...found.map((p) => `${w}×${h}: ${p}`));
        await page.screenshot({ path: join(OUT, `bali-${w}x${h}-choice${choice}.png`) });
        await page.locator(`[data-event-choice="${choice}"]`).tap();
        await page.waitForTimeout(150);
        if (await page.locator('.nrl-event-card').count()) problems.push(`${w}×${h}: choice ${choice} did not resolve`);
        if (await page.evaluate(() => window.__nrlState().eventDeck.pending.length)) problems.push(`${w}×${h}: choice ${choice} left the card pending`);
        if (await page.locator('.nrl-decisions-modal .nrl-screen-x').count()) await page.locator('.nrl-decisions-modal .nrl-screen-x').tap();
      }
      rec.notes.push(`${w}×${h}: both choices tapped`);
    }
    await turn(844, 390);
    return problems;
  });
  await step('match-running', async (rec) => {
    await advanceToMatch(page);
    await page.waitForFunction(() => {
      const t = document.querySelector('.nrl-mo-clock')?.textContent?.trim();
      return !!t && t !== '00:00';
    });
    rec.notes.push(`clock ${(await state()).clock}`);
  });
  await step('mid-match-portrait', async (rec) => {
    const before = (await state()).clock;
    await turn(390, 844);
    await asleep('mid-match');
    await page.waitForTimeout(1200);
    const o = await state();
    if (o.running !== false) throw new Error('loop woke itself while the phone was still upright');
    if (o.clock !== before) throw new Error(`clock moved under the card (${before} → ${o.clock})`);
    rec.notes.push(`clock held at ${o.clock}`);
  });
  await step('mid-match-landscape', async (rec) => {
    const before = (await state()).clock;
    await turn(844, 390);
    await awake('mid-match');
    await page.waitForFunction((from) => {
      const t = document.querySelector('.nrl-mo-clock')?.textContent?.trim();
      return !!t && t !== from;
    }, before);
    const o = await state();
    rec.notes.push(`clock ${before} → ${o.clock}, canvas ${o.canvas}`);
  });
  await step('parked', async (rec) => {
    await page.locator('.nrl-mo-speed').tap();
    if (await page.locator('.nrl-mo-speed').getAttribute('data-speed') !== '2') throw new Error('the first speed tap did not select 2×');
    // Save & exit is in the pause sheet (#348 M3).
    await page.locator('.nrl-mo-controls [data-pause]').tap();
    await page.locator('.nrl-mo-sheet [data-save-exit]').tap();
    await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock');
    const o = await state();
    if (o.advance !== RESUME) throw new Error(`PLAY WEEK reads "${o.advance}", not ${RESUME}`);
    rec.notes.push(`PLAY WEEK reads ${RESUME}`);
  });
  await step('parked-portrait', async (rec) => {
    await turn(390, 844);
    await asleep('parked at the club');
    const o = await state();
    if (!o.card) throw new Error('the rotate card is not over the grounds');
    if (o.advance !== RESUME) throw new Error(`the parked match was dropped (${o.advance})`);
    rec.notes.push(`rotate card over the grounds, still ${RESUME}, loop asleep`);
  });
  await step('parked-landscape', async (rec) => {
    await turn(844, 390);
    await awake('parked at the club');
    const o = await state();
    if (o.advance !== RESUME) throw new Error(`the parked match was dropped (${o.advance})`);
    rec.notes.push(`still ${RESUME}, canvas ${o.canvas}`);
  });
  // Continue with a live-match record auto-starts the match. Opened upright, the
  // loop is already asleep, so the match may draw under the card (the same as a
  // phone turned upright mid-match) but its clock must not move until landscape.
  await step('reopen-portrait', async (rec) => {
    await turn(390, 844);
    await page.reload();
    await page.waitForSelector('[data-nrl-continue-1]', { state: 'attached' });
    await press('[data-nrl-continue-1]');
    await asleep('reopened upright');
    await page.waitForSelector('.nrl-mo-controls', { state: 'attached' }).catch(() => {});
    const held = await state();
    await page.waitForTimeout(1200);
    const o = await state();
    if (o.running !== false || !o.started) throw new Error(`loop did not stay asleep (${JSON.stringify(o)})`);
    if (o.clock !== held.clock) throw new Error(`clock moved under the card (${held.clock} → ${o.clock})`);
    rec.notes.push(`loop asleep, clock held at ${o.clock || 'not shown'}`);
  });
  await step('reopen-landscape', async (rec) => {
    await turn(844, 390);
    await awake('reopened match');
    await page.waitForSelector('.nrl-mo-controls');
    if (await page.locator('.nrl-mo-speed').getAttribute('data-speed') !== '2') throw new Error('the parked match did not resume at 2×');
    const before = (await state()).clock;
    await page.waitForFunction((from) => {
      const t = document.querySelector('.nrl-mo-clock')?.textContent?.trim();
      return !!t && t !== from;
    }, before);
    const o = await state();
    rec.notes.push(`clock ${before} → ${o.clock}, canvas ${o.canvas}`);
  });
  // Check the corner controls and the fullest coach tray at landscape phone sizes.
  await step('chip-clearance', async (rec) => {
    await page.evaluate(() => {
      const sc = window.__nrlGame.scene.getScene('Match');
      // Hold the tray's rows still: the scene rebuilds them with the play a few times a second.
      sc.refreshCallChips = () => {};
      sc.toggleTray(true);
      const list = document.querySelector('.nrl-mo-tray-list');
      const tile = ([id, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'nrl-btn nrl-mo-tray-call';
        b.setAttribute('data-call', id);
        const name = document.createElement('b');
        name.textContent = label;
        const what = document.createElement('span');
        what.textContent = 'What the call does, in plain words';
        b.append(name, what);
        return b;
      };
      const pair = document.createElement('div');
      pair.className = 'nrl-mo-tray-pair';
      pair.append(tile(['shiftLeft', 'Shift left']), tile(['shiftRight', 'Shift right']));
      list.replaceChildren(tile(['hitUp', 'Hit-up']), pair, tile(['offload', 'Offload']), tile(['kickEarly', 'Kick early']), tile(['freshLegs', 'Fresh legs']));
      document.querySelector('.nrl-mo-tray-foot').textContent = 'Run it, Bomb, Grubber, 40/20 from tackle 4 · Field goal when in range · Take the two, Tap and go at Coach’s Office level 2, more above';
      sc.toggleTray(false);
    });
    const measure = (open) => page.evaluate((open) => {
      const box = (sel) => document.querySelector(sel)?.getBoundingClientRect();
      const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
        && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      const offScreen = (r) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight;
      const coach = box('.nrl-mo-bar [data-coach]');
      const playback = box('.nrl-mo-playback');
      if (!coach?.height || !playback?.height) return ['the corner controls are missing'];
      const problems = [];
      if (offScreen(coach) || offScreen(playback)) problems.push('the corner controls are off screen');
      if (overlaps(coach, playback)) problems.push('Coach overlaps playback');
      if (!open) return problems;
      const tray = document.querySelector('.nrl-mo-calls');
      const rect = tray?.getBoundingClientRect();
      if (!rect?.height) return [...problems, 'the coach tray is missing'];
      if (offScreen(rect)) problems.push('the coach tray is off screen');
      if (overlaps(coach, rect) || overlaps(playback, rect)) problems.push('the coach tray covers the controls');
      if (tray.scrollHeight > tray.clientHeight + 1) problems.push('the coach tray scrolls');
      const rows = tray.querySelectorAll('[data-call]');
      if (rows.length < 6) problems.push(`only ${rows.length} calls in the tray`);
      for (const button of rows) {
        const r = button.getBoundingClientRect();
        if (r.height < 44) problems.push(`call ${button.dataset.call} is ${Math.round(r.height)}px tall`);
        const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        if (!button.contains(hit)) problems.push(`call ${button.dataset.call} is covered`);
      }
      return problems;
    }, open);
    const toggleTray = (open) => page.evaluate((on) => window.__nrlGame.scene.getScene('Match').toggleTray(on), open);
    const problems = [];
    for (const open of [false, true]) {
      await toggleTray(open);
      for (const [w, h] of [[667, 375], [844, 390], [956, 330]]) {
        await turn(w, h);
        let found = [];
        for (let i = 0; i < 12; i++) {
          await page.waitForTimeout(50);
          found = await measure(open);
          if (!found.length) break;
        }
        const label = `tray-${open ? 'open' : 'shut'}-${w}x${h}`;
        await page.screenshot({ path: join(OUT, `${label}.png`) });
        if (found.length) problems.push(`${label}: ${found.join(', ')}`);
        else rec.notes.push(`${label} clear`);
      }
    }
    await turn(844, 390);
    await toggleTray(false);
    // COACH keeps its orange under hover.
    await page.locator('.nrl-mo-bar [data-coach]').hover();
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.nrl-mo-bar [data-coach]')).backgroundColor);
    if (bg !== 'rgb(255, 107, 26)') problems.push(`COACH's fill is ${bg} under hover, want rgb(255, 107, 26) (the accent)`);
    else rec.notes.push('COACH keeps its fill under hover');
    return problems;
  });

  for (const e of report.errors) log(`  error: ${e}`);
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  await ctx.close();
  return report.steps.filter((s) => !s.ok).length + report.errors.length;
}
