import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, toGrounds, openNav, openLeaguePanel, NO_INSETS, recruitListView, setupStep, topRightProblems } from '../common.mjs';

/**
 * The play-test's large-text and tap-target fixes (Wave 4 prompt 12, #399), at 568×320
 * (an iPhone SE on its side), 667×375, 844×390 (an iPhone 14's insets) and 956×330, each
 * at Normal, Large and Larger text, from a new game:
 *   - #412: in the onboarding, the build's and the signing's Undo and ✕ are what a tap
 *     at their middle hits for the toast's whole time, and the bubble is off the toast;
 *   - #413: on every sheet with the shared header (Squad, Lineup, Recruit, Build,
 *     Contracts, History) the line beside the title is clear of the controls and a tap
 *     on it lands on it; the controls stay inside the header (they scroll);
 *   - #415, #420: on the player page no line is cut short, each column fits or scrolls,
 *     the potential line can be scrolled into view, ◂ back and the
 *     deals are tappable; after a renewal the greyed Renew carries no price;
 *   - #422: every pitch and bench tile on Lineup is tapped over a 44px band (a tap 21px
 *     above, below and either side of its middle still lands on it), with no page scroll;
 *   - #418: the decisions chip's Review is tapped over the chip's 44px height, and the
 *     chip is clear of the board chip and the dock;
 *   - #1379: "The board wants" atop SEASON ▸ Ladder: 44px goal rows, words whole, the
 *     detail opening and closing in place.
 * The text size goes on the root the way Settings puts it there (textSize.ts
 * applyTextSize), and in the save, before the first tap: the onboarding has no Settings.
 */
const TARGET_RUNS = [
  { w: 568, h: 320, safe: NO_INSETS }, { w: 667, h: 375, safe: NO_INSETS },
  { w: 844, h: 390, safe: { l: 47, t: 0, r: 47, b: 21 } }, { w: 956, h: 330, safe: NO_INSETS },
];
const HEADER_SCREENS = ['squad', 'lineup', 'recruit', 'build', 'contracts', 'history'];

/**
 * Problems with each `sel` as a finger finds it: on screen and out of the unsafe bands,
 * what a tap at its middle hits, and (`band`) what taps 21px above, below and to each side
 * of the middle hit too, which a 44px hit area round the middle takes. Each is scrolled
 * into view inside its own panel first. Runs in the page.
 */
function targetProblems(page, sel, safe, band = true) {
  return page.evaluate(([sel, safe, band]) => {
    const out = [];
    const els = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0);
    if (!els.length) return [`${sel} not shown`];
    for (const e of els) {
      e.scrollIntoView({ block: 'center', inline: 'nearest' });
      const r = e.getBoundingClientRect();
      const name = `${sel} "${e.textContent.trim().slice(0, 16)}"`;
      if (r.left < safe.l - 1 || r.top < safe.t - 1 || r.right > innerWidth - safe.r + 1 || r.bottom > innerHeight - safe.b + 1) {
        out.push(`${name} off screen or unsafe (${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)})`);
        continue;
      }
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      const pts = band ? [[0, 0], [0, -21], [0, 21], [-21, 0], [21, 0]] : [[0, 0]];
      const miss = pts.filter(([dx, dy]) => { const h = document.elementFromPoint(cx + dx, cy + dy); return !h || !e.contains(h); });
      if (miss.length) {
        out.push(`${name} ${Math.round(r.width)}×${Math.round(r.height)}: taps at ${miss.map(([dx, dy]) => `${dx},${dy} hit ${document.elementFromPoint(cx + dx, cy + dy)?.className || '?'}`).join('; ')}`);
      }
    }
    return out;
  }, [sel, safe, band]);
}

