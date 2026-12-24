import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { HOST, requireFreePort, startPreview } from '../lib/previewServer.mjs';
export { confirmStartingLeague, setupStep, setupStepNow, slotMenu } from './newClub.mjs';

// Playwright serializes this function into a fresh page, so keep it self-contained.
export function enableCardWeek() {
  localStorage.setItem('hoops-sim-labs', JSON.stringify({ visible: true, on: { 'card-week': true }, hintsSeen: [] }));
  localStorage.setItem('hoops-sim.iosInstallHintShown', '1');
}

/**
 * Hold the page's date at `now`, from its next load on, so a new career draws the same deal every run.
 * Not page.clock (#1751): that fakes the timers and frames too, and replays the ones it missed in one go. On a slow
 * machine the page then has no time left to draw, and Playwright's wait for a still element runs out.
 */
export function holdDate(page, now) {
  return page.addInitScript((now) => {
    const Real = Date;
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
  }, now);
}

/**
 * The weekly summary card (#368) opens after each advance once the club is back.
 * Probes using this helper close that card, take the default kick and auto-resolve BIFF.
 */
export function closeWeekSummary() {
  new MutationObserver(() => {
    document.querySelector('[data-week-summary] [data-summary-close]')?.click();
    document.querySelector('.nrl-mo-restart [data-restart-lane="middle"]')?.click();
    document.querySelector('.biff[data-mode=intro] [data-hb-skip], .biff[data-mode=result] [data-hb-continue]')?.click();
  }).observe(document, { childList: true, subtree: true, attributeFilter: ['data-mode'] });
}

/**
 * An init script: Build opens in List for a walk that reads the List rows' copy (#1115 made
 * Cards the default). Only when the coach has not picked, so a tap on the switch still holds.
 */
export function buildListView() {
  if (!localStorage.getItem('hoops-sim.buildView')) localStorage.setItem('hoops-sim.buildView', 'list');
}

/**
 * An init script: Recruit opens in List for a walk that signs from, or reads, the List rows
 * (docs/specs/recruit-redesign.md made Cards the default). Only when the coach has not picked.
 */
export function recruitListView() {
  if (!localStorage.getItem('hoops-sim.recruitView')) localStorage.setItem('hoops-sim.recruitView', 'list');
}

/**
 * An init script: Developer settings shown in Settings, as after five quick taps on the title
 * logo (Leon, 8 Dec 2026; the key is DEV_SETTINGS_UNLOCK_KEY in storageKeys.ts). For a walk
 * that opens the page; runDevUnlock (portrait/devUnlock.mjs) walks the taps themselves.
 * It runs on every load, so it would undo Hide developer settings on a reload.
 */
export function unlockDevSettings() {
  localStorage.setItem('hoops-sim-dev-settings-unlocked', '1');
}

export const argv = process.argv.slice(2);
const sizeArg = argv.includes('--size') ? argv[argv.indexOf('--size') + 1] : process.env.E2E_SIZES;
export const SIZES = (sizeArg ?? '956x330 844x390').split(/\s+/).filter(Boolean).map((s) => s.split('x').map(Number));
if (SIZES.some(([w, h]) => !(w > 0 && h > 0))) {
  console.error(`bad --size "${sizeArg}": want WxH, e.g. 956x330`);
  process.exit(2);
}
/** Safari's landscape boost on a 16 Pro Max: 956 / 440, its landscape over portrait width. */
export const BOOST = 2.17;
export const OUT_ROOT = process.env.E2E_OUT ?? 'e2e-output';
const PORT = Number(process.env.E2E_PORT ?? 4198);
const EXTERNAL = process.env.E2E_URL;
export const BASE = `${EXTERNAL ?? `http://${HOST}:${PORT}/`}?e2e`;
export const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
export const log = (...a) => console.log(...a);

