// The match intros (docs/specs/match-intros.md) in a real career match on a phone: each of the three openers,
// both sides running out of the tunnel to the kick-off, and the second half's opener and run back. Watched right
// through, skipped, the short one, and the still cards under reduced motion. Other walks go without them (matchIntro.ts).
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { confirmStartingLeague, closeWeekSummary, OUT_ROOT, BASE, IPHONE_UA, log, setupStep } from '../common.mjs';

const CAREER = 552321272;

async function toKickOff(page) {
  // The same club and the same match every run. Not page.clock: that fakes the timers and frames too, and falls far
  // behind real time on a busy machine, so the opener would play in slow motion until the walk gave up.
  await page.addInitScript((now) => {
    const Real = Date;
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
  }, CAREER);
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

/**
 * In the page: is the opener's card all there, and still? The walk holds the opener at a second (HOLD) and waits
 * for the words: CI draws a frame a second or so, and would miss a card that is only up for one.
 */
function settled(card) {
  const stage = document.querySelector('.nrl-intro-stage');
  if (!stage || !document.querySelector(`[data-intro-card="${card}"]:not([hidden])`)) return false;
  const said = stage.nrlSaid();
  const line = document.querySelector('[data-intro-card="half"] p')?.textContent;
  const there = { matchup: said.length >= 7 /* the occasion, and each side's names and place, which come up once they have landed */, 'key-men': said.length >= 6, keys: said.some((w) => w.text.startsWith('Mick: ')), half: said.some((w) => w.text === line) }[card];
  const now = JSON.stringify(said.map((w) => [w.text, Math.round(w.x), Math.round(w.y)]));
  const was = window.__settled;
  if (!there || was?.now !== now) { window.__settled = { now, at: performance.now() }; return false; }
  return performance.now() - was.at > 120;
}

/** In the page: words cut off, off the screen, under the notch, under Skip or over each other, on the card or the opener's canvas. */
function cardProblems() {
  const card = document.querySelector('[data-match-intro] [data-intro-card]:not([hidden])');
  if (!card) return ['no card'];
  const out = [];
  const skip = document.querySelector('[data-intro-skip]').getBoundingClientRect();
  if (skip.height < 44) out.push('Skip is under 44 px');
  const notch = parseFloat(document.documentElement.style.getPropertyValue('--nrl-safe-l')) || 0;
  const place = (text, r) => {
    if (r.left < notch || r.top < 0 || r.right > innerWidth - notch + 0.5 || r.bottom > innerHeight + 0.5) out.push(`"${text}" is off the screen`);
    if (r.right > skip.left && r.left < skip.right && r.bottom > skip.top && r.top < skip.bottom) out.push(`"${text}" is under Skip`);
  };
  const stage = document.querySelector('.nrl-intro-stage');
  if (stage) {
    const said = stage.nrlSaid();
    if (!said.length) out.push('no words on the opener');
    for (const w of said) {
      place(w.text, { left: w.x, top: w.y, right: w.x + w.w, bottom: w.y + w.h });
      if (w.size < 11) out.push(`"${w.text}" is only ${w.size.toFixed(1)} px`);
    }
    said.forEach((a, i) => { for (const b of said.slice(i + 1)) if (a.text !== b.text /* drawn again on top, to stay readable */ && a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y + a.h * 0.2 < b.y + b.h * 0.8 && b.y + b.h * 0.2 < a.y + a.h * 0.8) out.push(`"${a.text}" is over "${b.text}"`); });
    const c = stage.getContext('2d');
    const seen = new Set();
    for (let i = 0; i < 60; i++) seen.add(c.getImageData(Math.floor(stage.width * ((i * 0.137) % 1)), Math.floor(stage.height * ((i * 0.291) % 1)), 1, 1).data.join());
    if (seen.size < 4) out.push(`the opener is blank (${seen.size} colours)`);
    return out;
  }
  for (const n of card.querySelectorAll('b, span, small, li, p, h2, i')) {
    if (!n.textContent.trim()) continue;
    if (!n.children.length) place(n.textContent, n.getBoundingClientRect());
    if (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline') out.push(`"${n.textContent}" is cut off`);
  }
  return out;
}

/** The second each card is held at: everything on it has landed, and the next beat is still to come (openers/beats.ts). */
const HOLD = { full: { matchup: 2.7, 'key-men': 6, keys: 11.5 }, short: { matchup: 1.6 }, half: 2.2 };

export async function runMatchIntro(browser) {
  // Three at a time: each is mostly waiting for its own cards, but more than that starves a small machine.
  const walks = [[844, 390, 'watched', 'shed', 47], [874, 402, 'watched', 'night', 62], [852, 393, 'watched', 'clash', 59], [667, 375, 'watched', 'clash'], [667, 375, 'skipped', 'shed'], [956, 330, 'short', 'night'], [667, 375, 'reduced', null]]
    .values();
  let failed = 0;
  const lane = async () => { for (const w of walks) if (!(await walk(browser, ...w))) failed++; };
  await Promise.all([lane(), lane(), lane()]);
  return failed;
}

async function walk(browser, W, H, how, look, notch = 0) {
  const OUT = join(OUT_ROOT, 'webkit', `match-intro-${how}${look ? `-${look}` : ''}${notch ? '-notch' : ''}`);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
    ...(how === 'reduced' ? { reducedMotion: 'reduce' } : {}), ...(how === 'watched' ? { recordVideo: { dir: OUT, size: { width: W, height: H } } } : {}) });
  await ctx.addInitScript(closeWeekSummary);
  await ctx.addInitScript(() => localStorage.setItem('hoops-sim.matchIntro', 'on'));
  // Each opener follows the one before it, so ask for this walk's by naming that one.
  if (look) await ctx.addInitScript((last) => localStorage.setItem('hoops-sim.matchOpener', last), { shed: 'clash', night: 'shed', clash: 'night' }[look]);
  await ctx.addInitScript(`window.__pitch = ${pitch}`);
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  const check = (ok, what) => { if (!ok) problems.push(what); };
  const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) });
  const read = () => page.evaluate(pitch);
  /** Holds the opener, or the still cards, at `at` seconds; null lets them run on from there. Set it before they come up. */
  const hold = (at) => page.evaluate((t) => { if (t === null) delete window.nrlOpenerAt; else window.nrlOpenerAt = t; }, at);
  const cardUp = async (name) => {
    if (look) await page.waitForFunction(settled, name);
    else { await page.waitForSelector(`[data-intro-card="${name}"]:not([hidden])`); await page.waitForTimeout(900); }
    for (const p of await page.evaluate(cardProblems)) check(false, `${name}: ${p}`);
    await shot(name);
  };
  /** From nobody out to everyone on his spot, with the sim stood still. */
  const runOut = async (half) => {
    const kept = (what) => page.waitForFunction(([i, k]) => { const run = window.__runs[i]; return run && (run[k] || run.on) ? run : null; }, [half - 1, what]).then((h) => h.jsonValue());
    let most = 0, seen = 0;
    if (how !== 'reduced') {
      const { from, mid } = await kept('mid');
      await shot(`run-${half}`);
      check(await page.locator('.nrl-mo-bar').evaluate((n) => getComputedStyle(n).visibility) === 'visible', `no match controls during run-out ${half}`);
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
    if (notch) await page.evaluate((n) => { for (const side of 'lr') document.documentElement.style.setProperty(`--nrl-safe-${side}`, `${n}px`); }, notch);
    await page.evaluate(recordRuns);
    const holds = HOLD[how === 'short' ? 'short' : 'full'];
    if (how !== 'skipped') await hold(holds.matchup);
    await kickOff(page);
    const kind = await page.locator('[data-match-intro]').getAttribute('data-match-intro');
    check(kind === (how === 'short' ? 'short' : 'full'), `the ${kind} intro came up`);
    check(!!(await page.locator('.nrl-intro-stage').count()) === !!look, look ? 'no opener, only still cards' : 'an animated opener under reduced motion');
    if (look) check(await page.evaluate(() => localStorage.getItem('hoops-sim.matchOpener')) === look, `the opener was not ${look}`);
    if (how === 'skipped') {
      const up = await page.evaluate(() => performance.now()); // past the guard against a double tap, by the page's own clock
      await page.waitForFunction((from) => performance.now() - from > 500, up);
      await page.touchscreen.tap(W / 2, H / 2);
      await page.waitForSelector('[data-intro-skip]', { state: 'detached' });
    } else {
      for (const card of how === 'short' ? ['matchup'] : ['matchup', 'key-men', 'keys']) { await hold(holds[card]); await cardUp(card); }
      // The camera is off until the pitch is ready; from then on nobody is out yet.
      await page.waitForFunction(() => window.__nrlGame.scene.getScene('Match').buildPhase === 'ready');
      const behind = await read();
      check(behind.tick === 0 && behind.shown === 0 && behind.staged, `behind the cards: ${JSON.stringify(behind)}`);
      await hold(null);
    }
    notes.push(await runOut(1));
    await page.evaluate(() => {
      const pb = window.__nrlGame.scene.getScene('Match').playback;
      while (pb.breakKind !== 'half-time') pb.runner.step();
    });
    await hold(HOLD.half);
    await page.locator('.nrl-mo-plan .nrl-mo-plan-go').tap();
    await cardUp('half');
    await hold(null);
    notes.push(await runOut(2));
    await page.waitForSelector('[data-match-intro]', { state: 'detached' }); // the fire is out and the canvas gone
  } catch (err) {
    problems.push(`threw: ${err.message.split('\n')[0]}`);
    await shot('failure').catch(() => {});
  }
  await ctx.close();
  log(`${problems.length ? 'FAIL' : 'ok '} match-intro ${how}${look ? ` ${look}` : ''} ${W}x${H}${notch ? ` notch ${notch}` : ''}: ${notes.join('; ')}${problems.length ? ` — ${problems.join('; ')}` : ''}`);
  return problems.length === 0;
}
