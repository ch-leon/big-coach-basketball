import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { advanceUntil } from '../../src/core/advance';
import { bus } from '../../src/core/events';
import { pendingLeagueSaveProblem } from '../../src/core/save';
import { slotKey } from '../../src/core/storageKeys';
import { advanceWeek, weekHeld } from '../../src/core/time';
import { getState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { effectiveRating, LINEUP_SLOTS } from '../../src/systems/lineup';
import { discoveryUpgrade } from '../../src/systems/potential';
import { advanceUntilAsked, askBeforeAdvance, decisionViews, openDecisions } from '../../src/ui/decisions';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { miniMissionTime } from '../../src/ui/miniMission';
import { miniMissionWeekUpdate } from '../../src/ui/miniMissionReceipt';
import { openMiniMissionDetail } from '../../src/ui/screens/miniMission';
import { playSlot } from '../helpers/clubLoopCareer';
import { accept, active, cash, draw, event, ezra, reload, start } from '../helpers/miniMissionDiscovery';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { StubNode, stubDocument } from './stubDom';

installCupTestHooks();
const q = (sel: string) => (document.body as unknown as StubNode).querySelector(sel);
beforeEach(() => {
  setCareerNamespace(null);
  stubDocument();
  vi.stubGlobal('Element',StubNode);
  vi.stubGlobal('HTMLElement',StubNode);
  vi.stubGlobal('requestAnimationFrame',() => 1);
  vi.stubGlobal('cancelAnimationFrame',() => {});
});
afterEach(() => { closeModal(); closeScreen(); });

it('explains the grievance, previews the real cost and clue, and reveals the three changes only on completion', async () => {
  const s = await draw();
  const card = decisionViews(s).find(v => v.id === event)!;
  expect(card.text).toMatch(/Sonny Faleupolu.*bench/);
  expect(card.defaultLabel).toBe('Ask a senior to check in');
  openDecisions();
  q('[data-mini-offer]')!.click();
  await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
  const words = q('[data-mini-preview]')!.words();
  expect(words).toContain('Cash Bumpus 41');
  expect(words).toContain('Sonny Faleupolu 33');
  expect(words).toContain('permanent ability and potential');
  expect(words).not.toContain('32 → 50');
  q('[data-mini-confirm]')!.click();
  start(ezra().id);
  while (getState().week < 13) playSlot();
  const result = reload().miniMissions.results[0];
  openMiniMissionDetail(result.terms.runKey);
  const bars = q('[data-mini-discovery]')!.words();
  for (const pair of ['32 → 50','52 → 72','29 → 41','54 → 66','40 → 46','61 → 69','33 → 42','3 → 4']) expect(bars).toContain(pair);
  expect(q('[data-mini-detail]')!.querySelectorAll('[data-mini-log]').filter(n => n.words().includes('Counted ✓')).every(n => /Week \d+ v /.test(n.words()))).toBe(true);
  q(`[data-mini-person="${ezra().id}"]`)!.click();
  expect(q('[data-mini-talent]')!.words()).toMatch(/Give me three games.*Week 12/);
  closeModal();
  closeScreen();
  reload();
  openMiniMissionDetail(result.terms.runKey);
  expect(q('[data-mini-reveal]')).toBeNull();
  expect(q('[data-mini-discovery]')!.words()).toEqual(bars);
});

it('shows the centre fit that the young forward had on the discovery date', async () => {
  await draw();
  accept();
  start(ezra().id);
  while (getState().week < 13) playSlot();
  const s = reload();
  const d = s.miniMissions.discoveries![0];
  const owner = s.miniMissions.results.find(r => r.terms.runKey === d.runKey)!;
  expect(d.before.position).toBe('PF');
  expect(ezra(s).age).toBeLessThanOrEqual(21);
  // Compare the same completed discovery in the prop slot on either side
  // of a role award. This is a display fixture, never written to storage.
  if (owner.terms.kind !== 'unhappyTalk') throw Error('Expected discovery');
  owner.reviewed = true;
  owner.terms.slot = d.slot = LINEUP_SLOTS.indexOf('C');
  const after = {...d.before,...discoveryUpgrade(d.before)!};
  for (const [season,week,earned] of [[1,8,true],[1,13,false],[2,8,false]] as const) {
    ezra(s).learnedCentre = {runKey:'C',season,week,rivalId:'rival-scorpions',teacher:owner.terms.people[1],before:d.before};
    openMiniMissionDetail(d.runKey);
    const role = earned ? {learnedCentre:ezra(s).learnedCentre!} : {};
    const rating = (player: typeof d.before) => effectiveRating({...player,...role},'C');
    expect.soft(q('[data-mini-discovery]')!.words()).toContain(`Centre ${rating(d.before)} → ${rating(after)}`);
    closeScreen();
  }
});

it('warns inline on single Play, asks on bulk and never reuses consent on an edited selection', async () => {
  await draw();
  accept();
  const single = vi.fn();
  askBeforeAdvance(1,single);
  expect(single).toHaveBeenCalledOnce();
  const bulk = vi.fn(async () => ({weeksPlayed:4,stop:{kind:'target' as const,text:'Done'}}));
  advanceUntilAsked({kind:'weeks',weeks:4},bulk);
  expect(q('[data-mini-warning]')!.words()).toMatch(/spare/i);
  expect(bulk).not.toHaveBeenCalled();
  const stale = q('[data-mini-continue]')!;
  start(ezra().id);
  stale.click();
  expect(bulk).not.toHaveBeenCalled();
  closeModal();
  playSlot();
  playSlot();
  start(cash().id);
  playSlot();
  const play = vi.fn();
  askBeforeAdvance(1,play);
  expect(q('[data-mini-warning]')!.words()).toMatch(/Sonny Faleupolu.*bench.*ends/i);
  q('[data-mini-fix]')!.click();
  await vi.waitFor(() => expect(q('[data-mini-edit]')).toBeTruthy());
  q(`[data-player="${ezra().id}"]`)!.click();
  expect(getState().lineup.starters[3]).toEqual(ezra().id);
  expect(play).not.toHaveBeenCalled();
});


it('combines decisions and expiring events with the risk without committing a reply or a purchase', async () => {
  await draw();
  const s = accept();
  const now = s.competitions!.calendar!.elapsedIntervals;
  setState({clubLoop:{...s.clubLoop,missions:{...s.clubLoop.missions,out:null,
    offers:[{missionId:'roundabout',offeredAt:now-2,lapsesAfter:now,why:'random'}]}},
    eventDeck:{...s.eventDeck,pending:[{id:'radioGaffe-s1w8',cardId:'radioGaffe',season:1,week:8,
      subjectId:cash().id,subjectName:cash().name,expiresAt:9}]}});
  const before = getState();
  const proceed = vi.fn();
  askBeforeAdvance(4,proceed);
  const review = q('[data-advance-ask]')!;
  expect(review.words()).toContain('Open the New Roundabout');
  expect(review.querySelector('[data-mini-warning]')!.words()).toMatch(/spare/i);
  expect(review.querySelector('[data-ask-answer]')).toBeTruthy();
  expect(review.querySelector('[data-review-events]')).toBeTruthy();
  expect(review.querySelector('[data-mini-fix]')).toBeTruthy();
  const go = review.querySelector('[data-mini-continue]')!;
  go.click();
  go.click();
  expect(getState()).toBe(before);
  expect(proceed).toHaveBeenCalledOnce();
  const [ack,risk] = proceed.mock.calls[0]!;
  expect([...ack]).toContain(`1:${s.clubId}:mission:roundabout:${now-2}`);
  expect(risk.source).toBe(before);
});

it('reports how many starts are still needed as each chance is used or paused', async () => {
  await draw();
  accept();
  start(ezra().id);
  playSlot();
  expect(miniMissionWeekUpdate(getState(),8)?.text).toMatch(/1\/3.*First start.*rest him once/i);
  playSlot();
  start(cash().id);
  playSlot();
  expect(miniMissionWeekUpdate(getState(),10)?.text).toMatch(/1\/3.*bench.*Sonny.*both/i);
  const s = getState();
  setState({squad:s.squad.map(p => p.id === ezra().id ? {...p,injuredWeeks:4}:p)});
  expect(active().blocked).toMatch(/injured/i);
  expect(miniMissionTime(active())).toMatch(/2 starts.*needed/);
});


async function unsavedBye() {
  await draw();
  accept();
  playSlot();
  const fail = vi.spyOn(localStorage,'setItem').mockImplementation((key,value) => {
    if (key === slotKey(1)) throw Error('quota');
    bytes.set(key,value);
  });
  playSlot();
  expect(getState().week).toBe(11);
  expect(pendingLeagueSaveProblem()).toBeTruthy();
  return fail;
}

it.each(['play','fix','bulk'] as const)('retries a failed bye save before the irreversible warning (%s)', async action => {
  const writes = await unsavedBye();
  writes.mockRestore();
  const settled = vi.fn();
  bus.on('league:fixtures-settled',settled);
  const play = vi.fn(() => playSlot());
  const run = vi.fn<Parameters<typeof advanceUntilAsked>[1]>((target,ack,risk) =>
    advanceUntil(target,async () => {},ack,undefined,risk));
  if (action === 'bulk') advanceUntilAsked({kind:'weeks',weeks:1},run);
  else askBeforeAdvance(1,play);
  expect(q('[data-mini-warning]')!.words()).toMatch(/bench.*ends/i);
  expect(pendingLeagueSaveProblem()).toBeNull();
  expect(settled).toHaveBeenCalledOnce();
  expect(JSON.parse(bytes.get(slotKey(1))!).week).toBe(11);
  if (action === 'fix') {
    q('[data-mini-fix]')!.click();
    await vi.waitFor(() => expect(q('[data-mini-edit]')).toBeTruthy());
    expect(getState().week).toBe(11);
    expect(play).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    return;
  }
  q('[data-mini-continue]')!.click();
  if (action === 'bulk') {
    expect(run).toHaveBeenCalledOnce();
    expect(await run.mock.results[0]!.value).toMatchObject({weeksPlayed:1});
  } else expect(play).toHaveBeenCalledOnce();
  expect(reload().miniMissions.results[0]).toMatchObject({phase:'ended',won:0,used:2});
});

it('keeps a persistent save failure visible and asks again after recovery without accepting a missed start', async () => {
  const writes = await unsavedBye();
  const before = bytes.get(slotKey(1));
  const play = vi.fn();
  askBeforeAdvance(1,play);
  expect(q('[data-mini-save-retry]')?.words()).toMatch(/could not be saved.*Retry save/i);
  q('[data-confirm="yes"]')!.click();
  expect(q('[data-mini-save-retry]')).toBeTruthy();
  expect(bytes.get(slotKey(1))).toBe(before);
  expect(play).not.toHaveBeenCalled();
  writes.mockRestore();
  q('[data-confirm="yes"]')!.click();
  expect(pendingLeagueSaveProblem()).toBeNull();
  expect(q('[data-mini-warning]')?.words()).toMatch(/bench.*ends/i);
  expect(play).not.toHaveBeenCalled();
});

it('does not release a match already in progress through either warning action', async () => {
  const writes = await unsavedBye();
  writes.mockRestore();
  const play = vi.fn();
  askBeforeAdvance(1,play);
  const go = q('[data-mini-continue]')!;
  const fix = q('[data-mini-fix]')!;
  advanceWeek();
  expect(weekHeld()).toBe(true);
  go.click();
  fix.click();
  expect(weekHeld()).toBe(true);
  expect(play).not.toHaveBeenCalled();
  expect(q('[data-mini-edit]')).toBeNull();
});


it.each(['other','youngster'] as const)('quotes the current selection after a pre-offer swap (%s)', async which => {
  const s = await draw();
  const other = s.squad.find(p => p.position === 'PF' && ![ezra(s).id,cash(s).id].includes(p.id))!;
  start(which === 'other' ? other.id : ezra().id);
  openDecisions();
  q('[data-mini-offer]')!.click();
  await vi.waitFor(() => expect(q('[data-mini-sacrifice]')).toBeTruthy());
  const cost = q('[data-mini-sacrifice]')!.words();
  if (which === 'other') {
    expect(cost).toContain(`${other.name} 38`);
    expect(cost).toContain('Sonny Faleupolu 33');
  } else expect(cost).toMatch(/Sonny Faleupolu.*already starting.*power forward/i);
  expect(cost).not.toContain('Cash Bumpus');
  expect(q('[data-mini-preview]')!.words()).toMatch(/Regular.*Cash Bumpus 41/i);
});
