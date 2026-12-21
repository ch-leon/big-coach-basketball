import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, enableCardWeek, IPHONE_UA, OUT_ROOT, buildListView, confirmStartingLeague, log, openNav, playPhoneWeek, setupStep, toGrounds } from '../common.mjs';

const PICK = '[data-card-pick]';
const IN_PLAY = '[data-cards-screen]';
const HAND = '[data-card-hand-open]';
const TRAY_PICK = '[data-tray-picks]';
const PORTRAIT_CARDS = '[data-portrait-cards]';

// Upright phones only get the rotate card's Cards shortcut (#690): the pick when one is waiting, else the hand.
const upright = (page) => page.evaluate(() => innerWidth < innerHeight);

/**
 * The grounds, with the tray drawn from the state again. The walk plants offers straight into the
 * state, which no event announces; the CLUB home tab's tap used to redraw the tray, and with no home
 * tab (#1377) a sheet that comes down does: SQUAD, then back.
 */
async function groundsAfresh(page) {
  await openNav(page, 'club');
  await openNav(page, 'squad');
  await openNav(page, 'club');
}

async function openTrayPick(page) {
  if (await upright(page)) { await page.locator(PORTRAIT_CARDS).tap(); return; }
  await groundsAfresh(page);
  await page.locator(TRAY_PICK).tap();
}

async function openInPlay(page) {
  await openNav(page, 'club');
  await page.locator('[data-tray-in-play]').tap();
}

async function openHand(page) {
  if (await upright(page)) { await page.locator(PORTRAIT_CARDS).tap(); return; }
  await openNav(page, 'club');
  await page.locator('[data-tray-hand]').tap();
}

async function takeFromPick(page, id) {
  await page.locator(`${PICK} [data-card-id="${id}"]`).tap();
  await page.locator(`${PICK} [data-card-choice]`).tap();
}

async function checkPick(page, portrait, count = 5, decree = false) {
  const cards = page.locator(`${PICK} .nrl-card-face`);
  await cards.first().waitFor();
  assert.equal(await cards.count(), count);
  const boxes = await cards.evaluateAll(nodes => nodes.map(node => {
    const { x, y, right } = node.getBoundingClientRect();
    const scroll = node.closest('.nrl-pick-scroll').getBoundingClientRect();
    return { x, y, fits: x >= scroll.left - 1 && right <= scroll.right + 1 && node.scrollWidth <= node.clientWidth + 1 };
  }));
  assert.ok(boxes.every(box => box.fits), JSON.stringify(boxes));
  assert.ok(boxes[1].x > boxes[0].x && boxes[1].y === boxes[0].y, 'Cards begin in a row');
  if (portrait) assert.ok(boxes[2].y > boxes[0].y, 'Cards wrap in portrait');
  assert.ok(await page.locator(PICK).evaluate(screen => {
    const box = screen.getBoundingClientRect();
    const bar = screen.querySelector('footer').getBoundingClientRect();
    const scroll = screen.querySelector('.nrl-pick-scroll');
    return box.x === 0 && box.y === 0 && box.width === innerWidth && bar.bottom === innerHeight
      && scroll.scrollWidth <= scroll.clientWidth + 1 && scroll.getBoundingClientRect().bottom <= bar.top + 1;
  }), 'The pick fills the viewport with a fixed action bar and vertical scrolling');
  const actions = await page.locator(`${PICK} .nrl-card-face button, ${PICK} header button, ${PICK} footer button, ${PICK} [data-pick-offer]`).evaluateAll(buttons =>
    buttons.map(button => [button.offsetWidth, button.offsetHeight]));
  for (const face of await cards.all()) {
    const shared = face.locator('.nrl-cardpart-face');
    assert.match(await shared.getAttribute('data-family'), /^(Squad|Club|Matchday|Special)$/);
    const type = await face.locator('.nrl-cardpart-type').textContent();
    const tier = await face.locator('.nrl-cardpart-tag').textContent();
    assert.match(tier, /^(Common|Rare|Gold)$/);
    const id = await face.locator('[data-card-id]').getAttribute('data-card-id');
    const price = type !== 'Player' ? 'Free' : id === 'starHalfback' ? '$24,000'
      : id.startsWith('rare-signing:') ? '$16,000' : '$8,000';
    const badge = face.locator('.nrl-cardpart-price');
    assert.equal(await badge.locator('span').getAttribute('aria-label'), price);
    assert.ok((await shared.getAttribute('aria-label')).startsWith(`${type}, ${tier}, `));
    assert.ok((await shared.getAttribute('aria-label')).endsWith(`, ${price}`));
    assert.ok(await badge.evaluate(node => {
      const badge = node.getBoundingClientRect();
      const face = node.closest('.nrl-card-face').getBoundingClientRect();
      return badge.left >= face.left && badge.right <= face.right && node.scrollWidth <= node.clientWidth + 1;
    }), 'The price badge fits inside the card');
    if (decree) assert.match(await face.locator('.nrl-cardpart-promise').textContent(), /Rest of season/);
  }
  assert.ok(actions.every(([width, height]) => width >= 44 && height >= 44), JSON.stringify(actions));
  const lastAction = cards.last().locator('button').first();
  await lastAction.scrollIntoViewIfNeeded();
  assert.ok(await lastAction.evaluate(button => {
    const box = button.getBoundingClientRect();
    const scroll = button.closest('.nrl-pick-scroll').getBoundingClientRect();
    return Math.min(box.bottom, scroll.bottom) - Math.max(box.top, scroll.top) >= 44;
  }), 'Last card must be selectable by scrolling');
  await page.locator(`${PICK} .nrl-pick-scroll`).evaluate(scroll => { scroll.scrollTop = 0; });
}

