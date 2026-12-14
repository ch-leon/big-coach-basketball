// #999: the Missions screen on an iPhone held sideways (667×375 and 844×390), at Normal and
// Large text. A fresh Local career plays to Week 5 (Round 1) and builds a Scout Office; the
// offers are put straight on the live career (how they turn up is tested in vitest). Opened
// from Squad ▸ ⋯ it shows the Roundabout and the Bush Bus on offer, then the bus blocked
// without a Scout Office and short of Electrolytes, each with its reason. It walks the send flow
// (offer, the player step with the blocked players and their reasons, the ask, a confirm
// that lists both matches missed), Cancels (nothing spent), confirms (he is away, the offer
// gone), reloads (still away), and calls him home: Cancel, then confirm (back, nothing paid
// back). At every step each text block must read whole: inside its card and the screen,
// not cut, not overlapping its neighbours, not under 10px, not under the dock, and each
// button tappable. Each step's dialog is also measured as it opens, nothing scrolled: every
// confirm line and both buttons inside the dialog and its list's visible box, the player list
// showing at least three rows with the buttons just under it; and Squad's row for him holds
// all it has and overlaps neither neighbour. The longest strings are the real ones: the goer is the longest-named
// first-grader, the player step carries the cones line (a short squad is never refused for cover).
// A Card Week career has no Missions entry: tests/ui/screens/missions.test.ts proves
// that (a Card Week career is a different start). Screenshots go to e2e-output/webkit/missions/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, buildListView, closeWeekSummary, confirmStartingLeague, log, openNav, playSkippedWeek, setupStep, squadMenu } from '../common.mjs';

const SCREEN = '[data-missions-screen]';
const PICK = '[data-mission-pick]';
const ASK = '[data-mission-ask]';
const CONFIRM = '[data-mission-dialog]';
const CALL = '[data-mission-call-dialog]';
const SIZES = [[667, 375], [844, 390]];

/** Put a text size on the root the way Settings does, and in the save (drills.mjs). */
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

/**
 * Every text block under `root` (`texts`) reads whole. Each is scrolled into view, then must
 * sit inside its own box (`boxes`, its nearest) and the screen, not be cut, not overlap any
 * other text block in that box (bounding rects, so a chip spilling into the next column
 * shows), be at least 10px, and be what a tap at its centre finds (so neither the dock nor a
 * sheet covers it). Blocks matching `mayCut` may end in an ellipsis (see below). Returns the
 * problems and how many blocks it measured.
 */
