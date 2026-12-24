// scripts/android-device-perf.mjs — live-match frame times on a real Android phone (#1708).
//
// scripts/e2e-perf.mjs measures a desktop Chromium with the CPU throttled to stand in
// for a phone. This one measures the phone itself: the debug test APK
// (au.straightcooked.bigrugbycoach.test, docs/android-test-build.md) on a phone plugged
// in over USB, with no throttling. The test APK carries the same obfuscated JS as the
// Play build, and Capacitor turns WebView debugging on in a debuggable build, so the
// driver can reach the game through Chrome DevTools Protocol:
//
//   adb forward tcp:<port> localabstract:webview_devtools_remote_<pid of the app>
//   playwright-core chromium.connectOverCDP('http://localhost:<port>')
//
// The WebView's own page is driven (no new context: the viewport, DPR and touch are the
// phone's). It is reloaded at https://localhost/?e2e, which installs the window.__nrl*
// hooks (the test APK is not a VITE_RELEASE build). The driver then plays the way
// scripts/e2e-perf.mjs does: a new club, the grounds, the weeks up to the first club
// fixture, and the live match. requestAnimationFrame intervals are sampled in three
// windows — the grounds idle (10 s), the live match at ×1 (30 s) and at ×2 (30 s) —
// and reported as mean fps, p50/p95/max frame interval, frames over 33 ms and over
// 50 ms, beside the display's refresh mode (dumpsys display) and the rAF rate the
// WebView is given (1000 / p50). With --profile each window also gets a CDP CPU
// profile (5 s, after the window).
//
// The test APK is a commercial build: a fresh install starts in Grand Final Week and
// the full game is behind the paywall's local test store (it charges nothing). The
// driver sets the test store's tier to `standard` (what its Buy does) so the title
// offers a new club straight away.
//
// The phone's own saves are left as they were: the app's localStorage is copied to
// <out>/storage-backup.json, cleared for the run, and put back afterwards with the
// app stopped first, so the run's career never overwrites a tester's. The adb forward
// is removed at the end.
//
// The phone must be unlocked with the screen on, held sideways (the grounds and the
// match ask to be turned), and authorised for USB debugging. Every adb call names the
// phone with -s, so other devices (an emulator) are never touched.
//
//   npm run device:perf -- --serial <serial>
//   ANDROID_SERIAL=<serial> npm run device:perf
//   npm run device:perf -- --serial <serial> --apk hoops-sim-test.apk   (adb install -r first)
//   npm run device:perf -- --serial <serial> --profile                (CPU profiles too)
//   npm run device:perf -- --serial <serial> --out e2e-output/device-perf/run1 --port 9333
//
// Writes <out>/result.json and <out>/report.md (default out:
// e2e-output/device-perf/<serial>-<time>), plus screen captures (adb screencap) of the
// grounds and the match. Exit 1 if the
// run broke on the way (the windows measured so far are still written).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { ADVANCE_PROMPTS, passAdvancePrompts, reachClubFixture } from './e2e-calendar.mjs';
import { openInbox, toGrounds } from './e2e-webkit/common.mjs';
import { setupStep } from './e2e-webkit/newClub.mjs';

const argv = process.argv.slice(2);
const flag = (name, dflt) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : dflt);
const SERIAL = flag('serial', process.env.ANDROID_SERIAL);
const PACKAGE = flag('package', 'au.straightcooked.bigrugbycoach.test');
const APK = flag('apk', null);
const PORT = Number(flag('port', 9333));
const PROFILE = argv.includes('--profile');
const GROUNDS_MS = Number(flag('grounds-s', 10)) * 1000;
const MATCH_MS = Number(flag('match-s', 30)) * 1000;
const ORIGIN = 'https://localhost';
const STUB_KEY = 'hoops-sim-entitlements-stub'; // src/core/storageKeys.ts ENTITLEMENTS_STUB_KEY
// The club's first season starts on this date, as in e2e-perf, so the calendar is the same each run.
const CAREER_DATE = Date.parse('2026-11-27T00:00:00Z');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = flag('out', join('e2e-output', 'device-perf', `${SERIAL ?? 'device'}-${stamp}`));
const log = (...a) => console.log(...a);

if (!SERIAL) {
  console.error('Name the phone: --serial <serial> or ANDROID_SERIAL (see `adb devices`).');
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });

// ── adb (always -s SERIAL) ─────────────────────────────────────────────────────
const adb = (...args) => execFileSync('adb', ['-s', SERIAL, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const shell = (cmd) => adb('shell', cmd);
const prop = (name) => shell(`getprop ${name}`);
const pick = (text, re) => text.match(re)?.[1] ?? null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The display's current refresh mode: what the panel runs at, not what the WebView is given. */
function displayMode() {
  const d = shell('dumpsys display');
  return {
    renderHz: Number(pick(d, /mActiveRenderFrameRate=([\d.]+)/)) || null,
    modeHz: Number(pick(d, /mActiveSfDisplayMode=DisplayMode\{[^}]*?vsyncRate=([\d.]+)/)) || null,
    supportedHz: pick(d, /supportedRefreshRates \[([^\]]+)\]/),
  };
}

/** Battery and thermal state, as far as dumpsys lets a shell read them. */
function powerState() {
  const b = shell('dumpsys battery');
  const tenths = Number(pick(b, /temperature: (\d+)/));
  let thermalStatus = null;
  try { thermalStatus = Number(pick(shell('dumpsys thermalservice'), /Thermal Status: (\d+)/)); } catch { /* not readable */ }
  return {
    level: Number(pick(b, /level: (\d+)/)),
    temperatureC: Number.isFinite(tenths) ? tenths / 10 : null,
    powered: ['AC', 'USB', 'Wireless'].filter((k) => new RegExp(`${k} powered: true`).test(b)).join(', ') || 'battery',
    thermalStatus, // 0 none … 6 shutdown (PowerManager.THERMAL_STATUS_*)
  };
}

function deviceInfo() {
  const pkg = shell(`dumpsys package ${PACKAGE}`);
  return {
    serial: SERIAL,
    model: prop('ro.product.model'),
    android: prop('ro.build.version.release'),
    sdk: prop('ro.build.version.sdk'),
    build: prop('ro.build.id'),
    webview: pick(shell('dumpsys webviewupdate'), /Current WebView package \(name, version\): \(([^)]+)\)/),
    app: { package: PACKAGE, versionName: pick(pkg, /versionName=(\S+)/), versionCode: pick(pkg, /versionCode=(\d+)/), lastUpdateTime: pick(pkg, /lastUpdateTime=([^\n]+)/) },
  };
}

/** What is on the phone's screen. CDP's page screenshot misses the WebGL canvas in a WebView. */
function screencap(name) {
  try { writeFileSync(join(OUT, name), execFileSync('adb', ['-s', SERIAL, 'exec-out', 'screencap', '-p'])); }
  catch (err) { result.notes.push(`screencap ${name}: ${err.message.split('\n')[0]}`); }
}

/** Screen on and no lock screen, or a plain message saying what the owner has to do. */
function checkForeground() {
  const power = shell('dumpsys power');
  if (!/mWakefulness=Awake/.test(power)) throw new Error('the phone screen is off: wake it and unlock it, then run again');
  if (/isKeyguardShowing=true/.test(shell('dumpsys window'))) throw new Error('the phone is locked: unlock it, then run again');
}

function launchActivity() {
  return shell(`cmd package resolve-activity --brief ${PACKAGE}`).split('\n').pop().trim();
}

/** Start the app from cold and forward its WebView's DevTools socket to PORT. */
async function launchAndForward() {
  shell(`am force-stop ${PACKAGE}`);
  shell(`am start -W -n ${launchActivity()}`);
  for (let i = 0; i < 30; i++) {
    const pid = shell(`pidof ${PACKAGE}`).trim();
    if (pid && shell('cat /proc/net/unix').includes(`webview_devtools_remote_${pid}`)) {
      adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
      return pid;
    }
    await sleep(500);
  }
  throw new Error(`${PACKAGE} did not open a WebView DevTools socket (is it the debug test APK?)`);
}

/** Connect to the app's page (the WebView's one context and its https://localhost page). */
async function connect() {
  const browser = await chromium.connectOverCDP(`http://localhost:${PORT}`);
  for (let i = 0; i < 40; i++) {
    const found = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith(ORIGIN));
    if (found) return { browser, page: found };
    await sleep(250);
  }
  throw new Error(`no ${ORIGIN} page in the WebView`);
}

// ── Measurements ───────────────────────────────────────────────────────────────
const result = { device: null, power: {}, display: {}, env: null, build: null, windows: {}, errors: [], notes: [] };
let page, cdp;