async function checkFatigueScreens(page, out) {
  const expected = await page.evaluate(() => {
    const state = window.__nrlState();
    const id = state.lineup.starters[0];
    const player = state.squad.find(p => p.id === id);
    state.cardWeek.weeklyFatigue[id] = 81;
    return { id, name: player.name, size: state.squad.length };
  });

  await openNav(page, 'squad');
  const bar = page.locator(`[data-weekly-fatigue="${expected.id}"]`);
  assert.equal(await page.locator('[role="meter"][data-weekly-fatigue]').count(), expected.size);
  assert.equal(await bar.getAttribute('aria-label'), `${expected.name} weekly fatigue`);
  assert.equal(await bar.getAttribute('aria-valuenow'), '81');
  assert.match(await bar.getAttribute('aria-valuetext'), /high injury risk/);
  await bar.scrollIntoViewIfNeeded();
  assert.ok(await bar.evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth && box.width > 10 && box.height > 0;
  }), 'The Squad fatigue bar fits within the phone viewport');
  await page.screenshot({ animations: 'disabled', path: join(out, '667x375-squad-fatigue.png') });

  await openNav(page, 'lineup');
  const starter = page.locator(`[data-player-open="${expected.id}"]`);
  await starter.scrollIntoViewIfNeeded();
  assert.match(await starter.getAttribute('aria-label'), /fatigue 81.*high injury risk.*Starts at .* energy/i);
  assert.ok(await bar.evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth && box.width > 10;
  }), 'The Lineup fatigue bar fits within the phone viewport');
  await page.locator('[data-fatigue-match-preview] summary').tap();
  assert.match(await page.locator('[data-fatigue-match-preview]').textContent(), /Trial.*Fatigue .* → .*Kicks off Round 1/is);
  await page.screenshot({ animations: 'disabled', path: join(out, '667x375-lineup-fatigue.png') });

  await page.evaluate(id => { delete window.__nrlState().cardWeek.weeklyFatigue[id]; }, expected.id);
  log('ok weekly fatigue meters and trial forecast at iPhone widths');
}

async function checkCampFatigueScreens(page, out) {
  const expected = await page.evaluate(() => {
    const state = window.__nrlState();
    if (state.week !== 4) throw new Error('Camp forecast needs its Week 4 registration window');
    const id = state.lineup.starters.find(id => state.squad.some(p => p.id === id && !p.injuredWeeks && !p.suspendedWeeks));
    const player = state.squad.find(p => p.id === id);
    delete state.cardWeek.weeklyFatigue[id];
    const byDate = state.competitions.instances.filter(i => i.definition.format.kind === 'league')
      .flatMap(i => i.fixtures).filter(f => f.status === 'scheduled' && [f.homeId, f.awayId].includes(state.clubId))
      .sort((a, b) => a.slot - b.slot);
    const afterCamp = byDate[1];
    const opponent = state.league.clubs.find(c => c.id !== state.clubId && [afterCamp.homeId, afterCamp.awayId].includes(c.id));
    return { id, name: player.name, size: state.squad.length, fixture: `Round ${afterCamp.round} v ${opponent.name}` };
  });
  await openNav(page, 'events'); // SEASON ▸ Events (#1378: the grounds' Events card is gone)
  await page.locator('[data-open-opportunity="skills-camp"]').tap();
  await page.locator(`[data-camp-dialog] [data-player-choice="${expected.id}"]`).click();
  await page.locator('[data-camp-review]').tap();
  const preview = page.locator(`[data-fatigue-event-preview="${expected.id}"]`);
  assert.equal(await preview.textContent(), `Fatigue 0 → 20 at the event. Kicks off ${expected.fixture} on 0, at 100% energy.`);
  for (const [width, height] of [[667, 375], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await preview.scrollIntoViewIfNeeded();
    assert.ok(await preview.evaluate(node => {
      const box = node.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
    }), 'The booking preview wraps within the phone viewport');
    await page.screenshot({ animations: 'disabled', path: join(out, `${width}x${height}-camp-fatigue.png`) });
  }
  await page.locator('[data-camp-dialog]').getByRole('button', { name: 'Close', exact: true }).tap();
  await page.locator('[data-camp-dialog]').waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 667, height: 375 });
  log('ok Week 4 camp fatigue forecast at iPhone widths');
}

async function checkStaffSupplyPick(page, out, playerId) {
  const seeded = await page.evaluate(id => {
    const state = window.__nrlState();
    const cw = state.cardWeek;
    cw.weeklyFatigue[id] = 90;
    const playId = 'block-play';
    if (state.playbook.owned.includes(playId)) throw new Error('Staff UI fixture needs an unowned Block play');
    const cards = [
      { cardId: 'staff-play:block-play', kind: 'setPlay', playId, staffSource: 'attackCoach' },
      { cardId: 'cashInjection', kind: 'cash' },
      { cardId: 'lastLine', kind: 'trait' },
      { cardId: 'playmaker', kind: 'trait' },
      { cardId: 'iceBaths', kind: 'recovery', staffSource: 'welfare' },
    ];
    cw.owed = 1;
    cw.offers = [{
      kind: 'match', season: state.season, week: state.week, grant: ++cw.grants, keptCardIds: [], cards,
    }];
    return { grant: cw.grants, cards: cards.filter(card => card.staffSource) };
  }, playerId);
  await page.setViewportSize({ width: 667, height: 375 });
  await openTrayPick(page);
  const pick = page.locator(PICK);
  assert.equal(await pick.getAttribute('data-card-grant'), String(seeded.grant));
  const keeps = pick.locator('[data-card-keeps]');
  assert.equal(await keeps.getAttribute('data-card-keeps'), '2');
  const source = pick.locator('.nrl-cardpart-ribbon');
  assert.deepEqual(await source.allTextContents(), ['From your Attack Coach', 'From your Welfare Manager']);
  const coach = pick.locator('.nrl-card-face').filter({ hasText: 'From your Attack Coach' });
  const welfare = pick.locator('.nrl-card-face').filter({ hasText: 'From your Welfare Manager' });
  for (const [width, height] of [[667, 375], [375, 667]]) {
    await page.setViewportSize({ width, height });
    await checkPick(page, width < height);
    for (const face of [coach, welfare]) {
      const label = face.locator('.nrl-cardpart-ribbon');
      await label.scrollIntoViewIfNeeded();
      assert.ok(await label.evaluate(node => {
        const { left, right } = node.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
      }), 'Staff label fits in the visible card');
    }
    await page.screenshot({ animations: 'disabled', path: join(out, `${width}x${height}-staff-pick.png`) });
  }
  const reroll = pick.locator('[data-card-reroll]');
  await reroll.tap();
  const exposed = () => page.evaluate(() =>
    window.__nrlState().cardWeek.offers[0].cards.filter(card => card.staffSource));
  assert.deepEqual(await exposed(), seeded.cards, 'Reroll retains the exact two staff faces');
  await coach.locator('.nrl-cardpart-face').tap();
  await page.locator(PICK).getByRole('button', { name: 'Take Set play' }).tap();
  assert.equal(await keeps.getAttribute('data-card-keeps'), '1');
  assert.deepEqual(await source.allTextContents(), ['From your Welfare Manager']);
  await welfare.locator('.nrl-cardpart-face').tap();
  assert.equal(await page.locator(PICK).getByRole('button', { name: 'Take Ice baths' }).isDisabled(), true);
  await reroll.tap();
  assert.equal(await pick.locator('.nrl-card-face').count(), 4);
  assert.deepEqual(await exposed(), [seeded.cards[1]]);
  assert.equal(await page.evaluate(play => window.__nrlState().cardWeek.offers[0].cards
    .some(card => card.kind === 'setPlay' && card.playId === play), seeded.cards[0].playId), false,
  'The taught play must not reappear via the ordinary set-play face after the first keep');
  await page.setViewportSize({ width: 667, height: 375 });
  await page.reload();
  await page.locator('[data-nrl-continue-1]').tap();
  await page.waitForFunction(() => !!window.__nrlState?.()?.cardWeek);
  await openTrayPick(page);
  assert.equal(await keeps.getAttribute('data-card-keeps'), '1');
  assert.deepEqual(await exposed(), [seeded.cards[1]]);
  await welfare.locator('.nrl-cardpart-face').tap();
  await page.locator(PICK).getByRole('button', { name: 'Play Ice baths now' }).tap();
  assert.equal(await page.evaluate(id => window.__nrlState().cardWeek.weeklyFatigue[id], playerId), 60);
  assert.equal(await page.evaluate(() => window.__nrlState().cardWeek.hand.filter(card => card.offered.kind === 'recovery').length), 2);
  assert.equal(await page.evaluate(() => window.__nrlState().cardWeek.owed), 0);
  log('ok staff labels, full recovery hand, partial keep, reroll and reload in iPhone WebKit');
}