function fitProblems(page, root, texts, boxes, mayCut = '') {
  return page.evaluate(([root, texts, boxes, mayCut]) => {
    const out = [];
    const r0 = document.querySelector(root);
    if (!r0) return { out: [`${root} not shown`], n: 0 };
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
    const all = [...r0.querySelectorAll(texts)].filter((n) => n.getClientRects().length);
    const label = (n) => `${n.className || n.tagName} "${n.textContent.trim().replace(/\s+/g, ' ').slice(0, 48)}"`;
    const r1 = (n) => Math.round(n);
    for (const text of all) {
      text.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = text.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const box = text.parentElement?.closest(boxes) ?? r0;
      const b = box.getBoundingClientRect();
      if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1)
        out.push(`${label(text)} runs out of its ${box.className.split(' ')[0]} (${r1(r.left)},${r1(r.top)}–${r1(r.right)},${r1(r.bottom)} in ${r1(b.left)},${r1(b.top)}–${r1(b.right)},${r1(b.bottom)})`);
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${label(text)} is off the ${innerWidth}×${innerHeight} screen`);
      const cs = getComputedStyle(text);
      // `mayCut` (a Squad name, as every row there does) may end in an ellipsis across, keeping
      // the 3em a squeezed name keeps (recruit.ts); never cut top or bottom.
      const cutOk = mayCut && text.matches(mayCut);
      if (cutOk && r.width < 3 * parseFloat(cs.fontSize) - 1) out.push(`${label(text)} is ${Math.round(r.width)}px wide, under 3em`);
      if (cs.overflow !== 'visible' && ((!cutOk && text.scrollWidth > text.clientWidth + 1) || text.scrollHeight > text.clientHeight + 1)) out.push(`${label(text)} is cut`);
      if (!cutOk && cs.textOverflow === 'ellipsis' && text.scrollWidth > text.clientWidth + 1) out.push(`${label(text)} ends in an ellipsis`);
      const px = parseFloat(cs.fontSize);
      if (px < 10) out.push(`${label(text)} is ${px}px`);
      // Nothing else at its centre: not the dock, not another sheet.
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      if (hit && !text.contains(hit) && !hit.contains(text)) out.push(`${label(text)} is covered by ${hit.className || hit.tagName}`);
      // Its neighbours in the same box: no two text blocks share a pixel.
      for (const other of all) {
        if (other === text || other.contains(text) || text.contains(other)) continue;
        if ((other.parentElement?.closest(boxes) ?? r0) !== box) continue;
        const o = other.getBoundingClientRect();
        const w = Math.min(r.right, o.right) - Math.max(r.left, o.left);
        const h = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
        if (w > 0.5 && h > 0.5 && all.indexOf(other) > all.indexOf(text)) out.push(`${label(text)} overlaps ${label(other)} by ${r1(w)}×${r1(h)}px`);
      }
    }
    return { out, n: all.length };
  }, [root, texts, boxes, mayCut]);
}

const offerCard = (page, id) => page.locator(`${SCREEN} [data-mission-offer="${id}"]`);
const sendButton = (page, id) => page.locator(`${SCREEN} [data-mission-send="${id}"]`);
async function sendOffer(page, id) {
  await offerCard(page, id).tap();
  await sendButton(page, id).tap();
}

const SCREEN_TEXT = '.nrl-screen-title, .nrl-back, .nrl-loop-amount, .nrl-missions-h, .nrl-missions-name, .nrl-missions-line, .nrl-cardpart-title, .nrl-cardpart-effect, .nrl-cardpart-hint, .nrl-cardpart-reason, .nrl-missions-empty, .nrl-missions-receipt, .nrl-missions-card .nrl-btn, .nrl-missions-row .nrl-btn, .nrl-missions-status, .nrl-club-offers-bar .nrl-btn';
const SCREEN_BOX = '.nrl-cardpart, .nrl-club-offers-bar, .nrl-missions-card, .nrl-missions-row, .nrl-missions-section, .nrl-screen-head';
const PICK_TEXT = 'h2, .nrl-scouts-line, .nrl-drills-pname, .nrl-drills-pos, .nrl-drills-why, .nrl-missions-pick, .nrl-drills-actions .nrl-btn';
const PICK_BOX = '.nrl-drills-player, .nrl-drills-dialog';
/** As it opens, the head and the buttons in sight (the rows scroll), and at least three rows showing. */
const PICK_OPEN = { texts: 'h2, .nrl-scouts-line', list: true };
const DIALOG_TEXT = 'h2, .nrl-scouts-line, .nrl-drills-sumlabel, .nrl-missions-cvalue, .nrl-missions-match, .nrl-drills-status, .nrl-missions-asks .nrl-btn, .nrl-drills-actions .nrl-btn';
const DIALOG_BOX = '.nrl-missions-cline, .nrl-drills-dialog';

/**
 * Each button scrolled into view: inside the screen, a finger's size, and what a tap at its
 * centre hits once the notice queue has cleared.
 */
function tapProblems(page, buttons) {
  return page.evaluate((buttons) => {
    const out = [];
    for (const sel of buttons) {
      const b = document.querySelector(sel);
      if (!b) { out.push(`${sel} missing`); continue; }
      b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = b.getBoundingClientRect();
      const column = b.matches('.nrl-cardpart') ? b.closest('.nrl-missions-col')?.getBoundingClientRect() : null;
      // A tall card can scroll inside the sheet. Its visible area still needs a full tap target.
      const top = column ? Math.max(r.top, column.top) : r.top;
      const bottom = column ? Math.min(r.bottom, column.bottom) : r.bottom;
      if (r.left < -1 || top < -1 || r.right > innerWidth + 1 || bottom > innerHeight + 1) { out.push(`${sel} off screen (${Math.round(top)}–${Math.round(bottom)} of ${innerHeight})`); continue; }
      const minHeight = column ? 44 : 38;
      if (bottom - top < minHeight) out.push(`${sel} has ${Math.round(bottom - top)}px in view`);
      const hit = document.elementFromPoint((r.left + r.right) / 2, (top + bottom) / 2);
      if (!hit || !b.contains(hit)) out.push(`${sel} covered (a tap hits ${hit?.className || hit?.tagName})`);
    }
    return out;
  }, buttons);
}

/**
 * A step's dialog as it opens, nothing scrolled: every text block and each button sits inside
 * the dialog's box and inside the visible box of every scroller it is in (its client rect, not
 * after scrollIntoView), so the whole confirm reads before Send. With `list`, the who-goes
 * numbers too: how many player rows the list shows and the gaps under it. Returns the problems
 * and the numbers.
 */
function openProblems(page, root, texts, buttons, list = false) {
  return page.evaluate(([root, texts, buttons, list]) => {
    const out = [];
    const r0 = document.querySelector(root);
    if (!r0) return { out: [`${root} not shown`], nums: {} };
    const modal = r0.closest('.nrl-modal') ?? r0;
    for (const n of [modal, ...modal.querySelectorAll('*')]) if (n.scrollTop) n.scrollTop = 0;
    const r1 = (n) => Math.round(n);
    const label = (n) => `${String(n.className || n.tagName).split(' ')[0]} "${n.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
    const clip = (n) => { const b = n.getBoundingClientRect(); return { left: b.left + n.clientLeft, top: b.top + n.clientTop, right: b.left + n.clientLeft + n.clientWidth, bottom: b.top + n.clientTop + n.clientHeight }; };
    const nodes = [...r0.querySelectorAll(texts), ...buttons.map((s) => document.querySelector(s)).filter(Boolean)].filter((n) => n.getClientRects().length);
    for (const n of nodes) {
      const r = n.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const boxes = [['dialog', clip(modal)]];
      for (let a = n.parentElement; a && a !== modal.parentElement; a = a.parentElement) {
        const oy = getComputedStyle(a).overflowY;
        if (oy !== 'visible') boxes.push([String(a.className).split(' ').slice(0, 2).join('.'), clip(a)]);
      }
      for (const [name, b] of boxes) {
        if (r.top < b.top - 1 || r.bottom > b.bottom + 1 || r.left < b.left - 1 || r.right > b.right + 1) {
          out.push(`${label(n)} is out of sight of ${name} (${r1(r.top)}–${r1(r.bottom)} in ${r1(b.top)}–${r1(b.bottom)})`);
          break;
        }
      }
    }
    const nums = {};
    const m = modal.getBoundingClientRect();
    const acts = r0.querySelector('.nrl-drills-actions')?.getBoundingClientRect();
    if (acts) nums.under = r1(m.bottom - parseFloat(getComputedStyle(modal).paddingBottom) - acts.bottom);
    if (list) {
      const l = r0.querySelector('.nrl-drills-dlist');
      const rows = [...l.querySelectorAll('.nrl-drills-player')];
      const pitch = rows.length > 1 ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top : rows[0]?.getBoundingClientRect().height ?? 0;
      nums.listH = r1(l.clientHeight);
      nums.rowPitch = r1(pitch);
      nums.rowsShown = pitch ? Math.round((l.clientHeight / pitch) * 10) / 10 : 0;
      nums.gap = acts ? r1(acts.top - l.getBoundingClientRect().bottom) : null;
      if (rows.length >= 3 && nums.rowsShown < 3) out.push(`the list shows ${nums.rowsShown} rows (${nums.listH}px, a row every ${nums.rowPitch}px)`);
      if (nums.gap !== null && nums.gap > 16) out.push(`${nums.gap}px between the list and the buttons`);
    }
    // The dialog fills its room: no blank band under the buttons while the list is cut short.
    const l = r0.querySelector('.nrl-drills-dlist');
    if (l && l.scrollHeight > l.clientHeight + 1 && nums.under > 12) out.push(`the list scrolls with ${nums.under}px blank under the buttons`);
    return { out, nums };
  }, [root, texts, buttons, list]);
}

