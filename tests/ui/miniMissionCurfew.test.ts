import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getState, setState, type GameState } from '../../src/core/state';
import { signPlayer } from '../../src/systems/freeagency';
import { effectiveRating } from '../../src/systems/lineup';
import { miniMissionSelectionView } from '../../src/systems/miniMissions/selection';
import { setCareerNamespace } from '../../src/core/storage/local';
import { kickoffRoster } from '../../src/systems/rivalRound';
import { askBeforeAdvance, decisionViews, openDecisions } from '../../src/ui/decisions';
import { closeModal, closeScreen } from '../../src/ui/dom';
import { miniMissionWeekUpdate } from '../../src/ui/miniMissionReceipt';
import { openMiniMissionDetail } from '../../src/ui/screens/miniMission';
import { lineupSlotText, openPlayerPage, sideRoles, squadNumbers } from '../../src/ui/screens/player';
import { playSlot } from '../helpers/clubLoopCareer';
import { active, drawCurfew, earnCurfew, kid, nextRegular, pick, startCurfew } from '../helpers/miniMissionCurfew';
import { reload } from '../helpers/miniMissionMentoring';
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

it.each([true,false])('quotes the ordinary stand-down with protection %s',async protectedByGear => {
  await drawCurfew('hothead',protectedByGear);
  const standDown = decisionViews(getState()).flatMap(d => d.choices).find(c => c.label === 'Stand him down');
  expect(standDown?.sure).toMatch(protectedByGear ? /Quiet Mouthguard.*no ban/ : /a 1-week ban/);
  expect(standDown?.sure).toMatch(/morale/);
});

it('quotes the actual ruling, the lost edge, the replacement and all three dates',async () => {
  await drawCurfew('hothead',true);
  openDecisions();
  tap('[data-mini-offer]');
  await vi.waitFor(() => expect(q('[data-mini-preview]')).toBeTruthy());
  expect(q('[data-mini-preview]')?.textContent).toMatch(/Hothead II.*easier to beat.*Brick Wall II.*Hard to shift under the ring/i);
  expect(q('[data-mini-ruling]')?.textContent).toMatch(/Mouthguard.*voluntary/i);
  expect(q('[data-mini-sacrifice]')?.textContent).toContain('Tyrese Whitbread covers SG');
  expect(q('[data-mini-deadline]')?.textContent).toMatch(/Week 8/);
});

it('leaves the player out only today, including all previews, then offers the actual bench and start swaps',async () => {
  await drawCurfew('gambler',true);
  const before = startCurfew();
  const {runKey} = active().terms;
  openMiniMissionDetail(runKey);
  tap('[data-mini-omit]');
  const s = getState();
  expect(s.lineup).toEqual(before.lineup);
  expect(lineupSlotText(s,kid().id)).toMatch(/left out/i);
  expect(squadNumbers(s).has(kid().id)).toBe(false);
  expect(sideRoles(s).starters.has(kid().id)).toBe(false);
  expect(kickoffRoster(s).map(p => p.id)).not.toContain(kid().id);
  expect(q('[data-mini-forecast]')?.textContent).toMatch(/Projected 1\/3/);
  tap('[data-mini-swap]');
  expect(q('[data-curfew-out]')).toBeTruthy();
  tap('[data-mini-omit]');
  expect(squadNumbers(getState()).has(kid().id)).toBe(true);
  tap('[data-mini-omit]');
  closeScreen();
  playSlot();
  expect(miniMissionWeekUpdate(reload(),4)?.text).toMatch(/1\/3.*bench/i);
  openMiniMissionDetail(runKey);
  tap('[data-mini-swap]');
  tap(`[data-mini-bench="${kid().id}"]`);
  expect(getState().lineup.bench).toContain(kid().id);
  closeScreen();
  playSlot();
  expect(miniMissionWeekUpdate(reload(),5)?.text).toMatch(/2\/3.*start/i);
  nextRegular();
  openMiniMissionDetail(runKey);
  expect(q('[data-mini-replacement]')?.textContent).toMatch(/covered .* for Rhys.*points.*rebounds.*assists/i);
  expect(q('[data-mini-detail]')?.textContent).toMatch(/option to trade Gambler II for Last Line II/i);
  tap('[data-mini-swap]');
  tap(`[data-mini-start="${kid().id}"]`);
  expect(getState().lineup.starters).toContain(kid().id);
});

