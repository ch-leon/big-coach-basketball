// #96: an ordinary club on the usual rotation keeps most of what it promises (npm run qa:promises for whole seasons).
import { expect, it } from 'vitest';
import { runLeaguePersona } from '../../src/qa/personas/league';

it('half a season of real matches keeps most promises on Standard', async () => {
  const sum = { starter: { judged: 0, kept: 0 }, rotation: { judged: 0, kept: 0 } };
  for (const seed of [7919, 15838, 23757]) {
    const run = await runLeaguePersona({ mode: 'persona', careerMode: 'league', persona: 'newcomer', seed, seasons: 1, weeks: 12, promises: 'standard' });
    expect(run.problems).toEqual([]);
    for (const role of ['starter', 'rotation'] as const) {
      sum[role].judged += run.seasons[0]!.promises![role].judged;
      sum[role].kept += run.seasons[0]!.promises![role].kept;
    }
  }
  for (const role of [sum.starter, sum.rotation]) {
    expect(role.judged).toBeGreaterThanOrEqual(30);
    expect(role.kept / role.judged).toBeGreaterThan(0.7);
  }
}, 240_000);
