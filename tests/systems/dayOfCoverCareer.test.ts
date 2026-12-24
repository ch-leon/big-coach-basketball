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

it('plays the better five instead of stranding worse cover at small forward', async () => {
  await leagueCareer(15838);
  while (getState().week < 5) playSlot();
  for (const p of [...getState().freeAgents].sort((a, b) => signingFee(getState(), a) - signingFee(getState(), b))) {
    if (signPlayer(getState(), p.id, { toast: false, intoLineup: false }).ok) break;
  }
  const s = getState();
  const [first, second] = s.squad.filter(p => !s.lineup.starters.includes(p.id));
  const holes = [s.lineup.starters[1], s.lineup.starters[2]];
  const stats = (n: number): PlayerStats => ({ speed: n, strength: n, stamina: n, handling: n, shooting: n, hoopsIQ: n });
  const squad = s.squad.map(p => p.id === first.id || p.id === second.id
    ? { ...p, position: p.id === first.id ? 'SG' as const : 'PG' as const,
      stats: stats(p.id === first.id ? 70 : 69), ceilings: stats(99), injuredWeeks: 0, suspendedWeeks: 0 }
    : { ...p, injuredWeeks: holes.includes(p.id) ? 2 : s.lineup.starters.includes(p.id) ? 0 : 3, suspendedWeeks: 0 });
  setState({ facilities: [], squad, lineup: { ...s.lineup, bench: [first.id, second.id] } });
  expect(saveIfChanged(getState())).toBe(true);
  expect(importSave(JSON.stringify(getState())).ok).toBe(true);
  const selected = structuredClone(getState().lineup);
  const resolved = resolveLineup(selected, getState().squad);
  const total = resolved.starters.reduce((sum, p, i) => sum + (p ? effectiveRating(p, LINEUP_SLOTS[i]) : 0), 0);
  // Greedy cover takes the first at shooting guard (70), leaving the second at small forward (55).
  // Joint cover takes the first at small forward (64) and the second at shooting guard (63), two better.
  let match: Events['match:started'] | undefined;
  const off = bus.on('match:started', m => { match = m; });
  advanceWeek();
  off();
  expect(match).toBeDefined();
  const own = match!.home.clubId === s.clubId ? match!.home : match!.away;
  const others = resolved.starters.reduce((sum, p, i) => sum + (p && i !== 1 && i !== 2 ? effectiveRating(p, LINEUP_SLOTS[i]) : 0), 0);
  expect(total - others).toBe(64 + 63);
  expect(own.roster![2]).toMatchObject({ id: first.id, stats: stats(64) });
  expect(own.roster![1]).toMatchObject({ id: second.id, stats: stats(63) });
  for (let i = 0; i < 5; i++) if (i !== 1 && i !== 2) expect(own.roster![i].id).toBe(selected.starters[i]);
  for (const id of holes) expect(getState().squad.find(p => p.id === id)!.injuredWeeks).toBe(1);
  expect(getState().lineup.starters).toEqual(selected.starters);
  finishMatch(match!);
}, 120_000);
