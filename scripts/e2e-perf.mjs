// scripts/e2e-perf.mjs — phone performance budget (QA loop). Builds the game and
// serves it with `vite preview`, then in Chromium at 844×390 with the CPU throttled
// ×4 (CDP Emulation.setCPUThrottlingRate, a mid-range phone) times the moments that
// make or break play on a phone:
//   load → title screen; Start → grounds (BootScene paints what the first frame needs); a week
//   advance (the hand-off to the match scene, then Skip to full time and Back to
//   Club); ×4 advances (the tick pipeline, per week); "to finals" and "to season
//   end" (the rollover); the frame rate on the grounds; and the bundle size.
//   Between the hand-off and Skip, the driver plays the match at ×4 for 15 s, then ×2 and
//   ×1 for 10 s each, checks each window is real play at that speed (the sim's ticks, not the
//   scoreboard clock, which stops for a try), and reads every frame interval: the longest
//   (N15.3: the plan's goal is no frame over 100 ms), the p95, the mean and how many went
//   over 100 ms (#1708, #646: sustained playback, not just pauses).
// Clicks are dispatched from inside the page and timed with performance.now(), so
// a synchronous handler (the week tick) is measured on its own, without the test
// driver's overhead; the async moments (scene hand-offs, the first paint, and since
// N10.2 the multi-week advance, which yields between weeks) are timed from the
// click to the condition. One "to finals" run also times a tap on the League tab made
// while it is under way, from the touch's timestamp to its click handler. Writes
// e2e-output/perf/perf.json and prints a markdown table (the budget rows in
// docs/status/2026-10-qa.md come from it).
//
// Each moment also gets its longest main-thread block: the longest Long Task
// (PerformanceObserver 'longtask', installed before the page loads) that started
// inside it, or the click handler's own time if that is longer. A block is how long
// the page could not paint or take a tap.
// Advance diagnostics use the same actions and report the elapsed time, weeks,
// stop, prompt checks, match worker reply and throttle, long tasks and Web Storage.
//
// A Worker's replies are held back so its wall time is ×throttle too (CDP throttling
// never reaches a Worker; QA finding 11).
//
// With --budget (N10 item 1, #219) the moments are checked against
// scripts/perf-budget.json (or the file given) and the run fails when one is over;
// report.json and report.md carry every metric, its budget and the verdict. Exit 1
// if the game broke on the way, or with --budget if a budget was missed. The rows
// under `warn` (the bundle's gzipped size) are reported, and annotated as a GitHub
// warning when over, but never fail the run. (With E2E_URL there is no build to measure.)
//
//   npm run e2e:perf
//   npm run e2e:perf -- --budget              (fail on a missed budget; the nightly QA job)
//   npm run e2e:perf -- --budget my.json      (another budget file)
//   npm run e2e:perf -- --throttle 1          (no throttling, for a baseline)
//   npm run e2e:perf -- --dpr 3               (a 3× screen; the default is a 2× phone, #627)
//   CHROMIUM_PATH=/path/to/chrome npm run e2e:perf
//   E2E_URL=http://localhost:5173/ npm run e2e:perf
//
// --native (#1708) measures the build the Android and iPhone apps ship instead: built
// with NRL_NATIVE=1 and obfuscated by scripts/obfuscate-dist.mjs, as `build:android`
// does, then served the same way. It stops after the match playback windows (the app's
// frame rate is what the web build never showed) and checks the budget file's
// `native.budgets`; its output goes to e2e-output/perf-native. When a web run of the
// same commit has left e2e-output/perf/report.json (the QA job runs it first), the
// native run also reports each window's mean frame interval against the web build's
// (`match2xMeanVsWeb`, …): the same runner, minutes apart, so a cost only the native
// build carries shows however fast or slow the runner is. A Capacitor plugin that
// has no web version ("Not implemented on web.") and the app icon the native build
// leaves out are expected in a desktop browser: they are counted in the report, not
// errors. Every other console error still fails the run.
//
//   npm run e2e:perf -- --native --budget
//   E2E_URL=http://localhost:4199/ npm run e2e:perf -- --native   (a native build served elsewhere)
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { bundleSize, reportBundle } from './bundle-size.mjs';
import { ADVANCE_PROMPTS, clubFinalsWeek, passAdvancePrompts, reachClubFixture } from './e2e-calendar.mjs';
import { weeksAdvanced } from './e2e-week-count.mjs';
import { advanceProfileMarkdown, installAdvanceProfile } from './e2e-perf-advance.mjs';
import { frameStats, playbackSample } from './e2e-perf-playback.mjs';
import { openInbox, toGrounds } from './e2e-webkit/common.mjs';
import { confirmStartingLeague, setupStep } from './e2e-webkit/newClub.mjs';
import { HOST, requireFreePort, startPreview } from './lib/previewServer.mjs';

const argv = process.argv.slice(2);
const flag = (name, dflt) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : dflt);
const THROTTLE = Number(flag('throttle', 4));
// The screen's pixel density: the canvas renders at it (#627), so it sets the fill rate.
const DPR = Number(flag('dpr', 2));
// --budget alone means the checked-in file (next to this script); --budget <file> another one.
const budgetArg = argv.includes('--budget') ? argv[argv.indexOf('--budget') + 1] : undefined;
const BUDGET = argv.includes('--budget')
  ? (budgetArg && !budgetArg.startsWith('--') ? budgetArg : fileURLToPath(new URL('./perf-budget.json', import.meta.url)))
  : null;
