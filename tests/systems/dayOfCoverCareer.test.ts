import { beforeEach, expect, it } from 'vitest';
import { bus, type Events } from '../../src/core/events';
import { getState, setState, type PlayerStats } from '../../src/core/state';
import { importSave, saveIfChanged } from '../../src/core/save';
import { setCareerNamespace } from '../../src/core/storage/local';
import { advanceWeek } from '../../src/core/time';
import { signPlayer, signingFee } from '../../src/systems/freeagency';
import { effectiveRating, LINEUP_SLOTS, resolveLineup } from '../../src/systems/lineup';
import { installCupTestHooks } from '../helpers/openCupCareer';
import { finishMatch, leagueCareer, playSlot } from '../helpers/clubLoopCareer';

installCupTestHooks();
beforeEach(() => setCareerNamespace(null));

it('plays the 455-rated nine instead of stranding worse cover at fullback', async () => {
  await leagueCareer(15838);
  while (getState().week < 5) playSlot();
  for (const p of [...getState().freeAgents].sort((a, b) => signingFee(getState(), a) - signingFee(getState(), b))) {
    if (signPlayer(getState(), p.id, { toast: false, intoLineup: false }).ok) break;
  }
  const s = getState();
  const [rhys, wade] = s.squad.filter(p => !s.lineup.starters.includes(p.id));
  expect([rhys.name, wade.name]).toEqual(['Rhys Tackleford', 'Wade Moengaroa']);
  const holes = [s.lineup.starters[0], s.lineup.starters[4]];
  const stats = (n: number): PlayerStats => ({ speed: n, strength: n, stamina: n, handling: n, kicking: n, footyIQ: n });
  const squad = s.squad.map(p => p.id === rhys.id || p.id === wade.id
    ? { ...p, position: p.id === rhys.id ? 'five-eighth' as const : 'halfback' as const,
      stats: stats(p.id === rhys.id ? 70 : 69), ceilings: stats(99), injuredWeeks: 0, suspendedWeeks: 0 }
    : { ...p, injuredWeeks: holes.includes(p.id) ? 2 : s.lineup.starters.includes(p.id) ? 0 : 3, suspendedWeeks: 0 });
  setState({ facilities: [], squad, lineup: { ...s.lineup, bench: [rhys.id, wade.id] } });
  expect(saveIfChanged(getState())).toBe(true);
  expect(importSave(JSON.stringify(getState())).ok).toBe(true);
  const selected = structuredClone(getState().lineup);
  const resolved = resolveLineup(selected, getState().squad);
  const total = resolved.starters.reduce((sum, p, i) => sum + (p ? effectiveRating(p, LINEUP_SLOTS[i]) : 0), 0);
  // Greedy cover takes Rhys at 5/8 (70), leaving Wade at FB (55): 453 overall.
  // Joint cover takes Rhys at FB (64) and Wade at 5/8 (63): 455 overall.
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  expect(match).toBeDefined();
  const own = match!.home.clubId === s.clubId ? match!.home : match!.away;
  expect(total).toBe(455);
  expect(own.roster![0]).toMatchObject({ id: rhys.id, stats: stats(64) });
  expect(own.roster![4]).toMatchObject({ id: wade.id, stats: stats(63) });
  for (let i = 0; i < 9; i++) if (i !== 0 && i !== 4) expect(own.roster![i].id).toBe(selected.starters[i]);
  for (const id of holes) expect(getState().squad.find(p => p.id === id)!.injuredWeeks).toBe(1);
  expect(getState().lineup.starters).toEqual(selected.starters);
  finishMatch(match!);
}, 30000);
