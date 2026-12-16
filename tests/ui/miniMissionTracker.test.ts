import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { loadSlot, saveIfChanged, pendingLeagueSaveProblem, retryPendingLeagueSave, setActiveSlot } from '../../src/core/save';
import { DEV_TEST_PREFIX, slotKey } from '../../src/core/storageKeys';
import { registerTickHook, type WeekRelease, advanceWeek } from '../../src/core/time';
import { getState, loadState, newCardWeek, setState, type Player } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { miniMissionRunKey, type MiniMissionKind, type MiniMissionRun, type MiniMissionTerms } from '../../src/data/miniMissions';
import { eventOpportunities } from '../../src/systems/eventOpportunities';
import { LINEUP_SLOTS, placeAt } from '../../src/systems/lineup';
import { renamePlayersPatch } from '../../src/systems/rename';
import { discovery } from '../../src/systems/miniMissions/discovery';
import { regularMiniMissionGames } from '../../src/systems/miniMissions/facts';
import { reconcileMiniMissionRoster } from '../../src/systems/miniMissions/participants';
import * as variants from '../../src/systems/miniMissions/variants';
import { decisionChipItems, openDecisions, pendingDecisionCount, playWeekDue } from '../../src/ui/decisions';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { openEvents } from '../../src/ui/eventOpportunities';
import { createHud, type Hud } from '../../src/ui/hud';
import { initNewsInbox, NewsInbox, openInboxScreen } from '../../src/ui/inbox';
import { miniMissionFixture } from '../../src/ui/miniMissionReceipt';
import { MATCH_ACTIVE_CLASS } from '../../src/ui/screens/matchOverlay';
import { openHistoryScreen } from '../../src/ui/screens/history';
import { initMatchReport } from '../../src/ui/screens/matchReport';
import { openMissionsScreen } from '../../src/ui/screens/missions';
import { openPlayerPage } from '../../src/ui/screens/player';
import { openSquadScreen } from '../../src/ui/screens/squad';
import { initWeekSummary, type WeekStart } from '../../src/ui/weekSummary';
import { initFirstVisitHints } from '../../src/ui/tutorial';
import { leagueCareer, playSlot } from '../helpers/clubLoopCareer';
import { finisherSquad } from '../helpers/miniMissionMentoring';
import { cash, draw, ezra } from '../helpers/miniMissionDiscovery';
import { bytes, installCupTestHooks } from '../helpers/openCupCareer';
import { StubNode, stubDocument } from './stubDom';

