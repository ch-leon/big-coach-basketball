import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, confirmStartingLeague, IPHONE_UA, openDecisionsFromInbox, openNav, OUT_ROOT, setupStep, toGrounds } from '../common.mjs';

const CASES = [
  [390, 844, 'normal', 1, 'portrait'],
  [375, 667, 'large', 1.15],
  [375, 667, 'larger', 1.3],
  [844, 390, 'normal', 1, 'landscape'],
  [667, 375, 'large', 1.15],
  [667, 375, 'larger', 1.3, 'larger'],
];

async function checkCards(cards, buttons = false) {
  const problems = await cards.evaluateAll((nodes, buttons) => nodes.flatMap((node) => {
    const inner = node.querySelector('.nrl-cardpart-inner');
    const { left, right, width, height } = node.getBoundingClientRect();
    const problems = [];
    if (left < 0 || right > innerWidth || inner.scrollWidth > inner.clientWidth + 1) problems.push('overflows horizontally');
    if (inner.scrollHeight > inner.clientHeight + 1) problems.push('clips its content');
    if (buttons && (width < 44 || height < 44)) problems.push('has a tap target below 44px');
    return problems.map(problem => `${node.getAttribute('aria-label')} ${problem}`);
  }), buttons);
  assert.deepEqual(problems, []);
}

export async function runDecisionsTraits(browser) {
  const out = join(OUT_ROOT, 'webkit', 'decisions-traits');
  mkdirSync(out, { recursive: true });
  let failures = 0;
  for (const [width, height, size, scale, capture] of CASES) {
    const context = await browser.newContext({
      viewport: { width, height }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA, reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const tag = `${width}×${height} ${size}`;
    try {
      if (width < height) {
        // Exercise the sheets at portrait widths beneath the game's rotate prompt.
        await page.addInitScript(() => {
          const matchMedia = window.matchMedia.bind(window);
          window.matchMedia = (query) => matchMedia(query === '(orientation: portrait) and (pointer: coarse)' ? 'not all' : query);
        });
      }
      await page.goto(BASE);
      await setupStep(page);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      await page.locator('.nrl-tutorial').waitFor({ state: 'detached' });
      await toGrounds(page);
      const installHint = page.locator('.nrl-toast').filter({ hasText: 'Add to Home Screen' });
      if (await installHint.isVisible()) await installHint.tap();
      const playerId = await page.evaluate(async ({ size, scale }) => {
        const root = document.documentElement;
        root.style.setProperty('--nrl-text-scale', String(scale));
        if (size !== 'normal') root.dataset.textSize = size;
        if (innerWidth === 844) {
          root.style.setProperty('--nrl-safe-l', '47px');
          root.style.setProperty('--nrl-safe-r', '47px');
          root.style.setProperty('--nrl-safe-b', '21px');
        }
        const player = window.__nrlState().squad[0];
        if (innerWidth === 375 && size === 'larger') {
          player.name = 'Mick Barrow';
          player.injuryRisk = 10;
          player.morale = 80;
        }
        player.age = 20;
        player.traits = [
          { id: 'dancingFeet', level: 2 }, { id: 'jets', level: 1 },
          { id: 'finisher', level: 1 }, { id: 'hothead', level: 1 },
        ];
        await document.fonts.ready;
        return player.id;
      }, { size, scale });
      assert.ok(await page.evaluate(() => window.__nrlShowCard('homesick')));
      // #1378: the ✉ inbox's Needs you opens the cards (the grounds' decisions card is gone).
      const review = () => openDecisionsFromInbox(page);
      await review();
      const choice = page.locator('[data-event-choice]');
      assert.equal(await choice.count(), 2);
      await checkCards(choice, true);
      assert.equal(await choice.first().getAttribute('aria-label'), 'Choice, Book the flights, -$2,000');
      if (capture) await page.screenshot({ path: join(out, `decisions-${capture}.png`) });
      await page.getByRole('button', { name: 'Later', exact: true }).tap();
      assert.equal(await page.evaluate(() => window.__nrlState().eventDeck.pending.length), 1);
      await review();
      await choice.last().tap();
      assert.equal(await page.evaluate(() => window.__nrlState().eventDeck.pending.length), 0);

      await openNav(page, 'squad');
      await page.locator(`[data-player-open="${playerId}"] .nrl-row-name`).tap();
      await page.getByRole('button', { name: 'Traits', exact: true }).tap();
      const traits = page.locator('.nrl-player-trait');
      if (width === 375 && size === 'larger') {
        assert.ok(await page.locator('.nrl-player-name').evaluate(node => node.clientWidth >= 100),
          'portrait name keeps room above the Traits panel');
      }
      assert.equal(await traits.count(), 4);
      await checkCards(traits);
      assert.equal(await traits.locator('[data-pip="on"]').count(), 5);
      assert.equal(await traits.locator('.nrl-cardpart-hint').filter({ hasText: 'On the pitch:' }).count(), 4);
      if (capture) await page.screenshot({ path: join(out, `traits-${capture}.png`) });
      const badBand = traits.locator('.nrl-cardpart-band').filter({ hasText: 'Trait · bad' });
      await badBand.scrollIntoViewIfNeeded();
      assert.ok(await badBand.evaluate(node => {
        const { left, top, width, height } = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      }), 'bad trait band can scroll into view');
      console.log(`ok decisions and traits ${tag}`);
    } catch (error) {
      failures++;
      console.log(`FAIL decisions and traits ${tag}: ${error.message}`);
      await page.screenshot({ path: join(out, `failure-${width}x${height}-${size}.png`) });
    } finally {
      await context.close();
    }
  }
  return failures;
}
