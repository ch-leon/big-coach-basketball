// Render the shared parts in isolation until the screens pick them up.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { IPHONE_UA, OUT_ROOT } from '../common.mjs';

const FIXTURE = `
import '../../../src/ui/fonts.css';
import { cardFace, cardBack, miniCard, priceBadge, ensureCardPartStyles } from '../../../src/ui/cards';
import { applyTextSize } from '../../../src/ui/textSize';
import { portraitDataUrl, TRAINING_KIT } from '../../../src/art/portrait';

window.mountCardParts = (size) => {
  applyTextSize(size);
  ensureCardPartStyles();
  const price = [{ kind: 'cash', amount: 24500 }, { kind: 'currency', currency: 'electrolytes', amount: 8, was: 10 }];
  const player = { family: 'Squad', type: 'Player', title: 'Kade Moana',
    player: { overall: 82, cardName: 'Centre off the market', age: 23, position: 'CE', portraitSrc: portraitDataUrl('moana', TRAINING_KIT) },
    facts: [['$38k a year']], effect: '+18 on your best centre.', promise: 'Sign', price };
  const play = { family: 'Club', type: 'Direct play', title: 'Block play', tier: 'rare', ribbon: 'From your Assistant Coach',
    facts: [[{ kind: 'pill', text: 'IQ 62' }]], level: { current: 1, upgrading: true }, hint: 'When: off a quick play-the-ball.', price: { kind: 'free' } };
  const drill = { family: 'Matchday', type: 'Drill', title: 'Chase the Ute', artTag: 'Paddock',
    effect: '+2 Stamina.', price: { kind: 'short', amount: 3700 }, chip: { text: 'New', tone: 'new' } };
  const locked = { family: 'Squad', type: 'Gear', title: 'Nan’s Scarf', gearId: 'nansScarf', bandWord: 'Locked',
    availability: { kind: 'locked', reason: 'Book a school visit to unlock.' } };
  const choice = { family: 'Special', type: 'Choice', title: 'Hidden', availability: { kind: 'uncollected' } };
  window.cardSelections = 0;
  const select = () => { window.cardSelections++; };
  document.querySelector('#faces').append(cardFace(player, { selected: true, onSelect: select }),
    cardFace(play, { onSelect: select }), cardFace(drill, { onSelect: select }), cardFace(locked, { onSelect: select }));
  document.querySelector('#minis').append(miniCard(player, { onSelect: select }), miniCard(play), miniCard(choice), cardBack('mini'));
  document.querySelector('#price').append(priceBadge(price, 'long'));
};
`;

const HTML = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  html { font-size: calc(16px * var(--nrl-text-scale, 1)); -webkit-text-size-adjust: 100%; }
  body { margin: 0; background: #0b1220; color: white; font-family: Inter, sans-serif; }
  main { display: grid; gap: 12px; padding: 12px 16px; }
  h1 { margin: 0; font: 600 1.1rem Oswald, sans-serif; }
  #faces, #minis { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; }
  #faces { padding-top: 12px; }
</style>
<main><h1>Shared card parts</h1><section id="faces"></section><section id="minis"></section><section id="price"></section></main>`;

const CASES = [
  [390, 844, 'normal', 1, 'portrait'],
  [375, 667, 'large', 1.15],
  [375, 667, 'larger', 1.3],
  [844, 390, 'normal', 1, 'landscape'],
  [667, 375, 'large', 1.15],
  [667, 375, 'larger', 1.3, 'larger'],
];

export async function runCardParts(browser) {
  const out = join(OUT_ROOT, 'webkit', 'card-parts');
  mkdirSync(out, { recursive: true });
  // Compare skills and all current Kit bag items at both rendered sizes.
  const viteNode = fileURLToPath(import.meta.resolve('vite-node/cli'));
  execFileSync(process.execPath, [viteNode, 'scripts/skill-icon-sheet.ts', join(out, 'skill-icons.png')]);
  execFileSync(process.execPath, [viteNode, 'scripts/skill-icon-sheet.ts', join(out, 'gear-icons.png'), '--gear']);
  // Bundle only for the browser probe so the production game needs no fixture route.
  const { outputFiles } = await build({
    stdin: { contents: FIXTURE, resolveDir: fileURLToPath(new URL('.', import.meta.url)) },
    bundle: true, format: 'esm', define: { 'import.meta.env': '{}' }, outfile: 'card-parts.js', write: false,
    loader: { '.woff': 'dataurl', '.woff2': 'dataurl' },
  });
  const script = outputFiles.find(file => file.path.endsWith('.js')).text;
  const fonts = outputFiles.find(file => file.path.endsWith('.css')).text;
  let failures = 0;
  for (const [width, height, size, scale, capture] of CASES) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      userAgent: IPHONE_UA, reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const tag = `shared cards ${width}×${height} ${size}`;
    try {
      await page.setContent(HTML);
      await page.addStyleTag({ content: fonts });
      await page.addScriptTag({ content: script, type: 'module' });
      await page.waitForFunction(() => typeof window.mountCardParts === 'function', undefined, { timeout: 5000 });
      await page.evaluate(async (size) => {
        window.mountCardParts(size);
        await document.fonts.ready;
      }, size);
      const layout = await page.evaluate(() => ({
        viewport: innerWidth,
        width: document.documentElement.scrollWidth,
        titleSize: parseFloat(getComputedStyle(document.querySelector('.nrl-cardpart-title')).fontSize),
        targets: [...document.querySelectorAll('button.nrl-cardpart')].map(node => {
          const bounds = node.getBoundingClientRect();
          return Math.min(bounds.width, bounds.height);
        }),
        overflow: [...document.querySelectorAll('.nrl-cardpart-inner')].some(node => node.scrollWidth > node.clientWidth + 1),
        foil: getComputedStyle(document.querySelector('.nrl-cardpart-foil')).display,
        pulse: getComputedStyle(document.querySelector('[data-pip=next]')).animationName,
      }));
      assert.equal(layout.viewport, width);
      assert.equal(layout.width, width, 'page fits the viewport');
      assert.equal(layout.overflow, false, 'card content fits its width');
      assert.ok(layout.targets.every(target => target >= 44), '44px tap targets');
      assert.ok(Math.abs(layout.titleSize - 14 * scale) < .1, 'title follows text size');
      assert.equal(layout.foil, 'none');
      assert.equal(layout.pulse, 'none');
      if (capture) await page.screenshot({ path: join(out, `${capture}.png`), fullPage: true, scale: 'css' });
      const player = page.getByRole('button', { name: 'Player, Gold, Centre off the market, $24,500 and 8 Protein' }).first();
      await player.tap({ timeout: 3000 });
      assert.equal(await page.evaluate(() => window.cardSelections), 1);
      assert.equal(await page.getByRole('button', { name: 'Gear, Nan’s Scarf' }).isDisabled(), true);
      assert.equal(await page.locator('[data-state="locked"] [data-gear-icon="nansScarf"]').isVisible(), true);
      assert.equal(await page.getByText('Book a school visit to unlock.').isVisible(), true);
      console.log(`ok ${tag}`);
    } catch (error) {
      failures++;
      console.log(`FAIL ${tag}: ${error.message}`);
    } finally {
      await context.close();
    }
  }
  return failures;
}
