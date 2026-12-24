import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, toGrounds, openNav, reachProblems, recruitListView, setupStep, slotMenu, unlockDevSettings } from '../common.mjs';

// ── Landscape screens (#336, #344, #347, #343, #351) ─────────────────────────
// Every nav screen and the main popups on a phone held sideways. Each must show
// at least four whole rows of its list or one whole card, keep its way out (a
// sheet's is its lit tab in the dock since #1377; a dialog's its ✕) and its
// primary action on screen and tappable, and stay out of the unsafe bands. The
// dock has at most five tabs with labels of 12px or more, and marks the open one.
// The toast lane (#339): a burst shows one toast at a time with a "+n" counter and
// each kind's colour, just above the dock, clear of it, the decisions chip and the
// open sheet's header row. In a match it clears the scoreboard and the controls.
// WebKit on Linux reports zero safe-area insets, so the iPhone's are simulated
// through the --nrl-safe-* properties the UI reads env() into (src/ui/dom.ts).
export const SCREEN_RUNS = (process.env.E2E_SCREEN_SIZES ?? '844x390@47,0,47,21 667x375 956x330 956x440@62,0,62,21').split(/\s+/).filter(Boolean).map((s) => {
  const [size, insets] = s.split('@');
  const [w, h] = size.split('x').map(Number);
  const [l, t, r, b] = (insets ?? '0,0,0,0').split(',').map(Number);
  return { w, h, safe: { l, t, r, b } };
});

/**
 * A sheet's way out (#1377: there is no home tab): its tab again, lit while it is open (the
 * dock is a toggle). A screen from a CLUB tile lights CLUB.
 */
const LIT_TAB = '.nrl-nav > .nrl-btn[aria-current="page"]';
/** News is the ✉ inbox beside ⚙ (#1378): its button, lit while it is open, is its way out. */
const LIT_INBOX = '[data-nav-inbox][aria-current="page"]';

/** Screens reached from the dock: what shows its content, and what must stay on screen. */
const NAV_SCREENS = [
  { id: 'squad', box: '.nrl-screen-region', rows: '.nrl-grid-body > .nrl-row', primary: ['[data-sort-menu]'], more: '.nrl-grid-body',
    // A 10-player start (4 Dec 2026) spreads the list across four group headings, so a short landscape phone shows three whole player rows in the first screenful rather than four.
    minRows: 3 },
  // MATCHDAY ▸ Lineup: the Game plan is its segment now (#1377; it was the Squad header's ⋯).
  { id: 'lineup', box: '.nrl-screen-region', rows: '.nrl-lineup-field .nrl-pcard', card: '.nrl-lineup-field', primary: ['[data-auto-pick]', '[data-swap-start]', '[data-dock-seg="plan"]'] },
  // Recruit's header is two rows (recruit-redesign spec) and scrolls away with the list, so three
  // whole rows show before the first flick on a landscape phone, and the whole height after it.
  { id: 'recruit', box: '.nrl-screen-region', rows: '.nrl-grid-body > .nrl-row', minRows: 3, primary: ['.nrl-grid-body > :first-child .nrl-row-action'] },
  // The league sheet shares the phone with the events column, so two whole rows is the bar.
  { id: 'fixtures', box: '.nrl-screen-region', rows: '.nrl-fixture-row', primary: ['[data-next-row]'], minRows: 2 },
  { id: 'ladder', box: '.nrl-screen-region', rows: '.nrl-ladder-table tbody tr', more: '.nrl-league-calendar .nrl-league-ladder', minRows: 2 },
  { id: 'news', box: '.nrl-screen-region .nrl-modal', rows: '.nrl-news-item, .nrl-news-empty', card: '.nrl-event-card', exit: LIT_INBOX },
  // Build opens in Cards (#1140): a 208px face is taller than a row, so one whole card is the bar there; List keeps four rows.
  { id: 'build', box: '.nrl-screen-region', rows: '.nrl-build-list > *', card: '.nrl-build-card-grid [data-build-card]', primary: ['.nrl-build-list > :first-child'] },
  // #610: THIS WEEK's seven lines all show; the seventh, Home gates, was under the sheet's foot.
  { id: 'finance', box: '.nrl-screen-region', rows: '.nrl-finance-row', all: '.nrl-finance-lines > .nrl-finance-row', card: '.nrl-finance-tile', primary: ['[data-finance-contracts]'] },
  // The card catalogue scrolls on short phones. The Staff/Board switch and
  // the dock's exit stay in reach even when a full card needs scrolling.
  { id: 'staff', box: '.nrl-screen-region', rows: '[data-staff-card]', minRows: 0, primary: ['[data-seg="staff"]', '[data-seg="board"]'] },
  { id: 'contracts', box: '.nrl-screen-region', rows: '.nrl-contracts-table tbody tr', primary: ['[data-back]'] },
  { id: 'history', box: '.nrl-screen-region', rows: '.nrl-history-body tr, .nrl-history-empty', card: '.nrl-history-body' },
  // The Guide is in the ⚙ menu (#1377): no tab is lit for it, and a dock tab is its way out on a phone.
  { id: 'help', box: '.nrl-screen-region .nrl-modal', rows: '.nrl-guide-body :is(p, li, h3)', prose: '.nrl-guide-body', primary: ['.nrl-guide-replay'], exit: '.nrl-nav [data-nav-more]', gear: true },
].map((s) => ({ exit: LIT_TAB, ...s }));

/**
 * What a landscape screen gets wrong: too little of its list or card on screen,
 * a ✕ / Close / primary action off screen or covered, or a control in the
 * simulated unsafe bands. Runs in the page.
 */
function screenProblems(page, spec, safe) {
  return page.evaluate(([spec, safe]) => {
    const W = innerWidth, H = innerHeight;
    const out = [];
    const box = document.querySelector(spec.box);
    if (!box) return [`${spec.box} not shown`];
    /** The part of the viewport `el` is not clipped out of by its scrolling ancestors. */
    const clip = (el) => {
      let t = 0, l = 0, b = H, r = W;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        // A display: contents wrapper (a short screen's two-column layouts) has no box to clip with.
        if (cs.display !== 'contents' && /(auto|scroll|hidden|clip)/.test(`${cs.overflowX} ${cs.overflowY}`)) {
          const ar = a.getBoundingClientRect();
          t = Math.max(t, ar.top); l = Math.max(l, ar.left); b = Math.min(b, ar.bottom); r = Math.min(r, ar.right);
        }
      }
      return { t, l, b, r };
    };
    const whole = (el) => {
      const rr = el.getBoundingClientRect();
      if (rr.width < 1 || rr.height < 1) return false;
      const c = clip(el);
      return rr.top >= c.t - 1 && rr.bottom <= c.b + 1 && rr.left >= c.l - 1 && rr.right <= c.r + 1;
    };
    const tappable = (el, what) => {
      const rr = el.getBoundingClientRect();
      if (!whole(el)) return `${what} off screen (${Math.round(rr.left)},${Math.round(rr.top)}–${Math.round(rr.right)},${Math.round(rr.bottom)})`;
      const hit = document.elementFromPoint((rr.left + rr.right) / 2, (rr.top + rr.bottom) / 2);
      if (!hit || !el.contains(hit)) return `${what} covered (a tap hits ${hit?.className || hit?.tagName})`;
      return null;
    };
    // Seen: whole, and not under something else (a sticky footer, a header) at its middle.
    const seen = (el) => {
      if (!whole(el)) return false;
      const rr = el.getBoundingClientRect();
      const hit = document.elementFromPoint((rr.left + rr.right) / 2, (rr.top + rr.bottom) / 2);
      return !!hit && (el.contains(hit) || hit.contains(el));
    };
    // Rows: four whole ones (or all of them when there are fewer), or one whole card. At
    // 956×330 (Safari's toolbars up) too since Wave 3: a 52px dock and slimmer sheet frames
    // leave room for four 44px tap rows on Squad, Lineup, Recruit, Contracts and a rival's squad.
    // A check can still ask for fewer there (`shortRows`), for a list under a banner.
    const rows = [...box.querySelectorAll(spec.rows)].filter((e) => e.getBoundingClientRect().height > 0);
    const shown = rows.filter(seen).length;
    const cards = spec.card ? [...box.querySelectorAll(spec.card)].filter(seen).length : 0;
    const floor = spec.minRows ?? (spec.shortRows && window.innerHeight < 340 ? spec.shortRows : 4);
    const need = Math.min(floor, rows.length);
    // Prose (the Guide): its paragraphs run to any length, so count the lines of
    // text on show instead, eight being about four short paragraphs.
    let lines = 0;
    if (spec.prose) {
      const body = box.querySelector(spec.prose);
      const first = body?.querySelector('p, li');
      if (body && first) {
        const c = clip(first);
        const br = body.getBoundingClientRect();
        const cs = getComputedStyle(first);
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
        lines = Math.floor(Math.max(0, Math.min(br.bottom, c.b) - Math.max(br.top, c.t)) / lh);
      }
    }
    const content = `${shown}/${rows.length} rows whole${spec.card ? `, ${cards} whole card(s)` : ''}${spec.prose ? `, ${lines} lines of text` : ''}`;
    if (shown < need && cards < 1 && lines < 8) out.push(`only ${content}`);
    // Rows that must all show without a scroll (`all`).
    const hid = spec.all ? [...box.querySelectorAll(spec.all)].filter((e) => !seen(e)) : [];
    if (hid.length) out.push(`not whole without scrolling: ${hid.map((e) => e.textContent.trim().slice(0, 24)).join('; ')}`);
    // Every close in the screen, and its primary action. A screen with one named
    // exit (the full-time report's Back to Club) has no ✕ of its own: that exit instead.
    const closes = [...box.querySelectorAll('button')].filter((b) => /^(✕|close)$/i.test(b.textContent.trim()) || b.getAttribute('aria-label') === 'Close');
    if (spec.exit) {
      if (closes.length) out.push(`a ✕ besides ${spec.exit} (one exit wanted)`);
      const exit = document.querySelector(spec.exit);
      if (!exit) out.push(`exit ${spec.exit} missing`);
      else { const p = tappable(exit, `exit ${spec.exit}`); if (p) out.push(p); }
    } else if (!closes.length) out.push('no close button');
    for (const c of closes) {
      const p = tappable(c, `close "${c.textContent.trim()}"`);
      if (p) out.push(p);
    }
    for (const sel of spec.primary ?? []) {
      const el = box.querySelector(sel);
      if (!el) { out.push(`primary ${sel} missing`); continue; }
      const p = tappable(el, `primary ${sel}`);
      if (p) out.push(p);
    }
    // The unsafe bands: no button of the screen or the nav, and no part of the screen, inside one.
    const inSafe = (rr) => rr.left >= safe.l - 1 && rr.right <= W - safe.r + 1 && rr.top >= safe.t - 1 && rr.bottom <= H - safe.b + 1;
    if (safe.l || safe.r || safe.t || safe.b) {
      const unsafe = [...document.querySelectorAll('.nrl-screen-region button, .nrl-dock button, .nrl-screen-title, .nrl-screen-region h2')]
        .filter((e) => { const rr = e.getBoundingClientRect(); return rr.width > 0 && rr.height > 0 && whole(e) && !inSafe(rr); })
        .map((e) => (e.textContent.trim() || e.getAttribute('aria-label') || e.tagName).slice(0, 14));
      if (unsafe.length) out.push(`in the unsafe band: ${[...new Set(unsafe)].slice(0, 6).join(', ')}${unsafe.length > 6 ? '…' : ''}`);
    }
    return { problems: out, content };
  }, [spec, safe]);
}

