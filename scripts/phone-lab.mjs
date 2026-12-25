// scripts/phone-lab.mjs — the match lab on a phone's screen: how long its frames take over a whole
// match on a slowed processor, and whether every button is big enough for a finger and clear of
// the notch and the home bar.
//
//   node scripts/phone-lab.mjs --dist dist                 (buttons, then a minute of play at 4x)
//   node scripts/phone-lab.mjs --dist dist --slow 6 --seconds 700   (a whole match at ×1: ten minutes)
//   node scripts/phone-lab.mjs --dist dist --profile       (and what the time went on; build with --minify false)
//   node scripts/phone-lab.mjs --dist dist --calm          (the device asks for less motion)
//
// It times the page's own work: a computer without a graphics chip would spend the frame drawing,
// so the draw calls are left out. What the graphics chip of a real phone takes has to be seen on one.
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { HOST, requireFreePort, startPreview } from './lib/previewServer.mjs';

const argv = process.argv.slice(2);
const has = (name) => argv.includes(`--${name}`);
const opt = (name, or) => (has(name) ? argv[argv.indexOf(`--${name}`) + 1] : or);
const DIST = opt('dist', 'dist');
const PORT = Number(process.env.E2E_PORT ?? 4197);
const SLOW = Number(opt('slow', 4));
const SECONDS = Number(opt('seconds', 60));
const SEED = opt('seed', '1');
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium';
/** Phones, CSS px, and what the notch and the home bar cover. */
const PHONES = [
  { w: 390, h: 844, top: 47, right: 0, bottom: 34, left: 0 },
  { w: 844, h: 390, top: 0, right: 47, bottom: 21, left: 47 },
  { w: 375, h: 667, top: 0, right: 0, bottom: 0, left: 0 },
  { w: 667, h: 375, top: 0, right: 0, bottom: 0, left: 0 },
];
const TOUCH = 44;

const path = process.env.CHROMIUM_PATH ?? (existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined);

async function open(browser, phone) {
  const { w, h, ...insets } = phone;
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, reducedMotion: has('calm') ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await page.addInitScript(() => {
    for (const c of [WebGLRenderingContext, WebGL2RenderingContext]) for (const k of ['drawArrays', 'drawElements']) c.prototype[k] = () => {};
    const ask = window.requestAnimationFrame.bind(window);
    let last = 0;
    window.requestAnimationFrame = (then) => ask((t) => {
      const from = performance.now();
      then(t);
      window.__frames?.push([performance.now() - from, t - last]);
      last = t;
    });
  });
  await page.goto(`http://${HOST}:${PORT}/#hooplab?seed=${SEED}`);
  await page.waitForFunction(() => window.__hooplab?.game.scene.getScene('HoopLab')?.sys.isActive());
  await page.waitForTimeout(1000);
  return { context, page, cdp };
}

/** Every button and field on screen, scrolled to, that is too small, out of the clear part of the screen or under something. */
const badButtons = (page, phone, inside = 'body') => page.evaluate(([p, touch, root]) => [...document.querySelector(root).querySelectorAll('button, input, select')].filter((n) => n.getClientRects().length).flatMap((n) => {
  n.scrollIntoView({ block: 'nearest' });
  const r = n.getBoundingClientRect();
  const over = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  const wrong = [
    ...(Math.min(r.width, r.height) < touch - 0.1 ? [`${r.width.toFixed()} x ${r.height.toFixed()}`] : []),
    ...(r.left < p.left - 0.5 || r.top < p.top - 0.5 || r.right > p.w - p.right + 0.5 || r.bottom > p.h - p.bottom + 0.5 ? ['off the clear part of the screen'] : []),
    ...(over && !n.contains(over) ? [`under ${over.className}`] : []),
  ];
  return wrong.length ? [`${n.getAttribute('aria-label') ?? (n.textContent || n.title || n.placeholder)}: ${wrong.join(', ')}`] : [];
}), [phone, TOUCH, inside]);

/** Milliseconds a frame spent in each function and in all it called, the most first. */
function costs({ nodes, samples, timeDeltas }, frames) {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const up = new Map(nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id])));
  const total = {};
  samples.forEach((s, i) => {
    const seen = new Set();
    for (let id = s; id; id = up.get(id)) seen.add(by.get(id).callFrame.functionName);
    for (const name of seen) total[name] = (total[name] ?? 0) + timeDeltas[i] / 1000 / frames;
  });
  return Object.entries(total).filter(([name]) => name && !name.startsWith('(')).sort((a, b) => b[1] - a[1]).slice(0, 40);
}

await requireFreePort(PORT);
const { server, ready } = startPreview({ dist: DIST, port: PORT });
let browser;
try {
  await ready;
  browser = await chromium.launch({ ...(path ? { executablePath: path } : {}), args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  for (const phone of PHONES) {
    const { context, page } = await open(browser, phone);
    const wrong = await badButtons(page, phone);
    // The coach's calls, then the timeout card.
    await page.getByRole('button', { name: 'Skip', exact: true }).tap();
    await page.locator('[data-calls]').tap();
    wrong.push(...(await badButtons(page, phone, '.cs-card')));
    const stop = page.locator('[data-call="timeout"]');
    if (await stop.isEnabled()) {
      await stop.tap();
      wrong.push(...(await badButtons(page, phone, '.cs-card')));
      await page.locator('.cs-foot button').first().tap();
    }
    await page.locator('.cs-foot button').first().tap();
    await page.getByText('Result only').tap();
    await page.locator('.hs-card').waitFor();
    wrong.push(...(await badButtons(page, phone)));
    console.log(`${phone.w} x ${phone.h}: ${wrong.length ? [...new Set(wrong)].join('; ') : 'every button is big enough and clear'}`);
    if (wrong.length) process.exitCode = 1;
    await context.close();
  }
  if (SECONDS > 0) {
    const { page, cdp } = await open(browser, PHONES[0]);
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
    const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
    if (has('profile')) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.start');
    }
    const before = await busy();
    await page.evaluate(() => { window.__frames = []; window.__hooplab.ctrl.play(); });
    for (const end = Date.now() + SECONDS * 1000; Date.now() < end && !(await page.evaluate(() => window.__hooplab.ctrl.runner.finished)); await page.waitForTimeout(500));
    const work = await busy() - before;
    const { frames, tick } = await page.evaluate(() => ({ frames: window.__frames.slice(1), tick: window.__hooplab.ctrl.runner.tick }));
    const spread = (k) => {
      const v = frames.map((f) => f[k]).sort((a, b) => a - b);
      return [0.5, 0.95, 0.99, 1].map((q) => v[Math.min(v.length - 1, Math.floor(q * v.length))].toFixed(1)).join(' / ');
    };
    console.log(`${SLOW}x slower, ${tick} ticks, ${frames.length} frames${has('calm') ? ', less motion' : ''}. ms, half / 95% / 99% / worst:`);
    console.log(`  the game's own work ${spread(0)}\n  from frame to frame ${spread(1)}, ${frames.filter((f) => f[1] > 50).length} over 50 ms`);
    console.log(`  everything the page did, a frame: ${((work * 1000) / frames.length).toFixed(1)} on average`);
    if (has('profile')) for (const [name, ms] of costs((await cdp.send('Profiler.stop')).profile, frames.length)) console.log(`  ${ms.toFixed(2)} ${name}`);
  }
} finally {
  await browser?.close();
  try { process.kill(-server.pid); } catch { /* It had already stopped. */ }
}
