// scripts/e2e-club.mjs — plays the basketball club in a real browser, on a phone's screen with
// touch, the way a coach does:
//   new club → a match watched to full time → its report and box score → the rest of the season →
//   the season review and next season's league → the first week of the next season → reload, and
//   the club is still there.
// Any page or console error fails it, and so does a screen it cannot get past.
//
//   node scripts/e2e-club.mjs                    (builds the game and serves it)
//   node scripts/e2e-club.mjs --dist dist        (serves a build you have; not a release build)
//   node scripts/e2e-club.mjs --quick            (leaves out the watched match)
//   E2E_URL=http://localhost:5173/ node scripts/e2e-club.mjs   (a server you started)
//
// It finds its way by data attributes, never by wording, layout or a club's name, and by a
// table of what a coach does with whatever is on top (ON_SCREEN), not by a fixed list of steps. So new
// text, a moved button or an extra event card does not break it. A new kind of dialog that
// stops the week does: add its button to the table.
//
// Every run is a new career with its own luck. A screenshot and the save at the end of each stage go
// to e2e-output/club/ (or E2E_OUT), with report.json, which lists every tap. A button that does
// nothing is noted there, and fails the run only when there is no other way on.
// Uses an existing Chromium: CHROMIUM_PATH, else /opt/pw-browsers/chromium, else Playwright's own.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { chromium } from 'playwright-core';
import { HOST, requireFreePort, startPreview } from './lib/previewServer.mjs';

const argv = process.argv.slice(2);
const OUT = process.env.E2E_OUT ?? join('e2e-output', 'club');
const QUICK = argv.includes('--quick');
const PORT = Number(process.env.E2E_PORT ?? 4196);
const EXTERNAL = process.env.E2E_URL;
/** `?e2e` lets the page's own state be read (src/main.ts). The script reads it and never writes it. */
const BASE = `${EXTERNAL ?? `http://${HOST}:${PORT}/`}?e2e`;
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium';

/** Taps on one thing that change nothing before the coach tries something else (Skip takes two). */
const TRIES = 6;
/** Nothing new on screen and no week played for this long is a stuck game, ms. */
const STUCK_MS = 30_000;
/** The highlights at the top speed take under a minute. */
const MATCH_MS = 5 * 60_000;
const SEASON_MS = 10 * 60_000;
/** A page that answers nothing for this long has frozen. Playwright's own reads wait for ever. */
const FROZEN_MS = 30_000;
/** No stage takes this long, whatever it is waiting on. */
const STAGE_MS = SEASON_MS + 60_000;

/**
 * What the coach taps, first match wins: the first of these on screen that a finger can reach.
 * PLAY WEEK is last, so whatever is waiting is dealt with before the next week.
 */
const ON_SCREEN = [
  ['skip the tutorial', '.nrl-tutorial-skip'],
  ['past the welcome', '[data-expansion-work]'],
  ['answer a card', '[data-event-choice]:not([aria-disabled="true"]):not([disabled])'],
  ['keep advancing', '[data-keep-advancing]'],
  ['advance anyway', '[data-ask-proceed]'],
  ['advance confirmed', '[data-confirm-advance]'],
  ['skip the optional events', '[data-skip-events]'],
  ['let contracts lapse', '[data-contract-expiry-continue]'],
  ['close the week summary', '[data-summary-close]'],
  // Its words, not its button for spending points, which opens a player.
  ['close the week receipt', '[data-week-start] [role="status"]'],
  ['choose a league from the review', '[data-review-choose-league]'],
  ['accept the invitation up', '[data-nrl-league-invitation] .nrl-btn-primary'],
  ['take the league', '[data-nrl-league-confirm]:not([aria-disabled="true"])'],
  ['skip the match', '[data-match-panel] [data-watch="result"]'],
  ['back to the club', '[data-back-to-club]'],
  ['on from the shield', '[data-minor-premiership] > button'],
  ['leave awards night', '[data-awards-skip], [data-awards-next]'],
  ['close the dialog', '.nrl-modal .nrl-screen-x, .nrl-modal [data-back]'],
  ['PLAY WEEK', '[data-hud="advance"]:not([disabled]):not([aria-disabled="true"])'],
];

const report = { ok: false, stages: [], errors: [], deadButtons: [], taps: [] };
const started = Date.now();
const seconds = () => Math.round((Date.now() - started) / 1000);
let page;