// ── Server: a production build served by `vite preview` ──────────────────────
const servers = [];
// The prologue section has its own production build. Keep the normal WebKit
// sections on the shipping settings, even when they share this process.
export async function startServer({ commercial = false } = {}) {
  const external = commercial ? process.env.E2E_PROLOGUE_URL : EXTERNAL;
  if (external) return external + '?e2e' + (commercial ? '&commercial=1' : '');
  const port = commercial ? PORT + 1 : PORT;
  const base = `http://${HOST}:${port}/?e2e`;
  const dist = join(OUT_ROOT, commercial ? 'dist-prologue' : 'dist-webkit');
  await requireFreePort(port);
  log('building…');
  await new Promise((res, rej) => {
    const b = spawn('npx', ['vite', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], {
      stdio: 'inherit', env: { ...process.env, VITE_E2E_ADVANCE_PROBE: '1', ...(commercial ? { VITE_COMMERCIAL: '1' } : {}) },
    });
    b.on('exit', (code) => (code === 0 ? res() : rej(new Error(`vite build failed (${code})`))));
  });
  const { server, ready } = startPreview({ dist, port });
  servers.push(server);
  await ready;
  return base;
}
export function stopServer() {
  for (const server of servers.splice(0)) try { process.kill(-server.pid); } catch { /* gone */ }
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopServer(); process.exit(130); });

// ── A page that goes away ────────────────────────────────────────────────────
/** What took a page away, for a failure line: Playwright says "has been closed" for a crash, a close and a lost browser alike (#1343). */
export function watchPage(browser, page) {
  const gone = [];
  for (const event of ['crash', 'close']) page.on(event, () => gone.push(event));
  return async () => {
    await new Promise((r) => setTimeout(r, 250)); // The error can land before its event.
    return `[page ${gone.join(' then ') || 'open'}, browser ${browser.isConnected() ? 'connected' : 'gone'}]`;
  };
}

// ── In-page probes ───────────────────────────────────────────────────────────
/**
 * Problems with `box` and `buttons` (selectors): the box must lie inside the
 * viewport, each button too, and the button must be what a tap at its centre hits.
 */
export function reachProblems(page, box, buttons) {
  return page.evaluate(async ([box, buttons]) => {
    const W = window.innerWidth, H = window.innerHeight;
    const out = [];
    const inside = (r) => r.left >= -1 && r.top >= -1 && r.right <= W + 1 && r.bottom <= H + 1;
    const b = document.querySelector(box);
    if (!b) return [`${box} not shown`];
    // Where it settles: a sheet rises into place (nrl-sheet-up), and beside the rail (#1633) its
    // foot is 4px from the screen's, so part-way up it is still under the edge.
    // The rise is on the sheet's region, so wait for the box's and its ancestors'.
    const rising = document.getAnimations().filter((a) => a.effect?.target?.contains?.(b));
    await Promise.race([Promise.all(rising.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 1000))]);
    const br = b.getBoundingClientRect();
    if (!inside(br)) out.push(`${box} outside the ${W}×${H} viewport (${Math.round(br.left)},${Math.round(br.top)}–${Math.round(br.right)},${Math.round(br.bottom)})`);
    for (const sel of buttons) {
      const el = document.querySelector(sel);
      if (!el) { out.push(`${sel} missing`); continue; }
      const r = el.getBoundingClientRect();
      if (!inside(r)) { out.push(`${sel} off screen (${Math.round(r.top)}–${Math.round(r.bottom)} of ${H})`); continue; }
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      if (!hit || !el.contains(hit)) out.push(`${sel} covered (a tap hits ${hit?.className || hit?.tagName})`);
    }
    return out;
  }, [box, buttons]);
}

/**
 * The top-right corner (#1378): the ✉ inbox (a red pill "✉ n TO ANSWER" while a decision
 * waits) beside ⚙. Both must be on screen, take a tap at their centre, keep their text whole,
 * and overlap neither each other nor the resource strip. (Both are 32px chips whose ::after
 * pads the tap to 44px, so their drawn size is not checked here.)
 */