/**
 * Squad's row for him: everything in it sits inside the row's box, and the row does not
 * overlap the rows either side of it. Returns the problems and the row's height.
 */
function rowProblems(page, row) {
  return page.evaluate((row) => {
    const out = [];
    const r0 = document.querySelector(row);
    if (!r0) return { out: [`${row} missing`], h: 0 };
    const b = r0.getBoundingClientRect();
    const r1 = (n) => Math.round(n);
    for (const n of r0.querySelectorAll('*')) {
      if (!n.getClientRects().length) continue;
      const r = n.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.top < b.top - 1 || r.bottom > b.bottom + 1 || r.left < b.left - 1 || r.right > b.right + 1)
        out.push(`${String(n.className || n.tagName).split(' ')[0]} "${n.textContent.trim().slice(0, 30)}" runs out of the row (${r1(r.top)}–${r1(r.bottom)} in ${r1(b.top)}–${r1(b.bottom)})`);
    }
    for (const [side, o] of [['before', r0.previousElementSibling], ['after', r0.nextElementSibling]]) {
      if (!o) continue;
      const r = o.getBoundingClientRect();
      const h = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
      if (h > 0.5) out.push(`the row overlaps the one ${side} by ${r1(h)}px`);
    }
    return { out, h: r1(b.height) };
  }, row);
}

/**
 * Scroll Squad's list so `row` sits wholly below the sticky group head at the top of the list
 * (and inside the list): a row half under the head would be covered whatever its layout. Only
 * the list scrolls, never the row into view (fitProblems' scrollIntoView keeps it where it is,
 * as it is already in view). Returns how far below the head the row's top sits.
 */
function clearOfHeads(page, row) {
  return page.evaluate((row) => {
    const r0 = document.querySelector(row);
    if (!r0) return { ok: false, why: `${row} missing`, below: 0 };
    const list = r0.closest('.nrl-squad-list');
    const headH = Math.max(0, ...[...list.querySelectorAll('.nrl-squad-group')].map((h) => h.getBoundingClientRect().height));
    const top = () => r0.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientTop;
    list.scrollTop = Math.max(0, list.scrollTop + top() - headH - 2);
    const b = list.getBoundingClientRect();
    const r = r0.getBoundingClientRect();
    const below = Math.round(top() - headH);
    if (below < 0) return { ok: false, why: `the row sits ${-below}px under the sticky head`, below };
    if (r.bottom > b.top + list.clientTop + list.clientHeight + 1) return { ok: false, why: `the row runs ${Math.round(r.bottom - b.top - list.clientTop - list.clientHeight)}px past the list's foot`, below };
    return { ok: true, below };
  }, row);
}