export async function runLargeTextTargets(browser) {
  let failed = 0;
  for (const { w: W, h: H, safe } of TARGET_RUNS) {
    const tag = `${W}x${H}${safe.l || safe.r || safe.b || safe.t ? '-safe' : ''}`;
    const OUT = join(OUT_ROOT, 'webkit', `targets-${tag}`);
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(OUT, { recursive: true });
    const report = { size: tag, safe, steps: [], errors: [] };
    for (const size of ['normal', 'large', 'larger']) {
      // A fresh context each: a new game with its onboarding, not the last one's save.
      const ctx = await browser.newContext({
        viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
      });
      await ctx.addInitScript(closeWeekSummary);
      await ctx.addInitScript(recruitListView); // signs from the Recruit List rows
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', (e) => report.errors.push(`pageerror (${size}): ${e.message}`));
      let n = 0;
      const step = async (name, fn) => {
        n++;
        const rec = { n, size, name, ok: true, notes: [] };
        try {
          const problems = (await fn(rec)) ?? [];
          if (problems.length) { rec.ok = false; rec.notes.push(...problems); }
        } catch (err) {
          rec.ok = false;
          rec.notes.push(`threw: ${err.message.split('\n')[0]}`);
        }
        rec.file = `${size}-${String(n).padStart(2, '0')}-${name}.png`;
        await page.screenshot({ path: join(OUT, rec.file) }).catch(() => {});
        report.steps.push(rec);
        log(`${rec.ok ? 'ok ' : 'FAIL'} targets ${tag} ${rec.file}${rec.notes.length ? ` — ${rec.notes.join('; ')}` : ''}`);
      };
      const home = async () => {
        await page.keyboard.press('Escape');
        await toGrounds(page);
        await page.waitForTimeout(150);
      };
      /** Close every toast on show: an info toast closes on a tap, an Undo on its ✕. */
      const clearToasts = () => page.evaluate(() => {
        for (const t of document.querySelectorAll('.nrl-toast')) (t.querySelector('.nrl-toast-x') ?? t).click();
      });
      /** Undo and ✕ on the toast on show, over its 5 s: each what a tap at its middle hits, the bubble off the toast. */
      const undoClear = async (rec, what) => {
        await page.waitForSelector('.nrl-toast-action .nrl-toast-btn', { state: 'visible' });
        const shown = Date.now();
        const out = [];
        // From its first frame to most of its 5 s (timed from when it showed: the checks take time too).
        for (const at of [150, 1000, 2500, 3800]) {
          await page.waitForTimeout(Math.max(0, at - (Date.now() - shown)));
          if (!(await page.locator('.nrl-toast-action').count())) { out.push(`${what}: the Undo toast went before ${at} ms`); break; }
          out.push(...(await targetProblems(page, '.nrl-toast-action :is(.nrl-toast-btn, .nrl-toast-x)', safe, false)).map((p) => `${what} at ${at} ms: ${p}`));
          const over = await page.evaluate(() => {
            const b = document.querySelector('.nrl-tutorial-bubble:not([data-aside])')?.getBoundingClientRect();
            const t = document.querySelector('.nrl-toast-action')?.getBoundingClientRect();
            return !!b && !!t && !(b.right <= t.left || b.left >= t.right || b.bottom <= t.top || b.top >= t.bottom);
          });
          if (over) out.push(`${what} at ${at} ms: the bubble is over the toast`);
        }
        const aside = await page.locator('.nrl-tutorial-bubble[data-aside]').count();
        rec.notes.push(`${what}: Undo and ✕ clear for its time${aside ? ' (the bubble stood aside)' : ''}`);
        // Close it if it is still up (a slow runner may be past its 5 s).
        await page.evaluate(() => document.querySelector('.nrl-toast-action .nrl-toast-x')?.click());
        return out;
      };

      await step('new-game', async (rec) => {
        await page.goto(BASE);
        await page.waitForSelector('[data-nrl-clubname]');
        await page.evaluate((s) => {
          const st = document.documentElement.style;
          for (const k of ['l', 't', 'r', 'b']) st.setProperty(`--nrl-safe-${k}`, `${s[k]}px`);
        }, safe);
        await setupStep(page, 1);
        await page.fill('[data-nrl-clubname]', 'Targets FC');
        await setupStep(page, 2);
        await page.locator('[data-nrl-open-all]').check();
        await page.locator('[data-nrl-start]').tap();
        await confirmStartingLeague(page);
        await page.locator('[data-expansion-work]').tap();
        await page.waitForSelector('.nrl-tutorial-bubble[data-step="build"]');
        await page.evaluate((size) => {
          window.__nrlState().settings.textSize = size;
          const root = document.documentElement;
          if (size === 'normal') return;
          root.setAttribute('data-text-size', size);
          root.style.setProperty('--nrl-text-scale', size === 'large' ? '1.15' : '1.3');
        }, size);
        rec.notes.push(`text size ${size}`);
      });
      // #412: Build here, then the step-2 bubble comes up with the build's Undo toast.
      await step('onboarding-build-undo', async (rec) => {
        await page.waitForTimeout(700); // the tutorial's anchor poll (500 ms) settles the bubble
        await page.locator('#nrl-nav-sheet:not([hidden]) .nrl-btn[data-screen="build"]').tap(); // tap 1 opens CLUB's tiles (#1377)
        await page.locator('[data-screen-key="build"] [data-facility="trainingPaddock"]').tap();
        await page.locator('[data-screen-key="build"] [data-place-facility="trainingPaddock"]').tap(); // Build opens in Cards (#1115)
        await page.waitForSelector('.nrl-placebar:not([hidden])');
        await page.locator('.nrl-placebar [data-place-go]').tap(); // the ghost starts on a free spot (#395)
        return undoClear(rec, 'build');
      });
      await step('onboarding-sign-undo', async (rec) => {
        await page.waitForSelector('.nrl-tutorial-bubble[data-step="recruit"]');
        await page.waitForTimeout(700);
        await page.locator('[data-screen-key="recruit"] .nrl-row-action:not(:disabled)').first().tap();
        // The bubble may stand aside for Undo at 568×320 / Larger. Waiting for it
        // to become visible would consume the very offer this step measures.
        await page.waitForSelector('.nrl-tutorial-bubble[data-step="advance"]', { state: 'attached' });
        return undoClear(rec, 'signing');
      });
      await step('skip-tutorial', async () => {
        await page.locator('.nrl-tutorial-skip').tap();
        await page.waitForSelector('.nrl-tutorial', { state: 'detached' });
        await page.waitForTimeout(300);
        await clearToasts();
      });
      // #413: the line beside the title is clear of the controls on every sheet with the shared header.
      for (const id of HEADER_SCREENS) {
        await step(`header-${id}`, async (rec) => {
          await home();
          await openNav(page, id);
          // Recruit's header is its own two rows (filter and gauges; lists and tools) with no line.
          const headSel = id === 'recruit' ? '.nrl-recruit-head' : '.nrl-screen-head';
          await page.waitForSelector(`.nrl-screen-region[data-screen-key="${id}"] ${headSel}`);
          await page.waitForTimeout(250);
          if (id === 'recruit') {
            const r = await page.evaluate(() => {
              const head = document.querySelector('.nrl-screen-region .nrl-recruit-head');
              const hr = head.getBoundingClientRect();
              const out = [];
              if (head.scrollWidth > head.clientWidth + 1) out.push(`the header scrolls sideways (${head.scrollWidth} > ${head.clientWidth})`);
              for (const b of head.querySelectorAll('button')) {
                const r = b.getBoundingClientRect();
                if (!r.width) continue;
                if (r.right > hr.right + 1 || r.left < hr.left - 1) out.push(`"${b.textContent.trim().slice(0, 16)}" runs past the header`);
              }
              if (head.querySelector('.nrl-recruit-sub, .nrl-screen-sub')) out.push('a sub line is back');
              return { out, note: `${head.querySelectorAll('.nrl-recruit-row').length} rows, ${Math.round(hr.height)}px` };
            });
            rec.notes.push(r.note);
            return r.out;
          }
          const r = await page.evaluate(() => {
            const head = document.querySelector('.nrl-screen-region .nrl-screen-head');
            const sub = head.querySelector('.nrl-screen-sub');
            const tools = head.querySelector('.nrl-screen-tools');
            const hr = head.getBoundingClientRect();
            const tr = tools.getBoundingClientRect();
            const out = [];
            if (tr.right > hr.right + 1) out.push(`the controls run past the header (${Math.round(tr.right)} > ${Math.round(hr.right)})`);
            if (!sub) return { out, note: 'no line' };
            const sr = sub.getBoundingClientRect();
            for (const c of tools.children) {
              const cr = c.getBoundingClientRect();
              if (sr.bottom <= cr.top || sr.top >= cr.bottom) continue;
              if (cr.width && sr.right > Math.max(cr.left, tr.left) + 1 && sr.left < cr.right) out.push(`the line (to ${Math.round(sr.right)}) runs under ${c.textContent.trim()} (from ${Math.round(Math.max(cr.left, tr.left))})`);
            }
            const hit = document.elementFromPoint(sr.left + Math.min(20, sr.width / 2), (sr.top + sr.bottom) / 2);
            if (!hit || !sub.contains(hit)) out.push(`a tap on the line hits ${hit?.className || '?'}`);
            if (sr.width < 40) out.push(`the line is ${Math.round(sr.width)}px wide`);
            return { out, note: `"${sub.textContent.trim().slice(0, 24)}…" ${Math.round(sr.width)}px, controls ${tools.scrollWidth > tools.clientWidth + 1 ? 'scroll' : 'fit'}` };
          });
          rec.notes.push(r.note);
          return r.out;
        });
      }
      // #415, #420: the player page at this size.
      await step('player-page', async (rec) => {
        await home();
        const crowdedDeal = W === 844 && size === 'larger';
        const shortRecord = W === 568 && size === 'larger';
        if (shortRecord) {
          // The Record panel must still fit a readable line below the wide name and shirt number.
          await openNav(page, 'lineup');
          await page.locator('.nrl-lineup-field .nrl-pcard[data-spot="s4"]').tap();
          rec.notes.push('24-character wide-name selected five-eighth');
        } else {
          await openNav(page, 'squad');
          await page.waitForTimeout(300);
          let rows = page.locator('.nrl-grid-body > .nrl-row');
          if (crowdedDeal) {
            // #1459: after the real signing, use a reserve whose current deal blocks Renew but
            // leaves Release available. Both the role and renewal explanations must fit.
            rows = rows.filter({ has: page.locator('.nrl-squad-inside', { hasText: /^Bench$/ }) });
            await page.evaluate((id) => {
              const state = window.__nrlState();
              const player = state.squad.find((candidate) => candidate.id === id);
              player.deal = { salary: 13_300, startSeason: state.season, endSeason: state.season + 2 };
              state.money = 100_000;
            }, await rows.first().getAttribute('data-player-open'));
          }
          // On his name (a trait chip in the middle of a narrow row has its own tip). A tap during a
          // re-render (a toast, the week's news) can miss the row: once more if so.
          for (let i = 0; i < 2 && !(await page.locator('[data-player-page]').count()); i++) {
            await rows.first().locator('.nrl-row-name').tap();
            await page.waitForSelector('[data-player-page]', { state: 'attached', timeout: 3000 }).catch(() => {});
          }
        }
        await page.waitForSelector('[data-player-page]', { state: 'attached' });
        if (shortRecord || crowdedDeal) {
          await page.locator('[data-rename-open]').tap();
          await page.locator('[data-player-rename]').fill('WWWWWWWWWWWWWWWWWWWWWWWW');
          await page.locator('[data-player-rename]').press('Enter');
        }
        await page.waitForTimeout(250);
        // SuperCOOKED 35–37: each tab in turn; their lines are read on each (the Record tab last, for Potential).
        const cut = () => page.evaluate(() => {
          const out = [];
          for (const d of document.querySelectorAll('.nrl-player-why > div, .nrl-player-line, .nrl-player-trait, .nrl-player-deal')) {
            if (d.scrollWidth > d.clientWidth + 1) out.push(`"${d.textContent.slice(0, 30)}" cut short (${d.scrollWidth}>${d.clientWidth})`);
          }
          return out;
        });
        const tabbed = [];
        for (const tab of ['stats', 'traits', 'deal', 'record']) {
          await page.locator(`[data-player-tab="${tab}"]`).tap();
          await page.waitForTimeout(150);
          tabbed.push(...(await cut()).map((p) => `${tab}: ${p}`));
          // A tall panel's bounds alone do not prove its text is visible: it may
          // be clipped by the sheet, or a fixed header/footer may cover it.
          tabbed.push(...(await page.evaluate((wholeLine) => {
            const panel = document.querySelector('.nrl-player-panel');
            const text = panel.querySelector('.nrl-stat-value, .nrl-player-trait .nrl-cardpart-effect, .nrl-player-deal, .nrl-player-line');
            if (!text) return ['no tab text to read'];
            text.scrollIntoView({ block: 'center' });
            const r = text.getBoundingClientRect();
            const p = panel.getBoundingClientRect();
            const sheet = document.querySelector('.nrl-player').getBoundingClientRect();
            const top = Math.max(r.top, p.top, sheet.top, 0);
            const bottom = Math.min(r.bottom, p.bottom, sheet.bottom, innerHeight);
            if (bottom - top < Math.min(r.height, 24) - 1) return [`tab text has only ${Math.round(Math.max(0, bottom - top))}px visible`];
            if (wholeLine && bottom - top < r.height - 1) return [`contract text is clipped (${Math.round(bottom - top)}/${Math.round(r.height)}px visible)`];
            const hit = document.elementFromPoint((r.left + r.right) / 2, (top + bottom) / 2);
            return !hit || !text.contains(hit) ? ['tab text is covered after scrolling'] : [];
          }, crowdedDeal && tab === 'deal')).map((p) => `${tab}: ${p}`));
        }
        const out = await page.evaluate(() => {
          const out = [];
          for (const d of document.querySelectorAll('.nrl-player-why > div, .nrl-player-line, .nrl-player-trait, .nrl-player-deal')) {
            if (d.scrollWidth > d.clientWidth + 1) out.push(`"${d.textContent.slice(0, 30)}" cut short (${d.scrollWidth}>${d.clientWidth})`);
          }
          for (const c of document.querySelectorAll('.nrl-player > *')) {
            const oy = getComputedStyle(c).overflowY;
            if (c.scrollHeight > c.clientHeight + 1 && oy !== 'auto' && oy !== 'scroll') out.push(`${c.className}: ${c.scrollHeight - c.clientHeight}px cut off, no scroll`);
          }
          const potential = document.querySelector('[data-potential]');
          if (!potential || !/^Potential: ★*(?:½)?$/.test(potential.textContent)) {
            out.push('missing plain Potential star line');
          } else {
            potential.scrollIntoView({ block: 'nearest' });
            const cr = potential.getBoundingClientRect();
            const col = document.querySelector('.nrl-player-panel').getBoundingClientRect();
            const sheet = document.querySelector('.nrl-player').getBoundingClientRect();
            if (cr.height < 10 || cr.top < Math.max(col.top, sheet.top, 0) - 1 || cr.bottom > Math.min(col.bottom, sheet.bottom, innerHeight) + 1) out.push('potential cannot be scrolled into view');
            else if (!potential.contains(document.elementFromPoint((cr.left + cr.right) / 2, (cr.top + cr.bottom) / 2))) out.push('potential is covered after scrolling');
          }
          if (document.querySelector('.nrl-player-curve') || document.body.textContent.includes('Projected peak:')) out.push('old projection remains');
          return out;
        });
        out.push(...tabbed);
        await page.locator('[data-player-tab="deal"]').tap();
        await page.waitForTimeout(150);
        if (crowdedDeal) {
          const selector = '[data-player-page] .nrl-player-why .nrl-attn';
          const reasons = await page.locator(selector).allTextContents();
          if (reasons.length !== 2 || !reasons.some((reason) => reason.startsWith('Roles: starters only')) ||
              !reasons.some((reason) => reason.startsWith('Renew: A renewal can be queued in season '))) {
            out.push(`expected the reserve and renewal explanations, got ${JSON.stringify(reasons)}`);
          }
          out.push(...await targetProblems(page, selector, safe, false));
          if (!(await page.locator('[data-player-action="release"]').isEnabled())) out.push('Release should be available');
        }
        out.push(...await targetProblems(page, '[data-player-page] :is(.nrl-back, [data-player-tab], [data-player-action])', safe, false));
        // #420: renew him (to a full-length deal); the greyed Renew then carries no price.
        const renew = page.locator('[data-player-action="renew"]');
        if (await renew.isEnabled()) {
          await renew.tap();
          await page.waitForTimeout(200);
        }
        const label = (await renew.textContent()).trim();
        if (!(await renew.isDisabled())) out.push(`Renew still open after a renewal ("${label}")`);
        else if (label !== 'Renew') out.push(`the greyed Renew reads "${label}"`);
        rec.notes.push(`greyed Renew reads "${label}"`);
        await page.locator('[data-player-page] .nrl-back').tap();
        await clearToasts();
        return out;
      });
      // #422: every card on the Squad pitch (the Lineup, SuperCOOKED 30) over a 44px band, the first-visit hint up and then gone.
      await step('lineup-tiles', async (rec) => {
        await home();
        await openNav(page, 'lineup');
        await page.waitForSelector('.nrl-lineup-field .nrl-pcard');
        await page.waitForTimeout(250);
        const out = (await targetProblems(page, '.nrl-lineup-body .nrl-pcard', safe)).map((p) => `hint up: ${p}`);
        if (await page.locator('.nrl-hint-x').count()) await page.locator('.nrl-hint-x').tap();
        await page.waitForTimeout(150);
        out.push(...await targetProblems(page, '.nrl-lineup-body .nrl-pcard', safe));
        const scroll = await page.evaluate(() => [document.scrollingElement.scrollHeight > innerHeight + 1, document.scrollingElement.scrollWidth > innerWidth + 1]);
        if (scroll[0] || scroll[1]) out.push('the page scrolls');
        rec.notes.push(`${await page.locator('.nrl-lineup-body .nrl-pcard').count()} cards`);
        if (W === 568 && size === 'larger') {
          // #746: a locator tap would choose the centre. Send a touch at the
          // right-hand sample, rounded outwards to a whole browser pixel.
          const card = page.locator('.nrl-lineup-field .nrl-pcard[data-spot="s8"]');
          await card.scrollIntoViewIfNeeded();
          const p = await card.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return { x: Math.ceil((r.left + r.right) / 2 + 21), y: Math.round((r.top + r.bottom) / 2), id: el.dataset.playerOpen };
          });
          await page.touchscreen.tap(p.x, p.y);
          const player = page.locator('[data-player-page]');
          if (!await player.waitFor({ timeout: 2000 }).then(() => true, () => false)
              || await player.getAttribute('data-player-page') !== p.id) {
            out.push(`right-edge touch at ${p.x},${p.y} did not open the intended player`);
          }
        }
        return out;
      });
      // #1379: "The board wants" atop SEASON ▸ Ladder, in the narrow ladder column: each goal a 44px
      // row whose words stay whole, its detail opening in place on a tap and closing on a second.
      await step('board-wants', async (rec) => {
        await home();
        await openNav(page, 'ladder');
        await openLeaguePanel(page, 'board'); // behind the strip's Board chip (#1651)
        const block = '[data-board-wants="ladder"]';
        await page.waitForSelector(`${block} .nrl-board-goal-row`);
        await page.waitForTimeout(250);
        const out = await targetProblems(page, `${block} .nrl-board-goal-row`, safe);
        const fit = () => page.evaluate((sel) => {
          const box = document.querySelector(sel);
          const br = box.getBoundingClientRect();
          const bad = [];
          if (box.scrollWidth > box.clientWidth + 1) bad.push(`the block scrolls sideways (${box.scrollWidth} > ${box.clientWidth})`);
          for (const e of box.querySelectorAll('.nrl-board-goal-name, .nrl-board-goal-detail, .nrl-board-status, .nrl-board-goal-more:not([hidden]), .nrl-board-wants-title, .nrl-board-patience, .nrl-board-strikes')) {
            const r = e.getBoundingClientRect();
            if (!r.width) continue;
            if (e.scrollWidth > e.clientWidth + 1) bad.push(`"${e.textContent.trim().slice(0, 20)}" is cut off`);
            if (r.right > br.right + 1 || r.left < br.left - 1) bad.push(`"${e.textContent.trim().slice(0, 20)}" runs past the block`);
          }
          for (const row of box.querySelectorAll('.nrl-board-goal-row')) {
            const r = row.getBoundingClientRect();
            if (r.height < 43.5) bad.push(`a goal row is ${Math.round(r.height)}px tall`);
          }
          return { bad, size: `${Math.round(br.width)}×${Math.round(br.height)}` };
        }, block);
        const closed = await fit();
        out.push(...closed.bad);
        const row = page.locator(`${block} .nrl-board-goal-row`).first();
        await row.tap();
        if ((await row.getAttribute('aria-expanded')) !== 'true') out.push('a tap did not open the goal\'s detail');
        const more = page.locator(`${block} .nrl-board-goal-more`).first();
        if (!(await more.isVisible())) out.push('the goal\'s detail is not shown after a tap');
        const opened = await fit();
        out.push(...opened.bad.map((p) => `open: ${p}`));
        await page.screenshot({ path: join(OUT, `board-wants-${size}.png`) });
        await row.tap();
        if (await more.isVisible()) out.push('a second tap did not close the goal\'s detail');
        rec.notes.push(`block ${closed.size} closed, ${opened.size} open; ${await page.locator(`${block} .nrl-board-goal`).count()} goals`);
        return out;
      });
      // #418, #1378: with a card due, the grounds have no chip; the ✉ is the red pill beside ⚙ and
      // PLAY WEEK reads ANSWER 1 FIRST. Both take a tap and keep their words whole at large text.
      await step('decisions-due', async (rec) => {
        await home();
        if (!(await page.evaluate(() => window.__nrlShowCard?.('baliTrip')))) throw new Error('card hook failed');
        const red = '.nrl-dock [data-hud="advance"][data-answer-first]';
        await page.waitForSelector(red);
        await page.waitForSelector('[data-nav-inbox][data-inbox-pending]');
        await page.waitForTimeout(250);
        const out = await topRightProblems(page);
        out.push(...await targetProblems(page, '[data-nav-inbox]', safe, false)); // a 32px chip padded to 44 by ::after, like ⚙
        out.push(...await targetProblems(page, red, safe));
        const label = await page.locator(`${red} .nrl-dock-advance-label`).evaluate((e) => ({ text: e.textContent.trim(), clipped: e.scrollWidth > e.clientWidth + 1 }));
        if (label.clipped) out.push(`"${label.text}" is cut off`);
        if (await page.locator('.nrl-hub-chips, [data-decisions-chip]').count()) out.push('a chip is mounted on the grounds');
        const pill = await page.locator('[data-nav-inbox]').boundingBox();
        rec.notes.push(`pill "${(await page.locator('[data-nav-inbox]').textContent()).trim()}" ${Math.round(pill.width)}×${Math.round(pill.height)}; PLAY WEEK "${label.text}"`);
        await page.screenshot({ path: join(OUT, 'decisions-due.png') });
        return out;
      });
      await ctx.close();
    }
    for (const e of report.errors) log(`  error: ${e}`);
    writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    failed += report.steps.filter((s) => !s.ok).length + report.errors.length;
  }
  return failed;
}
