// #965: the club loop on an iPhone held sideways. A fresh Local career builds a Training
// Paddock, plays two slots (a trial and a rest week, 4 Protein each), opens TRAINING ▸ Drills
// (#1377), and at Normal and then Large text checks that the costs and the before → after
// gains read whole, that locked and unaffordable drills say why, and that selecting players
// spends nothing. Then it runs a three-player Chase the Ute, reads the gains applied, reloads the
// slot and finds the drill saved. Screenshots go to e2e-output/webkit/drills/ (the CI artifact).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, buildListView, closeWeekSummary, confirmStartingLeague, log, openNav, playSkippedWeek, reachProblems, setupStep } from '../common.mjs';
import { textSize } from '../text/textSize.mjs';
import { withDrillDiagnostics } from './drillsDiagnostics.mjs';

const SCREEN = '[data-drills-screen]';
const FACILITY_DRILLS = [
  ['milkCrateMaxOut', 'weightsRoom', 'milk-crate-max-out'],
  ['stairwellOfRegret', 'teamGym', 'stairwell-of-regret'],
  ['pauseItThereGaz', 'videoRoom', 'pause-it-there-gaz'],
  ['puntItPastTheBins', 'coachsOffice', 'punt-it-past-the-bins'],
  ['iceBaths', 'physioCentre', 'ice-baths'],
];

async function readAnimationFrame(page, selector, before) {
  const frame = await page.waitForFunction(([selector, before]) => {
    const scene = document.querySelector(selector);
    const canvas = scene?.querySelector('canvas');
    const modal = scene?.closest('.nrl-drill-animation-modal');
    if (!canvas || !modal) return;
    // Measure and capture the canvas after the modal finishes fading and scaling in.
    if (getComputedStyle(modal.parentElement).opacity !== '1' || getComputedStyle(modal).transform !== 'none') return;
    const pixels = canvas.toDataURL();
    if (pixels === before) return;
    // Measure the labels during the same frame whose pixels we just read.
    const stage = canvas.parentElement.getBoundingClientRect();
    const scroll = scene.closest('.nrl-modal-scroll').getBoundingClientRect();
    const actors = Array.from(scene.querySelectorAll('[data-drill-actor]'), label => {
      const r = label.getBoundingClientRect();
      return {
        id: label.dataset.drillActor,
        fits: r.bottom <= Math.min(stage.bottom, scroll.bottom) + 1
          && r.left >= stage.left - 1 && r.right <= stage.right + 1,
      };
    });
    return { pixels, actors };
  }, [selector, before], { timeout: 1200 });
  try {
    return await frame.jsonValue();
  } finally {
    await frame.dispose();
  }
}

function checkAnimationCast({ actors }, picked) {
  assert.deepEqual(actors.map(actor => actor.id).sort(), [...picked].sort());
  assert.ok(actors.every(actor => actor.fits), 'A player label is clipped in the animation');
}

// Record the trusted click before the Skip handler removes the dialog.
function observeSkipClicks() {
  window.__nrlDrillSkipClicks = [];
  document.addEventListener('click', event => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const skip = event.target.closest('[data-drill-skip]');
    if (skip) window.__nrlDrillSkipClicks.push(skip.closest('[data-drill-animation]').dataset.drillAnimation);
  }, true);
}

async function tapSkip(page, scene, drill) {
  await scene.locator('[data-drill-skip]').tap();
  const clicks = await page.evaluate(() => window.__nrlDrillSkipClicks.splice(0));
  assert.deepEqual(clicks, [drill], 'Skip did not receive a trusted click');
}