/** `work`, or an error naming `what` once `ms` have gone. */
function within(ms, what, work) {
  let timer;
  const late = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${what} (${ms / 1000} s)`)), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
const read = (fn, arg) => within(FROZEN_MS, 'the page froze', page.evaluate(fn, arg));
const touch = ({ x, y }) => within(FROZEN_MS, 'the page froze', page.touchscreen.tap(x, y));

/** Where the career is: changes when a week is played, a card is answered or a match moves on. */
const where = () => read(() => {
  const s = window.__nrlState?.();
  if (!s) return null;
  return {
    season: s.season, week: s.week, preseason: s.preseason ?? 0, money: s.money, sacked: !!s.sacked,
    phase: s.competitions?.leagueCareer?.phase ?? null,
    steps: s.competitions?.calendar?.elapsedIntervals ?? 0,
    pending: s.eventDeck?.pending?.length ?? 0,
  };
});

/** The first row of `rows` with an element on screen that takes a tap at its middle, and where that is. */
const reachable = (rows) => read((list) => {
  for (const [name, selector] of list) {
    for (const node of document.querySelectorAll(selector)) {
      if (!node.getClientRects().length) continue;
      node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = node.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      if (hit && node.contains(hit)) return { name, x, y };
    }
  }
  return null;
}, rows);

/** What is on top of the page, for a failure a person can read. */
const onTop = () => read(() => {
  const top = [...document.querySelectorAll('.nrl-modal, [role="dialog"], [role="alertdialog"], .nrl-screen')].filter((n) => n.getClientRects().length).pop();
  const text = (top ?? document.body).innerText.replace(/\s+/g, ' ').trim().slice(0, 200);
  return `${top ? `${top.className || top.tagName}: ` : ''}"${text}"`;
});

/** Errors end the run at once: what follows a broken page tells nobody anything. */
function noErrors() {
  if (report.errors.length) throw new Error(report.errors[0]);
}

/** Tap whatever a coach would until `done(where)` holds. */
async function playUntil(what, done, budget) {
  const until = Date.now() + budget;
  let last = '', since = Date.now(), same = 0, stood = '';
  /** Buttons that did nothing here: left alone until the career moves on, and reported. */
  const dead = new Set();
  for (;;) {
    noErrors();
    const at = await where();
    if (at?.sacked) throw new Error(`sacked in season ${at.season}, week ${at.week}, before ${what}`);
    if (at && done(at)) return at;
    const here = JSON.stringify(at);
    if (here !== stood) { stood = here; since = Date.now(); dead.clear(); }
    const next = await reachable(ON_SCREEN.filter(([name]) => !dead.has(name)));
    const now = `${here} ${next?.name}`;
    if (now !== last) { last = now; same = 0; }
    if (next && ++same > TRIES) {
      dead.add(next.name);
      const found = `"${next.name}" did nothing in season ${at?.season}, week ${at?.week}`;
      report.deadButtons.push(found);
      console.log(`note: ${found}`);
      await page.screenshot({ path: join(OUT, `dead-button-${report.deadButtons.length}.png`) });
      continue;
    }
    if (Date.now() - since > STUCK_MS) throw new Error(`stuck on the way to ${what}: nothing that can be tapped moves it on, at ${JSON.stringify(at)}, with ${await onTop()} on screen`);
    if (Date.now() > until) throw new Error(`${what} not reached in ${budget / 1000} s, at ${JSON.stringify(at)}`);
    if (next) {
      await touch(next);
      report.taps.push(`${seconds()}s ${at ? `S${at.season} W${at.week} ` : ''}${next.name}`);
    }
    await page.waitForTimeout(150);
  }
}

let doing = '';
async function stage(name, run) {
  doing = name;
  const from = Date.now();
  const note = await within(STAGE_MS, `${name} never ended`, run());
  noErrors();
  const file = `${report.stages.length + 1}-${name.replace(/\W+/g, '-')}`;
  await page.screenshot({ path: join(OUT, `${file}.png`) });
  const save = await read(() => { const s = window.__nrlState(); return { version: s.version, text: JSON.stringify(s) }; });
  writeFileSync(join(OUT, `${file}-v${save.version}.json`), save.text);
  const took = Math.round((Date.now() - from) / 1000);
  report.stages.push({ name, seconds: took, note });
  console.log(`ok  ${name} (${took} s)${note ? `: ${note}` : ''}`);
}

const tap = (selector, options) => page.locator(selector).first().tap(options);

async function newClub() {
  await page.goto(BASE, { waitUntil: 'load' });
  await tap('[data-nrl-next]', { timeout: 30_000 });
  await tap('[data-nrl-start]');
  // One league to start in, so nothing is asked: the next thing up is the club and its Tin Shed (#101).
  await page.locator('[data-expansion-work]').waitFor({ timeout: 60_000 });
}

/** What the guided taps are asking for now, or null with none on screen. */
const guide = () => read(() => document.querySelector('.nrl-tutorial:not([hidden]) [data-step]')?.getAttribute('data-step') ?? null);

/** Do what the opening asks, tapping only what it rings, until `done()` (#101). */
async function followTheRing(what, done) {
  const until = Date.now() + 60_000;
  while (!(await done())) {
    noErrors();
    if (Date.now() > until) throw new Error(`the opening never got to ${what}: at the step ${await guide()}, with ${await onTop()} on screen`);
    const next = await reachable([
      // A choice the coach makes inside a ring: where to build, whom to sign and as what.
      ['the role', '[data-role-picker] [data-role-confirm]:not([disabled])'],
      ['sign', '.nrl-recruit-signbar:not([hidden]) .nrl-recruit-sign:not([disabled])'],
      ['build here', '.nrl-placebar:not([hidden]) .nrl-placebar-go:not([disabled])'],
      ...(await guide() === 'recruit' ? [['a player', '[data-recruit-card]:not([data-selected])']] : []),
    ]) ?? await read(() => {
      const r = document.querySelector('.nrl-tutorial:not([hidden]) .nrl-tutorial-cutout')?.getBoundingClientRect();
      return r ? { name: 'the ring', x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    });
    if (next) {
      await touch(next);
      report.taps.push(`${seconds()}s ${await guide()}: ${next.name}`);
    }
    await page.waitForTimeout(700);
  }
}

async function watchMatch() {
  await tap('[data-expansion-work]');
  await followTheRing('the first match', async () => (await page.locator('[data-match-panel]').count()) > 0);
  await page.locator('#game-root canvas').waitFor();
  // It opens in Highlights (#100). The scouting card's own button starts it; the last speed is the fastest.
  if (await page.locator('[data-watch="highlights"]').getAttribute('aria-pressed') !== 'true') throw new Error('the match did not open in Highlights');
  await tap('[data-tip-off]');
  await tap('[data-match-panel] [aria-label^="Speed"] >> nth=-1');
  await page.screenshot({ path: join(OUT, 'match.png') });
  // A call in the middle of a clip: the reel is picked again and the match goes on.
  await tap('[data-calls]');
  await tap('[data-call="three"]:not([disabled])');
  const full = page.locator('[data-back-to-club]');
  let stops = 0, hints = 0;
  for (const end = Date.now() + MATCH_MS; !(await full.count()); await page.waitForTimeout(250)) {
    noErrors();
    // The highlights stop for the coach at the breaks and on a run: he plays on.
    const on = await reachable([['play on', '[data-match-panel] [data-waiting]']]);
    if (on) {
      // The first time he closes the game instead: the match comes back at the same stop.
      if (await page.locator('[data-match-hint]').count()) hints++;
      if (!stops) {
        await tap('[data-match-exit]');
        await page.locator('[data-match-panel]').waitFor({ state: 'detached' });
        await page.goto(BASE, { waitUntil: 'load' });
        // Continue goes straight back into it.
        await tap('[data-nrl-continue-1]', { timeout: 30_000 });
        await page.locator('[data-match-panel] [data-waiting]').waitFor({ timeout: 30_000 });
        await page.waitForTimeout(500);
        // Mick has said it: the hint does not come back with the match.
        if (await page.locator('[data-match-hint]').count()) hints++;
      }
      await tap('[data-match-panel] [data-waiting]');
      stops++;
    }
    if (Date.now() > end) throw new Error('the match did not reach full time');
  }
  if (hints !== 1) throw new Error(`the word on making a call was up at ${hints} stops, not one`);
  if (stops < 3) throw new Error(`the highlights stopped ${stops} times, not at every break`);
  await tap('[data-report]');
  await page.locator('[data-box-score]').waitFor();
  // The box score adds up: each side's points are its score.
  const box = await read(() => {
    const cells = [...document.querySelectorAll('[data-box-score] tfoot td')].map((n) => Number(n.textContent));
    return {
      players: document.querySelectorAll('[data-box-score] tbody tr').length,
      points: cells[1],
      scores: [...document.querySelectorAll('[data-quarters] tbody .nrl-box-total')].map((n) => Number(n.textContent)),
    };
  });
  if (box.players < 5 || box.scores.length !== 2 || !box.scores.includes(box.points)) throw new Error(`the box score does not match the result: ${JSON.stringify(box)}`);
  return `full time ${box.scores.join('–')}, ${box.players} players in the box score, ${stops} stops`;
}

/** Back at the club after it: build one place and sign one player, by the ring alone. */
async function buildAndSign() {
  const before = await read(() => { const s = window.__nrlState(); return { places: s.facilities.length, squad: s.squad.length }; });
  // Off the report, then off the full-time card.
  const leave = ['close the dialog', 'back to the club'].map((name) => ON_SCREEN.find((row) => row[0] === name));
  for (const end = Date.now() + 15_000; await page.locator('[data-match-panel], .nrl-report-modal').count(); await page.waitForTimeout(300)) {
    if (Date.now() > end) throw new Error(`could not leave the match, with ${await onTop()} on screen`);
    const next = await reachable(leave);
    if (next) await touch(next);
  }
  // Off the path first: Week 2 has the Concrete Classic, whose buttons sit where the opening's bubble does.
  await tap('[data-hud="advance"]');
  await tap('[data-review-events]');
  await tap('[data-open-opportunity="classic"]');
  await page.locator('[data-classic-home]').waitFor();
  const bubble = () => page.locator('.nrl-tutorial-bubble').first();
  await bubble().waitFor({ state: 'hidden' }).catch(() => { throw new Error('the opening is drawn over the Concrete Classic'); });
  await page.screenshot({ path: join(OUT, 'classic.png') });
  await page.keyboard.press('Escape');
  await page.locator('[data-classic-home]').waitFor({ state: 'detached' });
  await bubble().waitFor({ state: 'visible' });
  await followTheRing('the end', () => read(() => window.__nrlState().settings.tutorialDone));
  const after = await read(() => { const s = window.__nrlState(); return { places: s.facilities.length, squad: s.squad.length }; });
  if (after.places !== before.places + 1 || after.squad !== before.squad + 1) throw new Error(`the opening ended with ${JSON.stringify(after)}, from ${JSON.stringify(before)}`);
  return `the opening took ${report.taps.length} taps by the ring`;
}

async function play() {
  const executablePath = process.env.CHROMIUM_PATH ?? (existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined);
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--use-gl=swiftshader'] });
  try {
    const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on('pageerror', (e) => report.errors.push(`page error: ${e.stack ?? e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') report.errors.push(`console error: ${m.text()}`); });
    let frozen = false;
    try {
      await stage('new club', newClub);
      if (!QUICK) {
        await stage('watched match', watchMatch);
        await stage('build and sign', buildAndSign);
      }
      await stage('end of the season', async () => {
        const at = await playUntil('the end of the season', (s) => s.season > 1 || s.phase === 'next-season-choice', SEASON_MS);
        // Every match since was skipped, so that is how the next one is offered.
        const watch = await read(() => window.__nrlState().settings.watch);
        if (watch !== 'result') throw new Error(`the way of watching was not remembered: ${watch}`);
        return `week ${at.week}`;
      });
      await stage('next season', async () => {
        await playUntil('next season', (s) => s.season === 2 && s.phase !== 'next-season-choice', 60_000);
      });
      await stage('first week of the next season', async () => {
        const from = await where();
        const at = await playUntil('the first week of the next season', (s) => s.steps > from.steps, 90_000);
        return `season ${at.season}, week ${at.week}`;
      });
      await stage('reload and continue', async () => {
        const before = await where();
        await page.goto(BASE, { waitUntil: 'load' });
        await tap('[data-nrl-continue-1]', { timeout: 30_000 });
        await page.locator('[data-hud="advance"]').waitFor({ timeout: 30_000 });
        const after = await where();
        for (const key of ['season', 'week', 'preseason', 'steps']) {
          if (after[key] !== before[key]) throw new Error(`the save came back at ${JSON.stringify(after)}, not ${JSON.stringify(before)}`);
        }
      });
    } catch (err) {
      frozen = /froze/.test(err.message);
      if (!frozen) await page.screenshot({ path: join(OUT, 'failed.png') }).catch(() => {});
      throw err;
    } finally {
      if (!frozen) report.ended = await where().catch(() => null);
    }
  } finally {
    // A frozen page can hold this up too; the exit below takes the browser with it.
    await within(10_000, 'the browser did not close', browser.close()).catch(() => {});
  }
}

