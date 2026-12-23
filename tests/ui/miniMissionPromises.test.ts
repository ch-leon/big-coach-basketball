// The line a player says at renewal about a three-game promise (#1777).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { openContractsScreen } from '../../src/ui/screens/contracts';
import { openPlayerPage } from '../../src/ui/screens/player';
import { playSlot } from '../helpers/clubLoopCareer';
import { accept, cash, draw, ezra, reload, start } from '../helpers/miniMissionDiscovery';
import { installCupTestHooks } from '../helpers/openCupCareer';
import { StubNode, stubDocument } from './stubDom';

installCupTestHooks();
beforeEach(() => {
  setCareerNamespace(null);
  stubDocument();
  vi.stubGlobal('Element',StubNode);
  vi.stubGlobal('HTMLElement',StubNode);
  vi.stubGlobal('requestAnimationFrame',() => 1);
  vi.stubGlobal('cancelAnimationFrame',() => {});
});
afterEach(() => { closeModal(); closeScreen(); });

const endsIn = (endSeason: number) => setState({squad:getState().squad.map(p => p.id === ezra().id
  ? {...p,deal:{salary:1000,startSeason:1,endSeason}} : p)});

/** What his Deal tab and his Contracts row say. */
function lines() {
  const page = openPlayerPage(ezra(),{kind:'squad'}) as unknown as StubNode;
  page.querySelector('[data-player-tab="deal"]')!.click();
  const deal = page.querySelector('.nrl-player-promise-long')?.words().trim();
  closeModal();
  const sheet = openContractsScreen() as unknown as StubNode;
  const row = sheet.querySelector('[data-contract-promise]')?.words().trim();
  closeScreen();
  return {deal,row};
}

it.each([
  ['kept',ezra,/^“You gave me the three games you promised\..*Season 1 · Week 12$/,'You kept your word'],
  ['broken',cash,/^“You promised me three games in my spot\. Didn't happen\.”.*Season 1 · Week 11$/,'You broke your word'],
] as const)('shows a %s promise only while his renewal is open', async (_, starter, deal, row) => {
  await draw();
  endsIn(1);
  expect(lines()).toEqual({});
  accept();
  start(starter().id);
  while (getState().miniMissions.active) playSlot();
  reload();
  expect(lines()).toEqual({deal:expect.stringMatching(deal),row});
  endsIn(2);
  expect(lines()).toEqual({});
});

it('never calls a run cut short by injury a broken promise', async () => {
  await draw();
  endsIn(1);
  accept();
  setState({squad:getState().squad.map(p => p.id === ezra().id ? {...p,injuredWeeks:40} : p)});
  while (getState().miniMissions.active) playSlot();
  const said = lines();
  expect(said).toEqual({deal:expect.stringMatching(/^“Those three games you promised got cut short\./),row:'Three games, cut short'});
});
