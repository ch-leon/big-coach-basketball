import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, OUT_ROOT, closeWeekSummary, confirmStartingLeague, IPHONE_UA, log, openNav, pictureProblems, reachProblems, setupStep } from '../common.mjs';

// Landscape phones only: upright phones stay on the rotate screen (#690), so the catalogues open from the nav.
const SIZES = [[844, 390], [667, 375]];
const SCREENS = [
  { name: 'missions', screen: '[data-missions-screen]', action: '[data-mission-send]', dialog: '[data-mission-pick]', cancel: '[data-mission-cancel]' },
  { name: 'outreach', screen: '[data-supporters-screen]', action: '[data-supporters-book]', dialog: '[data-outreach-dialog]', cancel: '[data-outreach-cancel]' },
];

async function touchCenter(page, target, label) {
  const box = await target.boundingBox();
  if (!box) throw new Error(`no box for ${label}`);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** Try the real action under a queued lineup notice. Let both notices take taps afterwards. */
async function checkBusyFooter(page, screen, action, dialog, cancel, tag) {
  const notice = '.nrl-toast-lane > .nrl-toast:first-child';
  const button = `${screen} ${action}`;
  await page.waitForFunction(() => !document.querySelector('.nrl-toast-lane > .nrl-toast'));
  const receipts = await page.evaluateHandle(() => {
    const lineup = 'Lineup: Rafe Haumate fills in at fullback for the injured Ollie Whakarua.';
    window.__nrlNotify({ text: lineup, kind: 'info' });
    window.__nrlNotify({ text: 'New kit note', kind: 'info' });
    const items = [...document.querySelectorAll('.nrl-toast-lane > .nrl-toast')];
    if (items.length !== 2 || items[0].querySelector('.nrl-toast-text')?.textContent !== lineup ||
        items[1].querySelector('.nrl-toast-text')?.textContent !== 'New kit note') throw new Error('Expected lineup and kit notices');
    // The game's click handler runs first. Natural expiry must never count as a dismissal.
    const tapped = [false, false];
    items.forEach((item, i) => item.addEventListener('click', (event) => {
      tapped[i] = event.isTrusted && !item.isConnected;
    }, { once: true }));
    return tapped;
  });
  const checkQueue = async (box, targets) => {
    const issues = await reachProblems(page, box, targets);
    if (issues.length) throw new Error(`${tag}: ${issues.join(', ')}`);
    if ((await page.locator(notice).evaluate((el) => el.querySelector('.nrl-toast-more')?.textContent)) !== '+1')
      throw new Error(`${tag}: the notice queue changed`);
  };
  await checkQueue(screen, [button, notice]);
  await touchCenter(page, page.locator(button), button);
  const preview = page.locator(dialog);
  await preview.waitFor({ state: 'visible', timeout: 5000 });
  await checkQueue(dialog, [notice, `${dialog} ${cancel}`]);
  for (const [i, label] of ['lineup', 'kit'].entries()) {
    await touchCenter(page, page.locator(notice), label);
    if (!await receipts.evaluate((taps, index) => taps[index], i))
      throw new Error(`${tag}: ${label} notice did not close on a trusted tap`);
  }
  await receipts.dispose();
  await preview.locator(cancel).tap();
  await preview.waitFor({ state: 'detached' });
  if (await page.evaluate(() => !!document.querySelector('.nrl-toast-lane > .nrl-toast, .nrl-toast-reserve') ||
      document.documentElement.style.getPropertyValue('--nrl-toast-lift')))
    throw new Error(`${tag}: notice or reserved space remains after dismissal`);
}

export async function runClubOfferCards(browser) {
  const out = join(OUT_ROOT, 'webkit', 'club-offer-cards');
  mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA,
    reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  await ctx.addInitScript(closeWeekSummary);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  try {
    await page.goto(BASE);
    await setupStep(page, 1);
    await page.locator('[data-nrl-clubname]').fill('Card Club');
    await setupStep(page, 2);
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await page.evaluate(() => {
      const s = window.__nrlState();
      const now = s.competitions.calendar.elapsedIntervals;
      s.week = 5;
      s.clubLoop.smarts = 10;
      s.clubLoop.snags = 80;
      s.clubLoop.missions.offers = [
        { missionId: 'roundabout', offeredAt: now, lapsesAfter: now + 2, why: 'random' },
        { missionId: 'bushBus', offeredAt: now, lapsesAfter: now, why: 'random' },
      ];
    });

    for (const { name, screen, action, dialog, cancel } of SCREENS) {
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => {
          for (const [edge, inset] of Object.entries({ t: 0, r: 24, b: 8, l: 24 })) document.documentElement.style.setProperty(`--nrl-safe-${edge}`, `${inset}px`);
        });
        if (name === 'missions') {
          await openNav(page, 'events'); // SEASON ▸ Events: the Missions screen with the club loop on (#1377)
        } else {
          await openNav(page, 'supporters');
        }
        const sheet = page.locator(screen);
        await sheet.waitFor();
        if (name === 'outreach') await sheet.locator('[data-outreach-day="chaosHour"]').tap();
        for (const [size, scale] of [['normal', '1'], ['large', '1.15'], ['larger', '1.3']]) {
          await page.evaluate(([size, scale]) => {
            const root = document.documentElement;
            root.setAttribute('data-text-size', size);
            root.style.setProperty('--nrl-text-scale', scale);
          }, [size, scale]);
          const tag = `${name}-${width}x${height}-${size}`;
          await page.evaluate(() => document.fonts.ready);
          const fit = await reachProblems(page, screen, [`${screen} ${action}`]);
          if (name === 'outreach') fit.push(...await pictureProblems(page, screen));
          const layout = await page.locator(screen).evaluate((sheet, action) => {
            const problems = [];
            const grid = sheet.querySelector('.nrl-club-offers-grid');
            if ([sheet, grid, grid.parentElement].some((n) => n.scrollWidth > n.clientWidth + 1)) problems.push('horizontal overflow');
            const away = sheet.querySelector('[data-missions-away]');
            if (away && innerWidth < 600 && away.getBoundingClientRect().top < grid.getBoundingClientRect().bottom - 1)
              problems.push('Away now overlaps the mission offers');
            const button = sheet.querySelector(action);
            if (button.getBoundingClientRect().height < 44) problems.push('action is under 44px');
            const dock = document.querySelector('.nrl-dock');
            const hits = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
            if (dock && getComputedStyle(dock).visibility !== 'hidden' && hits(button.getBoundingClientRect(), dock.getBoundingClientRect())) problems.push('action overlaps the dock');
            const safeTop = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nrl-safe-t'));
            const safeBottom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nrl-safe-b'));
            if (sheet.querySelector('.nrl-screen-head').getBoundingClientRect().top < safeTop ||
                button.getBoundingClientRect().bottom > innerHeight - safeBottom) problems.push('controls enter a safe area');
            return problems;
          }, action);
          problems.push(...[...fit, ...layout].map((p) => `${tag}: ${p}`));
          if ((size === 'normal' && width === 844) || (size === 'larger' && width === 667))
            await page.screenshot({ path: join(out, `${tag}.png`) });

          await checkBusyFooter(page, screen, action, dialog, cancel, tag);
        }
        await sheet.locator(action).tap();
        await page.locator(dialog).waitFor();
        await page.locator(dialog).locator(cancel).tap();
        await page.locator(dialog).waitFor({ state: 'detached' });
        await openNav(page, 'club');
      }
    }
  } catch (error) {
    problems.push(String(error));
  } finally {
    await ctx.close();
  }
  for (const problem of problems) log(`FAIL club offer cards: ${problem}`);
  if (!problems.length) log('ok club offer cards: two landscape phone sizes at Normal, Large and Larger text');
  return problems.length;
}