// Read it now, so a bad path or bad JSON fails before the ten-minute run, not after it.
const budgetFile = BUDGET ? JSON.parse(readFileSync(BUDGET, 'utf8')) : null;
const NATIVE = argv.includes('--native');
const OUT_ROOT = process.env.E2E_OUT ?? 'e2e-output';
const OUT = join(OUT_ROOT, NATIVE ? 'perf-native' : 'perf');
const DIST = join(OUT_ROOT, NATIVE ? 'dist-native' : 'dist');
const PORT = Number(process.env.E2E_PORT ?? 4198);
const EXTERNAL = process.env.E2E_URL;
const BASE = `${EXTERNAL ?? `http://${HOST}:${PORT}/`}?e2e`;
const CHROMIUM = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const W = 844, H = 390;
// Title derives the career seed from Date.now(). Pin Date only; browser timers,
// performance.now() and the simulation run normally.
const CAREER_DATE = Date.parse('2026-11-27T00:00:00Z');
/**
 * The match playback windows between the hand-off and Skip, in order: ×4 from kick-off
 * (N15.3's window), then ×2 (#646 asks for its p95) and ×1, the speed a match starts at (#1708).
 */
const PLAY_WINDOWS = [
  { speed: 4, ms: 15000, key: 'match' },
  { speed: 2, ms: 10000, key: 'match2x' },
  { speed: 1, ms: 10000, key: 'match1x' },
].map((w) => ({ ...w, moment: `match play at ×${w.speed} (${w.ms / 1000} s): longest frame` }));
/**
 * Console errors a native build is expected to raise in a desktop browser (--native).
 * Each is matched on its text or the failing resource's URL, and counted in the report.
 */
/**
 * How long the hand-off may take to show the match controls. The native build's is far
 * slower here (3-15 s on the hosted runner against under 1 s for the web build; its
 * Worker chunks keep their string array and each Worker reply is held back ×throttle),
 * and it has no budget row, so the native run waits longer rather than fail before the
 * playback it is for.
 */
const HANDOFF_TIMEOUT_MS = NATIVE ? 60000 : 15000;
const NATIVE_EXPECTED_ERRORS = [
  { why: 'a Capacitor plugin with no web version', test: (text) => text.includes('Not implemented on web.') },
  { why: 'the app icon the native build does not ship (/icons/icon-192.png)', test: (_text, url) => /\/icons\/icon-192\.png$/.test(url ?? '') },
];

// Before writing anything: the run that has the port may be this checkout's, using the same folders (#1773).
if (!EXTERNAL) await requireFreePort(PORT).catch((err) => { console.error(err.message); process.exit(1); });
mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log(...a);

// ── Server ────────────────────────────────────────────────────────────────────
let server = null;
async function startServer() {
  if (EXTERNAL) return;
  const step = (what, cmd, args, env = {}) => new Promise((res, rej) => {
    const b = spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
    b.on('exit', (code) => (code === 0 ? res() : rej(new Error(`${what} failed (${code})`))));
  });
  log(NATIVE ? 'building the native app bundle (NRL_NATIVE=1, obfuscated)…' : 'building…');
  await step('vite build', 'npx', ['vite', 'build', '--outDir', DIST, '--emptyOutDir', '--logLevel', 'warn'],
    { VITE_E2E_ADVANCE_PROBE: '1', ...(NATIVE ? { NRL_NATIVE: '1' } : {}) });
  // The same obfuscation build:android and build:ios run, over this build's assets.
  if (NATIVE) await step('obfuscate-dist', 'node', [fileURLToPath(new URL('./obfuscate-dist.mjs', import.meta.url)), join(DIST, 'assets')]);
  const preview = startPreview({ dist: DIST, port: PORT });
  server = preview.server;
  await preview.ready;
}
function stopServer() {
  if (server) try { process.kill(-server.pid); } catch { /* gone */ }
}
// The preview is detached, so an interrupt does not reach it: stop it on any exit.
// (common.mjs, imported above, turns SIGINT and SIGTERM into an exit.)
process.on('exit', stopServer);

// ── Measurements ───────────────────────────────────────────────────────────────
/** The commit measured, so the native run only compares itself with a web run of the same code. */
const COMMIT = (() => {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null; }
  catch { return null; }
})();
const result = { build: NATIVE ? 'native' : 'web', commit: COMMIT, throttle: THROTTLE, size: `${W}x${H}`, dpr: DPR, timings: {}, playback: {}, advanceDiagnostics: [], errors: [], expectedErrors: {}, bundle: null };
/** A console or page error: an expected one (--native) is counted, any other fails the run. */
function pageError(text, url) {
  const expected = NATIVE && NATIVE_EXPECTED_ERRORS.find((e) => e.test(text, url));
  if (expected) result.expectedErrors[expected.why] = (result.expectedErrors[expected.why] ?? 0) + 1;
  else result.errors.push(text);
}
let page;
// Return only the fields the driver checks. CDP's serialization of a whole
// career was itself a renderer long task inside the measured advance window.
const state = () => page.evaluate(() => {
  const s = window.__nrlState?.();
  if (!s) return null;
  const { season, week, preseason, money, weather, competitions } = s;
  const league = competitions?.leagueCareer;
  const leagueId = league?.accepted?.quote.definitionInstanceId;
  const instance = competitions?.instances.find(i => i.id === leagueId);
  return { season, week, preseason, money, weather,
    cardWeek: !!s.cardWeek,
    weekSummaryEnabled: s.settings.weekSummary !== false,
    pendingDecisions: s.eventDeck?.pending?.length ?? 0,
    competitions: competitions && {
      calendar: { elapsedIntervals: competitions.calendar?.elapsedIntervals },
      leagueCareer: league && { phase: league.phase, accepted: league.accepted && { quote: { definitionInstanceId: leagueId } } },
      instances: instance ? [{ id: instance.id, definition: { stages: instance.definition.stages.map(({ kind, slotIds }) => ({ kind, slotIds })) } }] : [],
    },
  };
});
const wait = (ms) => page.waitForTimeout(ms);
// The payout deliberately holds other notices. Let clearDialogs handle it first.
const toastsGone = () => page.waitForFunction(() => document.body.classList.contains('nrl-week-start-focus')
  || !document.querySelector('.nrl-toast'), null, { timeout: 8000 }).catch(() => {});

