import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { renamePlayersPatch } from '../../src/systems/rename';
import { openDecisions } from '../../src/ui/decisions';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { miniMissionWeekUpdate } from '../../src/ui/miniMissionReceipt';
import { openMiniMissionDetail } from '../../src/ui/screens/miniMission';
import { openPlayerPage } from '../../src/ui/screens/player';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { drawLesson, pupil, reload, teacher } from '../helpers/miniMissionMentoring';
import { installCupTestHooks } from '../helpers/openCupCareer';
import { StubNode, stubDocument } from './stubDom';

installCupTestHooks();
const body = () => document.body as unknown as StubNode;
const q = (selector: string) => body().querySelector(selector);
const tap = (selector: string) => {
  const node = q(selector);
  expect(node,selector).toBeTruthy();
  node!.click();
};
beforeEach(() => {
  setCareerNamespace(null);
  stubDocument();
  vi.stubGlobal('Element',StubNode);
  vi.stubGlobal('HTMLElement',StubNode);
  vi.stubGlobal('requestAnimationFrame',() => 1);
  vi.stubGlobal('cancelAnimationFrame',() => {});
});
afterEach(() => { closeModal(); closeScreen(); });

it('shows the real pupil cost, progress and signed trait on each surface', async () => {
  await drawLesson();
  openDecisions();
  tap('[data-mini-offer]');
  await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
  expect(q('[data-mini-lesson-xp]')?.textContent).toMatch(/15 XP.*30 XP.*level 2/i);
  expect(q('[data-mini-preview]')?.textContent).toMatch(/20 base XP.*5 morale/);
  expect(q('[data-mini-preview]')?.textContent).toContain('Playmaker I');
  tap('[data-mini-confirm]');
  const s = reload();
  expect(s.miniMissions.active?.terms.people[1]?.id).toBe(pupil().id);
  playSlot();
  const one = reload();
  expect(miniMissionWeekUpdate(one,1)?.text).toContain('1/2 sessions · 15 XP forgone');
  openMiniMissionDetail(one.miniMissions.active!.terms.runKey);
  expect(q('[data-mini-detail]')?.textContent).toContain('1/2 sessions · 15 XP forgone');
  closeScreen();
  setState(renamePlayersPatch(one,new Map([[teacher().id,'Alex Coach']]))!);
  playSlot();
  const saved = reload();
  expect(miniMissionWeekUpdate(saved,2)?.text).toContain('Playmaker I from Brayden Fastbrook');
  openPlayerPage(pupil(),{kind:'squad'});
  tap('[data-player-tab="traits"]');
  expect(q('[data-taught-by]')?.textContent).toContain('Playmaker I · Taught by Brayden Fastbrook');
  expect(q('[data-player-panel="traits"]')?.childNodes[0]).toBe(q('[data-taught-by]'));
  tap('[data-player-tab="record"]');
  expect(q('[data-lesson-history]')?.textContent).toContain('Brayden Fastbrook');
  expect(q('[data-lesson-history]')?.textContent).not.toContain('First use');
});

it('changes the named subject before reviewing a different mentor’s offer', async () => {
  await leagueCareer(243);
  const s = getState();
  setState({eventDeck:{...s.eventDeck,rng:7},miniMissions:{...s.miniMissions,eligibleDrawsPassed:2}});
  playSlot();
  const other = reload().miniMissions.invitation!.otherMentors![0].people[0];
  openDecisions();
  expect(q('.nrl-event-story')!.textContent.indexOf('Switch mentor')).toBeLessThan(q('.nrl-event-story')!.textContent.indexOf('can take'));
  tap(`[data-mini-mentor="${other.id}"]`);
  await vi.waitFor(() => expect(q('.nrl-event-text')?.textContent).toContain(other.name));
  tap('[data-mini-offer]');
  await vi.waitFor(() => expect(q('[data-mini-preview]')?.textContent).toContain(other.name));
  expect(q('[data-mini-preview]')?.textContent).toMatch(/Back.*change mentor/);
  tap('[data-mini-confirm]');
  expect(reload().miniMissions.active?.terms.people[0]).toEqual(other);
});