installCupTestHooks();
let hud: Hud | undefined;
const body = () => document.body as unknown as StubNode;
const q = (selector: string) => body().querySelector(selector);
const tap = (selector: string) => {
  const node = q(selector);
  expect(node, selector).toBeTruthy();
  node!.click();
};
const detail = () => q('[data-mini-detail]');
const untilOpen = () => vi.waitFor(() => expect(detail()).toBeTruthy());
const now = () => getState().competitions!.calendar!.elapsedIntervals;
const person = ({id, name}: Player) => ({id, name});
// The mission card lives atop SEASON ▸ Events now (#1378): the HUD, then SEASON's first segment.
const startHud = () => {
  hud = createHud({ decisionDue: playWeekDue, onAdvanceWeek: () => {} });
  openEvents();
};
/** The mission card atop SEASON ▸ Events, opening it first when something else is up. */
const home = () => {
  if (!q('[data-events-screen]')) openEvents();
  return q('[data-mini-home]');
};
const tapHome = () => {
  const node = home();
  expect(node, 'the mission card on SEASON ▸ Events').toBeTruthy();
  node!.click();
};
function reload() {
  const slot = loadSlot(1);
  if (slot.status !== 'ok') throw Error('Expected a valid save');
  loadState(slot.state);
  return getState();
}
beforeEach(() => {
  setCareerNamespace(null);
  stubDocument();
  vi.stubGlobal('Element', StubNode);
  vi.stubGlobal('HTMLElement', StubNode);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { closeModal(); closeScreen(); hud?.destroy(); hud = undefined; });

async function quietCareer() {
  await leagueCareer();
  while (getState().week < 8 || eventOpportunities(getState()).length ||
    !regularMiniMissionGames(getState()).some(f => f.slot === getState().week)) playSlot();
  return silenceGrounds();
}
function silenceGrounds() {
  const s = getState();
  setState({ settings: { ...s.settings, weekSummary: false },
    eventDeck: { ...s.eventDeck, pending: [] }, clubLoop: { ...s.clubLoop, missions: { ...s.clubLoop.missions, offers: [] } } });
  return getState();
}
function header(kind: MiniMissionKind) {
  const { season, clubId, week } = getState();
  const eventId = `${kind}-s${season}w${week - 1}`;
  return { ruleVersion: 1 as const, season, clubId, eventId, runKey: miniMissionRunKey(season, clubId, eventId), cost: 0 };
}
function track(terms: MiniMissionTerms) {
  const active: MiniMissionRun = { terms, acceptedAt: now(), phase: 'active', won: 0, used: 0, log: [] };
  setState({ miniMissions: { ...getState().miniMissions, offered: [terms.kind], lastOfferedAt: now(), active } });
  expect(saveIfChanged(getState(), true)).toBe(true);
  reload();
}
async function benchStory() {
  // Weeks 5 and 6 supply the two real bench sheets. Start the tracker before
  // consecutive League games in Weeks 8 and 9, followed by the Week 10 bye.
  const s = await draw(151, 8);
  const [terms] = discovery.options(s, header('unhappyTalk'));
  if (terms?.kind !== 'unhappyTalk') throw Error('Expected a qualified reserve');
  silenceGrounds();
  track(terms);
  return { player: ezra(s), starter: cash(s), slot: terms.slot };
}

describe('mini mission on the grounds', () => {
  it('restores the original Squad view after the Player → mission → Player round trip', async () => {
    const {player} = await benchStory();
    for (const view of ['list','cards'] as const) { // the pitch is MATCHDAY's now (#1377)
      openSquadScreen(view);
      const opener = `[${view === 'cards' ? 'data-squad-card' : 'data-player-open'}="${player.id}"]`;
      tap(opener);
      q('[data-player-page]')!.querySelector('[data-mini-comparison]')!.click();
      await untilOpen();
      tap('[data-mini-back]');
      const page = q(`[data-player-page="${player.id}"]`)!;
      expect(page).toBeTruthy();
      page.querySelector('[data-back]')!.click();
      expect(q('[data-player-page]')).toBeNull();
      expect(detail()).toBeNull();
      expect(q(opener)).toBeTruthy();
    }
  });

  it('uses live names throughout the current task and keeps the signed names and saved facts intact', async () => {
    const {player,starter} = await benchStory();
    expect(playSlot()).toBe(true);
    const before = structuredClone(getState().miniMissions.active!);
    expect(before.log[0].reason).toContain(player.name);
    const names = new Map([[player.id,'Lex Forward'],[starter.id,'Sam Starter']]);
    setState(renamePlayersPatch(getState(),names)!);
    expect(saveIfChanged(getState(),true)).toBe(true);
    reload();
    startHud();
    expect(home()?.textContent).toContain('Lex on bench');
    tapHome();
    await untilOpen();
    expect(q('[data-mini-next]')?.textContent).toContain('Start Lex Forward');
    expect(q(`[data-mini-person="${player.id}"]`)?.getAttribute('aria-label')).toContain('Lex Forward');
    expect(q(`[data-mini-person="${starter.id}"]`)?.textContent).toContain('Sam Starter');
    expect(detail()?.textContent).toMatch(/Lex Forward \d+ v Sam Starter \d+/);
    expect(detail()?.textContent).toContain('Start Lex Forward in three');
    expect(q('[data-mini-log]')?.textContent).toContain(before.log[0].reason);
    setState({squad:getState().squad.map(p => p.id === player.id ? {...p,injuredWeeks:5} : p)});
    expect(q('[data-mini-next]')?.textContent).toContain('Lex Forward is injured');
    tap('[data-mini-back]');
    openSquadScreen('list');
    expect(q('[data-mini-comparison]')?.textContent).toContain('Lex Forward');
    expect(getState().miniMissions.active).toEqual(before);
  });

  it('backs out to Squad if the player has left while looking at the task', async () => {
    const {player, starter} = await benchStory();
    openSquadScreen('list');
    tap(`[data-player-open="${player.id}"]`);
    q('[data-player-page]')!.querySelector('[data-mini-comparison]')!.click();
    await untilOpen();
    const s = getState();
    setState(reconcileMiniMissionRoster({ ...s,squad:s.squad.filter(p => p.id !== player.id) }));
    tap('[data-mini-back]');
    expect(detail()).toBeNull();
    expect(q('[data-player-page]')).toBeNull();
    expect(q(`[data-player-open="${starter.id}"]`)).toBeTruthy();
  });

  it('shows the eligible roles for a wrong-position start, with a decision waiting and nothing on the grounds', async () => {
    const {player, slot} = await benchStory();
    const s = getState();
    setState({lineup:placeAt(s.lineup,{kind:'starter',slot:LINEUP_SLOTS.indexOf('hooker')},player.id),
      eventDeck:{...s.eventDeck,pending:[{id:'other',cardId:'fanDay',week:s.week,season:s.season,expiresAt:now()+1}]}});
    startHud();
    expect(home()!.textContent).toContain('to prop or second row');
    // #1378: no chips; a decision due on this advance turns PLAY WEEK red instead.
    expect(q('[data-decisions-chip]')).toBeNull();
    expect(q('[data-home-career-path]')).toBeNull();
    expect(q('[data-hud="advance"]')!.hasAttribute('data-answer-first')).toBe(true);
    tapHome();
    await untilOpen();
    tap('[data-mini-swap]');
    tap(`[data-player="${player.id}"]`);
    expect(getState().lineup.starters[slot]).toBe(player.id);
  });

  it('reaches the real task after a silent reload with no event, news or pending decision', async () => {
    const {player, starter, slot} = await benchStory();
    const s = getState();
    expect(pendingDecisionCount(s)).toBe(0);
    expect(eventOpportunities(s)).toEqual([]);
    startHud();
    expect(q('.nrl-hub-chips')).toBeNull();
    const task = home()!;
    expect(task.tagName).toBe('BUTTON');
    // #1378: the card heads SEASON ▸ Events, above the event list.
    expect(task.closest('[data-events-screen]')).toBeTruthy();
    expect(task.closest('[data-events-list]')).toBeNull();
    expect(task.words()).toContain('0/3');
    expect(task.words()).toContain('4 games');
    expect(task.words()).toContain(player.name);
    expect(task.textContent).toContain('on bench · Start him');
    expect(q('[data-hud="next"]')?.textContent).toContain('last spare');
    tapHome();
    await untilOpen();
    expect(detail()!.words()).toContain('Give me three games');
    expect(detail()!.words()).toContain('Needs a change');
    expect(detail()!.words()).toContain(starter.name);
    expect(detail()!.querySelectorAll('[data-mini-person]')).toHaveLength(2);
    expect(detail()!.querySelectorAll('[data-mini-date]')).toHaveLength(4);
    expect(detail()!.querySelector('[data-mini-earned]')!.textContent).toContain('0/3');
    const off = initFirstVisitHints();
    try { tap('[data-mini-swap]'); } finally { off(); }
    expect(q('[data-mini-edit]')).toBeTruthy();
    expect(q('[data-hint="lineup"]')).toBeNull();
    expect(q('.nrl-swap-list')!.children[0].getAttribute('data-player')).toBe(player.id);
    expect(q(`[data-spot="s${slot}"]`)?.hasAttribute('data-selected')).toBe(true);
    expect(q(`[data-player="${player.id}"]`)?.hasAttribute('data-mini-marker')).toBe(true);
    tap(`[data-player="${player.id}"]`);
    expect(getState().lineup.starters[slot]).toBe(player.id);
    expect(q('[data-mini-comparison]')?.words()).toContain('1/3');
    expect(getState().miniMissions.active!.won).toBe(0);
    tap('[data-mini-comparison]');
    await untilOpen();
    expect(detail()!.words()).toContain('Ready');
    expect(detail()!.querySelector('[data-mini-earned]')!.textContent).toContain('0/3');
    tap('[data-mini-back]');
    expect(home()?.textContent).toContain('starting · Ready');
    expect(q('[data-hud="next"]')?.textContent).not.toContain('last spare');
    // Back from the detail is SEASON ▸ Events, the club loop's Missions screen with the events on it; the mission leads.
    const events = q('[data-events-screen]')!;
    expect(events.querySelector('[data-mini-home]')).toBeTruthy();
    expect(events.querySelector('[data-events-list]')).toBeTruthy();
  });

  it('retains a separate decision, real Swap markers, Squad and player routes without booking an away job', async () => {
    const {player, starter} = await benchStory();
    const s = getState();
    setState({ eventDeck: {...s.eventDeck, pending: [{id:'other', cardId:'fanDay', week:s.week, season:s.season, expiresAt:now() + 1}]} });
    startHud();
    // The decision waits in the inbox and turns PLAY WEEK red; the mission is on SEASON ▸ Events.
    expect(decisionChipItems(getState())[0].note).toBe('due now');
    expect(q('[data-hud="advance"]')!.hasAttribute('data-answer-first')).toBe(true);
    expect(home()?.hidden).toBe(false);
    for (const mode of ['cards', 'list'] as const) {
      openSquadScreen(mode);
      const key = mode === 'cards' ? 'data-squad-card' : 'data-player-open';
      expect(q(`[${key}="${player.id}"]`)?.hasAttribute('data-mini-marker')).toBe(true);
      expect(q(`[${key}="${starter.id}"]`)?.hasAttribute('data-mini-marker')).toBe(true);
      expect(q('[data-mini-comparison]')).toBeTruthy();
    }
    openPlayerPage(player, {kind:'squad'});
    expect(q('[data-player-page]')?.querySelector('[data-mini-comparison]')).toBeTruthy();
    closeModal();
    openEvents(); // SEASON ▸ Events (#1377; was Squad ▸ ⋯ ▸ Missions)
    expect(q('[data-mini-home]')).toBeTruthy();
    expect(q('[data-missions-away]')).toBeTruthy();
    expect(getState().clubLoop.missions).toEqual(s.clubLoop.missions);
  });

  it('uses the same detail and history in Card Week without exposing away offers', async () => {
    const s = await quietCareer();
    setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0 } });
    track({ ...header('councilClinics'), kind:'councilClinics', people:[], position:'prop',
      prospects: [{id:'y1',name:'Ben'},{id:'y2',name:'Mo'}] });
    startHud();
    expect(home()?.words()).toContain('volunteer');
    tapHome();
    await untilOpen();
    expect(detail()!.words()).toContain('Who spotted him?');
    expect(detail()!.words()).toContain('recovery');
    tap('[data-mini-back]');
    openEvents(); // SEASON ▸ Events (#1377): Card Week's mini missions, no away jobs
    expect(q('[data-mini-home]')).toBeTruthy();
    expect(q('[data-missions-away]')).toBeNull();
    expect(q('[data-missions-offers]')).toBeNull();
    expect(getState().week).toBe(s.week);
  });

  it('keeps finished work in the log after review, even with summaries disabled', async () => {
    await benchStory();
    startHud();
    playSlot();
    expect(getState().miniMissions.active?.used).toBe(1);
    expect(home()?.words()).toContain('3 games left');
    expect(q('[data-hud="next"]')?.textContent).toContain('Mission ends');
    playSlot();
    const result = reload().miniMissions.results[0];
    expect(result).toMatchObject({phase:'ended', reviewed:false, won:0, used:2});
    // An unread result stays on the grounds through a bye as well as a reload.
    expect(playSlot()).toBe(false);
    expect(home()?.words()).toContain('Ended');
    tapHome();
    await untilOpen();
    expect(detail()!.words()).toContain(result.reason);
    expect(detail()!.querySelectorAll('[data-mini-log]')).toHaveLength(2);
    expect(detail()!.querySelector('[data-mini-swap]')).toBeNull();
    tap('[data-mini-back]');
    expect(reload().miniMissions.results[0].reviewed).toBe(true);
    expect(home()).toBeNull();
    openHistoryScreen();
    tap('[data-mini-history]');
    await untilOpen();
    expect(detail()!.querySelectorAll('[data-mini-log]')).toHaveLength(2);
    expect(detail()!.words()).toContain(result.reason);
    closeScreen();
    openMissionsScreen();
    expect(q('[data-mini-history]')).toBeTruthy();
  });

  it('shows the saved final change once and keeps the log if writing the review fails', async () => {
    const {player,slot} = await benchStory();
    setState({lineup:placeAt(getState().lineup,{kind:'starter',slot},player.id)});
    for (let i = 0; i < 6 && getState().miniMissions.active; i++) playSlot();
    const result = reload().miniMissions.results[0];
    expect(result).toMatchObject({phase:'complete', won:3, reviewed:false});
    startHud();
    const fail = vi.spyOn(localStorage,'setItem').mockImplementation((key,value) => {
      if (key === slotKey(1)) throw Error('quota');
      bytes.set(key,value);
    });
    tapHome();
    await untilOpen();
    expect(detail()!.words()).toContain('Couldn’t save');
    expect(getState().miniMissions.results[0].reviewed).toBe(false);
    tap('[data-mini-back]');
    fail.mockRestore();
    tapHome();
    await untilOpen();
    expect(q('[data-mini-reveal]')?.textContent).toContain('2/3 → 3/3');
    const log = () => detail()!.querySelectorAll('[data-mini-log]').map(node => node.words());
    const first = log();
    expect(first.filter(text => text.includes('Counted ✓'))).toHaveLength(3);
    expect(first.filter(text => text.includes('Paused'))).toEqual([expect.stringMatching(/Week 10.*Bye/)]);
    tap('[data-mini-back]');
    expect(reload().miniMissions.results[0].reviewed).toBe(true);
    expect(home()).toBeNull();
    openHistoryScreen();
    tap('[data-mini-history]');
    await untilOpen();
    expect(q('[data-mini-reveal]')).toBeNull();
    expect(log()).toEqual(first);
  });

  it('leaves an empty career and Card Week menu alone', async () => {
    await quietCareer();
    setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0 } });
    startHud();
    expect(home()).toBeNull();
    expect(q('.nrl-hub-chips')).toBeNull();
    expect(openMissionsScreen()).toBeNull();
    openHistoryScreen();
    expect(q('[data-mini-history]')).toBeNull();
  });
});