/**
 * On a failure: a screenshot and the HTML of every open modal (a dialog-region card,
 * a sheet) into e2e-output/perf, named for the moment, so the next red run says what
 * was on screen. Best effort: never throws.
 */
async function diagnose(tag) {
  if (!page) return;
  const slug = tag.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'failure';
  try {
    const context = await page.evaluate(() => ({
      season: window.__nrlState?.()?.season, week: window.__nrlState?.()?.week,
      screen: document.querySelector('.nrl-screen-region > *')?.className,
      prompt: document.querySelector('.nrl-modal, [data-contract-expiry-continue], [data-week-start]')?.textContent?.trim().slice(0, 200),
    }));
    log('  failed at', context);
    await page.screenshot({ path: join(OUT, `failure-${slug}.png`) });
    const html = await page.evaluate(() => [...document.querySelectorAll('.nrl-modal-backdrop')]
      .map((b) => `<!-- ${b.className}; modal: ${b.querySelector('.nrl-modal')?.className ?? 'none'} -->\n${b.outerHTML}`).join('\n\n'));
    writeFileSync(join(OUT, `failure-${slug}-modals.html`), html || '<!-- no modal open -->\n');
    log(`  diagnostics: ${join(OUT, `failure-${slug}.png`)}, ${join(OUT, `failure-${slug}-modals.html`)}`);
  } catch { /* the page is gone */ }
}

/** The page's clock: [its time origin, ms since then], or null between pages. */
const pageNow = () => page.evaluate(() => [performance.timeOrigin, performance.now()]).catch(() => null);

/**
 * The longest Long Task that started in [from, to] on the page's clock, in ms (0 if
 * none). Entries the observer has not delivered yet are taken first, so a task that
 * ended just before the read still counts. Reuse this read for any advance profile.
 */
const pageTiming = (from, to, advance) => page.evaluate(({ from, to, advance }) => {
  for (const e of window.__nrlLongObs?.takeRecords() ?? []) window.__nrlLongTasks.push([e.startTime, e.duration]);
  const tasks = window.__nrlLongTasks ?? [];
  const longestMs = Math.round(tasks.reduce((m, [start, dur]) => (start >= from && start <= to ? Math.max(m, dur) : m), 0));
  let profile = null;
  if (advance) {
    try { profile = window.__nrlAdvanceProfile?.read(window.__nrlLongObs ? tasks : undefined); }
    catch { /* an unavailable profile must not discard the budget's longest block */ }
  }
  return { longestMs, profile };
}, { from, to, advance });

/** The longest click handler timed by clickTimed during the current moment. */
let handlerMax = 0;

/**
 * Time `fn` (ms, wall clock); record it under `name` with any notes and the moment's
 * longest main-thread block. A number returned by `fn` replaces the wall clock.
 */
async function timed(name, fn) {
  const t0 = Date.now();
  handlerMax = 0;
  const p0 = await pageNow();
  let notes, inPage, advance;
  try {
    const r = await fn();
    if (typeof r === 'number') inPage = r;
    else if (r && typeof r === 'object') ({ ms: inPage, notes, advance } = r);
    else notes = r;
  } catch (err) { result.errors.push(`${name}: ${err.message.split('\n')[0]}`); notes = 'FAILED'; await diagnose(name); }
  const ms = inPage ?? Date.now() - t0;
  const p1 = await pageNow();
  // A navigation inside the moment starts a new page clock: count from its start.
  const from = p0 && p1 && p0[0] === p1[0] ? p0[1] : 0;
  const observed = p1 === null ? null : await pageTiming(from, p1[1], !!advance).catch(() => null);
  const blockMs = Math.max(handlerMax, observed?.longestMs ?? 0);
  result.timings[name] = { ms, blockMs, ...(notes ? { notes } : {}) };
  if (advance) result.advanceDiagnostics.push({ moment: name, elapsedMs: ms, weeks: advance.weeks, promptMs: advance.promptMs, profile: observed?.profile ?? null });
  log(`${String(ms).padStart(6)} ms  ${name}  [block ${blockMs} ms]${notes ? `  (${notes})` : ''}`);
  return ms;
}

/**
 * Click the nth element matching `selector` (optionally the one whose text is `text`)
 * from inside the page and return how long its handlers ran, in ms: the cost of a
 * synchronous handler such as the week tick, without the driver's own overhead.
 */
const clickTimed = async (selector, { nth = 0, text, profileAdvance = false } = {}) => {
  const ms = await page.evaluate(({ selector, nth, text, profileAdvance }) => {
    const all = [...document.querySelectorAll(selector)].filter((e) => !text || e.textContent?.trim() === text);
    const el = all[nth];
    if (!el) throw new Error(`no ${selector}${text ? ` "${text}"` : ''}`);
    if (profileAdvance) window.__nrlAdvanceProfile?.start();
    const t0 = performance.now();
    el.click();
    return Math.round(performance.now() - t0);
  }, { selector, nth, text, profileAdvance });
  handlerMax = Math.max(handlerMax, ms);
  return ms;
};

/**
 * Set when an advance has ended (Back to Club, each run): the weekly summary card
 * (#368, src/ui/weekSummary.ts) is due. It opens in the shared dialog region once
 * the club is back and nothing is in its way (a decision card, a sheet), up to one
 * 400 ms poll later, and its backdrop takes every tap meant for the chip or the dock.
 */
let summaryDue = false;

/**
 * Close every dialog-region modal that is not a decision card, and wait until its
 * backdrop is gone: before any tap on the decisions chip or the dock, and before each
 * timed advance, so a run starts from the bare grounds and the mid-run tap probe hits
 * the SEASON tab. Never inside a timed moment. The notice is mode-specific: Card Week
 * owns a summary modal, while Standard League owns a Week Start receipt.
 */