export function topRightProblems(page) {
  return page.evaluate(() => {
    const W = window.innerWidth, H = window.innerHeight;
    const out = [];
    const shown = (e) => e && !e.hidden && e.getClientRects().length > 0;
    const overlap = (a, b) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
    const inbox = document.querySelector('[data-nav-inbox]');
    const gear = document.querySelector('[data-nav-gear]');
    const strip = document.querySelector('.nrl-resource-strip');
    for (const [name, e] of [['the ✉ inbox', inbox], ['⚙', gear]]) {
      if (!shown(e)) { out.push(`${name} not shown`); continue; }
      const r = e.getBoundingClientRect();
      if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) out.push(`${name} off the ${W}×${H} screen`);
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      if (!hit || !e.contains(hit)) out.push(`${name} covered (a tap hits ${hit?.className || hit?.tagName})`);
      // The text's own box, not scrollWidth: the ::after that pads the tap overhangs the chip.
      const range = document.createRange();
      range.selectNodeContents(e);
      const t = range.getBoundingClientRect();
      if (t.left < r.left - 0.5 || t.right > r.right + 0.5 || t.top < r.top - 0.5 || t.bottom > r.bottom + 0.5) out.push(`${name} clips its text "${e.textContent}" (${Math.round(t.width)}×${Math.round(t.height)} in ${Math.round(r.width)}×${Math.round(r.height)})`);
    }
    if (shown(inbox) && shown(gear) && overlap(inbox.getBoundingClientRect(), gear.getBoundingClientRect())) out.push('the ✉ inbox overlaps ⚙');
    if (shown(inbox) && shown(strip) && overlap(inbox.getBoundingClientRect(), strip.getBoundingClientRect())) out.push('the ✉ inbox overlaps the resource strip');
    return out;
  });
}

/** Multiply the used font size of every element under `root` by `k` (Safari's boost, reconstructed). */
export function boostFonts(page, root, k) {
  return page.evaluate(([root, k]) => {
    const r = document.querySelector(root);
    if (!r) return 0;
    const els = [r, ...r.querySelectorAll('*')];
    const sizes = els.map((e) => parseFloat(getComputedStyle(e).fontSize));
    els.forEach((e, i) => { e.style.fontSize = `${sizes[i] * k}px`; });
    return sizes[0] * k;
  }, [root, k]);
}

/** Whether `sel` scrolls (its content is taller than its box and it can scroll). */
export function scrolls(page, sel) {
  return page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return false;
    const oy = getComputedStyle(e).overflowY;
    return e.scrollHeight > e.clientHeight + 1 && (oy === 'auto' || oy === 'scroll');
  }, sel);
}

/**
 * Whether the copy in `sel` is all readable: it fits its box unscrolled, or it
 * scrolls inside it. The dock (Broadcast Quiet) gives the bubble more room than
 * the old nav did, so boosted welcome copy can fit whole at 844×390; what #206
 * guards against is copy cut off with no way to reach it.
 */
export function fitsOrScrolls(page, sel) {
  return page.evaluate((sel) => {
    const e = document.querySelector(sel);
    if (!e) return false;
    const oy = getComputedStyle(e).overflowY;
    return e.scrollHeight <= e.clientHeight + 1 || oy === 'auto' || oy === 'scroll';
  }, sel);
}

/**
 * Back to the grounds (#1377: there is no home tab). CLUB's sheet comes down with CLUB;
 * a screen with the lit tab again (the dock is a toggle), or Escape for one no tab owns
 * (the Guide, Settings); a screen from a CLUB tile lights CLUB, which brings up the tiles
 * first, so it loops. A decision dialog over a screen is left for the walk to answer.
 * `press` taps by default; a walk in a window with a mouse (no touch) passes a click.
 */
export async function toGrounds(page, press = (loc) => loc.tap()) {
  for (let i = 0; i < 4; i++) {
    if (await page.locator('.nrl-nav-sheet:not([hidden])').count()) {
      await press(page.locator('.nrl-nav [data-nav-more]'));
      continue;
    }
    if (!(await page.locator('.nrl-screen-region').count())) return;
    // The ✉ inbox is a toggle too (#1378).
    const inbox = page.locator('[data-nav-inbox][aria-current="page"]');
    if (await inbox.count()) { await press(inbox.first()); continue; }
    const lit = page.locator('.nrl-nav > .nrl-btn[aria-current="page"]');
    if (await lit.count()) await press(lit.first());
    else await page.keyboard.press('Escape');
  }
}

