// #1613: rain and wind on a small phone, with Reduce Motion turned on and off during the match.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { BASE, OUT_ROOT, log } from '../common.mjs';

/** The live caps of the weather emitters (ATMOS_CAPS), full and under Reduce Motion. */
const CASES = [
  { wx: 'rain', tick: 360, full: { 'atm-rain': 96, 'atm-splash': 16 }, reduced: { 'atm-rain': 48 } },
  { wx: 'wind', tick: 173, full: { 'atm-leaf': 64, 'atm-gust': 16 }, reduced: { 'atm-leaf': 32, 'atm-gust': 8 } },
];

// In the page: each weather emitter's cap, once they all have particles in the air.
const weather = () => {
  const emitters = window.__lab.game.scene.getScene('Lab').children.list
    .filter(o => o.type === 'ParticleEmitter' && /^atm-(rain|splash|leaf|gust)$/.test(o.texture.key));
  return emitters.length > 0 && emitters.every(e => e.getAliveParticleCount() > 0)
    && Object.fromEntries(emitters.map(e => [e.texture.key, e.maxAliveParticles]));
};

export async function runMatchWeather(browser) {
  const out = join(OUT_ROOT, 'webkit', 'match-weather');
  await mkdir(out, { recursive: true });
  let failed = 0;
  for (const { wx, tick, full, reduced } of CASES) {
    const page = await browser.newPage({ viewport: { width: 568, height: 320 }, deviceScaleFactor: 2, reducedMotion: 'no-preference' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      const url = new URL(BASE);
      url.hash = `#lab?${new URLSearchParams({ seed: '1', home: 'rival-reapers', away: 'rival-wolves', tick: String(tick), wx })}`;
      await page.goto(url.href);
      await page.waitForFunction(() => window.__lab?.game.scene.getScene('Lab')?.view);
      await page.addStyleTag({ content: '.nrl-lab { visibility: hidden }' });
      const check = async (name, want) => {
        // The page hears about the setting on its next frame, so give the change a moment to land.
        let got;
        for (const end = Date.now() + 10_000; Date.now() < end; await page.waitForTimeout(100)) {
          got = await page.evaluate(weather);
          if (isDeepStrictEqual(got, want)) break;
        }
        assert.deepEqual(got, want, `${wx}, ${name}`);
        await page.waitForTimeout(600);
        await page.screenshot({ path: join(out, `${wx}-${name}.png`) });
      };
      await check('full', full);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await check('reduced', reduced);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await check('full-again', full);
      assert.deepEqual(errors, []);
      log(`ok  match weather: ${wx} follows Reduce Motion during the match`);
    } catch (error) {
      await page.screenshot({ path: join(out, `${wx}-failure.png`) }).catch(() => {});
      log(`FAIL match weather, ${wx}: ${error.stack}`);
      failed++;
    } finally { await page.close(); }
  }
  return failed;
}
