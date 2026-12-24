// #1406: the real seed-1 passage in README, through the same lab and camera as a reviewer.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BASE, OUT_ROOT, log } from '../common.mjs';
import { checkPlayerArt } from './playerArt.mjs';

// Keep the one-on-one art reference on its recorded running, cover, gas (pre-rev-41 tank) and line (pre-rev-44, no goal-line hold; pre-rev-46, no short-line edge) rules.
const bookmark = tick => `#lab?${new URLSearchParams({
  seed: '1', home: 'rival-reapers', away: 'rival-wolves', tick: String(tick),
  knobs: 'runningLines.on:0,live.fullbackEarlyPull:0.6,gas.tankBase:0.5,gas.breakRefill:0,live.holdGoalLine:0,live.shortLineBust:0,dhCover.on:0,live.restartChaseOn:0,touch.autoGround:1',
})}`;

// In the page. Read the just-painted scene and its own snapshot together, before stepping again.
async function capture(count) {
  const { ctrl, game } = window.__lab;
  const scene = game.scene.getScene('Lab');
  const sprite = ({ x, y, depth, flipX, visible }) => ({ x, y, depth, flipX, visible });
  const paint = scene.contact.paint;
  let group;
  scene.contact.paint = function (state, layout, facing) {
    paint.call(this, state, layout, facing);
    group = layout && { tick: state.tick, facing, owner: layout.pose.owner,
      members: [layout.pose.carrier, ...layout.pose.defenders].map(body => body.player) };
  };
  const frames = [], views = [];
  try {
    for (let i = 0; i < count; i++) {
      if (i) ctrl.step();
      await new Promise(resolve => game.events.once('poststep', resolve));
      const { tick, phase, ball, contact, players } = ctrl.runner.cur;
      const actors = players.map(({ side, slot, who, x, y, headX, headY, pose }) => {
        const actor = scene.players[side][slot];
        const { action, facing, possession, frame } = actor.shown;
        // The bookmark uses the default 60 × 68 m pitch.
        const at = scene.fieldToWorld(x / 60 * 100, y / 68 * 100);
        return { side, slot, who, x, y, headX, headY, pose, feet: [Math.round(at.x), Math.round(at.y)],
          drawn: { ...sprite(actor.sprite), who: actor.shown.who, action, facing, possession, frame } };
      });
      const tackle = sprite(scene.contact.sprite), loose = sprite(scene.ball.sprite);
      frames.push({ tick, phase, actors, ball, contact, group, tackle, loose,
        playback: { playing: ctrl.runner.playing, tick: ctrl.runner.tick, alpha: ctrl.runner.alpha } });
      // Camera easing depends on frame rate. Record what is in shot separately from repeatable world positions.
      const inView = s => s.visible && scene.cameras.main.worldView.contains(s.x, s.y);
      const visible = actors.filter(p => inView(p.drawn));
      const playersInShot = [...visible, ...(inView(tackle) ? group.members : [])].map(p => p.who);
      views.push({ tick, playersInShot, ballInShot: inView(loose) || inView(tackle) || visible.some(p => p.drawn.possession) });
    }
  } finally { scene.contact.paint = paint; }
  return { frames, views };
}

const ref = ({ side, slot, who }) => ({ side, slot, who });
function checkFrame({ tick, actors, ball, contact, group, tackle, loose }) {
  const held = ball.holder && actors.find(p => p.side === ball.holder.side && p.slot === ball.holder.slot);
  // The contact record lasts into play-the-ball, when both individual sprites must already be back.
  const shared = !!contact && held?.pose !== 'ptb';
  const members = shared ? [contact.carrier, ...contact.defenders] : [];
  assert.equal(tackle.visible, shared, `t${tick} tackle layer`);
  assert.deepEqual(group?.members ?? [], members, `t${tick} painted participants`);
  assert.deepEqual(actors.filter(p => !p.drawn.visible).map(ref), members, `t${tick} hidden actors`);
  if (shared) {
    assert.equal(group.tick, tick);
    assert.deepEqual([tackle.x, tackle.y], held.feet, `t${tick} wrap follows the carrier`);
  }
  assert.equal(actors.length, 18);
  for (const p of actors) {
    const d = p.drawn;
    assert.equal(d.who, p.who, `t${tick} ${p.side}/${p.slot}`);
    if (d.visible) assert.deepEqual([d.x, d.y], p.feet, `t${tick} ${p.who} placement`);
  }
  const owners = actors.filter(p => p.drawn.visible && p.drawn.possession).map(ref);
  if (tackle.visible) owners.push(group.owner);
  if (loose.visible) owners.push(null);
  assert.deepEqual(owners, [held ? ref(held) : null], `t${tick} one ball, in the right hands or in flight`);
  assert.equal(loose.visible, !!ball.flight, `t${tick} flight`);
  return held ? `${held.who} ${held.drawn.action}` : `${ball.flight.via} to ${ball.flight.receiver.who}`;
}

