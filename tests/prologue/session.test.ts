import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __setCommercial } from '../../src/commercial/flags';
import { __resetDemo, recordFirstRun, setDemoSlot, slotEntitlements } from '../../src/commercial/demo';
import { __resetEntitlementService, getEntitlementService } from '../../src/commercial/entitlements';
import { getSlotSummaries, loadSlot, setActiveSlot, writeSlot } from '../../src/core/save';
import { setCareerNamespace } from '../../src/core/storage/local';
import { PROLOGUE_KEY, slotKey } from '../../src/core/storageKeys';
import {
  acceptLicence, claimedClub, chooseDay, finishFinal, needsDemo, parkFinal, readPrologue, reserveClub,
  startPrologue, type Checkpoint, type Prologue,
} from '../../src/prologue/session';
import { startLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { showTitleFlow } from '../../src/ui/title';
import { stubLocalStorage, type MemStorage } from '../commercial/memStorage';
import { leagueSlotState } from '../helpers/leagueSlot';
import { StubNode, stubDocument } from '../ui/stubDom';

let storage: MemStorage;
beforeEach(() => {
  storage = stubLocalStorage();
  __setCommercial(true);
  setActiveSlot(1);
  setDemoSlot(1);
  stubDocument();
});
afterEach(async () => {
  await vi.dynamicImportSettled();
  __setCommercial(null);
  __resetDemo();
  __resetEntitlementService();
  setCareerNamespace(null);
  vi.unstubAllGlobals();
});

function saved(result: Checkpoint = readPrologue()): Prologue {
  if (!result.ok || !result.run) throw new Error(result.ok ? 'Missing checkpoint' : result.message);
  return result.run;
}
function saturday(run = saved(startPrologue(null, 'Sam', false))): Prologue {
  for (const choice of [1, 0, 1, 1, 0] as const) run = saved(chooseDay(run, choice));
  return run;
}
function licence(won = true): Prologue {
  return saved(acceptLicence(saved(finishFinal(saturday(), { scored: 16, conceded: won ? 12 : 18, won }))));
}
function title(): StubNode {
  const root = new StubNode('div');
  void showTitleFlow(root as unknown as HTMLElement);
  return root;
}

describe('Grand Final Week checkpoints (#1323)', () => {
  it('leaves normal builds and isolated playtests alone', () => {
    __setCommercial(false);
    expect(needsDemo()).toBe(false);
    expect(title().querySelector('[data-nrl-start]')).toBeTruthy();
    expect(startPrologue(null, '', false).ok).toBe(false);
    __setCommercial(true);
    setCareerNamespace('playtest-');
    expect(needsDemo()).toBe(false);
    expect(startPrologue(null, '', false).ok).toBe(false);
    expect(storage.map.has(PROLOGUE_KEY)).toBe(false);
  });

  it('offers a direct club to an owner and preserves an eligible existing career', async () => {
    await getEntitlementService().purchase('standard');
    expect(needsDemo()).toBe(false);
    expect(title().querySelector('[data-nrl-start]')).toBeTruthy();
    const old = await leagueSlotState('Old Boys');
    expect(writeSlot(1, old)).toBe(true);
    recordFirstRun(getSlotSummaries());
    expect(slotEntitlements(old).source).toBe('grandfathered');
    expect(title().querySelector('[data-nrl-continue-1]')).toBeTruthy();
    expect(readPrologue()).toEqual({ ok:true, run:null });
  });

  it('offers a fresh isolated replay again after answering Mick on replay', () => {
    const done = { ...saturday(), replay:true, result:{scored:8,conceded:4,won:true}, answered:true };
    storage.setItem(PROLOGUE_KEY,JSON.stringify(done));
    const root = title();
    expect(root.querySelector('[data-nrl-prologue-start]')!.textContent).toContain('Replay');
    root.querySelector('[data-nrl-prologue-start]')!.click();
    expect(saved()).toMatchObject({replay:true, choices:[]});
    expect(saved().id).not.toBe(done.id);
  });

  it('shows the first choice again after leaving, then resumes after the confirmed choice', async () => {
    const root = title();
    root.querySelector('[data-nrl-prologue-name]')!.value = '  Sam  ';
    root.querySelector('[data-nrl-prologue-start]')!.click();
    expect(saved().coachName).toBe('Sam');
    root.querySelector('[data-nrl-back]')!.click();
    expect(saved().choices).toEqual([]);
    const reload = title();
    reload.querySelector('[data-nrl-prologue-start]')!.click();
    await vi.dynamicImportSettled();
    reload.querySelector('[data-nrl-radio-1]')!.click();
    expect(saved().choices).toEqual([1]);
    expect(title().querySelector('[data-nrl-prologue-start]')!.textContent).toContain('Continue');
    expect(getSlotSummaries().every(s => s.status === 'empty')).toBe(true);
  });

  it('rejects a stale action, an impossible step and a failed or silently dropped write', () => {
    const first = saved(startPrologue(null, '', false));
    expect(acceptLicence(first).ok).toBe(false);
    expect(finishFinal(first, { scored: 6, conceded: 0, won: true }).ok).toBe(false);
    vi.mocked(storage.setItem).mockImplementationOnce(() => { throw new Error('storage full'); });
    expect(chooseDay(first, 0).ok).toBe(false);
    vi.mocked(storage.setItem).mockImplementationOnce(() => {});
    expect(chooseDay(first, 0).ok).toBe(false);
    expect(saved()).toEqual(first);
    const second = saved(chooseDay(first, 0));
    expect(chooseDay(first, 1).ok).toBe(false);
    expect(startPrologue(null, 'Other tab', false).ok).toBe(false);
    expect(saved()).toEqual(second);
  });

  it.each(['{', '{"version":2}', '{"version":1,"choices":[2]}'])('keeps unreadable bytes %s', raw => {
    storage.map.set(PROLOGUE_KEY, raw);
    expect(readPrologue().ok).toBe(false);
    expect(startPrologue(null, '', false).ok).toBe(false);
    expect(storage.getItem(PROLOGUE_KEY)).toBe(raw);
  });

  it('records the live tick, result and licence exactly once, including a level decider', () => {
    const ready = saturday();
    const record = { season:1, week:1, round:1, homeId:'rival-reapers', awayId:'away', seed:19, calls:[], tick:49 };
    expect(chooseDay(ready, 0).ok).toBe(false);
    const live = saved(parkFinal(ready, record));
    record.tick = 3;
    expect(parkFinal(live, record).ok).toBe(false);
    expect(saved().parked?.tick).toBe(49);
    const final = { scored: 12, conceded: 12, won: false };
    const done = saved(finishFinal(saved(), final));
    expect(done.parked).toBeUndefined();
    expect(finishFinal(done, final).ok).toBe(false);
    expect(parkFinal(done, record).ok).toBe(false);
    expect(acceptLicence(done).ok).toBe(true);
    expect(acceptLicence(done).ok).toBe(false);
    expect(saved()).toMatchObject({ accepted:true, result:final });
  });

  it.each([true, false])('installs a single Local club after the final, won=%s, and protects it during replay', async won => {
    const run = licence(won);
    recordFirstRun([{slot:1, status:'ok', clubName:'Old Boys'}]);
    const result = await startLeagueCareer({ clubName:'Old Boys', seed:101, coachName:run.coachName, prologue:run });
    if (!result.ok) throw new Error(result.message);
    expect(slotEntitlements(result.state).tier).toBe('demo');
    expect(result.state.prologue).toEqual({ runId: run.id, formerClubId:'rival-reapers', ending: won ? 'champion' : 'sacked' });
    expect(saved().destination).toBe(1);
    expect(claimedClub(saved(), getSlotSummaries())?.slot).toBe(1);
    expect(reserveClub(saved(), 2, getSlotSummaries()).ok).toBe(false);
    const original = storage.getItem(slotKey(1));
    const entitlements = getEntitlementService().snapshot();
    const root = title();
    root.querySelector('[data-nrl-prologue-entry]')!.click();
    root.querySelector('[data-nrl-prologue-start]')!.click();
    const replay = saved();
    expect(replay.id).not.toBe(run.id);
    expect(replay.replay).toBe(true);
    expect(acceptLicence(saved(finishFinal(saturday(replay), {scored:8, conceded:0, won:true}))).ok).toBe(false);
    expect(storage.getItem(slotKey(1))).toBe(original);
    expect(getEntitlementService().snapshot()).toEqual(entitlements);
    expect(loadSlot(1)).toMatchObject({ status:'ok', state:{ coachName:'Sam', prologue:result.state.prologue } });
  });

  it('keeps a retriable licence when the final career write fails verification', async () => {
    const run = licence();
    const write = vi.mocked(storage.setItem);
    const original = write.getMockImplementation()!;
    write.mockImplementation((k, v) => { if (k !== slotKey(1)) original(k, v); });
    const request = { clubName:'Try again', seed:12, prologue:run };
    expect((await startLeagueCareer(request)).ok).toBe(false);
    expect(saved().destination).toBe(1);
    expect(saved().accepted).toBe(true);
    expect(storage.getItem(slotKey(1))).toBeNull();
    write.mockImplementation(original);
    expect((await startLeagueCareer({...request, prologue:saved()})).ok).toBe(true);
    expect(claimedClub(saved(), getSlotSummaries())?.slot).toBe(1);
  });

  it('retries after an interrupted reservation and refuses a changed slot', async () => {
    const run = licence();
    expect(reserveClub(run, 1, getSlotSummaries()).ok).toBe(true);
    expect(writeSlot(1, await leagueSlotState('Other tab'))).toBe(true);
    const before = storage.getItem(slotKey(1));
    expect((await startLeagueCareer({ clubName:'New', seed:5, prologue:saved() })).ok).toBe(false);
    expect(storage.getItem(slotKey(1))).toBe(before);
    setActiveSlot(2);
    expect((await startLeagueCareer({ clubName:'New', seed:5, prologue:saved() })).ok).toBe(true);
    expect(saved().destination).toBe(2);
  });

  it('keeps the licence and all three originals on cancelling replacement', async () => {
    const run = licence();
    for (const slot of [1, 2, 3]) expect(writeSlot(slot, await leagueSlotState('Original ' + slot))).toBe(true);
    const slots = () => [1, 2, 3].map(s => storage.getItem(slotKey(s)));
    const before = slots();
    const root = title();
    root.querySelector('[data-nrl-prologue-entry]')!.click();
    root.querySelector('[data-nrl-prologue-start]')!.click();
    root.querySelector('[data-nrl-more-1]')!.click();
    root.querySelector('[data-nrl-new-1]')!.click();
    await vi.dynamicImportSettled();
    expect(root.querySelector('[data-nrl-coachname]')!.value).toBe('Sam');
    root.querySelector('[data-nrl-start]')!.click();
    root.querySelector('[data-nrl-start-cancel]')!.click();
    expect(saved()).toEqual(run);
    expect(slots()).toEqual(before);
  });
});
