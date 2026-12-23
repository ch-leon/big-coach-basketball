import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { expect, it } from 'vitest';

it('rejects tuning before the fixed career-agency gate can start any careers', () => {
  const result = spawnSync(process.execPath, [realpathSync('node_modules/.bin/vite-node'), 'scripts/soak.ts', '--',
    '--career-agency', '--tune', 'rules.halfMinutes=7', '--jobs', '0'], { encoding: 'utf8', timeout: 10_000 });
  // Invalid jobs is a second early-stop guard, so a regression cannot launch a soak.
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('--career-agency');
  expect(result.stderr).toContain('tuning');
  expect(result.stderr).not.toContain('--jobs must be a positive integer');
}, 15_000);

it('takes --buildings on any club loop persona run, and refuses it with Card Week (#1025)', () => {
  const run = (...extra: string[]) => spawnSync(process.execPath, [realpathSync('node_modules/.bin/vite-node'), 'scripts/soak.ts', '--',
    '--personas', 'min-maxer', '--buildings', 'sponsorBoard:1', '--jobs', '0', ...extra], { encoding: 'utf8', timeout: 10_000 });
  // Invalid jobs stops every case before a career starts.
  const league = run('--career-mode', 'league');
  expect(league.status).toBe(1);
  expect(league.stderr).toContain('--jobs must be a positive integer');
  expect(league.stderr).not.toContain('--buildings requires');
  expect(run('--card-week').stderr).toContain('--buildings requires --career-mode league without --card-week');
  expect(run().stderr).toContain('--buildings requires --career-mode league without --card-week');
}, 40_000);

it('takes --climb only on a League persona run (#1769)', () => {
  const run = (...extra: string[]) => spawnSync(process.execPath, [realpathSync('node_modules/.bin/vite-node'), 'scripts/soak.ts', '--',
    '--climb', '--jobs', '0', ...extra], { encoding: 'utf8', timeout: 10_000 });
  expect(run('--personas', 'min-maxer').stderr).toContain('--climb requires a League persona run');
  expect(run('--personas', 'min-maxer', '--career-mode', 'league').stderr).toContain('--jobs must be a positive integer');
}, 30_000);

it('routes the named persona command to League without changing the Classic or generic soak commands', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const classic = 'vite-node scripts/soak.ts -- --personas all --difficulties easy,normal,hard';
  expect(scripts.soak).toBe('vite-node scripts/soak.ts --');
  expect(scripts['soak:personas:classic']).toBe(classic);
  expect(scripts['soak:personas']).toBe(`${classic} --career-mode league`);
});
