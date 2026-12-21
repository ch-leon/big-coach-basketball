import assert from 'node:assert/strict';
import { checkRogueliteSpecialists } from './rogueliteSpecialists.mjs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, IPHONE_UA, OUT_ROOT, confirmStartingLeague, setupStep, toGrounds } from '../common.mjs';

export async function skipOpeningReveal(page) {
  await page.locator('[data-roguelite-opening]').getByRole('button', { name: 'Skip', exact: true }).tap();
}

export async function showOpeningLibrary(page) {
  await page.locator('[data-opening-library]').tap();
}

async function readPortrait(card, player) {
  const art = card.locator('img.nrl-cardpart-portrait');
  assert.equal(await card.locator('.nrl-cardpart-title').textContent(), player.name);
  return art.evaluate(async image => {
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Player portrait did not load');
    return image.currentSrc;
  });
}

async function checkFoundingTurns(page, opening, shot) {
  const pack = await page.evaluate(() => window.__nrlState().roguelite.opening.pack);
  assert.equal(pack.length, 8);
  const minis = opening.locator('.nrl-opening-minis .nrl-cardpart');
  const stage = opening.locator('.nrl-opening-stage');
  const checkBacks = async count => {
    const slots = await minis.evaluateAll(nodes => nodes.map(node => ({
      back: node.classList.contains('nrl-cardpart-back'),
      label: node.getAttribute('aria-label'),
      description: node.getAttribute('aria-description'),
      tier: node.getAttribute('data-tier'),
      text: node.textContent,
      images: node.querySelectorAll('img').length,
    })));
    for (const [index, slot] of slots.entries()) {
      if (index < count) assert.equal(slot.back, false);
      else assert.deepEqual(slot, {
        back: true, label: 'Face-down card', description: null, tier: null, text: 'BigCoach', images: 0,
      });
    }
    assert.equal(await minis.count(), 8);
    assert.equal(await opening.locator('.nrl-opening-count').textContent(), count + ' of 8');
  };
  await checkBacks(0);
  assert.equal(await stage.locator('.nrl-cardpart-back').count(), 1);
  assert.equal(await opening.locator('img').count(), 0);
  for (const card of pack) {
    if (card.kind === 'player') assert.ok(!(await opening.textContent()).includes(card.player.name));
  }
  await shot('founding-backs');
  await opening.locator('.nrl-opening-minis').scrollIntoViewIfNeeded();
  await shot('founding-eight-backs');
  await stage.scrollIntoViewIfNeeded();

  const portraits = new Map();
  for (const [index, card] of pack.slice(0, 3).entries()) {
    if (index === 0) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForSelector('html.nrl-rotate-on');
      const first = opening.getByRole('button', { name: 'Turn the first card' });
      await first.evaluate(button => button.addEventListener('click', () => {
        for (const animation of document.getAnimations().filter(animation => /^card-(turn|reveal)/.test(animation.id))) {
          animation.pause();
          animation.currentTime = 50;
        }
      }, { once: true }));
      await first.tap();
      const motion = page.locator('#ui-root > .nrl-card-motion-reveal');
      assert.deepEqual(await motion.evaluateAll(nodes => nodes.map(node => ({
        visibility: getComputedStyle(node).visibility,
        inert: node.inert,
        ariaHidden: node.getAttribute('aria-hidden'),
      }))), [{ visibility: 'visible', inert: true, ariaHidden: 'true' }]);
      assert.equal(await stage.locator('.nrl-cardpart-face').evaluate(node => getComputedStyle(node).opacity), '0');
      await checkBacks(1);
      await stage.tap();
      assert.equal(await motion.count(), 0);
      await checkBacks(1);
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForFunction(() => !document.documentElement.classList.contains('nrl-rotate-on'));
    } else {
      await opening.locator('[data-opening-reveal-next]').tap();
      await checkBacks(index + 1);
    }
    if (card.kind === 'player') {
      const src = await readPortrait(stage.locator('.nrl-cardpart-face'), card.player);
      assert.equal(await readPortrait(minis.nth(index), card.player), src);
      portraits.set(card.cardId, src);
      await stage.scrollIntoViewIfNeeded();
      await shot('founding-player-' + (index + 1));
      if (portraits.size === 1) {
        await opening.locator('.nrl-opening-minis').scrollIntoViewIfNeeded();
        await shot('founding-first-player-and-backs');
      }
    }
  }
  assert.ok(portraits.size > 0, 'The fixed deal has a player among the first three cards');
  await opening.getByRole('button', { name: 'Reveal all' }).tap();
  await checkBacks(8);
  for (const [index, card] of pack.entries()) {
    if (card.kind !== 'player') continue;
    const src = await readPortrait(minis.nth(index), card.player);
    if (portraits.has(card.cardId)) assert.equal(src, portraits.get(card.cardId));
    else portraits.set(card.cardId, src);
  }
  assert.equal(new Set(portraits.values()).size, portraits.size, 'Each recruit has distinct portrait art');
  return { pack, portraits };
}

