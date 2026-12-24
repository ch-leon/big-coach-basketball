// scripts/fork-check-site.mjs — opens the published site on a phone-sized screen and checks that
// both halves come up: the club game, as far as making a club, and the match lab with its dunk
// reel. Run after every deploy by .github/workflows/fork-pages.yml, or by hand:
//
//   node scripts/fork-check-site.mjs https://ch-leon.github.io/big-coach-basketball/ [commit]
//
// With a commit it first waits for the site to serve that build: Pages takes a few minutes.
// Exits 1, naming what failed, when anything is missing or the page throws an error.
import { chromium } from 'playwright-core';

const [site, sha = ''] = process.argv.slice(2);
if (!site) throw new Error('Usage: node scripts/fork-check-site.mjs <address> [commit]');
/** Pages may serve the old page from its cache for ten minutes after a deploy. */
const WAIT_MS = 12 * 60_000;
const RETRY_MS = 15_000;

const browser = await chromium.launch();
/** A fresh browser each time: no saves and no service worker from the last look. */
async function visit(hash, look) {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(`${site}${hash}`, { waitUntil: 'load' });
    const out = await look(page);
    if (errors.length) throw new Error(`the page threw: ${errors.join('; ')}`);
    return out;
  } finally {
    await context.close();
  }
}

/** The title's build label, "Build 2026-12-24 696d061c". */
const title = (page) => page.locator('.nrl-title-build').textContent({ timeout: 30_000 });

try {
  if (sha) {
    for (const until = Date.now() + WAIT_MS; ;) {
      const build = await visit('', title).catch((e) => `no title (${e.message.split('\n')[0]})`);
      const shown = build.trim().split(' ').pop();
      if (/^[0-9a-f]{7,}$/.test(shown) && (sha.startsWith(shown) || shown.startsWith(sha))) break;
      if (Date.now() > until) throw new Error(`the site still shows "${build}", not ${sha}`);
      await new Promise((done) => { setTimeout(done, RETRY_MS); });
    }
  }
  await visit('', async (page) => {
    console.log(await title(page));
    // With no saves in the browser the title goes straight to making a club.
    await page.getByRole('button', { name: /^Next/i }).first().tap({ timeout: 10_000 });
    await page.getByRole('button', { name: /Start season/i }).first().waitFor({ timeout: 10_000 });
  });
  console.log('The club game opens, and a new club can be made.');
  for (const hash of ['#hooplab?seed=7&home=red&away=blue&tick=260', '#hooplab?reel=all']) {
    await visit(hash, async (page) => {
      await page.locator('.hb-board').waitFor({ timeout: 30_000 });
      await page.locator('#game-root canvas').waitFor({ timeout: 10_000 });
    });
    console.log(`The match lab opens at ${hash}`);
  }
} catch (e) {
  console.error(`FAILED: ${e.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