/**
 * Destinations inside another sheet: the sheet, then what opens them there (#1377,
 * docs/specs/club-dock.md rule 4). Recruit is SQUAD's segment; Drills and Kit bag are
 * TRAINING's (Drills is TRAINING's own screen with the club loop on); Game plan and
 * Plays are MATCHDAY's, with Coach calls and the Playbook behind their links; Fixtures,
 * Ladder and History are SEASON's (the ladder shares the fixtures' sheet, 3h); Missions
 * is SEASON ▸ Events; Contracts is Finance's VIEW ▸.
 */
const NAV_VIA = {
  recruit: ['squad', '.nrl-sq-tabs [data-seg="recruit"]'],
  drills: ['training', null],
  kitbag: ['training', '[data-dock-seg="kitbag"]'],
  plan: ['lineup', '[data-dock-seg="plan"]'],
  plays: ['lineup', '[data-dock-seg="plays"]'],
  calls: ['plan', '[data-plan-calls]'],
  playbook: ['plays', '[data-plays-playbook]'],
  fixtures: ['events', '[data-dock-seg="fixtures"]'],
  ladder: ['events', '[data-dock-seg="ladder"]'],
  history: ['events', '[data-dock-seg="history"]'],
  missions: ['events', null],
  contracts: ['finance', '[data-finance-contracts]'],
};

/** The ⚙ menu's items, top right (#1377). */
const GEAR = new Set(['help', 'settings', 'quit']);

/**
 * Walks that name Squad expect List rows. Cards and List share the same screen key,
 * so use the header switch to identify the view.
 */
const SQUAD_VIEW = { squad: 'list' };
const SQUAD_SHEET = '.nrl-screen-region[data-screen-key="squad"]';

/**
 * Open a destination as a player would: its dock tab, CLUB then its tile, the ⚙ menu,
 * or the sheet that holds it then the control there. A tab tapped while its own sheet
 * is open closes it (the dock is a toggle), so an open sheet is left as it is.
 * 'club' is the grounds; 'office' is CLUB's tiles.
 */
/**
 * The ✉ inbox beside ⚙ (#1378): News, with Needs you on top. Its own button, not a tab or a
 * CLUB tile; a red pill "✉ n TO ANSWER" while a decision waits.
 */
export async function openInbox(page) {
  if (await page.locator('.nrl-screen-region[data-screen-key="news"]').count()) return;
  await page.locator('[data-nav-inbox]').tap();
  await page.locator('.nrl-screen-region[data-screen-key="news"]').waitFor();
}

/**
 * Open one of the blocks under the League sheet's strip (#1651): 'board' (The board wants),
 * 'about' (the league and its career path) or 'extras' (the season's cups, camps and challenges).
 * Left open if it already is: a second tap would close it.
 */
export async function openLeaguePanel(page, id) {
  const chip = page.locator(`[data-league-chip="${id}"]`);
  await chip.waitFor();
  if (await chip.getAttribute('aria-expanded') !== 'true') await chip.click();
  await page.locator(`[data-league-panel="${id}"]:not([hidden])`).waitFor();
}

/** The decisions popup from the inbox's Needs you (#1378; it was the grounds' decisions card). */
export async function openDecisionsFromInbox(page) {
  await openInbox(page);
  await page.locator('[data-news-needs] [data-decisions-open]').tap();
  await page.locator('[data-decisions]').waitFor();
}