async function checkBlueprint(page, out) {
  await openNav(page, 'build');
  const build = page.locator('[data-screen-key="build"]');
  const physio = build.locator('.nrl-build-row').filter({ hasText: 'Physio Centre' });
  assert.match(await physio.textContent(), /Needs its blueprint card/);
  assert.equal(await physio.getAttribute('aria-disabled'), 'true');
  assert.equal(await build.locator('[data-facility]').count(), 4);
  await physio.scrollIntoViewIfNeeded();
  await page.screenshot({ animations: 'disabled', path: join(out, '667x375-blueprint-locked.png') });
  await openNav(page, 'club');

  const before = await page.evaluate(() => {
    const s = window.__nrlState();
    return { money: s.money, open: s.unlocks.facilities, built: s.facilities.length };
  });
  assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('blueprint:physioCentre')), null);
  const face = page.locator(`${PICK} .nrl-card-face`).filter({ hasText: 'Physio Centre blueprint' });
  assert.match(await face.locator('.nrl-cardpart-effect').textContent(), /players recover fatigue faster/);
  assert.equal(await face.locator('.nrl-cardpart-facts').textContent(), 'Build cost $22,000');
  assert.equal(await face.locator('.nrl-cardpart-tag').textContent(), 'Common');
  await face.locator('.nrl-cardpart-face').tap();
  const play = page.locator(PICK).getByRole('button', { name: 'Play Physio Centre blueprint now' });
  for (const [width, height] of [[667, 375], [375, 667]]) {
    await page.setViewportSize({ width, height });
    await play.scrollIntoViewIfNeeded();
    const box = await play.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
    await page.screenshot({ animations: 'disabled', path: join(out, `${width}x${height}-blueprint-card.png`) });
  }
  await play.tap();
  await page.setViewportSize({ width: 667, height: 375 });
  await page.reload();
  await page.locator('[data-nrl-continue-1]').tap();
  await page.waitForFunction(() => !!window.__nrlState?.()?.cardWeek);
  const ready = await page.evaluate(() => {
    const s = window.__nrlState();
    return { money: s.money, open: s.unlocks.facilities, built: s.facilities.length };
  });
  assert.deepEqual(ready, { ...before, open: [...before.open, 'physioCentre'] });
  await openNav(page, 'build');
  await build.locator('[data-facility="physioCentre"]').tap();
  await page.locator('.nrl-placebar [data-place-go]').tap();
  assert.deepEqual(await page.evaluate(() => {
    const s = window.__nrlState();
    const physio = s.facilities.find(f => f.defId === 'physioCentre');
    return { money: s.money, spend: physio?.constructionSpend };
  }), { money: before.money - 22_000, spend: 22_000 });
  log('ok blueprint lock, free unlock across reload, and paid placement at iPhone widths');
}

async function checkCapBoost(page) {
  await openNav(page, 'finance');
  const finance = page.locator('[data-screen-key="finance"] .nrl-finance-keys');
  assert.match(await finance.textContent(), /\$350,000/);
  await openNav(page, 'club');
  await openNav(page, 'recruit');
  // Recruit's cap room gauge (recruit redesign): "$168,500" in the header's first row.
  const recruit = page.locator('[data-screen-key="recruit"] [data-recruit-cap] .nrl-num');
  const capRoom = async () => Number((await recruit.textContent()).match(/\$([\d,]+)/)[1].replaceAll(',', ''));
  const room = await capRoom();
  await openNav(page, 'club');

  assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('capBoost')), null);
  const face = page.locator(`${PICK} .nrl-card-face`).filter({ hasText: 'Cap boost' });
  const effect = face.locator('.nrl-cardpart-effect');
  assert.equal(await face.locator('.nrl-cardpart-tag').textContent(), 'Gold');
  assert.equal(await effect.textContent(), 'Raises your cap to $367,500');
  await face.locator('.nrl-cardpart-face').tap();
  const play = page.locator(PICK).getByRole('button', { name: 'Play Cap boost now' });
  for (const [width, height] of [[375, 667], [667, 375]]) {
    await page.setViewportSize({ width, height });
    await play.scrollIntoViewIfNeeded();
    const box = await play.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
    assert.ok(await effect.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  }
  await play.tap();
  if (await page.locator(PICK).count()) await page.locator(`${PICK} .nrl-screen-x`).tap();
  await openNav(page, 'finance');
  assert.match(await finance.textContent(), /\$367,500/);
  await openNav(page, 'club');
  await openNav(page, 'recruit');
  assert.equal(await capRoom(), room + 17_500);
  log('ok Cap boost face at both phone sizes, Finance cap and Recruit cap room');
}