async function clearDialogs() {
  const card = page.locator('.nrl-event-card');
  const region = page.locator('.nrl-modal-backdrop.nrl-dialog-region').filter({ hasNot: card });
  // weekSummary.ts retries a held notice every 400 ms. During the payout itself
  // the receipt has no DOM node yet, but the grounds already own the focus.
  const heldBy = '.nrl-event-card, .nrl-screen-region, .nrl-placebar:not([hidden]), .nrl-hud-menu:not([hidden]), [data-nav-more][aria-expanded="true"]';
  for (let i = 0; i < 5; i++) {
    if (!(await region.count())) {
      if (!summaryDue) return;
      const s = await state();
      if (!s?.weekSummaryEnabled) { summaryDue = false; return; }
      const selector = s.cardWeek ? '[data-week-summary]' : 'body.nrl-week-start-focus, [data-week-start]';
      const notice = page.locator(`${selector}, ${heldBy}, .nrl-dialog-region.nrl-modal-backdrop`).first();
      try { await notice.waitFor({ state: 'attached', timeout: 1500 }); }
      catch (error) {
        if (error.name !== 'TimeoutError') throw error;
        log('  (weekly notice absent or already dismissed)');
        summaryDue = false;
        return;
      }
      if (await page.locator(heldBy).count()) {
        log('  (weekly notice held behind a prompt or active screen)');
        return;
      }
      if (!(await region.count())) {
        if (!s.cardWeek) {
          await page.evaluate(() => {
            // Tapping the grounds finishes the payout. Tapping the receipt itself
            // dismisses it without choosing the optional Spend action.
            if (document.body.classList.contains('nrl-week-start-focus') && !document.querySelector('[data-week-start]')) document.body.click();
            document.querySelector('[data-week-start]')?.click();
          });
          await page.locator(selector).first().waitFor({ state: 'detached', timeout: 5000 });
          log('  (closed Standard Week Start receipt)');
        }
        summaryDue = false;
        return;
      }
    }
    const backdrop = region.first();
    // Held by handle: the wait below is for this backdrop, not whatever opens next.
    const handle = await backdrop.elementHandle();
    const kind = await backdrop.locator('.nrl-modal').first().getAttribute('class').catch(() => null);
    // The weekly summary's Close, else the modal's ✕ or Close, else the backdrop itself (it closes on a tap).
    const summary = backdrop.locator('[data-summary-close]');
    const close = backdrop.locator('.nrl-screen-x').or(backdrop.getByRole('button', { name: /^close$/i }));
    if (await summary.count()) await summary.first().tap();
    else if (await close.count()) await close.first().tap();
    else await backdrop.tap({ position: { x: 4, y: 4 } });
    await page.waitForFunction((el) => !el.isConnected, handle, { timeout: 10000 });
    await handle.dispose();
    log(`  (closed ${kind ?? 'a dialog'} before the next tap)`);
    if (kind?.includes('nrl-summary-modal')) summaryDue = false;
  }
  throw new Error('a dialog-region modal kept reopening');
}

/** Answer every waiting decision card (choice 0) so a multi-week advance can run. */
async function answerCards() {
  await clearDialogs();
  const card = page.locator('[data-decisions] [data-event-id]').first();
  if (!(await card.count()) && (await state())?.pendingDecisions) {
    // The inbox button toggles. Opening it twice used to close News at week 12.
    await openInbox(page);
    const needs = page.locator('[data-news-needs]');
    await needs.waitFor();
    // Expired events can still be in the deck without an actionable choice.
    if (await needs.getAttribute('data-news-needs-none') === null) {
      await needs.locator('[data-decisions-open]').tap();
      await card.waitFor({ timeout: 10000 });
    }
  }
  let n = 0;
  while (await card.count()) {
    if (n >= 50) throw new Error('Decision prompts did not clear after 50 choices');
    const id = await card.getAttribute('data-event-id');
    await card.locator('[data-event-choice="0"]').tap();
    // A choice can queue a follow-up immediately, leaving the count unchanged.
    await page.waitForFunction(answered => {
      const deck = window.__nrlState?.()?.eventDeck;
      return deck && !deck.pending.some(ev => ev.id === answered);
    }, id, { timeout: 10000 });
    n++;
  }
  await clearDialogs();
  // Return to the bare grounds so a weekly receipt can appear before timing.
  if (await page.locator('.nrl-screen-region[data-screen-key="news"]').count()) {
    await toGrounds(page);
    await clearDialogs();
  }
  return n;
}

/**
 * One multi-week advance (menu index 0 = ×4, 1 = to finals, 2 = to season end).
 * Since N10.2 the run yields a frame between weeks, so this times the click to the
 * end of the run (the dock drops data-advancing); the moment's block column is the
 * longest week. With `probe`, a tap on the SEASON tab while the run is under way is
 * timed to its screen (the page answering mid-run) and the progress line read.
 * Returns { ms, weeks, promptMs, tapMs?, label? }.
 */
async function advance(index, { probe = false } = {}) {
  const before = await state();
  await clickTimed('.nrl-hud-menu-toggle');
  const t0 = Date.now();
  await clickTimed('.nrl-hud-menu-item', { nth: index, profileAdvance: true });
  const promptStart = performance.now();
  await passAdvancePrompts(page, (prompt) => prompt.tap(), before);
  const promptMs = Math.round(performance.now() - promptStart);
  let tapMs, label, probeMs = 0;
  // Read the progress line in the same breath as checking the run is still going.
  const running = probe ? await page.evaluate(() => (document.querySelector('.nrl-dock[data-advancing]') ? document.querySelector('.nrl-dock-advance-label')?.textContent?.trim() || 'running' : null)) : null;
  if (running !== null) {
    const p0 = Date.now();
    label = running;
    // Timed inside the page, from the touch's own timestamp to its click handler:
    // the driver's tap() waits for two steady frames, and a frame now holds a week.
    const box = await page.locator('.nrl-nav .nrl-btn[data-screen="events"]').boundingBox();
    await page.evaluate(() => {
      window.__nrlTapDelay = undefined;
      document.addEventListener('click', (e) => { window.__nrlTapDelay = Math.round(performance.now() - e.timeStamp); }, { capture: true, once: true });
    });
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction(() => window.__nrlTapDelay !== undefined, null, { polling: 50, timeout: 60000 });
    tapMs = await page.evaluate(() => window.__nrlTapDelay);
    await page.waitForSelector('.nrl-screen-region');
    await page.screenshot({ path: join(OUT, 'advancing.png') });
    probeMs = Date.now() - p0; // the probe's own driver time is not the run's
  }
  await page.waitForFunction(() => {
    if (document.querySelector('.nrl-dock[data-advancing]')) return false;
    window.__nrlAdvanceProfile?.end();
    return true;
  }, null, { timeout: 240000 });
  const ms = Date.now() - t0 - probeMs;
  // A sheet has no ✕ (Broadcast Quiet): its lit tab again closes the SEASON sheet the probe opened (#1377).
  if (probe) await page.evaluate(() => document.querySelector('.nrl-nav > .nrl-btn[aria-current="page"]')?.click());
  const after = await state();
  const weeks = weeksAdvanced(before, after);
  if (weeks > 0) summaryDue = true;
  return { ms, weeks, promptMs, ...(tapMs !== undefined ? { tapMs, label } : {}) };
}

