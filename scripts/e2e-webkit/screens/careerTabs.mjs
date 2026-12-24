// Two real pages in one storage partition. The owner stays at its saved
// league choice, so another tab has a stable career to open, copy or delete.
import assert from 'node:assert/strict';
import { BASE, confirmStartingLeague, setupStep, slotMenu } from '../common.mjs';

const choice = '[data-nrl-league-selection]';
const slotOne = '[data-nrl-continue-1]';
const readSlot = (page) => page.evaluate(() => [
  'hoops-sim-save-slot-1', 'hoops-live-match-1', 'hoops-sim-save-meta-1', 'hoops-sim-save-recovery-1',
].map(key => localStorage.getItem(key)));

async function newClub(owner, clubName) {
  await setupStep(owner, 1);
  await owner.fill('[data-nrl-clubname]', clubName);
  await setupStep(owner);
  await owner.locator('[data-nrl-start]').tap();
  await owner.locator(choice).waitFor();
}

async function openPair(page, report) {
  const owner = await page.context().newPage();
  owner.on('pageerror', error => report.errors.push(error.message));
  await owner.clock.setFixedTime(new Date(573 * 4294967296 + 7));
  await owner.goto(BASE);
  await newClub(owner, 'First Club');
  await page.bringToFront();
  await page.goto(BASE);
  await page.locator(slotOne).waitFor();
  return owner;
}

async function pickImport(page, raw) {
  const picker = page.waitForEvent('filechooser');
  await page.locator('[data-nrl-import]').tap();
  await (await picker).setFiles({ name: 'club.json', mimeType: 'application/json', buffer: Buffer.from(raw) });
}

// Hold the import between selecting an empty destination and acquiring its
// writer lock. The other page fills the destination and closes in that gap.
export async function checkPendingImport(page, report) {
  // Install before the page boots. WebKit may collect the temporary
  // navigator.locks wrapper when the picker opens.
  await page.addInitScript(() => {
    const request = LockManager.prototype.request;
    LockManager.prototype.request = async function (...args) {
      if (args[0].endsWith(':2')) {
        await new Promise(resolve => { window.grantImport = resolve; });
        // A page can close before the browser releases its lock. Queue a
        // no-op behind the owner so the real, non-queuing import below
        // exercises the changed destination. Busy slots are tested separately.
        await request.call(this, args[0], () => {});
      }
      return request.apply(this, args);
    };
  });
  const other = await openPair(page, report);
  const button = await page.locator('[data-nrl-import]').elementHandle();
  await pickImport(page, (await readSlot(page))[0]);
  await page.waitForFunction(() => !!window.grantImport);
  await other.bringToFront();
  await other.reload();
  await other.locator('[data-nrl-new-2]').tap();
  await newClub(other, 'Second Club');
  await other.close();
  await page.bringToFront();
  const read = () => page.evaluate(() => localStorage.getItem('hoops-sim-save-slot-2'));
  const second = await read();
  assert.equal(JSON.parse(second).clubName, 'Second Club');
  await page.evaluate(() => window.grantImport());
  await page.waitForFunction(button => !button.isConnected, button);
  assert.ok(await read() === second, 'Pending import overwrote the other career');
  await page.getByText(/slot changed/i).first().waitFor();
}

export async function checkCareerTabs(page, report, shot) {
  const owner = await openPair(page, report);
  const original = await readSlot(page);
  assert.equal(JSON.parse(original[0]).clubName, 'First Club');
  const expectBusy = async () => {
    const notice = page.locator('[data-nrl-slot-1] [role="alert"]');
    await notice.waitFor({ timeout: 4000 });
    assert.match(await notice.innerText(), /another tab|other tab/i);
    assert.match(await notice.innerText(), /try again|retry/i);
    assert.ok(await page.locator(slotOne).isVisible(), 'Busy career left the title');
    assert.equal(await page.locator(choice + ', .nrl-dock').count(), 0);
    assert.ok((await readSlot(page)).every((raw, i) => raw === original[i]), 'Busy slot changed');
  };

  await page.locator(slotOne).tap();
  await expectBusy();
  await shot('busy-slot');
  await page.reload();
  await slotMenu(page, 1);
  await page.locator('[data-nrl-new-1]').tap();
  await expectBusy();
  await page.reload();
  await slotMenu(page, 1);
  await page.locator('[data-nrl-delete-1]').tap();
  await page.locator('[data-nrl-delete-1][data-armed]').tap();
  await expectBusy();

  // Import into the first empty slot and actually play it while slot 1 is busy.
  await pickImport(page, original[0]);
  await page.locator('[data-nrl-continue-2]').tap();
  await page.locator(choice).waitFor();
  assert.ok(await owner.locator(choice).isVisible());
  assert.ok((await readSlot(page)).every((raw, i) => raw === original[i]), 'The other slot changed slot 1');

  await page.reload();
  await page.locator(slotOne).tap();
  await expectBusy();

  // The owner advances after the second tab last read the title. A retry must
  // load the latest checkpoint and its parked match, not the old league choice.
  await owner.bringToFront();
  await confirmStartingLeague(owner);
  await owner.locator('[data-expansion-work]').tap();
  await owner.locator('.nrl-dock').waitFor();
  const skip = owner.locator('.nrl-tutorial-skip');
  if (await skip.count()) await skip.first().tap();
  await owner.locator('[data-hud="advance"]').tap();
  await owner.waitForFunction(() => document.querySelector('[data-ask-proceed], .nrl-mo-controls'));
  const proceed = owner.locator('[data-ask-proceed]');
  if (await proceed.isVisible()) await proceed.tap();
  await owner.locator('.nrl-mo-controls').waitFor({ timeout: 60_000 });
  await owner.waitForFunction(() => document.querySelector('[data-restart-lane="middle"]')
    || window.__nrlGame.scene.getScene('Match').playback.tick >= 25);
  const middle = owner.locator('[data-restart-lane="middle"]');
  if (await middle.isVisible()) await middle.tap();
  await owner.waitForFunction(() => window.__nrlGame.scene.getScene('Match').playback.tick >= 25);
  const tick = await owner.evaluate(() => window.__nrlGame.scene.getScene('Match').playback.tick);
  // A real navigation dispatches a trusted pagehide even when the automated
  // browser would destroy a closed tab without sending a final event.
  await owner.goto('about:blank');
  await owner.close();
  await page.bringToFront();
  const held = JSON.parse((await readSlot(page))[1]);
  assert.ok(held.tick >= tick, `Navigation lost match progress (${tick} → ${held.tick})`);
  await page.locator(slotOne).tap();
  await page.locator('.nrl-mo-controls').waitFor({ timeout: 60_000 });
  assert.equal(await page.evaluate(() => window.__nrlState().clubName), 'First Club');
  const resumed = JSON.parse((await readSlot(page))[1]);
  for (const key of ['competitionId', 'fixtureId', 'homeId', 'awayId', 'seed']) {
    assert.notEqual(held[key], undefined);
    assert.equal(resumed[key], held[key], `Retry changed the parked match's ${key}`);
  }
  const progress = await page.evaluate(() => window.__nrlGame.scene.getScene('Match').playback.tick);
  assert.ok(progress >= held.tick, `Retry restarted the match (${held.tick} → ${progress})`);
  report.fixtureId = held.fixtureId;
  report.ticks = { beforeNavigation: tick, saved: held.tick, resumed: progress };
}