// Return only the fields the driver checks (as in e2e-perf.mjs).
const state = () => page.evaluate(() => {
  const s = window.__nrlState?.();
  if (!s) return null;
  const { season, week, preseason, money, weather, competitions } = s;
  return { season, week, preseason, money, weather, cardWeek: !!s.cardWeek,
    weekSummaryEnabled: s.settings.weekSummary !== false, pendingDecisions: s.eventDeck?.pending?.length ?? 0,
    leaguePhase: competitions?.leagueCareer?.phase ?? null };
});
const toastsGone = () => page.waitForFunction(() => document.body.classList.contains('nrl-week-start-focus')
  || !document.querySelector('.nrl-toast'), null, { timeout: 8000 }).catch(() => {});

// clearDialogs and answerCards are e2e-perf.mjs's, unchanged in what they tap: they get
// the bare grounds back between weeks (the weekly notice, decision cards).
let summaryDue = false;
async function clearDialogs() {
  const card = page.locator('.nrl-event-card');
  const region = page.locator('.nrl-modal-backdrop.nrl-dialog-region').filter({ hasNot: card });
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
        summaryDue = false;
        return;
      }
      if (await page.locator(heldBy).count()) return;
      if (!(await region.count())) {
        if (!s.cardWeek) {
          await page.evaluate(() => {
            if (document.body.classList.contains('nrl-week-start-focus') && !document.querySelector('[data-week-start]')) document.body.click();
            document.querySelector('[data-week-start]')?.click();
          });
          await page.locator(selector).first().waitFor({ state: 'detached', timeout: 5000 });
        }
        summaryDue = false;
        return;
      }
    }
    const backdrop = region.first();
    const handle = await backdrop.elementHandle();
    const kind = await backdrop.locator('.nrl-modal').first().getAttribute('class').catch(() => null);
    const summary = backdrop.locator('[data-summary-close]');
    const close = backdrop.locator('.nrl-screen-x').or(backdrop.getByRole('button', { name: /^close$/i }));
    if (await summary.count()) await summary.first().tap();
    else if (await close.count()) await close.first().tap();
    else await backdrop.tap({ position: { x: 4, y: 4 } });
    await page.waitForFunction((el) => !el.isConnected, handle, { timeout: 10000 });
    await handle.dispose();
    if (kind?.includes('nrl-summary-modal')) summaryDue = false;
  }
  throw new Error('a dialog-region modal kept reopening');
}

async function answerCards() {
  await clearDialogs();
  const card = page.locator('[data-decisions] [data-event-id]').first();
  if (!(await card.count()) && (await state())?.pendingDecisions) {
    await openInbox(page);
    const needs = page.locator('[data-news-needs]');
    await needs.waitFor();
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
    await page.waitForFunction((answered) => {
      const deck = window.__nrlState?.()?.eventDeck;
      return deck && !deck.pending.some((ev) => ev.id === answered);
    }, id, { timeout: 10000 });
    n++;
  }
  await clearDialogs();
  if (await page.locator('.nrl-screen-region[data-screen-key="news"]').count()) {
    await toGrounds(page);
    await clearDialogs();
  }
  return n;
}

/** The rAF rate on a page doing nothing much: the rate the WebView is given. */
const rafRate = (ms) => page.evaluate((ms) => new Promise((res) => {
  let n = 0; const t0 = performance.now();
  const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); };
  requestAnimationFrame(f);
}), ms);

