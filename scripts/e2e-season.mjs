// scripts/e2e-season.mjs — end-to-end playthrough of a full season on a phone
// (QA pass). Builds the game and serves it with `vite preview`, then in
// Chromium at 844×390 (touch) or 1280×800 (a desktop window, mouse):
//   title (build label) → new game → turn the phone upright (rotate card, loop asleep) and back (the
//   canvas fills the landscape viewport again) → build two facilities → move one →
//   demolish one → sign a free agent → change the kit → play a match on the
//   classic engine → turn on Live match (beta)
//   and watch one on the live sim through the overlay to Back to Club →
//   answer event cards → renew a contract → watch rivals sign from the pool →
//   save, reload and continue → play to the season rollover → into season 2.
// N7's screens ride along (selectors in issue #198): the player page from Squad, an
// update bar raised mid-match (held until Back to Club), the next-match card and the
// ladder's form column, the Guide's How Nines works, the season review at the
// rollover and again from History. Each skips with a note on a build without it.
// It drives the Broadcast Quiet UI (docs/specs/ui-broadcast-quiet.md) the way a
// player does: the dock's tabs and PLAY WEEK, CLUB's tiles, Squad's segments,
// the lit tab to close a sheet (sheets have no ✕), the decisions chip's REVIEW.
// Every step takes a screenshot and runs layout checks (nothing off-screen, no
// sideways page scroll); a page or console error during a step fails it. Writes
// e2e-output/<WxH>/report.json and exits 1 if anything failed. Slot 1 is dumped
// to e2e-output/<WxH>/saves/v<version>-<point>.json at four points (after the
// tutorial, mid-season, after the rollover, season 2) for the save corpus in
// tests/fixtures/saves (see the README there).
//
//   npm run e2e:season
//   npm run e2e:season -- --size 1280x800                 (or E2E_SIZE=1280x800)
//   CHROMIUM_PATH=/path/to/chrome npm run e2e:season
//   E2E_URL=http://localhost:5173/ npm run e2e:season   (against a server you started)
//
// Uses playwright-core with an existing Chromium (never `playwright install`).
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { pollCoachCall } from './e2e-coach-call.mjs';
import { clubFinalsWeek, passAdvancePrompts, reachClubFixture } from './e2e-calendar.mjs';
import { midseasonAdvanceNote, rivalEntrySigningsNote } from './e2e-rival-entry.mjs';
import { weeksAdvanced } from './e2e-week-count.mjs';
import { setupStep } from './e2e-webkit/newClub.mjs';
import { HOST, requireFreePort, startPreview } from './lib/previewServer.mjs';

// --size WxH (or E2E_SIZE): 844×390 is a landscape phone with touch (the default);
// anything 1000px or wider is a desktop window driven by the mouse.
const argv = process.argv.slice(2);
const sizeArg = argv.includes('--size') ? argv[argv.indexOf('--size') + 1] : process.env.E2E_SIZE;
const [W, H] = (sizeArg ?? '844x390').split('x').map(Number);
if (!(W > 0 && H > 0)) {
  console.error(`bad --size "${sizeArg}": want WxH, e.g. 844x390 or 1280x800`);
  process.exit(2);
}
const PHONE = W < 1000;
const OUT_ROOT = process.env.E2E_OUT ?? 'e2e-output';
const OUT = join(OUT_ROOT, `${W}x${H}`);
const PORT = Number(process.env.E2E_PORT ?? 4199);
const EXTERNAL = process.env.E2E_URL;
// `?e2e` makes the game expose itself so the grounds can be checked (main.ts).
const BASE = `${EXTERNAL ?? `http://${HOST}:${PORT}/`}?e2e`;
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const SLOT = 'hoops-sim-save-slot-1';

const SAVES = join(OUT, 'saves');

// Before clearing OUT: the run that has the port may be this checkout's, serving from it (#1773).
if (!EXTERNAL) await requireFreePort(PORT).catch((err) => { console.error(err.message); process.exit(1); });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(SAVES, { recursive: true });

const report = { size: `${W}x${H}`, phone: PHONE, steps: [], errors: [], findings: [] };
// A promise that rejects unawaited would end the run there, with no report: record it as an error.
process.on('unhandledRejection', (err) => { report.errors.push(`unhandled rejection: ${err?.message?.split('\n')[0] ?? err}`); });
const log = (...a) => console.log(...a);

// ── Server: a production build served by `vite preview` (no hot reload mid-run) ──
let server = null;
async function startServer() {
  if (EXTERNAL) return;
  // Per size: two sizes run side by side would otherwise rebuild one dist under each other's
  // preview, and the page's service worker offered "New version ready" over the season review.
  const dist = join(OUT, 'dist');
  log('building…');
  await new Promise((res, rej) => {
    const b = spawn('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], {
      stdio: 'inherit', env: { ...process.env, VITE_E2E_ADVANCE_PROBE: '1' },
    });
    b.on('exit', (code) => (code === 0 ? res() : rej(new Error(`vite build failed (${code})`))));
  });
  const preview = startPreview({ dist, port: PORT });
  server = preview.server;
  await preview.ready;
}
function stopServer() {
  if (server) try { process.kill(-server.pid); } catch { /* gone */ }
}
// The preview is detached, so an interrupt does not reach it: stop it on any exit.
process.on('exit', stopServer);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

