// #987: Office ▸ Supporters on an iPhone held sideways. A fresh Local career builds a
// Canteen, plays slots until it has 30 Snags, opens Office ▸ Supporters, and at Normal and
// then Large text checks that the count, the milestones, the Snags and the five days read
// whole, that a day that can't run says why, and that Cancel spends nothing. Then it books
// Sausage Sizzle Open Day, reads the count go up by 30, reloads the slot and finds it saved.
// Screenshots go to e2e-output/webkit/supporters/ (the CI artifact).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, buildListView, closeWeekSummary, confirmStartingLeague, log, openNav, playSkippedWeek, reachProblems, setupStep } from '../common.mjs';

const SCREEN = '[data-supporters-screen]';
const DIALOG = '[data-outreach-dialog]';

/** Put a text size on the root the way Settings does (drills.mjs). */
async function textSize(page, size) {
  await page.evaluate((size) => {
    window.__nrlState().settings.textSize = size;
    const root = document.documentElement;
    if (size === 'normal') { root.removeAttribute('data-text-size'); root.style.removeProperty('--nrl-text-scale'); return; }
    root.setAttribute('data-text-size', size);
    root.style.setProperty('--nrl-text-scale', size === 'large' ? '1.15' : '1.3');
  }, size);
  await page.waitForTimeout(200);
}

/** Every line on the screen sits whole inside its row and its column, at a readable size. */
function readProblems(page) {
  return page.evaluate(([screen]) => {
    const out = [];
    const root = document.querySelector(screen);
    if (!root) return [`${screen} not shown`];
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
    for (const text of root.querySelectorAll('.nrl-cardpart-title, .nrl-cardpart-effect, .nrl-loop-amount, .nrl-cardpart-reason, .nrl-sup-line, .nrl-sup-big, .nrl-sup-list li')) {
      const row = text.closest('.nrl-cardpart, .nrl-screen-head');
      const col = text.closest('.nrl-club-offers-grid, .nrl-sup-info') ?? root;
      const r = text.getBoundingClientRect();
      if (!r.width) continue;
      const label = `${text.className || text.tagName} "${text.textContent.trim().slice(0, 40)}"`;
      for (const box of [row, col].filter(Boolean)) {
        const b = box.getBoundingClientRect();
        if (r.left < b.left - 1 || r.right > b.right + 1) out.push(`${label} runs out of ${(box.className || box.tagName).split(' ')[0]} (${Math.round(r.left)}–${Math.round(r.right)} in ${Math.round(b.left)}–${Math.round(b.right)})`);
      }
      if (text.scrollWidth > text.clientWidth + 1 && getComputedStyle(text).overflow !== 'visible') out.push(`${label} is cut`);
      const px = parseFloat(getComputedStyle(text).fontSize);
      if (px < 10) out.push(`${label} is ${px}px`);
    }
    return out;
  }, [SCREEN]);
}

/** Close every toast in the lanes and wait until none is left to cover a control. */
async function clearToasts(page) {
  for (let i = 0; i < 5; i++) {
    const left = await page.evaluate(() => {
      const toasts = [...document.querySelectorAll('.nrl-toast-lane > .nrl-toast')];
      for (const toast of toasts) (toast.querySelector('.nrl-toast-x') ?? toast.querySelector('.nrl-toast-more') ?? toast).click();
      return toasts.length;
    });
    if (!left) return;
    await page.waitForTimeout(250);
  }
}