/**
 * The scroll cue on the list `sel` (#610): a phone draws no scrollbar until a finger moves, so a
 * list with more below fades at its foot (.nrl-scroll-more, a mask), and does not at its end.
 * The list goes back where it was.
 */
async function scrollCueProblems(page, sel) {
  const at = (to) => page.evaluate(([sel, to]) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    if (to !== null) e.scrollTop = to === 'end' ? e.scrollHeight : to;
    // Two frames: the scroll event, then the style.
    return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const cs = getComputedStyle(e);
      const mask = [cs.maskImage, cs.webkitMaskImage].some((m) => m && m !== 'none');
      res({ top: e.scrollTop, more: e.scrollTop + e.clientHeight < e.scrollHeight - 1, cue: e.classList.contains('nrl-scroll-more'), mask });
    })));
  }, [sel, to]);
  const was = await at(null);
  if (!was) return [`${sel} not shown`];
  // From its top, wherever it opened (the ladder opens on the club's row).
  const top = await at(0);
  if (!top.more) return [`${sel} has nothing below it to cue`];
  const out = [];
  if (!top.cue || !top.mask) out.push(`${sel} has more below and no fade at its foot (class ${top.cue}, mask ${top.mask})`);
  const end = await at('end');
  if (end.more || end.cue || end.mask) out.push(`${sel} still fades at the end of the list (more ${end.more}, class ${end.cue}, mask ${end.mask})`);
  await at(was.top);
  return out;
}

/**
 * A view with no frame (the title): every control matching `sels` whole on screen
 * without scrolling, clear of the unsafe bands, 44px tall and taking a tap at its
 * middle; and no sideways scroll.
 */
function controlsProblems(page, sels, safe) {
  return page.evaluate(([sels, safe]) => {
    const W = innerWidth, H = innerHeight;
    const out = [];
    const wide = Math.max(document.documentElement.scrollWidth, document.querySelector('.nrl-title')?.scrollWidth ?? 0);
    if (wide > W + 1) out.push(`scrolls sideways (${wide}px wide)`);
    for (const sel of sels) {
      const els = [...document.querySelectorAll(sel)];
      if (!els.length) { out.push(`${sel} missing`); continue; }
      for (const e of els) {
        const r = e.getBoundingClientRect();
        const what = `${sel}${els.length > 1 ? ` "${e.getAttribute('aria-label') ?? e.textContent.trim()}"` : ''}`;
        if (r.left < safe.l - 1 || r.right > W - safe.r + 1 || r.top < safe.t - 1 || r.bottom > H - safe.b + 1) {
          out.push(`${what} off screen or in the unsafe band (${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)})`);
          continue;
        }
        if (r.height < 43.5) out.push(`${what} ${Math.round(r.height)}px tall`);
        const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        if (!hit || !e.contains(hit)) out.push(`${what} covered (a tap hits ${hit?.className || hit?.tagName})`);
      }
    }
    return out;
  }, [sels, safe]);
}

/** The chrome: the dock's height, its tabs, label size and the open tab. */
function chromeReport(page, openId) {
  return page.evaluate((openId) => {
    const dock = document.querySelector('.nrl-dock')?.getBoundingClientRect();
    const tabs = [...document.querySelectorAll('.nrl-nav > .nrl-btn, .nrl-nav-tabs > .nrl-btn')].filter((b) => b.getBoundingClientRect().width > 0);
    const out = [];
    if (tabs.length > 5) out.push(`${tabs.length} nav tabs (want 5 at most)`);
    const small = tabs.map((b) => {
      const label = b.querySelector('.nrl-nav-label') ?? b;
      return { t: b.textContent.trim(), px: parseFloat(getComputedStyle(label).fontSize) };
    }).filter((x) => x.px < 12);
    if (small.length) out.push(`nav labels under 12px: ${small.map((x) => `${x.t} ${x.px.toFixed(1)}px`).slice(0, 3).join(', ')}`);
    if (openId === 'news') {
      // The ✉ inbox beside ⚙ (#1378), not a tab, is marked while News is open.
      if (!document.querySelector('[data-nav-inbox][aria-current="page"]')) out.push('the ✉ inbox is not marked as open (aria-current)');
    } else if (openId) {
      const cur = document.querySelector('.nrl-nav [aria-current="page"]');
      if (!cur) out.push('no nav tab marked as open (aria-current)');
      else {
        const ids = (cur.getAttribute('data-screen') ?? '') + ' ' + (cur.getAttribute('data-nav-holds') ?? '');
        if (!ids.split(/\s+/).includes(openId)) out.push(`the open tab is "${cur.textContent.trim()}", not ${openId}'s`);
      }
    }
    const note = `dock ${Math.round(dock?.height ?? 0)}px, ${tabs.length} tabs`;
    return { problems: out, note };
  }, openId);
}

/**
 * The toast lane (#339): what shows, and what the toast in view gets wrong. One
 * toast at a time; it must be inside the safe area, take a tap at its middle
 * (`tappable`), and touch none of `avoid` (selectors; every match is checked).
 */
function toastReport(page, avoid, safe, tappable = true) {
  return page.evaluate(([avoid, safe, tappable]) => {
    const W = innerWidth, H = innerHeight;
    const out = [];
    const lane = document.querySelector('.nrl-toast-lane');
    const all = [...document.querySelectorAll('.nrl-toast')];
    const shown = all.filter((t) => getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().height > 0);
    if (shown.length > 1) out.push(`${shown.length} toasts on screen at once`);
    const t = shown[0];
    if (!t) return { problems: out, shown: 0, queued: all.length, text: '', kind: '', more: '', bg: '', lane: lane?.dataset.lane ?? '' };
    const r = t.getBoundingClientRect();
    if (r.left < safe.l - 1 || r.right > W - safe.r + 1 || r.top < safe.t - 1 || r.bottom > H - safe.b + 1) {
      out.push(`the toast is off screen or in the unsafe band (${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)})`);
    }
    if (tappable) {
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      if (!hit || !t.contains(hit)) out.push(`the toast is covered (a tap hits ${hit?.className || hit?.tagName})`);
    }
    const meets = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    for (const sel of avoid) {
      for (const e of document.querySelectorAll(sel)) {
        const er = e.getBoundingClientRect();
        if (er.width < 1 || er.height < 1 || getComputedStyle(e).visibility === 'hidden') continue;
        if (meets(r, er)) out.push(`the toast overlaps ${sel}`);
      }
    }
    const kind = [...t.classList].find((c) => /^nrl-toast-(info|success|danger)$/.test(c)) ?? '';
    return {
      problems: [...new Set(out)], shown: shown.length, queued: all.length - 1,
      text: t.querySelector('.nrl-toast-text')?.textContent ?? '', kind, more: t.querySelector('.nrl-toast-more')?.textContent ?? '',
      bg: getComputedStyle(t).backgroundColor, bar: getComputedStyle(t).borderLeftColor, lane: lane?.dataset.lane ?? '',
    };
  }, [avoid, safe, tappable]);
}

/**
 * What a toast must never touch at the club: the dock (its tabs, money, PLAY WEEK and ▾, the ▾ menu), CLUB's tiles,
 * the ✉ and ⚙ buttons (#1378: the grounds have no chips now), a sheet's header row or a dialog's ✕. The lane sits just above the
 * dock (Broadcast Quiet), so it may lie over the foot of an open sheet's list.
 */
const CLUB_AVOID = ['.nrl-dock', '.nrl-hud-menu:not([hidden])', '.nrl-nav-sheet:not([hidden])', '.nrl-gear', '.nrl-screen-x', '.nrl-screen-head', '.nrl-news-head'];
/** Match UI the toast lane needs to leave clear. */
const MATCH_AVOID = ['.nrl-mo-scoreboard', '.nrl-mo-statsheet', '.nrl-mo-tackle', '.nrl-mo-bar [data-coach]', '.nrl-mo-playback', '.nrl-mo-calls', '.nrl-mo-replay'];
/** The burst the check fires: a problem, a routine stop, good news, a confirmation. */
const TOAST_BURST = [
  { text: 'Kai Smith injured — out 3w', kind: 'danger' },
  { text: 'Stopped after 1 week: Decision needed: Homesick youngster.', kind: 'info' },
  { text: 'Signed Jack Taufa', kind: 'success' },
  { text: 'Advanced 4 weeks.', kind: 'info' },
];
/** Every toast is ink; its left bar is its kind (SuperCOOKED §4: info muted, success green, danger red; src/ui/dom.ts). */
const TOAST_FILL = 'rgba(5, 7, 13, 0.97)';
const TOAST_BAR = { 'nrl-toast-danger': 'rgb(255, 59, 31)', 'nrl-toast-info': 'rgb(143, 152, 171)', 'nrl-toast-success': 'rgb(20, 195, 142)' };