// ── Page helpers ──────────────────────────────────────────────────────────────
let page;
let stepNo = 0;
const save = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), SLOT);
/** Tap (phone) or click (desktop) a locator. */
const press = (loc, options) => (PHONE ? loc.tap(options) : loc.click(options));
const tap = async (selector) => {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  await press(el);
};
const tapAt = (x, y) => (PHONE ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
const wait = (ms) => page.waitForTimeout(ms);
const toastsGone = () => page.waitForFunction(() => document.querySelectorAll('.nrl-toast').length === 0, null, { timeout: 8000 }).catch(() => {});
/** Close the top modal (a dialog before the screen under it): its Close or its ✕. */
const closeAny = async () => {
  await page.evaluate(() => {
    for (const m of [...document.querySelectorAll('.nrl-modal')].reverse()) {
      for (const b of m.querySelectorAll('.nrl-btn')) {
        const t = b.textContent?.trim().toLowerCase();
        if (t === 'close' || b.getAttribute('aria-label')?.toLowerCase() === 'close') { b.click(); return; }
      }
    }
  });
  await wait(200);
};
/** A sheet open on screen with this key (the dock's tab or a CLUB tile names it), or none. */
const sheetOpen = (key) => page.locator(`.nrl-screen-region[data-screen-key="${key}"]`).count().then((n) => n > 0);
/**
 * Back to the grounds (#1377: there is no home tab; sheets have no ✕). CLUB's tiles come
 * down with CLUB; a screen with its lit tab again (the dock is a toggle), or Escape for one
 * no tab owns (the Guide, Settings). A screen from a CLUB tile lights CLUB, which brings up
 * the tiles first, so it loops.
 */
const goHome = async () => {
  for (let i = 0; i < 4; i++) {
    if (await page.locator('.nrl-nav-sheet:not([hidden])').count()) {
      await press(page.locator('.nrl-nav [data-nav-more]').first());
      continue;
    }
    if (!(await page.locator('.nrl-screen-region').count())) break;
    const lit = page.locator('.nrl-nav > .nrl-btn[aria-current="page"]');
    if (await lit.count()) await press(lit.first());
    else await page.keyboard.press('Escape');
  }
  await wait(150);
};
/**
 * Destinations inside another sheet (#1377, docs/specs/club-dock.md rule 4): Recruit is
 * SQUAD's segment; Drills and Kit bag TRAINING's; Game plan and Plays MATCHDAY's;
 * Fixtures, Ladder and History SEASON's; Contracts is Finance's VIEW ▸.
 */
const NAV_VIA = {
  recruit: ['squad', '.nrl-sq-tabs [data-seg="recruit"]'],
  kitbag: ['training', '[data-dock-seg="kitbag"]'],
  plan: ['lineup', '[data-dock-seg="plan"]'],
  plays: ['lineup', '[data-dock-seg="plays"]'],
  fixtures: ['events', '[data-dock-seg="fixtures"]'],
  ladder: ['events', '[data-dock-seg="ladder"]'],
  history: ['events', '[data-dock-seg="history"]'],
  contracts: ['finance', '[data-finance-contracts]'],
};
/** The ⚙ menu's items, top right (#1377). */
const GEAR = new Set(['help', 'settings', 'quit']);
/**
 * Open a nav destination by id as a player would: its dock tab, a segment or link
 * inside the sheet that holds it, the ⚙ menu, or CLUB then its tile. A tab tapped while
 * its own sheet is open closes it (the dock is a toggle), so an open sheet is left as is.
 */
/** Select List, which shares its screen key with Cards. */
const squadList = async () => {
  await page.waitForSelector('.nrl-screen-region[data-screen-key="squad"]');
  const list = page.locator('[data-squad-view="list"]').first();
  if (await list.getAttribute('aria-pressed') !== 'true') await press(list);
  await page.waitForSelector('.nrl-screen-region[data-screen-key="squad"]');
};
/** The match's one speed button (SuperCOOKED 40) to `speed`: each tap moves it on, 1× → 2× → 4× → 8× → 1×. */
const matchSpeed = async (speed) => {
  const b = page.locator('.nrl-mo-controls .nrl-mo-speed');
  for (let i = 0; i < 4 && (await b.getAttribute('data-speed')) !== String(speed); i++) await press(b);
  if ((await b.getAttribute('data-speed')) !== String(speed)) throw new Error(`the speed button reads ×${await b.getAttribute('data-speed')}, not ×${speed}`);
};
const navTo = async (id) => {
  if (id === 'news') {
    // #1378: the ✉ inbox beside ⚙, not a CLUB tile.
    if (!(await sheetOpen(id))) await press(page.locator('[data-nav-inbox]').first());
    await page.waitForSelector('.nrl-screen-region[data-screen-key="news"]');
    return;
  }
  if (await sheetOpen(id)) {
    if (id === 'squad') await squadList();
    return;
  }
  if (GEAR.has(id)) {
    await press(page.locator('[data-nav-gear]').first());
    await press(page.locator(`.nrl-gear-menu .nrl-btn[data-screen="${id}"]`).first());
    return;
  }
  if (NAV_VIA[id]) {
    await navTo(NAV_VIA[id][0]);
    await tap(NAV_VIA[id][1]);
    await page.waitForSelector(`.nrl-screen-region[data-screen-key="${id}"]`);
    return;
  }
  const tab = page.locator(`.nrl-nav > .nrl-btn[data-screen="${id}"]`);
  if (await tab.count()) {
    // Its tab is lit for another of its sheets (SQUAD for Recruit, SEASON for the ladder): a tap would close that.
    if ((await tab.first().getAttribute('aria-current')) === 'page' && (await page.locator('.nrl-screen-region').count())) await goHome();
    await press(tab.first());
    // The season walk reads List rows.
    if (id === 'squad') await squadList();
    return;
  }
  if (!(await page.locator('.nrl-nav-sheet:not([hidden])').count())) await press(page.locator('.nrl-nav [data-nav-more]').first());
  await press(page.locator(`.nrl-nav-sheet .nrl-btn[data-screen="${id}"]`).first());
};

/** Layout checks on the current view: problems as strings. */
async function layoutProblems() {
  return page.evaluate(() => {
    const W = window.innerWidth, H = window.innerHeight;
    const out = [];
    if (document.documentElement.scrollWidth > W + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth}px wide)`);
    for (const m of document.querySelectorAll('.nrl-modal')) {
      const r = m.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.left < -1 || r.right > W + 1) out.push(`modal ${m.className} overflows sideways (${Math.round(r.left)}–${Math.round(r.right)})`);
      if (r.top < -1 || r.bottom > H + 1) out.push(`modal ${m.className} overflows vertically (${Math.round(r.top)}–${Math.round(r.bottom)})`);
    }
    // Buttons whose label is clipped by their own box. The label's own extent (a Range over
    // it), not scrollWidth alone: a ✕'s 44px hit area (an ::after past its box) overflows too.
    for (const b of document.querySelectorAll('.nrl-modal .nrl-btn, .nrl-dock .nrl-btn, .nrl-placebar .nrl-btn')) {
      if (b.offsetParent === null) continue;
      if (b.scrollWidth <= b.clientWidth + 2) continue;
      const range = document.createRange();
      range.selectNodeContents(b);
      const t = range.getBoundingClientRect(), r = b.getBoundingClientRect();
      if (t.left < r.left - 2 || t.right > r.right + 2) out.push(`button text clipped: "${b.textContent?.trim().slice(0, 40)}"`);
    }
    // Nav buttons pushed off-screen.
    const hidden = [...document.querySelectorAll('.nrl-nav .nrl-btn')].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && (r.right > W + 1 || r.left < -1);
    }).map((b) => b.textContent?.trim());
    if (hidden.length) out.push(`nav buttons off-screen: ${hidden.join(', ')}`);
    return out;
  });
}

/**
 * The smallest box among the visible elements a selector matches, for the touch-size
 * read (N14, #263): "W×H", or null when none is on screen.
 */
async function smallestBox(selector) {
  return page.evaluate((sel) => {
    const boxes = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    if (!boxes.length) return null;
    const min = boxes.reduce((a, b) => (Math.min(b.width, b.height) < Math.min(a.width, a.height) ? b : a));
    return { w: Math.round(min.width), h: Math.round(min.height) };
  }, selector);
}
/** On a touch screen, a control under 44px is a finding (N7's rule, N14's backlog). */
const TOUCH_MIN = 44;
const tooSmall = (box) => PHONE && box && (box.w < TOUCH_MIN || box.h < TOUCH_MIN);

/** Run a step: do it, screenshot it, check the layout, record the outcome. */
async function step(name, fn, { settle = 300, quietToasts = false } = {}) {
  stepNo++;
  const errorsBefore = report.errors.length;
  const file = `${String(stepNo).padStart(2, '0')}-${name}.png`;
  const rec = { n: stepNo, name, file, ok: true, notes: [] };
  try {
    const note = await fn(rec);
    if (note) rec.notes.push(note);
  } catch (err) {
    rec.ok = false;
    rec.notes.push(`FAILED: ${err.message.split('\n')[0]}`);
  }
  if (quietToasts) await toastsGone();
  await wait(settle);
  await page.screenshot({ path: join(OUT, file) });
  const lay = await layoutProblems();
  if (lay.length) rec.layout = lay;
  // Zero console errors: anything the page logged as an error during the step fails it.
  const errs = report.errors.slice(errorsBefore);
  if (errs.length) {
    rec.ok = false;
    rec.errors = errs;
    rec.notes.push(`${errs.length} page/console error(s): ${errs[0].slice(0, 120)}`);
  }
  report.steps.push(rec);
  log(`${rec.ok ? 'ok ' : 'ERR'} ${file}${rec.notes.length ? ` — ${rec.notes.join('; ')}` : ''}${lay.length ? ` [layout: ${lay.join(' | ')}]` : ''}`);
  return rec;
}

/**
 * Dump the game's save for the corpus: slot 1 as the game wrote it, or (before the
 * first autosave: a week advance, or the page hiding) the live state through the
 * `?e2e` hook. Same JSON either way.
 */
async function dumpSave(point, rec) {
  const s = (await save()) ?? (await page.evaluate(() => window.__nrlState?.() ?? null));
  if (!s) { rec?.notes.push(`nothing to dump at ${point}`); return; }
  const text = JSON.stringify(s);
  const file = `v${s.version}-${point}.json`;
  writeFileSync(join(SAVES, file), text);
  rec?.notes.push(`dumped saves/${file} (${Math.round(text.length / 1024)} KB)`);
}

/** Facilities the grounds scene actually draws vs the save: problems as strings. */
async function facilitiesDrawn(rec) {
  await wait(2200); // let any build animation finish
  const drawn = await page.evaluate(() => {
    const sc = window.__nrlGame?.scene.getScene('Grounds');
    if (!sc || !sc.sys.isActive()) return -1;
    return sc.children.list.filter((o) => o.alpha > 0.99 && String(o.texture?.key ?? '').startsWith('facility-')).length;
  });
  const s = await save();
  const want = s?.facilities?.length ?? 0;
  rec.notes.push(`facilities drawn ${drawn}/${want}`);
  if (drawn !== want) throw new Error(`grounds draw ${drawn} facilities, the save has ${want}`);
}

/** A plan card up (the half-time card waits for Continue, #341): play on. */
async function continueCards() {
  const go = page.locator('.nrl-mo-plan .nrl-mo-plan-go');
  if (await go.count()) await press(go.first());
}

/** Skip to full time: the pause button, then Skip in its sheet (#348 M3). */
async function skipMatch() {
  await continueCards();
  await tap('.nrl-mo-controls [data-pause]');
  await tap('.nrl-mo-sheet [data-skip]');
}

/** Why the element's centre does not take a tap (covered, off screen, under 44px on a phone), or null. */
async function untappable(selector) {
  return page.evaluate(([sel, phone]) => {
    const b = document.querySelector(sel);
    if (!b) return 'missing';
    const r = b.getBoundingClientRect();
    if (r.width < 1 || getComputedStyle(b).display === 'none') return 'hidden';
    if (phone && (r.width < 44 || r.height < 44)) return `${Math.round(r.width)}×${Math.round(r.height)}`;
    if (r.left < -1 || r.top < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) return `off screen (${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)})`;
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return at === b || b.contains(at) ? null : `covered by "${at?.className || at?.tagName || 'nothing'}"`;
  }, [selector, PHONE]);
}

/**
 * Full time's Back to Club: the full-time card's (3s), or the report's when that is open.
 * Both carry it, so only the one on screen counts.
 */
const BACK_TO_CLUB = '[data-back-to-club]:visible';

/** The PLAY WEEK button's own words, less the decisions count beside them: "PLAY WEEK ▸", "RESUME MATCH ▸". */
const playWeekLabel = () => page.evaluate(() => {
  const l = document.querySelector('.nrl-dock-advance-label')?.cloneNode(true);
  l?.querySelector('.nrl-hud-alert')?.remove();
  return l?.textContent?.trim() ?? null;
});

/**
 * At full time: go back to the club. The Player of the Match is on the full-time card
 * (3s) beside Back to Club, which must take the first tap (#203), and the card must go
 * with the match view.
 */
async function leaveMatch() {
  const back = page.locator(BACK_TO_CLUB).first();
  await back.waitFor();
  if (await page.locator('.nrl-potm-modal').count()) {
    const hit = await back.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return b.contains(at) ? null : at?.className || at?.tagName || 'nothing';
    });
    if (hit) throw new Error(`Back to Club is covered by "${hit}" while Player of the Match is up`);
  }
  await press(back);
  await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock [data-hud="advance"]');
  if (await page.locator('.nrl-potm-modal').count()) throw new Error('the Player of the Match card stayed up after Back to Club');
}

/**
 * One week with Advance Week, as tapped: skip the match if one opens, or see the round forfeited
 * (a squad short of 13), or nothing at all (a bye or a week out of the finals).
 */
async function weekAsTapped(rec) {
  const at = await page.evaluate(() => { const s = window.__nrlState(); return `${s.season}:${s.week}:${s.preseason ?? 0}:${s.competitions?.calendar?.elapsedIntervals ?? 0}`; });
  await tapAdvanceWeek();
  // The round's own toast ("… Round 9 forfeited (0–24)."), not the stop's "… would be forfeited."
  const what = await page.waitForFunction((a) => {
    if (document.querySelector('.nrl-mo-controls')) return 'match';
    if ([...document.querySelectorAll('.nrl-toast')].some((t) => /forfeited \(\d+/.test(t.textContent ?? ''))) return 'forfeit';
    const s = window.__nrlState();
    return `${s.season}:${s.week}:${s.preseason ?? 0}:${s.competitions?.calendar?.elapsedIntervals ?? 0}` !== a ? 'week' : null;
  }, at, { timeout: 15000 }).then((h) => h.jsonValue())
    .catch(() => { throw new Error(`Advance Week did nothing within 15 s at ${at.replace(/(\d+):(\d+)/, 'S$1 W$2')}`); });
  if (what === 'match') {
    await skipMatch();
    await page.waitForSelector(BACK_TO_CLUB, { timeout: 30000 });
    await leaveMatch();
  }
  // The week ends once the rival round is in (as long as held-week allows); wait for it.
  await page.waitForFunction((a) => { const s = window.__nrlState(); return `${s.season}:${s.week}:${s.preseason ?? 0}:${s.competitions?.calendar?.elapsedIntervals ?? 0}` !== a; }, at, { timeout: 60000 });
  rec.notes.push(what === 'forfeit' ? 'the round forfeited' : what === 'match' ? 'a match, skipped' : 'no match that week');
}

/** Use this playthrough's touch/mouse controls, and wait for both real trial ticks. */
async function playTrialWeeks(rec) {
  const inTrials = () => page.evaluate(() => [1, 2].includes(window.__nrlState().preseason));
  for (let i = 0; i < 2 && await inTrials(); i++) {
    await closeAny();
    await goHome();
    await answerCards(rec);
    await weekAsTapped(rec);
  }
  if (await inTrials()) throw new Error('trial phase remained after two completed weeks');
}

/** Tap PLAY WEEK (Advance Week) in the dock and get past its questions. */
async function tapAdvanceWeek() {
  await tap('.nrl-dock [data-hud="advance"]');
  await passAdvancePrompts(page, press);
}

/** Advance with the split-button menu: index 0 = ×4 weeks, 1 = to finals, 2 = to season end. */
async function advanceMenu(i) {
  await tap('.nrl-hud-menu-toggle');
  await tap(`.nrl-hud-menu-item >> nth=${i}`);
  await passAdvancePrompts(page, press);
  // N10.2: the advance yields between weeks; wait for the run to end.
  await page.waitForFunction(() => !document.querySelector('.nrl-dock[data-advancing]'), null, { timeout: 240000 });
  await wait(400);
}

/**
 * A League career's league fixtures at calendar week `week` (#819): every club's
 * regular-round games on this season's league instances, not the empty Classic
 * `league.fixtures`. Trials, cups and finals are left out.
 */
function leagueRoundAt(s, week = s.week) {
  return (s.competitions?.instances ?? [])
    .filter((i) => i.season === s.season && i.definition?.format?.kind === 'league')
    .flatMap((i) => (i.fixtures ?? []).filter((f) => f.slot === week
      && i.definition.stages?.find((st) => st.id === f.stageId)?.kind === 'league'));
}

/** The screen shown when the League year closed, before the league choice. */
let closePresentation = null;

/**
 * A League career's year ends at an explicit league choice (#819): time stays paused
 * until it is confirmed, and only then does season 2 start. Confirm it as a player
 * would: from the title invitation, the season review's Choose next league or PLAY WEEK.
 * Returns false when no choice is waiting.
 */
async function confirmNextLeague(rec) {
  const live = await page.evaluate(() => window.__nrlState?.() ?? null);
  if (live?.competitions?.leagueCareer?.phase !== 'next-season-choice') return false;
  const invitation = page.locator('[data-nrl-league-invitation]');
  const choose = page.locator('[data-review-choose-league]');
  if (await invitation.count()) {
    closePresentation = 'title invitation';
  } else if (await choose.count()) {
    const finish = (await page.locator('[data-season-review] .nrl-review-finish').first().textContent().catch(() => null))?.trim() ?? '';
    closePresentation = `season review (${finish})`;
    await press(choose.first());
  } else {
    await closeAny();
    await goHome();
    await tap('.nrl-dock [data-hud="advance"]');
  }
  await page.locator('[data-nrl-league-selection]').waitFor({ timeout: 60000 });
  // A title invitation can open after the season review's choice button.
  if (await invitation.count()) await press(invitation.getByRole('button', { name: 'Not yet' }));
  await tap('[data-nrl-league-confirm]');
  await page.locator('[data-nrl-league-selection]').waitFor({ state: 'detached', timeout: 60000 });
  const letContractsLapse = page.locator('[data-contract-expiry-continue]');
  if (await letContractsLapse.count()) await press(letContractsLapse);
  await page.waitForFunction(() => window.__nrlState?.().season > 1, null, { timeout: 60000 });
  await page.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) ?? 'null')?.season ?? 0) > 1, SLOT, { timeout: 60000 });
  await wait(800);
  rec?.notes.push(`confirmed next season's league${closePresentation !== null ? ` from the ${closePresentation}` : ''}`);
  return true;
}

/** Alternate choices when available, falling back to an enabled answer on each card. */
async function answerCards(rec) {
  const s = await save();
  const pending = s?.eventDeck?.pending ?? [];
  if (!pending.length) return 0;
  // #1378: the ✉ inbox beside ⚙ opens News with Needs you on top; its Review opens the
  // cards one at a time.
  await closeAny();
  // Let the Week Start payout and receipt finish before reaching for the inbox.
  await page.locator('body.nrl-week-start-focus').waitFor({ state: 'detached', timeout: 20000 });
  await navTo('news');
  await tap('[data-news-needs] [data-decisions-open]');
  await page.waitForSelector('.nrl-event-card');
  let n = 0;
  while (await page.locator('.nrl-event-card').count()) {
    const title = await page.locator('.nrl-event-title').first().textContent();
    const card = page.locator('.nrl-event-card').first();
    const preferred = card.locator(`[data-event-choice="${n % 2}"]`);
    const enabled = card.locator('[data-event-choice]:not([aria-disabled="true"]):not([disabled])');
    if (!(await enabled.count())) throw new Error(`no available answer for "${title}"`);
    const answer = await preferred.isEnabled() ? preferred : enabled.first();
    const choice = Number(await answer.getAttribute('data-event-choice'));
    await press(answer);
    rec?.notes.push(`answered "${title}" with choice ${choice}`);
    n++;
    await wait(150);
  }
  await closeAny();
  return n;
}

// ── The playthrough ───────────────────────────────────────────────────────────
async function play() {
  const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--use-gl=swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: PHONE, isMobile: PHONE });
  // The held-week step (#216) needs the rival round's Worker as slow as a phone's (CPU
  // throttling never reaches a Worker): a Worker posts its jobs window.__nrlWorkerDelayMs late.
  // Only the background lane: art, replay and Skip must not inherit the synthetic delay.
  await ctx.addInitScript(() => {
    const Base = window.Worker;
    if (!Base) return;
    window.Worker = class extends Base {
      constructor(url, opts) {
        super(url, opts);
        this.slowed = /^match-background(?:--field-(?:100|80|60))?$/.test(opts?.name ?? '');
      }
      postMessage(...args) {
        const ms = this.slowed ? window.__nrlWorkerDelayMs ?? 0 : 0;
        if (ms > 0) setTimeout(() => super.postMessage(...args), ms);
        else super.postMessage(...args);
      }
    };
  });
  // The weekly summary card (#368) shows after every advance. The week-summary step
  // checks it once; after that a flag (kept across the reload) closes each one as it
  // opens, so it never sits over the grounds or the update bar in the other steps.
  await ctx.addInitScript(() => {
    new MutationObserver(() => {
      document.querySelector('.nrl-mo-restart [data-restart-lane="middle"]')?.click();
      document.querySelector('.biff[data-mode=intro] [data-hb-skip], .biff[data-mode=result] [data-hb-continue]')?.click();
      if (sessionStorage.getItem('nrlE2eCloseSummary') !== '1') return;
      document.querySelector('[data-week-summary] [data-summary-close]')?.click();
    }).observe(document, { childList: true, subtree: true, attributeFilter: ['data-mode'] });
  });
  page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => report.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(`console: ${m.text()}`); });

  await step('title', async (rec) => {
    await page.goto(BASE);
    await page.waitForSelector('[data-nrl-clubname]');
    // N7 (#182): the build label on the title screen, "Build <date> <sha>".
    const label = (await page.locator('[data-nrl-build]').first().textContent().catch(() => null))?.trim();
    if (label === undefined || label === null) return 'no build label on the title screen';
    if (!/^Build \S+/.test(label)) throw new Error(`build label reads "${label}"`);
    rec.notes.push(label);
    // N14 (#263): the colour swatches are a finger's size on a touch screen (the new club's Club step).
    await setupStep(page, 1);
    const sw = await smallestBox('[data-nrl-primary], [data-nrl-secondary]');
    if (sw) rec.notes.push(`swatches ${sw.w}×${sw.h}`);
    if (tooSmall(sw)) throw new Error(`title swatches ${sw.w}×${sw.h}, under ${TOUCH_MIN}px on touch`);
  });
  await step('new-game', async () => {
    await page.fill('[data-nrl-clubname]', 'Phone Test FC');
    await setupStep(page, 2);
    await tap('[data-nrl-start]');
    await page.locator('[data-nrl-league-selection]').waitFor({ timeout: 60000 });
    await tap('[data-nrl-league-confirm]');
    await page.locator('[data-nrl-league-selection]').waitFor({ state: 'detached', timeout: 60000 });
    await tap('[data-expansion-work]');
    await page.waitForSelector('.nrl-dock');
    await wait(1000);
  });
  await step('tutorial', async () => {
    const skip = page.locator('.nrl-tutorial-skip');
    if (!(await skip.count())) return 'no tutorial shown';
  });
  await step('tutorial-skipped', async (rec) => { await tap('.nrl-tutorial-skip'); await dumpSave('after-tutorial', rec); });
  await step('pre-season-trials', async (rec) => {
    await page.evaluate(() => sessionStorage.setItem('nrlE2eCloseSummary', '1'));
    await playTrialWeeks(rec);
    await wait(500);
    await page.evaluate(() => sessionStorage.removeItem('nrlE2eCloseSummary'));
  });

  // A phone held upright: the rotate card covers whatever is up and the loop sleeps
  // until the phone is turned sideways again (src/ui/orientation.ts). Turned back, the
  // canvas must fill the landscape viewport again: Phaser's scale manager can
  // refresh from the old bounds while the rotation is still settling and then take
  // the new bounds as "no change", leaving the canvas at the portrait size (every
  // tap after that lands beside the camera); main.ts refreshes it after waking.
  const orientation = () => page.evaluate(() => ({
    coarse: matchMedia('(pointer: coarse)').matches,
    card: getComputedStyle(document.querySelector('.nrl-rotate')).display !== 'none',
    running: window.__nrlGame?.loop.running,
    // In CSS px: the canvas renders at the screen's density, scale.zoom is 1 / it (#627).
    game: `${Math.round(window.__nrlGame?.scale.gameSize.width * window.__nrlGame?.scale.zoom)}x${Math.round(window.__nrlGame?.scale.gameSize.height * window.__nrlGame?.scale.zoom)}`,
    viewport: `${innerWidth}x${innerHeight}`,
  }));
  let sleptUpright = false;
  await step('portrait', async (rec) => {
    if (!PHONE) return 'desktop window: no rotate card';
    await page.setViewportSize({ width: H, height: W });
    await wait(600);
    const o = await orientation();
    if (!o.coarse) return 'this Chromium reports a fine pointer in portrait, so nothing is blocked';
    if (!o.card) throw new Error('the rotate card is not up');
    if (o.running !== false) throw new Error('game loop still running under the rotate card');
    sleptUpright = true;
    rec.notes.push('rotate card up, loop asleep');
  });
  await step('landscape-again', async (rec) => {
    if (!PHONE) return 'desktop window';
    await page.setViewportSize({ width: W, height: H });
    await wait(600);
    const o = await orientation();
    if (o.card) throw new Error('rotate card still up in landscape');
    if (sleptUpright && o.running !== true) throw new Error('game loop did not wake');
    if (o.game !== o.viewport) throw new Error(`canvas is ${o.game} in a ${o.viewport} viewport after rotating back`);
    rec.notes.push(`${sleptUpright ? 'loop awake' : 'card gone'}, canvas ${o.game}`);
  });

  // Facilities: build two, move one, demolish the other. A tap on a different
  // plot aims the ghost; Build here / Move here commits (#395).
  const plots = [24, 13, 20, 9].map(x => ({ x, y: 13 }));
  const facility = (defId) => page.evaluate((id) => window.__nrlState().facilities.find(f => f.defId === id), defId);
  /** Bring a plot or footprint centre to the middle of the screen, clear of the HUD, and return the point to tap. */
  const groundAt = (x, y) => page.evaluate(([gx, gy]) => {
    const sc = window.__nrlGame.scene.getScene('Grounds');
    const cam = sc.cameras.main;
    const w = sc.cellToWorld(gx, gy);
    cam.centerOn(w.x, w.y + 16);
    return [Math.round((w.x - cam.scrollX - cam.width / 2) * cam.zoom + cam.width / 2),
      Math.round((w.y + 16 - cam.scrollY - cam.height / 2) * cam.zoom + cam.height / 2)];
  }, [x, y]);
  const facilityAt = async (defId) => {
    const f = await facility(defId);
    return groundAt(f.x + 0.5, f.y + 0.5); // 2×2 footprint
  };
  const facilityCount = () => page.evaluate(() => window.__nrlState().facilities.length);
  /** Tap an empty 3×3 plot away from the ghost, then confirm the new location. */
  const aimThenGo = async (defId) => {
    const before = await page.evaluate(() => ({
      facilities: window.__nrlState().facilities,
      money: window.__nrlState().money,
      aim: window.__nrlGame.scene.getScene('Grounds').placement.aim,
    }));
    const occupied = [...before.facilities, before.aim];
    const plot = plots.find(({ x, y }) => occupied.every(cell => cell.x !== x || cell.y !== y));
    if (!plot) throw new Error('No empty plot available for the playthrough');
    await tapAt(...await groundAt(plot.x + 1, plot.y + 1));
    await wait(250);
    if ((await facilityCount()) !== before.facilities.length || (await page.evaluate(() => window.__nrlState().money)) !== before.money) {
      throw new Error('aiming at a plot committed an action before confirmation');
    }
    const go = page.locator('.nrl-placebar [data-place-go]');
    if (await go.isDisabled()) throw new Error(`Plot confirmation disabled: ${(await go.textContent())?.trim()}`);
    await press(go);
    const placed = await facility(defId);
    if (placed?.x !== plot.x || placed?.y !== plot.y) throw new Error(`${defId} did not land on plot (${plot.x}, ${plot.y})`);
  };
  await step('build-menu', async () => { await navTo('build'); await page.waitForSelector('[data-build-card]'); });
  await step('build-placing', async () => {
    // Build opens in Cards (#1115): pick the card, then Place it.
    await press(page.locator('[data-build-card="trainingPaddock"]'));
    await press(page.locator('[data-place-facility="trainingPaddock"]'));
    await page.waitForSelector('.nrl-placebar:not([hidden])');
    await wait(500);
  });
  // The ghost starts on a free spot, so Build here works straight away.
  await step('built-paddock', async () => { await press(page.locator('.nrl-placebar [data-place-go]')); await wait(2200); }, { quietToasts: true });
  await step('build-second', async () => {
    await navTo('build');
    await press(page.locator('[data-build-card="canteen"]'));
    await press(page.locator('[data-place-facility="canteen"]'));
    await page.waitForSelector('.nrl-placebar:not([hidden])');
    await wait(500);
    await aimThenGo('canteen');
    await wait(2200);
  }, { quietToasts: true });
  await step('facility-popup', async () => { await tapAt(...await facilityAt('trainingPaddock')); await page.waitForSelector('.nrl-facility-popup'); });
  await step('moving', async () => {
    await tap('.nrl-facility-move');
    await page.waitForSelector('.nrl-placebar:not([hidden])');
  });
  await step('moved', async (rec) => {
    await aimThenGo('trainingPaddock');
    await wait(2200);
    const s = await save();
    rec.notes.push(`money ${s?.money ?? '(not saved yet)'}`);
  }, { quietToasts: true });
  // One tap demolishes; the toast's Undo is the way back (#370 replaced the "Really demolish?" tap).
  await step('demolish-undo-toast', async () => {
    await tapAt(...await facilityAt('canteen'));
    await page.waitForSelector('.nrl-facility-popup');
    await tap('.nrl-facility-demolish');
    await page.waitForSelector('.nrl-toast-action .nrl-toast-btn');
  });
  await step('demolished', async (rec) => {
    await page.waitForSelector('.nrl-toast-action', { state: 'detached', timeout: 10000 });
    const n = await page.evaluate(() => window.__nrlState?.().facilities.length);
    if (n !== 1) throw new Error(`want 1 facility after the demolish, have ${n}`);
    return '1 facility left once the Undo lapsed';
  }, { quietToasts: true });

  // Recruit opens in Cards / Upgrades; Can sign covers careers without an upgrade.
  const recruit = '[data-screen-key="recruit"]';
  const signableCard = page.locator(`${recruit} [data-recruit-card]:not([aria-disabled])`).first();
  const signBar = page.locator(`${recruit} .nrl-recruit-signbar`);
  await step('recruit', async () => {
    await navTo('recruit');
    const cards = page.locator(`${recruit} [data-recruit-layout="cards"][aria-pressed="true"]`);
    await cards.waitFor();
    if (!(await signableCard.count())) await tap(`${recruit} [data-recruit-which="canSign"]`);
    await signableCard.waitFor();
  });
  await step('signed', async (rec) => {
    const id = await signableCard.getAttribute('data-recruit-card');
    if (!id) throw new Error('the recruit card has no player ID');
    await press(signableCard);
    await signBar.waitFor();
    await signBar.locator('[data-signbar-fee]').waitFor();
    await signBar.locator('[data-signbar-wage]').waitFor();
    const name = (await signBar.locator('.nrl-recruit-signbar-name').textContent())?.split(' · ')[0];
    await press(signBar.locator('.nrl-recruit-sign'));
    await page.waitForFunction((id) => window.__nrlState().squad.some((p) => p.id === id), id);
    rec.notes.push(`signed ${name ?? id}`);
  });
  await step('squad', async () => {
    await closeAny();
    // From Recruit, its Squad segment; from anywhere else, the SQUAD tab.
    const seg = page.locator('.nrl-sq-tabs [data-seg="squad"]');
    if (await seg.count()) { await press(seg.first()); await squadList(); }
    else await navTo('squad');
    await page.waitForSelector('[data-screen-key="squad"]');
  });
  // N11: the squad's training focus, on TRAINING's focus strip (#1377); the pick is saved at once.
  // Then back to SQUAD for the player page.
  await step('training-focus', async (rec) => {
    if (!(await page.locator('.nrl-nav > .nrl-btn[data-screen="training"]').count())) return 'no training focus on this build';
    await navTo('training');
    await tap('[data-training-focus-strip] [data-training-focus="speed"]');
    const focus = (await save())?.training?.focus;
    if (focus !== 'speed') throw new Error(`the saved training focus is ${focus}, not speed`);
    rec.notes.push('focus Speed');
    await navTo('squad');
  });
  // N7 (#187): a card's top row opens the player page; its close returns to the Squad screen.
  await step('player-page', async (rec) => {
    const open = page.locator('[data-player-open]').first();
    if (!(await open.count())) return 'no player page on this build';
    const id = await open.getAttribute('data-player-open');
    // His name: the row's middle can be a trait chip, which says what the trait does instead (#349 S3).
    await press(open.locator('.nrl-row-name'));
    await page.waitForSelector(`[data-player-page="${id}"]`);
    await tap('[data-player-tab="deal"]'); // the deals are on the Deal tab (SuperCOOKED 37)
    const actions = await page.locator(`[data-player-page="${id}"] [data-player-action]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-player-action')));
    rec.notes.push(`player ${id}; actions ${actions.join(', ') || 'none'}`);
  });
  // The player page has no ✕ (Broadcast Quiet): its ◂ SQUAD goes back.
  await step('player-page-closed', async () => {
    if (!(await page.locator('[data-player-page]').count())) return 'skipped';
    await tap('.nrl-player-modal [data-back]');
    await page.waitForSelector('[data-player-page]', { state: 'detached', timeout: 5000 });
    await page.waitForSelector('[data-screen-key="squad"]');
  });

  // Kit designer: CLUB's Kit & colours tile (it was a button on Squad).
  await step('kit-designer', async () => { await navTo('kit'); await page.waitForSelector('.nrl-kit'); });
  await step('kit-saved', async () => {
    await tap('[data-kit-pattern="hoops"]');
    await tap('[data-kit-alt-pattern="stripes"]');
    await tap('.nrl-kit-save');
  }, { quietToasts: true });

  // The post-trial calendar can have rest weeks before the next club game.
  // Traverse them normally without letting their summaries cover the dock;
  // the upcoming match's own summary remains part of the test below.
  const reachScheduledMatch = async (rec) => {
    const closeSummary = await page.evaluate(() => sessionStorage.getItem('nrlE2eCloseSummary'));
    await page.evaluate(() => sessionStorage.setItem('nrlE2eCloseSummary', '1'));
    try {
      const at = await reachClubFixture(page, async () => {
        await closeAny();
        await goHome();
        await answerCards(rec);
        await weekAsTapped(rec);
      });
      rec.notes.push(`S${at.season} W${at.week}: scheduled fixture ${at.fixture.id}`);
    } finally {
      if (closeSummary !== '1') await page.evaluate(() => sessionStorage.removeItem('nrlE2eCloseSummary'));
    }
  };

  // A match: Advance Week hands over to the match scene (the live sim since BAK-207 Phase 4).
  await step('match-classic', async (rec) => {
    await reachScheduledMatch(rec);
    await tapAdvanceWeek();
    await page.waitForSelector('.nrl-mo-controls', { timeout: 15000 });
    await wait(3000);
  });
  // Save & exit (mid-match save): the record is written, the club comes back, and
  // Advance Week reads Resume match. The ▾ menu must not skip the week.
  await step('save-exit', async (rec) => {
    // Behind the pause button (#348 M3); the sheet holds the match.
    await tap('.nrl-mo-controls [data-pause]');
    await page.waitForSelector('.nrl-mo-sheet');
    const btn = page.locator('.nrl-mo-sheet [data-save-exit]');
    const box = await btn.boundingBox();
    if (!box) throw new Error('no Save & exit control');
    if (PHONE && (box.width < 44 || box.height < 44)) throw new Error(`Save & exit is ${Math.round(box.width)}×${Math.round(box.height)}`);
    const placed = await btn.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: window.innerWidth, h: window.innerHeight };
    });
    if (placed.left < -1 || placed.right > placed.w + 1 || placed.top < -1 || placed.bottom > placed.h + 1) {
      throw new Error(`Save & exit is off-screen (${Math.round(placed.left)}–${Math.round(placed.right)}, ${Math.round(placed.top)}–${Math.round(placed.bottom)})`);
    }
    const clock = (await page.locator('.nrl-mo-clock').textContent())?.trim();
    await wait(1200);
    const held = (await page.locator('.nrl-mo-clock').textContent())?.trim();
    if (held !== clock) throw new Error(`the clock ran on under the pause sheet (${clock} → ${held})`);
    await tap('.nrl-mo-sheet [data-save-exit]');
    await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock', { timeout: 15000 });
    const label = await playWeekLabel();
    if (label !== 'RESUME MATCH ▸') throw new Error(`PLAY WEEK reads "${label}", not RESUME MATCH ▸`);
    await tap('.nrl-hud-menu-toggle');
    await tap('.nrl-hud-menu .nrl-btn:has-text("×4 weeks")');
    await page.waitForFunction(() => [...document.querySelectorAll('.nrl-toast')].some((t) => /still on/.test(t.textContent || '')));
    const toast = (await page.locator('.nrl-toast', { hasText: /still on/ }).last().textContent())?.trim() ?? '';
    const week = await page.evaluate(() => window.__nrlState?.().week);
    rec.notes.push(`left at ${clock}; button "${label}"; week still ${week}; menu: ${toast}`);
  }, { quietToasts: true });
  await step('resume-match', async (rec) => {
    await tap('.nrl-dock [data-hud="advance"]:has-text("Resume match")');
    await page.waitForSelector('.nrl-mo-controls', { timeout: 20000 });
    await page.waitForFunction(() => {
      const t = document.querySelector('.nrl-mo-clock')?.textContent?.trim();
      return !!t && t !== '00:00';
    }, { timeout: 10000 });
    const clock = (await page.locator('.nrl-mo-clock').textContent())?.trim();
    rec.notes.push(`resumed at ${clock}`);
  });
  await step('match-fulltime', async () => {
    await skipMatch();
    await page.waitForSelector(BACK_TO_CLUB, { timeout: 15000 });
    await wait(500);
  });
  // N7 (#182): a new build waiting during a match: no bar while the match is on screen.
  let updateRaised = false;
  await step('update-held', async (rec) => {
    updateRaised = await page.evaluate(() => { if (!window.__nrlUpdateReady) return false; window.__nrlUpdateReady(); return true; });
    if (!updateRaised) return 'no update hook on this build';
    await wait(500);
    if (await page.locator('.nrl-update-toast:visible').count()) throw new Error('the update bar shows during a match');
    rec.notes.push('build raised mid-match, bar held');
  });
  await step('back-to-club', async (rec) => { await leaveMatch(); await facilitiesDrawn(rec); }, { quietToasts: true });
  // #368: the week's summary, once the club is back: it fits without scrolling, its
  // buttons take a finger, and Close puts it away. Later cards close themselves.
  await step('week-summary', async (rec) => {
    const card = page.locator('[data-week-summary]');
    if (!(await card.count())) await card.waitFor({ timeout: 5000 }).catch(() => {});
    if (!(await card.count())) return 'no weekly summary on this build';
    const fit = await page.evaluate(() => {
      const box = document.querySelector('[data-week-summary]').closest('.nrl-modal-scroll');
      return { scrolls: box.scrollHeight > box.clientHeight + 1, title: document.querySelector('[data-week-summary] h2')?.textContent };
    });
    rec.notes.push(fit.title ?? '');
    if (fit.scrolls) throw new Error('the weekly summary scrolls');
    const small = await smallestBox('[data-summary-advance], [data-summary-close]');
    if (tooSmall(small)) throw new Error(`summary buttons ${small.w}×${small.h}, under ${TOUCH_MIN}px on touch`);
    await tap('[data-summary-close]');
    await card.waitFor({ state: 'detached', timeout: 3000 });
    await page.evaluate(() => sessionStorage.setItem('nrlE2eCloseSummary', '1'));
  });
  await step('update-bar', async (rec) => {
    if (!updateRaised) return 'skipped';
    await page.waitForSelector('.nrl-update-toast', { state: 'visible', timeout: 5000 });
    await tap('.nrl-update-later');
    await page.waitForSelector('.nrl-update-toast', { state: 'hidden', timeout: 5000 });
    rec.notes.push('bar shown after Back to Club; Later dismissed it');
  });

  // N11: a plan and a goal-kicker on the Lineup screen; the half-time card changes the plan below.
  await step('lineup-plan', async (rec) => {
    await closeAny();
    await navTo('lineup');
    await page.waitForSelector('.nrl-lineup-field .nrl-pcard');
    await navTo('plan'); // MATCHDAY ▸ Game plan (#1377): a pick is kept as it is tapped, no Done
    await page.waitForSelector('[data-plan-screen]');
    if (!(await page.locator('.nrl-lineup-tac [data-tactic="grind"]').count())) return 'no tactics on this build';
    await tap('.nrl-lineup-tac [data-tactic="grind"]');
    if ((await page.locator('.nrl-lineup-tac [data-tactic="grind"]').getAttribute('aria-pressed')) !== 'true') throw new Error('Grind did not light on the plan sheet');
    await tap('[data-dock-seg="lineup"]'); // back to MATCHDAY ▸ Lineup
    await page.waitForSelector('.nrl-lineup-field .nrl-pcard');
    // Open a fit starter's card (an injured one is replaced on the day, and the kick with
    // him), then make him the goal-kicker on his Deal tab (SuperCOOKED 37).
    const fit = page.locator('.nrl-lineup-field .nrl-pcard[data-spot^="s"]:not([data-out])').first();
    const spot = await fit.getAttribute('data-spot');
    await press(fit);
    await tap('[data-player-tab="deal"]');
    if ((await page.locator('[data-player-role="kicker"]').getAttribute('aria-pressed')) !== 'true') await tap('[data-player-role="kicker"]');
    await tap('.nrl-player-modal [data-back]');
    const l = await page.evaluate(() => window.__nrlState?.().lineup ?? null);
    const slot = Number(spot.slice(1));
    if (l?.tactics?.attack !== 'grind') throw new Error(`the lineup's attack is ${l?.tactics?.attack}, not grind`);
    if (!l?.kicker || l.kicker !== l.starters[slot]) throw new Error(`the kicker is ${l?.kicker}, not ${l?.starters?.[slot]} (${spot})`);
    if (!/K/.test(await page.locator(`.nrl-pcard[data-spot="${spot}"] .nrl-pcard-tag`).textContent().catch(() => ''))) throw new Error(`no K badge on ${spot}`);
    rec.notes.push(`Grind / ${l.tactics.defence}; kicker ${l.kicker} (${spot})`);
    await closeAny();
  });

  // Live match (BAK-207 2g): the setting lives on the Fixtures screen. With it on,
  // the next match plays on the live sim and is watched through the overlay at ×8,
  // skipped to full time, and left by Back to Club; the overlay's score must be the
  // saved result. The setting stays on, so the rest of the season's matches run
  // the live sim headless. Since the switch-over (BAK-207 Phase 4) there is no
  // setting and every match is live.
  let liveOn = false;
  await step('live-toggle', async (rec) => {
    await navTo('fixtures');
    await page.waitForSelector('.nrl-league');
    // Two toggles share the class and both mention a live match (hasText is a case-insensitive
    // substring match), so pick the "Live match (beta)" label by a case-sensitive regex.
    const box = page.locator('.nrl-live-toggle', { hasText: /Live match \(beta\)/ }).first().locator('input[type="checkbox"]');
    // Since the switch-over (BAK-207 Phase 4) there is no setting: every match is live.
    if (!(await box.count())) {
      liveOn = true;
      rec.notes.push('no setting: every match is live');
      return;
    }
    await press(box);
    liveOn = await page.evaluate(() => window.__nrlState?.().settings.liveMatch === true);
    if (!liveOn) throw new Error('the live-match setting did not turn on');
    rec.notes.push('Live match (beta) on');
  });
  await step('live-match', async (rec) => {
    await goHome();
    if (!liveOn) return 'skipped: no live-match setting';
    await reachScheduledMatch(rec);
    await tapAdvanceWeek();
    await page.waitForSelector('.nrl-mo-controls', { timeout: 15000 });
    await matchSpeed(8);
    await wait(6000);
    const clock = (await page.locator('.nrl-mo-clock').textContent())?.trim();
    if (!clock || clock === '00:00') throw new Error(`the live match clock did not move (${clock})`);
    rec.notes.push(`×8, clock ${clock}`);
  });
  // Instant replay of a try (N15.5). Additive (N8's playthrough): at ×8, wait for
  // the Replay button, tap it, and check the re-sim did not block the page and
  // the clock is back where the live match left it. Noted in docs/status/2026-10-qa.md.
  // The half-time card waits for Continue (#341): a first half with no try reaches it
  // here, and this step plays the card the way half-time-plan does.
  let halfTimeDone = null;
  const halfTimeCard = () => page.locator('.nrl-mo-plan', { has: page.locator('.nrl-mo-plan-head', { hasText: 'Half-time' }) });
  async function playHalfTime(rec) {
    const card = halfTimeCard();
    // It stays up by itself: at ×8 it used to go on after 4.5 s while the coach was still reading it.
    await wait(6000);
    if (!(await card.count())) throw new Error('the half-time card closed by itself');
    const go = await untappable('.nrl-mo-plan .nrl-mo-plan-go');
    if (go) throw new Error(`the half-time card's Continue is not tappable (${go})`);
    const replay = await page.locator('.nrl-mo-replay:visible').count();
    if (replay) throw new Error('the Replay chip shows over the half-time card');
    await press(card.locator('[data-tactic="expansive"]'));
    if (!(await card.locator('[data-tactic="expansive"][data-active]').count())) throw new Error('Expansive did not light on the half-time card');
    await press(card.locator('.nrl-mo-plan-go'));
    await card.waitFor({ state: 'detached', timeout: 5000 });
    halfTimeDone = 'half-time: waited 6 s, Expansive, Continue';
    rec.notes.push(halfTimeDone);
  }
  // A hard kill before waiting for an optional try: a short scoreless match can finish during that wait.
  // Reload mid-match (no pagehide the game can trust) and Continue.
  // The same match comes back, not kick-off.
  await step('live-kill', async (rec) => {
    if (!liveOn) return 'skipped';
    if (!halfTimeDone && (await halfTimeCard().count())) await playHalfTime(rec);
    const before = (await page.locator('.nrl-mo-clock').textContent())?.trim();
    const tick = await page.evaluate(() => {
      const raw = localStorage.getItem('hoops-live-match-1');
      return raw ? JSON.parse(raw).tick : 0;
    });
    if (!(tick > 0)) throw new Error(`the live-match record has no tick (${tick})`);
    await page.reload();
    await page.waitForSelector('[data-nrl-continue-1]', { timeout: 30000 });
    await tap('[data-nrl-continue-1]');
    await page.waitForSelector('.nrl-mo-controls', { timeout: 20000 });
    await page.waitForFunction(() => {
      const t = document.querySelector('.nrl-mo-clock')?.textContent?.trim();
      return !!t && t !== '00:00';
    }, { timeout: 15000 });
    const after = (await page.locator('.nrl-mo-clock').textContent())?.trim();
    const afterTick = await page.evaluate(() => {
      const raw = localStorage.getItem('hoops-live-match-1');
      return raw ? JSON.parse(raw).tick : 0;
    });
    if (afterTick + 40 < tick) throw new Error(`resumed tick ${afterTick} is behind the kill tick ${tick}`);
    // The held week's slot keeps its earlier settings across a hard reload.
    // Restore the speed this playthrough's replay wait explicitly runs at.
    await matchSpeed(8);
    rec.notes.push(`killed at ${before} (tick ${tick}); resumed at ${after} (tick ${afterTick}); restored ×8`);
  });
  await step('try-replay', async (rec) => {
    if (!liveOn) return 'skipped';
    const btn = page.locator('.nrl-mo-replay');
    const until = Date.now() + 150000;
    let seen = false;
    while (!seen && Date.now() < until) {
      const got = await Promise.race([
        btn.waitFor({ state: 'visible', timeout: until - Date.now() }).then(() => 'replay'),
        halfTimeCard().waitFor({ timeout: until - Date.now() }).then(() => 'half-time'),
        page.locator('.nrl-mo-final').waitFor({ state: 'attached', timeout: until - Date.now() }).then(() => 'full-time'),
      ]).catch(() => null);
      if (got === 'half-time' && !halfTimeDone) await playHalfTime(rec);
      else if (got === 'replay') seen = true;
      else break;
    }
    if (!seen) {
      if (await page.locator('.nrl-mo-final').count()) return 'no try before full time';
      throw new Error('no Replay chip within 150 s of the live match');
    }
    // Docked under the scoreboard, its centre takes the tap (the old centred button slid off the finger when pressed).
    const where = await untappable('.nrl-mo-replay');
    if (where) throw new Error(`the Replay chip is not tappable (${where})`);
    // Under a sheet the chip hides and its seconds stop; back on the field it shows again (#341).
    const count = async () => (await page.locator('.nrl-mo-replay-count').textContent().catch(() => null))?.trim();
    await tap('.nrl-mo-controls [data-pause]');
    await page.waitForSelector('.nrl-mo-sheet');
    await wait(400);
    const underSheet = await count();
    if (await btn.isVisible()) throw new Error('the Replay chip shows over the pause sheet');
    await wait(1500);
    if ((await count()) !== underSheet) throw new Error(`the Replay chip's seconds ran under the sheet (${underSheet} → ${await count()})`);
    await tap('.nrl-mo-sheet .nrl-btn:has-text("Resume")');
    await btn.waitFor({ state: 'visible', timeout: 2000 });
    rec.notes.push(`chip under the sheet: hidden, held at ${underSheet} s`);
    // Full time used to hide the button (display:none). The class alone must not cover it.
    const covered = await page.evaluate(() => {
      const b = document.querySelector('.nrl-mo-replay');
      const root = document.querySelector('.nrl-match-overlay');
      if (!b || !root) return 'missing';
      root.classList.add('nrl-mo-final');
      const r = b.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const hidden = getComputedStyle(b).display === 'none' || r.height < 44;
      root.classList.remove('nrl-mo-final');
      return hidden || !(at === b || b.contains(at)) ? 'covered' : null;
    });
    if (covered) throw new Error(`Replay is not tappable with the full-time class on (${covered})`);
    // At ×8 the match runs on for a second or more between reading the clock here and the
    // click arriving, and it is back at the tapped second for only a few frames after the
    // replay. So both clocks are noted in the page: at the click, and as the replay tag comes off.
    await page.evaluate(() => {
      const root = document.querySelector('.nrl-match-overlay');
      const clock = () => document.querySelector('.nrl-mo-clock')?.textContent?.trim() ?? '';
      let was = false;
      window.__replayTap = null;
      window.__replayEnd = null;
      const onTap = (e) => {
        if (!e.target.closest?.('.nrl-mo-replay')) return;
        window.__replayTap = clock();
        window.removeEventListener('click', onTap, true);
      };
      window.addEventListener('click', onTap, true);
      const watch = new MutationObserver(() => {
        const on = root.classList.contains('nrl-mo-replaying');
        if (was && !on) {
          window.__replayEnd = clock();
          watch.disconnect();
        }
        was = on;
      });
      watch.observe(root, { attributes: true, attributeFilter: ['class'] });
    });
    await tap('.nrl-mo-replay');
    await page.waitForFunction(() => document.querySelector('.nrl-match-overlay')?.hasAttribute('data-replay-block'), null, { timeout: 15000 });
    const block = Number(await page.locator('.nrl-match-overlay').getAttribute('data-replay-block'));
    if (!Number.isFinite(block)) throw new Error(`replay block is not a number`);
    if (block >= 300) throw new Error(`replay blocked the page for ${block} ms`);
    // The overlay root is only a holder for fixed children, so it has no height and a visibility wait on `.nrl-mo-replaying` never sees it. The tag is the thing on screen.
    await page.waitForSelector('.nrl-mo-replay-tag', { timeout: 5000 });
    const tapped = await page.evaluate(() => window.__replayTap);
    if (!tapped) throw new Error('the click on Replay was not seen');
    // The eight-second footage can play over a stopped match clock. Require
    // an actual replay frame advance, while the visible tag is still showing.
    const played = await page.waitForFunction(() => {
      const replay = window.__nrlGame?.scene.getScene('Match')?.playback?.replay;
      if (!document.querySelector('.nrl-mo-replay-tag') || !replay || replay.index < 1) return null;
      const first = replay.snaps[0]?.tick;
      const current = replay.snaps[replay.index]?.tick;
      return Number.isInteger(first) && Number.isInteger(current) && current > first
        ? { first, current } : null;
    }, null, { timeout: 4000 }).then((handle) => handle.jsonValue());
    rec.notes.push(`Replay frame ticks ${played.first}→${played.current}`);
    // Back where the live match left it: the tapped second, or the next (the pause lands on a tick boundary).
    await page.waitForFunction(() => window.__replayEnd !== null, null, { timeout: 14000 });
    const after = await page.evaluate(() => window.__replayEnd);
    const secs = (c) => { const m = /^(\d+):(\d+)$/.exec(c ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
    const d = secs(after) - secs(tapped);
    if (!(d >= 0 && d <= 1)) throw new Error(`replay ended at ${after}, the live match was tapped at ${tapped}`);
    rec.notes.push(`Replay tapped at ${tapped}, live again at ${after}; main-thread block ${block} ms`);
  });
  // Coach calls (#73, 3o): COACH in the bottom row opens a tray of the calls legal now.
  // Make the first one on offer and see the COACH badge name it for the set; skipped
  // when there is no COACH button.
  await step('coach-call', async (rec) => {
    if (!liveOn) return 'skipped';
    if (!halfTimeDone && (await halfTimeCard().count())) await playHalfTime(rec);
    if (await page.locator('.nrl-mo-final').count()) return 'no set call before full time';
    if (!(await page.locator('.nrl-mo-bar [data-coach]').count())) return 'no COACH button on the match screen';
    // Look for a set call at ×1. Half-time can cover the bar between the check
    // above and this tap, so continue the match before setting the speed.
    try {
      await matchSpeed(1).catch(async (e) => {
        if (halfTimeDone || !(await halfTimeCard().count())) throw e;
        await playHalfTime(rec);
        await matchSpeed(1);
      });
    } catch (e) {
      // Natural full time can cover the speed button between the check and tap.
      if (await page.locator('.nrl-mo-final').count()) return 'no set call before full time';
      throw e;
    }
    // A call that lands names itself on the badge at once (MatchScene.makeCall), lights its tile
    // and shuts the tray a moment later (#608); one refused (the play moved on) rebuilds the rows,
    // and a tap inside 300ms of the rows changing makes no call: read it in the same task.
    // A replay can end on the half-time boundary before its sheet appears.
    // Re-check each attempt, not just once above: Continue the same real sheet
    // and keep requiring a made, lit set call and the tray's normal dismissal.
    const { call, empty, refused, finished } = await pollCoachCall({
      halfTimePending: async () => !halfTimeDone && (await halfTimeCard().count()) > 0,
      playHalfTime: () => playHalfTime(rec),
      finished: async () => (await page.locator('.nrl-mo-final').count()) > 0,
      wait,
      attemptCall: () => page.evaluate(() => {
        const coach = document.querySelector('.nrl-mo-bar [data-coach]');
        if (coach?.getAttribute('aria-expanded') !== 'true') coach?.click();
        // A locked tile can be tapped for its unlock hint, not to make a call.
        const b = [...document.querySelectorAll('.nrl-mo-calls:not([hidden]) [data-call]:not([data-locked]):not(:disabled)')]
          .find((el) => !/^(kickoff-short|kickoff-long|take-two|tap-go|fresh-legs)$/.test(el.getAttribute('data-call') ?? ''));
        if (!b) {
          // Close the tray so the next attempt sees a later tick.
          if (document.querySelector('.nrl-mo-calls:not([hidden])')) coach.click();
          return null;
        }
        b.click();
        const badge = document.querySelector('.nrl-mo-coach-badge');
        return { call: b.getAttribute('data-call'), made: badge?.getAttribute('data-state') === 'made', badge: badge?.textContent?.trim() ?? '', lit: b.hasAttribute('data-called') };
      }),
    });
    if (finished) return 'no set call before full time';
    const trayClosed = call && await page.waitForSelector('.nrl-mo-calls[hidden]', { state: 'attached', timeout: 3000 }).then(() => true, () => false);
    // Release the tray hold even if no call landed.
    await page.evaluate(() => {
      const coach = document.querySelector('.nrl-mo-bar [data-coach]');
      if (coach?.getAttribute('aria-expanded') === 'true') coach.click();
    });
    if (!call) throw new Error(refused.length ? `no call landed (${refused.slice(-3).join(', ')} refused)` : 'the tray offered no set call for 30 s');
    if (!call.lit) throw new Error(`${call.call} was made but its tile was not lit`);
    if (!trayClosed) throw new Error(`the tray stayed open after ${call.call} was made`);
    rec.notes.push(`called ${call.call}; badge reads "${call.badge}"${refused.length ? ` (${refused.length} refused first)` : ''}${empty ? `; ${empty} looks at an empty tray` : ''}`);
    await matchSpeed(8);
  });
  // N11: the half-time card comes up by itself and waits for Continue (#341); change the attack and play on.
  await step('half-time-plan', async (rec) => {
    if (!liveOn) return 'skipped';
    if (halfTimeDone) return `played earlier (${halfTimeDone})`;
    // A 9-minute half at ×8 is about 70 s, but about 105 s on a loaded machine: two runs beside
    // other work ran out of 120 s with the clock at 06:56 and 08:55 of the half. 300 s leaves room.
    await halfTimeCard().waitFor({ timeout: 300000 });
    await playHalfTime(rec);
  });
  await step('live-fulltime', async (rec) => {
    if (!liveOn) return 'skipped';
    // A match without a try can already be over after try-replay; still verify its saved result.
    if (!(await page.locator('.nrl-mo-final').count())) await skipMatch();
    await page.waitForSelector(BACK_TO_CLUB, { timeout: 20000 });
    await wait(500);
    const shown = (await page.locator('.nrl-mo-score').textContent())?.trim();
    // A live match holds the week until full time (#73), so read the live state, not the slot.
    const s = (await page.evaluate(() => window.__nrlState?.() ?? null)) ?? (await save());
    // A League career (#819) keeps its results on its competition instances; the latest is the highest slot.
    const club = s.clubId ?? 'player';
    const f = (s.competitions?.instances ?? []).flatMap((i) => i.fixtures ?? [])
      .filter((x) => x.result && (x.homeId === club || x.awayId === club))
      .reduce((a, b) => (!a || (b.slot ?? 0) >= (a.slot ?? 0) ? b : a), null);
    const saved = f?.result ? `${f.result.homeScore} – ${f.result.awayScore}` : '(no result saved)';
    rec.notes.push(`overlay ${shown}, saved ${saved}`);
    if (shown !== saved) throw new Error(`the overlay shows ${shown} but the saved result is ${saved}`);
  });
  await step('live-back-to-club', async (rec) => {
    if (!liveOn) return 'skipped';
    await leaveMatch();
    await facilitiesDrawn(rec);
  }, { quietToasts: true });

  // Play to midseason, capture the save, and check News. League rivals recruit at annual entry.
  const before = await save();
  for (let block = 0; block < 3; block++) {
    await step(`advance-block-${block + 1}`, async (rec) => {
      await answerCards(rec);
      await advanceMenu(0);
      const s = await save();
      rec.notes.push(`now S${s.season} W${s.week}, $${s.money}`);
    }, { quietToasts: true });
  }
  await step('rival-signings', async (rec) => {
    await dumpSave('mid-season', rec);
    rec.notes.push(midseasonAdvanceNote(before, await save()));
    await navTo('news');
    await page.waitForSelector('.nrl-news-list');
  });
  // N7 (#184): the next-match card, with the opponent's form. League is one sheet (ladder and
  // fixtures, 3h); the card is a preview dialog behind the fixtures' NEXT row.
  await step('next-match', async (rec) => {
    await closeAny();
    await navTo('fixtures');
    await page.waitForSelector('.nrl-league');
    const row = page.locator('[data-next-row]');
    if (!(await row.count())) return 'no NEXT row on the fixtures (no match left?)';
    await press(row.first());
    await page.waitForSelector('[data-next-match]', { timeout: 5000 });
    const card = page.locator('[data-next-match]');
    const opp = (await page.locator('[data-next-opponent]').first().textContent())?.trim().replace(/\s+/g, ' ');
    const form = await page.locator('[data-next-match] .nrl-form i').count();
    if (!opp) throw new Error('the next-match card names no opponent');
    rec.notes.push(`next: ${opp.slice(0, 60)}; ${form} form cells`);
  });
  // The ladder is on the same League sheet; its FORM column shows from 760px wide.
  await step('ladder', async (rec) => {
    await closeAny();
    await navTo('fixtures');
    await page.waitForSelector('.nrl-ladder-table');
    const form = await page.locator('.nrl-ladder-table td.nrl-ladder-form:visible').count();
    rec.notes.push(form ? `form column on ${form} rows` : 'form column hidden at this width');
    if (W >= 760 && !form) throw new Error(`no form column on the ladder at ${W}px`);
  });
  await step('rival-squad', async () => { await tap('.nrl-ladder-club'); await page.waitForSelector('.nrl-rival-squad'); });

  // Contracts: use the always-available Cash shortcut to Finance, then
  // its VIEW ▸. CLUB's tiles unlock on played League rounds, not week 12.
  await step('contracts', async () => {
    await press(page.locator('.nrl-rival-modal .nrl-screen-x'));
    await closeAny();
    await tap('button[data-hud="money"]');
    await page.waitForSelector('[data-screen-key="finance"]');
    await navTo('contracts');
    await wait(300);
  });
  await step('renewed', async (rec) => {
    const renew = page.locator('.nrl-contract-actions [data-contract-renew]:not([disabled])').first();
    if (!(await renew.count())) return 'no contract to renew';
    const label = await renew.textContent();
    await press(renew);
    rec.notes.push(`tapped ${label}`);
  });
  // Back to Finance by the Contracts sheet's ◂ FINANCE.
  await step('finance', async () => {
    await closeAny();
    await tap('[data-screen-key="contracts"] [data-back]');
    await page.waitForSelector('[data-screen-key="finance"]');
  });
  // N14.5 (#287): the Staff screen, a CLUB tile (Staff & Board). Hire the Welfare Manager, so the saves
  // dumped after this (after-rollover, live-rivals) carry a staffed club for the corpus.
  await step('staff-hire', async (rec) => {
    // Play until Staff unlocks and the Welfare Manager's actual card is affordable.
    const staffReady = async () => {
      const open = await page.evaluate(() => {
        const screens = window.__nrlState().unlocks?.screens;
        return screens === undefined || screens.includes('staff');
      });
      if (!open) return false;
      await navTo('staff');
      const card = page.locator('[data-staff-card="welfare"]');
      return !(await card.count()) || await card.isEnabled();
    };
    for (let i = 0; i < 24 && !(await staffReady()); i++) {
      await closeAny();
      await goHome();
      await answerCards(rec);
      await weekAsTapped(rec);
      await toastsGone();
    }
    if (!(await staffReady())) throw new Error('Staff remained locked or Welfare Manager unavailable after 24 played intervals');
    await navTo('staff');
    await wait(300);
    const card = page.locator('[data-staff-card="welfare"]');
    if (!(await card.count())) return 'no Staff section on this build';
    await press(card);
    const hire = page.locator('[data-staff-action="welfare"]:has-text("Hire")');
    if (!(await hire.count())) return 'the Welfare Manager is already hired';
    await hire.scrollIntoViewIfNeeded();
    await press(hire);
    await page.waitForSelector('[data-staff-action="welfare"]:has-text("Release")', { timeout: 5000 });
    const staff = await page.evaluate(() => window.__nrlState().staff);
    const welfare = staff.find((m) => m.role === 'welfare');
    if (!welfare) throw new Error('Hire tapped but no Welfare Manager in the state');
    rec.notes.push(`hired ${welfare.name}, $${welfare.wage}/wk`);
  });
  // N7 (#189): ? opens the Guide. Check Rivals, then show How Nines works.
  await step('guide-nines', async (rec) => {
    await closeAny();
    await navTo('help');
    if (!(await page.waitForSelector('[data-guide]', { timeout: 5000 }).catch(() => null))) return 'no Guide on this build';
    await tap('[data-guide-tab="ladder"]');
    const rivals = page.locator('[data-guide-page="ladder"] h3:text-is("Rivals") + p');
    await rivals.scrollIntoViewIfNeeded();
    if (!(await rivals.textContent())?.includes('At the start of a new season')) throw new Error('Rivals Guide did not explain annual recruitment');
    if (await rivals.evaluate(p => p.scrollWidth > p.clientWidth + 1)) throw new Error('Rivals Guide text overflows horizontally');
    rec.notes.push('Rivals Guide explains annual recruitment and fits');
    const topics = page.locator('.nrl-guide-back');
    if (await topics.isVisible()) await press(topics);
    await tap('[data-guide-tab="nines"]');
    await page.waitForSelector('[data-guide-page="nines"]');
    const tabs = await page.locator('[data-guide-tab]').count();
    rec.notes.push(`${tabs} Guide pages; How Nines works open`);
  });
  // A sheet has no ✕ (Broadcast Quiet): Escape closes the Guide (#1377: no home tab).
  await step('guide-closed', async () => {
    if (!(await page.locator('[data-guide]').count())) return 'skipped';
    await goHome();
    await page.waitForSelector('[data-guide]', { state: 'detached', timeout: 5000 });
  });

  // N14 (#263): the controls N7 left under 44px on a touch screen, and the League's way out
  // staying in view while the ladder scrolls. The League had a ✕ in its frame; a sheet now
  // closes from the dock (its lit tab, SEASON since #1377), so the check is that the ladder
  // scrolls inside the sheet (3h: the header row holds still) with SEASON whole and tappable.
  await step('control-sizes', async (rec) => {
    await closeAny();
    const found = [];
    // Settings is in the ⚙ menu, top right (#1377).
    await navTo('settings');
    await page.waitForSelector('.nrl-settings-modal');
    // A dialog grows in from --nrl-pop (0.97, #606): measured mid-way the toggle reads 50×43, not 52×44.
    await page.evaluate(() => {
      const m = document.querySelector('.nrl-settings-modal');
      return Promise.all([...(m?.getAnimations() ?? []), ...(m?.parentElement?.getAnimations() ?? [])].map((a) => a.finished.catch(() => {})));
    });
    const mute = await smallestBox('.nrl-audio-row input[type="checkbox"]');
    if (mute) rec.notes.push(`mute ${mute.w}×${mute.h}`);
    if (tooSmall(mute)) found.push(`Mute ${mute.w}×${mute.h}`);
    await closeAny();
    await navTo('lineup');
    // SuperCOOKED Phase 1: rows live in the swap picker, not the normal Pitch view.
    await tap('[data-swap-start]');
    await tap('.nrl-lineup-field .nrl-pcard[data-spot^="s"]');
    await page.waitForSelector('.nrl-lineup-row');
    const row = await smallestBox('.nrl-lineup-row');
    if (row) rec.notes.push(`lineup rows ${row.w}×${row.h}`);
    if (tooSmall(row)) found.push(`lineup row ${row.w}×${row.h}`);
    await closeAny();
    await navTo('fixtures');
    await page.waitForSelector('.nrl-ladder-table');
    const scrolled = await page.evaluate(() => {
      const body = document.querySelector('.nrl-league .nrl-ladder-scroll');
      const sheet = document.querySelector('.nrl-screen-region[data-screen-key] .nrl-league')?.getBoundingClientRect()
        ?? document.querySelector('.nrl-league')?.getBoundingClientRect();
      if (!body || !sheet) return { ok: false, why: 'no ladder to scroll' };
      const top = sheet.top;
      body.scrollTop = body.scrollHeight;
      const moved = Math.abs(document.querySelector('.nrl-league').getBoundingClientRect().top - top) > 1;
      const exits = ['.nrl-nav > .nrl-btn[data-screen="events"]'].map((sel) => {
        const b = document.querySelector(sel);
        const r = b?.getBoundingClientRect();
        if (!r || r.width < 1) return `${sel} missing`;
        if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) return `${sel} off screen`;
        const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        return b.contains(at) ? null : `${sel} covered by ${at?.className || at?.tagName}`;
      }).filter(Boolean);
      return { ok: !moved && !exits.length, why: [moved ? 'the sheet moved with its list' : '', ...exits].filter(Boolean).join(', ') };
    });
    rec.notes.push(scrolled.ok ? 'ladder scrolled inside the sheet; SEASON in view' : `League: ${scrolled.why}`);
    if (!scrolled.ok) found.push(`League: ${scrolled.why}`);
    await goHome();
    if (found.length) throw new Error(found.join('; '));
  });

  // Save, reload, continue. The game as it stands before the reload (live, not slot 1: a change
  // made since the last week, like the staff hire, must come back too; QA finding 21).
  const pre = await page.evaluate(() => window.__nrlState());
  await step('reload-title', async () => { await page.reload(); await page.waitForSelector('[data-nrl-continue-1]'); });
  await step('continued', async (rec) => {
    await tap('[data-nrl-continue-1]');
    await page.waitForSelector('.nrl-dock');
    await wait(800);
    const s = await page.evaluate(() => window.__nrlState());
    // What the player can change between weeks, some of it free (the kit, a card left open).
    const kept = (x) => ({
      week: x.week, money: x.money, staff: (x.staff ?? []).map((m) => m.role).join(','),
      squad: x.squad.map((p) => p.id).join(','), facilities: x.facilities.map((f) => `${f.defId}${f.level}@${f.x},${f.y}`).join(','),
      cards: x.eventDeck?.pending?.length ?? 0, kit: JSON.stringify(x.kit ?? null),
    });
    const [a, b] = [kept(pre), kept(s)];
    const lost = Object.keys(a).filter((k) => a[k] !== b[k]);
    if (lost.length) throw new Error(`changed across reload: ${lost.map((k) => `${k} ${String(a[k]).slice(0, 40)} → ${String(b[k]).slice(0, 40)}`).join('; ')}`);
    rec.notes.push(`same week ${s.week}, money, staff (${b.staff || 'none'}), squad, facilities, cards and kit after reload`);
    await facilitiesDrawn(rec);
  });

  // Play out the season: to the finals, then to season end, answering cards on the way.
  // Cards, injuries and contracts stop an advance; since N12.5 (#239) debt stops it only on
  // the crossing, a forced sale and the floor, and the season takes up to 12 calls. 24 is
  // twice that: a club stopping every week again (debt or otherwise) runs out of calls
  // and fails 'season-2'. A call that makes no progress fails at once, unless it stopped for
  // a squad short of 13 (#66): the long advance will not play a forfeit, so the week is played
  // with Advance Week, as a player with no money for signings would (QA finding 19).
  for (let i = 0; i < 24; i++) {
    const s = await save();
    if (s.season > 1) break;
    const choosing = await page.evaluate(() => window.__nrlState?.().competitions?.leagueCareer?.phase === 'next-season-choice');
    if (choosing) {
      await step('league-choice', async (rec) => { await confirmNextLeague(rec); }, { quietToasts: true });
      break;
    }
    const target = s.week < clubFinalsWeek(s) ? 1 : 2;
    const r = await step(`to-${target === 1 ? 'finals' : 'season-end'}-${i + 1}`, async (rec) => {
      await answerCards(rec);
      await advanceMenu(target);
      let now = await save();
      const stop = await page.locator('.nrl-toast').last().textContent().catch(() => '');
      rec.notes.push(`S${now.season} W${now.week} $${now.money}${stop ? ` · "${stop.trim()}"` : ''}`);
      if (weeksAdvanced(s, now) === 0 && /Only \d+ fit/.test(stop ?? '')) {
        // Not a failure, but worth seeing (finding 19): since #278 a forced sale keeps 13 fit, and
        // since #285 the Academy calls up juniors to make the side, so Advance Week plays a match.
        // A forfeit here means the squad is at SQUAD_CAP with too many hurt, or one of those regressed.
        const [fit, squad] = await page.evaluate(() => { const l = window.__nrlState(); return [l.squad.filter((p) => p.injuredWeeks <= 0).length, l.squad.length]; });
        report.findings.push(`S${now.season} W${now.week}: a long advance stopped short of 13 fit, ${fit} fit of ${squad} ($${now.money}); the week was played with Advance Week.`);
        await toastsGone();
        await weekAsTapped(rec);
        now = await save();
        rec.notes.push(`played the short week with Advance Week: S${now.season} W${now.week}`);
      }
      if (weeksAdvanced(s, now) <= 0) throw new Error(`no progress from S${s.season} W${s.week}`);
    }, { quietToasts: true });
    if (!r.ok && !r.errors) break;
  }
  await step('season-2', async (rec) => {
    const s = await save();
    if (s.season !== 2) throw new Error(`still in season ${s.season} week ${s.week}`);
    rec.notes.push(`season 2 week ${s.week}, ${s.history.length} season(s) in history, board patience ${s.boardPatience}`);
    rec.notes.push(rivalEntrySigningsNote(s));
    await dumpSave('after-rollover', rec);
  });
  // N7 (#193): the season review opens at the rollover; close it, then reopen it from History.
  await step('season-review', async (rec) => {
    const review = page.locator('[data-season-review="1"]');
    if (closePresentation !== null && !(await review.count())) {
      rec.notes.push(`seen at the year's close: ${closePresentation}`);
      return;
    }
    if (!(await review.count())) {
      if (await page.evaluate(() => (window.__nrlState?.().history ?? []).some((h) => h.review))) throw new Error('season 1 has a review but none opened at the rollover');
      return 'no season review on this build';
    }
    rec.notes.push((await review.locator('.nrl-review-finish').textContent())?.trim() ?? '');
    // #351 E2: one header row, title and History beside its way out: Carry on ▸ (a sheet has no ✕).
    await tap('[data-season-review] .nrl-review-done');
    await page.waitForSelector('[data-season-review]', { state: 'detached', timeout: 5000 });
  });
  await step('history', async () => { await navTo('history'); await wait(300); });
  await step('history-review', async (rec) => {
    const open = page.locator('.nrl-history-review').first();
    if (!(await open.count())) return 'no review link on History';
    await press(open);
    await page.waitForSelector('[data-season-review="1"]');
    await tap('.nrl-review-head .nrl-review-history');
    await page.waitForSelector('.nrl-history-review');
    rec.notes.push('season 1 review reopened from History, and back to History from its header');
  });
  await step('season-2-week-2', async (rec) => {
    // League timing: season 2 opens with trials and rest weeks, and league rounds sit on
    // their own calendar weeks. The held-week probe needs a week with a league round the
    // club plays and rival fixtures beside it, so play on (as a player would) until one is next.
    await playTrialWeeks(rec);
    let s = await page.evaluate(() => window.__nrlState());
    for (let i = 0; i < 8; i++) {
      const round = leagueRoundAt(s);
      const mine = round.some((f) => f.homeId === s.clubId || f.awayId === s.clubId);
      if (s.season === 2 && !s.preseason && mine && round.length > 1 && !round.some((f) => f.result)) break;
      await closeAny();
      await goHome();
      await answerCards(rec);
      await weekAsTapped(rec);
      s = await page.evaluate(() => window.__nrlState());
    }
    const round = leagueRoundAt(s);
    if (s.season !== 2 || s.preseason) throw new Error(`expected season 2 past its trials, got S${s.season} W${s.week} trial ${s.preseason}`);
    if (!round.length) throw new Error(`no league fixtures at S2 W${s.week}`);
    if (!round.some((f) => f.homeId === s.clubId || f.awayId === s.clubId)) throw new Error(`the club has no league game at S2 W${s.week}`);
    rec.notes.push(`S${s.season} W${s.week}: league round with ${round.length} fixtures`);
    await facilitiesDrawn(rec);
    await dumpSave('season-2', rec);
  }, { quietToasts: true });

  // #216: with rival matches on the match engine (#212) the week holds until the rival round is
  // in, which can outlast the player's match. Back at the club before then, Advance Week and its
  // menu must say so: not drop the tap, nor report weeks advanced that never were.
  await step('held-week', async (rec) => {
    await closeAny();
    await answerCards(rec);
    // The setting is in Settings, in the ⚙ menu (#350 X3; #1377).
    await navTo('settings');
    const toggle = page.locator('.nrl-rivals-toggle input[type="checkbox"]');
    if (!(await toggle.count())) return 'no rival-rounds setting on this build';
    await press(toggle);
    await closeAny();
    await page.evaluate(() => { window.__nrlWorkerDelayMs = 30000; });
    const week = await page.evaluate(() => window.__nrlState().week);
    const slotBefore = JSON.stringify(await save());
    await tapAdvanceWeek();
    // A match to skip; or, since #285's Academy call-up only past a full squad (SQUAD_CAP with too
    // many hurt), a forfeit: then the rivals alone hold the week and there is no match screen.
    const match = await page.waitForFunction(() => (document.querySelector('.nrl-mo-controls') ? 'match'
      : [...document.querySelectorAll('.nrl-toast')].some((t) => /forfeited \(\d+/.test(t.textContent ?? '')) ? 'forfeit' : null), null, { timeout: 15000 })
      .then((h) => h.jsonValue());
    if (match === 'match') {
      await skipMatch();
      await page.waitForSelector(BACK_TO_CLUB, { timeout: 30000 });
      await leaveMatch();
    } else rec.notes.push('the round forfeited (short of 13 fit at a full squad), so only the rivals hold the week');
    const held = () => page.evaluate((w) => window.__nrlState().week === w, week);
    if (!(await held())) throw new Error('the week finished before the taps: the slowed Worker did not hold it');
    // QA finding 22: the screens that save at once are live during the hold. A change now (the
    // squad's training focus) must not write the half-ticked week: slot 1 stays as the week began.
    await navTo('training'); // focus choices live on TRAINING's focus strip (#1377)
    const focus = page.locator('[data-training-focus-strip] [data-training-focus][aria-pressed="false"]').first();
    rec.notes.push(`focus → ${await focus.getAttribute('data-training-focus')} during the hold`);
    await press(focus);
    // A sheet, not a modal: closeAny leaves it up. Its lit tab closes it.
    await goHome();
    await page.waitForSelector('[data-screen-key="training"]', { state: 'detached', timeout: 5000 });
    if (!(await held())) throw new Error('the hold ended before the focus change: the slowed Worker was not slow enough');
    const slot = await save();
    if (JSON.stringify(slot) !== slotBefore) {
      throw new Error(`a change during the held week wrote it half-ticked: slot 1 at W${slot.week}, ${leagueRoundAt(slot, week).filter((f) => f.result).length} of W${week}'s league results in, $${slot.money}`);
    }
    // Record new notices even if they expire before Playwright can read them.
    await page.evaluate(() => {
      window.__nrlToastLog = [];
      const lane = document.querySelector('.nrl-toast-lane');
      const seen = new WeakSet(lane.children);
      new MutationObserver((changes) => {
        for (const { addedNodes } of changes) {
          for (const notice of addedNodes) {
            if (seen.has(notice)) continue;
            seen.add(notice);
            window.__nrlToastLog.push(notice.textContent ?? '');
          }
        }
      }).observe(lane, { childList: true });
    });
    const said = (after) => page.waitForFunction((start) => window.__nrlToastLog.slice(start).some((t) => /still being played/.test(t)), after, { timeout: 10000 });
    await tapAdvanceWeek();
    await said(0).catch(() => { throw new Error('Advance Week during the held week said nothing'); });
    if (await page.locator('.nrl-mo-controls').count()) throw new Error('Advance Week started a match while the week was held');
    // Identical notices are suppressed while the first is queued. Dismiss it and any
    // plain notices ahead of it as a player would. Action toasts keep their own timers.
    const heldToast = page.locator('.nrl-toast', { hasText: /still being played/ });
    for (const toast of await page.locator('.nrl-toast').elementHandles()) {
      if (!(await heldToast.count())) break;
      if (await toast.evaluate((el) => el.title === 'Tap to dismiss')) {
        try {
          await press(toast);
        } catch (err) {
          // The notice may have expired while the pointer was getting to it.
          if (await toast.evaluate((el) => el.isConnected)) throw err;
        }
      }
      await page.waitForFunction((el) => !el.isConnected, toast);
    }
    await heldToast.waitFor({ state: 'detached' });
    if (!(await held())) throw new Error('the hold ended before the second tap: the slowed Worker was not slow enough');
    const beforeMenu = await page.evaluate(() => window.__nrlToastLog.length);
    await advanceMenu(0);
    await said(beforeMenu).catch(() => { throw new Error('×4 weeks during the held week said nothing'); });
    if (await page.locator('.nrl-mo-controls').count()) throw new Error('×4 weeks started a match while the week was held');
    const claimed = await page.evaluate(() => window.__nrlToastLog.find((t) => /^Advanced/.test(t)));
    if (claimed) throw new Error(`×4 weeks during the held week reported "${claimed}"`);
    if (!(await held())) throw new Error('the week moved on during the hold');
    await page.waitForFunction((w) => window.__nrlState().week !== w, week, { timeout: 60000 });
    const s = await page.evaluate(() => window.__nrlState());
    const round = leagueRoundAt(s, week);
    rec.notes.push(`held at W${week}${match === 'match' ? ' after Back to Club' : ''}; both taps said so; W${s.week}, W${week}'s league round ${round.filter((f) => f.result).length}/${round.length} results`);
    if (!round.length) throw new Error(`no league fixtures at W${week}: the held-week probe checked nothing`);
    if (round.some((f) => !f.result)) throw new Error('the held round finished with fixtures unplayed');
    // A save with rival matches on the match engine, for the corpus (v13's field).
    await dumpSave('live-rivals', rec);
    // Back to the default for whatever runs next.
    await page.evaluate(() => { window.__nrlWorkerDelayMs = 0; });
    await navTo('settings');
    await press(page.locator('.nrl-rivals-toggle input[type="checkbox"]'));
    await closeAny();
  }, { quietToasts: true });

  // Settings → Import save writes the file over slot 1 and reloads to the title screen. Nothing
  // may save the game being left over it on the way out (#295's checker: the page-hide save did).
  await step('import-save', async (rec) => {
    await closeAny();
    const s = await save();
    const file = join(OUT, 'import.json');
    writeFileSync(file, JSON.stringify({ ...s, clubName: 'Imported FC' }));
    await navTo('settings');
    // Wait and tap together: a wait started alone rejects unhandled if the tap outlasts it, and
    // Node ends the whole run there (1280×800 under load, 21 Oct 23:10).
    // Import asks first (#349 E1): the file is chosen from the confirm.
    await tap('.nrl-audio-settings .nrl-btn:has-text("Import save")');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 15000 }),
      tap('.nrl-audio-settings .nrl-settings-import-go'),
    ]);
    await chooser.setFiles(file);
    await page.waitForSelector('[data-nrl-continue-1]', { timeout: 30000 });
    const slot = await save();
    if (slot?.clubName !== 'Imported FC') throw new Error(`slot 1 holds "${slot?.clubName}" after the import's reload: the game being left was saved over the import`);
    rec.notes.push(`slot 1 holds "Imported FC" at S${slot.season} W${slot.week} after the reload`);
  });
  await step('import-continued', async (rec) => {
    await tap('[data-nrl-continue-1]');
    await page.waitForSelector('.nrl-dock');
    const live = await page.evaluate(() => window.__nrlState().clubName);
    if (live !== 'Imported FC') throw new Error(`Continue opened "${live}", not the imported club`);
    rec.notes.push('Continue opened the imported club');
  });

  await browser.close();
}

try {
  await startServer();
  await play();
} catch (err) {
  report.errors.push(`script: ${err.message}`);
} finally {
  stopServer();
}
const failed = report.steps.filter((s) => !s.ok);
const layout = report.steps.filter((s) => s.layout);
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
log(`\n${report.size}${PHONE ? ' (phone)' : ' (desktop)'}: ${report.steps.length} steps, ${failed.length} failed, ${layout.length} with layout problems, ${report.errors.length} errors`);
for (const s of failed) log(`  failed: ${s.file} — ${s.notes.join('; ')}`);
for (const e of report.errors) log(`  ${e}`);
for (const f of report.findings) log(`  finding: ${f}`);
process.exit(failed.length || report.errors.length ? 1 : 0);