export async function openNav(page, id) {
  // Just turned back to landscape: the rotate prompt hides the dock until it clears (#1740).
  await page.waitForFunction(() => innerWidth < innerHeight || !document.documentElement.classList.contains('nrl-rotate-on'));
  if (id === 'club') { await toGrounds(page); return; }
  if (id === 'news') { await openInbox(page); return; }
  if (id === 'office') {
    if (!(await page.locator('.nrl-nav-sheet:not([hidden])').count())) await page.locator('.nrl-nav [data-nav-more]').tap();
    return;
  }
  if (SQUAD_VIEW[id]) {
    if (await page.locator('.nrl-screen-region[data-screen-key="recruit"]').count()) await page.locator('.nrl-sq-tabs [data-seg="squad"]').tap();
    else if (!(await page.locator(SQUAD_SHEET).count())) await dockTab(page, 'squad');
    await page.locator(SQUAD_SHEET).waitFor();
    const view = page.locator(`${SQUAD_SHEET} [data-squad-view="${SQUAD_VIEW[id]}"]`);
    if (await view.getAttribute('aria-pressed') !== 'true') await view.tap();
    await page.locator(`.nrl-screen-region[data-screen-key="${id}"]`).waitFor();
    return;
  }
  if (await page.locator(`.nrl-screen-region[data-screen-key="${id}"]`).count()) return;
  if (GEAR.has(id)) {
    await page.locator('[data-nav-gear]').tap();
    await page.locator(`.nrl-gear-menu [data-screen="${id}"]`).tap();
    return;
  }
  if (NAV_VIA[id]) {
    const [via, sel] = NAV_VIA[id];
    await openNav(page, via);
    if (sel) await page.locator(sel).first().tap();
    return;
  }
  if (await dockTab(page, id)) return;
  const more = page.locator('.nrl-nav [data-nav-more]');
  if (!(await more.count())) throw new Error(`no nav item for "${id}"`);
  if (!(await page.locator('.nrl-nav-sheet:not([hidden])').count())) await more.tap();
  await page.locator(`.nrl-nav-sheet [data-screen="${id}"]`).tap();
}

/** Its dock tab, if it has one showing: true when tapped. */
async function dockTab(page, id) {
  const direct = page.locator(`.nrl-nav > .nrl-btn[data-screen="${id}"]`);
  if (!(await direct.count()) || !(await direct.first().isVisible())) return false;
  // Lit for another of its sheets (SQUAD for Recruit): the grounds first, or the tap would close that.
  if ((await direct.first().getAttribute('aria-current')) === 'page' && (await page.locator('.nrl-screen-region').count())) {
    await toGrounds(page);
  }
  await direct.first().tap();
  return true;
}

export const NO_INSETS = { l: 0, t: 0, r: 0, b: 0 };

/**
 * SKIP in the speed pill, to full time. The first tap arms it; a second inside 300ms of
 * that is ignored (SKIP_REPEAT_MS, #601), so the second waits that out. On a slow runner
 * it can land after the arm has run out (SKIP_ARM_MS) and only arm it again: still armed
 * after the tap means it has not gone, so tap once more.
 */
export async function skipFromPill(page) {
  // The required restart choice covers the pill; its menu offers the same skip.
  const restartMenu = page.getByRole('button', { name: 'Match menu', exact: true });
  if (await restartMenu.isVisible()) {
    await restartMenu.tap();
    await page.locator('.nrl-mo-sheet [data-skip]').tap();
    return;
  }
  const skip = page.locator('.nrl-mo-controls [data-skip-pill]');
  const armed = page.locator('[data-skip-pill][data-armed]');
  await skip.tap();
  await armed.waitFor();
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(400);
    await skip.tap();
    if (!(await armed.count())) return;
  }
}

/**
 * The match's one speed button (SuperCOOKED 40) to `speed`: it shows the speed playing and each tap
 * moves it on (1× → 2× → 4× → 8× → 1×), so tap until it reads the one wanted.
 */
export async function setMatchSpeed(page, speed) {
  const b = page.locator('.nrl-mo-controls .nrl-mo-speed');
  for (let i = 0; i < 4 && (await b.getAttribute('data-speed')) !== String(speed); i++) await b.tap();
  const now = await b.getAttribute('data-speed');
  if (now !== String(speed)) throw new Error(`the speed button reads ×${now}, not ×${speed}`);
}

