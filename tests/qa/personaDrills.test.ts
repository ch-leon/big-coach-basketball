// #102: the spending strategies run drills. A drill saves the career, so this needs a real one in a slot.
import { expect, it } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { setCareerNamespace } from '../../src/core/storage/local';
import { overallRating } from '../../src/data/player';
import { PERSONAS } from '../../src/qa/personas';
import { runDrills } from '../../src/qa/personas/policy';
import { leagueCareer } from '../helpers/clubLoopCareer';
import { installCupTestHooks } from '../helpers/openCupCareer';

installCupTestHooks();

it('drills the men who play most, until nothing it can afford helps, and only for a coach told to', async () => {
  setCareerNamespace(null);
  await leagueCareer(188);
  setState({ clubLoop: { ...getState().clubLoop, electrolytes: 20, smarts: 0 },
    facilities: [{ id: 'court', defId: 'trainingPaddock', level: 1, x: 0, y: 0 }] });
  const before = getState();
  const best = [...before.squad].sort((a, b) => overallRating(b) - overallRating(a) || a.id.localeCompare(b.id)).slice(0, 8).map(p => p.id);
  const done = runDrills();
  expect(done.sessions).toBe(2);
  expect(done.points).toBeGreaterThan(0);
  expect(getState().clubLoop.electrolytes).toBe(4);
  const trained = getState().squad.filter((p, i) => p.stats !== before.squad[i]!.stats).map(p => p.id);
  expect(trained.length).toBeGreaterThan(0);
  expect(trained.every(id => best.includes(id))).toBe(true);
  expect(PERSONAS.every(p => p.drills === undefined)).toBe(true);
});