async function cdpMetrics() {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

/**
 * Sample requestAnimationFrame intervals for `ms` and record them under `label`, with the
 * display mode read just before, the page's long tasks inside the window, and CDP's
 * script/layout time. `extra` runs in the page before and after (what is on screen).
 */
async function frameWindow(label, ms, extra = () => null) {
  const display = displayMode();
  const m0 = await cdpMetrics();
  const before = await page.evaluate(extra).catch(() => null);
  const r = await page.evaluate(async (ms) => {
    const g = window.__nrlGame;
    const loop0 = g?.loop?.frame ?? 0;
    for (const e of window.__nrlLongObs?.takeRecords() ?? []) window.__nrlLongTasks.push([e.startTime, e.duration]);
    const d = [];
    const t0 = performance.now();
    await new Promise((res) => {
      let last = null;
      const tick = (t) => { if (last !== null) d.push(t - last); last = t; if (t - t0 < ms) requestAnimationFrame(tick); else res(); };
      requestAnimationFrame(tick);
    });
    const t1 = performance.now();
    for (const e of window.__nrlLongObs?.takeRecords() ?? []) window.__nrlLongTasks.push([e.startTime, e.duration]);
    const long = (window.__nrlLongTasks ?? []).filter(([start]) => start >= t0 && start <= t1).map(([, dur]) => dur);
    const sorted = [...d].sort((a, b) => a - b);
    const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
    const total = d.reduce((a, b) => a + b, 0);
    return {
      frames: d.length, seconds: +(total / 1000).toFixed(1), meanFps: +(d.length / (total / 1000)).toFixed(1),
      p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), p99: +q(0.99).toFixed(1), max: +sorted[sorted.length - 1].toFixed(1),
      over20: d.filter((x) => x > 20).length, over33: d.filter((x) => x > 33.4).length, over50: d.filter((x) => x > 50).length,
      longTasks: long.length, longestTask: Math.round(Math.max(0, ...long)),
      phaser: g ? { steps: (g.loop?.frame ?? 0) - loop0, actualFps: g.loop?.actualFps, targetFps: g.loop?.targetFps,
        canvas: [g.canvas.width, g.canvas.height], webgl: g.renderer?.type === 2 } : null,
      visibility: document.visibilityState,
    };
  }, ms);
  const m1 = await cdpMetrics();
  r.rafHz = +(1000 / r.p50).toFixed(1);
  r.displayHz = display.renderHz;
  r.cdpMs = Object.fromEntries(['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'TaskDuration']
    .map((k) => [k, Math.round((m1[k] - m0[k]) * 1000)]));
  r.before = before;
  r.after = await page.evaluate(extra).catch(() => null);
  result.windows[label] = r;
  log(`${label}: ${r.meanFps} fps (display ${r.displayHz} Hz, rAF ${r.rafHz} Hz), p50 ${r.p50} p95 ${r.p95} max ${r.max} ms, >33 ${r.over33}, >50 ${r.over50}, long tasks ${r.longTasks}`);
  return r;
}

async function profile(label, ms) {
  if (!PROFILE) return;
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  await page.waitForTimeout(ms);
  const { profile: p } = await cdp.send('Profiler.stop');
  const file = join(OUT, `${label}.cpuprofile`);
  writeFileSync(file, JSON.stringify(p));
  log(`  profile ${file}`);
}

/** Cycle the match's speed control to `want` (×1, ×2 …) from inside the page. */
async function setSpeed(want) {
  await page.evaluate((want) => {
    const control = document.querySelector('.nrl-mo-controls .nrl-mo-speed');
    if (!control?.getClientRects().length || control.disabled) throw new Error('match speed control unavailable');
    for (let i = 0; i < 6 && control.dataset.speed !== String(want); i++) control.click();
    if (control.dataset.speed !== String(want)) throw new Error(`speed control did not reach ×${want}`);
  }, want);
}

const matchExtra = () => ({
  clock: document.querySelector('.nrl-mo-clock')?.textContent?.trim() ?? null,
  speed: document.querySelector('.nrl-mo-controls .nrl-mo-speed')?.getAttribute('data-speed') ?? null,
  overlays: [...document.querySelectorAll('.nrl-mo-plan, .nrl-mo-sheet, .nrl-mo-ft, .nrl-modal, .nrl-event-card, .biff')]
    .filter((e) => e.getClientRects().length).map((e) => e.className),
});

// What the page sets up before the game's own scripts: a fixed career start date, the
// long-task log, and the same auto-answers e2e-perf uses for the match's interruptions
// (the restart-lane pick and the biff's intro/result).
function pageSetup(careerDate) {
  const now = Date.now;
  Date.now = () => careerDate;
  window.__nrlRestoreClock = () => { Date.now = now; delete window.__nrlRestoreClock; };
  window.__nrlLongTasks = [];
  try {
    const observer = new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__nrlLongTasks.push([e.startTime, e.duration]); });
    observer.observe({ type: 'longtask', buffered: true });
    window.__nrlLongObs = observer;
  } catch { /* no Long Tasks API */ }
  new MutationObserver(() => {
    document.querySelector('.nrl-mo-restart [data-restart-lane="middle"]')?.click();
    document.querySelector('.biff[data-mode=intro] [data-hb-skip], .biff[data-mode=result] [data-hb-continue]')?.click();
  }).observe(document, { childList: true, subtree: true, attributeFilter: ['data-mode'] });
}

