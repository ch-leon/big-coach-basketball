import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

function report(cardWeek = false) {
  return {
    careerMode: 'league', cardWeek, pack: 'au', seasons: 2, seeds: 1, climb: true,
    results: [{
      careerMode: 'league', cardWeek, pack: 'au', difficulty: 'normal', seed: 7919,
      persona: cardWeek ? 'min-maxer' : 'casual-weekly',
      saves: ['season-1-entry', 'season-1-complete', 'season-2-entry', 'season-2-complete'],
      seasons: [
        { season: 1, status: 'complete', spending: [{ bought: [{ kind: 'signing' }] }] },
        { season: 2, status: 'complete', spending: [{ bought: [{ kind: 'building' }] }] },
      ],
      problems: [] as string[],
    }],
  };
}

function check(standard: unknown, cardWeek: unknown = report(true)) {
  const dir = mkdtempSync(join(tmpdir(), 'league-soak-gate-'));
  try {
    const paths = [join(dir, 'standard.json'), join(dir, 'card-week.json')];
    [standard, cardWeek].forEach((payload, index) => {
      if (payload !== undefined) writeFileSync(paths[index]!, JSON.stringify(payload));
    });
    return spawnSync(process.execPath, [
      fileURLToPath(new URL('../../scripts/check-league-soak.mjs', import.meta.url)), ...paths,
    ], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it('passes the exact Standard and Card Week careers', () => {
  const result = check(report());
  expect(result.status).toBe(0);
  expect(result.stdout).toContain('## Standard\nPASS');
  expect(result.stdout).toContain('## Card Week\nPASS');
});

it('fails a missing report and still checks the other career', () => {
  const result = check(undefined);
  expect(result.status).toBe(1);
  expect(result.stdout).toContain('## Standard\nFAIL');
  expect(result.stdout).toContain('standard.json');
  expect(result.stdout).toContain('## Card Week\nPASS');
});

it('checks the Card Week result even when Standard succeeds', () => {
  const result = check(report(), report());
  expect(result.status).toBe(1);
  expect(result.stdout).toContain('## Standard\nPASS');
  expect(result.stdout).toContain('## Card Week\nFAIL');
});

it.each([
  ['empty result list', (payload) => { payload.results = []; }, 'exactly one career'],
  ['extra result', (payload) => { payload.results.push(payload.results[0]!); }, 'exactly one career'],
  ['wrong row mode', (payload) => { payload.results[0]!.cardWeek = true; }, 'Expected the Standard career'],
  ['wrong row seed', (payload) => { payload.results[0]!.seed = 15838; }, '7919'],
  ['partial season', (payload) => { payload.results[0]!.seasons[1]!.status = 'partial'; }, '2 partial'],
  ['dismissed career', (payload) => { payload.results[0]!.seasons[1]!.status = 'sacked'; }, '2 sacked'],
  ['missing endpoint', (payload) => { payload.results[0]!.seasons.pop(); }, '1 complete'],
  ['duplicate season', (payload) => { payload.results[0]!.seasons[1]!.season = 1; }, '1 complete, 1 complete'],
  ['too many endpoints', (payload) => { payload.results[0]!.seasons.push({ season: 3, status: 'complete', spending: [] }); }, '3 complete'],
  ['missing season-two admission', (payload) => { payload.results[0]!.saves.splice(2, 1); }, 'season-two admission'],
  ['missing problems list', (payload) => { Reflect.deleteProperty(payload.results[0]!, 'problems'); }, 'Missing career problems list'],
  ['reported problem', (payload) => { payload.results[0]!.problems.push('save refused'); }, 'save refused'],
  // #1769: a career that never spends proves nothing about signings or buildings.
  ['no climbing', (payload) => { payload.climb = false; }, 'climbing Standard'],
  ['no signing', (payload) => { payload.results[0]!.seasons[0]!.spending = []; }, 'Saw 0 signings and 1 buildings'],
  ['no building', (payload) => { payload.results[0]!.seasons[1]!.spending = []; }, 'Saw 1 signings and 0 buildings'],
] satisfies [string, (payload: ReturnType<typeof report>) => void, string][])('rejects %s', (_, change, message) => {
  const standard = report();
  change(standard);
  const result = check(standard);
  expect(result.status).toBe(1);
  expect(result.stdout).toContain('## Standard\nFAIL');
  expect(result.stdout).toContain(message);
});