/**
 * Wait for `row`'s sheet to finish rising (dom.ts nrl-sheet-up: 12px over 180ms). WebKit gives
 * each getBoundingClientRect the sheet's place at that instant, not one place for the whole
 * script, so two rects read a few milliseconds apart on a rising sheet disagree: the row and
 * the one after it, read later and so higher, looked 1px into each other on a slow runner.
 */
const landed = (page, row) => page.evaluate((row) =>
  Promise.all((document.querySelector(row)?.closest('.nrl-screen-region')?.getAnimations() ?? []).map((a) => a.finished.catch(() => {}))), row);

/** Measure the unobstructed layout, including the space the game returns when a notice ends.
 * clubOfferCards.mjs exercises the same action with live queued notices. */
function waitForClearLayout(page) {
  return page.waitForFunction(() => !document.querySelector('.nrl-toast-lane:not([hidden]) > .nrl-toast') &&
    !document.documentElement.style.getPropertyValue('--nrl-toast-lift'), null, { timeout: 45000 });
}

/**
 * Check `root` reads whole and its buttons are tappable, note how many blocks were measured,
 * and take the shot from the top of each scroller (or with `view` scrolled into sight).
 */
async function look(page, rec, shot, tag, root, texts, boxes, buttons = [], view = null, open = null) {
  await page.waitForTimeout(350); // a dialog's entrance
  await waitForClearLayout(page);
  // A dialog first as it opens, before anything is scrolled into view.
  if (open) {
    const { out, nums } = await openProblems(page, root, open.texts ?? texts, buttons, open.list === true);
    rec.problems.push(...out.map((p) => `${tag} as it opens: ${p}`));
    rec.notes.push(`${tag} ${Object.entries(nums).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  }
  const { out, n } = await fitProblems(page, root, texts, boxes);
  rec.problems.push(...out.map((p) => `${tag}: ${p}`));
  rec.problems.push(...(await tapProblems(page, buttons)).map((p) => `${tag}: ${p}`));
  rec.notes.push(`${tag} ${n} blocks`);
  await page.evaluate(([root, view]) => {
    for (const n of document.querySelector(root)?.querySelectorAll('*') ?? []) if (n.scrollTop) n.scrollTop = 0;
    if (view) document.querySelector(view)?.scrollIntoView({ block: 'end' });
  }, [root, view]);
  await shot(tag);
}

/** Open Missions as a player does: Squad, then ⋯ ▸ Missions. */
async function openMissions(page) {
  await openNav(page, 'club');
  await openNav(page, 'squad');
  await squadMenu(page, '[data-squad-missions]');
  await page.locator(SCREEN).waitFor();
}

/** Put the offers, the Scout Office and the Electrolytes on the live career (nothing out). */
function scene(page, { offers = ['roundabout', 'bushBus'], scout = true, smarts = 40 } = {}) {
  return page.evaluate(({ offers, scout, smarts }) => {
    const s = window.__nrlState();
    const now = s.competitions.calendar.elapsedIntervals;
    s.clubLoop.smarts = smarts;
    // A random injury or ban by Week 5 leaves nine fit players, and then nobody is left out of first grade
    // (the cones line). Start every send flow with a fit squad so the line is always there.
    for (const p of s.squad) { p.injuredWeeks = 0; if ('suspendedWeeks' in p) p.suspendedWeeks = 0; }
    s.clubLoop.missions.offers = offers.map((missionId) => ({ missionId, offeredAt: now, lapsesAfter: now + 2,
      why: missionId === 'showAndTell' ? 'afterOutreach' : 'random' }));
    const office = s.facilities.find((f) => f.defId === 'scoutOffice') ?? window.__nrlOffice;
    if (office) window.__nrlOffice = office;
    s.facilities = s.facilities.filter((f) => f.defId !== 'scoutOffice').concat(scout && office ? [office] : []);
  }, { offers, scout, smarts });
}

const missions = (page) => page.evaluate(() => {
  const s = window.__nrlState();
  return { smarts: s.clubLoop.smarts, out: s.clubLoop.missions.out, offers: s.clubLoop.missions.offers.map((o) => o.missionId), log: s.clubLoop.missions.log.length };
});

/** The player step for the bus, the longest-named player who can go, the ask and the confirm, at one size. Ends with Cancel. */
async function sendFlow(page, rec, shot, tag) {
  await scene(page);
  await openMissions(page);
  await sendOffer(page, 'bushBus');
  await page.locator(PICK).waitFor();
  const blocked = await page.locator(`${PICK} [data-mission-block]`).count();
  if (!blocked) rec.problems.push(`${tag}: no player is shown blocked`);
  if (!(await page.locator(`${PICK} [data-mission-block="not-first-grade"]`).count())) rec.problems.push(`${tag}: the cones line is not shown`);
  await look(page, rec, shot, `${tag}-player`, PICK, PICK_TEXT, PICK_BOX, [`${PICK} [data-mission-cancel]`], null, PICK_OPEN);
  const goer = await page.locator(`${PICK} [data-mission-player]:not([data-mission-block])`).evaluateAll((rows) =>
    rows.map((r) => ({ id: r.getAttribute('data-mission-player'), name: r.querySelector('.nrl-drills-pname').textContent })).sort((a, b) => b.name.length - a.name.length)[0]);
  if (!goer) throw new Error(`${tag}: nobody can go`);
  await page.locator(`${PICK} [data-mission-player="${goer.id}"]`).tap();
  await page.locator(ASK).waitFor();
  const groups = await page.locator(`${ASK} [data-mission-ask-group]`).count();
  if (groups !== 4) rec.problems.push(`${tag}: the ask has ${groups} groups`);
  await look(page, rec, shot, `${tag}-ask`, ASK, DIALOG_TEXT, DIALOG_BOX, [`${ASK} [data-mission-ask-group="outside-backs"]`, `${ASK} [data-mission-cancel]`], null, {});
  await page.locator(`${ASK} [data-mission-ask-group="outside-backs"]`).tap();
  await page.locator(CONFIRM).waitFor();
  const read = await page.evaluate((d) => {
    const box = document.querySelector(d);
    return { matches: [...box.querySelectorAll('[data-confirm-match]')].map((n) => n.textContent), back: box.querySelector('[data-confirm-back]').textContent,
      price: box.querySelector('[data-confirm-price] [data-currency="smarts"] .nrl-num')?.textContent, left: box.querySelector('[data-confirm-left] [data-currency="smarts"] .nrl-num')?.textContent,
      reward: box.querySelector('[data-confirm-reward]').textContent, stars: box.querySelector('[data-confirm-reward] [data-stars]')?.getAttribute('data-stars'), text: box.textContent };
  }, CONFIRM);
  if (read.matches.length !== 2) rec.problems.push(`${tag}: the confirm lists ${read.matches.length} matches missed (${read.matches.join(' / ')}), want two`);
  if (read.price !== '16' || read.left !== '24') rec.problems.push(`${tag}: the confirm reads price ${read.price}, left ${read.left}`);
  if (!/^Back forWeek \d+$/.test(read.back)) rec.problems.push(`${tag}: the confirm's back reads "${read.back}"`);
  if (!/^Brings backAn outside back, about ★+, give or take/.test(read.reward) || !read.stars) rec.problems.push(`${tag}: the confirm's reward reads "${read.reward}" (stars ${read.stars})`);
  if (/\d+–\d+/.test(read.reward)) rec.problems.push(`${tag}: the confirm shows a rating range`);
  const named = await page.evaluate((d) => window.__nrlState().freeAgents.map((p) => p.name).filter((n) => document.querySelector(d).textContent.includes(n)), CONFIRM);
  if (named.length) rec.problems.push(`${tag}: the confirm names ${named.join(', ')}`);
  rec.notes.push(`${tag} confirm: ${goer.name}; ${read.matches.join(' / ')}; ${read.back.replace('Back for', 'back ')}`);
  await look(page, rec, shot, `${tag}-confirm`, CONFIRM, DIALOG_TEXT, DIALOG_BOX, [`${CONFIRM} [data-mission-confirm]`, `${CONFIRM} [data-mission-cancel]`], null, {});
  await page.locator(`${CONFIRM} [data-mission-cancel]`).tap();
  await page.locator(CONFIRM).waitFor({ state: 'detached' });
  const after = await missions(page);
  if (after.smarts !== 40 || after.out || after.offers.length !== 2) rec.problems.push(`${tag}: Cancel left ${JSON.stringify(after)}`);
  return goer;
}

/**
 * The player step with a reason that names a match. The game counts cover as it will be at the
 * match (playerAssignments.ts projectCampDeparture): a player one week from fit, or a week from
 * the end of a ban, plays. So the setup does not count on the squad it finds: everyone is made
 * fit and free, then players from the bottom of the squad list are put out for 50 weeks (beyond
 * any recovery) until exactly 9 can play (the nine starters, no bench: a short side). None is refused for cover: the club plays a man down.
 * The setup is checked before the reason is read, and a missing reason fails at once.
 */
async function noCover(page, rec, shot, tag) {
  const saved = await page.evaluate(() => {
    const s = window.__nrlState();
    const was = s.squad.map((p) => [p.id, p.injuredWeeks, p.suspendedWeeks ?? 0]);
    for (const p of s.squad) { p.injuredWeeks = 0; p.suspendedWeeks = 0; }
    let fit = s.squad.length;
    for (const p of [...s.squad].reverse()) { if (fit <= 9) break; p.injuredWeeks = 50; fit--; }
    return was;
  });
  const setup = await page.evaluate(() => {
    const s = window.__nrlState();
    return { fit: s.squad.filter((p) => p.injuredWeeks === 0 && !p.suspendedWeeks).length, squad: s.squad.length, out: s.clubLoop.missions.out?.playerId ?? null };
  });
  if (setup.fit !== 9 || setup.out) rec.problems.push(`${tag}: the short-squad setup left ${setup.fit} of ${setup.squad} fit (want 9) and ${setup.out ?? 'nobody'} away`);
  await openMissions(page);
  await sendOffer(page, 'roundabout');
  await page.locator(PICK).waitFor();
  const blocks = await page.locator(`${PICK} [data-mission-block]`).evaluateAll((rows) => rows.map((r) => r.getAttribute('data-mission-block')));
  const free = await page.locator(`${PICK} [data-mission-player]:not([data-mission-block])`).count();
  // There is no minimum squad: a short club is never refused a mission for cover, it plays a man down.
  if (blocks.includes('no-cover')) rec.problems.push(`${tag}: a mission was refused for cover with ${setup.fit} of ${setup.squad} fit`);
  else if (free === 0) rec.problems.push(`${tag}: nobody can go with ${setup.fit} of ${setup.squad} fit (blocks: ${[...new Set(blocks)].join(', ')})`);
  else rec.notes.push(`${tag}: ${free} can go with ${setup.fit} of ${setup.squad} fit, none refused for cover`);
  await look(page, rec, shot, `${tag}-player-nocover`, PICK, PICK_TEXT, PICK_BOX, [`${PICK} [data-mission-cancel]`], null, PICK_OPEN);
  await page.locator(`${PICK} [data-mission-cancel]`).tap();
  await page.evaluate((was) => {
    const s = window.__nrlState();
    for (const [id, inj, sus] of was) { const p = s.squad.find((q) => q.id === id); p.injuredWeeks = inj; p.suspendedWeeks = sus; }
  }, saved);
}

export async function runMissions(browser) {
  const out = join(OUT_ROOT, 'webkit', 'missions');
  mkdirSync(out, { recursive: true });
  const rec = { tag: 'missions', problems: [], notes: [] };
  const [w0, h0] = SIZES[1];
  const ctx = await browser.newContext({ viewport: { width: w0, height: h0 }, hasTouch: true, serviceWorkers: 'block' });
  await ctx.addInitScript(closeWeekSummary);
  await ctx.addInitScript(buildListView); // reads the List rows
  const page = await ctx.newPage();
  page.on('pageerror', (e) => rec.problems.push(e.message));
  let at = `${w0}x${h0}`;
  const shot = (name) => page.waitForTimeout(250).then(() => page.screenshot({ path: join(out, `${at}-${name}.png`) }));
  /** Run `fn` at each phone size and text size. */
  const everySize = async (fn) => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      at = `${width}x${height}`;
      for (const size of ['normal', 'large']) {
        await textSize(page, size);
        await fn(size);
      }
    }
    await textSize(page, 'normal');
  };
  try {
    await page.goto(BASE);
    await setupStep(page, 1);
    await page.locator('[data-nrl-clubname]').fill('Mission Club');
    await setupStep(page, 2);
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    // A Scout Office (opened early, as scouts.mjs does; the unlock is not what this checks).
    await page.evaluate(() => {
      const s = window.__nrlState();
      if (s.unlocks && !s.unlocks.facilities.includes('scoutOffice')) s.unlocks = { ...s.unlocks, facilities: [...s.unlocks.facilities, 'scoutOffice'] };
      s.money += 50000;
    });
    await openNav(page, 'club');
    await openNav(page, 'build');
    const office = page.locator('[data-screen-key="build"] [data-facility="scoutOffice"]');
    if (!/the scouts: 4 new faces · the Bush Bus/.test(await office.textContent())) rec.problems.push('the Scout Office tile does not name the Bush Bus');
    await office.tap();
    await page.waitForSelector('.nrl-placebar:not([hidden])');
    await page.locator('.nrl-placebar [data-place-go]').tap();
    await page.waitForFunction(() => window.__nrlState().facilities.some((f) => f.defId === 'scoutOffice'));
    // Play to Round 1: jobs start there.
    await openNav(page, 'club');
    for (let i = 0; i < 8 && (await page.evaluate(() => window.__nrlState().week)) < 5; i++) await playSkippedWeek(page);
    const week = await page.evaluate(() => window.__nrlState().week);
    if (week !== 5) throw new Error(`reached Week ${week}, not Week 5`);

    // The screen with two offers, then the bus blocked: no Scout Office, then short of Electrolytes.
    await everySize(async (size) => {
      await scene(page);
      await openMissions(page);
      await look(page, rec, shot, `${size}-offers`, SCREEN, SCREEN_TEXT, SCREEN_BOX, [`${SCREEN} [data-mission-send="roundabout"]`, `${SCREEN} [data-mission-offer="bushBus"]`, `${SCREEN} [data-back]`]);
      // The second offer, scrolled to: the Bush Bus with every term showing.
      await look(page, rec, shot, `${size}-offers-bus`, SCREEN, SCREEN_TEXT, SCREEN_BOX, [], `${SCREEN} [data-mission-offer="bushBus"]`);
      // Show and Tell while the club has no scarf: its Brings back names Nan's Scarf and what it does (#1013).
      await scene(page, { offers: ['showAndTell'] });
      await openMissions(page);
      const tell = (await page.locator(`${SCREEN} [data-mission-offer="showAndTell"] [data-term-back]`).textContent()) ?? '';
      if (!/Nan's Scarf\. \+2 Snags a week while the wearer is fit and at the club\./.test(tell)) rec.problems.push(`${at} ${size}: Show and Tell does not name the scarf ("${tell}")`);
      await look(page, rec, shot, `${size}-offers-tell`, SCREEN, SCREEN_TEXT, SCREEN_BOX, [], `${SCREEN} [data-mission-offer="showAndTell"]`);
      for (const [why, opts] of [['Needs a Scout Office.', { scout: false }], ['Need 6 more Electrolytes.', { smarts: 10 }]]) {
        await scene(page, opts);
        await openMissions(page);
        const said = (await page.locator(`${SCREEN} [data-mission-offer="bushBus"] [data-mission-why]`).textContent())?.trim();
        if (said !== why) rec.problems.push(`${at} ${size}: the bus says "${said}", want "${why}"`);
        await offerCard(page, 'bushBus').press('Enter');
        if (!(await sendButton(page, 'bushBus').isDisabled())) rec.problems.push(`${at} ${size}: the bus can be sent (${why})`);
        await look(page, rec, shot, `${size}-blocked-${opts.scout === false ? 'office' : 'smarts'}`, SCREEN, SCREEN_TEXT, SCREEN_BOX, [`${SCREEN} [data-mission-send="bushBus"]`], `${SCREEN} [data-mission-offer="bushBus"]`);
      }
    });

    // The send flow to the confirm, and Cancel; then a short squad is still allowed to send.
    let goer = null;
    await everySize(async (size) => {
      goer = await sendFlow(page, rec, shot, size);
      await noCover(page, rec, shot, size);
    });

    // Send him for real: away, the bus offer gone, the Roundabout says one at a time.
    await scene(page);
    await openMissions(page);
    await sendOffer(page, 'bushBus');
    await page.locator(`${PICK} [data-mission-player="${goer.id}"]`).tap();
    await page.locator(`${ASK} [data-mission-ask-group="outside-backs"]`).tap();
    await page.locator(`${CONFIRM} [data-mission-confirm]`).tap();
    await page.locator(CONFIRM).waitFor({ state: 'detached' });
    const sent = await missions(page);
    if (sent.out?.playerId !== goer.id || sent.out?.missionId !== 'bushBus' || sent.smarts !== 24 || sent.offers.join() !== 'roundabout')
      rec.problems.push(`after the confirm: ${JSON.stringify(sent)}`);
    if (!(await page.locator(`${SCREEN} [data-mission-away="${goer.id}"]`).count())) rec.problems.push('the screen does not show him away');
    const roundabout = (await page.locator(`${SCREEN} [data-mission-offer="roundabout"] [data-mission-why]`).textContent())?.trim();
    if (roundabout !== 'Two Weeks on the Bush Bus is still out. One at a time, coach.') rec.problems.push(`the Roundabout says "${roundabout}"`);
    // Squad's list names the trip (its short name: the full one has no room beside a name at large text) and the week he is back for.
    await openNav(page, 'club');
    await openNav(page, 'squad');
    const line = await page.locator(`[data-mission-absence="${goer.id}"] .nrl-row-note`).textContent().catch(() => null);
    if (!/^Bush Bus · back Wk 7$/.test(line ?? '')) rec.problems.push(`Squad's line for him reads "${line}"`);
    rec.notes.push(`squad line: "${line}"`);
    // His name and the line under it read whole in the row, at each size, wherever his row falls:
    // where it is, the first row of a position group (under the group's head), and the last row
    // of the list. The other two are the same row with another player away (out.playerId swapped
    // for the measure, then put back), so the check does not hang on who went or the squad's order.
    await everySize(async (size) => {
      const places = [['his row', goer.id]];
      await openNav(page, 'club');
      await openNav(page, 'squad');
      const others = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.nrl-squad-list > .nrl-row')];
        const firsts = rows.filter((r) => r.previousElementSibling?.classList.contains('nrl-squad-group'));
        return { first: (firsts[1] ?? firsts[0])?.getAttribute('data-row-player'), last: rows.at(-1)?.getAttribute('data-row-player') };
      });
      for (const [where, id] of [['first in a group', others.first], ['last in the list', others.last]]) if (id && id !== goer.id) places.push([where, id]);
      // Each with his own name, then with a 24-letter one (put back after), so a long name on any
      // squad is measured: the name may end in an ellipsis like every Squad row's; the mission line may not.
      for (const [where, id] of places) for (const long of [false, true]) {
        const was = await page.evaluate(([id, long]) => {
          const s = window.__nrlState();
          s.clubLoop.missions.out.playerId = id;
          const p = s.squad.find((q) => q.id === id);
          const name = p.name;
          if (long) p.name = 'Bartholomew Quartermaine';
          return name;
        }, [id, long]);
        await openNav(page, 'club');
        await openNav(page, 'squad');
        await waitForClearLayout(page);
        const row = `[data-mission-absence="${id}"]`;
        await landed(page, row); // the rects below are compared with each other: none while the sheet moves
        const placed = await clearOfHeads(page, row);
        const tag = `${at} ${size} squad row (${where}${long ? ', long name' : ''})`;
        if (!placed.ok) rec.problems.push(`${tag}: ${placed.why}`);
        const { out } = await fitProblems(page, row, '.nrl-row-name, .nrl-row-note', '.nrl-row-who', '.nrl-row-name');
        rec.problems.push(...out.map((p) => `${tag}: ${p}`));
        const boxed = await rowProblems(page, row);
        rec.problems.push(...boxed.out.map((p) => `${tag}: ${p}`));
        rec.notes.push(`${tag} ${boxed.h}px, ${placed.below}px below the sticky head`);
        if (id === goer.id) await shot(`${size}-squad-away${long ? '-long' : ''}`);
        await page.evaluate(([id, name]) => { window.__nrlState().squad.find((q) => q.id === id).name = name; }, [id, was]);
      }
      await page.evaluate((id) => { window.__nrlState().clubLoop.missions.out.playerId = id; }, goer.id);
    });
    // A reload keeps him away.
    await page.reload();
    await page.locator('[data-nrl-continue-1]').tap();
    await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
    const reloaded = await missions(page);
    if (reloaded.out?.playerId !== goer.id || reloaded.smarts !== 24) rec.problems.push(`after the reload: ${JSON.stringify(reloaded)}`);
    await page.evaluate(() => { window.__nrlState().clubLoop.missions.offers = []; });

    // Away with CALL HOME, the call-home confirm and its Cancel, at every size.
    await everySize(async (size) => {
      await openMissions(page);
      if (!(await page.locator(`${SCREEN} [data-mission-away="${goer.id}"]`).count())) rec.problems.push(`${at} ${size}: not shown away`);
      await look(page, rec, shot, `${size}-away`, SCREEN, SCREEN_TEXT, SCREEN_BOX, [`${SCREEN} [data-mission-call-home]`]);
      await page.locator(`${SCREEN} [data-mission-call-home]`).tap();
      await page.locator(CALL).waitFor();
      await look(page, rec, shot, `${size}-callhome`, CALL, DIALOG_TEXT, DIALOG_BOX, [`${CALL} [data-mission-call-confirm]`, `${CALL} [data-mission-cancel]`], null, {});
      await page.locator(`${CALL} [data-mission-cancel]`).tap();
      await page.locator(CALL).waitFor({ state: 'detached' });
      const still = await missions(page);
      if (still.out?.playerId !== goer.id || still.smarts !== 24) rec.problems.push(`${at} ${size}: Cancel left ${JSON.stringify(still)}`);
    });

    // Call him home: back, nothing comes back, the Electrolytes not refunded, and a receipt.
    await openMissions(page);
    await page.locator(`${SCREEN} [data-mission-call-home]`).tap();
    await page.locator(`${CALL} [data-mission-call-confirm]`).tap();
    await page.locator(CALL).waitFor({ state: 'detached' });
    const home = await missions(page);
    if (home.out || home.smarts !== 24 || home.log !== 1) rec.problems.push(`after calling him home: ${JSON.stringify(home)}`);
    // A second, longer receipt (the Roundabout's fee) so the list has two.
    await page.evaluate(() => {
      const s = window.__nrlState();
      const now = s.competitions.calendar.elapsedIntervals;
      const p = [...s.squad].sort((a, b) => b.name.length - a.name.length)[0];
      s.clubLoop.missions.log.unshift({ missionId: 'roundabout', playerId: p.id, playerName: p.name, season: s.season, leftAt: now - 1, backAt: now, calledHome: false, reward: { kind: 'cash', amount: 3000 } });
    });
    await everySize(async (size) => {
      await openMissions(page);
      const n = await page.locator(`${SCREEN} [data-mission-receipt]`).count();
      if (n !== 2) rec.problems.push(`${at} ${size}: ${n} receipts`);
      await look(page, rec, shot, `${size}-receipts`, SCREEN, SCREEN_TEXT, SCREEN_BOX, [], `${SCREEN} [data-missions-receipts]`);
    });
  } catch (e) {
    rec.problems.push(e.stack ?? String(e));
    await shot('failure').catch(() => {});
  } finally { await ctx.close(); }
  log(`${rec.problems.length ? 'FAIL' : 'ok '} missions${rec.problems.length ? `: ${rec.problems.join('; ')}` : `: ${rec.notes.join('; ')}`}`);
  writeFileSync(join(out, 'report.json'), JSON.stringify(rec, null, 2));
  return rec.problems.length;
}
