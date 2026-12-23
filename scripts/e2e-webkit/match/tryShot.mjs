// #1568: a try in a real career match on a phone. The camera holds the scorer, whole and clear of the
// overlay, until his reaction is over; it is back out by the conversion; Play on goes straight there.
// Each size leaves a normal-speed clip of the first try and stills of it beside the other artifacts.
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, setupStep } from '../common.mjs';

/**
 * The new career's seed. Its first match has a try at the left, then two at the right. About one match in
 * a hundred has no try at all, so a career left to the clock fails this check by luck.
 */
const CAREER = 552345057;

/** In the page: find the next try with a second copy of the match (at the end wanted, if given), and play up to just before it. */
function toNextTry({ before, end }) {
  const pb = window.__nrlGame.scene.getScene('Match').playback;
  const ahead = pb.factory(pb.opts.seed);
  const from = pb.runner.tick;
  const found = () => ahead.tick > from + 60 && ahead.phaseKind === 'try'
    && (!end || (ahead.snapshot().players.find((p) => p.tryTick !== undefined).x < 30 ? 'left' : 'right') === end);
  for (let i = 0; i < 20000 && !ahead.finished && !found(); i++) ahead.step();
  if (!found()) return null;
  const award = ahead.tick, left = ahead.snapshot().players.find((p) => p.tryTick !== undefined).x < 30;
  while (pb.runner.tick < award - before) pb.runner.step();
  window.__shot = [];
  pb.runner.play();
  return { award, end: left ? 'left' : 'right' };
}

/**
 * In the page, once a frame: the scorer's box on screen (CSS px), the zoom and the phase, and any
 * control or card drawn over him. The Replay chip is given a line as long as it can carry.
 */
function watchShot() {
  const s = window.__nrlGame.scene.getScene('Match');
  s.events.on('postupdate', () => {
    const cur = s.playback?.runner.cur;
    const p = cur?.players.find((q) => q.tryTick !== undefined);
    const cam = s.cameras.main;
    const density = cam.width / innerWidth;
    const row = { at: performance.now(), tick: cur?.tick, phase: cur?.phase?.kind, zoom: cam.zoom };
    if (p) {
      const a = s.players[p.side][p.slot];
      const left = cam.clampX(cam.scrollX) + (cam.width - cam.width / cam.zoom) / 2;
      const top = cam.clampY(cam.scrollY) + (cam.height - cam.height / cam.zoom) / 2;
      const x = ((a.sprite.x - left) * cam.zoom) / density, half = (20 * cam.zoom) / density;
      const him = { left: x - half, right: x + half, top: ((a.groundY - 48 - top) * cam.zoom) / density, bottom: ((a.groundY - top) * cam.zoom) / density };
      const caption = document.querySelector('.nrl-mo-replay-caption');
      if (caption) {
        const line = caption.querySelector('.nrl-mo-replay-line') ?? caption.appendChild(Object.assign(document.createElement('span'), { className: 'nrl-mo-replay-line' }));
        const long = 'Bartholomew Featherstonehaugh saved one. Now he has scored one too!';
        if (line.textContent !== long) line.textContent = long;
      }
      const over = [...document.querySelectorAll('.nrl-mo-replay, .nrl-mo-playon, .nrl-mo-bar, .nrl-mo-controls, .nrl-mo-banner')].filter((el) => {
        const b = el.getBoundingClientRect();
        return b.width > 0 && b.left < him.right && b.right > him.left && b.top < him.bottom && b.bottom > him.top;
      }).map((el) => `${el.className.match(/nrl-mo-[a-z]+/)[0]} to ${Math.round(el.getBoundingClientRect().right)}`);
      Object.assign(row, { age: cur.tick - p.tryTick, him, over, chip: !!caption });
    }
    (window.__shot ??= []).push(row);
  });
}

