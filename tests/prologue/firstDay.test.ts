import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { __setCommercial } from '../../src/commercial/flags';
import { __resetDemo, clubReady, demoBlocked } from '../../src/commercial/demo';
import { __resetEntitlementService, getEntitlementService } from '../../src/commercial/entitlements';
import { bus } from '../../src/core/events';
import { getState } from '../../src/core/state';
import { slotKey } from '../../src/core/storageKeys';
import { advanceUntil } from '../../src/core/advance';
import { advanceWeek, advanceWeeks, withFastForward } from '../../src/core/time';
import { STARTING_FACILITIES } from '../../src/data/facility';
import { commitFirstChoice, firstChoices } from '../../src/prologue/firstDay';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { prepareSigning } from '../../src/systems/freeagency';
import { validatePlotPlacement } from '../../src/world/placement';
import { finished, localClub, localStore, reopen } from './local';

let storage: ReturnType<typeof localStore>;
beforeEach(() => { storage = localStore(); });
afterEach(() => {
  __setCommercial(null);
  __resetDemo();
  __resetEntitlementService();
  vi.unstubAllGlobals();
});

it.each(['easy', 'normal', 'hard'] as const)('always has a legal second choice on %s', async difficulty => {
  for (const seed of [1, 16, 409, 65533, 0xbadbeef]) {
    const run = finished();
    const s = await prepareLeagueCareer({ seed, difficulty, prologue: run, clubName: 'Dogs' });
    s.prologue = { runId: run.id, ending: 'sacked', formerClubId: 'rival-reapers' };
    const { builds, signings } = firstChoices(s);
    expect(builds.length, `${seed} builds, cash ${s.money}`).toBeGreaterThan(0);
    expect(signings.length).toBeGreaterThan(0);
    for (const b of builds) {
      expect(validatePlotPlacement(s, b.id, b.x, b.y).ok).toBe(true);
      expect(signings.some(q => prepareSigning({ ...s, money: s.money - b.cost }, q.id).ok)).toBe(true);
    }
    for (const p of signings) {
      const deal = prepareSigning(s, p.id, true);
      expect(deal.ok && builds.some(b => validatePlotPlacement(deal.next, b.id, b.x, b.y).ok)).toBe(true);
    }
  }
}, 30000);

it.each([false, true])('uses ordinary funds, books both actions once and gates every path (champion=%s)', async won => {
  const start = await localClub(won);
  expect(start.pack).toBe('au');
  expect(start.squad.length).toBeGreaterThan(9);
  expect(start.facilities).toHaveLength(0);
  expect(start.unlocks?.facilities).toEqual([...STARTING_FACILITIES]);
  expect(start.roguelite).toBeUndefined();
  expect(start.cardWeek).toBeUndefined();
  expect(start.prologue?.ending).toBe(won ? 'champion' : 'sacked');
  expect(start.competitions?.leagueCareer?.access).toHaveLength(1);
  expect(demoBlocked()).toBe(true);
  const first = won ? firstChoices(start).builds.slice(-1)[0]! : firstChoices(start).signings.slice(-1)[0]!;
  expect(commitFirstChoice(first)).toEqual({ ok: true });
  const half = reopen();
  expect(clubReady(half)).toBe(false);
  expect(commitFirstChoice(first).ok).toBe(false);
  expect(half.money).toBe(start.money - first.cost);
  const second = won ? firstChoices(half).signings[0]! : firstChoices(half).builds[0]!;
  expect(commitFirstChoice(second)).toEqual({ ok: true });
  expect(commitFirstChoice(second).ok).toBe(false);
  const club = reopen();
  expect(clubReady(club)).toBe(true);
  expect(club.money).toBe(start.money - first.cost - second.cost);
  expect(club.facilities).toHaveLength(1);
  expect(club.prologue?.firstFacility).toBe(club.facilities[0]!.id);
  expect(club.squad).toHaveLength(start.squad.length + 1);
  expect(club.squad.slice(-1)[0]?.id).toBe(club.prologue?.firstSigning);
  expect(club.freeAgents.some(p => p.id === club.prologue?.firstSigning)).toBe(false);
  expect(firstChoices(club)).toEqual({ builds: [], signings: [] });
  const done = vi.fn();
  const remove = bus.on('commercial:demoEnded', done);
  try {
    advanceWeek();
    advanceWeeks(4);
    withFastForward(advanceWeek);
    await advanceUntil({ kind: 'weeks', weeks: 3 }, async () => {});
    expect(done).toHaveBeenCalled();
    expect(getState()).toEqual(club);
  } finally { remove(); }
  await getEntitlementService().purchase('standard');
  expect(demoBlocked()).toBe(false);
  expect(reopen()).toEqual(club);
}, 25000);

it('a failed second write never publishes, double-spends or invites a sale', async () => {
  const start = await localClub();
  const build = firstChoices(start).builds[0]!;
  expect(commitFirstChoice(build).ok).toBe(true);
  const before = getState();
  const signing = firstChoices(before).signings[0]!;
  const signed = vi.fn();
  const remove = bus.on('player:signed', signed);
  const save = storage.setItem;
  try {
    storage.setItem = (key, raw) => { if (key !== slotKey(1)) save(key, raw); };
    expect(commitFirstChoice(signing).ok).toBe(false);
    expect(getState()).toBe(before);
    expect(signed).not.toHaveBeenCalled();
    expect(clubReady(reopen())).toBe(false);
    storage.setItem = save;
    expect(commitFirstChoice(signing).ok).toBe(true);
    expect(signed).toHaveBeenCalledTimes(1);
    expect(clubReady(reopen())).toBe(true);
  } finally { remove(); }
}, 25000);