async function checkTrainingCard(page) {
  await openNav(page, 'club');
  assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('training:footyIQ')), null);
  const face = page.locator(`${PICK} .nrl-card-face`).filter({ hasText: 'Footy IQ training' });
  await face.locator('.nrl-cardpart-face').tap();
  const play = page.locator(PICK).getByRole('button', { name: 'Play Footy IQ training now' });
  assert.equal(await face.locator('.nrl-cardpart-type').textContent(), 'Training');
  assert.equal(await face.locator('.nrl-cardpart-tag').textContent(), 'Common');
  assert.equal(await face.locator('.nrl-cardpart-price').textContent(), 'Free');
  async function fits(locator, width) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
    assert.ok(await locator.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  }
  const sizes = [[375, 667], [667, 375]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await fits(play, width);
  }
  await play.tap();
  const target = page.locator('[data-card-target]').first();
  const id = await target.getAttribute('data-card-target');
  const preview = await page.evaluate(playerId => {
    const state = window.__nrlState();
    const player = state.squad.find(p => p.id === playerId);
    return { starter: state.lineup.starters.includes(playerId), before: player.stats.footyIQ, ceiling: player.ceilings.footyIQ };
  }, id);
  assert.equal(preview.starter, true);
  const after = Math.min(preview.ceiling, preview.before + 2);
  assert.equal(await target.locator('.nrl-card-target-level').textContent(), `Footy IQ ${preview.before} → ${after}`);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await fits(target, width);
  }
  await target.tap();
  await page.locator('[data-card-confirm]').tap();
  assert.equal(await page.evaluate(playerId => window.__nrlState().squad.find(p => p.id === playerId).stats.footyIQ, id), after);
  if (await page.locator(PICK).count()) await page.locator(`${PICK} .nrl-screen-x`).tap();
  log('ok Training card and its starter-first target list at both phone sizes');
}

async function checkBoosterCard(page, out) {
  await openNav(page, 'club');
  assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('booster:speed')), null);
  const face = page.locator(`${PICK} .nrl-card-face`).filter({ hasText: 'Speed booster' });
  await face.locator('.nrl-cardpart-face').tap();
  const playNow = page.locator(PICK).getByRole('button', { name: 'Play Speed booster now' });
  const preview = await face.locator('.nrl-cardpart-facts').filter({ hasText: /Speed .* →/ }).textContent();
  const effect = preview.slice(preview.indexOf('Speed '));
  assert.match(effect, /^Speed \d+ → \d+ for .+ v .+$/);
  assert.equal(await face.locator('.nrl-cardpart-type').textContent(), 'Booster');
  assert.equal(await face.locator('.nrl-cardpart-price').textContent(), 'Free');
  const sizes = [[375, 667], [667, 375]];
  async function fits(locator, action) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1 && box.height > 0);
      if (action) assert.ok(box.height >= 44 && box.width >= 44);
      const dimensions = await locator.evaluate(node => ({
        text: node.textContent, width: node.clientWidth, scrollWidth: node.scrollWidth,
      }));
      assert.ok(dimensions.scrollWidth <= dimensions.width + 1, `Booster text at ${width}×${height}: ${JSON.stringify(dimensions)}`);
    }
  }
  await fits(face.locator('.nrl-cardpart-facts').filter({ hasText: /Speed .* →/ }), false);
  await fits(playNow, true);
  await playNow.tap();
  const target = page.locator(`${PICK} [data-card-target]`).filter({ hasText: effect }).first();
  assert.equal(await target.locator('.nrl-card-target-level').textContent(), effect);
  await page.locator(`${PICK} [data-card-target]`).last().scrollIntoViewIfNeeded();
  await fits(target, true);
  await page.locator(`${PICK} [data-card-back]`).tap();
  await page.locator(PICK).getByRole('button', { name: 'Take Speed booster' }).tap();
  if (await page.locator(PICK).count()) await page.locator(`${PICK} .nrl-screen-x`).tap();

  await openHand(page);
  const selected = page.locator(HAND).getByRole('button', { name: /^Booster, .*Speed booster/ });
  await selected.tap();
  const hand = page.locator(`${HAND} [data-hand-card="booster:speed"]`);
  assert.equal(await hand.locator('.nrl-cardpart-facts').filter({ hasText: /Speed .* →/ }).textContent(), preview);
  await fits(hand.locator('.nrl-cardpart-facts').filter({ hasText: /Speed .* →/ }), false);
  const play = page.locator(`${HAND} [data-hand-play]`);
  await fits(play, true);
  await play.tap();
  const handTarget = page.locator(`${HAND} [data-card-target]`).filter({ hasText: effect }).first();
  const id = await handTarget.getAttribute('data-card-target');
  assert.equal(await handTarget.locator('.nrl-card-target-level').textContent(), effect);
  await fits(handTarget, true);
  await handTarget.tap();
  await page.locator('[data-card-confirm]').tap();
  await page.locator(`${HAND} .nrl-screen-x`).tap();
  const previousRoles = await page.evaluate(id => {
    const { lineup } = window.__nrlState();
    const before = { captain: lineup.captain, kicker: lineup.kicker };
    lineup.captain = lineup.kicker = id;
    return before;
  }, id);
  await openNav(page, 'lineup');
  const label = page.locator(`[data-lineup-booster="${id}"]`);
  assert.equal(await label.textContent(), effect);
  await fits(label, false);
  const player = page.locator(`[data-player-open="${id}"]`);
  assert.equal(await player.locator('.nrl-pcard-tag').textContent(), 'C K');
  assert.equal(await label.evaluate(node => getComputedStyle(node, '::before').content), 'none');
  const aria = await player.getAttribute('aria-label');
  const fixture = effect.replace(/^Speed \d+ → \d+ for /, '');
  const layouts = [];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await label.scrollIntoViewIfNeeded();
    const gaps = await label.evaluate(node => {
      const card = node.closest('.nrl-pcard');
      const role = card.querySelector('.nrl-pcard-tag').getBoundingClientRect();
      const dot = card.querySelector('.nrl-pcard-fit').getBoundingClientRect();
      return { textToRole: role.top - node.getBoundingClientRect().bottom,
        textToFitness: dot.top - node.getBoundingClientRect().bottom, roleToFitness: dot.left - role.right,
        target: Math.min(card.offsetWidth, card.offsetHeight) };
    });
    layouts.push({ width, height, ...gaps });
  }
  assert.ok(layouts.every(({ textToRole, textToFitness, roleToFitness, target }) =>
    textToRole >= 0 && textToFitness >= 0 && roleToFitness >= 0 && target >= 44),
  `Booster text, role badge and fitness dot must fit at both phone sizes: ${JSON.stringify({ layouts, aria })}`);
  assert.ok(aria.includes(effect) && aria.split(fixture).length === 2 && !aria.includes('Next match.'), aria);
  await page.screenshot({ animations: 'disabled', path: join(out, '667x375-lineup-booster.png') });
  await page.evaluate(roles => Object.assign(window.__nrlState().lineup, roles), previousRoles);
  log('ok Booster pick, hand, target rows and Lineup at both phone sizes at Larger text');
}