/**
 * One PLAY WEEK. A League career may ask about closing event entries, then a decision,
 * then either a match or a rest week that simply moves on.
 * Returns 'match' or 'week'.
 */
export async function advanceOnce(page) {
  const before = await page.evaluate(() => {
    const s = window.__nrlState();
    return `${s.season}:${s.week}:${s.preseason}`;
  });
  await page.locator('.nrl-dock [data-hud="advance"]').tap();
  const outcome = () => page.waitForFunction((b) => {
    if (document.querySelector('.nrl-mo-controls')) return 'match';
    if (document.querySelector('[data-skip-events]')) return 'events';
    if (document.querySelector('[data-ask-proceed], [data-confirm-advance]')) return 'ask';
    const s = window.__nrlState();
    if (`${s.season}:${s.week}:${s.preseason}` !== b
      && document.querySelector('body:not(.nrl-match-active) [data-hud="advance"]')) return 'week';
    return null;
  }, before, { timeout: 30000 }).then((h) => h.jsonValue(), async (err) => {
    // Say what the club was showing: "waitForFunction timed out" alone can't be traced from a CI log.
    const seen = await page.evaluate(() => {
      const s = window.__nrlState(), words = (sel) => [...document.querySelectorAll(sel)].map((n) => n.textContent.trim().slice(0, 120));
      return { week: `${s.season}:${s.week}:${s.preseason}`, button: words('.nrl-dock [data-hud="advance"]')[0], off: document.querySelector('.nrl-dock [data-hud="advance"]')?.disabled,
        match: document.body.classList.contains('nrl-match-active'), dialogs: words('.nrl-modal, [role="dialog"]'), toasts: words('.nrl-toast') };
    }).catch((e) => e.message);
    throw new Error(`Play Week from ${before} led nowhere in 30 s: ${JSON.stringify(seen)} (${err.message.split('\n')[0]})`);
  });
  let next = await outcome();
  for (let i = 0; i < 4 && (next === 'events' || next === 'ask'); i++) {
    const sel = next === 'events' ? '[data-skip-events]' : '[data-ask-proceed], [data-confirm-advance]';
    await page.locator(sel).first().tap();
    next = await outcome();
  }
  if (next === 'match') {
    const go = page.locator('.nrl-mo-plan .nrl-mo-plan-go');
    if (await go.count() && await go.first().isVisible()) await go.first().tap();
  }
  if (next !== 'match' && next !== 'week') throw new Error(`advance stopped at ${next}`);
  return next;
}

/**
 * Season-one unlock progress as a League career reads it (#831, #844): trials do not
 * count; `round` is the next league round (league rounds played + 1), not the
 * calendar week; home and win come from any competitive result this season.
 */
export async function leagueUnlockProgress(page) {
  return page.evaluate(() => {
    const s = window.__nrlState();
    let played = 0;
    let home = false;
    let win = false;
    for (const i of s.competitions?.instances ?? []) {
      if (i.season !== s.season || i.definition.format.kind === 'exhibition') continue;
      for (const f of i.fixtures) {
        if (f.status !== 'completed' || !f.result || (f.homeId !== s.clubId && f.awayId !== s.clubId)) continue;
        const atHome = f.homeId === s.clubId;
        if (atHome) home = true;
        if (atHome ? f.result.homeScore > f.result.awayScore : f.result.awayScore > f.result.homeScore) win = true;
        if (i.definition.format.kind === 'league' && i.definition.stages.find((st) => st.id === f.stageId)?.kind === 'league') played++;
      }
    }
    return { round: played + 1, home, win, reputation: s.reputation, week: s.week };
  });
}

/** Play one PLAY WEEK on the phone, skipping any match to full time, and wait for the week to move. */
export async function playSkippedWeek(page) {
  const before = await page.evaluate(() => { const s = window.__nrlState(); return `${s.season}:${s.week}`; });
  if (await advanceOnce(page) === 'match') {
    await page.locator('.nrl-mo-controls [data-pause]').tap();
    await page.locator('.nrl-mo-sheet [data-skip]').tap();
    await leaveFullTimeForClub(page);
  }
  await page.waitForFunction((b) => { const s = window.__nrlState(); return `${s.season}:${s.week}` !== b; }, before, { timeout: 60000 });
}

