// #1515. Compare world positions, ownership and the whole cast on the same paused tick.
// A size change replaces textures. The Lab, its runner, camera and contact layout stay live.
import assert from 'node:assert/strict';
import { join } from 'node:path';

async function readFrame({ tick, breakDraw }) {
  const { ctrl, game } = window.__lab;
  const scene = game.scene.getScene('Lab');
  const { drawing } = scene.view;
  if (breakDraw) {
    // Let the first two tiles succeed so the test catches a partially replaced side.
    const { tiles } = drawing, prepare = tiles.prepare.bind(tiles);
    let calls = 0;
    tiles.prepare = (...args) => {
      if (++calls === 3) throw new Error('test upload failure');
      return prepare(...args);
    };
  }
  if (tick !== ctrl.tick) ctrl.seek(tick);
  await new Promise(resolve => game.events.once('poststep', resolve));
  const { players, ball } = ctrl.runner.cur;
  const report = drawing.report();
  const trial = report.reason === 'trial';
  const figures = players.map(({ side, slot }) => {
    const { sprite, shown } = scene.players[side][slot];
    const picture = trial ? drawing.requests.get(side + '-' + slot).picture : shown;
    return {
      who: picture.who, possession: picture.possession, visible: sprite.visible,
      x: sprite.x, y: sprite.y, depth: sprite.depth,
      tile: sprite.visible && sprite.texture.key.includes('lab-chibi-'),
    };
  });
  const pair = scene.contact.sprite;
  return { tick: ctrl.tick, ball, figures, loose: scene.ball.sprite.visible,
    pair: pair.visible ? [pair.x, pair.y, pair.texture.key.includes('lab-chibi-')] : null,
    reason: report.reason, size: report.size, failure: report.failure };
}

export async function checkPlayerArt(page, open, reference, out) {
  await open(470, '?artTrial');
  const select = value => page.getByLabel('Player art', { exact: true }).selectOption(value);
  const check = async (tick, size, failure = '') => {
    const broken = failure !== '';
    const frame = await page.evaluate(readFrame, { tick, breakDraw: failure === 'inject' });
    const expected = reference.get(tick);
    const trial = size !== 0 && !broken;
    if (broken) assert.match(frame.failure, /test upload failure/);
    assert.equal(frame.tick, tick);
    assert.equal(frame.size, size);
    assert.equal(frame.reason, broken ? 'unavailable' : trial ? 'trial' : 'game', frame.failure);
    assert.deepEqual(frame.ball, expected.ball);
    assert.equal(frame.loose, expected.loose.visible);
    assert.deepEqual(frame.pair, expected.tackle.visible ? [expected.tackle.x, expected.tackle.y, trial] : null);
    assert.deepEqual(frame.figures, expected.actors.map(({ drawn }) => {
      const { who, possession, visible, x, y, depth } = drawn;
      return { who, possession, visible, x, y, depth, tile: visible && trial };
    }), `t${tick} · ${size} px · actors and textures`);
  };
  await check(470, 0);
  for (const size of [44, 88]) {
    await select(String(size));
    for (const tick of [470, 474, 480, 510, 541, 552, 556, 574, 510]) {
      await check(tick, size);
      if (tick === 480) await page.screenshot({ path: join(out, `catch-${size}.png`) });
    }
    await page.screenshot({ path: join(out, `contact-${size}.png`) });
  }
  await check(510, 88, 'inject');
  await check(574, 88, 'latched');
  await select('44');
  await check(574, 44);
  await select('game');
  await check(510, 0);
  assert.deepEqual(await page.evaluate(() => window.saveAccess), []);
}