async function invite() {
  await leagueCareer();
  const s = getState();
  setState({ money: 150000, squad: finisherSquad(s),
    eventDeck:{ ...s.eventDeck, rng:7, lastDrawn:0, pending:[], cooldowns:{} },
    miniMissions:{ ...s.miniMissions, eligibleDrawsPassed:2 } });
  vi.spyOn(variants,'miniMissionVariant').mockImplementation(kind => kind !== 'veteranMentor' ? undefined : {
    options(state, base): MiniMissionTerms[] {
      return state.squad.slice(1,3).map(p => ({ ...base, kind, cost:3000, skill:'finisher', teacherLevel:2, people:[person(state.squad[0]), person(p)] }));
    }, problem: () => null,
  });
  playSlot();
  const offered = reload();
  expect(offered.miniMissions.invitation?.terms.kind).toBe('veteranMentor');
  return offered;
}
describe('one decision, one optional commitment', () => {
  it('uses a renamed invitee on preview and keeps the original terms on confirmation', async () => {
    const s = await invite();
    const terms = structuredClone(s.miniMissions.invitation!.terms);
    const id = terms.people[0]!.id;
    setState(renamePlayersPatch(s,new Map([[id,'Alex Coach']]))!);
    openDecisions();
    tap('[data-mini-offer]');
    await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
    expect(q('[data-mini-option="0"]')?.textContent).toContain(terms.people[1]!.name);
    expect(q(`[data-mini-person="${id}"]`)?.textContent).toContain('Alex Coach');
    expect(q('[data-mini-preview]')?.textContent).toContain('Alex Coach teaches');
    tap('[data-mini-confirm]');
    expect(reload().miniMissions.active?.terms).toEqual(terms);
  });

  it('opens the invitation above ordinary replies, returns to the same decision, and saves only on confirmation', async () => {
    const s = await invite();
    expect(pendingDecisionCount(s)).toBe(1);
    openDecisions();
    const replies = body().querySelectorAll('[data-event-choice]').length;
    expect(replies).toBeGreaterThan(1);
    tap('[data-mini-offer]');
    await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
    expect(q('[data-mini-preview]')!.querySelectorAll('[data-mini-person]')).toHaveLength(2);
    tap('[data-mini-option="1"]');
    expect(q('[data-mini-confirm]')?.textContent).toContain('$3,000');
    expect(getState()).toBe(s);
    tap('[data-mini-back]');
    expect(body().querySelectorAll('[data-event-choice]')).toHaveLength(replies);
    tap('.nrl-event-later');
    expect(getState()).toBe(s);
    openDecisions();
    tap('[data-mini-offer]');
    await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
    tap('[data-mini-option="1"]');
    tap('[data-mini-confirm]');
    expect(pendingDecisionCount(getState())).toBe(0);
    expect(getState().money).toBe(s.money - 3000);
    expect(reload().miniMissions.active!.terms.people[1]!.id).toBe(s.squad[2].id);
  });

  it('keeps the real decline path when blocked and drops stale previews across a career replacement', async () => {
    const s = await invite();
    setState({ money:1 });
    openDecisions();
    tap('[data-mini-offer]');
    await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
    expect(q('[data-mini-preview]')!.words()).toContain('cannot afford');
    expect(q('[data-mini-confirm]')).toBeNull();
    tap('[data-mini-back]');
    tap('[data-event-choice="1"]');
    expect(getState().miniMissions.invitation).toBeNull();
    loadState(s);
    openDecisions();
    tap('[data-mini-offer]');
    await vi.waitFor(() => expect(q('[data-mini-confirm]')).toBeTruthy());
    const old = q('[data-mini-confirm]')!;
    loadState(structuredClone(s));
    expect(q('[data-mini-preview]')).toBeNull();
    old.click();
    expect(getState().money).toBe(s.money);
    expect(getState().miniMissions.active).toBeNull();
  });
});

