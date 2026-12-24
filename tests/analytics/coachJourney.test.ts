import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { __resetAnalytics, startAnalytics } from '../../src/analytics';
import { initGameAnalytics } from '../../src/analytics/gameEvents';
import { kickoffDelay } from '../../src/analytics/careerMilestones';
import { bus, type Events } from '../../src/core/events';
import { getState, loadState } from '../../src/core/state';
import { __setStorage, __unlockSaves, deleteSlot, installImportedSave, setActiveSlot, writeSlot } from '../../src/core/save';
import { coachMilestonesKey } from '../../src/core/storageKeys';
import { clearHeldWeek, clearSeasonHooks, clearTickHooks, advanceWeek } from '../../src/core/time';
import { confirmLeagueEntry } from '../../src/systems/leagueEntryCommit';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { commitLineup } from '../../src/systems/lineup';
import { registerAllSystems } from '../../src/qa/soak';
import { __setCommercial } from '../../src/commercial/flags';
import { stubLocalStorage } from '../commercial/memStorage';
import { leagueSlotState } from '../helpers/leagueSlot';
import type { Fixture, GameState } from '../../src/core/state';
import { EMPTY_MATCH } from '../helpers/result';

const env = { MODE: 'production', VITE_POSTHOG_KEY: 'phc_fake0000000000000000' };
const page = { hash: '', search: '', labs: false, automated: false };
const captured: { name: string; props: Record<string, string | boolean> }[] = [];
async function boot(dnt = false) {
  __resetAnalytics();
  await startAnalytics({ env, page: { ...page, doNotTrack: dnt }, defer: run => run(),
    load: async () => ({ createClient: () => ({ capture: (name, props) => { captured.push({ name, props }); } }) }) });
}
const names = () => captured.map(e => e.name);
const start = (fixture: Fixture) => bus.emit('match:started', { fixture } as Events['match:started']);
const fixture = (round: number): Fixture => ({ round, homeId: 'player', awayId: 'rival' });
let store: ReturnType<typeof stubLocalStorage>;
beforeEach(async () => {
  captured.length = 0;
  store = stubLocalStorage();
  __setStorage(store);
  __unlockSaves();
  setActiveSlot(1);
  await boot();
});
afterEach(() => {
  bus.clear(); clearHeldWeek(); clearSeasonHooks(); clearTickHooks(); __setStorage(null);
  __setCommercial(null); __resetAnalytics(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

it('keeps real firsts through reloads, the same fixture resuming, and a later day', async () => {
  const state = await leagueSlotState();
  loadState(state);
  let clock = new Date(2026, 11, 10, 13).getTime();
  const options = { now: () => clock };
  let off = initGameAnalytics(state, true, options);
  clock += 5 * 60_000;
  const f = fixture(1);
  start(f);
  start(f);
  bus.emit('match:coach-called', { fixture: f });
  bus.emit('match:call-paid', { fixture: f, call: 'kickoff-short' });
  bus.emit('match:call-paid', { fixture: f, call: 'set-play' });
  bus.emit('match:halftime-plan', { fixture: f, action: 'shown' });
  bus.emit('match:halftime-plan', { fixture: f, action: 'changed' });
  bus.emit('player:signed', state.squad[0]!);
  bus.emit('facility:built', undefined);
  bus.emit('commercial:demoEnded', { season: 1, week: 4 });
  expect(names()).not.toContain('first_starting_nine_change');
  const old = getState().lineup;
  const starters = [...old.starters];
  [starters[0], starters[1]] = [state.squad[1]!.id, state.squad[0]!.id];
  expect(commitLineup({ ...old, starters }, 'repair')).toBe(true);
  expect(names()).not.toContain('first_starting_nine_change');
  expect(commitLineup({ ...old, starters: [starters[1]!, starters[0]!, ...starters.slice(2)] })).toBe(true);
  off();
  const resumed = getState();
  await boot();
  loadState(resumed);
  off = initGameAnalytics(resumed, false, options);
  start({ ...f });
  expect(names()).not.toContain('second_fixture_started');
  expect(names()).not.toContain('career_returned_later_day');
  off();
  clock += 24 * 60 * 60_000;
  for (let i = 0; i < 2; i++) {
    await boot(); off = initGameAnalytics(resumed, false, options);
    const reloaded = { ...f };
    start(reloaded);
    bus.emit('match:coach-called', { fixture: reloaded });
    bus.emit('match:call-paid', { fixture: reloaded, call: 'set-play' });
    bus.emit('match:halftime-plan', { fixture: reloaded, action: 'shown' });
    bus.emit('match:halftime-plan', { fixture: reloaded, action: 'changed' });
    bus.emit('player:signed', state.squad[0]!);
    bus.emit('facility:built', undefined);
    bus.emit('commercial:demoEnded', { season: 1, week: 4 });
    start(fixture(2)); off();
  }
  expect(names()).toEqual(['career_started', 'first_kickoff', 'first_live_call', 'first_call_payoff',
    'halftime_plan_shown', 'halftime_plan_changed', 'first_signing', 'first_facility_built', 'demo_completed',
    'first_starting_nine_change', 'career_returned_later_day', 'second_fixture_started']);
  expect(captured[1]!.props.time_to_kickoff).toBe('5_to_15m');
  expect(captured.every(e => !('seed' in e.props || 'slot' in e.props || 'fixtureId' in e.props || 'openedAt' in e.props))).toBe(true);
});

it('does not backfill old or imported careers or let an old tab write into a replaced slot', async () => {
  const state = await leagueSlotState();
  loadState(state);
  expect(writeSlot(1, state, null)).toBe(true);
  const off = initGameAnalytics(state, true);
  start(fixture(1));
  setActiveSlot(2);
  const other = initGameAnalytics(state, false);
  start(fixture(2));
  other();
  setActiveSlot(1);
  expect(installImportedSave(JSON.stringify(state), 1).ok).toBe(true);
  expect(store.getItem(coachMilestonesKey(1))).toBeNull();
  start(fixture(2));
  off();
  loadState(state);
  initGameAnalytics(state, false);
  start(fixture(2));
  bus.emit('lineup:starters-edited', undefined);
  expect(names()).toEqual(['career_started', 'first_kickoff']);
  deleteSlot(1);
  expect(store.getItem(coachMilestonesKey(1))).toBeNull();
});

it('sends and stores no milestones on a DNT boot', async () => {
  const state = await leagueSlotState();
  await boot(true);
  initGameAnalytics(state, true);
  start(fixture(1));
  expect(names()).toEqual([]);
  expect(store.writes).not.toContain(coachMilestonesKey(1));
});

it('keeps only elapsed-time bands', () => {
  expect([0, 1, 5, 15, 60].map(m => kickoffDelay(m * 60_000)))
    .toEqual(['under_1m', '1_to_5m', '5_to_15m', '15_to_60m', '1h_plus']);
});

async function activeLeague(): Promise<GameState> {
  const s = await leagueSlotState();
  const p = previewLeagueEntry(s, s.competitions!.leagueCareer!.access[0]!.leagueId);
  if (!p.ok) throw Error(p.message);
  const a = acceptLeagueEntry(s, p.preview);
  if (!a.ok) throw Error(a.message);
  return a.state;
}

it.each([false, true])('counts one settled preseason trial through Play Week (skip %s)', async skipped => {
  const opening = await leagueSlotState();
  loadState(opening);
  initGameAnalytics(opening, true);
  const entry = previewLeagueEntry(opening, opening.competitions!.leagueCareer!.access[0]!.leagueId);
  if (!entry.ok) throw Error(entry.message);
  expect(confirmLeagueEntry(entry.preview).ok).toBe(true);
  registerAllSystems();
  let match: Events['match:started'] | undefined;
  bus.on('match:started', m => { match = m; });
  advanceWeek();
  expect(match).toBeDefined();
  expect(names()).toEqual(['career_started', 'first_kickoff']);
  const result = { homeScore: 16, awayScore: 8, events: [], injuries: [],
    ...EMPTY_MATCH } as Events['match:finished']['result'];
  const finished = { fixture: match!.fixture, result, skipped };
  bus.emit('match:finished', finished);
  bus.emit('match:finished', finished);
  expect(getState().week).toBe(2);
  expect(names()).toEqual(['career_started', 'first_kickoff', 'match_finished']);
  expect(captured[2]!.props).toMatchObject({ fixture_type: 'trial', finish_method: skipped ? 'skip_to_full_time' : 'watched' });
});

it('counts a headless result and a walkover in their own competition, including tied knockout decisions', async () => {
  const state = await activeLeague();
  const league = state.competitions!.instances.find(i => i.definition.format.kind === 'league' && i.entrantIds.includes(state.clubId))!;
  const cup = { ...league, id: 'test-cup', definition: { ...league.definition, format: { kind: 'knockout' as const } } };
  const f = league.fixtures.find(f => f.homeId === state.clubId || f.awayId === state.clubId)!;
  const make = (instance: typeof league, id: string, stageId: string) => ({ ...instance,
    entrantIds: [f.homeId, f.awayId], fixtures: [{ ...f, id, competitionId: instance.id, stageId }] });
  const finals = make(league, 'tie', league.definition.stages.find(s => s.kind === 'knockout')!.id);
  const cupTie = make(cup, 'tie', cup.definition.stages[0]!.id);
  const before = { ...state, competitions: { ...state.competitions!, instances: [finals, cupTie] } };
  const after = { ...before, competitions: { ...before.competitions, instances: [finals, cupTie].map((i, n) => ({
    ...i, fixtures: i.fixtures.map(f => ({ ...f, status: 'completed' as const, result: {
      homeScore: n ? 20 : 12, awayScore: n ? 0 : 12, winnerId: state.clubId, decider: n ? 'forfeit' as const : 'higher-seed' as const,
    } })),
  })) } };
  loadState(before); initGameAnalytics(before, true);
  bus.emit('league:fixtures-settled', { before, after });
  bus.emit('league:fixtures-settled', { before, after });
  expect(names()).toEqual(['career_started', 'match_finished', 'match_finished']);
  expect(captured.slice(1).map(e => [e.props.fixture_type, e.props.finish_method, e.props.result]))
    .toEqual([['finals', 'fast_forward', 'win'], ['cup', 'forfeit', 'win']]);
});