let server = null;
const stopServer = () => { if (server) try { process.kill(-server.pid); } catch { /* gone */ } };
// The preview is detached, so an interrupt does not reach it: stop it on any exit.
process.on('exit', stopServer);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

if (!EXTERNAL) await requireFreePort(PORT);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
try {
  if (!EXTERNAL) {
    let dist = argv.includes('--dist') ? argv[argv.indexOf('--dist') + 1] : null;
    if (!dist) {
      dist = join(OUT, 'dist');
      await new Promise((res, rej) => {
        spawn('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { stdio: 'inherit' })
          .on('exit', (code) => (code === 0 ? res() : rej(new Error(`vite build failed (${code})`))));
      });
    }
    const preview = startPreview({ dist, port: PORT });
    server = preview.server;
    await preview.ready;
  }
  await play();
  report.ok = true;
  console.log(`The club plays: a new club to the first week of season 2 in ${seconds()} s.`);
} catch (e) {
  // A page error is the cause; what the script was waiting for is only the symptom.
  report.failed = report.errors[0] ?? stripVTControlCharacters(e.message);
  console.error(`FAILED${doing ? ` at "${doing}"` : ''}: ${report.failed}`);
  if (report.taps.length) console.error(`Last taps: ${report.taps.slice(-8).join(' | ')}`);
  process.exitCode = 1;
} finally {
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  stopServer();
}
process.exit();
