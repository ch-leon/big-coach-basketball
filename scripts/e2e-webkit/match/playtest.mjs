import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { advanceToMatch, confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, toGrounds, openNav, skipFromPill, setMatchSpeed, setupStep } from '../common.mjs';

/**
 * The phone play-test's guards (Wave 4 prompt 09, #399), at 667×375 (the narrowest
 * landscape phone): at Large and Larger text the ladder's places read in full, including
 * the last place (Local is eight clubs). Then back to
 * Normal, and two matches in one session at ×8: the half-time card comes up in both
 * (Phaser kept the first match's "card shown" for the second, so it never did, #408).
 */
export async function runPlaytest(browser, W = 667, H = 375) {
  const OUT = join(OUT_ROOT, 'webkit', `playtest-${W}x${H}`);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const report = { size: `${W}x${H}`, steps: [], errors: [] };
  const ctx = await browser.newContext({
    viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
  });
  await ctx.addInitScript(closeWeekSummary);
  await ctx.addInitScript(() => localStorage.setItem('hoops-sim.iosInstallHintShown', '1'));
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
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
    log(`${rec.ok ? 'ok ' : 'FAIL'} playtest ${W}x${H} ${rec.file}${rec.notes.length ? ` — ${rec.notes.join('; ')}` : ''}`);
  };
  /** Settings' Text size, as tapped: ⚙, Settings, the size, then the popup's ✕. */
  const textSize = async (size) => {
    await toGrounds(page);
    await openNav(page, 'settings');
    await page.locator(`.nrl-settings-seg [data-seg="${size}"]`).tap();
    await page.locator('.nrl-modal .nrl-screen-x').first().tap();
  };

  let labSheets;
  if (W === 844) {
    const lab = new URL(BASE);
    lab.search = '';
    lab.hash = 'lab?seed=4&home=rival-reapers&away=rival-wolves&knobs=runningLines.on:0,live.fullbackEarlyPull:0.6,gas.tankBase:0.5,gas.breakRefill:0,live.holdGoalLine:0,live.shortLineBust:0,dhCover.on:0,live.restartChaseOn:0,touch.autoGround:1';
    await page.goto(lab.href);
    await page.waitForFunction(() => window.__lab?.game.scene.getScene('Lab')?.view);
    labSheets = await page.evaluate(() => {
      const { home, away } = window.__lab.game.scene.getScene('Lab');
      return { home, away };
    });
    await page.locator('.nrl-lab-collapse').click();
    for (const contested of [false, true]) {
      await step(contested ? 'contested-high-take' : 'planted-high-take', () => page.evaluate(contested => {
        const { ctrl, game } = window.__lab, scene = game.scene.getScene('Lab'), r = ctrl.runner;
        ctrl.pause();
        game.loop.sleep();
        // Seed 4, revision 34 on 60m, with the lines, gas and goal-line knobs of the Lab URL replaying that run: contested jumper at tick 4420 after a planted take.
        // A third fielder can collect on their feet, so require the winner to be a planted jumper.
        r.skipUntil(s => {
          const cue = s.highCatch ?? s.bombContest;
          const holder = s.ball.holder;
          return cue?.arrivesTick === s.tick && cue.players.length === (contested ? 2 : 1)
            && holder && cue.players.some(p => p.side === holder.side && p.slot === holder.slot)
            && s.players.some(p => p.side === holder.side && p.slot === holder.slot && p.aerialCatchTick === s.tick);
        }, 6400);
        const holder = r.cur.ball.holder;
        if (!holder || r.cur.players.find(p => p.side === holder.side && p.slot === holder.slot)?.aerialCatchTick !== r.tick) return ['no fielded high kick'];
        const actor = scene.players[holder.side][holder.slot];
        scene.view.draw(r.prev, r.cur, .999);
        const ball = scene.ball.sprite, incoming = { x: ball.x, y: ball.y };
        if (!ball.visible || actor.shown.possession) return ['ball missing or doubled before the take'];
        scene.view.draw(r.prev, r.cur, 1);
        const p = actor.shown, hand = actor.ballAnchor(p);
        if (p.action !== 'airCatch' || !p.possession || ball.visible || p.lift !== (contested ? 6 : 0)) return ['incorrect award pose'];
        if (Math.hypot(actor.sprite.x + hand.x - incoming.x, actor.sprite.y + hand.y - incoming.y) > 1) return ['ball jumped on the award'];
        scene.cameras.main.centerOn(actor.sprite.x, actor.sprite.y - 12);
        game.renderer.preRender();
        game.scene.render(game.renderer);
        game.renderer.postRender();
        return [];
      }, contested));
    }
  }

  await step('new-game', async () => {
    await page.goto(BASE);
    await setupStep(page);
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    // A fixed strong-pack rival fixture makes the displayed style deterministic.
    await page.evaluate(() => {
      for (const club of window.__nrlState().league.clubs) for (const p of club.squad ?? []) {
        p.traits = [];
        p.stats = { speed: 60, strength: ['hooker', 'prop', 'second-row', 'lock'].includes(p.position) ? 90 : 60,
          stamina: 60, handling: 60, kicking: 60, footyIQ: 60 };
      }
    });
  });
  await step('lineup', async () => {
    await openNav(page, 'lineup');
    await page.waitForSelector('.nrl-lineup-field .nrl-pcard');
  });
  // #466: the legacy id renders the new name and offload explanation at both
  // requested text sizes. These screenshots are kept by the match CI artifact.
  const tightProblems = async (root) => {
    // Let the opening animation and the frame's layout finish before hit-testing.
    await page.waitForTimeout(250);
    return page.locator(root).evaluate((sheet) => {
      const out = [];
      if (/grind/i.test(sheet.textContent)) out.push('retired name in plan sheet');
      const b = sheet.querySelector('[data-tactic="grind"]');
      if (b?.firstElementChild?.textContent !== 'Tight') out.push('Tight label missing');
      if (!/^[★☆]{3}$/.test(b?.querySelector('.nrl-fit-stars')?.textContent ?? '')) out.push('Tight fit stars missing');
      if (!b?.querySelector('.nrl-fit-reason')?.textContent?.trim()) out.push('Tight fit reason missing');
      // TACTIC_SHORT.grind is pinned to TGT by the rendering test. Check it
      // against the real plan chip's font, spacing and available content width.
      if (b) {
        const cs = getComputedStyle(b);
        const c = document.createElement('canvas').getContext('2d');
        c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const shortWidth = c.measureText('TGT').width + 3 * (parseFloat(cs.letterSpacing) || 0);
        const available = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        if (shortWidth > available + 1) out.push('TGT short label exceeds chip width');
      }
      if (!sheet.textContent.includes('offload in the tackle')) out.push('offload explanation missing');
      for (const e of [b, sheet.querySelector('.nrl-lineup-tac-hint, .nrl-mo-plan-hint')].filter(Boolean)) {
        const r = e.getBoundingClientRect();
        if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) out.push('Tight label or explanation outside viewport');
        if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push('Tight label or explanation clipped');
        const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        if (!hit || !(e.contains(hit) || hit.contains(e))) out.push('Tight label or explanation covered');
      }
      return out;
    });
  };
  for (const size of ['normal', 'large']) {
    await textSize(size);
    await openNav(page, 'lineup');
    await step(`plan-sheet-${size}`, async () => {
      await openNav(page, 'plan'); // MATCHDAY ▸ Game plan (#1377): a pick is kept as it is tapped
      await page.locator('.nrl-lineup-tac [data-tactic="grind"]').tap();
      return tightProblems('[data-plan-screen]');
    });
    await toGrounds(page);
    await openNav(page, 'help');
    for (const id of ['tactics', 'nines']) {
      await step(`guide-${id}-${size}`, async () => {
        await page.locator(`[data-guide-tab="${id}"]`).tap();
        await page.locator(`[data-guide-page="${id}"] li`).filter({ hasText: 'Tight' }).last().scrollIntoViewIfNeeded();
        const text = await page.locator(`[data-guide-page="${id}"]`).textContent();
        return [...(/grind/i.test(text) ? ['retired name in guide'] : []), ...(text.includes('Tight') ? [] : ['Tight missing from guide'])];
      });
    }
    await toGrounds(page);
    await openNav(page, 'fixtures');
    await step(`fixtures-tight-${size}`, async () => {
      await page.locator('[data-next-row]').tap();
      const text = await page.locator('[data-next-match]').textContent();
      return text.includes('Tight') && !/grind/i.test(text) ? [] : ['They play did not display Tight'];
    });
    await step(`rival-tight-${size}`, async () => {
      await page.locator('[data-next-opponent] button').tap();
      const text = await page.locator('[data-rival-squad] [data-style]').textContent();
      return text.includes('Tight') && !/grind/i.test(text) ? [] : ['rival style did not display Tight'];
    });
    await page.locator('.nrl-modal .nrl-screen-x').first().tap();
    await toGrounds(page);
  }
  for (const size of ['large', 'larger']) {
    await step(`ladder-${size}`, async (rec) => {
      await textSize(size);
      await openNav(page, 'fixtures');
      await page.waitForSelector('.nrl-ladder-table .nrl-ladder-pos');
      const places = await page.locator('.nrl-ladder-table .nrl-ladder-pos').evaluateAll((tds) =>
        tds.map((td) => ({ text: td.textContent, cut: td.scrollWidth > td.clientWidth + 1 })));
      rec.notes.push(`${places.length} places`);
      const cut = places.filter((p) => p.cut).map((p) => p.text);
      const last = String(places.length);
      return [
        ...(cut.length ? [`places cut short: ${cut.join(', ')}`] : []),
        ...(places.some((p) => p.text === last) ? [] : [`place ${last} is not on the ladder`]),
      ];
    });
  }
  for (const m of [1, 2]) {
    await textSize(m === 1 ? 'normal' : 'large');
    // Start Balanced so selecting Tight at half-time records a real change.
    await openNav(page, 'plan');
    await page.locator('.nrl-lineup-tac [data-tactic="balanced"]').tap();
    await step(`half-time-match-${m}`, async (rec) => {
      await toGrounds(page);
      // Local's first weeks are a trial, two rests, then another trial. Skip the rests.
      await advanceToMatch(page);
      await setMatchSpeed(page, 8);
      // The card, or the second half under way without it. A half at ×8 is about a minute; room for a slow runner.
      const seen = await page.waitForFunction(() => {
        if (document.querySelector('.nrl-mo-plan')) return 'card';
        const pb = window.__nrlGame?.scene.getScene('Match')?.playback;
        return pb && pb.half >= 2 && pb.breakKind !== 'half-time' ? 'missed' : null;
      }, null, { timeout: 300000, polling: 50 }).then((h) => h.jsonValue());
      rec.notes.push(seen === 'card' ? 'half-time card up' : 'second half kicked off with no card');
      if (seen === 'card') {
        // The real change reaches commentary and the report as grind/<defence>.
        await page.locator('.nrl-mo-plan [data-tactic="grind"]').tap();
        const problems = await tightProblems('.nrl-mo-plan');
        if (problems.length) throw new Error(problems.join('; '));
        await page.screenshot({ path: join(OUT, `half-time-match-${m}.png`) });
        await page.locator('.nrl-mo-plan .nrl-mo-plan-go').tap();
      }
      if (m === 1) {
        await page.waitForSelector('[data-back-to-club]:visible', { timeout: 300000 });
        rec.notes.push('played through full time at ×8');
      } else {
        await skipFromPill(page);
      }
      await page.waitForSelector('[data-back-to-club]:visible', { timeout: 30000 });
      await page.locator('.nrl-mo-ft [data-report]').tap();
      // SuperCOOKED 44: one plan change is a plain line; more fold under a summary.
      const folded = page.locator('.nrl-report-changes:not(.nrl-report-why) summary');
      if (await folded.count()) await folded.tap();
      await page.locator('.nrl-report-change, .nrl-report-change-one').filter({ hasText: 'Tight' }).last().scrollIntoViewIfNeeded();
      const reportText = await page.locator('.nrl-report').textContent();
      if (/grind/i.test(reportText) || !reportText.includes('Tight')) throw new Error('report did not display the plan change as Tight');
      // What won it (#1585): there only when a special came off or a trait was credited. When it is, no row runs past the scroll's edge.
      const wonRows = await page.locator('.nrl-won-row').evaluateAll((rows) => {
        const box = document.querySelector('.nrl-rp-scroll')?.getBoundingClientRect();
        return rows.filter((r) => { const b = r.getBoundingClientRect(); return !box || b.right > box.right + 1 || b.left < box.left - 1 || r.scrollWidth > r.clientWidth + 1; }).length;
      });
      if (wonRows) throw new Error(`match ${m}: ${wonRows} What won it row(s) overflow the report at ${W}x${H}`);
      rec.notes.push(`What won it: ${await page.locator('.nrl-won-row').count()} row(s)`);
      await page.screenshot({ path: join(OUT, `full-time-match-${m}.png`) });
      await page.locator('[data-back-to-club]:visible').first().tap();
      await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock');
      return seen === 'card' ? [] : [`match ${m}: no half-time card`];
    });
  }

  // Play the Lab sides through the real Match scene without a career fixture.
  // Catch each call on the smallest phone, before a following play can replace it.
  if (labSheets) {
    // The reload after the Lab dropped its knobs: replay these runs on the pre-lines tuning (and pre-rev-41 gas,
    // pre-rev-44 goal line, pre-rev-46 short line) again.
    await page.evaluate(() => window.__nrlTune({
      'runningLines.on': 0, 'live.fullbackEarlyPull': 0.6, 'gas.tankBase': 0.5, 'gas.breakRefill': 0,
      'live.holdGoalLine': 0, 'live.shortLineBust': 0, 'dhCover.on': 0, 'live.restartChaseOn': 0, 'touch.autoGround': 1,
    }));
    await page.setViewportSize({ width: 568, height: 320 });
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-text-size', 'larger');
      document.documentElement.style.setProperty('--nrl-text-scale', '1.3');
    });
    for (const [name, seed, resumeAt, selector, words] of [
      ['ankle-tap', 1, 2707, '.nrl-mo-replay', 'Replay ankle tap'],
      ['held-up', 18, 4892, '.nrl-mo-replay', 'On the last! Handover.'],
      ['stand', 2, 6645, '.nrl-mo-banner', 'GOAL-LINE STAND'],
      ['line-held', 2, 6852, '.nrl-mo-banner', 'LINE HELD'],
      ['40-20', 6, 4899, '.nrl-mo-replay', 'Replay 40/20'],
      ['chasing-three', 6, 6460, '.nrl-mo-stakes', 'Try for the lead'],
    ]) {
      await step(`568x320-${name}`, async () => {
        await page.evaluate(({ sheets, seed, resumeAt }) => {
          const { scene } = window.__nrlGame;
          scene.stop('Grounds');
          scene.stop('Match');
          scene.start('Match', { ...sheets, live: { seed, resumeAt, weather: 'clear', calls: [], coachSide: 'home', playbackSpeed: 1 } });
        }, { sheets: labSheets, seed, resumeAt });
        await page.waitForFunction(({ selector, words }) => {
          const label = document.querySelector(selector);
          if (!label?.offsetWidth || !label.textContent.includes(words)) return false;
          const playback = window.__nrlGame.scene.getScene('Match').playback;
          // Catch the wrap after the two bodies have come together.
          const contact = playback.controlPicture.contact;
          if (contact?.outcome === 'held-up' && playback.tick - contact.resolvedTick < 4) return false;
          playback.hold();
          return true;
        }, { selector, words }, { timeout: 30000 });
        const problems = await page.locator(selector).evaluate(async el => {
          await Promise.all(el.getAnimations().map(a => a.finished));
          const notes = [];
          const box = el.getBoundingClientRect(), score = document.querySelector('.nrl-mo-scoreboard').getBoundingClientRect();
          if (box.left < 0 || box.right > innerWidth || box.bottom > innerHeight || box.top < score.bottom && box.left < score.right) notes.push('covered score or left viewport');
          for (const node of [el, ...el.querySelectorAll('span')]) {
            if (node.scrollWidth > node.clientWidth + 1) notes.push('cut short: ' + node.textContent);
          }
          return notes;
        });
        if (name === '40-20' && !await page.locator('.nrl-mo-replay-line').isVisible()) problems.push('missing replay caption');
        if (name === 'ankle-tap' || name === 'held-up') {
          await page.screenshot({ path: join(OUT, `568x320-${name}-offer.png`) });
          const tick = () => page.evaluate(() => window.__nrlGame.scene.getScene('Match').playback.tick);
          const held = await tick();
          await page.locator(selector).tap();
          const tag = page.locator('.nrl-mo-replay-tag');
          await tag.waitFor({ timeout: 30000 });
          await page.screenshot({ path: join(OUT, `568x320-${name}-replay.png`) });
          await tag.waitFor({ state: 'detached', timeout: 60000 });
          if (await tick() !== held) problems.push('live play advanced under the replay');
        }
        return problems;
      });
    }
    await page.setViewportSize({ width: W, height: H });
  }

  if (W === 844) await step('grubber-pickup', async () => {
    const lab = new URL(BASE);
    lab.search = '';
    lab.hash = 'lab?seed=3&home=rival-reapers&away=rival-wolves&knobs=runningLines.on:0,live.fullbackEarlyPull:0.6,gas.tankBase:0.5,gas.breakRefill:0,live.holdGoalLine:0,live.shortLineBust:0,dhCover.on:0,live.restartChaseOn:0,touch.autoGround:1';
    await page.goto(lab.href);
    await page.waitForFunction(() => window.__lab?.game.scene.getScene('Lab')?.view);
    return page.evaluate(() => {
      const { ctrl, game } = window.__lab, scene = game.scene.getScene('Lab'), r = ctrl.runner;
      ctrl.reseed(3); // Final bounce gathered at tick 2738 on the 60m field (revision 34).
      r.skipUntil(s => r.prev.ball.flight?.grubber && s.groundPickup?.tick === s.tick, 8000);
      const pickup = r.cur.groundPickup;
      if (!pickup || pickup.tick !== r.tick) return ['no grubber gathered on its final bounce'];
      const actor = scene.players[pickup.player.side][pickup.player.slot];
      scene.view.draw(r.prev, r.cur, .9);
      if (actor.shown.action !== 'groundPickup' || actor.shown.possession || !scene.ball.sprite.visible) return ['lost the last skip before the handoff'];
      ctrl.step(); // At alpha zero the paused Lab now shows the actual award tick.
      scene.view.draw(r.prev, r.cur, 0);
      scene.cameras.main.centerOn(actor.sprite.x, actor.groundY - 8);
      if (scene.marker.x !== actor.sprite.x || scene.marker.y !== actor.groundY) return ['carrier ring left behind the collector'];
      return actor.shown.action === 'groundPickup' && actor.shown.possession && !scene.ball.sprite.visible ? [] : ['missing the scoop at the award'];
    });
  });

  for (const e of report.errors) log(`  error: ${e}`);
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  await ctx.close();
  return report.steps.filter((s) => !s.ok).length + report.errors.length;
}
