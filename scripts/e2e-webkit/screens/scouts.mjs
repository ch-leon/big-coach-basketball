// #994: SEND THE SCOUTS on Recruit, on an iPhone held sideways (667×375 and 844×390). A fresh
// Local career opens Recruit and finds the button off ("Needs a Scout Office"), builds a Scout
// Office (opened early; its Build tile says what the scouts bring), and with 28 Electrolytes finds it off again
// ("Need 12 more Electrolytes"); with 52 it is on at 40 Electrolytes. At Normal and then Large text the
// button, its reason and the open confirm (price, Electrolytes left, new faces) must read whole: each
// line inside its box and the screen, nothing cut, nothing under 10px, the buttons tappable.
// The header keeps no run-on line: its gauges read whole, and the button's title counts the trips.
// Cancel spends nothing. Last it confirms, finds the four new faces marked New and the Electrolytes
// spent, reloads the slot and finds both kept. Then (#998) a Bush Bus recruit is pinned at the
// top of the list marked "Found by" the player, whole at both sizes. Screenshots go to
// e2e-output/webkit/scouts/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, buildListView, closeWeekSummary, confirmStartingLeague, log, openNav, reachProblems, recruitListView, setupStep } from '../common.mjs';
import { textSize } from '../text/textSize.mjs';

const SCREEN = '[data-screen-key="recruit"]';
const BUTTON = `${SCREEN} [data-recruit-scouts]`;
const DIALOG = '[data-scouts-dialog]';

