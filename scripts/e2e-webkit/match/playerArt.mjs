// #1515. Compare world positions, ownership and the whole cast on the same paused tick.
// A size change replaces textures. The Lab, its runner, camera and contact layout stay live.
import assert from 'node:assert/strict';
import { join } from 'node:path';

async function readFrame({ tick, breakDraw }) {
  const { ctrl, game } = window.__lab;
  const scene = game.scene.getScene('Lab');
  const { drawing } = scene.view;
  if (breakDraw === 'official') {
    const { tiles } = drawing, official = tiles.official.bind(tiles);
    tiles.official = frame => {
      if (frame.role === 'judge') throw new Error('test upload failure');
      return official(frame);
    };
  } else if (breakDraw === 'inject') {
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
  const { ref, judges, benches } = scene.officials;
  const sprites = [ref, ...judges.map(judge => judge.image), ...Object.values(benches).map(b => b.image)];
  window.__trialOfficialSprites ??= sprites;
  const officials = sprites.map((sprite, index) => {
    const { x, y, depth, alpha, visible, flipX, originX, originY, scaleX, scaleY, texture, frame } = sprite;
    return {
      placement: { x, y, depth, alpha, visible, flipX, originX, originY },
      scale: [scaleX, scaleY],
      texture: texture.key,
      frame: frame.name,
      sameSprite: sprite === window.__trialOfficialSprites[index],
    };
  });
  return { tick: ctrl.tick, ball, figures, loose: scene.ball.sprite.visible,
    pair: pair.visible ? [pair.x, pair.y, pair.texture.key.includes('lab-chibi-')] : null,
    officials, reason: report.reason, size: report.size, failure: report.failure };
}

export async function checkPlayerArt(page, open, reference, out) {
  await open(470, '?artTrial');
  const select = value => page.getByLabel('Player art', { exact: true }).selectOption(value);
  const ticks = [470, 474, 480, 510, 541, 552, 556, 574];
  const officialNames = ['referee', 'first touch judge', 'second touch judge', 'home bench', 'away bench'];
  const originalOfficials = new Map();
  const check = async (tick, size, failure = '') => {
    const broken = failure !== '';
    const frame = await page.evaluate(readFrame, { tick, breakDraw: failure });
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
    if (!originalOfficials.has(tick)) originalOfficials.set(tick, frame.officials);
    const originals = originalOfficials.get(tick);
    for (const [i, official] of frame.officials.entries()) {
      const label = `t${tick} · ${size} px · ${officialNames[i]}`;
      const original = originals[i];
      assert.equal(official.sameSprite, true, label);
      assert.equal(official.placement.visible, original.placement.visible, label);
      if (!official.placement.visible) continue;
      assert.deepEqual(official.placement, original.placement, label);
      const scale = trial ? 44 / size : 1;
      assert.deepEqual(official.scale, [scale, scale], label);
      if (trial) assert.match(official.texture, /lab-chibi-/, label);
      else {
        assert.doesNotMatch(official.texture, /lab-chibi-/, label);
        assert.equal(official.texture, original.texture, label);
        assert.equal(official.frame, original.frame, label);
      }
    }
  };
  for (const tick of ticks) await check(tick, 0);
  for (const [i, name] of officialNames.entries()) {
    assert.ok([...originalOfficials.values()].some(officials => officials[i].placement.visible), name);
  }
  for (const size of [44, 88]) {
    await select(String(size));
    for (const tick of [...ticks, 510]) {
      await check(tick, size);
      if (tick === 480) await page.screenshot({ path: join(out, `catch-${size}.png`) });
    }
    await page.screenshot({ path: join(out, `contact-${size}.png`) });
  }
  await check(510, 88, 'inject');
  await check(574, 88, 'latched');
  await select('44');
  await check(574, 44);
  await check(510, 44, 'official');
  await select('88');
  await check(510, 88);
  await select('game');
  await check(510, 0);
  assert.deepEqual(await page.evaluate(() => window.saveAccess), []);

  // A cold chibi view only needs the prototype atlases when it falls back.
  await open(510, '?artTrial=44');
  const cold = await page.evaluate(readFrame, { tick: 510 });
  assert.equal(cold.reason, 'trial', cold.failure);
  const judgeAtlases = () => page.evaluate(() => window.__lab.game.textures.getTextureKeys()
    .filter(key => /^touch-judge-[01]~/.test(key)));
  assert.deepEqual(await judgeAtlases(), []);
  const fallback = await page.evaluate(readFrame, { tick: 510, breakDraw: 'official' });
  assert.equal(fallback.reason, 'unavailable', fallback.failure);
  assert.match(fallback.failure, /test upload failure/);
  const atlases = await judgeAtlases();
  assert.ok(atlases.length > 0);
  for (const i of [1, 2]) {
    const judge = fallback.officials[i];
    const original = originalOfficials.get(510)[i];
    assert.equal(judge.placement.visible, original.placement.visible, officialNames[i]);
    if (!original.placement.visible) continue;
    assert.ok(atlases.includes(judge.texture));
    assert.equal(judge.frame, original.frame);
    assert.deepEqual(judge.scale, [1, 1]);
  }
  assert.deepEqual(await page.evaluate(() => window.saveAccess), []);
}