export async function runScreens(browser, { w: W, h: H, safe }) {
  const tag = `${W}x${H}${safe.l || safe.r || safe.b || safe.t ? '-safe' : ''}`;
  const OUT = join(OUT_ROOT, 'webkit', `screens-${tag}`);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const report = { size: tag, safe, steps: [], errors: [] };
  const ctx = await browser.newContext({
    viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
  });
  await ctx.addInitScript(closeWeekSummary);
  await ctx.addInitScript(recruitListView); // reads and signs from the Recruit List rows
  // title-setup measures the Developer settings button, so it is shown as after the logo taps.
  await ctx.addInitScript(unlockDevSettings);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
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
    log(`${rec.ok ? 'ok ' : 'FAIL'} screens ${tag} ${rec.file}${rec.notes.length ? ` — ${rec.notes.join('; ')}` : ''}`);
  };
  const tap = (sel) => page.locator(sel).first().tap();
  const check = async (rec, spec, openId) => {
    await page.waitForTimeout(250);
    const s = await screenProblems(page, spec, safe);
    if (Array.isArray(s)) return s;
    const c = await chromeReport(page, openId);
    rec.notes.push(s.content, c.note);
    return [...s.problems, ...c.problems];
  };
  const closeAll = () => page.evaluate(() => {
    for (const b of document.querySelectorAll('.nrl-modal-backdrop:not(.nrl-screen-backdrop)')) b.remove();
  }).then(() => page.keyboard.press('Escape'));

  const setInsets = (insets = safe) => page.evaluate((s) => {
    const st = document.documentElement.style;
    st.setProperty('--nrl-safe-l', `${s.l}px`); st.setProperty('--nrl-safe-t', `${s.t}px`);
    st.setProperty('--nrl-safe-r', `${s.r}px`); st.setProperty('--nrl-safe-b', `${s.b}px`);
  }, insets);
  // Club names and swatches must be reachable on the Club step, with starting
  // options clear of the notch on the Start step.
  await step('title-setup', async () => {
    await page.goto(BASE);
    await page.waitForSelector('[data-nrl-clubname]');
    await setInsets();
    await page.waitForTimeout(250);
    const problems = await controlsProblems(page, ['[data-nrl-clubname]', '[data-nrl-next]', '[data-nrl-back]', '[data-nrl-settings]'], safe);
    await tap('[data-nrl-settings]');
    const developerSettings = page.locator('.nrl-settings-modal .nrl-labs-open');
    await developerSettings.tap({ trial: true });
    problems.push(...await controlsProblems(page, ['.nrl-labs-open'], safe));
    await developerSettings.tap();
    await page.waitForSelector('.nrl-labs-panel');
    await tap('.nrl-dialog-region .nrl-screen-x');
    await page.waitForSelector('.nrl-dialog-region', { state: 'detached' });
    await page.waitForSelector('[data-nrl-clubname]');
    await setupStep(page, 1);
    problems.push(...await controlsProblems(page, ['[data-nrl-next]', '[data-nrl-back]'], safe));
    for (const control of await page.locator('.nrl-title-details input, .nrl-title-swatch').all()) {
      await control.evaluate(e => { e.setAttribute('data-nrl-reach-probe', ''); e.scrollIntoView({ block: 'center', inline: 'nearest' }); });
      problems.push(...await controlsProblems(page, ['[data-nrl-reach-probe]'], safe));
      await control.evaluate(e => e.removeAttribute('data-nrl-reach-probe'));
    }
    await page.evaluate(() => { document.querySelector('.nrl-title-details').scrollTop = 0; });
    await setupStep(page, 2);
    await page.locator('[data-nrl-open-all]').check();
    problems.push(...await controlsProblems(page, ['.nrl-title-pick', '[data-nrl-start]'], safe));
    return problems;
  });
  await step('hub', async (rec) => {
    await setupStep(page, 1);
    await page.fill('[data-nrl-clubname]', 'Landscape FC');
    await setupStep(page, 2);
    await tap('[data-nrl-start]');
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.waitForSelector('.nrl-tutorial-skip');
    await tap('.nrl-tutorial-skip');
    await page.waitForSelector('.nrl-tutorial', { state: 'detached' });
    const c = await chromeReport(page, null);
    rec.notes.push(c.note);
    return c.problems;
  });
  // The toast lane (#339): the install hint goes through it, clear of the screen's header;
  // a burst shows one toast at a time with a counter, each in its colour, a tap takes the
  // next, and none touches the nav, the bar's buttons or the open screen and its ✕.
  await step('toast-lane', async (rec) => {
    const out = [];
    await page.waitForSelector('.nrl-toast', { timeout: 5000 }).catch(() => {});
    await openNav(page, 'news');
    await page.waitForSelector('.nrl-screen-region .nrl-modal');
    await page.waitForTimeout(250);
    const hint = await toastReport(page, CLUB_AVOID, safe);
    if (!/Add to Home Screen/.test(hint.text)) out.push(`the install hint is not in the lane (it shows "${hint.text}")`);
    else if (hint.lane !== 'dock') out.push(`the install hint is in the ${hint.lane} lane, not the dock's`);
    out.push(...hint.problems.map((p) => `install hint: ${p}`));
    // Clear whatever is queued, then the burst.
    for (let i = 0; i < 10 && (await page.locator('.nrl-toast').count()); i++) await page.locator('.nrl-toast').first().tap();
    await page.evaluate((burst) => { for (const n of burst) window.__nrlNotify(n); }, TOAST_BURST);
    await page.waitForTimeout(250);
    const seen = [];
    for (let i = 0; i < TOAST_BURST.length; i++) {
      const want = TOAST_BURST[i];
      const r = await toastReport(page, CLUB_AVOID, safe);
      seen.push(`${r.kind.replace('nrl-toast-', '')}${r.more ? ` ${r.more}` : ''}`);
      if (i === 0) await page.screenshot({ path: join(OUT, 'toast-burst.png') });
      out.push(...r.problems);
      if (r.text !== want.text) out.push(`toast ${i + 1} reads "${r.text}", want "${want.text}"`);
      if (r.kind !== `nrl-toast-${want.kind}`) out.push(`toast ${i + 1} ("${want.text}") is ${r.kind || 'unclassed'}, want nrl-toast-${want.kind}`);
      if (r.bg !== TOAST_FILL) out.push(`toast ${i + 1} is ${r.bg}, want ${TOAST_FILL}`);
      if (r.bar !== TOAST_BAR[`nrl-toast-${want.kind}`]) out.push(`toast ${i + 1}'s bar is ${r.bar}, want ${TOAST_BAR[`nrl-toast-${want.kind}`]} for ${want.kind}`);
      const more = TOAST_BURST.length - 1 - i;
      if (r.more !== (more ? `+${more}` : '')) out.push(`toast ${i + 1}'s counter reads "${r.more}", want "${more ? `+${more}` : ''}"`);
      if (r.lane !== 'dock') out.push(`toast ${i + 1} is in the ${r.lane} lane, not the dock's`);
      if (i < TOAST_BURST.length - 1) {
        await page.locator('.nrl-toast').first().tap();
        await page.waitForTimeout(200);
      }
    }
    // The last one goes by itself.
    const gone = await page.waitForFunction(() => !document.querySelector('.nrl-toast'), null, { timeout: 8000 }).then(() => true).catch(() => false);
    if (!gone) out.push('the last toast did not go by itself');
    if (await page.evaluate(() => !document.querySelector('.nrl-toast-lane')?.hidden)) out.push('the empty lane is still shown');
    rec.notes.push(`shown in turn: ${seen.join(', ')}`);
    await toGrounds(page);
    return out;
  });
  // Toasts keep off the rows (Wave 3, #339): with a toast up over Build, News and Squad, the
  // list under it keeps room at its foot, so its last row scrolls whole into view above the
  // toast; the toast covers no ✕, primary action or dock control; and the room goes with it.
  await step('toast-reserve', async (rec) => {
    const out = [];
    for (const id of ['build', 'news', 'squad']) {
      const spec = NAV_SCREENS.find((s) => s.id === id);
      await openNav(page, id);
      await page.waitForSelector(spec.box);
      if (await page.locator('.nrl-hint-x').count()) await page.locator('.nrl-hint-x').tap();
      for (let i = 0; i < 10 && (await page.locator('.nrl-toast').count()); i++) await page.locator('.nrl-toast').first().tap();
      await page.evaluate(() => window.__nrlNotify({ text: 'Signed Jack Taufa from the player pool, on a two-year deal', kind: 'success', ms: 60000 }));
      await page.waitForTimeout(500);
      const r = await page.evaluate(([spec]) => {
        const problems = [];
        const t = document.querySelector('.nrl-toast')?.getBoundingClientRect();
        if (!t || t.height < 1) return { problems: ['no toast on show'], note: '' };
        // What must take a tap with the toast up: the sheet's ✕ (if any), its primary actions, the dock.
        const must = [...document.querySelectorAll('.nrl-screen-region .nrl-screen-x, .nrl-dock button')];
        for (const sel of spec.primary ?? []) must.push(...document.querySelectorAll(`${spec.box} ${sel}`));
        for (const e of must) {
          const er = e.getBoundingClientRect();
          if (er.width < 1 || er.height < 1) continue;
          const hit = document.elementFromPoint((er.left + er.right) / 2, (er.top + er.bottom) / 2);
          if (!hit || !e.contains(hit)) problems.push(`${(e.textContent.trim() || e.getAttribute('aria-label') || e.tagName).slice(0, 14)} covered (a tap hits ${hit?.className || hit?.tagName})`);
        }
        // The last row, its list scrolled to the end: whole, and above the toast.
        const rows = [...document.querySelectorAll(`${spec.box} :is(${spec.rows})`)].filter((e) => e.getBoundingClientRect().height > 0);
        const last = rows.at(-1);
        if (!last) return { problems: [...problems, 'no rows'], note: '' };
        let list = last.parentElement;
        while (list && !/(auto|scroll)/.test(getComputedStyle(list).overflowY)) list = list.parentElement;
        if (list) list.scrollTop = list.scrollHeight;
        const lr = last.getBoundingClientRect();
        if (lr.bottom > t.top + 0.5) problems.push(`the last row ends at ${Math.round(lr.bottom)}, under the toast (from ${Math.round(t.top)})`);
        if (list && lr.bottom > list.getBoundingClientRect().bottom + 1) problems.push('the last row does not scroll whole into view');
        const room = list ? getComputedStyle(list, '::after').height : '';
        return { problems, note: `${list?.className.split(' ')[0] ?? 'no list'} keeps ${room}` };
      }, [spec]);
      out.push(...r.problems.map((p) => `${id}: ${p}`));
      rec.notes.push(`${id}: ${r.note}`);
      await page.screenshot({ path: join(OUT, `toast-reserve-${id}.png`) });
      await page.locator('.nrl-toast').first().tap();
      await page.waitForTimeout(300);
      const left = await page.evaluate(() => document.querySelectorAll('.nrl-toast-reserve').length);
      if (left) out.push(`${id}: ${left} list(s) still keep room after the toast went`);
    }
    await toGrounds(page);
    return out;
  });
  // #1510: at normal text size, both deal explanations leave one switch's height at a time.
  if (W === 844 && H === 390) await step('deal-behind-toast', async (rec) => {
    await openNav(page, 'squad');
    const fixture = await page.evaluate(() => {
      const s = window.__nrlState();
      const { kicker, captain } = s.lineup;
      const id = s.lineup.starters.find((id) => id && id !== kicker && id !== captain
        && s.squad.some((p) => p.id === id && p.deal));
      const player = s.squad.find((p) => p.id === id);
      const endSeason = player?.deal?.endSeason;
      if (player) player.deal.endSeason = s.season + 1;
      const money = s.money;
      s.money = 0; // The long deal blocks Renew and the budget blocks Release.
      return { id, money, kicker, captain, endSeason };
    });
    const notice = { kind: 'info', text: 'Mick put The Moon Boot in the kit bag. The wearer can run stat drills while he is injured.' };
    const toast = page.locator('.nrl-toast', { hasText: notice.text });
    const panel = page.locator('.nrl-player-modal .nrl-player-panel');
    const goalKicker = page.locator('[data-player-role="kicker"]');
    try {
      if (!fixture.id) return ['no non-kicker, non-captain starter with a deal'];
      await page.evaluate((n) => window.__nrlNotify(n), notice);
      await page.locator('.nrl-squad-list.nrl-toast-reserve').waitFor();
      await tap(`.nrl-squad-list [data-player-open="${fixture.id}"] .nrl-row-name`);
      await tap('[data-player-tab="deal"]');
      await page.evaluate(() => document.fonts.ready);
      const problems = [];
      if (await page.locator('.nrl-player-deal-foot .nrl-player-why .nrl-attn').count() !== 2) problems.push('expected two unavailable action explanations');
      const { lines, covered } = await toast.evaluate((t) => {
        const r = t.getBoundingClientRect();
        const text = t.querySelector('.nrl-toast-text');
        return { lines: Math.round(text.getBoundingClientRect().height / parseFloat(getComputedStyle(text).lineHeight)),
          covered: !t.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
      });
      if (lines !== 2 || !covered) problems.push(`expected a covered two-line notice (lines: ${lines}, covered: ${covered})`);
      const height = await panel.evaluate((p) => p.clientHeight);
      rec.notes.push(`Deal scroller: ${height}px`);
      if (height < await goalKicker.evaluate((b) => b.offsetHeight)) problems.push('the Deal scroller cannot hold a whole switch');
      if (await page.locator('.nrl-toast-reserve').count()) problems.push('a list kept space while the notice was covered');
      await goalKicker.tap();
      await tap('[data-player-role="captain"]');
      if (!(await page.evaluate((id) => {
        const { kicker, captain } = window.__nrlState().lineup;
        return kicker === id && captain === id;
      }, fixture.id))) problems.push('the starter was not assigned both roles');
      const contract = page.locator('.nrl-player-contract-ends');
      await contract.scrollIntoViewIfNeeded();
      if (!(await contract.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return /^Ends season \d+$/.test(e.textContent) && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }))) problems.push('the contract end is clipped');
      await tap('.nrl-player-modal [data-back]');
      await page.locator('.nrl-squad-list.nrl-toast-reserve').waitFor();
      await toast.tap();
      return problems;
    } finally {
      await page.evaluate(({ id, money, kicker, captain, endSeason }) => {
        const s = window.__nrlState();
        const player = s.squad.find((p) => p.id === id);
        if (player?.deal) player.deal.endSeason = endSeason;
        s.money = money;
        Object.assign(s.lineup, { kicker, captain });
        // Role changes save immediately. Save the restored fixture at the page checkpoint.
        window.dispatchEvent(new Event('pagehide'));
      }, fixture);
      if (await page.locator('.nrl-player-modal [data-back]').count()) await tap('.nrl-player-modal [data-back]');
      if (await toast.count()) await toast.tap();
      await toGrounds(page);
    }
  });
  // CLUB's tile sheet (the Office before #1377): every tile whole, tappable, 44px tall, 12px labels, clear of the unsafe bands.
  await step('nav-more', async (rec) => {
    await tap('.nrl-nav [data-nav-more]');
    await page.waitForSelector('.nrl-nav-sheet:not([hidden])');
    // Measure the sheet settled: on a slow machine it can still be sliding in (nrl-sheet-up) after any fixed wait.
    await page.evaluate(() => Promise.all(document.querySelector('.nrl-nav-sheet').getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    const out = await page.evaluate((safe) => {
      const W = innerWidth, H = innerHeight;
      const problems = [];
      if (document.querySelector('.nrl-nav [data-nav-more]')?.getAttribute('aria-expanded') !== 'true') problems.push('CLUB is not aria-expanded');
      const items = [...document.querySelectorAll('.nrl-nav-sheet .nrl-btn:not([hidden])')];
      for (const b of items) {
        const r = b.getBoundingClientRect();
        const t = (b.querySelector('.nrl-office-name') ?? b).textContent.trim();
        if (r.left < safe.l - 1 || r.right > W - safe.r + 1 || r.top < safe.t - 1 || r.bottom > H - safe.b + 1) problems.push(`${t} off screen or in the unsafe band`);
        if (r.height < 44) problems.push(`${t} ${Math.round(r.height)}px tall`);
        if (parseFloat(getComputedStyle(b.querySelector('.nrl-office-name') ?? b).fontSize) < 12) problems.push(`${t} label under 12px`);
        const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        if (!hit || !b.contains(hit)) problems.push(`${t} covered`);
      }
      return { problems, note: `${items.length} tiles: ${items.map((b) => (b.querySelector('.nrl-office-name') ?? b).textContent.trim()).join(', ')}` };
    }, safe);
    rec.notes.push(out.note);
    return out.problems;
  });
  await page.keyboard.press('Escape');
  await step('squad-back', async () => {
    await page.waitForFunction(() => location.hash !== '#nrl-back');
    const url = page.url();
    await openNav(page, 'squad');
    const length = await page.evaluate(() => history.length);
    await openNav(page, 'club');
    await openNav(page, 'squad');
    await page.evaluate(() => history.back());
    await page.waitForSelector('.nrl-screen-region', { state: 'detached' });
    // The grounds (#1377: no home tab): the dock is up and no tab is lit.
    if (page.url() !== url || !(await page.locator('.nrl-nav').count()) || await page.locator(LIT_TAB).count()) {
      return ['Back left the game instead of returning to the grounds'];
    }
    if (await page.evaluate(() => history.length) !== length) return ['Reopening Squad grew history'];
  });
  for (const spec of NAV_SCREENS) {
    await step(`screen-${spec.id}`, async (rec) => {
      await openNav(page, spec.id);
      await page.waitForSelector(spec.box);
      // #370: a first visit's hint line is checked in the tutorial walk; the screen is measured without it.
      if (await page.locator('.nrl-hint-x').count()) {
        await page.locator('.nrl-hint-x').tap();
        rec.notes.push('first-visit hint dismissed');
      }
      await page.locator(spec.rows).first().scrollIntoViewIfNeeded().catch(() => {});
      // The ⚙ menu's screens (the Guide) belong to no tab (#1377): none is marked.
      const problems = await check(rec, spec, spec.gear ? null : spec.id);
      if (spec.more) {
        // The shortest layouts scroll the whole ladder column. When there is a little more
        // height, only the table scrolls and the heading and footer stay put.
        const sel = spec.id === 'ladder' && await page.locator(spec.more).evaluate((el) => getComputedStyle(el).overflowY !== 'auto')
          ? `${spec.more} .nrl-ladder-scroll` : spec.more;
        problems.push(...await scrollCueProblems(page, sel));
      }
      return problems;
    });
  }
  // #605: a sheet that takes another's place has no entrance (the rise starts from nothing, so
  // the grounds flashed through between the two): a dock tab, Squad's segments, a CLUB tile,
  // Finance's VIEW ▸ and its ◂ back. One opened on the bare grounds rises, and again after a close.
  await step('sheet-swap', async (rec) => {
    const grounds = async () => {
      await toGrounds(page);
      await page.waitForSelector('.nrl-screen-region', { state: 'detached' });
      await page.waitForTimeout(250);
    };
    /** Tap `sel` and read the sheet in the same turn, before a frame is drawn: its key, and whether it rises. */
    const open = (sel) => page.evaluate((sel) => {
      document.querySelector(sel)?.click();
      const s = document.querySelector('.nrl-screen-region');
      return s ? { key: s.getAttribute('data-screen-key'), rises: getComputedStyle(s).animationName !== 'none' } : null;
    }, sel);
    const dockTab = (id) => `.nrl-nav > .nrl-btn[data-screen="${id}"]`;
    const out = [];
    const want = async (what, sel, key, rises) => {
      const got = await open(sel);
      await page.waitForTimeout(250);
      if (got?.key !== key) out.push(`${what}: ${got?.key ?? 'no'} sheet, not ${key}`);
      else if (got.rises !== rises) out.push(`${what}: the sheet ${got.rises ? 'rises in from nothing' : 'has no entrance'}`);
      else rec.notes.push(`${what} ${rises ? 'rises' : 'swaps'}`);
    };
    await openNav(page, 'squad');
    await tap('[data-squad-view="cards"]');
    await grounds();
    await want('grounds → SQUAD', dockTab('squad'), 'squad', true);
    await want('SQUAD → SEASON', dockTab('events'), 'events', false);
    await want('SEASON → SQUAD', dockTab('squad'), 'squad', false);
    await want('Cards → List', '[data-squad-view="list"]', 'squad', false);
    // #1377: Squad has no Pitch; the pitch is MATCHDAY's, a dock tab away.
    await want('List → Recruit', '.nrl-sq-tabs [data-seg="recruit"]', 'recruit', false);
    await want('Recruit → MATCHDAY', dockTab('lineup'), 'lineup', false);
    await tap('.nrl-nav [data-nav-more]');
    await page.waitForSelector('.nrl-nav-sheet:not([hidden])');
    await page.waitForTimeout(250);
    await want('CLUB → Finance', '.nrl-nav-sheet [data-screen="finance"]', 'finance', false);
    await want('Finance → Contracts', '[data-finance-contracts]', 'contracts', false);
    await want('Contracts ◂ Finance', '.nrl-screen-region [data-back]', 'finance', false);
    await grounds();
    await want('grounds → SEASON', dockTab('events'), 'events', true);
    await grounds();
    return out;
  });
  // #467: every new readout at both requested text sizes. Images stay in CI artifacts.
  const textSize = (size) => page.evaluate((size) => {
    if (size === 'normal') document.documentElement.removeAttribute('data-text-size');
    else document.documentElement.setAttribute('data-text-size', size);
    document.documentElement.style.setProperty('--nrl-text-scale', size === 'large' ? '1.15' : '1');
  }, size);
  const readoutProblems = async () => {
    // The half-time card already holds playback. Finish its entrance and text
    // reflow before measuring it, including after changing size or the summary.
    const plan = page.locator('.nrl-mo-plan');
    if (await plan.count()) {
      await plan.evaluate(async card => {
        await document.fonts.ready;
        await Promise.all(card.getAnimations({ subtree: true })
          .filter(a => a.effect?.getComputedTiming().endTime < Infinity)
          .map(a => a.finished.catch(() => {})));
      });
    }
    const out = [];
    const { width, height } = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    const readouts = page.locator('.nrl-mo-plan-go, [data-fit] > span, [data-matchup], [data-counters], [data-usual-fit], [data-working], [data-preview-line]');
    for (const item of await readouts.all()) {
      // WebKit DOM rects can use different units across a CSS zoom boundary.
      const r = await item.boundingBox();
      if (!r || r.width < 1) continue;
      const label = await item.textContent();
      if (r.x < 0 || r.x + r.width > width + 1 || r.y < 0 || r.y + r.height > height + 1) out.push(`off screen: ${label}`);
      const clips = await item.evaluateHandle(e => {
        const parents = [];
        for (let a = e.parentElement; a; a = a.parentElement) {
          if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(a).overflowY)) parents.push(a);
        }
        return parents;
      });
      for (const parent of (await clips.getProperties()).values()) {
        const ar = await parent.asElement().boundingBox();
        if (ar && (r.y < ar.y - 1 || r.y + r.height > ar.y + ar.height + 1)) out.push(`ancestor clips: ${label}`);
        await parent.dispose();
      }
      await clips.dispose();
      if (await item.evaluate(e => e.scrollWidth > e.clientWidth + 1)) out.push(`clipped: ${label}`);
    }
    return out;
  };
  for (const size of ['normal', 'large']) {
    await textSize(size);
    await step(`fit-lineup-${size}`, async () => {
      await openNav(page, 'plan'); // MATCHDAY ▸ Game plan (#1377)
      await page.waitForSelector('[data-plan-screen]');
      const out = await readoutProblems();
      if (await page.locator('[data-plan-screen] [data-fit]').count() !== 8) out.push('missing fit buttons');
      return out;
    });
    await toGrounds(page); // no Done (#1377): a pick is kept as it is tapped
    await step(`matchup-fixtures-${size}`, async () => {
      await openNav(page, 'fixtures');
      await tap('[data-next-row]');
      await page.waitForSelector('[data-next-match]');
      const text = await page.locator('[data-next-match]').innerText();
      return /Matchup/i.test(text) && /Counters/i.test(text) ? await readoutProblems() : ['missing matchup or counters'];
    });
    await step(`matchup-rival-${size}`, async () => {
      await tap('[data-next-opponent] button');
      await page.waitForSelector('[data-matchup]');
      return readoutProblems();
    });
    await closeAll();
  }
  await textSize('normal');

  // Popups: the player page, the kit designer, a rival's squad, a decision card.
  await step('popup-player', async (rec) => {
    await openNav(page, 'squad');
    const thumbnail = await page.locator('.nrl-screen-region [data-player-open] .nrl-squad-face').first().getAttribute('src');
    await tap('.nrl-screen-region [data-player-open] .nrl-row-name');
    await page.waitForSelector('[data-player-page]');
    // No ✕ (Broadcast Quiet): ◂ SQUAD is its one way out.
    // SuperCOOKED 35–37: Stats first; the deals on the Deal tab.
    const out = await check(rec, { box: '.nrl-player-modal', rows: '.nrl-player-stats .nrl-statrow', card: '.nrl-player-stats', exit: '.nrl-player-modal [data-back]',
      primary: ['[data-player-tab="traits"]', '[data-player-tab="deal"]', '[data-player-tab="record"]'] }, null) ?? [];
    out.push(...await page.locator('.nrl-player-portrait').evaluate(async (img, thumbnail) => {
      await img.decode();
      const problems = [];
      if (img.getAttribute('src') !== thumbnail) problems.push('Squad and player page use different portraits');
      if (img.getBoundingClientRect().width <= 40) problems.push('player page portrait is missing or too small');
      return problems;
    }, thumbnail));
    await tap('[data-player-tab="deal"]');
    return [...out, ...await reachProblems(page, '.nrl-player-modal', ['[data-player-action="renew"]', '[data-player-action="release"]'])];
  });
  // #538: the temporary Potential line also fits a phone on its side, without a redesign.
  await step('popup-player-potential-667x375', async () => {
    await page.setViewportSize({ width: 667, height: 375 });
    // This probe switches to the narrow, non-notched phone used by the 667px suite.
    await setInsets({ l: 0, r: 0, t: 0, b: 0 });
    await page.waitForTimeout(250);
    await tap('[data-player-tab="record"]'); // Potential is on the Record tab (Leon, 18 Nov)
    return page.evaluate(() => {
      const line = document.querySelector('[data-potential]');
      if (!line || !/^Potential: ★*(?:½)?$/.test(line.textContent)) return ['missing plain Potential star line'];
      line.scrollIntoView({ block: 'nearest' });
      const r = line.getBoundingClientRect();
      const col = document.querySelector('.nrl-player-panel').getBoundingClientRect();
      const out = [];
      if (r.left < 0 || r.right > innerWidth || r.height < 10 || r.top < 0 || r.bottom > innerHeight
        || r.top < col.top - 1 || r.bottom > col.bottom + 1 || line.scrollWidth > line.clientWidth + 1) out.push('Potential line clipped at 667x375');
      if (document.querySelector('.nrl-player-curve') || document.body.textContent.includes('Projected peak:')) out.push('old projection remains');
      return out;
    });
  });
  await page.setViewportSize({ width: W, height: H });
  await setInsets();
  await page.waitForTimeout(250);
  // The kit designer: CLUB's Kit & colours tile (it was a button on Squad).
  await step('popup-kit', async (rec) => {
    await page.locator('.nrl-player-modal [data-back]').tap().catch(() => {});
    await openNav(page, 'kit');
    await page.waitForSelector('.nrl-kit-modal');
    return check(rec, { box: '.nrl-kit-modal', rows: '.nrl-kit-preview', card: '.nrl-kit-preview', exit: LIT_TAB, primary: ['.nrl-kit-save'] }, null);
  });
  await step('popup-rival-squad', async (rec) => {
    await openNav(page, 'ladder');
    await page.locator('.nrl-ladder-table .nrl-ladder-club').first().scrollIntoViewIfNeeded();
    await tap('.nrl-ladder-table .nrl-ladder-club');
    await page.waitForSelector('.nrl-rival-modal');
    return check(rec, { box: '.nrl-rival-modal', rows: '.nrl-rival-row, .nrl-pitch-cards .nrl-pcard', card: '.nrl-pitch-cards .nrl-pcard' }, null);
  });
  // Settings (#349 E1): in the ⚙ menu (#1377), every switch whole; Import asks on its own row first.
  await step('popup-settings', async (rec) => {
    await closeAll();
    await openNav(page, 'settings');
    await page.waitForSelector('.nrl-settings-modal');
    const out = await check(rec, { box: '.nrl-settings-modal', rows: '.nrl-audio-row', primary: ['.nrl-rivals-toggle .nrl-switch', '.nrl-settings-import .nrl-btn'] }, null);
    await tap('.nrl-settings-import .nrl-btn');
    await page.waitForSelector('.nrl-settings-ask');
    const cancel = '.nrl-settings-import .nrl-btn:not(.nrl-settings-import-go)';
    out.push(...(await check(rec, { box: '.nrl-settings-modal', rows: '.nrl-audio-row', primary: ['.nrl-settings-import-go', cancel] }, null))
      .map((p) => `import asking: ${p}`));
    await page.screenshot({ path: join(OUT, 'settings-import-ask.png') });
    await tap(cancel);
    if (await page.locator('.nrl-settings-ask').count()) out.push('Cancel left the import question up');
    await page.locator('.nrl-settings-modal .nrl-screen-x').tap();
    return out;
  });
  // #345, #1378: a waiting card is Needs you, on top of the ✉ inbox (News), which keeps its
  // feed; the ✉ is a red pill "✉ 1 TO ANSWER"; Review opens the card.
  await step('news-decision-banner', async (rec) => {
    await closeAll();
    if (!(await page.evaluate(() => window.__nrlShowCard?.('baliTrip')))) throw new Error('card hook failed');
    const out = [];
    const pill = page.locator('[data-nav-inbox]');
    const pillText = (await pill.textContent())?.trim();
    if (pillText !== '✉ 1 TO ANSWER') out.push(`the inbox reads "${pillText}", want "✉ 1 TO ANSWER"`);
    if (!(await pill.getAttribute('data-inbox-pending') !== null)) out.push('the inbox is not the red pill with a decision waiting');
    await openNav(page, 'news');
    await page.waitForSelector('[data-news-needs] [data-decisions-open]');
    // At 956×330 the Needs you row leaves room for three whole news rows (a fourth part shows).
    out.push(...await check(rec, { box: '.nrl-screen-region .nrl-modal', rows: '.nrl-news-item, .nrl-news-empty', shortRows: 3, exit: LIT_INBOX, primary: ['[data-decisions-open]'] }, 'news'));
    if (await page.locator('.nrl-news .nrl-event-card').count()) out.push('the decision card is in the News feed');
    return out;
  });
  await step('popup-decision-card', async (rec) => {
    await tap('[data-decisions-open]');
    await page.waitForSelector('.nrl-decisions-modal .nrl-event-card');
    return check(rec, { box: '.nrl-decisions-modal', rows: '.nrl-event-choice', card: '.nrl-event-card',
      primary: ['[data-event-choice="0"]', '[data-event-choice="1"]'] }, null);
  });
  // #338, #1378: with a card this week would default, PLAY WEEK turns red, reads ANSWER 1 FIRST
  // over the card's title, and one tap opens the card itself; it takes no default unasked.
  await step('advance-asks', async (rec) => {
    await tap('.nrl-decisions-modal .nrl-screen-x');
    await toGrounds(page);
    const before = await page.evaluate(() => { const s = window.__nrlState(); return { week: s.week, pending: s.eventDeck.pending.map((p) => p.id) }; });
    if (!before.pending.length) throw new Error('no card waiting to ask about');
    const out = [];
    const advance = page.locator('.nrl-dock [data-hud="advance"]');
    if ((await advance.getAttribute('data-answer-first')) === null) out.push('PLAY WEEK is not red with a card due this week');
    const label = (await advance.locator('.nrl-dock-advance-label').textContent().catch(() => ''))?.trim();
    if (label !== 'ANSWER 1 FIRST ▸') out.push(`PLAY WEEK reads "${label}", want "ANSWER 1 FIRST ▸"`);
    const sub = page.locator('[data-hud="next"]');
    if (!(await sub.isVisible())) out.push('PLAY WEEK has no sub-line naming the card');
    else rec.notes.push(`sub-line "${(await sub.textContent()).trim()}"`);
    await page.screenshot({ path: join(OUT, 'advance-answer-first.png') });
    await advance.tap();
    await page.waitForSelector('[data-decisions] .nrl-event-card');
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => { const s = window.__nrlState(); return { week: s.week, pending: s.eventDeck.pending.map((p) => p.id) }; });
    if (after.week !== before.week) out.push(`the week moved on (W${before.week} → W${after.week}) before the card was answered`);
    if (after.pending.join() !== before.pending.join()) out.push(`a default was taken without asking (${before.pending} → ${after.pending})`);
    if (await page.locator('.nrl-mo-controls').count()) out.push('the match started without asking');
    if (await page.locator('[data-advance-ask]').count()) out.push('the "A decision is waiting" ask came between PLAY WEEK and the card');
    const proceed = (await page.locator('[data-decisions] [data-ask-proceed]').textContent().catch(() => ''))?.trim();
    if (proceed !== 'Take the default and advance') out.push(`the card's way on reads "${proceed}"`);
    out.push(...await check(rec, { box: '.nrl-decisions-modal', rows: '.nrl-event-choice', card: '.nrl-event-card', primary: ['[data-event-choice="0"]', '[data-ask-proceed]'] }, null));
    return out;
  });
  // Answer now: the card, then Keep advancing (#350 N4) once it is answered.
  await step('advance-answer-keep', async (rec) => {
    await tap('[data-event-choice="1"]');
    await page.waitForSelector('[data-keep-advancing]');
    const out = await check(rec, { box: '.nrl-decisions-modal', rows: '[data-keep-advancing]', primary: ['[data-keep-advancing]'] }, null);
    const then = (await page.locator('[data-keep-advancing]').textContent())?.trim();
    if (then !== 'Play week ▸') out.push(`the answered card's way on reads "${then}", want "Play week ▸"`);
    const s = await page.evaluate(() => window.__nrlState().eventDeck.pending.length);
    if (s) out.push(`${s} card(s) still pending after answering`);
    return out;
  });
  // The ▾ menu's long runs confirm first (#350 H3); Cancel plays nothing.
  await step('advance-long-confirm', async (rec) => {
    await closeAll();
    await page.keyboard.press('Escape');
    const week = await page.evaluate(() => window.__nrlState().week);
    await tap('.nrl-hud-menu-toggle');
    await page.locator('.nrl-hud-menu-item', { hasText: 'To season end' }).tap();
    await page.waitForSelector('[data-advance-confirm]');
    // The confirm dialog (01): the title is the question, its line the rest.
    const q = `${(await page.locator('[data-advance-confirm] h2').textContent()).trim()} ${(await page.locator('[data-advance-confirm] .nrl-confirm-line').textContent()).trim()}`;
    rec.notes.push(`"${q}"`);
    const out = await check(rec, { box: '.nrl-confirm-modal', rows: '[data-confirm-advance]', primary: ['[data-confirm-advance]'], exit: '[data-confirm="no"]' }, null);
    if (!/^Play \d+ weeks\? It stops for decisions\.$/.test(q)) out.push(`the confirm asks "${q}"`);
    await page.locator('[data-advance-confirm] .nrl-btn', { hasText: 'Cancel' }).tap();
    await page.waitForTimeout(400);
    if (await page.evaluate(() => !!document.querySelector('.nrl-dock[data-advancing]'))) out.push('Cancel started the run');
    if ((await page.evaluate(() => window.__nrlState().week)) !== week) out.push('Cancel moved the week');
    return out;
  });
  // The match's cards (#341, #348): the half-time card, the pause sheet and the calls list
  // each hold the match with every action on screen and uncovered, and the Replay try
  // chip hides under them and comes back after.
  await step('match-cards', async (rec) => {
    await page.locator('.nrl-dock [data-hud="advance"]').tap();
    await page.waitForSelector('.nrl-mo-controls', { timeout: 30000 });
    const out = [];
    await page.waitForFunction(() => window.__nrlGame?.scene.getScene('Match')?.playback, null, { timeout: 30000 });
    const clock = () => page.locator('.nrl-mo-clock').textContent().then((t) => t?.trim());
    /** The clock moves on from `from` (the match is playing, not held). */
    const runs = (from) => page.waitForFunction((f) => {
      const t = document.querySelector('.nrl-mo-clock')?.textContent?.trim();
      return !!t && t !== f;
    }, from, { timeout: 15000 });
    await runs('00:00');
    /** Each selector whose centre does not take a tap, with why. */
    const blocked = (sels) => page.evaluate((list) => list.flatMap((sel) => {
      const b = document.querySelector(sel);
      if (!b) return [`${sel} missing`];
      const r = b.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) return [`${sel} ${Math.round(r.width)}×${Math.round(r.height)}`];
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return [`${sel} off screen`];
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return at === b || b.contains(at) ? [] : [`${sel} covered by ${at?.className || at?.tagName}`];
    }), sels);
    const replayShows = () => page.evaluate(() => {
      const b = document.querySelector('.nrl-mo-replay');
      return !!b && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0;
    });
    // A try's offer, then the half-time card over it (the scene's own calls, as the playback makes them).
    await page.evaluate(() => {
      const sc = window.__nrlGame.scene.getScene('Match');
      // Reach the real break through the playback runner, keeping its event recorder connected.
      const pb = sc.playback;
      pb.hold();
      for (let i = 0; i < 24000 && pb.breakKind !== 'half-time'; i++) pb.runner.step();
      pb.release();
      if (pb.breakKind !== 'half-time') throw new Error('did not reach half-time');
      sc.planCardHalf = pb.half; // mirror refreshPlan's once-per-half latch
      sc.overlay.offerReplay(() => {});
      sc.openPlanCard('Half-time', ['Landscape FC 4 – 0 Rivals', 'Legs 80% / 78%', 'Calls paid off – / –']);
    });
    if (!(await page.locator('.nrl-mo-plan').count())) return ['no plan card (no plan side in this match)'];
    for (const size of ['normal', 'large']) {
      await textSize(size);
      const problems = await readoutProblems();
      out.push(...problems);
      if (await page.locator('.nrl-mo-plan [data-fit]').count() !== 8 || !(await page.locator('[data-working], [data-preview-line]').count())) out.push('missing half-time fit or numbers');
      await page.screenshot({ path: join(OUT, `fit-half-time-${size}.png`) });
    }
    // Keep a deterministic long, real surname in the plan's narrow cell. This
    // probes layout only: it doesn't alter the match roster, stats or saved settings.
    if (W === 667) {
      // At Large, a second summary line and a wrapped attack name together
      // used to push all three defence names behind the footer (#1263).
      const line = page.locator('.nrl-mo-plan-line');
      const fit = page.locator('.nrl-mo-plan [data-tactic="grind"] .nrl-fit-reason');
      const summary = await line.textContent();
      const name = await fit.textContent();
      try {
        await line.evaluate(e => { e.innerText = 'You trail by 4 · 40% possession · legs 97% v 96%\ncalls 0/1'; });
        await fit.evaluate(e => { e.textContent = 'Quartermaine 40'; });
        out.push(...await readoutProblems(), ...await blocked(['.nrl-mo-plan-go']));
        await page.screenshot({ path: join(OUT, 'fit-half-time-wrapped.png') });
      } finally {
        await line.evaluate((e, text) => { e.textContent = text; }, summary);
        await fit.evaluate((e, text) => { e.textContent = text; }, name);
      }
      const fullReason = await fit.evaluate((reason) => {
        const root = document.documentElement;
        const label = reason.textContent;
        const size = root.dataset.textSize;
        const scale = root.style.getPropertyValue('--nrl-text-scale');
        try {
          root.dataset.textSize = 'larger';
          root.style.setProperty('--nrl-text-scale', '1.3');
          reason.textContent = 'Bombscombe 70';
          return reason.clientWidth > 0 && reason.scrollWidth <= reason.clientWidth + 1;
        } finally {
          reason.textContent = label;
          if (size === undefined) delete root.dataset.textSize;
          else root.dataset.textSize = size;
          root.style.setProperty('--nrl-text-scale', scale);
        }
      });
      if (!fullReason) out.push('long half-time fit reason clipped at Larger text');
    }
    await textSize('normal');
    const at = await clock();
    await page.waitForTimeout(6000);
    if (!(await page.locator('.nrl-mo-plan').count())) out.push('the half-time card closed by itself');
    if ((await clock()) !== at) out.push(`the clock ran under the half-time card (${at} → ${await clock()})`);
    if (await replayShows()) out.push('the Replay chip shows over the half-time card');
    out.push(...await blocked(['.nrl-mo-plan .nrl-mo-plan-go', '.nrl-mo-plan [data-tactic="expansive"]']));
    await page.screenshot({ path: join(OUT, 'half-time-card.png') });
    await page.locator('.nrl-mo-plan .nrl-mo-plan-go').tap();
    await page.waitForSelector('.nrl-mo-plan', { state: 'detached', timeout: 3000 });
    if (!(await replayShows())) out.push('the Replay chip did not come back after the card');
    else out.push(...await blocked(['.nrl-mo-replay']));
    if (!(await runs(at).then(() => true).catch(() => false))) out.push('the match did not go on after Continue');
    // The pause sheet: Resume, Skip to full time and Save & exit, the match held.
    await page.locator('.nrl-mo-controls [data-pause]').tap();
    await page.waitForSelector('.nrl-mo-sheet');
    const paused = await clock();
    await page.waitForTimeout(1500);
    if ((await clock()) !== paused) out.push(`the clock ran under the pause sheet (${paused} → ${await clock()})`);
    if (await replayShows()) out.push('the Replay chip shows over the pause sheet');
    out.push(...await blocked(['.nrl-mo-sheet .nrl-mo-sheet-actions .nrl-btn:first-child', '.nrl-mo-sheet [data-skip]', '.nrl-mo-sheet [data-save-exit]']));
    // The sheet's ✕ is 36×36 (3m) with a 44px hit area (an ::after 4px past its box): that area must reach 44 and take the tap.
    out.push(...await page.evaluate(() => {
      const x = document.querySelector('.nrl-mo-sheet .nrl-mo-sheet-x');
      if (!x) return ['.nrl-mo-sheet .nrl-mo-sheet-x missing'];
      const r = x.getBoundingClientRect();
      const after = getComputedStyle(x, '::after');
      const grow = after.position === 'absolute' ? Math.max(0, -parseFloat(after.left) || 0) : 0;
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const out = [];
      if (r.width + 2 * grow < 44 || r.height + 2 * grow < 44) out.push(`the pause sheet's ✕ hits only ${Math.round(r.width + 2 * grow)}×${Math.round(r.height + 2 * grow)}`);
      if (!(at === x || x.contains(at))) out.push(`the pause sheet's ✕ covered by ${at?.className || at?.tagName}`);
      return out;
    }));
    await page.screenshot({ path: join(OUT, 'pause-sheet.png') });
    await page.locator('.nrl-mo-sheet .nrl-btn', { hasText: 'Resume' }).tap();
    await page.waitForSelector('.nrl-mo-sheet', { state: 'detached', timeout: 3000 });
    if (!(await runs(paused).then(() => true).catch(() => false))) out.push('the match did not go on after Resume');
    // The calls (3o): the "?" list of every call is gone; COACH opens a tray of the calls
    // legal now, with a line on when the others unlock. The tray pauses the match until COACH closes it.
    if (await page.locator('.nrl-mo-bar [data-coach]').count()) {
      out.push(...await blocked(['.nrl-mo-bar [data-coach]']));
      // A try's offer is up as the tray opens (#348): the chip steps out from over the tray and waits.
      await page.evaluate(() => window.__nrlGame.scene.getScene('Match').overlay.offerReplay(() => {}));
      await page.locator('.nrl-mo-bar [data-coach]').tap();
      await page.waitForSelector('.nrl-mo-calls:not([hidden])', { timeout: 3000 });
      const traying = await clock();
      await page.waitForTimeout(1500);
      if ((await clock()) !== traying) out.push('the clock ran under the coach tray');
      // Measure the tray settled (#390): mid slide-in (nrl-sheet-up, 180ms) WebKit reports its 44px rows as 43.99998px.
      await page.evaluate(() => Promise.all(document.querySelector('.nrl-mo-calls').getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
      const tray = await page.evaluate(() => {
        const t = document.querySelector('.nrl-mo-calls');
        const r = t.getBoundingClientRect();
        const rows = [...t.querySelectorAll('[data-call]')];
        const problems = [];
        if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) problems.push('the coach tray is off screen');
        if (!t.querySelector('.nrl-mo-tray-title')?.textContent?.trim()) problems.push('the coach tray has no title');
        if (!rows.length && !t.querySelector('.nrl-mo-tray-none')) problems.push('the coach tray lists nothing, not even "nothing to call"');
        for (const b of rows) {
          const br = b.getBoundingClientRect();
          if (br.height < 44) problems.push(`call ${b.dataset.call} is ${Math.round(br.height)}px tall`);
          const at = document.elementFromPoint((br.left + br.right) / 2, (br.top + br.bottom) / 2);
          if (br.bottom > r.bottom + 1 && getComputedStyle(t).overflowY === 'visible') problems.push(`call ${b.dataset.call} is below the tray`);
          else if (br.bottom <= r.bottom + 1 && !(at && b.contains(at))) problems.push(`call ${b.dataset.call} covered by ${at?.className || at?.tagName}`);
        }
        return { problems, rows: rows.length };
      });
      out.push(...tray.problems);
      const overTray = await page.evaluate(() => {
        const c = document.querySelector('.nrl-mo-replay');
        const t = document.querySelector('.nrl-mo-calls').getBoundingClientRect();
        if (!c || getComputedStyle(c).display === 'none') return null;
        const r = c.getBoundingClientRect();
        return r.width > 0 && r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top ? 'over' : 'beside';
      });
      if (overTray === 'over') out.push('the Replay try chip sits over the coach tray');
      else if (overTray === 'beside') out.push('the Replay try chip shows while the coach tray is open');
      await page.screenshot({ path: join(OUT, 'coach-tray.png') });
      await page.locator('.nrl-mo-bar [data-coach]').tap();
      if (!(await page.locator('.nrl-mo-calls[hidden]').count())) out.push('COACH did not shut its tray');
      // The tray hands the chip back with the time it had.
      const back = await page.waitForFunction(() => {
        const c = document.querySelector('.nrl-mo-replay');
        return !!c && getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().height > 0;
      }, null, { timeout: 1500 }).then(() => true).catch(() => false);
      if (!back) out.push('the Replay try chip did not come back when the tray shut');
      if (!(await runs(traying).then(() => true).catch(() => false))) out.push('the match did not resume after closing COACH');
      rec.notes.push(`tray: ${tray.rows} call(s) on, clock held at ${traying}`);
    } else out.push('no COACH button in the bottom row');
    rec.notes.push(`card held at ${at}; sheet held at ${paused}`);
    return out;
  });
  // The match toast sits clear of the scoreboard and controls (#339). Club toasts
  // wait for the club, and the match lane gives way to the Replay try chip.
  await step('match-toast', async (rec) => {
    const out = [];
    // A try just scored puts up the Replay try chip, and the lane waits it out; let it go first.
    await page.waitForFunction(() => !document.querySelector('.nrl-mo-replay:not([hidden])'), null, { timeout: 20000 }).catch(() => {});
    await page.evaluate(() => {
      window.__nrlNotify({ text: 'Sponsor news for the club', kind: 'info' });
      window.__nrlNotify({ text: 'Kai Smith comes in for the injured Jack Taufa at fullback.', kind: 'info', match: true });
    });
    // A score banner holds the lane; wait for the row to be free.
    const up = await page.waitForFunction(() => {
      const t = document.querySelector('.nrl-toast');
      return !!t && getComputedStyle(t).display !== 'none' && t.getBoundingClientRect().height > 0;
    }, null, { timeout: 12000 }).then(() => true).catch(() => false);
    if (!up) return ['the match toast never showed'];
    const r = await toastReport(page, MATCH_AVOID, { l: 0, t: 0, r: 0, b: 0 }, false);
    await page.screenshot({ path: join(OUT, 'match-toast.png') });
    out.push(...r.problems);
    if (!/comes in for/.test(r.text)) out.push(`the toast in view is "${r.text}", not the match's`);
    if (r.more) out.push(`a club toast is queued in the match (counter "${r.more}")`);
    if (r.lane !== 'match') out.push(`the toast is in the ${r.lane} lane in a match`);
    rec.notes.push(`"${r.text.slice(0, 24)}…" in the ${r.lane} lane`);
    // The Replay try chip takes the row: the lane steps aside until it goes.
    await page.evaluate(() => window.__nrlGame.scene.getScene('Match').overlay.offerReplay(() => {}));
    await page.waitForTimeout(400);
    const both = await page.evaluate(() => ({
      chip: !!document.querySelector('.nrl-mo-replay:not([hidden])'),
      lane: !document.querySelector('.nrl-toast-lane')?.hidden,
    }));
    if (both.chip && both.lane) out.push('the toast shows beside the Replay try chip');
    return out;
  });
  // Full time (3s): a card with the result, Player of the Match and Back to Club, its one
  // exit beside REPORT. The report (#351 P0, P2; 3t) no longer opens by itself: REPORT
  // opens it, with the result and Player of the Match on screen, Back to Club its one exit,
  // and the plan changes folded into one line.
  await step('popup-fulltime-report', async (rec) => {
    await page.locator('.nrl-mo-controls [data-pause]').tap();
    await page.locator('.nrl-mo-sheet [data-skip]').tap();
    await page.waitForSelector('.nrl-mo-ft .nrl-ft-card', { timeout: 60000 });
    await page.waitForTimeout(250);
    const out = (await check(rec, { box: '.nrl-mo-ft .nrl-ft-card', rows: '.nrl-ft-score, .nrl-ft-potm', card: '.nrl-ft-head',
      exit: '.nrl-mo-ft [data-back-to-club]', primary: ['.nrl-mo-ft [data-report]'] }, null)).map((p) => `full time: ${p}`);
    if (!(await page.locator('.nrl-mo-ft .nrl-rp-tag').count())) out.push('full time: no WIN / LOSS / DRAW tag');
    await page.screenshot({ path: join(OUT, 'full-time-card.png') });
    // #1713: both club names read whole, at the 24-character limit too (one with no space to
    // break at), and the card still fits unscrolled. The names go back after.
    out.push(...await page.evaluate(() => {
      const clubs = [...document.querySelectorAll('.nrl-mo-ft .nrl-ft-club')];
      const card = document.querySelector('.nrl-mo-ft .nrl-ft-card');
      const was = clubs.map((c) => c.textContent);
      const problems = [];
      for (const names of [was, ['Wollongbar Wanderers RLF\u00a0★', 'Supercalifragilisticexpi']]) {
        clubs.forEach((c, i) => { c.textContent = names[i]; });
        for (const c of clubs) {
          if (c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1) problems.push(`full time: "${c.textContent}" is cut`);
          if (getComputedStyle(c).textOverflow === 'ellipsis') problems.push(`full time: "${c.textContent}" can end in an ellipsis`);
        }
        if (card.scrollHeight > card.clientHeight + 1) problems.push(`full time: the card scrolls with "${names.join('" v "')}"`);
      }
      clubs.forEach((c, i) => { c.textContent = was[i]; });
      return problems;
    }));
    await page.locator('.nrl-mo-ft [data-report]').tap();
    await page.waitForSelector('.nrl-report', { timeout: 5000 });
    out.push(...await check(rec, { box: '.nrl-report-modal', rows: '.nrl-rp-team, .nrl-report-potm', card: '.nrl-rp-head', exit: '.nrl-report-modal [data-back-to-club]' }, null));
    if (!(await page.locator('.nrl-report .nrl-rp-tag').count())) out.push('no WIN / LOSS / DRAW headline');
    if (await page.locator('.nrl-report .nrl-report-change:not(details .nrl-report-change)').count()) out.push('plan changes shown as loose lines, not folded');
    out.push(...await page.evaluate(() => {
      const potm = document.querySelector('.nrl-report-potm');
      if (!potm) return [];
      const r = potm.getBoundingClientRect();
      const card = document.querySelector('.nrl-report-modal').getBoundingClientRect();
      return r.bottom <= card.bottom + 1 && r.top >= card.top - 1 ? [] : ['Player of the Match below the fold'];
    }));
    return out;
  });
  // The title with a saved club (#350 T1, T2): a card per slot, Continue on screen;
  // New game on a slot in use asks before Start replaces it, and Cancel keeps it.
  await step('title-slots', async (rec) => {
    await page.reload();
    await page.waitForSelector('[data-nrl-continue-1]');
    await setInsets();
    await page.waitForTimeout(250);
    rec.notes.push((await page.locator('[data-nrl-slot-label-1]').textContent()) ?? '');
    const out = await controlsProblems(page, ['[data-nrl-continue-1]', '[data-nrl-more-1]', '[data-nrl-new-2]', '[data-nrl-import]', '[data-nrl-settings]'], safe);
    // New club over the season and Delete are in slot 1's ⋯ (SuperCOOKED 11).
    await slotMenu(page, 1);
    out.push(...await controlsProblems(page, ['[data-nrl-new-1]', '[data-nrl-delete-1]'], safe));
    return out;
  });
  await step('title-overwrite-confirm', async () => {
    await slotMenu(page, 1);
    await tap('[data-nrl-new-1]');
    await setupStep(page);
    await page.locator('[data-nrl-open-all]').check();
    await tap('[data-nrl-start]');
    await page.waitForSelector('[data-nrl-confirm]');
    await page.waitForTimeout(200);
    const out = await controlsProblems(page, ['[data-nrl-back]', '[data-nrl-start-confirm]', '[data-nrl-start-cancel]'], safe);
    await tap('[data-nrl-start-cancel]');
    if (await page.locator('[data-nrl-confirm]').count()) out.push('Cancel left the overwrite question up');
    await setupStep(page, 0);
    await page.waitForSelector('[data-nrl-continue-1]');
    return out;
  });

  for (const e of report.errors) log(`  error: ${e}`);
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  await ctx.close();
  return report.steps.filter((s) => !s.ok).length + report.errors.length;
}