async function checkScreen(page, rec, shot, tag, snags) {
  const tile = (id) => page.locator(`${SCREEN} [data-outreach-day="${id}"]`);
  const why = async (id) => (await tile(id).locator('[data-outreach-why]').count()) ? (await tile(id).locator('[data-outreach-why]').textContent()).trim() : null;
  if (await why('autographs') !== 'Needs a Sponsor Board') rec.problems.push(`${tag}: Autographs reads "${await why('autographs')}"`);
  if (await why('karaoke') !== 'Needs 1,800 supporters') rec.problems.push(`${tag}: Karaoke reads "${await why('karaoke')}"`);
  if (snags < 36 && await why('chaosHour') !== `Need ${36 - snags} more Snags`) rec.problems.push(`${tag}: the Chaos Hour reads "${await why('chaosHour')}"`);
  if (await why('sausageSizzle') !== null) rec.problems.push(`${tag}: Sausage Sizzle says "${await why('sausageSizzle')}"`);
  if (!/Next: The Hill Has Regulars at 1,350/.test(await page.locator(`${SCREEN} [data-supporters-next]`).textContent())) rec.problems.push(`${tag}: the next milestone is missing`);
  await tile('sausageSizzle').tap();
  const after = (await page.locator(`${SCREEN} [data-supporters-after]`).textContent()).trim();
  if (!/^[\d,]+ → [\d,]+$/.test(after)) rec.problems.push(`${tag}: the count before and after reads "${after}"`);
  rec.problems.push(...(await readProblems(page)).map((p) => `${tag}: ${p}`));
  // A club toast from the tile tap or an earlier event can sit over the Book button for a few seconds
  // at large text. Dismiss them first so the check measures the screen, not a passing toast.
  await clearToasts(page);
  rec.problems.push(...(await reachProblems(page, SCREEN, [`${SCREEN} [data-supporters-book]`])).map((p) => `${tag}: ${p}`));
  await page.locator(`${SCREEN} .nrl-sup-body`).evaluate((n) => { n.scrollTop = n.scrollHeight; });
  rec.problems.push(...(await readProblems(page)).map((p) => `${tag} (scrolled): ${p}`));
  await page.locator(`${SCREEN} .nrl-sup-body`).evaluate((n) => { n.scrollTop = 0; });
  await shot(`${tag}-picked`);
  await page.locator(`${SCREEN} [data-supporters-book]`).tap();
  await page.locator(DIALOG).waitFor();
  rec.problems.push(...(await reachProblems(page, DIALOG, [`${DIALOG} [data-outreach-confirm]`, `${DIALOG} [data-outreach-cancel]`])).map((p) => `${tag} confirm: ${p}`));
  const forecast = page.locator(`${DIALOG} [data-outreach-mission-forecast]`);
  const copy = (await forecast.textContent()) ?? '';
  const expectedBank = (await page.locator(`${DIALOG} [data-outreach-left] .nrl-num`).textContent())?.trim();
  if (!expectedBank || !copy.includes(`Bank after this day: ${expectedBank} Snags`) || !/45 Snags/.test(copy) || !/Nan's Scarf/.test(copy))
    rec.problems.push(`${tag}: Show and Tell forecast is incomplete ("${copy}")`);
  const readsWhole = await forecast.evaluate((p) => {
    p.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const text = p.getBoundingClientRect();
    const list = p.closest('.nrl-drills-dlist')?.getBoundingClientRect();
    return list && text.width > 0 && text.height > 0 && p.scrollWidth <= p.clientWidth + 1
      && text.left >= list.left - 1 && text.right <= list.right + 1
      && text.top >= list.top - 1 && text.bottom <= list.bottom + 1;
  });
  if (!readsWhole) rec.problems.push(`${tag}: the Show and Tell forecast cannot be read whole in the booking preview`);
  await shot(`${tag}-confirm`);
  await page.locator(`${DIALOG} [data-outreach-cancel]`).tap();
  await page.locator(DIALOG).waitFor({ state: 'detached' });
  if (await page.evaluate(() => window.__nrlState().clubLoop.snags) !== snags) rec.problems.push(`${tag}: Cancel spent Snags`);
}

export async function runSupporters(browser) {
  const out = join(OUT_ROOT, 'webkit', 'supporters');
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const [width, height] of [[667, 375], [844, 390]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block' });
    await ctx.addInitScript(closeWeekSummary);
    await ctx.addInitScript(buildListView); // reads the List rows
    const page = await ctx.newPage();
    const tag = `${width}x${height}`;
    const rec = { tag, problems: [], notes: [] };
    page.on('pageerror', (e) => rec.problems.push(e.message));
    const shot = (name) => page.waitForTimeout(300).then(() => page.screenshot({ path: join(out, `${tag}-${name}.png`) }));
    try {
      await page.goto(BASE);
      await setupStep(page, 1);
      await page.locator('[data-nrl-clubname]').fill('Snag Club');
      await setupStep(page, 2);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      // Build a Canteen: its tile says 4 Snags a week (the facility card names the day it opens).
      await openNav(page, 'build');
      const canteen = page.locator('[data-screen-key="build"] [data-facility="canteen"]');
      if (!/4 Snags a week/.test(await canteen.textContent())) rec.problems.push('the Canteen tile does not say what it makes');
      await canteen.tap();
      await page.waitForSelector('.nrl-placebar:not([hidden])');
      await page.locator('.nrl-placebar [data-place-go]').tap();
      await page.waitForFunction(() => window.__nrlState().facilities.some((f) => f.defId === 'canteen'));
      // Slots until the bank has 30 Snags (a Canteen and the supporters make about 8 a week).
      for (let i = 0; i < 8 && await page.evaluate(() => window.__nrlState().clubLoop.snags) < 30; i++) {
        await openNav(page, 'club');
        await playSkippedWeek(page);
      }
      const snags = await page.evaluate(() => window.__nrlState().clubLoop.snags);
      if (snags < 30) throw new Error(`only ${snags} Snags after eight slots`);
      rec.notes.push(`${snags} Snags banked`);
      await openNav(page, 'supporters');
      await page.locator(SCREEN).waitFor();
      await shot('supporters');
      await checkScreen(page, rec, shot, 'normal', snags);
      await textSize(page, 'large');
      await checkScreen(page, rec, shot, 'large', snags);
      // Book it, read the gain, and find it saved after a reload.
      const before = await page.evaluate(() => window.__nrlState().reputation);
      await page.locator(`${SCREEN} [data-supporters-book]`).tap();
      await page.locator(`${DIALOG} [data-outreach-confirm]`).tap();
      const applied = page.locator('[data-outreach-applied]');
      await applied.waitFor();
      rec.problems.push(...(await reachProblems(page, '[data-outreach-applied]', ['[data-outreach-done]'])).map((p) => `applied: ${p}`));
      await shot('large-applied');
      await page.locator('[data-outreach-done]').tap();
      const after = await page.evaluate(() => ({ reputation: window.__nrlState().reputation, snags: window.__nrlState().clubLoop.snags }));
      if (after.reputation !== Math.min(100, before + 1) || after.snags !== snags - 30) throw new Error(`after the day: ${JSON.stringify(after)}`);
      await page.reload();
      await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      const reloaded = await page.evaluate(() => ({ reputation: window.__nrlState().reputation, snags: window.__nrlState().clubLoop.snags }));
      if (JSON.stringify(reloaded) !== JSON.stringify(after)) throw new Error('the outreach day did not survive the reload');
      rec.notes.push(`Sausage Sizzle saved: ${300 + 30 * before} → ${300 + 30 * after.reputation} supporters`);
    } catch (e) {
      rec.problems.push(e.stack ?? String(e));
      await shot('failure').catch(() => {});
    } finally { await ctx.close(); }
    results.push(rec);
    log(`${rec.problems.length ? 'FAIL' : 'ok '} supporters ${tag}${rec.problems.length ? `: ${rec.problems.join('; ')}` : `: ${rec.notes.join('; ')}`}`);
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(results, null, 2));
  return results.reduce((n, r) => n + r.problems.length, 0);
}
