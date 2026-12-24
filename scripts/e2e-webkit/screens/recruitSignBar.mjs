// #1744: Sign stays whole and tappable in Recruit's sign bar when the picked player's lines are long
// and a notice has lifted the sheet. Every name on the list, and every man he could start ahead of,
// is made long here, so the check never waits on a generated pool to have one.
// #1747: the same with the Undo toast up, for the next player picked after a signing.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, NO_INSETS, confirmStartingLeague, openNav, reachProblems, setupStep, toGrounds } from '../common.mjs';
import { textSize } from '../text/textSize.mjs';

const RUNS = [{ w: 667, h: 375, safe: NO_INSETS }, { w: 844, h: 390, safe: { l: 47, t: 0, r: 47, b: 21 } }, { w: 956, h: 330, safe: NO_INSETS }];
const SCREEN = '[data-screen-key="recruit"]';
const BAR = `${SCREEN} .nrl-recruit-signbar`;
const SIGN = `${BAR} .nrl-recruit-sign`;
const PAGE = `${BAR} .nrl-btn-outline`;

/** What is wrong with the bar's buttons (cut by the bar or the sheet, small, under the notice) and its text (out of reach). */
const barProblems = (page) => page.evaluate(([screen, bar, buttons]) => {
  const out = [];
  const box = document.querySelector(bar).getBoundingClientRect();
  const sheet = document.querySelector(screen).getBoundingClientRect();
  const toast = document.querySelector('.nrl-toast')?.getBoundingClientRect();
  const say = (r) => `${Math.round(r.top)}–${Math.round(r.bottom)}`;
  if (!toast?.height) out.push('no notice is up');
  else if (toast.top < box.bottom && toast.bottom > box.top && toast.left < box.right && toast.right > box.left) out.push('the notice covers the sign bar');
  for (const sel of buttons) {
    const e = document.querySelector(sel);
    const r = e.getBoundingClientRect();
    for (const [name, c] of [['sign bar', box], ['sheet', sheet]]) {
      if (r.top < c.top - 0.5 || r.bottom > c.bottom + 0.5 || r.left < c.left - 0.5 || r.right > c.right + 0.5) out.push(`${sel} (${say(r)}) is cut off by the ${name} (${say(c)})`);
    }
    if (r.height < 44 || r.width < 44) out.push(`${sel} is ${Math.round(r.width)}×${Math.round(r.height)}`);
    const range = document.createRange();
    range.selectNodeContents(e);
    const t = range.getBoundingClientRect();
    if (t.left < r.left - 0.5 || t.right > r.right + 0.5 || t.top < r.top - 0.5 || t.bottom > r.bottom + 0.5) out.push(`${sel} cuts its label "${e.textContent}"`);
    for (const y of [r.top + 3, r.bottom - 3]) {
      const hit = document.elementFromPoint((r.left + r.right) / 2, y);
      if (!hit || !e.contains(hit)) out.push(`${sel} at ${Math.round(y)}: a tap hits ${hit?.className || hit?.tagName}`);
    }
  }
  // What he costs is on show before anything is scrolled, whenever he can be signed.
  if (!document.querySelector(`${bar} .nrl-recruit-sign`).disabled) {
    for (const e of document.querySelectorAll(`${bar} .nrl-recruit-amount > strong`)) {
      const r = e.getBoundingClientRect();
      if (r.top < box.top || r.bottom > box.bottom) out.push(`${e.parentElement.textContent} (${say(r)}) starts out of view in the bar (${say(box)})`);
    }
  }
  // Every line can be read: whole in its box, or scrolled to there.
  for (const e of document.querySelectorAll(`${bar} :is(.nrl-recruit-signbar-name, .nrl-recruit-signbar-fit, .nrl-recruit-amount)`)) {
    for (const [end, block] of [['top', 'start'], ['bottom', 'end']]) {
      e.scrollIntoView({ block });
      const r = e.getBoundingClientRect();
      if (end === 'top' ? r.top < box.top - 0.5 : r.bottom > box.bottom + 0.5) out.push(`the ${end} of ${e.className} is out of reach`);
      if (r.right > box.right + 0.5 || r.left < box.left - 0.5) out.push(`${e.className} runs out of the bar`);
    }
  }
  document.querySelector(`${bar} .nrl-recruit-signbar-info`)?.scrollTo(0, 0);
  return out;
}, [SCREEN, BAR, [PAGE, SIGN]]);