async function run() {
  const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--use-gl=swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true });
  // CDP throttling slows the page but not a Worker (QA finding 11, #216). From N10.3 the
  // fast-forwarded match plays in one, so each Worker reply is held back (throttle − 1) ×
  // the observed post-to-reply time.
  await ctx.addInitScript(installAdvanceProfile, THROTTLE);
  // Every Long Task from the first script on, for the block column.
  await ctx.addInitScript(() => {
    new MutationObserver(() => {
      document.querySelector('.nrl-mo-restart [data-restart-lane="middle"]')?.click();
      document.querySelector('.biff[data-mode=intro] [data-hb-skip], .biff[data-mode=result] [data-hb-continue]')?.click();
    }).observe(document, { childList: true, subtree: true, attributeFilter: ['data-mode'] });
    window.__nrlLongTasks = [];
    try {
      if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) return;
      const observer = new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__nrlLongTasks.push([e.startTime, e.duration]); });
      observer.observe({ type: 'longtask', buffered: true });
      window.__nrlLongObs = observer;
    } catch { /* no Long Tasks API: the handler times still count */ }
  });
  page = await ctx.newPage();
  await page.addInitScript((careerDate) => {
    const now = Date.now;
    Date.now = () => careerDate;
    window.__nrlRestoreClock = () => { Date.now = now; delete window.__nrlRestoreClock; };
  }, CAREER_DATE);
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => pageError(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') pageError(`console: ${m.text()}`, m.location()?.url); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });

  await timed('load → title', async () => {
    await page.goto(BASE);
    await page.waitForSelector('[data-nrl-clubname]');
    const t = await page.evaluate(() => Math.round(performance.now()));
    return `${t} ms since navigation start in-page`;
  });
  // The new club's Club and Start steps (SuperCOOKED 13, 14), outside the timings.
  await page.evaluate(() => window.__nrlRestoreClock());
  await setupStep(page, 1);
  await page.fill('[data-nrl-clubname]', 'Budget FC');
  await setupStep(page, 2);
  await timed('Start → grounds (textures painted, HUD up)', async () => {
    await page.waitForFunction(() => !document.querySelector('[data-nrl-start]')?.disabled);
    await clickTimed('[data-nrl-start]');
    await page.locator('[data-nrl-league-selection]').waitFor({ timeout: 60000 });
    await page.locator('[data-nrl-league-confirm]').click();
    await page.locator('[data-nrl-league-selection]').waitFor({ state: 'detached', timeout: 60000 });
    await page.locator('[data-expansion-work]').tap();
    await page.waitForFunction(() => document.querySelector('.nrl-dock') && window.__nrlGame?.scene.isActive('Grounds'));
  });
  if (await page.locator('.nrl-tutorial-skip').count()) await page.locator('.nrl-tutorial-skip').tap();
  await wait(500);
  await timed('grounds frame rate (3 s)', async () => {
    const fps = await page.evaluate(() => new Promise((res) => {
      let n = 0; const t0 = performance.now();
      const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res(Math.round(n / ((performance.now() - t0) / 1000))); };
      requestAnimationFrame(tick);
    }));
    result.timings['grounds fps'] = { fps };
    return `${fps} fps`;
  });
  await page.screenshot({ path: join(OUT, 'grounds.png') });

  // Walk to a scheduled club game instead of counting an idle week as a slow handoff.
  const at = await reachClubFixture(page, async () => {
    await answerCards();
    const before = await state();
    await clickTimed('.nrl-dock [data-hud="advance"]');
    await passAdvancePrompts(page, (prompt) => prompt.tap(), before);
    await page.waitForFunction((w) => window.__nrlState()?.week !== w, before.week, { timeout: 15000 });
    summaryDue = true;
    await toastsGone();
  });
  await answerCards();
  result.fixture = { id: at.fixture.id, week: at.week, opponent: at.opponent, weather: at.weather, seed: at.seed };

  let ready = false;
  await timed('Advance Week → match scene (hand-off)', async () => {
    // In-page timing avoids the driver's next polling round trip. If an entry
    // or decision reminder asks first, the commit is its Continue action, not
    // opening the dialog. Measure through the first interactive control frame.
    let selector = '.nrl-dock [data-hud="advance"]';
    for (let i = 0; i < 5; i++) {
      const driverStart = performance.now();
      const read = await page.evaluate(({ selector, prompts, timeoutMs }) => {
        const button = document.querySelector(selector);
        if (!button) throw new Error(`no advance control: ${selector}`);
        const start = performance.now();
        button.click();
        const handler = Math.round(performance.now() - start);
        return new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('no interactive match controls after the advance')), timeoutMs);
          function tick() {
            const next = document.querySelector(prompts);
            if (next) {
              clearTimeout(timeout);
              resolve({ handler, prompt: prompts.split(', ').find((s) => next.matches(s)) });
              return;
            }
            const pause = document.querySelector('.nrl-mo-controls [data-pause]');
            const box = pause?.getBoundingClientRect();
            if (box?.width && box.height && pause.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) {
              clearTimeout(timeout);
              resolve({ handler, ms: Math.round(performance.now() - start) });
              return;
            }
            requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });
      }, { selector, prompts: ADVANCE_PROMPTS, timeoutMs: HANDOFF_TIMEOUT_MS });
      handlerMax = Math.max(handlerMax, read.handler);
      if (read.prompt) { selector = read.prompt; continue; }
      ready = true;
      const driverReturn = Math.round(performance.now() - driverStart);
      return { ms: read.ms, notes: `committing handler ${read.handler} ms; driver return ${driverReturn} ms` };
    }
    throw new Error('advance prompts did not reach a match');
  });
  if (!ready) throw new Error('first match handoff was not measured');
  result.fixture.weather = (await state()).weather ?? 'clear';
  log(`  (fixture ${at.fixture.id}, S${at.season} W${at.week}, ${at.opponent}, ${result.fixture.weather}, seed ${at.seed})`);
  await page.screenshot({ path: join(OUT, 'match.png') });
  // Each window starts in the same task as its speed change, through the real speed
  // control, so no play is spent between the two (the ×4 window starts at kick-off).
  // The sampler checks the button and the runner, pauses and the sim's own ticks.
  for (const w of PLAY_WINDOWS) {
    await timed(w.moment, async () => {
      const r = await page.evaluate(({ speed, ms }) => {
        const control = document.querySelector('.nrl-mo-controls .nrl-mo-speed');
        if (!control?.getClientRects().length || control.disabled) throw new Error('match speed control unavailable');
        for (let i = 0; i < 4 && control.dataset.speed !== String(speed); i++) control.click();
        if (control.dataset.speed !== String(speed)) throw new Error(`match speed control did not reach ×${speed}`);
        return new Promise((res) => {
          const t0 = performance.now();
          let last = t0;
          const intervals = [];
          const clock = () => document.querySelector('.nrl-mo-clock')?.textContent?.trim() ?? '';
          const shown = () => document.querySelector('.nrl-mo-controls .nrl-mo-speed')?.getAttribute('data-speed') ?? '';
          const blocked = () => [...document.querySelectorAll('.nrl-mo-plan, .nrl-mo-sheet, .nrl-mo-ft, .nrl-modal, .nrl-event-card, [data-contract-expiry-continue]')]
            .some(el => el.getClientRects().length > 0);
          const match = window.__nrlGame.scene.getScene('Match');
          const playback = match.playback;
          const suspended = () => document.hidden || blocked() || match.playback !== playback || shown() !== String(speed) || playback.getSpeed() !== speed;
          const startClock = clock(), startSpeed = shown(), startTick = playback.tick;
          // The runner's speed counts only on frames that played a tick.
          let lastTick = startTick, peakRunnerSpeed = 0, paused = suspended();
          const tick = (t) => {
            intervals.push(t - last);
            last = t;
            const now = playback.tick;
            if (now > lastTick) peakRunnerSpeed = Math.max(peakRunnerSpeed, playback.runSpeed);
            lastTick = now;
            if (suspended()) paused = true;
            if (t - t0 < ms) requestAnimationFrame(tick);
            else res({ intervals, startClock, endClock: clock(), startTick, endTick: now,
              startSpeed, endSpeed: shown(), elapsedMs: t - t0, peakRunnerSpeed, paused });
          };
          requestAnimationFrame(tick);
        });
      }, { speed: w.speed, ms: w.ms });
      const { intervals, ...window } = r;
      const sample = playbackSample({ requestedSpeed: w.speed, ...window });
      const frames = frameStats(intervals);
      result.playback[w.key] = { ...sample, ...frames };
      // An invalid window is not a measurement: the moment fails and its budget rows read "not measured".
      if (!sample.valid) throw new Error(`invalid ×${w.speed} playback sample (${sample.reasons.join('; ')}) ${JSON.stringify({ ...sample, ...frames })}`);
      return { ms: frames.longestMs, notes: `${frames.frames} frames, ${frames.fps} fps, p95 ${frames.p95Ms} ms, ${frames.over100} over 100 ms, clock ${r.startClock} → ${r.endClock}, ${sample.simSeconds} s simulated` };
    });
  }
  await page.screenshot({ path: join(OUT, 'match-play.png') });
  // The native run is for the app's frame rate: it ends with the playback windows.
  if (NATIVE) {
    await browser.close();
    return;
  }
  // Skip is in the pause sheet (#348 M3); the timing starts at the sheet's Skip.
  await clickTimed('.nrl-mo-controls [data-pause]');
  await page.waitForSelector('.nrl-mo-sheet [data-skip]');
  await timed('Skip → full time', async () => {
    await clickTimed('.nrl-mo-sheet [data-skip]');
    await page.waitForSelector('[data-back-to-club]');
  });
  // The full-time card (3s) carries Player of the Match and Back to Club; the report stays shut.
  await timed('Back to Club → grounds', async () => {
    await clickTimed('.nrl-mo-ft [data-back-to-club]');
    await page.waitForFunction(() => document.querySelector('body:not(.nrl-match-active) .nrl-dock [data-hud="advance"]') && window.__nrlGame?.scene.isActive('Grounds'));
  });
  summaryDue = true; // the week's summary opens now the club is back
  await toastsGone();

  // ×4 advances: the tick pipeline per week (stops early on cards and injuries, so
  // the weeks covered are counted and a per-week figure reported).
  let msSum = 0, weekSum = 0;
  for (let i = 0; i < 3; i++) {
    await answerCards();
    await timed(`×4 advance #${i + 1}`, async () => {
      const a = await advance(0);
      msSum += a.ms; weekSum += a.weeks;
      return { ms: a.ms, notes: `${a.weeks} week${a.weeks === 1 ? '' : 's'}`, advance: a };
    });
    await toastsGone();
  }
  const perWeek = weekSum ? Math.round(msSum / weekSum) : null;
  result.timings['tick per week (×4 advances)'] = { ms: perWeek, notes: `${weekSum} weeks in ${msSum} ms` };
  log(`${String(perWeek).padStart(6)} ms  tick per week (×4 advances)`);

  // A League season's finals and rollover follow its saved calendar. Closing
  // the final interval holds on the same week number until a league is chosen.
  const firstFinalsWeek = clubFinalsWeek(await state());
  const choosingLeague = (s) => s.competitions?.leagueCareer?.phase === 'next-season-choice';
  let guard = 0;
  let probed = false;
  while ((await state()).week < firstFinalsWeek && guard++ < 30) {
    await answerCards();
    await timed(`to finals (call ${guard})`, async () => {
      // The first call that runs more than a week also checks the page answers a tap mid-run.
      const a = await advance(1, { probe: !probed });
      if (a.tapMs !== undefined) {
        probed = true;
        result.timings['tap mid-advance (touch to its handler)'] = { ms: a.tapMs, notes: `progress line read "${a.label}"` };
      }
      return { ms: a.ms, notes: `${a.weeks} weeks, now week ${(await state()).week}`, advance: a };
    });
    await toastsGone();
  }
  if ((await state()).week < firstFinalsWeek) throw new Error('did not reach the saved League finals');
  guard = 0;
  let rolloverCall = null;
  for (let before = await state(); before.season === 1 && !choosingLeague(before) && guard++ < 10; before = await state()) {
    await answerCards();
    const name = `to season end (call ${guard})`;
    const ms = await timed(name, async () => {
      const a = await advance(2);
      return { ms: a.ms, notes: `${a.weeks} weeks`, advance: a };
    });
    const after = await state();
    if (choosingLeague(after)) rolloverCall = { ms, weeks: weeksAdvanced(before, after) };
    await toastsGone();
  }
  if (rolloverCall && perWeek) {
    const est = Math.max(0, rolloverCall.ms - (rolloverCall.weeks - 1) * perWeek);
    result.timings['rollover (season end call minus its weeks)'] = { ms: est, notes: `${rolloverCall.ms} ms call, ${rolloverCall.weeks - 1} plain weeks before it` };
    log(`${String(est).padStart(6)} ms  rollover (season end call minus its weeks)`);
  }
  if (choosingLeague(await state())) {
    await timed('Choose league → season 2', async () => {
      const invitation = page.locator('[data-nrl-league-invitation]');
      const review = page.locator('[data-review-choose-league]');
      if (await review.count()) await review.tap();
      else if (!(await invitation.count())) {
        await clearDialogs();
        await page.locator('.nrl-dock [data-hud="advance"]').tap();
      }
      await page.locator('[data-nrl-league-selection]').waitFor({ timeout: 60000 });
      if (await invitation.count()) await invitation.getByRole('button', { name: 'Not yet' }).tap();
      await confirmStartingLeague(page);
      // Deals that end this season now get a warning first (#1218): let them lapse.
      const letContractsLapse = page.locator('[data-contract-expiry-continue]');
      await page.waitForFunction(() => window.__nrlState()?.season === 2
        || document.querySelector('[data-contract-expiry-continue]'));
      if (await letContractsLapse.count()) await letContractsLapse.tap();
      await page.waitForFunction(() => window.__nrlState()?.season === 2);
    });
  }
  const s = await state();
  if (s.season !== 2) throw new Error(`performance playthrough did not start season 2 (S${s.season} W${s.week})`);
  result.end = { season: s.season, week: s.week, money: s.money };
  await page.screenshot({ path: join(OUT, 'season-2.png') });
  await browser.close();
}

