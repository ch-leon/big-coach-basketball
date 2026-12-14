// #1023: Office ▸ Sponsors on an iPhone held sideways. A fresh Local career opens the
// screen with no Sponsor Board (the list greyed under a line saying to build one), builds
// a board, plays slots until it has 15 Snags, and at Normal and then Large text checks that
// the sign spaces, the Snags and the eight sponsors read whole, that a sponsor that can't be
// approached says why, and that Cancel spends nothing. Then it sits down with Dazza's, plays
// on until it has 15 again, sits down a second time and sees it signed, reloads and finds it
// saved, and plays on to a league match whose report lists $160 from Dazza's. Last, the
// two gear sponsors (#1014, checkGear): the item on each row, the store's signing step and
// its boots in the kit bag, and the physio's tape arriving on reload with a News line.
// Then (#1062, checkSignDown) Sheds FM's sign comes down from a full board, Cancel first,
// the space goes to a sit-down with Dazza's, and a reload keeps it.
// Screenshots go to e2e-output/webkit/sponsors/ (the CI artifact).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, advanceOnce, buildListView, closeWeekSummary, confirmStartingLeague, log, openNav, playSkippedWeek, reachProblems, setupStep, squadMenu } from '../common.mjs';

const SCREEN = '[data-sponsors-screen]';
const DIALOG = '[data-sitdown-dialog]';
const APPLIED = '[data-sitdown-applied]';
const DAZZA = `${SCREEN} [data-sponsor="dazzasUtes"]`;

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
    for (const text of root.querySelectorAll('.nrl-cardpart-title, .nrl-loop-amount, [data-sponsor-pays], [data-sponsor-perk], [data-sponsor-gear], [data-sponsor-why], .nrl-spon-noboard, .nrl-sup-mick, .nrl-sup-line, .nrl-sup-list li')) {
      const row = text.closest('[data-sponsor], .nrl-screen-head');
      const col = text.closest('[data-sponsors-list], .nrl-spon-info') ?? root;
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

/** Toasts left from a reload or played weeks (match results, the kit bag) can sit over SIT DOWN: tap them away. Ones with a button (undo) stay. */
async function clearToasts(page) {
  const sel = '.nrl-toast:not(:has(.nrl-toast-btn))';
  // One at a time from the front of the queue (all() would hand back nth() locators that go stale as it moves up).
  for (let i = 0, n = await page.locator(sel).count(); n > 0 && i < 12; i++, n = await page.locator(sel).count()) {
    await page.locator(sel).first().click({ timeout: 2000 }).catch(() => {});
    await page.waitForFunction(([s, before]) => document.querySelectorAll(s).length < before, [sel, n], { timeout: 7000 }).catch(() => {});
  }
}

const sponsorsNow = (page) => page.evaluate(() => { const l = window.__nrlState().clubLoop; return { snags: l.snags, signed: l.sponsors.signed, steps: l.sponsors.steps }; });
const why = async (page, id) => {
  const node = page.locator(`${SCREEN} [data-sponsor="${id}"] [data-sponsor-why]`);
  return (await node.count()) ? (await node.textContent()).trim() : null;
};

/** The whole screen, top and bottom of both columns. */
async function readAll(page, rec, tag) {
  rec.problems.push(...(await readProblems(page)).map((p) => `${tag}: ${p}`));
  for (const col of ['.nrl-spon-info', '[data-sponsors-list]']) await page.locator(`${SCREEN} ${col}`).evaluate((n) => { n.scrollTop = n.scrollHeight; });
  rec.problems.push(...(await readProblems(page)).map((p) => `${tag} (scrolled): ${p}`));
  for (const col of ['.nrl-spon-info', '[data-sponsors-list]']) await page.locator(`${SCREEN} ${col}`).evaluate((n) => { n.scrollTop = 0; });
}

/** With a board and 15 Snags: Dazza's can be approached, the rest say why not, and Cancel spends nothing. */
async function checkScreen(page, rec, shot, tag, snags) {
  if (!/Sign spaces: 0 of 3 used, 3 free\./.test(await page.locator(`${SCREEN} [data-sponsors-spaces]`).textContent())) rec.problems.push(`${tag}: the sign spaces are missing`);
  if (!/A level 2 board holds 5: 2 more\./.test(await page.locator(`${SCREEN} [data-sponsors-board]`).textContent())) rec.problems.push(`${tag}: what the next board level adds is missing`);
  if (await page.locator(`${SCREEN} [data-sponsor]`).count() !== 8) rec.problems.push(`${tag}: not eight sponsors`);
  const pays = (await page.locator(`${DAZZA} [data-sponsor-pays]`).textContent()).trim();
  if (pays !== '$160 a match') rec.problems.push(`${tag}: Dazza's pays "${pays}"`);
  if (await why(page, 'dazzasUtes') !== null) rec.problems.push(`${tag}: Dazza's says "${await why(page, 'dazzasUtes')}"`);
  // Banking Snags plays weeks, and their results move supporters, so the count to go is read off the
  // save: a new club's 1,200 is reputation 30, and each point is 30 supporters.
  const supporters = 1200 + ((await page.evaluate(() => window.__nrlState().reputation)) - 30) * 30;
  if (!Number.isFinite(supporters)) rec.problems.push(`${tag}: no reputation in the save`);
  const dimSim = supporters < 1350 ? `Opens at 1,350 supporters: ${(1350 - supporters).toLocaleString('en-AU')} to go` : null;
  if (dimSim && await why(page, 'wanderingDimSim') !== dimSim) rec.problems.push(`${tag}: the Dim Sim reads "${await why(page, 'wanderingDimSim')}", want "${dimSim}"`);
  if (await why(page, 'shedsFm') !== 'Get on the radio\'s good side: 0 of 3 outreach days') rec.problems.push(`${tag}: Sheds FM reads "${await why(page, 'shedsFm')}"`);
  if (await why(page, 'crackinBacks') !== 'Show them a treatment table: place a Physio Centre (0 of 1)') rec.problems.push(`${tag}: the physio reads "${await why(page, 'crackinBacks')}"`);
  if (!/league or (the )?finals/.test(await why(page, 'dummyHalfPizza') ?? '')) rec.problems.push(`${tag}: the pizza quest reads "${await why(page, 'dummyHalfPizza')}"`);
  await page.locator(DAZZA).tap();
  const after = (await page.locator(`${SCREEN} [data-sponsors-after]`).textContent()).trim();
  if (after !== '0 of 2 → 1 of 2') rec.problems.push(`${tag}: the bar before and after reads "${after}"`);
  await readAll(page, rec, tag);
  // The weeks played to bank Snags leave result toasts (#1202: league rounds can end in golden point).
  await clearToasts(page);
  rec.problems.push(...(await reachProblems(page, SCREEN, [`${SCREEN} [data-sponsors-sit]`])).map((p) => `${tag}: ${p}`));
  await shot(`${tag}-picked`);
  await page.locator(`${SCREEN} [data-sponsors-sit]`).tap();
  await page.locator(DIALOG).waitFor();
  rec.problems.push(...(await reachProblems(page, DIALOG, [`${DIALOG} [data-sitdown-confirm]`, `${DIALOG} [data-sitdown-cancel]`])).map((p) => `${tag} confirm: ${p}`));
  await shot(`${tag}-confirm`);
  await page.locator(`${DIALOG} [data-sitdown-cancel]`).tap();
  await page.locator(DIALOG).waitFor({ state: 'detached' });
  const now = await sponsorsNow(page);
  if (now.snags !== snags || Object.keys(now.steps).length) rec.problems.push(`${tag}: Cancel spent Snags or filled the bar`);
}

const SPECIALS = 'A boot deal: 2.5% of the league\'s match base for every League match the wearer starts.';
const TAPE = 'An injured wearer heals one extra week each week.';

/**
 * #1014, at Large text: the two gear sponsors show the item and what it does on their
 * rows; the store's last sit-down shows the boots before Confirm and puts them in the
 * kit bag; and a physio signed before its tape existed hands the tape over when the
 * career is next opened, with a News line. The career is set up for it in place: the
 * store one sit-down from signing, the physio signed with no tape, 30 Snags.
 */
async function checkGear(page, rec, shot) {
  const gearNow = () => page.evaluate(() => window.__nrlState().clubLoop.gear.owned.map((o) => o.gearId));
  await page.evaluate(() => {
    const loop = window.__nrlState().clubLoop;
    // A long injury in an earlier match can award a Moon Boot. Remove only that
    // gift before signing so every subsequent check sees the entire bag.
    loop.gear.owned = loop.gear.owned.filter((item) => item.gearId !== 'moonBoot');
    loop.snags = Math.max(loop.snags, 30);
    loop.supporters.reached = ['regulars', 'standingRoom', 'gotASong'];
    loop.sponsors.quests.physioCentre = 1;
    loop.sponsors.steps = { studsAndDuds: 3 };
    loop.sponsors.signed = ['dazzasUtes', 'crackinBacks'];
    loop.sponsors.renewed = Object.fromEntries(loop.sponsors.signed.map(id => [id, window.__nrlState().season]));
  });
  await openNav(page, 'club');
  await openNav(page, 'sponsors');
  await page.locator(SCREEN).waitFor();
  // The match and the reload before leave toasts.
  await clearToasts(page);
  const gearLine = async (id) => (await page.locator(`${SCREEN} [data-sponsor="${id}"] [data-sponsor-gear]`).textContent()).trim();
  if (await gearLine('studsAndDuds') !== `Sports Store Specials for the kit bag. ${SPECIALS}`) rec.problems.push(`the store's gear reads "${await gearLine('studsAndDuds')}"`);
  if (await gearLine('crackinBacks') !== `Industrial Strapping Tape for the kit bag. ${TAPE}`) rec.problems.push(`the physio's gear reads "${await gearLine('crackinBacks')}"`);
  if (await page.locator(`${SCREEN} [data-sponsor-gear]`).count() !== 2) rec.problems.push('not two sponsors with gear');
  await readAll(page, rec, 'gear rows');
  const store = page.locator(`${SCREEN} [data-sponsor="studsAndDuds"]`);
  await store.scrollIntoViewIfNeeded();
  await shot('gear-rows');
  await store.tap();
  await page.locator(`${SCREEN} [data-sponsors-sit]`).tap();
  await page.locator(DIALOG).waitFor();
  const line = (await page.locator(`${DIALOG} [data-sitdown-gear]`).textContent()).trim();
  if (line !== `Kit bagSports Store Specials. ${SPECIALS}`) rec.problems.push(`the signing step's gear reads "${line}"`);
  rec.problems.push(...(await reachProblems(page, DIALOG, [`${DIALOG} [data-sitdown-confirm]`, `${DIALOG} [data-sitdown-cancel]`])).map((p) => `gear signing confirm: ${p}`));
  // What it pays and hands over show without scrolling the dialog, and the item's line is whole.
  rec.problems.push(...(await page.evaluate(([dialog]) => {
    const list = document.querySelector(`${dialog} .nrl-drills-dlist`).getBoundingClientRect();
    return ['[data-sitdown-pays]', '[data-sitdown-gear]'].flatMap((sel) => {
      const node = document.querySelector(`${dialog} ${sel}`);
      const r = node.getBoundingClientRect();
      return [
        ...(r.top >= list.top - 1 && r.bottom <= list.bottom + 1 ? [] : [`gear signing confirm: ${sel} is below the fold (${Math.round(r.top)}–${Math.round(r.bottom)} in ${Math.round(list.top)}–${Math.round(list.bottom)})`]),
        ...(r.left >= list.left - 1 && r.right <= list.right + 1 && node.scrollWidth <= node.clientWidth + 1 ? [] : [`gear signing confirm: ${sel} is cut`]),
      ];
    });
  }, [DIALOG])));
  await shot('gear-signing');
  if ((await gearNow()).length) rec.problems.push('gear arrived before Confirm');
  await page.locator(`${DIALOG} [data-sitdown-confirm]`).tap();
  await page.locator(`${APPLIED}[data-sitdown-applied="signed"]`).waitFor();
  rec.problems.push(...(await reachProblems(page, APPLIED, ['[data-sitdown-done]'])).map((p) => `gear signed: ${p}`));
  const prize = page.locator(`${APPLIED} [data-sitdown-gear="sportsStoreSpecials"] [data-gear-icon="sportsStoreSpecials"]`);
  if (!(await prize.evaluate(async image => {
    await image.decode();
    const item = image.getBoundingClientRect();
    const list = image.closest('.nrl-drills-dlist').getBoundingClientRect();
    return image.naturalWidth === 48 && item.top >= list.top - 1 && item.bottom <= list.bottom + 1;
  }))) rec.problems.push('the store receipt hides the awarded boots');
  const prizeArt = await prize.getAttribute('src');
  await shot('gear-signed');
  const receiptRows = await page.locator(`${APPLIED} .nrl-drills-dline`).evaluateAll(rows => rows.map(row => {
    row.scrollIntoView({ block: 'nearest' });
    const r = row.getBoundingClientRect();
    const view = row.closest('.nrl-drills-dlist').getBoundingClientRect();
    return r.top >= view.top - 1 && r.bottom <= view.bottom + 1 && row.scrollWidth <= row.clientWidth + 1;
  }));
  if (receiptRows.length !== 4 || !receiptRows.every(Boolean)) rec.problems.push('the prize, signing, price or payout cannot be read');
  await page.locator('[data-sitdown-done]').tap();
  // The store's own item only: the physio's waits for the career to be opened.
  if ((await gearNow()).join() !== 'sportsStoreSpecials') throw new Error(`after the store signed the kit bag holds: ${await gearNow()}`);
  await readAll(page, rec, 'gear signed');
  await page.reload();
  await page.locator('[data-nrl-continue-1]').tap();
  await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
  if ((await gearNow()).join() !== 'sportsStoreSpecials,strappingTape') throw new Error(`after the reload the kit bag holds: ${await gearNow()}`);
  await openNav(page, 'news');
  const news = await page.locator('.nrl-news').textContent();
  if (!news.includes(`Mick put Industrial Strapping Tape in the kit bag. ${TAPE}`)) rec.problems.push('News has no line for the tape');
  await shot('gear-news');
  await page.keyboard.press('Escape');
  // The Kit bag: both owned, each under its sponsor's name, neither marked "Not yet".
  await openNav(page, 'squad');
  await page.locator('[data-squad-more]').tap();
  const count = (await page.locator('[data-squad-kit-bag]').textContent()).trim();
  const owned = await page.evaluate(() => window.__nrlState().clubLoop.gear.owned.length);
  // The menu counts the whole bag, including a Moon Boot if the club already gave one.
  if (count !== `Kit bag ${owned} of 9`) rec.problems.push(`the Kit bag count reads "${count}"`);
  await squadMenu(page, '[data-squad-kit-bag]');
  await page.locator('[data-kit-bag]').waitFor();
  for (const [id, source] of [['sportsStoreSpecials', 'Sign Studs & Duds Sports'], ['strappingTape', 'Sign Crackin\' Backs Physio']]) {
    const tile = page.locator(`[data-kit-bag] [data-kit-item="${id}"]`);
    await tile.scrollIntoViewIfNeeded();
    if (await tile.getAttribute('aria-pressed') === null) rec.problems.push(`${id} is not owned in the Kit bag`);
    const art = await tile.locator(`[data-gear-icon="${id}"]`).getAttribute('src');
    if (id === 'sportsStoreSpecials' && art !== prizeArt) rec.problems.push('the signed boots changed in the Kit bag');
    const text = (await tile.locator('[data-kit-source]').textContent()).trim();
    if (text !== source) rec.problems.push(`${id} comes from "${text}"`);
    if ((await tile.locator('[data-kit-wearer]').textContent()).trim() !== 'In the kit bag') rec.problems.push(`${id} is not waiting in the kit bag`);
  }
  await shot('gear-kit-bag');
  rec.notes.push('the store signed and handed over its boots; the physio\'s tape arrived on reload with a News line');
}

const DROP = '[data-sponsor-drop-dialog]';

/**
 * #1062, at Large text: Sheds FM holds the third space of a full level-1 board. Pick it,
 * TAKE SIGN DOWN stands in for SIT DOWN; Cancel keeps it up; Take it down frees the space
 * with a News line, Dazza's opens to a sit-down the same week, and a reload keeps the
 * board as it was left. The store's boots stay in the kit bag. Set up in place, as checkGear is.
 */
async function checkSignDown(page, rec, shot) {
  await page.evaluate(() => {
    const loop = window.__nrlState().clubLoop;
    loop.snags = Math.max(loop.snags, 30);
    loop.supporters.reached = ['regulars', 'standingRoom', 'gotASong'];
    loop.sponsors.quests.outreachDays = 3;
    loop.sponsors.steps = {};
    loop.sponsors.signed = ['crackinBacks', 'studsAndDuds', 'shedsFm'];
    loop.sponsors.renewed = Object.fromEntries(loop.sponsors.signed.map(id => [id, window.__nrlState().season]));
    delete loop.sponsors.lastSitDown;
  });
  await openNav(page, 'club');
  await openNav(page, 'sponsors');
  await page.locator(SCREEN).waitFor();
  // The kit bag's toasts from the reload before are not this check's: tap them away.
  await clearToasts(page);
  const spaces = async () => (await page.locator(`${SCREEN} [data-sponsors-spaces]`).textContent()).trim();
  if (await spaces() !== 'Sign spaces: 3 of 3 used, none free.') rec.problems.push(`sign down: before, the board reads "${await spaces()}"`);
  const sheds = page.locator(`${SCREEN} [data-sponsor="shedsFm"]`);
  await sheds.scrollIntoViewIfNeeded();
  await sheds.getByText('Manage sign ▸', { exact: true }).tap();
  const drop = page.locator(`${SCREEN} [data-sponsor-drop]`);
  if (!(await drop.isVisible())) throw new Error('TAKE SIGN DOWN does not show for a signed sponsor');
  if (await page.locator(`${SCREEN} [data-sponsors-sit]`).isVisible()) rec.problems.push('sign down: SIT DOWN still shows beside TAKE SIGN DOWN');
  rec.problems.push(...(await reachProblems(page, SCREEN, [`${SCREEN} [data-sponsor-drop]`])).map((p) => `sign down: ${p}`));
  await shot('sign-down-picked');
  await drop.tap();
  await page.locator(DROP).waitFor();
  const title = (await page.locator(`${DROP} h2`).textContent()).trim();
  if (title !== 'Take the Sheds FM sign down?') rec.problems.push(`sign down: the confirm reads "${title}"`);
  if (!/That frees a space on the board\./.test(await page.locator(DROP).textContent())) rec.problems.push('sign down: the confirm does not say a space comes free');
  rec.problems.push(...(await reachProblems(page, DROP, [`${DROP} [data-sponsor-drop-confirm]`, `${DROP} [data-sponsor-drop-cancel]`])).map((p) => `sign down confirm: ${p}`));
  await shot('sign-down-confirm');
  await page.locator(`${DROP} [data-sponsor-drop-cancel]`).tap();
  await page.locator(DROP).waitFor({ state: 'detached' });
  if ((await sponsorsNow(page)).signed.join() !== 'crackinBacks,studsAndDuds,shedsFm') rec.problems.push('sign down: Cancel took the sign down');
  await drop.tap();
  await page.locator(`${DROP} [data-sponsor-drop-confirm]`).tap();
  await page.locator(DROP).waitFor({ state: 'detached' });
  const after = await sponsorsNow(page);
  if (after.signed.join() !== 'crackinBacks,studsAndDuds') throw new Error(`after the sign came down: ${JSON.stringify(after)}`);
  if (await spaces() !== 'Sign spaces: 2 of 3 used, 1 free.') rec.problems.push(`sign down: after, the board reads "${await spaces()}"`);
  if ((await sheds.getAttribute('data-sponsor-state')) === 'signed') rec.problems.push('sign down: Sheds FM still reads Signed');
  await readAll(page, rec, 'sign down');
  await shot('sign-down-done');
  // News keeps the line (News lives with the page, so it is read before the reload).
  await openNav(page, 'news');
  if (!(await page.locator('.nrl-news').textContent()).includes('The Sheds FM sign is down. No hard feelings. Mostly. A space is free on the board.')) rec.problems.push('News has no line for the sign coming down');
  await shot('sign-down-news');
  await page.keyboard.press('Escape');
  await openNav(page, 'club');
  await openNav(page, 'sponsors');
  await page.locator(SCREEN).waitFor();
  // The space is Dazza's to court, this same week.
  await page.locator(DAZZA).scrollIntoViewIfNeeded();
  await page.locator(DAZZA).tap();
  if (await why(page, 'dazzasUtes') !== null) rec.problems.push(`sign down: Dazza's reads "${await why(page, 'dazzasUtes')}"`);
  await page.locator(`${SCREEN} [data-sponsors-sit]`).tap();
  await page.locator(`${DIALOG} [data-sitdown-confirm]`).tap();
  await page.locator(`${APPLIED}[data-sitdown-applied="step"]`).waitFor();
  await page.locator('[data-sitdown-done]').tap();
  const courted = await sponsorsNow(page);
  if (courted.steps.dazzasUtes !== 1) rec.problems.push(`sign down: the sit-down with Dazza's left ${JSON.stringify(courted.steps)}`);
  await page.reload();
  await page.locator('[data-nrl-continue-1]').tap();
  await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
  if (JSON.stringify(await sponsorsNow(page)) !== JSON.stringify(courted)) throw new Error('the board did not survive the reload after the sign came down');
  const gear = await page.evaluate(() => window.__nrlState().clubLoop.gear.owned.map((o) => o.gearId));
  if (!gear.includes('sportsStoreSpecials')) rec.problems.push(`sign down: the kit bag holds ${gear}`);
  rec.notes.push('Sheds FM\'s sign came down (Cancel first), the space went to a sit-down with Dazza\'s, and the reload kept it');
}

/** Slots until the bank has `want` Snags (a level-1 board and the supporters make 7 a week). */
async function bankSnags(page, want) {
  for (let i = 0; i < 6 && (await sponsorsNow(page)).snags < want; i++) {
    await openNav(page, 'club');
    await playSkippedWeek(page);
  }
  const { snags } = await sponsorsNow(page);
  if (snags < want) throw new Error(`only ${snags} Snags after six slots`);
  return snags;
}

/**
 * Play weeks until a match pays Dazza's, and read its line on that match's report at
 * full time. Trials and rest weeks pay no sponsor, so this may take a few slots.
 */
async function playToPaidMatch(page, rec, shot) {
  const paid = () => page.evaluate(() => window.__nrlState().matchIncome.flatMap((r) => r.receipt?.sponsors ?? []).filter((p) => p.id === 'dazzasUtes'));
  for (let i = 0; i < 8; i++) {
    await openNav(page, 'club');
    const before = await page.evaluate(() => { const s = window.__nrlState(); return `${s.season}:${s.week}`; });
    if (await advanceOnce(page) === 'match') {
      await page.locator('.nrl-mo-controls [data-pause]').tap();
      await page.locator('.nrl-mo-sheet [data-skip]').tap();
      await page.locator('[data-back-to-club]:visible').first().waitFor({ timeout: 60000 });
      const payments = await paid();
      if (payments.length) {
        if (payments[0].amount !== 160) rec.problems.push(`Dazza's paid $${payments[0].amount}, not $160`);
        await page.locator('.nrl-mo-ft [data-report]').tap();
        const ordinary = page.locator('[data-match-payment="ordinary"]');
        await ordinary.waitFor();
        const line = ordinary.locator('li', { hasText: 'Dazza\'s Discount Utes' });
        if (!(await line.count()) || !/\$160/.test(await line.first().textContent())) rec.problems.push(`the match report does not list $160 from Dazza's: "${(await ordinary.innerText()).replace(/\s+/g, ' ')}"`);
        else await line.first().scrollIntoViewIfNeeded();
        await shot('report');
        await page.locator('.nrl-report-backdrop').evaluate((el) => el.click());
      }
      await page.locator('[data-back-to-club]:visible').first().tap({ timeout: 60000 });
      await page.waitForSelector('body:not(.nrl-match-active) .nrl-dock');
      await page.waitForFunction((b) => { const s = window.__nrlState(); return `${s.season}:${s.week}` !== b; }, before, { timeout: 60000 });
      if (payments.length) return;
    } else {
      await page.waitForFunction((b) => { const s = window.__nrlState(); return `${s.season}:${s.week}` !== b; }, before, { timeout: 60000 });
    }
  }
  throw new Error('no match paid Dazza\'s within eight slots');
}

export async function runSponsors(browser) {
  const out = join(OUT_ROOT, 'webkit', 'sponsors');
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
      await page.locator('[data-nrl-clubname]').fill('Sign Club');
      await setupStep(page, 2);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      // No Sponsor Board yet: the list shows greyed under a line saying to build one.
      await openNav(page, 'sponsors');
      await page.locator(SCREEN).waitFor();
      if (!/Build a Sponsor Board\. Nobody signs with a club that has nowhere to hang the sign\./.test(await page.locator(`${SCREEN} [data-sponsors-noboard]`).textContent())) rec.problems.push('no board: the line saying to build one is missing');
      if (await page.locator(`${SCREEN} [data-sponsor][data-state="refused"]`).count() !== 8) rec.problems.push('no board: the list is not greyed');
      if (await why(page, 'dazzasUtes') !== 'Needs a Sponsor Board') rec.problems.push(`no board: Dazza's reads "${await why(page, 'dazzasUtes')}"`);
      if (await why(page, 'wanderingDimSim') !== 'Opens at 1,350 supporters: 150 to go') rec.problems.push(`no board: the Dim Sim reads "${await why(page, 'wanderingDimSim')}"`);
      if (!(await page.locator(`${SCREEN} [data-sponsors-sit]`).isDisabled())) rec.problems.push('no board: SIT DOWN is live');
      await readAll(page, rec, 'no board');
      await shot('no-board');
      // Build a Sponsor Board: its tile says its Snags and its sign spaces now and at the next level.
      await page.locator(`${SCREEN} [data-sponsors-build]`).tap();
      const board = page.locator('[data-screen-key="build"] [data-facility="sponsorBoard"]');
      if (!/3 Snags a week · 3 signs, 5 at L2\. \+\$240 a played match/.test(await board.textContent())) rec.problems.push(`the Sponsor Board tile reads "${(await board.textContent()).replace(/\s+/g, ' ')}"`);
      await shot('build');
      await board.tap();
      await page.waitForSelector('.nrl-placebar:not([hidden])');
      await page.locator('.nrl-placebar [data-place-go]').tap();
      await page.waitForFunction(() => window.__nrlState().facilities.some((f) => f.defId === 'sponsorBoard'));
      const snags = await bankSnags(page, 15);
      rec.notes.push(`${snags} Snags banked`);
      await openNav(page, 'sponsors');
      await page.locator(SCREEN).waitFor();
      await shot('sponsors');
      await checkScreen(page, rec, shot, 'normal', snags);
      await textSize(page, 'large');
      await checkScreen(page, rec, shot, 'large', snags);
      // The first sit-down with Dazza's: one step of two, and the week's sit-down is used.
      await page.locator(`${SCREEN} [data-sponsors-sit]`).tap();
      await page.locator(`${DIALOG} [data-sitdown-confirm]`).tap();
      await page.locator(`${APPLIED}[data-sitdown-applied="step"]`).waitFor();
      rec.problems.push(...(await reachProblems(page, APPLIED, ['[data-sitdown-done]'])).map((p) => `applied: ${p}`));
      await shot('large-step');
      await page.locator('[data-sitdown-done]').tap();
      const first = await sponsorsNow(page);
      if (first.snags !== snags - 15 || first.steps.dazzasUtes !== 1) throw new Error(`after the first sit-down: ${JSON.stringify(first)}`);
      if (await why(page, 'dazzasUtes') !== 'One sit-down a week, coach. Next one once this week settles') rec.problems.push(`after a sit-down Dazza's reads "${await why(page, 'dazzasUtes')}"`);
      if (!(await page.locator(`${SCREEN} [data-sponsors-sit]`).isDisabled())) rec.problems.push('a second sit-down in the week is offered');
      await readAll(page, rec, 'large, sat down');
      // A week or more later, with 15 Snags again: the second sit-down signs them.
      const again = await bankSnags(page, 15);
      await openNav(page, 'sponsors');
      await page.locator(SCREEN).waitFor();
      await clearToasts(page); // from the weeks just played
      await page.locator(DAZZA).tap();
      await page.locator(`${SCREEN} [data-sponsors-sit]`).tap();
      await page.locator(DIALOG).waitFor();
      const paysLine = (await page.locator(`${DIALOG} [data-sitdown-pays]`).textContent()).trim();
      if (!/\$160 a match/.test(paysLine)) rec.problems.push(`the signing step's pay reads "${paysLine}"`);
      if (!/Chase the Ute costs 6 Protein, not 8/.test(await page.locator(`${DIALOG} [data-sitdown-gives]`).textContent())) rec.problems.push('the signing step does not say what Dazza\'s gives');
      rec.problems.push(...(await reachProblems(page, DIALOG, [`${DIALOG} [data-sitdown-confirm]`, `${DIALOG} [data-sitdown-cancel]`])).map((p) => `signing confirm: ${p}`));
      // What it pays and gives show without scrolling the dialog.
      rec.problems.push(...(await page.evaluate(([dialog]) => {
        const list = document.querySelector(`${dialog} .nrl-drills-dlist`).getBoundingClientRect();
        return ['[data-sitdown-pays]', '[data-sitdown-gives]'].flatMap((sel) => {
          const r = document.querySelector(`${dialog} ${sel}`).getBoundingClientRect();
          return r.top >= list.top - 1 && r.bottom <= list.bottom + 1 ? [] : [`signing confirm: ${sel} is below the fold (${Math.round(r.top)}–${Math.round(r.bottom)} in ${Math.round(list.top)}–${Math.round(list.bottom)})`];
        });
      }, [DIALOG])));
      await shot('large-signing');
      await page.locator(`${DIALOG} [data-sitdown-confirm]`).tap();
      await page.locator(`${APPLIED}[data-sitdown-applied="signed"]`).waitFor();
      rec.problems.push(...(await reachProblems(page, APPLIED, ['[data-sitdown-done]'])).map((p) => `signed: ${p}`));
      await shot('large-signed');
      await page.locator('[data-sitdown-done]').tap();
      const signed = await sponsorsNow(page);
      if (signed.snags !== again - 15 || signed.signed.join() !== 'dazzasUtes' || Object.keys(signed.steps).length) throw new Error(`after the second sit-down: ${JSON.stringify(signed)}`);
      const season = await page.evaluate(() => window.__nrlState().season);
      if ((await page.locator(`${DAZZA} [data-sponsor-signed]`).textContent()).trim() !== `Renewed for season ${season}`) rec.problems.push('Dazza\'s row does not show the current renewal season');
      await readAll(page, rec, 'large, signed');
      // A reload keeps the sign.
      await page.reload();
      await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      if (JSON.stringify(await sponsorsNow(page)) !== JSON.stringify(signed)) throw new Error('the signing did not survive the reload');
      rec.notes.push('Dazza\'s signed in two sit-downs and saved');
      // A league match: $160 from Dazza's on its report, and on the Sponsors screen after.
      await playToPaidMatch(page, rec, shot);
      await openNav(page, 'sponsors');
      await page.locator(SCREEN).waitFor();
      const paid = (await page.locator(`${SCREEN} [data-sponsors-paid]`).textContent()).trim();
      if (!/^Signed sponsors have paid \$\d[\d,]* this season\.$/.test(paid) || /\$0 /.test(paid)) rec.problems.push(`the season's sponsor cash reads "${paid}"`);
      await readAll(page, rec, 'paid');
      await shot('paid');
      await page.reload();
      await page.locator('[data-nrl-continue-1]').tap();
      await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
      const kept = await page.evaluate(() => { const s = window.__nrlState(); return { signed: s.clubLoop.sponsors.signed, paid: s.matchIncome.flatMap((r) => r.receipt?.sponsors ?? []).reduce((n, p) => n + p.amount, 0) }; });
      if (kept.signed.join() !== 'dazzasUtes' || kept.paid < 160) throw new Error(`after the last reload: ${JSON.stringify(kept)}`);
      rec.notes.push(`$${kept.paid} from Dazza's so far, on the match report and saved`);
      await checkGear(page, rec, shot);
      await checkSignDown(page, rec, shot);
    } catch (e) {
      rec.problems.push(e.stack ?? String(e));
      await shot('failure').catch(() => {});
    } finally { await ctx.close(); }
    results.push(rec);
    log(`${rec.problems.length ? 'FAIL' : 'ok '} sponsors ${tag}${rec.problems.length ? `: ${rec.problems.join('; ')}` : `: ${rec.notes.join('; ')}`}`);
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(results, null, 2));
  return results.reduce((n, r) => n + r.problems.length, 0);
}