async function measure() {
  await page.addInitScript(pageSetup, CAREER_DATE);
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => result.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') result.errors.push(`console: ${m.text()}`); });
  cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');

  await page.goto(`${ORIGIN}/?e2e`);
  await page.waitForSelector('[data-nrl-clubname]', { state: 'attached' });
  result.build = await page.evaluate(() => document.querySelector('[data-nrl-build], .nrl-title-build')?.textContent?.trim() ?? null);
  result.env = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'no WebGL',
      vendor: gl ? String(gl.getParameter(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR)) : null,
      userAgent: navigator.userAgent, dpr: devicePixelRatio, viewport: [innerWidth, innerHeight],
      cores: navigator.hardwareConcurrency, memoryGb: navigator.deviceMemory ?? null,
    };
  });
  log('env', JSON.stringify(result.env), '| build', result.build);
  if (result.env.viewport[0] < result.env.viewport[1]) result.notes.push('the phone was upright: the grounds and match ask to be turned sideways');
  result.titleRafHz = await rafRate(2000);
  log('title rAF', result.titleRafHz, 'Hz; display', JSON.stringify(displayMode()));

  // A new club, as e2e-perf does it.
  await page.evaluate(() => window.__nrlRestoreClock());
  await setupStep(page, 1);
  await page.fill('[data-nrl-clubname]', 'Device FC');
  await setupStep(page, 2);
  await page.waitForFunction(() => !document.querySelector('[data-nrl-start]')?.disabled);
  await page.locator('[data-nrl-start]').click();
  await page.locator('[data-nrl-league-selection]').waitFor({ timeout: 60000 });
  await page.locator('[data-nrl-league-confirm]').click();
  await page.locator('[data-nrl-league-selection]').waitFor({ state: 'detached', timeout: 60000 });
  await page.locator('[data-expansion-work]').tap();
  await page.waitForFunction(() => document.querySelector('.nrl-dock') && window.__nrlGame?.scene.isActive('Grounds'));
  if (await page.locator('.nrl-tutorial-skip').count()) await page.locator('.nrl-tutorial-skip').tap();
  await page.waitForTimeout(2000);
  await clearDialogs().catch((e) => log('  clearDialogs:', e.message));
  await page.waitForTimeout(1000);
  screencap('grounds.png');
  await frameWindow(`grounds idle ${GROUNDS_MS / 1000}s`, GROUNDS_MS, () => ({
    screen: document.querySelector('.nrl-screen-region > *')?.className ?? null, modal: !!document.querySelector('.nrl-modal') }));
  await profile('grounds', 5000);

  // The weeks up to the first club fixture, through the dock's Advance.
  const at = await reachClubFixture(page, async () => {
    await answerCards();
    const before = await state();
    await page.locator('.nrl-dock [data-hud="advance"]').click();
    await passAdvancePrompts(page, (prompt) => prompt.tap(), before);
    await page.waitForFunction((w) => window.__nrlState()?.week !== w, before.week, { timeout: 30000 });
    summaryDue = true;
    await toastsGone();
  });
  await answerCards();
  result.fixture = { id: at.fixture.id, season: at.season, week: at.week, opponent: at.opponent, weather: at.weather };
  log('fixture', JSON.stringify(result.fixture));

  // Advance into the match; a reminder's Continue may come first (as in e2e-perf).
  let selector = '.nrl-dock [data-hud="advance"]';
  for (let i = 0; i < 6; i++) {
    const read = await page.evaluate(({ selector, prompts }) => {
      document.querySelector(selector).click();
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('no match controls after the advance')), 30000);
        function tick() {
          const next = document.querySelector(prompts);
          if (next) { clearTimeout(timeout); resolve({ prompt: prompts.split(', ').find((s) => next.matches(s)) }); return; }
          const pause = document.querySelector('.nrl-mo-controls [data-pause]');
          const box = pause?.getBoundingClientRect();
          if (box?.width && box.height && pause.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) { clearTimeout(timeout); resolve({}); return; }
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
    }, { selector, prompts: ADVANCE_PROMPTS });
    if (!read.prompt) break;
    selector = read.prompt;
  }
  await page.waitForTimeout(500);
  screencap('match.png');
  await setSpeed(1);
  await frameWindow(`match ×1 ${MATCH_MS / 1000}s`, MATCH_MS, matchExtra);
  await setSpeed(2);
  await frameWindow(`match ×2 ${MATCH_MS / 1000}s`, MATCH_MS, matchExtra);
  screencap('match-x2.png');
  await profile('match-x2', 5000);
}

