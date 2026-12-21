import { beforeEach, expect, it } from 'vitest';
import { advanceUntil } from '../../src/core/advance';
import { bus } from '../../src/core/events';
import { getState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { advanceWeek } from '../../src/core/time';
import { leagueCareer } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

async function oneReturningPlayer(suspendedWeeks = 0) {
  await leagueCareer(7);
  const squad = getState().squad.map((p, i) => ({
    ...p, injuredWeeks: i === 0 ? 1 : 5, suspendedWeeks: i === 0 ? suspendedWeeks : 0,
  }));
  setState({ squad });
  return squad[0]!;
}

it('Play Week fields the only player back from injury at kickoff', async () => {
  const player = await oneReturningPlayer();
  const club = getState().clubId;
  let starters: (string | undefined)[] = [];
  bus.on('match:started', ({ home, away }) => {
    starters = ((home.clubId === club ? home : away).roster ?? []).map(p => p.id);
  });
  advanceWeek();
  expect(starters).toEqual([player.id]);
});

it('multi-week advance plays the same opening fixture after recovery', async () => {
  const player = await oneReturningPlayer();
  const run = await advanceUntil({ kind: 'weeks', weeks: 1 }, async () => {});
  expect(run.stop.kind).not.toBe('forfeit');
  expect(run.weeksPlayed).toBe(1);
  expect(getState().squad.find(p => p.id === player.id)?.career?.games).toBe(1);
});

it('the recovering player still has to serve a suspension before playing', async () => {
  await oneReturningPlayer(1);
  const before = getState();
  const run = await advanceUntil({ kind: 'weeks', weeks: 1 }, async () => {});
  expect(run).toMatchObject({ weeksPlayed: 0, stop: { kind: 'forfeit' } });
  expect(getState()).toBe(before);
});