/** Every line under `box` sits whole inside `box` and the screen, uncut, at a readable size. */
function fitProblems(page, box, lines) {
  return page.evaluate(([box, lines]) => {
    const out = [];
    const root = document.querySelector(box);
    if (!root) return [`${box} not shown`];
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
    const b = root.getBoundingClientRect();
    const all = [...root.querySelectorAll(lines)];
    if (!all.length) out.push(`${box} has no ${lines}`);
    for (const text of all) {
      const r = text.getBoundingClientRect();
      if (!r.width) continue; // hidden: the price when off, the reason when on
      const label = `"${text.textContent.trim().slice(0, 40)}"`;
      if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) out.push(`${label} runs out of ${box} (${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)} in ${Math.round(b.left)},${Math.round(b.top)}–${Math.round(b.right)},${Math.round(b.bottom)})`);
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${label} is off the ${innerWidth}×${innerHeight} screen`);
      if (text.scrollWidth > text.clientWidth + 1 && getComputedStyle(text).overflow !== 'visible') out.push(`${label} is cut`);
      const px = parseFloat(getComputedStyle(text).fontSize);
      if (px < 10) out.push(`${label} is ${px}px`);
    }
    return out;
  }, [box, lines]);
}

/** The button with what its second line says: the reason, or the price. */
async function readButton(page, rec, tag, want) {
  const why = (await page.locator(`${BUTTON} [data-scouts-why]`).textContent())?.trim();
  const disabled = await page.locator(BUTTON).isDisabled();
  if (want.why ? why !== want.why || !disabled : !!why || disabled) rec.problems.push(`${tag}: the button reads "${why}" (off: ${disabled}), want ${want.why ? `"${want.why}"` : 'on'}`);
  if (!want.why) {
    const price = await page.locator(`${BUTTON} [data-scouts-price] [data-currency="smarts"] .nrl-num`).textContent();
    if (price !== String(want.price)) rec.problems.push(`${tag}: the button's price reads ${price}`);
  }
  rec.problems.push(...(await fitProblems(page, BUTTON, 'span:not(.nrl-loop-icon)')).map((p) => `${tag} button: ${p}`));
  // The header still holds Squad / Recruit and Sort's place; the button is a finger's size and nothing covers it.
  rec.problems.push(...(await reachProblems(page, SCREEN, [`${SCREEN} .nrl-sq-tabs [data-seg="squad"]`, ...(disabled ? [] : [BUTTON])])).map((p) => `${tag}: ${p}`));
  const h = await page.locator(BUTTON).evaluate((n) => n.getBoundingClientRect().height);
  if (h < 38) rec.problems.push(`${tag}: the button is ${h}px tall`);
}

/**
 * The header's facts (docs/specs/recruit-redesign.md §1): no run-on line under it; the cap room
 * and the squad sit whole in their gauges, on screen; the scouts' count is in the button's title.
 */
async function headerFacts(page, rec, tag, sent) {
  const m = await page.evaluate((screen) => {
    const gauge = (attr) => {
      const g = document.querySelector(`${screen} [${attr}]`);
      const n = g?.querySelector('.nrl-num');
      if (!n) return null;
      const r = n.getBoundingClientRect();
      return { text: n.textContent, cut: n.scrollWidth > n.clientWidth + 1, off: r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1 };
    };
    return { sub: !!document.querySelector(`${screen} .nrl-recruit-sub`), cap: gauge('data-recruit-cap'), squad: gauge('data-recruit-squad'),
      title: document.querySelector(`${screen} [data-recruit-scouts]`)?.getAttribute('title') ?? '' };
  }, SCREEN);
  if (m.sub) rec.problems.push(`${tag}: the run-on line under the header is back`);
  for (const [name, g] of [['cap room', m.cap], ['squad', m.squad]]) {
    if (!g) rec.problems.push(`${tag}: no ${name} gauge`);
    else if (g.cut || g.off) rec.problems.push(`${tag}: the ${name} gauge's "${g.text}" is ${g.cut ? 'cut' : 'off screen'}`);
  }
  if (!new RegExp(`Scouts sent ${sent} this season`).test(m.title)) rec.problems.push(`${tag}: the scouts button's title reads "${m.title}"`);
  rec.notes.push(`${tag} header: cap ${m.cap?.text}, squad ${m.squad?.text}`);
}

/** Close Recruit and open it again, so it reads a bank changed under it. */
async function reopen(page) {
  await openNav(page, 'club');
  await openNav(page, 'recruit');
  await page.locator(BUTTON).waitFor();
}

const setSmarts = (page, n) => page.evaluate((n) => { window.__nrlState().clubLoop.smarts = n; }, n);

/** Off for Electrolytes, then on, then the confirm and its Cancel, at one text size. */
async function checkSize(page, rec, shot, tag) {
  await setSmarts(page, 28);
  await reopen(page);
  await readButton(page, rec, `${tag} short`, { why: 'Need 12 more Electrolytes' });
  await shot(`${tag}-short`);
  await setSmarts(page, 52);
  await reopen(page);
  await readButton(page, rec, `${tag} on`, { price: 40 });
  await headerFacts(page, rec, `${tag} on`, 0);
  await shot(`${tag}-on`);
  await page.locator(BUTTON).tap();
  await page.locator(DIALOG).waitFor();
  await page.waitForTimeout(400); // the dialog's entrance
  const cost = await page.locator(`${DIALOG} [data-scouts-cost] [data-currency="smarts"] .nrl-num`).textContent();
  const left = await page.locator(`${DIALOG} [data-scouts-left] [data-currency="smarts"] .nrl-num`).textContent();
  const faces = await page.locator(`${DIALOG} [data-scouts-faces] .nrl-num`).textContent();
  if (cost !== '40' || left !== '12' || faces !== '4') rec.problems.push(`${tag}: the confirm reads price ${cost}, left ${left}, new faces ${faces}`);
  // No peeking: no free agent's name is in the confirm (the new ones are not in the state yet).
  const named = await page.evaluate((d) => window.__nrlState().freeAgents.map((p) => p.name).filter((n) => document.querySelector(d).textContent.includes(n)), DIALOG);
  if (named.length) rec.problems.push(`${tag}: the confirm names ${named.join(', ')}`);
  rec.problems.push(...(await fitProblems(page, DIALOG, 'h2, .nrl-scouts-line, .nrl-drills-sumline, .nrl-btn')).map((p) => `${tag} confirm: ${p}`));
  rec.problems.push(...(await reachProblems(page, DIALOG, [`${DIALOG} [data-scouts-confirm]`, `${DIALOG} [data-scouts-cancel]`])).map((p) => `${tag} confirm: ${p}`));
  await shot(`${tag}-confirm`);
  await page.locator(`${DIALOG} [data-scouts-cancel]`).tap();
  await page.locator(DIALOG).waitFor({ state: 'detached' });
  const after = await page.evaluate(() => window.__nrlState().clubLoop);
  if (after.smarts !== 52 || after.recruitRefresh.used !== 0) rec.problems.push(`${tag}: Cancel left ${after.smarts} Electrolytes, ${after.recruitRefresh.used} used`);
}

export async function runScouts(browser) {
  const out = join(OUT_ROOT, 'webkit', 'scouts');
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const [width, height] of [[667, 375], [844, 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block' });
    await ctx.addInitScript(closeWeekSummary);
    await ctx.addInitScript(buildListView); // reads the List rows
    await ctx.addInitScript(recruitListView); // reads the Recruit List rows
    const page = await ctx.newPage();
    const tag = `${width}x${height}`;
    const rec = { tag, problems: [], notes: [] };
    page.on('pageerror', (e) => rec.problems.push(e.message));
    const shot = (name) => page.waitForTimeout(300).then(() => page.screenshot({ path: join(out, `${tag}-${name}.png`) }));
    try {
      await page.goto(BASE);
      await setupStep(page, 1);
      await page.locator('[data-nrl-clubname]').fill('Scout Club');
      await setupStep(page, 2);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      // No Scout Office yet: off, and it says so, at both sizes.
      await openNav(page, 'recruit');
      await page.locator(BUTTON).waitFor();
      for (const size of ['normal', 'large']) {
        await textSize(page, size);
        await readButton(page, rec, `${size} locked`, { why: 'Needs a Scout Office' });
        const help = page.locator('#nrl-recruit-scouts-help');
        if (!await help.isVisible() || !/Opens at league round 5 in Build/.test(await help.textContent())) {
          rec.problems.push(`${size}: Recruit should show where and when the Scout Office opens`);
        }
        rec.problems.push(...(await fitProblems(page, BUTTON, '#nrl-recruit-scouts-help')).map(p => `${size} Scout Office help: ${p}`));
        await shot(`${size}-locked`);
      }
      await textSize(page, 'normal');
      // Build one: its tile says what the scouts bring. It opens at round 5; open it now
      // rather than play five rounds (the unlock is not what this checks).
      await page.evaluate(() => {
        const s = window.__nrlState();
        if (s.unlocks && !s.unlocks.facilities.includes('scoutOffice')) s.unlocks = { ...s.unlocks, facilities: [...s.unlocks.facilities, 'scoutOffice'] };
      });
      await openNav(page, 'club');
      await openNav(page, 'build');
      const office = page.locator('[data-screen-key="build"] [data-facility="scoutOffice"]');
      if (!/the scouts: 4 new faces/.test(await office.textContent())) rec.problems.push('the Scout Office tile does not say what the scouts bring');
      await office.tap();
      await page.waitForSelector('.nrl-placebar:not([hidden])');
      await page.locator('.nrl-placebar [data-place-go]').tap();
      await page.waitForFunction(() => window.__nrlState().facilities.some((f) => f.defId === 'scoutOffice'));
      await openNav(page, 'recruit');
      for (const size of ['normal', 'large']) {
        await textSize(page, size);
        await checkSize(page, rec, shot, size);
      }
      // Send them: the Electrolytes go, the new faces come marked, and a reload keeps both.
      const known = await page.evaluate(() => window.__nrlState().freeAgents.map((p) => p.id));
      await page.locator(BUTTON).tap();
      await page.locator(`${DIALOG} [data-scouts-confirm]`).tap();
      await page.locator(DIALOG).waitFor({ state: 'detached' });
      const after = await page.evaluate((known) => {
        const s = window.__nrlState();
        return { smarts: s.clubLoop.smarts, used: s.clubLoop.recruitRefresh.used, fresh: s.freeAgents.map((p) => p.id).filter((id) => !known.includes(id)), shortlist: s.playerPopulation.shortlistIds };
      }, known);
      const marked = await page.locator(`${SCREEN} [data-recruit-new]`).evaluateAll((ns) => ns.map((n) => n.closest('[data-row-player]').getAttribute('data-row-player')));
      if (after.smarts !== 12 || after.used !== 1 || after.fresh.length !== 4) throw new Error(`after the scouts: ${JSON.stringify(after)}`);
      if (marked.sort().join() !== [...after.fresh].sort().join()) rec.problems.push(`New marks ${marked.join(',')} are not the new faces ${after.fresh.join(',')}`);
      await headerFacts(page, rec, 'large sent', 1);
      await textSize(page, 'normal');
      await headerFacts(page, rec, 'normal sent', 1);
      await textSize(page, 'large');
      await readButton(page, rec, 'large after', { why: 'Need 68 more Electrolytes' });
      await shot('large-sent');
      await page.reload();
      await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      const reloaded = await page.evaluate(() => ({ smarts: window.__nrlState().clubLoop.smarts, ids: window.__nrlState().freeAgents.map((p) => p.id), shortlist: window.__nrlState().playerPopulation.shortlistIds }));
      if (reloaded.smarts !== 12 || !after.fresh.every((id) => reloaded.ids.includes(id) && reloaded.shortlist.includes(id))) throw new Error(`the scouts did not survive the reload: ${JSON.stringify({ smarts: reloaded.smarts, fresh: after.fresh })}`);
      rec.notes.push(`sent: ${after.fresh.join(', ')}; kept after reload`);
      // #998: a Bush Bus recruit pinned at the top, marked "Found by" the player who went. The
      // receipt is put straight on the live career (the bus itself is tested in vitest); the
      // finder is the squad's longest name, so the chip is as wide as a real one gets.
      const pin = await page.evaluate(() => {
        const s = window.__nrlState();
        const finder = [...s.squad].sort((a, b) => b.name.split(' ').pop().length - a.name.split(' ').pop().length)[0];
        const him = s.freeAgents.find((p) => !s.playerPopulation.shortlistIds.includes(p.id) && !p.junior);
        const now = s.competitions.calendar.elapsedIntervals;
        s.clubLoop.missions.log.push({ missionId: 'bushBus', playerId: finder.id, playerName: finder.name, season: s.season,
          leftAt: now, backAt: now, calledHome: false, reward: { kind: 'recruit', playerId: him.id, playerName: him.name } });
        return { id: him.id, finder: finder.name };
      });
      await openNav(page, 'recruit');
      await page.locator(BUTTON).waitFor();
      const row = `${SCREEN} [data-row-player="${pin.id}"]`;
      for (const size of ['normal', 'large']) {
        await textSize(page, size);
        await reopen(page);
        await page.locator(`${SCREEN} [data-recruit-which="all"]`).tap(); // a find is pinned in every list he is in; All has them all
        const first = await page.locator(`${SCREEN} [data-row-player]`).first().getAttribute('data-row-player');
        if (first !== pin.id) rec.problems.push(`${size} found: the first row is ${first}, not the Bush Bus recruit ${pin.id}`);
        const chip = (await page.locator(`${row} [data-recruit-found]`).textContent())?.trim();
        if (chip !== `Found by ${pin.finder.split(' ').pop()}`) rec.problems.push(`${size} found: the chip reads "${chip}"`);
        // The chip may cut with an ellipsis (checked against its cell below), so fitProblems reads the rest.
        rec.problems.push(...(await fitProblems(page, row, '[data-age], .nrl-row-action')).map((p) => `${size} found: ${p}`));
        // The name gives way to the chip, but keeps at least its 3em.
        const name = await page.locator(`${row} .nrl-row-name`).evaluate((n) => ({ w: n.clientWidth, em: parseFloat(getComputedStyle(n).fontSize), cut: n.scrollWidth > n.clientWidth + 1, text: n.textContent }));
        if (name.w < 3 * name.em - 1) rec.problems.push(`${size} found: the name is squeezed to ${name.w}px`);
        // The chip stays inside the name cell and never reaches the POS cell (it may cut with an ellipsis).
        const box = await page.locator(row).evaluate((r) => {
          const rect = (n) => { const b = n.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
          const c = r.querySelector('[data-recruit-found]');
          return { chip: rect(c), cell: rect(r.querySelector('.nrl-recruit-who')), pos: rect(r.querySelector('.nrl-row-pos')), cut: c.scrollWidth > c.clientWidth + 1 };
        });
        const r1 = (n) => Math.round(n * 10) / 10;
        const overlaps = box.chip.left < box.pos.right && box.chip.right > box.pos.left && box.chip.top < box.pos.bottom && box.chip.bottom > box.pos.top;
        if (box.chip.right > box.cell.right + 0.5) rec.problems.push(`${size} found: the chip ends at ${r1(box.chip.right)}, past the name cell's ${r1(box.cell.right)}`);
        // The chip cuts only once the name has given all it can (its 3em).
        if (box.cut && name.w > 3 * name.em + 1) rec.problems.push(`${size} found: the chip is cut while the name still has ${name.w}px`);
        if (overlaps) rec.problems.push(`${size} found: the chip (${r1(box.chip.left)}–${r1(box.chip.right)}) overlaps the POS cell (${r1(box.pos.left)}–${r1(box.pos.right)})`);
        rec.notes.push(`${size} found: "${chip}"${box.cut ? ' (cut)' : ''} ${r1(box.chip.left)}–${r1(box.chip.right)}, name cell ends ${r1(box.cell.right)}, POS from ${r1(box.pos.left)}; name "${name.text}" ${name.cut ? 'cut' : 'whole'} at ${name.w}px`);
        await shot(`${size}-found`);
      }
    } catch (e) {
      rec.problems.push(e.stack ?? String(e));
      await shot('failure').catch(() => {});
    } finally { await ctx.close(); }
    results.push(rec);
    log(`${rec.problems.length ? 'FAIL' : 'ok '} scouts ${tag}${rec.problems.length ? `: ${rec.problems.join('; ')}` : `: ${rec.notes.join('; ')}`}`);
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(results, null, 2));
  return results.reduce((n, r) => n + r.problems.length, 0);
}