/** The reserves other than the player himself, ruled out so the cover comes down to him and a new signing. */
const unnamed = (s: GameState) => new Set(s.squad.filter(p => p.id !== kid(s).id && !s.lineup.starters.includes(p.id)).map(p => p.id));

it.each(['warning','detail','reserve'])('opens the real cover vacancy from %s when auto-fill promotes the named bench player',async entry => {
  await drawCurfew();
  startCurfew();
  playSlot();
  pick({kind:'bench',index:0});
  const s = getState();
  const reserve = entry === 'reserve';
  const vacancy = reserve ? 0 : 1;
  const position = reserve ? 'PG' : 'SG';
  const cover = [...s.freeAgents].sort((a,b) => effectiveRating(a,position) - effectiveRating(b,position))
    .find(p => signPlayer(s,p.id).ok)!;
  const injured = s.lineup.starters[vacancy];
  const others = unnamed(s);
  const bench = reserve ? [kid().id] : entry === 'warning' ? [kid().id,cover.id] : [cover.id,kid().id];
  setState({lineup:{...s.lineup,bench},squad:getState().squad.map(p => p.id === injured || others.has(p.id) ? {...p,injuredWeeks:3}
    : entry === 'detail' && p.id === cover.id ? {...p,injuredWeeks:1} : p)});
  const before = miniMissionSelectionView(getState(),active());
  expect(before.starters[vacancy]).toBe(kid().id);
  expect(before.bench).toContain(cover.id);
  if (entry === 'warning') {
    askBeforeAdvance(1,vi.fn());
    tap('[data-mini-fix]');
  } else {
    openMiniMissionDetail(active().terms.runKey);
    tap('[data-mini-swap]');
  }
  expect(getState().lineup.bench).toEqual(bench);
  expect(q('[data-mini-comparison]')?.textContent).toMatch(/mission ends at 1\/3/);
  const row = q(`[data-mini-cover="${cover.id}"]`);
  expect(row).toBeTruthy();
  expect(q('[data-mini-comparison]')?.textContent).toContain(reserve ? 'point guard' : 'shooting guard');
  if (entry === 'detail') expect(row!.textContent).toContain('Fit by tip-off');
  row!.click();
  expect(getState().lineup.starters[vacancy]).toBe(cover.id);
  expect(getState().lineup.bench).toContain(kid().id);
  expect(q('[data-mini-comparison]')?.textContent).toContain('Projected 2/3');
  closeScreen();
  expect(miniMissionSelectionView(reload(),active()).proof).toBe('bench');
  playSlot();
  const saved = reload();
  expect(saved.miniMissions.sheets[1].bench).toContain(kid().id);
  expect(saved.miniMissions.active?.won).toBe(2);
});