export async function runRogueliteOpening(browser, url = BASE) {
  const out = join(OUT_ROOT, 'webkit', 'roguelite-opening');
  mkdirSync(out, { recursive: true });
  await checkRogueliteSpecialists(browser, out);
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, deviceScaleFactor: 2,
    reducedMotion: 'reduce', hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
  });
  await context.addInitScript(() => {
    localStorage.setItem('nrl-sim-labs', JSON.stringify({ visible: true, on: { 'card-week': true }, hintsSeen: [] }));
    localStorage.setItem('nrlsim.iosInstallHintShown', '1');
    for (const id of ['finnMarlow', 'assistantCoach', 'analyst', 'welfareManager', 'directAttackCoach', 'cashInjection',
      'playmaker', 'finisher', 'lastLine', 'wreckingBall', 'capBoost', 'training:strength', 'training:stamina']) {
      localStorage.setItem('nrl-sim-roguelite-card:' + id, '1');
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const opening = page.locator('[data-roguelite-opening]');
  const packRows = opening.locator('[data-opening-pack-card]');
  const next = opening.locator('[data-opening-reveal-next]');
  const pick = opening.locator('[data-opening-library-card]');
  const confirm = opening.locator('[data-opening-confirm]');
  const back = opening.getByRole('button', { name: 'Back', exact: true });
  const readPack = () => packRows.evaluateAll(rows => rows.map(row => row.dataset.openingPackCard));
  const shot = name => page.screenshot({ path: join(out, name + '.png'), animations: 'disabled' });

  async function checkLayout() {
    const problems = await opening.evaluate(screen => {
      const pane = screen.querySelector('.nrl-opening-scroll');
      const rect = screen.getBoundingClientRect();
      const errors = [];
      if (pane.scrollWidth > pane.clientWidth || screen.scrollWidth > screen.clientWidth) errors.push('horizontal overflow');
      const minHeight = screen.dataset.openingStep === 'library' ? 86 : 44;
      if (pane.clientHeight < minHeight) errors.push('no room to scroll');
      if (screen.querySelector('.nrl-screen-x')) errors.push('opening can be closed');
      for (const control of screen.querySelectorAll('button')) {
        const box = control.getBoundingClientRect();
        if (box.width < 44 || box.height < 44) errors.push('small target: ' + control.textContent);
        if (!pane.contains(control) && (box.left < rect.left || box.right > rect.right || box.bottom > rect.bottom)) {
          errors.push('clipped control: ' + control.textContent);
        }
      }
      return errors;
    });
    assert.deepEqual(problems, []);
  }

  try {
    // Replay the same real deal across portrait modes.
    await page.clock.setFixedTime(new Date(552321272));
    await page.goto(url);
    await setupStep(page);
    await page.locator('[data-nrl-roguelite]').check();
    await page.locator('[data-nrl-mick-preset="ready"]').click();
    await page.locator('[data-nrl-start]').tap();
    await opening.waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await opening.isVisible(), true);
    const { pack, portraits } = await checkFoundingTurns(page, opening, shot);
    const savedPack = pack.map(card => card.cardId);
    const revealed = await opening.locator('.nrl-opening-minis .nrl-cardpart').evaluateAll(cards => cards.map(card => card.getAttribute('aria-label')));
    await next.tap();
    assert.deepEqual(await readPack(), savedPack);
    assert.deepEqual(await packRows.locator('.nrl-cardpart').evaluateAll(cards => cards.map(card => card.getAttribute('aria-label'))), revealed);
    assert.equal(await packRows.locator('[data-price-form="long"]').count(), savedPack.length);
    for (const card of pack.filter(card => card.kind === 'player')) {
      const mini = opening.locator(`[data-opening-pack-card="${card.cardId}"] .nrl-cardpart`);
      assert.equal(await readPortrait(mini, card.player), portraits.get(card.cardId));
    }
    await shot('landscape-pack');
    await back.tap();
    await skipOpeningReveal(page);
    assert.deepEqual(await readPack(), savedPack);
    await showOpeningLibrary(page);

    const finn = opening.locator('[data-opening-library-select="finnMarlow"]');
    assert.equal(await finn.getAttribute('aria-disabled'), 'true');
    await finn.focus();
    await page.keyboard.press('Enter');
    assert.equal(await pick.isDisabled(), true);
    assert.match(await opening.locator('footer').textContent(), /Finn Marlow is already in your squad/);
    const eligible = opening.locator('[data-opening-library-select]:not([aria-disabled])');
    const choices = await eligible.evaluateAll(cards => cards.slice(0, 4).map(card => card.dataset.openingLibrarySelect));
    assert.equal(choices.length, 4);
    const choose = id => opening.locator(`[data-opening-library-select="${id}"]`);
    for (const id of choices.slice(0, 3)) {
      await choose(id).tap();
      await pick.tap();
    }
    assert.match(await opening.locator('.nrl-opening-picks').textContent(), /3 of 3 picked/);
    await choose(choices[3]).focus();
    await page.keyboard.press('Enter');
    assert.equal(await pick.isDisabled(), true);
    assert.match(await opening.locator('footer').textContent(), /Remove a pick to bring a different card/);
    await choose(choices[0]).tap();
    assert.equal(await pick.textContent(), 'Remove pick');
    await pick.tap();
    assert.match(await opening.locator('.nrl-opening-picks').textContent(), /2 of 3 picked/);

    for (const [width, height] of [[390, 844], [375, 667], [844, 390], [667, 375]]) {
      await page.setViewportSize({ width, height });
      await page.addStyleTag({ content: width > height
        ? ':root { --nrl-safe-t: 0px; --nrl-safe-l: 44px; --nrl-safe-r: 44px; --nrl-safe-b: 21px; }'
        : ':root { --nrl-safe-t: 47px; --nrl-safe-l: 0px; --nrl-safe-r: 0px; --nrl-safe-b: 34px; }' });
      for (const [size, scale] of [['normal', 1], ['large', 1.15], ['larger', 1.3]]) {
        await page.evaluate(({ size, scale }) => {
          document.documentElement.dataset.textSize = size;
          document.documentElement.style.setProperty('--nrl-text-scale', String(scale));
        }, { size, scale });
        await checkLayout();
        if (width === 390 && size === 'normal') await shot('portrait-library');
        if (width === 667 && size === 'larger') await shot('larger-library');
        await back.tap();
        await checkLayout();
        await back.tap();
        await checkLayout();
        await skipOpeningReveal(page);
        await showOpeningLibrary(page);
      }
    }
    await confirm.tap();
    await opening.waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.__nrlState().roguelite.opening.remaining),
      [...savedPack, ...choices.slice(1, 3)]);
    const recruit = pack.find(card => card.kind === 'player');
    await confirmStartingLeague(page);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await toGrounds(page);
    await page.locator('[data-tray-in-play]').tap();
    const card = page.locator('[data-opening-card="' + recruit.cardId + '"]');
    const src = portraits.get(recruit.cardId);
    assert.equal(await readPortrait(card, recruit.player), src);
    await card.tap();
    const selection = page.locator('.nrl-in-play-selection .nrl-cardpart-face');
    assert.equal(await readPortrait(selection, recruit.player), src);
    await page.getByRole('button', { name: 'Move to hand', exact: true }).tap();
    await page.locator('.nrl-in-play-screen .nrl-screen-x').tap();
    await page.locator('[data-tray-hand]').tap();
    const held = page.locator('[data-hand-card="' + recruit.cardId + '"] .nrl-cardpart-face');
    assert.equal(await readPortrait(held, recruit.player), src);
    assert.equal(await readPortrait(page.locator('[data-hand-select][aria-pressed="true"]'), recruit.player), src);
    await shot('founding-player-in-hand');
    const play = page.locator('[data-hand-play]');
    if (await play.isEnabled()) {
      await play.tap();
      const signing = page.locator('[data-card-signing] .nrl-cardpart-face');
      assert.equal(await readPortrait(signing, recruit.player), src);
      await shot('founding-player-signing-review');
    }
    assert.deepEqual(errors, []);
    console.log('ok Card Week opening reveal, player portraits, pack, library and phone layouts');
    return 0;
  } finally {
    await context.close();
  }
}