async function checkSponsorDeal(page, out) {
  await page.setViewportSize({ width: 667, height: 375 });
  await openNav(page, 'club');
  assert.equal(await page.evaluate(() => window.__nrlShowCardWeek('youngGuns')), null);
  const pick = page.locator(`${PICK} .nrl-card-face`).filter({ hasText: 'Young guns' });
  assert.equal(await pick.locator('.nrl-cardpart-face').getAttribute('aria-label'), 'Sponsor, Common, Young guns, Free');
  assert.match(await pick.textContent(), /aged 21 or under.*Pays \$16,000/);
  assert.doesNotMatch(await pick.textContent(), /Level [IV]/);
  await pick.locator('.nrl-cardpart-face').tap();
  await page.locator(PICK).getByRole('button', { name: 'Play Young guns now' }).tap();
  const closePick = page.locator(`${PICK} .nrl-screen-x`);
  if (await closePick.count()) await closePick.tap();
  await openInPlay(page);
  const active = page.locator('[data-active-sponsor]');
  assert.match(await active.textContent(), /0 of 4 matches with 2 young starters, 4 matches left/);
  await page.setViewportSize({ width: 375, height: 667 });
  await active.scrollIntoViewIfNeeded();
  assert.ok(await active.evaluate(node => {
    const box = node.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
  }), 'The sponsor deal fits in portrait at Larger text');
  await page.screenshot({ animations: 'disabled', path: join(out, '375x667-sponsor-active.png') });

  await page.setViewportSize({ width: 667, height: 375 });
  await openNav(page, 'club');
  // Guarantee eligible starters while playing a real League match through the phone controls.
  await page.evaluate(() => {
    const state = window.__nrlState();
    for (const player of state.squad) player.age = 21;
    state.settings.weekSummary = true;
  });
  const summary = page.locator('[data-week-summary]');
  let checkedCamp = false;
  for (let step = 0; step < 8; step++) {
    if (await page.evaluate(() => window.__nrlState().week) === 4) {
      await checkCampFatigueScreens(page, out);
      checkedCamp = true;
    }
    await playPhoneWeek(page);
    await summary.waitFor();
    const left = await page.evaluate(() => window.__nrlState().cardWeek.sponsorDeal?.matchesLeft);
    if (left === 3) {
      assert.ok(checkedCamp, 'The real weekly flow visited camp registration in Week 4');
      const line = summary.locator('[data-summary-sponsor]');
      assert.match(await line.textContent(), /1 of 4 matches with 2 young starters, 3 matches left/);
      await line.scrollIntoViewIfNeeded();
      assert.ok(await line.evaluate(node => {
        const box = node.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
      }), 'The sponsor progress line fits in the phone week summary');
      await page.screenshot({ animations: 'disabled', path: join(out, '667x375-sponsor-summary.png') });
      await summary.locator('.nrl-summary-pick').getByRole('button', { name: 'Pick', exact: true }).tap();
      // Open the deferred League pick from the summary, then return to the dock.
      await closePick.tap();
      log('ok sponsor choice and active deal on phone, with progress after a played League match');
      return;
    }
    await summary.locator('[data-summary-close]').tap();
    if (await closePick.count()) await closePick.tap();
  }
  assert.fail('The phone career did not reach a counted League match');
}

async function checkPlayerCombination(page) {
  await page.setViewportSize({ width: 667, height: 375 });
  await openNav(page, 'club');
  const { winger, benchHalfback } = await page.evaluate(() => {
    const s = window.__nrlState();
    const wing = s.squad.find(p => p.id === s.lineup.starters[1]);
    const starter = s.squad.find(p => p.id === s.lineup.starters[5]);
    const bench = s.squad.find(p => p.id === s.lineup.bench[0]);
    if (!wing || !starter || !bench) throw new Error('The pairing needs a winger and two halfbacks');
    wing.traits = [{ id: 'finisher', level: 1 }];
    wing.position = 'winger';
    for (const stat of Object.keys(wing.stats)) wing.stats[stat] = 85;
    wing.injuredWeeks = 0;
    wing.suspendedWeeks = 0;
    s.money = 1_000_000;
    s.capAccount.purchasedLevel = 3;
    s.playbook.owned = ['cut-out-winger'];
    s.lineup.plays = ['cut-out-winger'];
    s.cardWeek.hand = [];
    s.cardWeek.offers = [];
    // The card must beat the bench Playmaker's rating even before rounding.
    // Leave a clear gap to the starter so rounded lineup ratings cannot tie.
    bench.position = 'halfback';
    bench.traits = [{ id: 'playmaker', level: 1 }];
    bench.injuredWeeks = 0;
    bench.suspendedWeeks = 0;
    for (const p of s.squad) {
      // Keep the deliberate bench rival and left winger as the only possible
      // Cut-out partners before the signing, whatever the opening draw.
      if (p !== bench && p !== wing) {
        p.traits = p.traits.filter(trait => trait.id !== 'playmaker' && trait.id !== 'finisher');
      }
      if (p.position === 'halfback' || p === starter) {
        for (const stat of Object.keys(p.stats)) p.stats[stat] = p === starter ? 40 : 45;
      }
    }
    return { winger: wing.name, benchHalfback: bench.name };
  });
  const planted = await page.evaluate(() => {
    const refused = window.__nrlShowCardWeek('halfbackSigning');
    if (refused === null) return null;
    const s = window.__nrlState();
    return `${refused} squad ${s.squad.length}, money ${s.money}, halfbacks ${JSON.stringify(s.squad.filter(p => p.position === 'halfback').map(p => p.stats))}`;
  });
  assert.equal(planted, null);
  const face = page.locator(`${PICK} .nrl-card-face`).filter({ has: page.locator('[data-card-id="halfbackSigning"]') });
  const half = await face.locator('.nrl-cardpart-title').textContent();
  const preview = await face.textContent();
  assert.notEqual(half, benchHalfback);
  assert.ok(!preview.includes('Projected with ' + half + ' at halfback'), preview);
  assert.ok(preview.includes('Left open edge · ' + half + ' (Playmaker) to ' + winger));
  // The floor may name the bench halfback; only the chosen pairing must exclude him.
  assert.ok(!preview.includes('· ' + benchHalfback + ' (Playmaker) to '));
  assert.match(preview, /Left open edge.*Cut-out I · equipped/s);
  await face.locator('.nrl-cardpart-face').tap();
  await page.locator(PICK).getByRole('button', { name: 'Play Halfback off the market now' }).tap();
  await page.locator('[data-card-confirm]').tap();
  if (await page.locator(PICK).count()) await page.locator(`${PICK} .nrl-screen-x`).tap();
  await openNav(page, 'lineup');
  const pairs = page.locator('[data-lineup-pairings]');
  await pairs.locator('summary').tap();
  const read = await pairs.textContent();
  assert.ok(read.includes('Left open edge · ' + half + ' (Playmaker) to ' + winger));
  assert.ok(!read.includes('· ' + benchHalfback + ' (Playmaker) to '));
  assert.match(read, /Left open edge.*Cut-out I · equipped/s);
  log('ok Common halfback names his winger on the phone pick and Lineup with a bench Playmaker');
}

