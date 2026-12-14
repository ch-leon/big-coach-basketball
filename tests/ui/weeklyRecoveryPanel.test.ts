import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { selectPack } from '../../src/content';
import { buildNewGameState, getState, loadState, newCardWeek, setState } from '../../src/core/state';
import * as time from '../../src/core/time';
import { recoverWeeklyFatigue } from '../../src/systems/weeklyFatigue';
import * as motion from '../../src/ui/cardMotion';
import { trackWeekRecovery } from '../../src/ui/weeklyFatigue';
import { stubDocument } from './stubDom';

let stop: () => void;
beforeEach(() => {
  selectPack('au');
  const state = buildNewGameState('Rest FC', 7);
  state.cardWeek = newCardWeek(7);
  state.cardWeek.weeklyFatigue = { [state.squad[0]!.id]: 80, [state.squad[1]!.id]: 1 };
  loadState(state);
  stubDocument();
  Object.assign(document, { querySelectorAll: () => [] });
  vi.spyOn(motion, 'cardMotionAvailable').mockReturnValue(true);
  vi.spyOn(motion, 'fatigueSquadMotion').mockImplementation(() => {});
  vi.spyOn(time, 'leagueIntervalInProgress').mockReturnValue(true);
  vi.spyOn(time, 'weekHeld').mockReturnValue(false);
  stop = trackWeekRecovery();
});
afterEach(() => { stop(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each(['interval', 'held'])('shows only the recovery write before match load (%s)', async phase => {
  vi.mocked(time.leagueIntervalInProgress).mockReturnValue(phase === 'interval');
  vi.mocked(time.weekHeld).mockReturnValue(phase === 'held');
  const before = getState();
  const [first, second] = before.squad;
  const recovered = recoverWeeklyFatigue(before).cardWeek!;
  setState({ cardWeek: recovered });
  setState({ cardWeek: { ...recovered, weeklyFatigue: { [first!.id]: 90 } } });
  await Promise.resolve();
  expect(motion.fatigueSquadMotion).toHaveBeenCalledOnce();
  const [lanes, ice] = vi.mocked(motion.fatigueSquadMotion).mock.calls[0]!;
  expect(ice).toBe(false);
  expect(lanes.flat()).toHaveLength(2);
  expect(lanes.flat()).toEqual(expect.arrayContaining([
    { name: first!.name, before: 80, after: recovered.weeklyFatigue[first!.id] },
    { name: second!.name, before: 1, after: 0 },
  ]));
});

it.each(['outside the week', 'different amount', 'extra entry', 'new save'])('ignores a fatigue change with %s', async reason => {
  const next = recoverWeeklyFatigue(getState());
  const bars = next.cardWeek!.weeklyFatigue;
  if (reason === 'outside the week') vi.mocked(time.leagueIntervalInProgress).mockReturnValue(false);
  if (reason === 'different amount') bars[next.squad[0]!.id] = 1;
  if (reason === 'extra entry') bars[next.squad[1]!.id] = 1;
  if (reason === 'new save') loadState(next);
  else setState({ cardWeek: next.cardWeek! });
  await Promise.resolve();
  expect(motion.fatigueSquadMotion).not.toHaveBeenCalled();
});
