import { expect, vi } from 'vitest';
import { bus } from '../../src/core/events';
import { __setStorage, __unlockSaves, setActiveSlot } from '../../src/core/save';
import { getState, loadState, setState, type GameState } from '../../src/core/state';
import { advanceWeek, failedIntervalProblem, advanceWeeks, clearHeldWeek, clearSeasonHooks, clearTickHooks, weekHeld } from '../../src/core/time';
import { structuralAdvanceProblem } from '../../src/systems/competitionCalendar';
import { registerFixturesSystem } from '../../src/systems/fixtures';
import { leagueSeasonView } from '../../src/systems/leagueSeasonView';
import { registerPlayerMatchSystem } from '../../src/systems/matchday';
import { stubLocalStorage } from '../commercial/memStorage';

export function clearMatch() {
  clearHeldWeek(); clearSeasonHooks(); clearTickHooks(); bus.clear();
  vi.unstubAllGlobals(); __setStorage(null);
}

export function atLeagueGame(state: GameState) {
  const storage = stubLocalStorage();
  vi.stubGlobal('localStorage', storage);
  __setStorage(storage); __unlockSaves(); setActiveSlot(1);
  loadState(state);
  registerFixturesSystem(); registerPlayerMatchSystem();
  const first = leagueSeasonView(state)!.fixtures.find(f => f.stageKind === 'league' && f.status === 'scheduled'
    && [f.fixture.homeId, f.fixture.awayId].includes(state.clubId))!;
  expect(structuralAdvanceProblem(getState())).toBeNull();
  const blocked: string[] = [];
  const off = bus.on('week:blocked', event => blocked.push(event.reason));
  advanceWeeks(first.slot! - state.week);
  off();
  expect(blocked).toEqual([]);
  expect(getState().week).toBe(first.slot);
  expect(failedIntervalProblem()).toBeNull();
  expect(structuralAdvanceProblem(getState())).toBeNull();
  expect(leagueSeasonView(getState())?.next?.fixture.id).toBe(first.fixture.id);
  // Isolate the starting sheet from the trial results.
  setState({ squad: getState().squad.map(p => ({ ...p, injuredWeeks: 0, suspendedWeeks: 0 })),
    cardWeek: { ...getState().cardWeek!, weeklyFatigue: {} } });
  return getState();
}

export function kickoff() {
  let started: Parameters<typeof bus.emit<'match:started'>>[1] | undefined;
  const off = bus.on('match:started', match => { started = match; });
  advanceWeek();
  off();
  expect(weekHeld()).toBe(true);
  if (!started) throw new Error('Expected match at kick-off');
  const own = started.home.clubId === 'player' ? started.home : started.away;
  return { ...started, own };
}