try {
  await startServer();
  if (!EXTERNAL) result.bundle = bundleSize(DIST); // after the build
  await run();
} catch (err) {
  result.errors.push(`script: ${err.message}`);
  await diagnose('script');
} finally {
  stopServer();
}
writeFileSync(join(OUT, 'perf.json'), JSON.stringify(result, null, 2));

// ── Metrics: the named numbers the budget file checks ────────────────────────
const t = result.timings;
const pick = (name, key = 'ms') => (t[name] && typeof t[name][key] === 'number' ? t[name][key] : null);
const advanceRows = Object.entries(t).filter(([k]) => /^(×4 advance|to finals|to season end)/.test(k));
const maxOf = (vals) => { const v = vals.filter((x) => typeof x === 'number'); return v.length ? Math.max(...v) : null; };
const metrics = {
  titleMs: pick('load → title'),
  groundsMs: pick('Start → grounds (textures painted, HUD up)'),
  handoffMs: pick('Advance Week → match scene (hand-off)'),
  handoffBlockMs: pick('Advance Week → match scene (hand-off)', 'blockMs'),
  // Match playback (#1708): null, "not measured", unless the window was real play at its speed.
  ...Object.fromEntries(PLAY_WINDOWS.flatMap(({ key }) => {
    const p = result.playback[key]?.valid ? result.playback[key] : null;
    return [[`${key}FrameMs`, p?.longestMs ?? null], [`${key}P95Ms`, p?.p95Ms ?? null], [`${key}MeanMs`, p?.meanMs ?? null], [`${key}Over100`, p ? p.over100 : null]];
  })),
  skipMs: pick('Skip → full time'),
  skipBlockMs: pick('Skip → full time', 'blockMs'),
  backToClubMs: pick('Back to Club → grounds'),
  weekMs: pick('tick per week (×4 advances)'),
  advanceCallMaxMs: maxOf(advanceRows.map(([, v]) => v.ms)),
  advanceBlockMs: maxOf(advanceRows.map(([, v]) => v.blockMs)),
  midAdvanceTapMs: pick('tap mid-advance (touch to its handler)'),
  longestBlockMs: maxOf(Object.values(t).map((v) => v.blockMs)),
  bundleGzKb: result.bundle?.gzKb ?? null,
};
// --native: each window's mean frame against the web run of the same commit (1 = as fast).
let webComparison = null;
if (NATIVE) {
  const file = join(OUT_ROOT, 'perf', 'report.json');
  const web = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  webComparison = !web ? { used: false, why: `no web report at ${file}` }
    : web.build !== 'web' || !COMMIT || web.commit !== COMMIT ? { used: false, why: `${file} is not a web run of this commit (${web.commit ?? 'unknown'})` }
    : { used: true, file };
  for (const { key } of PLAY_WINDOWS) {
    const mine = metrics[`${key}MeanMs`], theirs = webComparison.used ? web.metrics?.[`${key}MeanMs`] : null;
    metrics[`${key}MeanVsWeb`] = typeof mine === 'number' && typeof theirs === 'number' && theirs > 0 ? Math.round((mine / theirs) * 100) / 100 : null;
  }
}

