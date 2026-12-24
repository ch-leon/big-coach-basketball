import { BASE, openNav, skipFromPill } from '../common.mjs';

const assert = (ok, message) => { if (!ok) throw new Error(message); };

export async function checkCareerScore(page, source, shot, quit) {
  source.settings.tutorialDone = true;
  source.settings.weekSummary = false;
  source.settings.textSize = quit ? 'large' : 'normal';
  await page.addInitScript(raw => {
    const key = 'hoops-sim-save-slot-1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, raw);
  }, JSON.stringify(source));
  await page.goto(BASE);
  const resume = async () => {
    await page.locator('[data-nrl-continue-1]').tap();
    await page.waitForFunction(() => !!window.__nrlState?.()?.competitions?.leagueCareer);
    await page.locator('[data-expansion-work]').tap({ timeout: 1500 }).catch(() => {});
  };
  await resume();
  await openNav(page, 'club');
  await page.locator('[data-hud="advance"]').tap();
  await page.waitForFunction(() => document.querySelector('[data-ask-proceed], .nrl-mo-controls'));
  const proceed = page.locator('[data-ask-proceed]');
  if (await proceed.isVisible()) await proceed.tap();
  await page.locator('.nrl-mo-controls').waitFor({ timeout: 60000 });
  // Control only Game 2's sporting outcome. The player is away in Week 3.
  await page.evaluate(() => {
    const playback = window.__nrlGame.scene.getScene('Match').playback;
    const skip = playback.opts.skipElsewhere;
    playback.opts.skipElsewhere = async input => ({ ...await skip(input), homeScore: 0, awayScore: 24 });
  });
  await skipFromPill(page);
  await page.locator('.nrl-mo-ft [data-back-to-club]').tap({ timeout: 120000 });
  const result = page.locator('[data-career-result]');
  await result.waitFor();
  const text = await result.innerText();
  assert(['Career score 11,300', 'Won 2–0 against', 'Season 4, Week 3', 'Sweep +50', 'Honours +150', 'Normal +100'].every(part => text.includes(part)), text);
  // Measure settled: mid pop-in the scaled modal reports its 44px buttons as about 43.6px.
  await result.evaluate(card => {
    const running = [];
    for (let node = card.querySelector('button'); node; node = node.parentElement)
      for (const a of node.getAnimations()) if (a.effect?.getComputedTiming().endTime !== Infinity) running.push(a.finished.catch(() => {}));
    return Promise.all(running);
  });
  assert(await result.locator('button').evaluateAll(buttons => buttons.length === 2 && buttons.every(button => {
    const r = button.getBoundingClientRect();
    return r.height >= 44 && r.width >= 44 && button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  })), 'Career actions clipped or undersized');
  await shot('score');
  await result.getByRole('button', { name: quit ? 'Back to title' : 'Keep playing' }).tap();
  if (!quit) {
    await result.waitFor({ state: 'detached' });
    assert(await page.evaluate(() => window.__nrlState().week === 4), 'Keep playing missed Week 4');
    await page.reload();
  }
  const slot = page.locator('[data-nrl-slot-1]');
  assert((await slot.innerText()).includes('Score 11,300'), 'Slot lost its score');
  await resume();
  assert(!(await result.count()), 'Reload repeated the celebration');
  await openNav(page, 'history');
  await page.getByRole('button', { name: 'Trophies', exact: true }).tap();
  assert((await page.locator('[data-champions-series-banner="4"]').innerText()).includes('Career score 11,300'),
    'History lost its score');
}