export async function runCardWeek(browser) {
  const out = join(OUT_ROOT, 'webkit', 'card-week');
  mkdirSync(out, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: 667, height: 375 }, deviceScaleFactor: 2, reducedMotion: 'reduce', hasTouch: true, isMobile: true, userAgent: IPHONE_UA,
  });
  await ctx.addInitScript(enableCardWeek);
  await ctx.addInitScript(buildListView); // the blueprint check reads the List rows
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  try {
    await page.goto(BASE);
    await setupStep(page);
    const option = page.locator('[data-nrl-card-week]');
    assert.equal(await option.isChecked(), false);
    await option.check();
    const veteran = page.locator('[data-nrl-open-all]');
    assert.match(await veteran.locator('..').textContent(), /open Club tiles now.*blueprints/i);
    await veteran.check();
    await page.locator('[data-nrl-start]').tap();
    await confirmStartingLeague(page);
    assert.equal(await page.evaluate(() => window.__nrlState().unlocks.screens === undefined), true);
    await page.locator('[data-expansion-work]').tap();
    await page.locator('.nrl-tutorial-skip').tap();
    await toGrounds(page);
    await page.locator(PICK).waitFor();
    const larger = await page.evaluate(() => {
      const root = document.documentElement;
      const normal = parseFloat(getComputedStyle(root).fontSize);
      root.setAttribute('data-text-size', 'larger');
      root.style.setProperty('--nrl-text-scale', '1.3');
      return parseFloat(getComputedStyle(root).fontSize) / normal;
    });
    assert.ok(Math.abs(larger - 1.3) < 0.01, 'The Larger text setting must scale rem units');
    await page.locator(`${PICK} .nrl-screen-x`).waitFor();
    await checkPick(page, false);
    assert.deepEqual(await page.locator('.nrl-resource-slot:visible').evaluateAll(nodes => nodes.map(node => node.dataset.resource)), ['cash']);
    const reroll = page.locator(`${PICK} [data-card-reroll]`);
    assert.match(await reroll.textContent(), /Reroll \(\$1,500\)/);
    const money = await page.evaluate(() => window.__nrlState().money);
    await reroll.tap();
    assert.match(await reroll.textContent(), /Reroll \(\$3,000\)/);
    assert.equal(await page.evaluate(() => window.__nrlState().money), money - 1500);
    await page.screenshot({ animations: 'disabled', path: join(out, '667x375-pick.png') });

    await page.locator(`${PICK} .nrl-screen-x`).tap();
    await checkFatigueScreens(page, out);
    await openTrayPick(page);
    const offers = page.locator(`${PICK} [data-pick-offer]`);
    await offers.last().waitFor();
    assert.equal(await offers.count(), 3);
    const grant = await offers.nth(1).getAttribute('data-pick-offer');
    await offers.nth(1).tap();
    assert.equal(await page.locator(PICK).getAttribute('data-card-grant'), grant);

    for (const id of ['cashInjection', 'assistantCoach']) {
      assert.equal(await page.evaluate(id => window.__nrlShowCardWeek(id), id), null);
      await takeFromPick(page, id);
    }
    await page.locator(`${PICK} .nrl-screen-x`).tap();
    await toGrounds(page);
    const trayPick = page.locator(TRAY_PICK);
    assert.equal(await trayPick.locator('.nrl-tray-badge').textContent(), '1');
    await page.screenshot({ animations: 'disabled', path: join(out, '667x375-tray-larger.png') });
    await openHand(page);
    const hand = page.locator(`${HAND} [data-hand-select]`);
    await hand.first().waitFor();
    assert.equal(await hand.count(), 2);
    await page.screenshot({ animations: 'disabled', path: join(out, '667x375-hand-larger.png') });

    await page.setViewportSize({ width: 375, height: 667 });
    assert.ok(await hand.evaluateAll(nodes => {
      const [a, b] = nodes.map(node => node.getBoundingClientRect());
      return b.left > a.left && a.left >= 0 && b.right <= innerWidth;
    }));
    assert.ok(await page.locator('.nrl-rotate').isHidden());
    await page.screenshot({ animations: 'disabled', path: join(out, '375x667-hand-larger.png') });
    await page.locator(`${HAND} .nrl-screen-x`).tap();

    // Give the remaining pick a duplicate and a saved steal to check both card faces.
    const source = await page.evaluate(() => {
      const state = window.__nrlState();
      const club = state.league.clubs.find(c => c.id !== state.clubId);
      const offer = state.cardWeek.offers[0];
      offer.kind = 'match';
      offer.fromClubId = club.id;
      offer.cards = [
        { cardId: 'cashInjection', kind: 'cash' },
        { cardId: 'assistantCoach', kind: 'staff', name: state.cardWeek.hand[1].offered.name },
        { cardId: 'steal-play:block-play', kind: 'setPlay', playId: 'block-play', fromClubId: club.id },
      ];
      state.cardWeek.starterLeft = 0;
      state.cardWeek.owed = 1;
      return club.name;
    });
    const portraitCards = page.locator(PORTRAIT_CARDS);
    await portraitCards.waitFor();
    await portraitCards.focus();
    await page.keyboard.press('Enter');
    assert.equal(await portraitCards.isHidden(), true);
    await checkPick(page, true, 3);
    assert.equal(await page.locator(`${PICK} .nrl-cardpart-ribbon`).textContent(), `From ${source}`);
    const cash = page.locator(`${PICK} .nrl-cardpart-face`).first();
    assert.equal(await cash.locator('.nrl-cardpart-chip').textContent(), 'Upgrade → II');
    assert.match(await cash.textContent(), /\$22,500/);
    await page.screenshot({ animations: 'disabled', path: join(out, '375x667-pick.png') });
    assert.match(await reroll.textContent(), /Reroll \(\$3,000\)/);
    await reroll.tap();
    assert.match(await reroll.textContent(), /Reroll \(\$4,500\)/);
    assert.equal(await page.locator(`${PICK} .nrl-cardpart-ribbon`).count(), 0);
    await page.locator(`${PICK} .nrl-screen-x`).focus();
    await page.keyboard.press('Enter');
    assert.equal(await portraitCards.evaluate(node => node === document.activeElement), true,
      'dismissing the portrait pick returns focus to Cards');

    // Use known faces to exercise both keeps and a reload on an iPhone-width screen.
    await page.evaluate(() => {
      const state = window.__nrlState();
      const cw = state.cardWeek;
      const player = state.squad[0];
      cw.weeklyFatigue[player.id] = 50;
      cw.offers[0].cards = [
        { cardId: 'cashInjection', kind: 'cash' },
        { cardId: 'assistantCoach', kind: 'staff', name: cw.hand[1].offered.name },
        { cardId: `rare-signing:${player.position}`, kind: 'player', player, salary: player.deal.salary },
        { cardId: 'fatigueWipe', kind: 'recovery' },
        { cardId: 'finisher', kind: 'trait' },
      ];
    });
    await openTrayPick(page);
    for (const [size, scale] of [['normal', 1], ['large', 1.15], ['larger', 1.3]]) {
      await page.evaluate(value => document.documentElement.style.setProperty('--nrl-text-scale', String(value)), scale);
      for (const [width, height] of [[844, 390], [667, 375], [390, 844], [375, 667]]) {
        await page.setViewportSize({ width, height });
        await checkPick(page, width < height);
        if ((size === 'normal' && width !== 667 && width !== 375) || (size === 'larger' && width === 667)) {
          const card = page.locator(`${PICK} [data-card-id="cashInjection"]`);
          if (await card.getAttribute('aria-pressed') === 'false') await card.tap();
          await page.screenshot({ animations: 'disabled', path: join(out, `${width}x${height}-match-pick-${size}.png`) });
        }
      }
    }
    assert.equal(await page.locator(`${PICK} [data-card-keeps]`).getAttribute('data-card-keeps'), '2');
    await takeFromPick(page, 'cashInjection');
    const half = await page.locator(`${PICK} [data-card-id]`).evaluateAll(nodes => nodes.map(node => node.dataset.cardId));
    assert.equal(half.length, 4);
    assert.equal(await page.locator(`${PICK} [data-card-keeps]`).getAttribute('data-card-keeps'), '1');

    await page.setViewportSize({ width: 667, height: 375 });
    await page.reload();
    await page.locator('[data-nrl-continue-1]').tap();
    await page.waitForFunction(() => !!window.__nrlState?.()?.cardWeek);
    await openHand(page);
    assert.equal(await hand.count(), 2);
    assert.equal(await page.locator(PICK).count(), 0);
    await page.locator(`${HAND} .nrl-screen-x`).tap();
    await openTrayPick(page);
    assert.equal(await page.locator(`${PICK} [data-card-keeps]`).getAttribute('data-card-keeps'), '1');
    assert.deepEqual(await page.locator(`${PICK} [data-card-id]`).evaluateAll(nodes => nodes.map(node => node.dataset.cardId)), half);
    await takeFromPick(page, 'assistantCoach');
    await page.locator(PICK).waitFor({ state: 'detached' });

    await page.evaluate(() => {
      const root = document.documentElement;
      root.setAttribute('data-text-size', 'larger');
      root.style.setProperty('--nrl-text-scale', '1.3');
      const state = window.__nrlState();
      state.cardWeek.owed = 1;
      state.cardWeek.offers = [{
        kind: 'decree', season: state.season, week: state.week, grant: ++state.cardWeek.grants, keptCardIds: [],
        cards: ['width', 'fortress', 'throughTheMiddle'].map(cardId => ({ cardId, kind: 'decree' })),
      }];
      state.cardWeek.strikes = { season: state.season, count: 1, lossRun: 0, log: [
        { week: state.week, reason: 'margin', margin: 26, absorbed: true },
      ] };
    });
    await openInPlay(page);
    assert.match(await page.locator(`${IN_PLAY} [data-card-strikes]`).textContent(), /1 strike.*lost by 26.*Strike absorbed.*Board patience/);
    await openTrayPick(page);
    const decree = page.locator(PICK);
    assert.match(await decree.locator('h2').textContent(), /Decree pick/);
    assert.equal(await decree.locator('[data-card-reroll]').isDisabled(), true);
    await checkPick(page, false, 3, true);
    await page.screenshot({ animations: 'disabled', path: join(out, '667x375-decree.png') });
    await page.setViewportSize({ width: 375, height: 667 });
    await checkPick(page, true, 3, true);
    await page.screenshot({ animations: 'disabled', path: join(out, '375x667-decree.png') });
    await decree.locator('[data-card-id="fortress"]').tap();
  await page.locator(PICK).getByRole('button', { name: 'Adopt Fortress' }).tap();
    // The tray opens In play, so open it landscape, then turn the phone to check it upright (#690).
    await page.setViewportSize({ width: 667, height: 375 });
    await openInPlay(page);
    await page.setViewportSize({ width: 375, height: 667 });
    const activeDecree = page.locator(`${IN_PLAY} [data-cards-active] .nrl-cardpart-face`);
    assert.equal(await activeDecree.getAttribute('aria-label'), 'Decree, Gold, Fortress');
    assert.match(await activeDecree.locator('.nrl-cardpart-promise').textContent(), /Rest of season/);
    await page.screenshot({ animations: 'disabled', path: join(out, '375x667-in-play-larger.png') });
    await page.locator('.nrl-in-play-screen .nrl-screen-x').tap();
    await page.setViewportSize({ width: 667, height: 375 });
    const playerId = await page.evaluate(() => {
      const state = window.__nrlState();
      const id = state.lineup.starters[0];
      const cw = state.cardWeek;
      cw.weeklyFatigue[id] = 81;
      cw.owed = 2;
      // These offers are already acknowledged so this journey reopens them through the tray.
      cw.offers = Array.from({ length: 2 }, () => ({
        kind: 'match', season: state.season, week: state.week, grant: ++cw.grants, keptCardIds: [], seen: true,
        cards: ['iceBaths', 'fatigueWipe'].map(cardId => ({ cardId, kind: 'recovery' })),
      }));
      return id;
    });
    await openTrayPick(page);
    for (const id of ['iceBaths', 'fatigueWipe']) await takeFromPick(page, id);
    await page.locator(PICK).waitFor({ state: 'detached' });
    await openTrayPick(page);
    const recovery = page.locator(`${PICK} .nrl-card-face`).filter({ hasText: 'Fatigue wipe' });
    assert.match(await recovery.textContent(), /You can hold 2 recovery cards\. Play one first\./);
    await recovery.locator('.nrl-cardpart-face').tap();
    assert.equal(await page.locator(PICK).getByRole('button', { name: 'Take Fatigue wipe' }).isDisabled(), true);
    const use = page.locator(PICK).getByRole('button', { name: 'Play Fatigue wipe now' });
    assert.equal(await use.isEnabled(), true);
    await use.tap();
    const receiver = page.locator(`${PICK} [data-card-target="${playerId}"]`);
    assert.match(await receiver.textContent(), /Fatigue 81 → 0/);
    for (const [width, height] of [[667, 375], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await receiver.scrollIntoViewIfNeeded();
      const box = await receiver.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
      await page.screenshot({ animations: 'disabled', path: join(out, `${width}x${height}-recovery-target.png`) });
    }
    await receiver.tap();
    await page.locator('[data-card-confirm]').tap();
    assert.equal(await page.evaluate(id => window.__nrlState().cardWeek.weeklyFatigue[id] ?? 0, playerId), 0);
    assert.equal(await page.evaluate(() => window.__nrlState().cardWeek.hand.filter(c => c.offered.kind === 'recovery').length), 2);
    await page.locator(`${PICK} .nrl-screen-x`).tap();
    await openNav(page, 'lineup');
    const freshStarter = page.locator(`[data-player-open="${playerId}"]`);
    assert.match(await freshStarter.getAttribute('aria-label'), /fatigue 0.*Starts at 100% energy/i);
    log('ok recovery hand limit, targeted play and refreshed Lineup at iPhone widths');
    await checkCapBoost(page);
    await checkTrainingCard(page);
    await checkBoosterCard(page, out);
    await checkStaffSupplyPick(page, out, playerId);
    await checkBlueprint(page, out);
    await openNav(page, 'help');
    await page.locator('[data-guide-tab="week"]').tap();
    const guide = page.locator('[data-guide-page="week"] p').filter({ hasText: 'Common, Rare or Gold' });
    for (const [width, height] of [[667, 375], [375, 667]]) {
      await page.setViewportSize({ width, height });
      await guide.scrollIntoViewIfNeeded();
      assert.ok(await guide.evaluate(node => {
        const box = node.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
      }), 'The Card week guide text fits within the phone viewport');
    }
    await checkSponsorDeal(page, out);
    const signingName = await page.evaluate(() => {
      const state = window.__nrlState();
      const cardId = 'rare-signing:five-eighth';
      const player = { ...state.squad[0], id: 'rare-signing-preview', position: 'five-eighth' };
      player.stats = Object.fromEntries(Object.keys(player.stats).map(stat => [stat, 60]));
      state.cardWeek.hand = [{
        cardId, level: 1, gotSeason: state.season, gotWeek: state.week,
        offered: { cardId, kind: 'player', player, salary: player.deal.salary },
      }];
      return player.name;
    });
    await openHand(page);
    const signing = page.locator(`${HAND} [data-hand-card="rare-signing:five-eighth"]`);
    const title = signing.locator('.nrl-cardpart-title');
    for (const [width, height] of [[667, 375], [375, 667]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await title.textContent(), signingName);
      const player = signing.locator('.nrl-cardpart-face');
      assert.equal(await player.getAttribute('data-tier'), 'rare');
      assert.match(await player.getAttribute('aria-label'), /Five-Eighth off the market/);
      await title.scrollIntoViewIfNeeded();
      const titleBounds = await title.evaluate(node => {
        const box = node.getBoundingClientRect();
        const scroll = node.closest('.nrl-pick-scroll').getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return { left: box.left, right: box.right, clipLeft: scroll.left, clipRight: scroll.right,
          width: node.clientWidth, scrollWidth: node.scrollWidth, hit: node.contains(hit) };
      });
      assert.ok(titleBounds.hit && titleBounds.left >= titleBounds.clipLeft - 1
        && titleBounds.right <= titleBounds.clipRight + 1 && titleBounds.scrollWidth <= titleBounds.width + 1,
      `${width}×${height} rare signing title fits in the open hand: ${JSON.stringify(titleBounds)}`);
      await page.screenshot({ animations: 'disabled', path: join(out, `${width}x${height}-rare-signing.png`) });
    }
    log('ok rare signing title and tier in the open hand at both phone sizes at Larger text');
    await page.locator(`${HAND} .nrl-screen-x`).tap();
    await checkPlayerCombination(page);
    assert.deepEqual(errors, []);
    log('ok card week 667×375 and 375×667 at Larger text');
    return 0;
  } catch (err) {
    await page.screenshot({ animations: 'disabled', path: join(out, 'failure.png') }).catch(() => {});
    log(`FAIL card week — ${err.message}`);
    return 1;
  } finally {
    await ctx.close();
  }
}
