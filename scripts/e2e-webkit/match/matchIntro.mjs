// The match intros (docs/specs/match-intros.md) in a real career match on a phone: the cards, both sides
// running out of the tunnel to the kick-off, and the second half's slab and run back. Watched right
// through, skipped, the short one, and under reduced motion. Other walks go without them (matchIntro.ts).
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, setupStep } from '../common.mjs';

const CAREER = 552321272;

async function toKickOff(page) {
  await page.clock.setFixedTime(new Date(CAREER));
  await page.goto(BASE);
  await setupStep(page);
  await page.locator('[data-nrl-start]').tap();
  await confirmStartingLeague(page);
  await page.locator('[data-expansion-work]').tap();
  await page.locator('.nrl-tutorial-skip').tap();
  await page.evaluate(() => {
    const s = window.__nrlState();
    s.settings.coachCalls = false;
  });
}

async function kickOff(page) {
  await page.locator('.nrl-dock [data-hud="advance"]').tap();
  for (let i = 0; i < 2; i++) {
    const ask = page.locator('[data-confirm-advance], [data-ask-proceed]');
    if (await ask.count()) await ask.first().tap();
  }
  await page.waitForSelector('[data-match-intro]');
}

/** In the page: the match now. `men` are on the field (not in the bin), `shown` of them drawn, `placed` on their own spots. */
function pitch() {
  const s = window.__nrlGame.scene.getScene('Match'), pb = s.playback;
  if (!pb) return null;
  const v = s.cameras.main.worldView;
  const length = pb.runner.cur.ball.x * 2; // the ball is on halfway at both kick-offs
  let men = 0, shown = 0, placed = 0, inView = 0;
  for (const side of ['home', 'away']) s.players[side].forEach((a, slot) => {
    const man = pb.runner.cur.players.find((q) => q.side === side && q.slot === slot);
    if (!man || man.binned || man.absent) return;
    men++;
    if (a.sprite.alpha > 0.05) {
      shown++;
      if (v.contains(a.sprite.x, a.groundY)) inView++;
    }
    const f = s.fieldToWorld((man.x / length) * 100, (man.y / 68) * 100);
    if (a.sprite.alpha > 0.95 && Math.abs(a.sprite.x - f.x) < 12) placed++;
  });
  return { tick: pb.runner.tick, half: pb.half, running: pb.runningOn, staged: pb.runOnStaged, men, shown, placed, inView,
    card: document.querySelector('[data-match-intro] [data-intro-card]:not([hidden])')?.getAttribute('data-intro-card') ?? null };
}

/**
 * In the page, before the match opens: keep the pitch as each run-out starts, passes half-way and ends. Kept there
 * and then, as the reduced-motion one is over in half a second: a busy machine looking in from outside misses it.
 */