describe('selection forecast uses the same rules as settlement', () => {
  it('allows the final start only when recovery before this kickoff is guaranteed, then saves the actual sheet', async () => {
    const {player,starter,slot} = await benchStory();
    const role = {kind:'starter',slot} as const;
    setState({lineup:placeAt(getState().lineup,role,player.id)});
    playSlot();
    playSlot();
    setState({lineup:placeAt(getState().lineup,role,starter.id)});
    while (getState().miniMissions.active!.used < 3) playSlot();
    const s = getState();
    expect(s.miniMissions.active).toMatchObject({won:2, used:3});
    expect(s.lineup.bench).toContain(player.id);
    setState({squad:s.squad.map(p => p.id === player.id ? {...p,injuredWeeks:1} : p)});
    startHud();
    expect(home()!.textContent).toContain('Final chance');
    tapHome();
    await untilOpen();
    tap('[data-mini-swap]');
    const row = `[data-player="${player.id}"]`;
    expect(q(row)?.textContent).toContain('Fit by kickoff');
    tap(row);
    expect(getState().lineup.starters[slot]).toBe(player.id);
    expect(q('[data-mini-comparison]')?.textContent).toContain('Projected 3/3');
    expect(q('[data-mini-comparison]')?.textContent).toContain('Fit by kickoff');
    closeScreen();
    const saved = reload();
    expect(saved.lineup.starters[slot]).toBe(player.id);
    expect(saved.squad.find(p => p.id === player.id)?.injuredWeeks).toBe(1);
    expect(saved.miniMissions.active?.won).toBe(2);
    expect(playSlot()).toBe(true);
    const result = reload();
    expect(result.miniMissions.results[0]).toMatchObject({phase:'complete',won:3,used:4});
    const {sheets} = result.miniMissions;
    expect(sheets[sheets.length - 1].starters[slot]).toBe(player.id);
  });

  it('keeps injury, suspension and away restrictions, and never allows unrelated early returns', async () => {
    const {player,starter,slot} = await benchStory();
    const s = getState();
    const other = s.squad.find(p => p.id !== player.id && p.id !== starter.id)!;
    startHud();
    tapHome();
    await untilOpen();
    tap('[data-mini-swap]');
    const row = `[data-player="${player.id}"]`;
    const roster = (injuredWeeks: number,suspendedWeeks=0) => s.squad.map(p =>
      p.id === player.id ? {...p,injuredWeeks,suspendedWeeks} : p.id === other.id ? {...p,injuredWeeks:6} : p); // Main now treats anyone one recovery step from fit as Fit by kickoff, so the unrelated player stays out for longer than that.
    setState({squad:roster(6)});
    expect(q(row)?.hasAttribute('data-injured')).toBe(true);
    tap(row);
    setState({squad:roster(1,1)});
    expect(q(row)?.textContent).not.toContain('Fit by kickoff');
    tap(row);
    setState({squad:roster(1),clubLoop:{...s.clubLoop,missions:{...s.clubLoop.missions,out:{
      missionId:'roundabout',playerId:player.id,playerName:player.name,season:s.season,leftAt:now(),weeksToGo:1,ask:null,smartsPaid:0,
    }}}});
    expect(q(row)?.hasAttribute('data-away')).toBe(true);
    tap(row);
    setState({clubLoop:s.clubLoop});
    tap(`[data-player="${other.id}"]`);
    expect(getState().lineup.starters[slot]).toBe(starter.id);
  });

  it('moves to the new player and role when a staged assignment changes', async () => {
    const {player,starter} = await benchStory();
    const {miniMissionView} = await import('../../src/systems/miniMissions/view');
    const s = getState();
    const run = s.miniMissions.active!;
    const a = person(player), b = person(starter);
    const read = (terms: MiniMissionTerms, won: number) => miniMissionView(s, {...run,terms,won,used:won});
    const curfew = { ...header('missedCurfew'),kind:'missedCurfew', people:[a], from:'hothead', to:'brickWall', level:1 } satisfies MiniMissionTerms;
    expect(read(curfew,1).spot?.kind).toBe('bench');
    expect(read(curfew,2)).toMatchObject({stage:'start', action:'swap', spot:{kind:'starter'}, subject:a});
    expect(read({...header('homesick'),kind:'homesick',people:[a,b]},2)).toMatchObject({stage:'homeStart', spot:{kind:'starter'}});
    const prop = read({...header('rivalUnsettled'),kind:'rivalUnsettled',people:[a,b],rivalId:'other',position:'lock',cost:15200,deal:player.deal!},1);
    expect(prop.spot).toEqual({kind:'starter',slot:LINEUP_SLOTS.indexOf('prop')});
    expect(prop.people.filter(p => p.relevant).map(p => p.id)).toEqual([a.id]);
    const captain = read({...header('captainFuming'),kind:'captainFuming',people:[a]},0);
    expect(captain.checks).toEqual(['Film session pending','Starting captain pending']);
    expect(captain.action).toBe('drills');
  });

  it('keeps a spare, a final chance and a pause distinct', async () => {
    const {player, slot} = await benchStory();
    const {miniMissionView} = await import('../../src/systems/miniMissions/view');
    const s = getState();
    const run = s.miniMissions.active!;
    const saved = JSON.stringify(s);
    const before = miniMissionView(s, run);
    expect(before).toMatchObject({ earned:0, target:3, remaining:4, projected:0, spendsSpare:true, irreversible:false,
      action:'swap', spot:{kind:'starter', slot} });
    expect(before.dates.map(d => d.week)).toEqual(regularMiniMissionGames(s).filter(f => f.slot! >= s.week).slice(0,4).map(f => f.slot));
    const last = {...run, won:2, used:3};
    expect(miniMissionView(s, last)).toMatchObject({earned:2, projected:2, remaining:1, irreversible:true, spendsSpare:false, status:'Final chance'});
    vi.spyOn(variants,'miniMissionVariant').mockReturnValue({options:()=>[], problem:()=>null, reward:()=>'Potential revealed'});
    expect(miniMissionView(s, last).lostValue).toBe('Potential revealed');
    const injured = { ...s, squad:s.squad.map(p => p.id === player.id ? {...p, injuredWeeks:5} : p) };
    expect(miniMissionView(injured, last)).toMatchObject({earned:2, projected:2, status:'Paused', irreversible:false});
    expect(miniMissionView(injured, last).blocked).toMatch(/injured/i);
    expect(JSON.stringify(s)).toBe(saved);
  });

  it('distinguishes a booked clinic and a volunteer with no recovery to give up', async () => {
    const s = await quietCareer();
    const volunteer = s.squad[0];
    setState({ cardWeek: { ...newCardWeek(16), starterLeft: 0 } });
    track({ ...header('councilClinics'), kind:'councilClinics', people:[person(volunteer)], position:'hooker',
      prospects:[{id:'y1',name:'A'},{id:'y2',name:'B'}] });
    const {miniMissionView} = await import('../../src/systems/miniMissions/view');
    const cw = getState();
    const run = cw.miniMissions.active!;
    expect(miniMissionView(cw, run)).toMatchObject({status:'Needs a change', projected:0});
    const fit = {...cw, cardWeek:{...cw.cardWeek!, weeklyFatigue:{[volunteer.id]:6}}};
    expect(miniMissionView(fit, run)).toMatchObject({status:'Ready', projected:1, earned:0});
    expect(miniMissionView(fit, run).next).toContain('6');
  });

  it('skips a known walkover in the forecast without spending a chance or losing the next date', async () => {
    const {player, starter, slot} = await benchStory();
    const {miniMissionView} = await import('../../src/systems/miniMissions/view');
    const s = getState();
    const run = s.miniMissions.active!;
    const games = regularMiniMissionGames(s).filter(f => f.slot! >= s.week);
    const rivalId = games[0].homeId === s.clubId ? games[0].awayId : games[0].homeId;
    setState({league:{...s.league, clubs:s.league.clubs.map(c => c.id === rivalId
      ? {...c, squad:c.squad!.map(p => ({...p,injuredWeeks:5}))} : c)}});
    const walkover = getState();
    const view = miniMissionView(walkover,run);
    expect(view).toMatchObject({status:'Paused', earned:0, projected:0, irreversible:false, spendsSpare:false});
    expect(view.blocked).toMatch(/walkover/i);
    expect(view.dates.map(d => d.fixtureId)).toEqual(games.slice(1,5).map(f => f.id));
    const last = {...run,won:2,used:3};
    expect(miniMissionView(walkover,last)).toMatchObject({status:'Paused', earned:2, projected:2, irreversible:false});
    const lineup = placeAt(s.lineup,{kind:'starter',slot},player.id);
    expect(miniMissionView({...walkover,lineup},last)).toMatchObject({status:'Paused', projected:2});
    const lesson = {...header('veteranMentor'),kind:'veteranMentor',people:[person(starter),person(player)],skill:'finisher',teacherLevel:2,cost:3000} satisfies MiniMissionTerms;
    expect(miniMissionView(walkover,{...run,terms:lesson})).toMatchObject({blocked:null, projected:1});
    const clinic = {...header('councilClinics'),kind:'councilClinics',people:[person(player)],position:'hooker',
      prospects:[{id:'jun1',name:'A'},{id:'jun2',name:'B'}]} satisfies MiniMissionTerms;
    const cardWeek = {...newCardWeek(16), starterLeft:0, weeklyFatigue:{[player.id]:10}};
    expect(miniMissionView({...walkover,cardWeek},{...run,terms:clinic})).toMatchObject({status:'Ready', projected:1});
    startHud();
    expect(home()?.textContent).toMatch(/walkover/i);
    expect(q('[data-hud="next"]')?.hasAttribute('data-mini-risk')).toBe(false);
    expect(playSlot()).toBe(false);
    expect(getState().miniMissions.active).toMatchObject({won:0,used:0,
      log:[{slot:s.week, proof:'pause', reason:expect.stringMatching(/walkover/i)}]});
    expect(miniMissionView(getState(),run).dates).toEqual(view.dates);
  });

  it('requires one fit player at kickoff for our side and the competition minimum for the opponent', async () => {
    const {player,slot} = await benchStory();
    const {miniMissionView} = await import('../../src/systems/miniMissions/view');
    const s = getState();
    const run = s.miniMissions.active!;
    const hurt = s.squad.map(p => ({...p,injuredWeeks:3}));
    const empty = miniMissionView({...s,squad:hurt},run);
    expect(empty).toMatchObject({status:'Paused', projected:0, irreversible:false, spendsSpare:false});
    expect(empty.blocked).toMatch(/no fit/i);
    const lineup = placeAt(s.lineup,{kind:'starter',slot},player.id);
    const squad = hurt.map(p => p.id === player.id ? {...p,injuredWeeks:1} : p);
    const game = regularMiniMissionGames(s).find(f => f.slot === s.week)!;
    const rivalId = game.homeId === s.clubId ? game.awayId : game.homeId;
    const min = s.competitions!.instances.find(i => i.id === game.competitionId)!.definition.lineup.minSquad;
    const withFit = (n: number) => ({...s,squad,lineup,league:{...s.league,clubs:s.league.clubs.map(c => c.id === rivalId
      ? {...c,squad:c.squad!.map((p,i) => ({...p,injuredWeeks:i < n ? 0 : 1}))} : c)}});
    // Our recovery is before kickoff. The rivals' recovery is after it.
    expect(miniMissionView(withFit(min),run)).toMatchObject({status:'Ready', projected:1});
    expect(miniMissionView(withFit(min-1),run)).toMatchObject({status:'Paused', projected:0});
  });
});