// ── Budget ────────────────────────────────────────────────────────────────────
let verdicts = [];
// The native run checks the file's native rows; the web run the rest.
const budgetRows = NATIVE ? budgetFile?.native?.budgets : budgetFile?.budgets;
const warnRows = NATIVE ? budgetFile?.native?.warn : budgetFile?.warn;
if (budgetFile && !budgetRows) result.errors.push(`budget: ${relative(process.cwd(), BUDGET)} has no ${NATIVE ? 'native.budgets' : 'budgets'}`);
if (budgetFile) {
  if (budgetFile.throttle !== undefined && budgetFile.throttle !== THROTTLE) {
    result.errors.push(`budget: ${relative(process.cwd(), BUDGET)} is for CPU ×${budgetFile.throttle}, this run is ×${THROTTLE}`);
  }
  verdicts = Object.entries(budgetRows ?? {}).map(([metric, max]) => {
    const value = metrics[metric] ?? null;
    // A metric the run never reached (the game broke first) fails its budget.
    return { metric, value, max, ok: value !== null && value <= max };
  });
  // Warn rows (the bundle): reported beside the budgets, never failing the run.
  for (const [metric, max] of Object.entries(warnRows ?? {})) {
    const value = metrics[metric] ?? null;
    verdicts.push({ metric, value, max, ok: value === null || value <= max, warn: true });
  }
}
const missed = verdicts.filter((v) => !v.ok && !v.warn);
const warned = verdicts.filter((v) => !v.ok && v.warn);
const budgetName = BUDGET ? relative(process.cwd(), BUDGET) : null;
const report = { build: result.build, commit: COMMIT, ...(webComparison ? { webComparison } : {}), throttle: THROTTLE, size: `${W}x${H}`, dpr: DPR, matchPlayback: result.playback, end: result.end, expectedErrors: result.expectedErrors, metrics, advanceDiagnostics: result.advanceDiagnostics, budget: budgetName, verdicts, ok: !result.errors.length && !missed.length, errors: result.errors };
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));