export async function runTryShot(browser) {
  let failed = 0;
  for (const [W, H] of [[667, 375], [844, 390]]) {
    const OUT = join(OUT_ROOT, 'webkit', `try-shot-${W}x${H}`);
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(OUT, { recursive: true });
    const ctx = await browser.newContext({
      viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
      recordVideo: { dir: OUT, size: { width: W, height: H } },
    });
    await ctx.addInitScript(closeWeekSummary);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    const problems = [];
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    const check = (ok, what) => { if (!ok) problems.push(what); };
    try {
      await page.clock.setFixedTime(new Date(CAREER)); // the same club and the same match every run
      await page.goto(BASE);
      await setupStep(page);
      await page.locator('[data-nrl-start]').tap();
      await confirmStartingLeague(page);
      await page.locator('[data-expansion-work]').tap();
      await page.locator('.nrl-tutorial-skip').tap();
      await page.clock.setSystemTime(Date.now());
      // No prompts: this is about the picture, whoever scores.
      await page.evaluate(() => { const s = window.__nrlState().settings; s.coachCalls = false; });
      await page.locator('.nrl-dock [data-hud="advance"]').tap();
      for (let i = 0; i < 2; i++) {
        const ask = page.locator('[data-confirm-advance], [data-ask-proceed]');
        if (await ask.count()) await ask.first().tap();
      }
      await page.waitForSelector('.nrl-mo-controls');
      await page.evaluate(watchShot);
      const base = await page.evaluate(() => window.__nrlGame.scene.getScene('Match').cameras.main.zoom);

      // The first try, then the next one at the other end: he is clear of everything at both.
      let end = null;
      for (const nth of ['first', 'other-end']) {
        const next = await page.evaluate(toNextTry, { before: 40, end: end && (end === 'left' ? 'right' : 'left') });
        if (next === null) { check(nth !== 'first', `no try in the match on career seed ${CAREER}`); log(`try-shot ${W}x${H}: no later try at the other end in this match`); break; }
        end = next.end;
        for (const age of [6, 18, 26, 34, 42]) {
          await page.waitForFunction((t) => window.__shot.at(-1)?.tick >= t, next.award + age);
          await page.screenshot({ path: join(OUT, `${nth}-${String(age).padStart(2, '0')}.png`) });
        }
        await page.waitForFunction(() => window.__shot.some((r) => r.phase === 'try') && window.__shot.at(-1)?.phase !== 'try');
        await page.waitForTimeout(1200);
        const shot = await page.evaluate(() => window.__shot);
        const held = shot.filter((r) => r.age >= 22 && r.age <= 44);
        check(held.length > 0 && held.every((r) => r.zoom > base), `${end}: the camera was not in on the scorer through his reaction (${held.map((r) => r.zoom).join(' ')}, from ${base})`);
        check(held.some((r) => r.chip), `${end}: the Replay chip never showed`);
        const lost = held.find((r) => r.over.length || r.him.left < 0 || r.him.right > W || r.him.top < 60);
        check(!lost, lost && `${end}: the scorer (${Math.round(lost.him.left)}–${Math.round(lost.him.right)}, ${Math.round(lost.him.top)}–${Math.round(lost.him.bottom)}) is not whole and clear at tick ${lost.age}: ${lost.over.join(', ') || 'off the edge'}`);
        const tries = shot.filter((r) => r.phase === 'try');
        const took = shot[shot.indexOf(tries.at(-1)) + 1].at - tries[0].at;
        check(took > 3200, `${end}: the celebration was over in ${Math.round(took)} ms`);
        check(shot.at(-1).zoom <= base, `${end}: the camera is still in at the conversion (×${shot.at(-1).zoom})`);
        log(`try-shot ${W}x${H} ${end}: award to conversion ${Math.round(took)} ms, ×${base} → ×${Math.max(...held.map((r) => r.zoom))}`);
      }

      const second = await page.evaluate(toNextTry, { before: 4 });
      if (second !== null) {
        await page.waitForFunction((t) => window.__shot.at(-1)?.tick >= t, second.award + 2);
        await page.locator('.nrl-mo-playon').tap();
        await page.waitForFunction(() => window.__shot.at(-1)?.phase !== 'try', null, { timeout: 1000 });
        const after = await page.evaluate(() => ({ row: window.__shot.at(-1), playing: window.__nrlGame.scene.getScene('Match').playback.runner.playing }));
        check(after.row.phase === 'conversion' && after.playing, `Play on left the match at ${after.row.phase}, ${after.playing ? 'playing' : 'stopped'}`);
        check(!(await page.locator('.nrl-mo-playon').count()), 'Play on is still up at the conversion');
        // At 844×390 the kick is framed at the base zoom itself, so the camera eases right onto it. That takes
        // about a second, and longer when frames are late. Wait for it to land; one that stays in never does.
        const out = await page.waitForFunction((b) => window.__shot.at(-1).zoom <= b, base, { timeout: 4000 }).then(() => true, () => false);
        check(out, 'the camera stayed in after Play on');
      }
    } catch (err) {
      problems.push(`threw: ${err.message.split('\n')[0]}`);
      await page.screenshot({ path: join(OUT, 'failure.png') }).catch(() => {});
    }
    const video = page.video();
    await ctx.close();
    await video?.saveAs(join(OUT, 'match.webm')).then(() => video.delete()).catch(() => {});
    log(`${problems.length ? 'FAIL' : 'ok '} try-shot ${W}x${H}${problems.length ? ` — ${problems.join('; ')}` : ''}`);
    failed += problems.length ? 1 : 0;
  }
  return failed;
}