describe('the saved weekly receipt', () => {
  it('keeps a skipped loss pending through a failed save, then shows exactly one real starting fact after retry', async () => {
    const { player, slot } = await benchStory();
    const state = getState();
    setState({lineup:placeAt(state.lineup,{kind:'starter',slot},player.id)});
    startHud();
    let release: WeekRelease | undefined;
    registerTickHook('wait-for-rivals', 40, ctx => { release = ctx.hold!(); });
    const stop = initMatchReport();
    let finish!: () => void;
    bus.on('match:started', ({fixture}) => {
      // An uncommitted sheet (or an ignored Cup game) has no report to wait for.
      expect(miniMissionFixture(getState(),fixture)).toBeUndefined();
      expect(miniMissionFixture(getState(),{...fixture, competitionId:'cup'})).toBeUndefined();
      const home = fixture.homeId === state.clubId;
      finish = () => bus.emit('match:finished',{fixture, skipped:true, result:{
        homeScore:home ? 0 : 20, awayScore:home ? 20 : 0, events:[], injuries:[], weather:'clear', momentumTimeline:[],
        stats:{ possession:[50,50], tackles:[0,0], errors:[0,0], tries:[0,0] },
      }});
    });
    advanceWeek();
    finish();
    expect(q('[data-mini-report]')?.words()).toContain('Pending');
    expect(q('[data-mini-report]')?.words()).not.toContain('1/3');
    const fail = vi.spyOn(localStorage,'setItem').mockImplementation((key,value) => {
      if (key === slotKey(1)) throw Error('quota');
      bytes.set(key,value);
    });
    release!();
    expect(pendingLeagueSaveProblem()).toBeTruthy();
    expect(q('[data-mini-report]')?.words()).toContain('Pending');
    expect(home()?.words() ?? '').not.toContain('1/3');
    fail.mockRestore();
    expect(retryPendingLeagueSave()).toBeNull();
    expect(body().querySelectorAll('[data-mini-report]')).toHaveLength(1);
    expect(q('[data-mini-report]')?.words()).toContain('1/3');
    expect(home()?.words()).toContain('1/3');
    expect(q('[data-mini-report]')?.words()).toContain(player.name);
    expect(q('[data-mini-report]')?.words()).not.toContain('. ·');
    tap('[data-mini-report-link]');
    await untilOpen();
    expect(q('[data-mini-log]')!.words()).toContain('started');
    expect(reload().miniMissions.active!.won).toBe(1);
    stop();
  });

  it.each(['training','recovery'])('links the saved %s fact from full time before dismissing the match', async unit => {
    const s = await quietCareer();
    const squad = unit === 'training' ? finisherSquad(s) : s.squad;
    const [teacher, pupil] = squad;
    if (unit === 'training') {
      setState({squad});
      track({ ...header('veteranMentor'), kind:'veteranMentor', people:[person(teacher),person(pupil)], skill:'finisher',teacherLevel:2,cost:3000 });
    } else {
      setState({ cardWeek:{ ...newCardWeek(16), starterLeft:0, weeklyFatigue:{[pupil.id]:11} } });
      track({ ...header('councilClinics'), kind:'councilClinics', people:[person(pupil)], position:'hooker',
        prospects:[{id:'jun1',name:'A'},{id:'jun2',name:'B'}] });
    }
    const stop = initMatchReport();
    body().classList.add(MATCH_ACTIVE_CLASS);
    try {
      expect(playSlot()).toBe(true);
      const card = q('.nrl-mo-ft');
      expect(card).toBeTruthy();
      const row = card!.querySelector('[data-mini-report-link]');
      expect(row?.textContent).toContain('1/2');
      expect(row?.textContent).toContain(pupil.name);
      expect(row?.textContent).toContain(unit === 'training' ? 'XP' : 'recovery');
    } finally {
      body().classList.remove(MATCH_ACTIVE_CLASS);
      stop();
    }
  });

  it.each(['review','end','reload','slot','namespace'])('keeps Last match and its waiting pick owned by this career on %s', async action => {
    const s = await quietCareer();
    const volunteer = s.squad[0];
    setState({ cardWeek:{...newCardWeek(16), starterLeft:0} });
    track({ ...header('councilClinics'), kind:'councilClinics', people:[person(volunteer)], position:'hooker',
      prospects:[{id:'jun1',name:'A'},{id:'jun2',name:'B'}] });
    const stop = initMatchReport();
    body().classList.add(MATCH_ACTIVE_CLASS);
    try {
      expect(playSlot()).toBe(true);
      expect(q('[data-back-to-club]')?.textContent).toContain('Pick cards');
      const offers = structuredClone(getState().cardWeek!.offers);
      tap('[data-back-to-club]');
      // In the stub DOM there is no match scene to unmount the full-time card.
      q('.nrl-mo-ft')!.remove();
      body().classList.remove(MATCH_ACTIVE_CLASS);
      const openReport = () => q('[data-last-match-impact]')!.all()
        .find(n => n.tagName === 'BUTTON' && n.textContent === 'Report')!.click();
      openReport();
      const fact = getState().miniMissions.active!.log[0];
      expect(fact.proof).toBe('miss');
      expect(q('[data-mini-report-link]')?.textContent).toContain(fact.reason.replace(/\.$/,''));
      tap('[data-mini-report-link]');
      await untilOpen();
      expect(q('[data-mini-log]')!.words()).toContain(fact.reason);
      if (action !== 'review') {
        tap('[data-mini-end]');
        tap('[data-confirm="yes"]');
        expect(getState().miniMissions.results[0]).toMatchObject({phase:'ended',reviewed:true});
        expect(q('[data-mini-status="Ended"]')).toBeTruthy();
      }
      expect(q('[data-mini-back]')?.textContent).toContain('Last match');
      tap('[data-mini-back]');
      if (action !== 'review' && action !== 'end') {
        // Replacing the career before the queued return must dismiss that report.
        if (action === 'slot') setActiveSlot(2);
        else if (action === 'namespace') setCareerNamespace(DEV_TEST_PREFIX);
        else reload();
        await Promise.resolve();
        expect(q('[data-last-match-impact]')).toBeNull();
        return;
      }
      await vi.waitFor(() => expect(q('[data-last-match-impact]')).toBeTruthy());
      expect(detail()).toBeNull();
      openReport();
      if (action === 'end') expect(q('[data-mini-report-link]')?.textContent).toContain('Ended');
      tap('[data-mini-report-link]');
      closeModal(); // Back before the import resolves must cancel the late open.
      await vi.dynamicImportSettled();
      expect(detail()).toBeNull();
      expect(getState().cardWeek!.offers).toEqual(offers);
      tap('[data-impact-pick]');
      expect(q('[data-card-pick]')).toBeTruthy();
    } finally {
      body().classList.remove(MATCH_ACTIVE_CLASS);
      stop();
    }
  });

  it('combines two advances into one League receipt with the latest score and new action', async () => {
    const {player,slot} = await benchStory();
    const s = getState();
    setState({settings:{...s.settings, weekSummary:true}, lineup:placeAt(s.lineup,{kind:'starter',slot},player.id)});
    const originalQuery = document.querySelector;
    vi.spyOn(document,'querySelector').mockImplementation(selector =>
      selector.includes(',') ? null : originalQuery(selector));
    const onClubWeek = vi.fn<(week:WeekStart) => void>();
    const summary = initWeekSummary({ onAdvance:vi.fn(), runwayWeeks:() => null, onClubWeek });
    try {
      playSlot();
      playSlot();
      await vi.waitFor(() => expect(onClubWeek).toHaveBeenCalledTimes(1));
      expect(onClubWeek.mock.calls[0][0]).toMatchObject({miniMission:{key:s.miniMissions.active!.terms.runKey, text:expect.stringContaining('2/3')}});
    } finally { summary.destroy(); }
  });

  it('shows a single Card Week update and preserves the pick and advance flow', async () => {
    const s = await quietCareer();
    const volunteer = s.squad[0];
    setState({ settings:{...s.settings,weekSummary:true}, cardWeek:{...newCardWeek(16), starterLeft:0, weeklyFatigue:{[volunteer.id]:32}} });
    track({ ...header('councilClinics'), kind:'councilClinics', people:[person(volunteer)], position:'hooker',
      prospects:[{id:'jun1',name:'A'},{id:'jun2',name:'B'}] });
    const summary = initWeekSummary({onAdvance:vi.fn(), onPick:vi.fn(), runwayWeeks:() => null});
    try {
      playSlot();
      await vi.waitFor(() => expect(q('[data-week-summary]')).toBeTruthy());
      expect(body().querySelectorAll('[data-mini-week]')).toHaveLength(1);
      expect(q('[data-mini-week]')!.words()).toContain('1/2');
      expect(q('[data-summary-advance]')).toBeTruthy();
      tap('[data-mini-week]');
      await untilOpen();
      expect(q('[data-mini-log]')!.words()).toContain(volunteer.name);
    } finally { summary.destroy(); }
  });

  it('uses the existing notice once and discards its action when the career is replaced', async () => {
    await invite();
    const inbox = new NewsInbox();
    const stop = initNewsInbox(inbox);
    openDecisions();
    tap('[data-mini-offer]');
    await vi.waitFor(() => expect(q('[data-mini-confirm]')).toBeTruthy());
    tap('[data-mini-confirm]');
    expect(inbox.items().filter(n => n.text.includes('Pass it on started.'))).toHaveLength(1);
    openInboxScreen(inbox);
    expect(body().querySelectorAll('[data-mini-news]')).toHaveLength(1);
    const link = q('[data-mini-news]')!;
    reload();
    link.click();
    expect(q('[data-mini-news]')).toBeNull();
    expect(detail()).toBeNull();
    stop();
  });

  it('requires a fresh confirmation to accept changed terms and never refunds an ended commitment', async () => {
    const before = await invite();
    startHud();
    openDecisions();
    tap('[data-mini-offer]');
    await vi.waitFor(() => expect(q('[data-mini-confirm]')).toBeTruthy());
    setState({money:before.money - 50});
    tap('[data-mini-confirm]');
    expect(q('[data-mini-preview]')?.words()).toContain('terms changed');
    expect(getState().miniMissions.active).toBeNull();
    tap('[data-mini-confirm]');
    tapHome();
    await untilOpen();
    expect(q('[data-mini-cost]')?.words()).toContain('$3,000 paid');
    tap('[data-mini-end]');
    tap('[data-confirm="no"]');
    expect(getState().miniMissions.active).toBeTruthy();
    tap('[data-mini-end]');
    tap('[data-confirm="yes"]');
    expect(q('[data-mini-status]')?.textContent).toBe('Ended');
    const after = reload();
    expect(after.miniMissions.active).toBeNull();
    expect(after.miniMissions.results[0]).toMatchObject({phase:'ended', reviewed:true});
    expect(after.money).toBe(before.money - 3050);
  });
});