// Markdown for the log and the job summary.
const rows = Object.entries(t).map(([k, v]) => `| ${k} | ${v.fps !== undefined ? `${v.fps} fps` : `${v.ms} ms`} | ${v.blockMs ?? ''}${v.blockMs !== undefined ? ' ms' : ''} | ${v.notes ?? ''} |`);
const b = result.bundle;
const md = [`| Moment (${NATIVE ? 'native app build, ' : ''}CPU ×${THROTTLE}, ${W}×${H} at ${DPR}×) | Time | Longest block | Notes |`, '|---|---|---|---|', ...rows];
if (b) md.push(`| bundle (${b.files} js/css files) | ${b.rawKb} KB raw, ${b.gzKb} KB gzipped | | ${b.biggest.map((x) => `${x.file} ${x.kb} KB`).join(', ')} |`);
md.push(...advanceProfileMarkdown(result.advanceDiagnostics));
if (BUDGET) {
  md.push('', `| Budget (${budgetName}) | Value | Max | |`, '|---|---|---|---|');
  for (const v of verdicts) {
    // A match row with no value: the run got there but the window was not real play.
    const playKey = PLAY_WINDOWS.find(({ key }) => v.metric.startsWith(key) && /^(FrameMs|P95Ms|MeanMs|Over100|MeanVsWeb)$/.test(v.metric.slice(key.length)))?.key;
    const missing = v.metric.endsWith('VsWeb') && !webComparison?.used ? `not measured (${webComparison?.why})`
      : playKey && result.playback[playKey] ? (result.playback[playKey].valid ? 'not measured (no valid web window)' : 'not measured (invalid sample)') : 'not reached';
    md.push(`| ${v.metric}${v.warn ? ' (warning)' : ''} | ${v.value ?? missing} | ${v.max} | ${v.ok ? 'ok' : v.warn ? '**over** (warning only)' : v.value === null ? '**fail**' : '**over**'} |`);
  }
  if (result.errors.length) md.push('', '**Invalid run.** Resolve the errors below before comparing timings.');
  if (missed.length || !result.errors.length) md.push('', missed.length ? `**${missed.length} budget(s) missed:** ${missed.map((v) => v.metric).join(', ')}` : 'Every budget met.');
  if (warned.length) md.push('', `Over a warning line (not a failure): ${warned.map((v) => `${v.metric} ${v.value} > ${v.max}`).join(', ')}`);
}
for (const e of result.errors) md.push(`- error: ${e}`);
for (const [why, n] of Object.entries(result.expectedErrors)) md.push(`- expected in a desktop browser, not an error: ${why} (${n}×)`);
writeFileSync(join(OUT, 'report.md'), `${md.join('\n')}\n`);
log(`\n${md.join('\n')}`);
// The size line and, over the warn row, a GitHub warning annotation (scripts/bundle-size.mjs).
if (b) reportBundle(b, warnRows?.bundleGzKb ?? null);
process.exit(report.ok ? 0 : 1);
