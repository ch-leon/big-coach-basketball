import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { decisionViews, openDecisions } from '../../src/ui/decisions';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { miniMissionHome } from '../../src/ui/miniMission';
import { miniMissionWeekLine, miniMissionWeekUpdate } from '../../src/ui/miniMissionReceipt';
import { openDrillsScreen } from '../../src/ui/screens/drills';
import { openMiniMissionDetail } from '../../src/ui/screens/miniMission';
import { openPlayerPage } from '../../src/ui/screens/player';
import { initWeekSummary, type WeekStart } from '../../src/ui/weekSummary';
import { captureMiniMissionPreview, confirmMiniMission } from '../../src/systems/miniMissionCommit';
import { playSlot } from '../helpers/clubLoopCareer';
import { acceptConditioning, active, bench, drawConditioning, game, start, dane } from '../helpers/miniMissionConditioning';
import { limitMissionDraws } from '../helpers/miniMissionDraw';
import { finisherSquad, reload } from '../helpers/miniMissionMentoring';
import { installCupTestHooks } from '../helpers/openCupCareer';
import { StubNode, stubDocument } from './stubDom';

installCupTestHooks();
const q = (sel: string) => (document.body as unknown as StubNode).querySelector(sel);
const tap = (sel: string) => q(sel)!.click();
beforeEach(() => {
  setCareerNamespace(null);
  stubDocument();
  vi.stubGlobal('Element',StubNode);
  vi.stubGlobal('HTMLElement',StubNode);
  vi.stubGlobal('requestAnimationFrame',() => 1);
  vi.stubGlobal('matchMedia',() => ({matches:false}));
  vi.stubGlobal('cancelAnimationFrame',() => {});
});
afterEach(() => { closeModal(); closeScreen(); });

it('compares both paid paths, the actual cover and the gap to starting before charging', async () => {
  const s = await drawConditioning();
  const card = decisionViews(s).find(v => v.id === s.miniMissions.invitation!.terms.eventId)!;
  expect(card.defaultLabel).toBe('Save the cash');
  expect(card.choices.map(c => c.label)).toEqual(['Book the coach','Save the cash']);
  openDecisions();
  tap('[data-mini-offer]');
  await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
  const preview = q('[data-mini-preview]')!;
  expect(preview.words()).toMatch(/Book the coach.*Workhorse I.*15 → 18.*Workhorse II.*19.8.*\+6 Stamina/);
  expect(q('[data-mini-sacrifice]')?.words()).toContain(s.squad.find(p => p.id === s.lineup.bench[0])!.name);
  expect(q('[data-mini-conditioning-xp]')?.words()).toMatch(/36 XP.*72.*36 less/);
  expect(q('[data-mini-deadline]')?.words()).toMatch(/By Week 12/);
  expect(preview.querySelectorAll('[data-mini-date]')).toHaveLength(3);
  expect(q('[data-mini-confirm]')!.words()).toContain('$8,000');
  expect(getState().money).toBe(s.money);
  tap('[data-mini-confirm]');
  expect(reload().money).toBe(s.money-8000);
});

it('guides both swaps, shows the final bench warning and separates Stamina from actual training', async () => {
  await drawConditioning();
  acceptConditioning();
  const key = active().run.terms.runKey;
  const home = () => (miniMissionHome(active()) as unknown as StubNode).words();
  expect(home()).toMatch(/0\/2.*Dane.*starting/i);
  openMiniMissionDetail(key);
  expect(q('[data-mini-conditioning-xp]')?.words()).toContain('36 less');
  tap('[data-mini-swap]');
  tap(`[data-mini-bench="${dane().id}"]`);
  closeScreen();
  const first = game();
  expect(miniMissionWeekUpdate(first,8)?.text).toMatch(/1\/2.*bench/i);
  start();
  const missed = game();
  expect(miniMissionWeekUpdate(missed,10)?.text).toMatch(/1\/2.*started.*bench next game/i);
  openMiniMissionDetail(key);
  tap('[data-mini-swap]');
  tap(`[data-mini-bench="${dane().id}"]`);
  closeScreen();
  const completed = game();
  openMiniMissionDetail(key);
  expect(q('[data-mini-stamina]')?.words()).toMatch(/Stamina.*28 → 34.*47/);
  expect(q('[data-conditioning-training]')?.words()).toMatch(/Workhorse II.*×1.32.*19.8 XP/);
  closeScreen();
  playSlot();
  const trained = reload();
  expect(miniMissionWeekUpdate(trained,completed.week-1)?.text).toMatch(/Dane.*×1.32.*19.8 XP/);
  openPlayerPage(dane(),{kind:'squad'});
  tap('[data-player-tab="record"]');
  expect(q('[data-conditioning-history]')?.words()).toMatch(/Stamina 28 → 34/);
  expect(q('[data-conditioning-training]')?.words()).toMatch(/Week 13.*Workhorse II.*×1.32.*19.8 XP/);
});