export async function runRecruitSignBar(browser) {
  const out = join(OUT_ROOT, 'webkit', 'recruit-sign-bar');
  mkdirSync(out, { recursive: true });
  let failures = 0;
  for (const { w, h, safe } of RUNS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, userAgent: IPHONE_UA });
    // The same opening pool as Recruit Cards: this one has someone the club can sign.
    await ctx.addInitScript(() => {
      localStorage.setItem('hoops-sim.iosInstallHintShown', '1'); // the notice is sent below, when the check wants it
      const now = Date.now;
      Date.now = () => 552321272;
      window.__restoreRecruitClock = () => { Date.now = now; };
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    let at = '';
    try {
      await page.goto(BASE);
      await page.evaluate((s) => { for (const [k, v] of Object.entries(s)) document.documentElement.style.setProperty(`--nrl-safe-${k}`, `${v}px`); }, safe);
      await setupStep(page);
      await page.locator('[data-nrl-start]').tap();
      await page.evaluate(() => window.__restoreRecruitClock());
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      await page.waitForSelector('.nrl-tutorial', { state: 'detached' });
      await toGrounds(page);
      await page.evaluate(() => {
        const s = window.__nrlState();
        for (const p of [...s.freeAgents, ...s.squad]) p.name = 'Maximilian Featherstonehaugh-Papadopoulos';
        for (const p of s.freeAgents) p.traits = [{ id: 'offloadKing', level: 3 }];
      });
      for (const size of ['normal', 'large', 'larger']) {
        at = size;
        await toGrounds(page);
        await textSize(page, size);
        await openNav(page, 'recruit');
        const cards = page.locator(`${SCREEN} [data-recruit-card]:not([aria-disabled])`);
        if (!await cards.count()) await page.locator(`${SCREEN} [data-recruit-which="canSign"]`).tap();
        await page.evaluate(() => window.__nrlNotify({ text: 'Tap Share → Add to Home Screen to install', kind: 'info', ms: 60000 }));
        await page.waitForFunction(() => parseFloat(document.documentElement.style.getPropertyValue('--nrl-toast-lift')) > 0);
        const card = cards.first();
        const id = await card.getAttribute('data-recruit-card');
        await card.scrollIntoViewIfNeeded();
        await card.tap();
        await page.locator(`${BAR}:not([hidden])`).waitFor();
        await page.waitForTimeout(300); // the bar's fade
        await page.screenshot({ path: join(out, `${w}x${h}-${size}.png`), animations: 'disabled' });
        assert.match(await page.locator(`${BAR} .nrl-recruit-signbar-name`).textContent(), /Featherstonehaugh.*Offload/, 'the long line is on the bar');
        assert.deepEqual([...await barProblems(page), ...await reachProblems(page, BAR, [PAGE, SIGN])], []);
        // It works: a tap signs him, and Undo puts him back for the next size.
        const squad = await page.evaluate(() => window.__nrlState().squad.length);
        await page.locator(SIGN).tap();
        await page.waitForFunction((id) => window.__nrlState().squad.some((p) => p.id === id), id);
        await page.locator('.nrl-toast-btn', { hasText: 'Undo' }).tap(); // it goes ahead of the notice
        assert.equal(await page.evaluate(() => window.__nrlState().squad.length), squad, 'Undo');
        // A man out of reach: his long refusal takes Sign's place, and is as whole.
        const wage = await page.evaluate(() => { const c = window.__nrlState().squad[0].deal; const was = c.salary; c.salary += 5000000; return was; });
        await page.locator(`${SCREEN} [data-recruit-which="all"]`).tap();
        const far = page.locator(`${SCREEN} [data-recruit-card][data-state="refused"]`).first();
        await far.scrollIntoViewIfNeeded();
        await far.tap({ force: true }); // aria-disabled, but it still shows its deal
        await page.locator(`${SIGN}:disabled`).waitFor();
        await page.waitForSelector('.nrl-toast:has-text("Add to Home Screen")', { state: 'visible' });
        await page.waitForTimeout(300);
        await page.screenshot({ path: join(out, `${w}x${h}-${size}-refused.png`), animations: 'disabled' });
        assert.match(await page.locator(SIGN).textContent(), /^OVER CAP · .* short of room$/, 'the long refusal is on the button');
        assert.deepEqual(await barProblems(page), []);
        await page.evaluate((wage) => { window.__nrlState().squad[0].deal.salary = wage; }, wage);
        // #1747: sign one, then pick the next with the Undo still up. Room and cash for both.
        const was = await page.evaluate(() => {
          const s = window.__nrlState();
          const was = { money: s.money, wages: s.squad.map((p) => p.deal.salary) };
          s.money += 5000000;
          for (const p of s.squad) p.deal.salary = 1000;
          return was;
        });
        await page.locator(`${SCREEN} [data-recruit-which="canSign"]`).tap();
        const [one, two] = await cards.evaluateAll((els) => els.slice(0, 2).map((e) => e.getAttribute('data-recruit-card')));
        assert.ok(one && two, 'two players the club can sign');
        const cardOf = (id) => page.locator(`${SCREEN} [data-recruit-card="${id}"]`);
        await cardOf(one).scrollIntoViewIfNeeded();
        await cardOf(one).tap();
        await page.locator(`${SIGN}:enabled`).tap();
        const undo = page.locator('.nrl-toast:first-child .nrl-toast-btn', { hasText: 'Undo' });
        await undo.waitFor();
        // Hold its five seconds, so a slow runner still checks with the Undo up.
        await page.evaluate(() => {
          const [now, perf] = [Date.now(), performance.now()];
          const real = [Date.now, performance.now];
          Date.now = () => now;
          performance.now = () => perf;
          window.__releaseUndo = () => { [Date.now, performance.now] = real; };
        });
        await cardOf(two).tap();
        await page.locator(`${BAR}:not([hidden])`).waitFor();
        await page.waitForTimeout(300); // the lane places itself on its next tick (200ms); the bar's fade
        const problems = [...await barProblems(page), ...await reachProblems(page, BAR, [PAGE, SIGN])];
        assert.ok(await undo.isVisible(), 'the Undo is still up for the check');
        assert.deepEqual(problems, []);
        await page.screenshot({ path: join(out, `${w}x${h}-${size}-undo.png`), animations: 'disabled' });
        await page.locator(PAGE).tap();
        await page.locator('.nrl-player-modal.nrl-player-free .nrl-back').tap();
        await page.locator(SIGN).tap();
        await page.waitForFunction((ids) => ids.every((id) => window.__nrlState().squad.some((p) => p.id === id)), [one, two]);
        await page.waitForFunction((id) => !document.querySelector(`[data-recruit-card="${id}"]`), two);
        await undo.tap(); // the second man goes back; the first stays, and has a wage of his own
        await page.evaluate((was) => {
          window.__releaseUndo();
          const s = window.__nrlState();
          s.money = was.money;
          was.wages.forEach((w, i) => { s.squad[i].deal.salary = w; });
        }, was);
      }
      console.log(`ok Recruit sign bar ${w}x${h}: Sign whole beside long lines, a notice or the Undo up, at Normal, Large and Larger`);
    } catch (error) {
      failures++;
      console.log(`FAIL Recruit sign bar ${w}x${h} ${at} — ${error.message}`);
      await page.screenshot({ path: join(out, `failure-${w}x${h}.png`), animations: 'disabled' }).catch(() => {});
    } finally {
      await ctx.close();
    }
  }
  return failures;
}
