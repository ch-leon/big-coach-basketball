// Weekly player-page and contract reads preserve the season RNG stream (#369): a season
// with the screens read every week ends on the same `rngSeed` as one without.
import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
import { expect, it } from 'vitest';
import { getState, setState } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { initLeague } from '../../src/systems/fixtures';
import { advanceWeeks, registerTickHook, TICK_ORDER } from '../../src/core/time';
import { WEEKS_PER_SEASON } from '../../src/config';
import { registerAllSystems } from '../../src/qa/soak';
import { playerPageModel } from '../../src/ui/screens/player';
import { contractsEndingSoon } from '../../src/systems/contracts';

function season(readPages: boolean) {
  bus.clear();
  createNewGame('Rng', 1);
  setState({ settings: { ...getState().settings, spendPointsMyself: false } });
  initLeague(getState());
  registerAllSystems();
  let looked = 0;
  if (readPages) registerTickHook('test-look', TICK_ORDER.autosave, () => {
    const s = getState();
    for (const p of s.squad) playerPageModel(p, { kind: 'squad' }, s);
    for (const p of s.freeAgents.slice(0, 3)) playerPageModel(p, { kind: 'freeAgent' }, s);
    contractsEndingSoon(s);
    looked++;
  });
  advanceWeeks(WEEKS_PER_SEASON);
  return { looked, season: getState().season, seed: getState().rngSeed };
}

it('weekly potential and dot reads preserve the season stream', () => {
  const control = season(false);
  const viewed = season(true);
  expect(control.season).toBe(2);
  expect(viewed.season).toBe(2);
  expect(viewed.looked).toBe(WEEKS_PER_SEASON);
  expect(viewed.seed).toBe(control.seed);
}, 240_000);