// ── The run ────────────────────────────────────────────────────────────────────
function report() {
  const d = result.device ?? {};
  const rows = Object.entries(result.windows).map(([name, w]) =>
    `| ${name} | ${w.displayHz ?? '?'} | ${w.rafHz} | ${w.meanFps} | ${w.p50} | ${w.p95} | ${w.max} | ${w.over33} | ${w.over50} | ${w.frames} | ${w.longTasks} |`);
  const p0 = result.power.before ?? {}, p1 = result.power.after ?? {};
  return [
    `# Device frame times: ${d.model ?? SERIAL}`,
    '',
    `- Device: ${d.model} (${SERIAL}), Android ${d.android} (SDK ${d.sdk}, ${d.build}), WebView ${d.webview}`,
    `- App: ${d.app?.package} ${d.app?.versionName ?? ''}, build "${result.build ?? 'unknown'}"`,
    `- WebGL: ${result.env?.renderer ?? 'unknown'}; DPR ${result.env?.dpr}, viewport ${result.env?.viewport?.join('×')}`,
    `- Display: ${result.display.before?.renderHz ?? '?'} Hz mode (supports ${result.display.before?.supportedHz ?? '?'}); rAF on the title ${result.titleRafHz ?? '?'} Hz`,
    `- Power: ${p0.level}% ${p0.powered}, ${p0.temperatureC} °C, thermal status ${p0.thermalStatus} → after ${p1.level}%, ${p1.temperatureC} °C, thermal status ${p1.thermalStatus}`,
    result.fixture ? `- Fixture: ${result.fixture.id}, S${result.fixture.season} W${result.fixture.week} v ${result.fixture.opponent} (${result.fixture.weather})` : '- Fixture: not reached',
    '',
    '| window | display Hz | rAF Hz (1000/p50) | mean fps | p50 ms | p95 ms | max ms | >33 ms | >50 ms | frames | long tasks |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    ...(result.notes.length ? ['Notes:', ...result.notes.map((n) => `- ${n}`), ''] : []),
    ...(result.errors.length ? ['Errors:', ...result.errors.map((e) => `- ${e}`), ''] : []),
  ].join('\n');
}

let browser;
let backup = null;
let failed = false;
try {
  if (adb('get-state') !== 'device') throw new Error(`${SERIAL} is not ready (adb get-state); authorise USB debugging on the phone`);
  checkForeground();
  if (APK) log(adb('install', '-r', APK).split('\n').pop());
  result.device = deviceInfo();
  result.power.before = powerState();
  result.display.before = displayMode();
  log('device', JSON.stringify(result.device), '| power', JSON.stringify(result.power.before));
  await launchAndForward();
  ({ browser, page } = await connect());
  // The context comes from the WebView: no touch emulation, so a locator's tap() is a click.
  const Locator = Object.getPrototypeOf(page.locator('body'));
  Locator.tap = function (options = {}) { return this.click(options); };
  // Keep the phone's saves: copy them out, then start from empty with the test store's full game.
  backup = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
  writeFileSync(join(OUT, 'storage-backup.json'), JSON.stringify(backup));
  await page.evaluate((key) => { localStorage.clear(); localStorage.setItem(key, 'standard'); }, STUB_KEY);
  checkForeground();
  await measure();
} catch (err) {
  failed = true;
  result.errors.push(`script: ${err.message.split('\n')[0]}`);
  log('ERR', err.message);
  if (page) screencap('failure.png');
} finally {
  try { result.power.after = powerState(); result.display.after = displayMode(); } catch { /* the phone went away */ }
  await browser?.close().catch(() => {});
  if (backup) {
    // Put the saves back with the run's game stopped, so it cannot autosave over them.
    try {
      await launchAndForward();
      const again = await connect();
      await again.page.evaluate((saved) => {
        localStorage.clear();
        for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v);
      }, backup);
      // Chromium commits localStorage to disk a little later: the reload is after that, and
      // the app is left running (a force-stop straight after a write can lose it).
      await again.page.waitForTimeout(3000);
      await again.page.goto(`${ORIGIN}/`);
      await again.browser.close();
      log('restored the app storage', Object.keys(backup).length, 'keys');
    } catch (err) {
      failed = true;
      result.errors.push(`restore: ${err.message.split('\n')[0]} (the saves are in ${join(OUT, 'storage-backup.json')})`);
    }
  }
  try { adb('forward', '--remove', `tcp:${PORT}`); } catch { /* already gone */ }
  writeFileSync(join(OUT, 'result.json'), JSON.stringify(result, null, 2));
  writeFileSync(join(OUT, 'report.md'), report() + '\n');
  log(`\n${report()}\nwritten ${join(OUT, 'result.json')}, ${join(OUT, 'report.md')}`);
}
process.exit(failed ? 1 : 0);