function recordRuns() {
  const scene = window.__nrlGame.scene.getScene('Match');
  const runs = window.__runs = [];
  let playback = scene.playback;
  Object.defineProperty(scene, 'playback', { configurable: true, get: () => playback, set: (pb) => {
    playback = pb;
    if (!pb?.startRunOn) return;
    const start = pb.startRunOn, end = pb.endRunOn;
    let run = null;
    pb.startRunOn = function (...args) {
      start.apply(this, args);
      if (this.runOn?.state !== 'running') return;
      runs.push(run = { from: window.__pitch(), mid: null, on: null });
      const mine = run;
      const look = () => {
        if (mine.mid || this.runOn?.state !== 'running') return;
        if (this.runOn.picture.ms > this.runOn.picture.total / 2) mine.mid = window.__pitch();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    };
    pb.endRunOn = function (...args) {
      end.apply(this, args);
      const mine = run;
      run = null;
      if (mine) requestAnimationFrame(() => { mine.on = window.__pitch(); });
    };
  } });
}

/** In the page: words cut off or off the screen on the card that is up. */
function cardProblems() {
  const card = document.querySelector('[data-match-intro] [data-intro-card]:not([hidden])');
  if (!card) return ['no card'];
  const out = [];
  const skip = document.querySelector('[data-intro-skip]').getBoundingClientRect();
  for (const n of card.querySelectorAll('b, span, small, li, p, h2, i')) {
    if (!n.textContent.trim()) continue;
    const r = n.getBoundingClientRect();
    if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`"${n.textContent}" is off the screen`);
    if (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline') out.push(`"${n.textContent}" is cut off`);
    if (!n.children.length && r.right > skip.left && r.left < skip.right && r.bottom > skip.top && r.top < skip.bottom) out.push(`"${n.textContent}" is under Skip`);
  }
  if (skip.height < 44) out.push('Skip is under 44 px');
  return out;
}

export async function runMatchIntro(browser) {
  // Side by side: each is mostly waiting for its own cards.
  const walks = [[844, 390, 'watched'], [667, 375, 'skipped'], [956, 330, 'short'], [667, 375, 'reduced']].map(([W, H, how]) => walk(browser, W, H, how));
  return (await Promise.all(walks)).filter((ok) => !ok).length;
}

async function walk(browser, W, H, how) {
  const OUT = join(OUT_ROOT, 'webkit', `match-intro-${how}`);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
    ...(how === 'reduced' ? { reducedMotion: 'reduce' } : {}), ...(how === 'watched' ? { recordVideo: { dir: OUT, size: { width: W, height: H } } } : {}) });
  await ctx.addInitScript(closeWeekSummary);
  await ctx.addInitScript(() => localStorage.setItem('nrlsim.matchIntro', 'on'));
  await ctx.addInitScript(`window.__pitch = ${pitch}`);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  const check = (ok, what) => { if (!ok) problems.push(what); };
  const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) });
  const read = () => page.evaluate(pitch);
  const cardUp = async (name) => {
    await page.waitForSelector(`[data-intro-card="${name}"]:not([hidden])`);
    await page.waitForTimeout(900);
    await shot(name);
    for (const p of await page.evaluate(cardProblems)) check(false, `${name}: ${p}`);
  };
  /** From nobody out to everyone on his spot, with the sim stood still. */
  const runOut = async (half) => {
    const kept = (what) => page.waitForFunction(([i, k]) => { const run = window.__runs[i]; return run && (run[k] || run.on) ? run : null; }, [half - 1, what]).then((h) => h.jsonValue());
    let most = 0, seen = 0;
    if (how !== 'reduced') {
      const { from, mid } = await kept('mid');
      await shot(`run-${half}`);
      most = mid?.shown ?? 0; seen = mid?.inView ?? 0;
      check(mid?.running && mid.tick === from.tick, `the match moved on (${from.tick} to ${mid?.tick}) while they ran out`);
      check(seen >= 4, `only ${seen} men in view part-way through the run-out`);
    }
    const { from, on } = await kept('on');
    check(from.half === half, `ran out for half ${from.half}, not ${half}`);
    // The second half's starts on the frame the walk-off ends.
    if (half === 1) check(from.shown === 0, `${from.shown} men already out as the run-out started`);
    check(on.tick === from.tick, `the match moved on (${from.tick} to ${on.tick}) during the run-out`);
    check(on.men >= 14 && on.shown === on.men && on.placed === on.men, `${on.shown} men drawn and ${on.placed} on their spots at the kick-off, of ${on.men} on the field`);
    await shot(`spots-${half}`);
    await page.waitForFunction((tick) => window.__pitch().tick > tick, on.tick); // …and the match plays on
    return `half ${half}: ${most} out, ${seen} in view`;
  };
  const notes = [];
  try {
    await toKickOff(page);
    // Every league played in before: no club is new. Not a saved past season, which the rest of the game would read.
    if (how === 'short') await page.evaluate(() => { window.__nrlState().history.some = () => true; });
    await page.evaluate(recordRuns);
    await kickOff(page);
    const kind = await page.locator('[data-match-intro]').getAttribute('data-match-intro');
    check(kind === (how === 'short' ? 'short' : 'full'), `the ${kind} intro came up`);
    if (how === 'skipped') {
      await page.waitForTimeout(500);
      await page.touchscreen.tap(W / 2, H / 2);
      await page.waitForSelector('[data-match-intro]', { state: 'detached' });
    } else {
      for (const card of how === 'short' ? ['matchup'] : ['matchup', 'key-men', 'keys']) await cardUp(card);
      const behind = await read();
      check(!behind || (behind.tick === 0 && behind.shown === 0), `behind the cards: ${JSON.stringify(behind)}`);
    }
    notes.push(await runOut(1));
    await page.evaluate(() => {
      const pb = window.__nrlGame.scene.getScene('Match').playback;
      while (pb.breakKind !== 'half-time') pb.runner.step();
    });
    await page.locator('.nrl-mo-plan .nrl-mo-plan-go').tap();
    await cardUp('half');
    notes.push(await runOut(2));
  } catch (err) {
    problems.push(`threw: ${err.message.split('\n')[0]}`);
    await shot('failure').catch(() => {});
  }
  await ctx.close();
  log(`${problems.length ? 'FAIL' : 'ok '} match-intro ${how} ${W}x${H}: ${notes.join('; ')}${problems.length ? ` — ${problems.join('; ')}` : ''}`);
  return problems.length === 0;
}