/** Keep advancing rest weeks until a match is on screen. */
export async function advanceToMatch(page) {
  for (let i = 0; i < 8; i++) {
    if (await advanceOnce(page) === 'match') return;
  }
  throw new Error('no match within 8 advances');
}

/** Leave the played match, then defer its optional Card Week pick when one is waiting. */
export async function leaveFullTimeForClub(page) {
  const button = page.locator('.nrl-mo-ft [data-back-to-club]');
  await button.waitFor({ timeout: 120000 });
  const hasImpact = await button.evaluate(node => {
    const opensImpact = node.textContent.startsWith('Pick cards');
    node.click();
    return opensImpact;
  });
  if (hasImpact) await page.locator('[data-impact-later]').tap();
  await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock');
}

/** Play a real match through the phone controls, then wait for its held week. */
export async function playPhoneWeek(page, onResult = async () => {}) {
  const before = await page.evaluate(() => { const s = window.__nrlState(); return `${s.season}:${s.week}:${s.preseason}`; });
  await openNav(page, 'club');
  if (await advanceOnce(page) !== 'match') {
    await page.waitForFunction(b => { const s = window.__nrlState(); return `${s.season}:${s.week}:${s.preseason}` !== b; }, before);
    return;
  }
  await page.locator('.nrl-mo-controls [data-skip-pill]').waitFor({ timeout: 60000 });
  await skipFromPill(page);
  await page.locator('.nrl-mo-ft [data-back-to-club]').waitFor({ timeout: 120000 });
  await onResult();
  await leaveFullTimeForClub(page);
  await page.waitForFunction(b => { const s = window.__nrlState(); return `${s.season}:${s.week}:${s.preseason}` !== b; }, before);
}

/**
 * Play the separate trial phase so existing probes still start at round 1.
 * A tall viewport is turned sideways first: a touch phone held upright is the
 * rotate card, and the match is played at 844×390, then the viewport is put back.
 */
export async function playTrials(page, onResult) {
  const size = page.viewportSize();
  if (size.width < size.height) await page.setViewportSize({ width: 844, height: 390 });
  while (await page.evaluate(() => [1, 2].includes(window.__nrlState().preseason))) await playPhoneWeek(page, onResult);
  if (size.width < size.height) await page.setViewportSize(size);
}

/** Every card on a screen has its picture painted, with none of the card's own text, tags or prices over it (#1722). */
export async function pictureProblems(page, screen) {
  await page.waitForFunction((sel) => {
    const cards = [...document.querySelectorAll(`${sel} .nrl-cardpart`)];
    return cards.length && cards.every((card) => card.querySelector('.nrl-cardpart-picture[data-painted]'));
  }, screen, { timeout: 10_000 });
  return page.locator(screen).evaluate((sheet) => [...sheet.querySelectorAll('.nrl-cardpart')].flatMap((card) => {
    const picture = card.querySelector('.nrl-cardpart-picture');
    const box = picture.getBoundingClientRect();
    const name = card.getAttribute('aria-label');
    const pixels = picture.getContext('2d').getImageData(0, 0, picture.width, picture.height).data;
    let inked = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) inked++;
    return [
      ...(inked < pixels.length / 4 * 0.2 ? [`blank picture on ${name}`] : []),
      ...(box.width < 100 || box.height < 48 ? [`small picture on ${name}: ${box.width}x${box.height}`] : []),
      ...[...card.querySelectorAll('*')].filter((node) => {
        if (node.contains(picture)) return false;
        const other = node.getBoundingClientRect();
        return other.width && other.height && other.left < box.right - 1 && other.right > box.left + 1 && other.top < box.bottom - 1 && other.bottom > box.top + 1;
      }).map((node) => `${node.className} over the picture on ${name}`),
    ];
  }));
}
