// #96: an ordinary club on the usual rotation keeps most of what it promises (npm run qa:promises for whole seasons).
import { expect, it } from 'vitest';
import { runLeaguePersona } from '../../src/qa/personas/league';

it('half a season of real matches keeps most promises on Standard', async () => {
  const run = await runLeaguePersona({ mode: 'persona', careerMode: 'league', persona: 'newcomer', seed: 7919, seasons: 1, weeks: 12, promises: 'standard' });
  expect(run.problems).toEqual([]);
  const { starter, rotation } = run.seasons[0]!.promises!;
  for (const role of [starter, rotation]) {
    expect(role.judged).toBeGreaterThanOrEqual(10);
    expect(role.kept / role.judged).toBeGreaterThan(0.7);
  }
}, 120_000);