/** Every cost, name, reason and gain on the screen sits whole inside its row and its column, at a readable size. */
function readProblems(page) {
  return page.evaluate(([screen]) => {
    const out = [];
    const root = document.querySelector(screen);
    if (!root) return [`${screen} not shown`];
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
    for (const text of root.querySelectorAll('[data-drill] .nrl-cardpart-title, [data-drill] .nrl-cardpart-effect, [data-drill-why], .nrl-loop-amount, .nrl-drills-why, .nrl-drills-pname, .nrl-drills-change')) {
      const row = text.closest('[data-drill], .nrl-drills-player, .nrl-drills-bar, .nrl-screen-head');
      const col = text.closest('.nrl-drills-list, .nrl-drills-players') ?? root;
      const r = text.getBoundingClientRect();
      if (!r.width) continue; // scrolled out of a column: checked when it is scrolled to
      const label = `${text.className} "${text.textContent.trim().slice(0, 40)}"`;
      for (const box of [row, col].filter(Boolean)) {
        const b = box.getBoundingClientRect();
        if (r.left < b.left - 1 || r.right > b.right + 1) out.push(`${label} runs out of ${box.className.split(' ')[0]} (${Math.round(r.left)}–${Math.round(r.right)} in ${Math.round(b.left)}–${Math.round(b.right)})`);
      }
      if (text.scrollWidth > text.clientWidth + 1 && text.clientWidth > 0 && getComputedStyle(text).overflow !== 'visible') out.push(`${label} is cut`);
      const px = parseFloat(getComputedStyle(text).fontSize);
      if (px < 10) out.push(`${label} is ${px}px`);
    }
    return out;
  }, [SCREEN]);
}

/** The drills, the players and the foot at one text size: what each says, and a tap target check. */
async function checkScreen(page, problem, shot, step, tag) {
  const tile = (id) => page.locator(`${SCREEN} [data-drill="${id}"]`);
  const why = async (id) => (await tile(id).locator('[data-drill-why]').textContent())?.trim();
  step(`Milk Crate Max Out: check locked card at ${tag} text`);
  if (await why('milkCrateMaxOut') !== 'Needs a Weights Room') problem(`${tag}: the locked drill reads "${await why('milkCrateMaxOut')}"`);
  step(`Hot Potato: check unaffordable card at ${tag} text`);
  if (await why('hotPotato') !== 'Need 4 more Electrolytes') problem(`${tag}: the unaffordable drill reads "${await why('hotPotato')}"`);
  step(`Chase the Ute: check cost at ${tag} text`);
  if (await tile('chaseTheUte').locator('[data-currency="electrolytes"] .nrl-num').textContent() !== '8') problem(`${tag}: Chase the Ute's cost is not 8 Protein`);
  // A locked drill explains itself when tapped, too.
  step(`Milk Crate Max Out: check locked tap at ${tag} text`);
  await tile('milkCrateMaxOut').tap({ force: true }); // aria-disabled: Playwright won't tap it unforced
  const said = await page.locator(`${SCREEN} [data-drills-status]`).textContent();
  if (!/build a Weights Room/.test(said)) problem(`${tag}: tapping the locked drill said "${said}"`);
  step(`Chase the Ute: check selection and layout at ${tag} text`);
  await tile('chaseTheUte').tap();
  const picked = await page.locator(`${SCREEN} [data-drill-player][aria-checked="true"]`).count();
  if (picked < 3) {
    for (let i = picked; i < 3; i++) await page.locator(`${SCREEN} [data-drill-player][aria-checked="false"]:not([data-drill-block])`).first().tap();
  }
  const changes = await page.locator(`${SCREEN} [data-drill-player][aria-checked="true"] [data-drill-change]`).allTextContents();
  if (changes.length !== 3 || !changes.every((t) => /^\d+\.\d → \d+\.\d\s*\+\d\.\d+/.test(t.trim()))) problem(`${tag}: the three picks read ${JSON.stringify(changes)}`);
  const left = await page.locator(`${SCREEN} [data-drills-left] [data-currency="electrolytes"] .nrl-num`).textContent();
  if (left !== '0') problem(`${tag}: the balance left reads ${left}`);
  problem(...(await readProblems(page)).map((p) => `${tag}: ${p}`));
  problem(...(await reachProblems(page, SCREEN, [`${SCREEN} [data-drills-run]`, `${SCREEN} [data-drills-clear]`])).map((p) => `${tag}: ${p}`));
  // A blocked player says why: scroll the first one into view and read it.
  const blocked = page.locator(`${SCREEN} [data-drill-player][data-drill-block]`).first();
  if (await blocked.count()) {
    await blocked.scrollIntoViewIfNeeded();
    if (!(await blocked.locator('.nrl-drills-why').textContent())?.trim()) problem(`${tag}: a blocked player gives no reason`);
    problem(...(await readProblems(page)).map((p) => `${tag} (blocked rows): ${p}`));
    await shot(`${tag}-blocked`);
    await page.locator(`${SCREEN} .nrl-drills-players`).evaluate((n) => n.firstElementChild?.scrollIntoView({ block: 'start' }));
  }
  await shot(`${tag}-picked`);
  if (await page.evaluate(() => window.__nrlState().clubLoop.electrolytes) !== 8) problem(`${tag}: selecting players spent Protein`);
}