it('shows the next vacancy after a cover choice until two absent starters are replaced',async () => {
  await drawCurfew();
  startCurfew();
  playSlot();
  pick({kind:'bench',index:0});
  for (let i = 0; i < 2; i++) {
    const s = getState();
    // The worst two on offer, so he is still the first man off the bench.
    expect([...s.freeAgents].sort((a,b) => effectiveRating(a,'PG') - effectiveRating(b,'PG')).some(p => signPlayer(s,p.id).ok)).toBe(true);
  }
  const s = getState();
  const vacancies = [0,1];
  const signed = s.squad.slice(-2).map(p => p.id);
  const others = unnamed(s);
  setState({squad:s.squad.map(p => vacancies.includes(s.lineup.starters.indexOf(p.id)) || others.has(p.id) && !signed.includes(p.id) ? {...p,injuredWeeks:3} : p)});
  openMiniMissionDetail(active().terms.runKey);
  tap('[data-mini-swap]');
  for (const slot of vacancies) {
    const cover = q('[data-mini-cover]')?.getAttribute('data-mini-cover');
    expect(cover).toBeTruthy();
    expect(q('.nrl-swap-list')!.children[0].getAttribute('data-player')).toBe(cover);
    tap('[data-mini-cover]');
    // The detail offers the vacancies in its own order; each cover fills one of them.
    expect(vacancies.map(v => getState().lineup.starters[v])).toContain(cover);
    void slot;
  }
  expect(q('[data-mini-cover]')).toBeNull();
  expect(q('[data-mini-comparison]')?.textContent).toContain('Projected 2/3');
  closeScreen();
  playSlot();
  expect(reload().miniMissions.active?.won).toBe(2);
});

it('uses the next saved bench seat if swapping the first would pull the starter straight back in',async () => {
  await drawCurfew();
  startCurfew();
  playSlot();
  const s = getState();
  const cover = s.freeAgents.find(p => signPlayer(s,p.id).ok)!;
  const out = s.lineup.bench[0];
  setState({lineup:{...s.lineup,bench:[out,cover.id]},
    squad:getState().squad.map(p => p.id === out ? {...p,injuredWeeks:3} : p)});
  openMiniMissionDetail(active().terms.runKey);
  tap('[data-mini-swap]');
  tap(`[data-mini-bench="${kid().id}"]`);
  expect(getState().lineup.bench).toEqual([out,kid().id]);
  expect(q('[data-mini-comparison]')?.textContent).toContain('Projected 2/3');
  closeScreen();
  playSlot();
  expect(reload().miniMissions.active?.won).toBe(2);
});

it('keeps the choice accessible after review and confirms the change under Traits and Record',async () => {
  const s = await earnCurfew();
  const {runKey} = s.miniMissions.choices[0];
  openMiniMissionDetail(runKey);
  expect(q('[data-mini-earned]')?.textContent).toBe('3/3 earned');
  expect(q('[data-mini-reveal]')?.textContent).toContain('2/3 → 3/3');
  expect(q('[data-mini-curfew="keep"]')?.textContent).toMatch(/Keep Hothead II/);
  closeScreen();
  reload();
  openPlayerPage(kid(),{kind:'squad'});
  tap('[data-mini-claim]');
  await vi.waitFor(() => expect(q('[data-mini-detail]')).toBeTruthy());
  tap('[data-mini-curfew="swap"]');
  expect(q('[data-mini-curfew="swap"]')).toBeNull();
  expect(q('[data-mini-next]')?.textContent).toContain('swapped Hothead II for Brick Wall II');
  closeScreen();
  reload();
  openPlayerPage(kid(),{kind:'squad'});
  tap('[data-player-tab="traits"]');
  expect(q('[data-curfew-credit]')?.textContent).toMatch(/Hothead II.*Brick Wall II/);
  tap('[data-player-tab="record"]');
  expect(q('[data-curfew-history]')?.textContent).toMatch(/Hothead II.*Brick Wall II/);
});

it('reviews a timed choice before advancing and saves Keep without starting the week',async () => {
  const s = await earnCurfew();
  const proceed = vi.fn();
  askBeforeAdvance(1,proceed);
  expect(q('[data-mini-warning="choice"]')?.textContent).toMatch(/keeps Hothead II.*Brick Wall II/);
  tap('[data-mini-review-traits]');
  await vi.waitFor(() => expect(q('[data-mini-detail]')).toBeTruthy());
  tap('[data-mini-curfew="keep"]');
  expect(proceed).not.toHaveBeenCalled();
  expect(reload().week).toBe(s.week);
  expect(getState().miniMissions.choices).toHaveLength(0);
  expect(kid().traits).toEqual([{id:'hothead',level:2}]);
});