it('includes the first training award in a club receipt covering the second bench game and training', async () => {
  await drawConditioning();
  acceptConditioning();
  bench();
  game();
  // The next League game follows the bye. Open the summary immediately before it.
  while (getState().week < active().dates[0].week) playSlot();
  const before = getState();
  const since = before.competitions!.calendar!.elapsedIntervals;
  setState({settings:{...before.settings,weekSummary:true}});
  const originalQuery = document.querySelector;
  const query = vi.spyOn(document,'querySelector').mockImplementation(selector =>
    selector.includes(',') ? null : originalQuery(selector));
  const onClubWeek = vi.fn<(week:WeekStart) => void>();
  const summary = initWeekSummary({onAdvance:vi.fn(),runwayWeeks:() => null,onClubWeek});
  try {
    playSlot();
    playSlot();
    const trained = getState();
    const update = miniMissionWeekUpdate(trained,since);
    expect(update?.text).toMatch(/2\/2 bench games.*Dane.*Stamina.*Week 12 training.*×1.32.*19.8 XP/);
    await vi.waitFor(() => expect(onClubWeek).toHaveBeenCalledTimes(1));
    expect(onClubWeek.mock.calls[0][0].miniMission).toEqual(update);
    expect(miniMissionWeekLine(update)).toHaveLength(1);
    expect(miniMissionWeekUpdate(trained,trained.competitions!.calendar!.elapsedIntervals)).toBeUndefined();
  } finally { summary.destroy(); query.mockRestore(); }
});

it('links a new lesson and the returning trainee’s first award separately, just for their shared week', async () => {
  await drawConditioning();
  acceptConditioning();
  bench();
  game();
  const end = game();
  const receipt = end.miniMissions.conditioning![0];
  // A one-week job delays Dane’s training until another player’s lesson.
  limitMissionDraws(end.week,['veteranMentor']);
  setState({squad:finisherSquad(end),eventDeck:{...end.eventDeck,rng:7,lastDrawn:0,pending:[],cooldowns:{}},
    miniMissions:{...end.miniMissions,eligibleDrawsPassed:2},
    clubLoop:{...end.clubLoop,missions:{...end.clubLoop.missions,offers:[],out:{
      missionId:'roundabout',playerId:dane().id,playerName:dane().name,season:end.season,
      leftAt:end.competitions!.calendar!.elapsedIntervals,weeksToGo:1,ask:null,smartsPaid:0,
    }}}});
  playSlot();
  const offered = reload();
  expect(offered.miniMissions.conditioning![0].training).toBeUndefined();
  const terms = offered.miniMissions.invitation!.terms;
  expect(terms.kind).toBe('veteranMentor');
  const quote = captureMiniMissionPreview(terms.eventId);
  if (!quote.ok) throw Error(quote.message);
  expect(confirmMiniMission(quote.preview).ok).toBe(true);
  playSlot();
  const trained = reload();
  expect(trained.miniMissions.conditioning![0].training).toMatchObject({week:13,xp:19.8});
  const update = miniMissionWeekUpdate(trained,offered.competitions!.calendar!.elapsedIntervals);
  const links = miniMissionWeekLine(update);
  expect(links.map(link => link.textContent)).toEqual([
    expect.stringMatching(/1\/2 sessions.*gives up 15 XP for this lesson/),expect.stringMatching(/Dane.*Week 13 training.*×1.32.*19.8 XP/),
  ]);
  document.body.append(...links);
  for (const [i,key] of [terms.runKey,receipt.runKey].entries()) {
    links[i].click();
    await vi.waitFor(() => expect(q('[data-mini-detail]')?.getAttribute('data-mini-detail')).toBe(key));
    closeScreen();
  }
  playSlot();
  const later = miniMissionWeekLine(miniMissionWeekUpdate(reload(),trained.competitions!.calendar!.elapsedIntervals));
  expect(later).toHaveLength(1);
  expect(later[0].textContent).not.toContain('training');
});

it('asks before the first point and the fractional drill that reduce the remaining gain', async () => {
  await drawConditioning();
  const s = acceptConditioning();
  const id = dane().id;
  setState({squad:s.squad.map(p => p.id === id ? {...p,unspentPoints:2,stats:{...p.stats,stamina:40}} : p),
    clubLoop:{...s.clubLoop,electrolytes:50},facilities:[{id:'test-gym',defId:'teamGym',level:1,x:0,y:0}]});
  openPlayerPage(dane(),{kind:'squad'},{spend:true});
  tap('[data-spend-stat="stamina"]');
  expect(dane().stats.stamina).toBe(41);
  tap('[data-spend-stat="stamina"]');
  expect(q('[data-mini-spend-warning]')?.words()).toMatch(/Stamina.*\+6 → \+5/);
  tap('[data-mini-spend-cancel]');
  expect(dane().stats.stamina).toBe(41);
  tap('[data-spend-stat="stamina"]');
  tap('[data-mini-spend-confirm]');
  expect(active().reward).toContain('+5 Stamina');
  closeModal();
  openDrillsScreen(undefined,'stairwellOfRegret');
  tap(`[data-drill-player="${id}"]`);
  expect(q('[data-drills-status]')?.words()).toMatch(/Stamina.*\+5 → \+4\./);
  tap('[data-drills-run]');
  expect(q('.nrl-confirm-line')?.words()).toContain('+5 → +4.');
  tap('[data-confirm="no"]');
  expect(dane().stats.stamina).toBe(42);
  expect(getState().clubLoop.electrolytes).toBe(50);
  tap('[data-drills-run]');
  tap('[data-confirm="yes"]');
  expect(active().reward).toMatch(/\+4\.\d+ Stamina/);
  closeModal();
  closeScreen();
  bench();
  game();
  const end = game();
  expect(dane(end).stats.stamina).toBe(47);
  expect(end.miniMissions.results[0].reason).toMatch(/\+4\.\d+ Stamina/);
});