export async function runLabReplay(browser) {
  const out = join(OUT_ROOT, 'webkit', 'lab-replay');
  await mkdir(out, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.saveAccess = [];
    for (const op of ['getItem', 'setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[op];
      Storage.prototype[op] = function (...args) {
        if (op === 'clear' || /hoops-sim-save-|hoops-live-match-/.test(args[0])) window.saveAccess.push([op, args[0]]);
        return original.apply(this, args);
      };
    }
  });
  const open = async (tick, search = '') => {
    const url = new URL(BASE);
    url.search = search;
    url.hash = bookmark(tick);
    await page.goto(url.href);
    await page.waitForFunction(() => window.__lab?.game.scene.getScene('Lab')?.view);
    const tools = page.getByRole('button', { name: 'Lab tools' });
    if ((await tools.getAttribute('aria-expanded') === 'true') !== !!search) await tools.click();
    assert.equal(await page.evaluate(() => window.__lab.ctrl.hash(true)), url.hash);
    await page.waitForFunction(() => {
      const { ball, cameras } = window.__lab.game.scene.getScene('Lab');
      return cameras.main.worldView.contains(ball.gx, ball.gy);
    });
  };
  const current = async () => (await page.evaluate(capture, 1)).frames[0];
  try {
    await open(470);
    const { frames, views } = await page.evaluate(capture, 574 - 470 + 1);
    for (const view of views) assert.ok(view.ballInShot, `t${view.tick} ball or carrier out of shot`);
    const byTick = new Map(frames.map(f => [f.tick, f]));
    const cues = [];
    for (const [i, frame] of frames.entries()) {
      assert.equal(frame.tick, 470 + i, 'step exactly one tick');
      const event = checkFrame(frame);
      if (event !== cues.at(-1)?.[1]) cues.push([frame.tick, event]);
    }
    assert.deepEqual(cues, [
      [470, 'Taj Quartermaine dummyHalf'], [474, 'pass to Deakin Stampton'], [480, 'Deakin Stampton catch'],
      [484, 'Deakin Stampton carry'], [495, 'Deakin Stampton tackled'], [523, 'Deakin Stampton down'],
      [541, 'Deakin Stampton ptb'], [552, 'roll to Taj Quartermaine'], [556, 'Taj Quartermaine dummyHalf'],
      [562, 'pass to Dane Addison'], [574, 'Dane Addison catch'],
    ], 'bookmark changed — recheck the passage in README');
    assert.deepEqual(byTick.get(495).group.members.map(p => p.who), ['Deakin Stampton', 'Dane Fonoti']);
    assert.deepEqual(await current(), byTick.get(574), 'pause holds the final catch');

    const scrub = page.getByTitle('Scrub');
    await scrub.fill('511');
    await scrub.press('ArrowLeft');
    assert.deepEqual(await current(), byTick.get(510), 'rewind into the wrap');
    await page.getByRole('button', { name: '⏭', exact: true }).click();
    assert.deepEqual(await current(), byTick.get(511), 'step forward inside contact');
    await scrub.fill('470');
    await page.getByRole('button', { name: '▶', exact: true }).click();
    await page.waitForFunction(() => window.__lab.ctrl.runner.playing && window.__lab.ctrl.tick >= 495);
    await page.getByRole('button', { name: '❚❚', exact: true }).click();
    // The click can land between frames: let the scene paint the stopped frame (two animation frames), then hold it.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const paused = await current();
    assert.equal(paused.playback.playing, false, 'pause button stops the runner');
    await page.waitForTimeout(400);
    const stillPaused = await current();
    assert.equal(stillPaused.playback.playing, false, 'runner remains paused');
    assert.equal(stillPaused.playback.tick, paused.playback.tick, 'pause preserves the stopped tick');
    assert.equal(stillPaused.playback.alpha, paused.playback.alpha, 'pause preserves the stopped interpolation');
    assert.deepEqual(stillPaused, paused, 'pause freezes the frame reached at 1×');
    await scrub.fill('510');
    assert.deepEqual(await current(), byTick.get(510), 'same wrap after playing through');
    assert.deepEqual(await page.evaluate(() => window.saveAccess), []);

    await page.goto('about:blank'); // A hash change alone would keep the previous scene.
    await open(510);
    assert.deepEqual(await current(), byTick.get(510), 'cold link into contact');
    assert.deepEqual(await page.evaluate(() => window.saveAccess), []);
    // The lab reuses its scene on seek. Check the real text bounds after the
    // intercept, including the separately coloured skill, then rewind past it.
    const calls = await page.evaluate(async () => {
      const { ctrl, game } = window.__lab;
      const scene = game.scene.getScene('Lab');
      const paint = () => new Promise(resolve => game.events.once('poststep', resolve));
      const visible = () => scene.popups.pool.filter(t => t.visible && t.alpha > 0);
      ctrl.seek(229);
      await paint();
      for (let i = 0; i < 3; i++) { ctrl.step(); await paint(); }
      const players = [...scene.players.home, ...scene.players.away].map(a => a.sprite).filter(s => s.visible);
      const labels = visible().map(t => {
        const b = t.getBounds();
        const overlap = players.some(s => {
          const r = s.getBounds();
          return b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom;
        });
        return { text: t.text, overlap };
      });
      ctrl.seek(222);
      await paint();
      return { labels, stale: visible().length };
    });
    assert.ok(calls.labels.some(l => l.text.includes('INTERCEPT!')));
    assert.ok(calls.labels.some(l => l.text.includes('POACHER')));
    assert.ok(calls.labels.every(l => !l.overlap), JSON.stringify(calls.labels));
    assert.equal(calls.stale, 0, 'rewind clears event words and skill lines');
    await checkPlayerArt(page, open, byTick, out);
    assert.deepEqual(errors, []);
    await writeFile(join(out, 'frames.json'), JSON.stringify({ hash: bookmark(470), cues, frames, views }, null, 2));
    log('ok  lab replay — seed 1, ticks 470–574, one ball, exact actors, pause, rewind and cold wrap');
    return 0;
  } catch (error) {
    await page.screenshot({ path: join(out, 'failure.png') }).catch(() => {});
    log(`FAIL lab replay — ${error.stack}`);
    return 1;
  } finally { await page.close(); }
}
