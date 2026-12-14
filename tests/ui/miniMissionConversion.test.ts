import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { advanceUntil } from '../../src/core/advance';
import { bus } from '../../src/core/events';
import { getState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { plantPending } from '../../src/systems/events';
import { trainedSquad } from '../../src/systems/training';
import { resolveLineup } from '../../src/systems/lineup';
import { playerMatchSheet } from '../../src/systems/playerMatchSheet';
import * as reads from '../../src/ui/matchupRead';
import { openNextMatch } from '../../src/ui/screens/fixtures';
import { openRivalSquad } from '../../src/ui/screens/rivalSquad';
import { renewedAgreement } from '../../src/systems/cap';
import { advanceUntilAsked, askBeforeAdvance, decisionViews, openDecisions } from '../../src/ui/decisions';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { miniMissionHome } from '../../src/ui/miniMission';
import { miniMissionWeekUpdate } from '../../src/ui/miniMissionReceipt';
import { openDrillsScreen } from '../../src/ui/screens/drills';
import { openLineupScreen } from '../../src/ui/screens/lineup';
import { openMiniMissionDetail } from '../../src/ui/screens/miniMission';
import { openPlayerPage } from '../../src/ui/screens/player';
import { playSlot } from '../helpers/clubLoopCareer';
import { accept, active, draw, event, focusStrength, game, hunter, hunterId, mickId, nextGame, opening, reload, start } from '../helpers/miniMissionConversion';
import { installCupTestHooks } from '../helpers/openCupCareer';
import { StubNode, stubDocument } from './stubDom';

installCupTestHooks();
const q = (sel: string) => (document.body as unknown as StubNode).querySelector(sel);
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

it('shows both ordinary replies, the real fee, deal, displaced players, cap and all opponents', async () => {
  const initial = await opening();
  const recruit = initial.league.clubs.flatMap(c => c.squad ?? []).find(p => p.id === hunterId())!;
  recruit.deal = renewedAgreement(recruit.deal,initial.season,15900);
  playSlot();
  const s = reload();
  const card = decisionViews(s).find(v => v.id === event)!;
  expect(card.defaultLabel).toBe('Leave him there');
  expect(card.choices).toHaveLength(2);
  openDecisions();
  q('[data-mini-offer]')!.click();
  await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
  const panel = q('[data-mini-preview]')!;
  const displaced = s.squad.find(p => p.id === s.lineup.starters[8])!;
  const words = panel.words();
  for (const label of ['Hunter Vaitohi','Prop 38','92%','Mick Barrow 42',displaced.name,'$15,200/season',
    '$15,900/season','Renewal','Cap','+4 Strength','+4 Stamina','38 → 44']) expect(words).toContain(label);
  expect(q('[data-mini-prop-gain]')?.words()).toMatch(/Hunter Vaitohi.*Prop 38 → 44.*Full fit.*\+4 Strength.*\+4 Stamina/);
  expect(q('[data-mini-teachers]')?.words()).toContain('Choose 1 of 2 starters');
  expect(panel.querySelectorAll('[data-mini-date]')).toHaveLength(4);
  expect(q('[data-mini-cap="1"]')!.words()).toMatch(/Cap S1.*\$[\d,]+ → \$[\d,]+ of \$[\d,]+/);
  expect(q('[data-mini-deadline]')!.words()).toContain('By Week 9');
  expect(q('[data-mini-confirm]')!.words()).toContain('$15,200');
  expect(q('[data-mini-option="0"]')!.attrs['aria-pressed']).toBe('true');
  const other = s.miniMissions.invitation!.alternatives![0].people[1]!;
  q('[data-mini-option="1"]')!.click();
  expect(q('[data-mini-option="1"]')!.attrs['aria-pressed']).toBe('true');
  q('[data-mini-confirm]')!.click();
  expect(reload().miniMissions.active!.terms.people[1]).toEqual(other);
  expect(hunter().deal).toEqual(recruit.deal);
});

it('shows the current step, both effective Swap ratings and a permanent player record', async () => {
  await draw();
  accept();
  const home = () => (miniMissionHome(active()) as unknown as StubNode).words();
  expect(home()).toMatch(/0\/1.*Mick/);
  start(hunterId(),'second-row');
  const learned = game();
  expect(miniMissionWeekUpdate(learned,1)?.text).toMatch(/learned beside Mick.*0\/2 at prop/i);
  expect(home()).toMatch(/0\/2.*Hunter/);
  openMiniMissionDetail(active().run.terms.runKey);
  q('[data-mini-swap]')!.click();
  const row = () => q(`[data-player="${hunterId()}"]`)!;
  expect(row().words()).toMatch(/38.*92%/);
  row().click();
  closeScreen();
  game();
  expect(miniMissionWeekUpdate(getState(),learned.week-1)?.text).toMatch(/1\/2 at prop/);
  const end = game();
  openMiniMissionDetail(end.miniMissions.results[0].terms.runKey);
  expect(q('[data-mini-next]')!.words()).toContain('38 → 44');
  q(`[data-mini-person="${hunterId()}"]`)!.click();
  expect(q('[data-learned-prop]')!.words()).toMatch(/Prop 44.*100%.*Mick Barrow/);
  const stats = q('[data-player-panel="stats"]')!.words();
  expect(stats).toMatch(/Learned position.*No gear/);
  closeModal();
  closeScreen();
  start(mickId(),'prop');
  openLineupScreen();
  q('[data-swap-start]')!.click();
  q('[data-spot="s7"]')!.click();
  expect(row().words()).toMatch(/44.*100%/);
  expect(q('.nrl-swap-list')!.querySelector('[data-player]')!.attrs['data-player']).toBe(hunterId());
});

it('warns before a point or a drill reduces a gain, then shows the revised amount', async () => {
  await draw();
  const s = accept();
  setState({squad:s.squad.map(p => p.id === hunterId() ? {...p,unspentPoints:1,
    stats:{...p.stats,strength:p.ceilings.strength!-4,stamina:p.ceilings.stamina!-4}} : p),
    clubLoop:{...s.clubLoop,electrolytes:50},facilities:[{id:'test-gym',defId:'teamGym',level:1,x:0,y:0}]});
  openPlayerPage(hunter(),{kind:'squad'},{spend:true});
  expect(q('[data-player-panel="stats"]')!.words()).toMatch(/Strength.*beside earned/);
  const page = Object.assign(q('[data-player-page]')!,{scrollTop:20,scrollHeight:300,clientHeight:100});
  const reveal = vi.spyOn(q('.nrl-player-foot')!,'scrollIntoView');
  q('[data-spend-stat="strength"]')!.click();
  expect(reveal).toHaveBeenCalledWith({block:'nearest'});
  page.scrollTop = 200;
  q('[data-mini-spend-cancel]')!.click();
  expect(page.scrollTop).toBe(20);
  expect(q('[data-mini-spend-confirm]')).toBeFalsy();
  expect(hunter().unspentPoints).toBe(1);
  q('[data-spend-stat="strength"]')!.click();
  expect(q('[data-mini-spend-warning]')?.words()).toMatch(/Strength.*\+4 → \+3/);
  expect(hunter().unspentPoints).toBe(1);
  q('[data-mini-spend-confirm]')!.click();
  expect(hunter().unspentPoints).toBe(0);
  expect(active().reward).toContain('+3 Strength');
  closeModal();
  openDrillsScreen(undefined,'stairwellOfRegret');
  q(`[data-drill-player="${hunterId()}"]`)!.click();
  expect(q('[data-drills-status]')!.words()).toMatch(/Stamina.*\+4 → \+3\./);
  const before = hunter().stats.stamina;
  q('[data-drills-run]')!.click();
  expect(hunter().stats.stamina).toBeGreaterThan(before);
  expect(active().reward).toMatch(/\+3\.\d+ Stamina/);
  closeModal();
  closeScreen();
  start(hunterId(),'second-row');
  game();
  start(hunterId(),'prop');
  game();
  const done = game();
  expect(hunter(done).stats.strength).toBe(hunter(done).ceilings.strength);
  expect(hunter(done).stats.stamina).toBe(hunter(done).ceilings.stamina);
  expect(done.miniMissions.results[0].reason).toMatch(/\+3 Strength.*\+3\.\d+ Stamina/);
});

it('records the first start against his previous club in the mission and player history', async () => {
  await draw();
  accept();
  start(hunterId(),'second-row');
  game();
  start(hunterId(),'prop');
  game();
  const key = game().miniMissions.results[0].terms.runKey;
  while (getState().week <= 14) playSlot();
  reload();
  openMiniMissionDetail(key);
  expect(q('[data-mini-old-club]')!.words()).toMatch(/First League start.*Brollys.*Week 14/);
  q(`[data-mini-person="${hunterId()}"]`)!.click();
  q('[data-player-tab="record"]')!.click();
  expect(q('[data-player-panel="record"]')!.words()).toMatch(/First League start.*Brollys.*Week 14/);
  expect(q('[data-player-prop-gain]')!.words()).toMatch(/Prop 38 → 44.*\+4 Strength.*\+4 Stamina/);
});

it('uses the kickoff roster in the fixture and rival squad comparisons', async () => {
  await draw();
  accept();
  start(hunterId(),'prop');
  const s = getState();
  const roster = playerMatchSheet(s,resolveLineup(s.lineup,s.squad),new Set()).roster!;
  const read = vi.spyOn(reads,'matchupRead');
  try {
    openNextMatch();
    expect.soft(read.mock.calls[0]?.[0]).toEqual(roster);
    read.mockClear();
    openRivalSquad(s.league.clubs.find(c => c.id === 'rival-brollys')!);
    expect(read.mock.calls[0]?.[0]).toEqual(roster);
  } finally { read.mockRestore(); }
});

it('offers Settings before automatic spending on a bye and approves only this week once', async () => {
  await draw();
  accept();
  const s = focusStrength();
  const play = vi.fn();
  const settings = vi.fn();
  const off = bus.on('ui:openScreen',settings);
  try {
    askBeforeAdvance(1,play);
    expect(q('[data-mini-warning="spend"]')?.words()).toMatch(/Strength.*\+4 → \+3.*Spend points myself/);
    expect(q('[data-mini-fix]')).toBeFalsy();
    q('[data-mini-settings]')!.click();
    expect(settings).toHaveBeenCalledWith({id:'settings'});
    expect(play).not.toHaveBeenCalled();
    expect(hunter().unspentPoints).toBe(1);
  } finally { off(); }

  const run = vi.fn<Parameters<typeof advanceUntilAsked>[1]>((target,ack,risk) =>
    advanceUntil(target,async () => {},ack,undefined,risk));
  advanceUntilAsked({kind:'weeks',weeks:1},run);
  const go = q('[data-mini-continue]')!;
  go.click();
  go.click();
  expect(run).toHaveBeenCalledOnce();
  expect(await run.mock.results[0]!.value).toMatchObject({weeksPlayed:1});
  expect(q('[data-mini-warning]')).toBeFalsy();
  expect(reload().week).toBe(s.week+1);
  expect(active().reward).toContain('+3 Strength');
});

it('combines the missed start and automatic spend in a single review with Fix line-up', async () => {
  await draw();
  accept();
  start(hunterId(),'second-row');
  game();
  game();
  nextGame();
  focusStrength(0,99);
  const play = vi.fn();
  askBeforeAdvance(1,play);
  const review = q('[data-advance-ask]')!;
  expect(review.querySelectorAll('[data-mini-warning]')).toHaveLength(1);
  const warning = q('[data-mini-warning="ends"]')!.words();
  expect(warning.match(/Hunter Vaitohi/g)).toHaveLength(1);
  expect(warning).toMatch(/Hunter Vaitohi.*second-row.*ends.*He stays signed.*full fit.*stat gains/);
  expect(warning).toMatch(/Auto-spend.*Strength bonus.*\+4 → \+3/);
  expect(warning).toMatch(/Start him at prop.*Spend points myself/);
  q('[data-mini-fix]')!.click();
  await vi.waitFor(() => expect(q('[data-mini-edit]')).toBeTruthy());
  expect(play).not.toHaveBeenCalled();
  expect(hunter().xp).toBe(99);
});

it.each([['preseasonCamp',0,7000],['preseasonCamp',1,0],['veteranMentor',0,3000]] as const)(
  'quotes automatic spending before %s reply %i and keeps its price and training', async (card,index,price) => {
    await draw();
    accept();
    const s = focusStrength();
    if (card === 'veteranMentor') setState({squad:s.squad.map(p =>
      p.id === hunterId() ? {...p,age:21} : p.id === mickId() ? {...p,age:32} : p)});
    expect(plantPending(card)).toBe(true);
    openDecisions();
    const choice = q(`[data-event-choice="${index}"]`)!;
    expect(choice.words()).toMatch(/Hunter Vaitohi.*Strength bonus.*\+4 → \+3/);
    expect(choice.attrs['aria-description']).toMatch(/Strength bonus.*\+4 → \+3/);
    if (card === 'veteranMentor') expect(q('[data-event-choice="1"]')!.words()).not.toContain('Strength bonus');
    expect(hunter().unspentPoints).toBe(1);
    choice.click();
    expect(hunter().unspentPoints).toBe(0);
    expect(getState().money).toBe(s.money-price);
    expect(active().reward).toContain('+3 Strength');
    expect(getState().eventDeck.pending.some(e => e.cardId === card)).toBe(false);
  });

it('checks each award against the level boundary and the current training group', async () => {
  await draw();
  accept();
  const initial = focusStrength(0);
  const weekly = trainedSquad(initial,new Set()).find(p => p.id === hunterId())!.xp!;
  focusStrength(0,100-weekly);
  expect(plantPending('preseasonCamp')).toBe(true);
  const s = getState();
  const changes = (state = getState()) => decisionViews(state)[0].choices.map(c => !!c.spendWarning);
  expect(changes()).toEqual([true,false]);
  expect(changes({...s,money:0})).toEqual([false,false]);
  expect(changes({...s,settings:{...s.settings,spendPointsMyself:true}})).toEqual([false,false]);
  expect(changes({...s,miniMissions:{...s.miniMissions,active:null}})).toEqual([false,false]);
  for (const patch of [{injuredWeeks:1},{suspendedWeeks:1},{junior:true}]) {
    expect(changes({...s,squad:s.squad.map(p => p.id === hunterId() ? {...p,...patch} : p)})).toEqual([false,false]);
  }
  setState({squad:s.squad.map(p => p.id === hunterId() ? {...p,age:22,unspentPoints:1}
    : p.id === mickId() ? {...p,age:32} : p)});
  expect(plantPending('veteranMentor')).toBe(true);
  expect(changes()).toEqual([false,false]);
});

it('rechecks a newly costly training choice before accepting the ordinary answer', async () => {
  await draw();
  accept();
  const s = focusStrength();
  setState({settings:{...s.settings,spendPointsMyself:true}});
  expect(plantPending('preseasonCamp')).toBe(true);
  openDecisions();
  const original = q('[data-event-choice="0"]')!;
  expect(original.words()).not.toContain('Strength bonus');
  setState({settings:s.settings});
  original.click();
  expect(hunter().unspentPoints).toBe(1);
  expect(getState().money).toBe(s.money);
  const refreshed = q('[data-event-choice="0"]')!;
  expect(refreshed.words()).toContain('Strength bonus');
  refreshed.click();
  expect(getState().money).toBe(s.money-7000);
  expect(active().reward).toContain('+3 Strength');
});