/** #624 item 4: long names in the pitch, season history and contracts. */
export async function runLongNames(browser) {
  const out = join(OUT_ROOT, 'webkit', 'long-names');
  mkdirSync(out, { recursive: true });
  let failed = 0;
  for (const [width, height] of [[667, 375], [375, 667], [390, 844]]) {
    // Upright fine-pointer windows expose the sheets below the touch phone's rotate prompt.
    const landscape = width > height;
    const ctx = await browser.newContext({
      viewport: { width, height },
      ...(landscape ? { isMobile: true, hasTouch: true, userAgent: IPHONE_UA } : {}),
    });
    await ctx.addInitScript(() => localStorage.setItem('hoops-sim.iosInstallHintShown', '1'));
    await ctx.addInitScript(recruitListView);
    const page = await ctx.newPage();
    const press = (selector) => page.locator(selector).first()[landscape ? 'tap' : 'click']();
    const snapshot = async (name) => {
      await page.locator('.nrl-screen-region').waitFor();
      const hint = page.locator('.nrl-screen-region .nrl-hint-x');
      if (await hint.isVisible()) await hint.click();
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().filter((a) => a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})));
      });
      await page.screenshot({ path: join(out, `${width}x${height}-${name}.png`) });
    };
    const check = async (name, fn) => {
      const problems = await fn();
      if (problems.length) failed++;
      log(`${problems.length ? 'FAIL' : 'ok '} long names ${width}x${height} ${name}${problems.length ? ` — ${problems.join('; ')}` : ''}`);
    };
    try {
      await page.clock.setFixedTime(new Date('2026-11-18T00:00:00Z'));
      await page.goto(BASE);
      await setupStep(page, 1);
      await page.locator('[data-nrl-clubname]').fill('Long Names FC');
      await setupStep(page, 2);
      await page.locator('[data-nrl-open-all]').check();
      await press('[data-nrl-start]');
      await confirmStartingLeague(page, press);
      await press('[data-expansion-work]');
      await press('.nrl-tutorial-skip');
      await page.locator('.nrl-tutorial').waitFor({ state: 'detached' });
      await page.evaluate(() => {
        const s = window.__nrlState();
        s.lineup.tactics = { attack: 'expansive', defence: 'compressed' };
        // Match the reported summary while retaining the seeded bench and sale offers.
        const picked = new Set([...s.lineup.starters, ...s.lineup.bench]);
        const startersAndBench = s.squad.filter((p) => picked.has(p.id));
        s.squad = [...startersAndBench, ...s.squad.filter((p) => !picked.has(p.id)).slice(0, 16 - startersAndBench.length)];
        // A 10-player start has no spare reserves: clone up to 16 so the summary still reads 16/16 fit.
        while (s.squad.length < 16) {
          const src = startersAndBench[s.squad.length % startersAndBench.length];
          s.squad.push({ ...src, id: `long-reserve-${s.squad.length}`, name: `Reserve ${s.squad.length}`, deal: src.deal ? { ...src.deal } : src.deal });
        }
        const positions = ['fullback', 'winger', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'];
        for (const [slot, id] of s.lineup.starters.entries()) {
          const player = s.squad.find((p) => p.id === id);
          player.position = positions[slot];
          if (slot === 1) player.injuredWeeks = 1; // Fit by kickoff, including at Larger text.
          player.stats = { speed: 56, strength: 56, stamina: 56, handling: 56, kicking: 56, footyIQ: 56 };
        }
        for (const [slot, name] of ['Alexander Trescothick-Woolloomooloo', 'Benjamin Trescothick-Woolloomooloo'].entries()) {
          s.squad.find((p) => p.id === s.lineup.starters[slot]).name = name;
        }
        s.history.push({
          season: 1, ladderPosition: 1, premiership: true, wins: 18, draws: 2, losses: 4,
          topScorer: { name: 'Alexander Trescothick-Woolloomooloo', tries: 31 }, review: {},
        });
      });
      // #1377: no home tab (the lit tab closes a sheet); Settings is in the ⚙ menu; the pitch is MATCHDAY's.
      const home = () => toGrounds(page, (loc) => loc[landscape ? 'tap' : 'click']());
      await home();
      for (const size of ['normal', 'larger']) {
        await press('[data-nav-gear]');
        await press('.nrl-gear-menu [data-screen="settings"]');
        await press(`.nrl-settings-textsize [data-seg="${size}"]`);
        await press('.nrl-settings-modal .nrl-screen-x');
        await press('.nrl-nav [data-screen="lineup"]');
        await snapshot(`${size}-lineup`);
        await check(`${size} Lineup summary and nine distinct, whole pitch tiles`, async () => {
          const pitch = await screenProblems(page, {
            box: '.nrl-lineup', rows: '.nrl-pitch-cards > .nrl-pcard', all: '.nrl-pitch-cards > .nrl-pcard',
            primary: ['[data-dock-seg="plan"]'], exit: LIT_TAB,
          }, { l: 0, t: 0, r: 0, b: 0 });
          const labels = await page.evaluate(() => {
            const summary = document.querySelector('.nrl-lineup-summary');
            const tag = document.querySelector('[data-spot="s1"] .nrl-pill');
            const range = document.createRange();
            if (!summary) return { count: document.querySelectorAll('.nrl-pitch-cards > .nrl-pcard').length, fit: false, names: ['', ''] };
            range.selectNodeContents(summary);
            const r = range.getBoundingClientRect();
            const sub = summary.parentElement.getBoundingClientRect();
            const names = ['s0', 's1'].map((slot) => {
              const name = document.querySelector(`[data-spot="${slot}"] .nrl-pcard-name`);
              range.setStart(name.firstChild, 0);
              range.setEnd(name.firstChild, 2);
              return range.getBoundingClientRect().right <= name.getBoundingClientRect().right + 1
                ? name.textContent : '';
            });
            return { count: document.querySelectorAll('.nrl-pitch-cards > .nrl-pcard').length,
              tag: tag?.textContent === 'Fit by kickoff' && tag.scrollWidth <= tag.clientWidth + 1,
              fit: summary.textContent === '9/9 picked · rated 56 · 16/16 fit' && r.right <= sub.right + 1 && r.bottom <= sub.bottom + 1, names };
          });
          return [...pitch.problems,
            ...(labels.tag ? [] : ['the Fit by kickoff tag is clipped or missing']),
            ...(labels.count === 9 ? [] : [`expected nine pitch tiles, got ${labels.count}`]),
            ...(labels.fit ? [] : ['the fit count is clipped or missing']),
            ...(labels.names[0]?.startsWith('A. ') && labels.names[1]?.startsWith('B. ') ? [] : ['the shared surname is not distinguished by initials']),
          ];
        });
        // MATCHDAY ▸ Game plan (#1377; the ⋯ tray's plan button, which read "Expansive · Compressed", is gone):
        // the picked attack and defence, each label whole in its button.
        await press('[data-dock-seg="plan"]');
        await page.locator('[data-plan-screen]').waitFor();
        await snapshot(`${size}-plan`);
        await check(`${size} Plan shows attack and defence`, () => page.locator('[data-plan-screen]').evaluate((screen) => {
          const picked = [...screen.querySelectorAll('.nrl-lineup-tac [data-tactic][aria-pressed="true"]')];
          const names = picked.map((b) => (b.firstElementChild ?? b).textContent.trim()); // the plan's name, over its fit stars and reason
          const cut = picked.filter((b) => {
            const rect = b.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(b);
            const text = range.getBoundingClientRect();
            return text.left < Math.max(0, rect.left) - 1 || text.right > Math.min(innerWidth, rect.right) + 1 || text.bottom > rect.bottom + 1;
          });
          return /^Expansive$/i.test(names[0] ?? '') && /^Compressed$/i.test(names[1] ?? '') && !cut.length
            ? [] : [`the plan reads "${names.join(' · ')}"${cut.length ? `, ${cut.length} label(s) clipped` : ''}`];
        }));
        await home();

        // SEASON ▸ History (#1377; it was an Office tile). Clicks in the upright windows, so not openNav's taps.
        await press('.nrl-nav [data-screen="events"]');
        await press('[data-dock-seg="history"]');
        await snapshot(`${size}-history`);
        await check(`${size} History scorer, Review and Books`, async () => {
          const history = await screenProblems(page, {
            box: '.nrl-history', rows: '[data-history-season]', exit: LIT_TAB,
            primary: ['.nrl-history-review', '.nrl-history-books'],
          }, { l: 0, t: 0, r: 0, b: 0 });
          const scorer = await page.locator('[data-history-season] .nrl-history-player').evaluate((el) => {
            const name = document.createRange();
            name.selectNode(el.firstChild);
            return el.textContent.includes('Alexander Trescothick-Woolloomooloo') &&
              name.getClientRects().length <= 3 && el.scrollWidth <= el.clientWidth + 1;
          });
          return [...history.problems, ...(scorer ? [] : ['the scorer name is cramped or overflows'])];
        });
        await home();

        await press('.nrl-nav [data-nav-more]');
        await press('.nrl-nav-sheet [data-screen="finance"]');
        await press('[data-finance-contracts]');
        await check(`${size} Contracts Release and Sell`, async () => {
          const id = await page.locator('[data-contract-sell]').evaluateAll((buttons) => {
            const sharedSurname = window.__nrlState().lineup.starters.slice(0, 2);
            return buttons.find((button) => button.textContent.startsWith('SELL ') &&
              !sharedSurname.includes(button.dataset.contractSell))?.dataset.contractSell;
          });
          if (!id) return ['no player with a sale offer'];
          const row = `[data-contract="${id}"]`;
          if (size === 'normal') {
            await page.evaluate((id) => {
              const player = window.__nrlState().squad.find((p) => p.id === id);
              player.name = 'Christopher Schoonover-Woolloomooloo';
            }, id);
            await press('.nrl-contracts [data-back]');
            await press('[data-finance-contracts]');
          }
          await page.locator(row).scrollIntoViewIfNeeded();
          await snapshot(`${size}-contracts`);
          const contract = await screenProblems(page, {
            box: '.nrl-contracts', rows: `${row} .nrl-btn`, exit: LIT_TAB,
            primary: [`${row} .nrl-contract-actions button:nth-child(2)`, `${row} [data-contract-sell]`],
          }, { l: 0, t: 0, r: 0, b: 0 });
          const name = await page.locator(`${row} .nrl-contract-name`).textContent();
          return [...contract.problems, ...(name === 'Christopher Schoonover-Woolloomooloo' ? [] : ['the long contract name is missing'])];
        });
        await home();
      }
    } catch (error) {
      failed++;
      log(`FAIL long names ${width}x${height} — ${error.message}`);
      await page.screenshot({ path: join(out, `${width}x${height}-failure.png`) }).catch(() => {});
    } finally {
      await ctx.close();
    }
  }
  return failed;
}