export async function runDrills(browser) {
  const out = join(OUT_ROOT, 'webkit', 'drills');
  mkdirSync(out, { recursive: true });
  const results = [];
  const writeReport = () => writeFileSync(join(out, 'report.json'), JSON.stringify(results, null, 2));
  for (const [width, height] of [[667, 375], [844, 390]]) {
    const tag = `${width}x${height}`;
    const rec = { tag, problems: [], notes: [] };
    results.push(rec);
    const screenshot = async (page, name, { animated = false } = {}) => {
      if (!animated) await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, `${tag}-${name}.png`) });
    };
    await withDrillDiagnostics(browser, { width, height }, rec, screenshot, async ({ ctx, openPage, step, problem, shot }) => {
      step('install init scripts');
      await ctx.addInitScript(closeWeekSummary);
      await ctx.addInitScript(buildListView); // reads the List rows
      await ctx.addInitScript(observeSkipClicks);
      const page = await openPage();
      step('create League career');
      await page.goto(BASE);
      await setupStep(page, 1);
      await page.locator('[data-nrl-clubname]').fill('Drill Club');
      await setupStep(page, 2);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      // Build a Training Paddock: it makes 4 Protein a week and unlocks Chase the Ute.
      step('build Training Paddock');
      await openNav(page, 'build');
      await page.locator('[data-build-layout="list"]').tap();
      const paddock = page.locator('[data-screen-key="build"] [data-facility="trainingPaddock"]');
      if (!/4 Protein a week · Chase the Ute, Hot Potato/.test(await paddock.textContent())) problem('the Paddock tile does not say what it makes and unlocks');
      await paddock.tap();
      await page.waitForSelector('.nrl-placebar:not([hidden])');
      await page.locator('.nrl-placebar [data-place-go]').tap();
      await page.waitForFunction(() => window.__nrlState().facilities.some((f) => f.defId === 'trainingPaddock'));
      // Two slots: the first trial and a rest week.
      step('play first slot');
      await openNav(page, 'club');
      await playSkippedWeek(page);
      step('play second slot');
      await openNav(page, 'club');
      await playSkippedWeek(page);
      step('verify two-slot payout');
      const { bank, seed } = await page.evaluate(() => {
        const s = window.__nrlState();
        return { bank: s.clubLoop, seed: s.competitions?.leagueCareer?.scheduleSeed };
      });
      rec.scheduleSeed = seed;
      assert.ok(bank.electrolytes === 8 && bank.smarts === 0, `after two slots the bank is ${JSON.stringify(bank)}`);
      rec.notes.push('two slots paid 8 Protein');
      // TRAINING ▸ Drills (#1377; it was Squad ▸ ⋯ ▸ Drills), the bank in its header.
      step('check bank on TRAINING');
      await openNav(page, 'training');
      await page.locator(SCREEN).waitFor();
      const bankRow = page.locator(`${SCREEN} .nrl-drills-bank`);
      if ((await bankRow.locator('[data-currency="electrolytes"] .nrl-num').textContent()) !== '8') problem('TRAINING ▸ Drills does not show 8 Protein');
      if (await bankRow.locator('[data-currency="snags"]').count()) problem('TRAINING ▸ Drills shows Snags');
      await shot('training-bank');
      // The weekly focus leads TRAINING, free (it was Squad's Training dialog), and it and the
      // Kit bag segment stay reachable at Large text.
      // #1642: a League career spends points by hand, so the focus says so, counts the points
      // waiting and links to Settings, whole and tappable up to Larger text, at 568×320 too.
      const strip = `${SCREEN} [data-training-focus-strip]`;
      const checkFocus = async (label) => {
        // The Drills body scrolls, so bring each target into view before tapping it.
        for (const target of [`${strip} [data-training-focus="balanced"]`, `${strip} [data-focus-settings]`]) {
          await page.locator(target).scrollIntoViewIfNeeded();
          problem(...(await reachProblems(page, SCREEN, [target, `${SCREEN} [data-dock-seg="kitbag"]`])).map(p => `${label} TRAINING: ${p}`));
        }
        const text = await page.locator(strip).textContent();
        if (!/Weekly focus · free/.test(text)) problem(`${label}: TRAINING does not say the weekly focus is free`);
        if (!/You spend stat points yourself/.test(text) || /Auto-spends/.test(text)) problem(`${label}: TRAINING does not say you spend points yourself`);
        if (!/points? waiting/.test(await page.locator(`${strip} [data-focus-waiting]`).textContent())) problem(`${label}: TRAINING does not count the points waiting`);
        const clipped = await page.locator(`${strip} [data-focus-note], ${strip} [data-focus-waiting], ${strip} [data-focus-settings]`)
          .evaluateAll(els => els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.dataset ? Object.keys(e.dataset)[0] : e.className));
        if (clipped.length) problem(`${label}: TRAINING focus text clipped: ${clipped.join(', ')}`);
      };
      for (const size of ['normal', 'large', 'larger']) {
        step(`check TRAINING focus at ${size} text`);
        await textSize(page, size);
        await checkFocus(size);
      }
      await shot('training-focus-larger');
      if (width === 844) {
        step('check TRAINING focus at 568x320, larger text');
        await page.setViewportSize({ width: 568, height: 320 });
        await page.waitForTimeout(300);
        await checkFocus('568x320 larger');
        await page.screenshot({ path: join(out, '568x320-training-focus-larger.png') });
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(300);
      }
      step('open Settings from the focus');
      await page.locator(`${strip} [data-focus-settings]`).tap();
      await page.locator('.nrl-settings-modal .nrl-points-toggle').waitFor();
      if (!(await page.locator('.nrl-settings-modal .nrl-points-toggle input').isChecked())) problem('Settings ▸ Spend points myself is not on in a League career');
      await page.locator('.nrl-settings-modal .nrl-screen-x').tap();
      await page.locator('.nrl-settings-modal').waitFor({ state: 'detached' });
      await page.locator(SCREEN).waitFor();
      step('open Drills at normal text');
      await textSize(page, 'normal');
      await page.locator(SCREEN).waitFor();
      await shot('drills');
      await checkScreen(page, problem, shot, step, 'normal');
      step('set Drills to large text');
      await textSize(page, 'large');
      await checkScreen(page, problem, shot, step, 'large');
      // Run the session in one tap, read the gains, and find them saved after a reload.
      step('Chase the Ute: prepare cast and notice');
      const before = await page.evaluate(() => window.__nrlState().squad.map((p) => [p.id, p.stats.speed]));
      const picked = await page.locator('[data-drill-player][aria-checked="true"]').evaluateAll(rows => rows.map(row => row.dataset.drillPlayer));
      // Exercise the animation while a wrapping notice is pending, without an older
      // queued notice taking its place. Dismiss through the existing toast handlers.
      await page.evaluate(() => {
        for (const toast of document.querySelectorAll('.nrl-toast-lane > .nrl-toast')) (toast.querySelector('.nrl-toast-x') ?? toast).click();
        window.__nrlNotify({ text: 'Training Paddock built. Your squad now earns 4 Protein every week and can run Chase the Ute or Hot Potato.', kind: 'info' });
      });
      assert.match(await page.locator('.nrl-toast-lane').innerText(), /Your squad now earns 4 Protein/);
      step('Chase the Ute: start animation');
      await page.locator(`${SCREEN} [data-drills-run]`).tap();
      const chase = '[data-drill-animation="chaseTheUte"]';
      const chaseScene = page.locator(chase);
      await chaseScene.waitFor({ timeout: 3000 });
      step('Chase the Ute: check animation cast');
      const firstChaseFrame = await readAnimationFrame(page, chase);
      checkAnimationCast(firstChaseFrame, picked);
      step('Chase the Ute: check Skip reach');
      problem(...(await reachProblems(page, chase, ['[data-drill-skip]'])).map(p => 'Chase the Ute: ' + p));
      step('Chase the Ute: check canvas motion');
      checkAnimationCast(await readAnimationFrame(page, chase, firstChaseFrame.pixels), picked);
      await shot('chase-the-ute', { animated: true });
      step('Chase the Ute: check animation stayed visible for screenshot');
      assert.ok(await chaseScene.isVisible(), 'Chase the Ute finished during the screenshot');
      step('Chase the Ute: check applied gains');
      const applied = page.locator('[data-drills-applied]');
      await applied.waitFor({ timeout: 4300 });
      const lines = await applied.locator('[data-drill-applied]').allTextContents();
      if (lines.length !== 3 || !lines.every((t) => /Speed \d+\.\d → \d+\.\d\s*\+\d\.\d+/.test(t))) problem(`the gains applied read ${JSON.stringify(lines)}`);
      problem(...(await reachProblems(page, '[data-drills-applied]', ['[data-drills-done]'])).map((p) => `applied: ${p}`));
      await shot('large-applied');
      await page.locator('[data-drills-done]').tap();
      const after = await page.evaluate(() => ({ bank: window.__nrlState().clubLoop, squad: window.__nrlState().squad.map((p) => [p.id, p.stats.speed]) }));
      const trained = after.squad.filter(([id, speed]) => speed !== before.find(([b]) => b === id)[1]);
      assert.ok(after.bank.electrolytes === 0 && trained.length === 3, `after the drill: ${after.bank.electrolytes} Protein, ${trained.length} players changed`);
      step('Chase the Ute: reload and check saved result');
      await page.reload();
      await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      const reloaded = await page.evaluate(() => ({ bank: window.__nrlState().clubLoop, squad: window.__nrlState().squad.map((p) => [p.id, p.stats.speed]) }));
      assert.ok(JSON.stringify(reloaded) === JSON.stringify(after), 'the drill did not survive the reload');
      rec.notes.push(`drill saved: ${trained.map(([id, s]) => `${id} ${s}`).join(', ')}`);

      // Fund and unlock every drill before the cards read the live state.
      step('fund and unlock remaining drills');
      await page.evaluate((drills) => {
        const s = window.__nrlState();
        Object.assign(s.clubLoop, { electrolytes: 36, smarts: 28 });
        s.facilities.push(...drills.map(([, defId], i) => ({ id: 'drill-test-' + defId, defId, level: 1, x: i * 3, y: 3 })));
      }, FACILITY_DRILLS);
      await openNav(page, 'training');
      await page.locator(SCREEN).waitFor();
      step('Hot Potato: select drill and run solo');
      await page.locator('[data-drill="hotPotato"]').tap();
      async function runPickedDrill(count) {
        const players = page.locator('[data-drill-player][aria-checked="false"]:not([data-drill-block])');
        for (let i = 0; i < count; i++) await players.first().tap();
        const ids = await page.locator('[data-drill-player][aria-checked="true"]').evaluateAll(rows => rows.map(row => row.dataset.drillPlayer));
        await page.locator('[data-drills-run]').tap();
        return ids;
      }
      const solo = await runPickedDrill(1);
      const hotPotatoSelector = '[data-drill-animation="hotPotato"]';
      const hotPotato = page.locator(hotPotatoSelector);
      await hotPotato.waitFor();
      step('Hot Potato solo: check animation cast');
      const firstSoloFrame = await readAnimationFrame(page, hotPotatoSelector);
      checkAnimationCast(firstSoloFrame, solo);
      step('Hot Potato solo: check canvas motion');
      checkAnimationCast(await readAnimationFrame(page, hotPotatoSelector, firstSoloFrame.pixels), solo);
      await shot('solo-hot-potato', { animated: true });
      step('Hot Potato solo: Skip and check gains');
      await tapSkip(page, hotPotato, 'hotPotato');
      await applied.waitFor();
      assert.equal(await applied.locator('[data-drill-applied]').count(), 1, 'Skip lost the solo Hot Potato gain');
      await page.locator('[data-drills-done]').tap();

      step('Hot Potato group: start animation');
      const group = await runPickedDrill(3);
      await hotPotato.waitFor();
      step('Hot Potato group: check animation cast');
      const firstGroupFrame = await readAnimationFrame(page, hotPotatoSelector);
      checkAnimationCast(firstGroupFrame, group);
      step('Hot Potato group: check canvas motion');
      checkAnimationCast(await readAnimationFrame(page, hotPotatoSelector, firstGroupFrame.pixels), group);
      await shot('group-hot-potato', { animated: true });
      step('Hot Potato group: check animation stayed visible for screenshot');
      assert.ok(await hotPotato.isVisible(), 'Hot Potato group finished during the screenshot');
      step('Hot Potato group: check applied gains');
      await applied.waitFor({ timeout: 4300 });
      assert.equal(await applied.locator('[data-drill-applied]').count(), 3);
      await page.locator('[data-drills-done]').tap();

      step('Hot Potato: check reduced motion');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await runPickedDrill(2);
      await applied.waitFor({ timeout: 1000 });
      assert.ok(!(await hotPotato.count()) && await applied.locator('[data-drill-applied]').count() === 2,
        'Reduced motion did not show the two Hot Potato gains immediately');
      assert.ok(await applied.locator('[data-drill-still="hotPotato"]').isVisible(), 'Reduced motion lost the training still');
      await shot('hot-potato-reduced');
      await page.locator('[data-drills-done]').tap();
      await page.emulateMedia({ reducedMotion: 'no-preference' });

      for (const [drill, , shotName] of FACILITY_DRILLS) {
        step(`${drill}: prepare and select drill`);
        if (drill === 'iceBaths') {
          await page.evaluate(() => window.__nrlState().squad.slice(0, 3).forEach(p => { p.injuredWeeks = 2; }));
        } else {
          // The opening squad is drawn afresh each run, and a played week can injure its
          // few kickers. Clear injuries so each stat drill has someone to pick.
          await page.evaluate(() => window.__nrlState().squad.forEach(p => { p.injuredWeeks = 0; }));
        }
        await page.locator('[data-drill="' + drill + '"]').tap();
        // Generated squads can have fewer than three eligible kickers.
        const eligible = await page.locator('[data-drill-player]:not([data-drill-block])').count();
        if (!eligible) {
          const blocks = await page.locator('[data-drill-player][data-drill-block]').evaluateAll(rows => rows.map(r => r.getAttribute('data-drill-block')));
          assert.fail('No eligible players for ' + drill + ' (blocked: ' + blocks.join(', ') + ')');
        }
        step(`${drill}: pick players and start animation`);
        const picked = await runPickedDrill(Math.min(3, eligible));
        const selector = '[data-drill-animation="' + drill + '"]';
        const scene = page.locator(selector);
        await scene.waitFor({ timeout: 3000 });
        step(`${drill}: check animation cast`);
        const firstFrame = await readAnimationFrame(page, selector);
        checkAnimationCast(firstFrame, picked);
        step(`${drill}: check Skip reach`);
        assert.deepEqual(await reachProblems(page, selector, ['[data-drill-skip]']), []);
        step(`${drill}: check canvas motion`);
        const movedFrame = await readAnimationFrame(page, selector, firstFrame.pixels);
        step(`${drill}: recheck animation cast`);
        checkAnimationCast(movedFrame, picked);
        await shot(shotName, { animated: true });
        step(`${drill}: tap Skip`);
        await tapSkip(page, scene, drill);
        step(`${drill}: check applied gains`);
        await applied.waitFor();
        const trained = await applied.locator('[data-drill-applied]').evaluateAll(rows => rows.map(row => row.dataset.drillApplied));
        assert.deepEqual(trained.sort(), picked.sort());
        await page.locator('[data-drills-done]').tap();
      }
      rec.notes.push('all seven animations shown, Skip and reduced motion verified');
    }, writeReport);
    if (rec.failure) log(`FAIL drills ${tag} [${rec.failure.outcome ?? rec.failure.kind} at ${rec.failure.step}]: ${rec.problems.join('; ')}`);
    else log(`ok  drills ${tag}: ${rec.notes.join('; ')}`);
    writeReport();
  }
  return results.reduce((n, r) => n + r.problems.length, 0);
}
