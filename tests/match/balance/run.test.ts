// tests/match/balance/run.test.ts — the sport-neutral harness (#1598): a tiny
// fake sport through the variant and sweep expansion and the run loop, in a
// temp directory: a fresh run, --resume skipping the cells already done, a
// worker's shard, --check and --list, and the report written after each cell.
// Crashes (#1608) run crashSport.ts as its own process, to read the exit code.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runBalance, type Sport } from '../../../src/match/balance/run';
import { cellKey, cellsOf, expandVariants, type Cell, type SweepPlan } from '../../../src/match/balance/sweep';
import { stat } from '../../../src/match/balance/stats';
import type { CrashPlan } from './crashSport';

interface Scenario { name: string; level: number }
type FakePlan = SweepPlan<Scenario>;
interface Row { variant: string; scenario: string; ms: number; value: number }

const PLAN: FakePlan = {
  name: 'Fake sport',
  seeds: 3,
  scenarios: [{ name: 'low', level: 1 }, { name: 'high', level: 10 }],
  variants: [{ name: 'a', tuning: { 'x.k': 1 } }, { name: 'b', tuning: { 'x.k': 2 } }],
  sweep: { 'x.s': [0.5, 2] },
};

/** A sport whose "match" is a number from the seed, the scenario and the knobs. */
function fakeSport() {
  const measured: string[] = [];
  const reports: number[] = [];
  const sport: Sport<FakePlan, Row> = {
    script: 'unused.ts',
    checkPlan: (p) => (p.seeds >= 1 ? [] : ['seeds must be ≥ 1']),
    measure: (cell: Cell<Scenario>, p) => {
      measured.push(cellKey(cell));
      const t = cell.variant.tuning ?? {};
      const per = Array.from({ length: p.seeds }, (_, i) => (i + 1) * cell.scenario.level * (t['x.k'] ?? 1) * (t['x.s'] ?? 1));
      return { variant: cell.variant.name, scenario: cell.scenario.name, ms: 0, value: stat(per).mean };
    },
    report: ({ plan, results }) => {
      reports.push(results.length);
      return `# ${plan.name}\n${results.map((r) => `${cellKey({ variant: { name: r.variant }, scenario: { name: r.scenario } })} ${r.value}`).join('\n')}\n`;
    },
    knobs: () => [{ path: 'x.k', value: 1 }, { path: 'x.s', value: 1 }],
  };
  return { sport, measured, reports };
}

let tmp = '';
let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'balance-run-'));
  writeFileSync(join(tmp, 'plan.json'), JSON.stringify(PLAN));
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  log.mockRestore();
  rmSync(tmp, { recursive: true, force: true });
});

const runDir = (): string => join(tmp, 'out', readdirSync(join(tmp, 'out'))[0]!);
const rows = (dir: string, file = 'results.jsonl'): Row[] => readFileSync(join(dir, file), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row);

describe('variants and sweeps, any sport', () => {
  it('crosses the hand-written variants with the sweep, baseline first', () => {
    expect(expandVariants(PLAN).map((v) => v.name)).toEqual(['baseline', 'a · x.s=0.5', 'a · x.s=2', 'b · x.s=0.5', 'b · x.s=2']);
    expect(expandVariants(PLAN)[4]!.tuning).toEqual({ 'x.k': 2, 'x.s': 2 });
    const cells = cellsOf(PLAN);
    expect(cells).toHaveLength(10);
    expect(cells.slice(0, 3).map(cellKey)).toEqual(['baseline | low', 'baseline | high', 'a · x.s=0.5 | low']);
  });
});

describe('the run loop, any sport', () => {
  it('plays every cell once, appends each result and rewrites the report after each', async () => {
    const { sport, measured, reports } = fakeSport();
    expect(await runBalance(sport, ['--', '--plan', join(tmp, 'plan.json'), '--seeds', '2', '--out', join(tmp, 'out')])).toBe(0);
    const dir = runDir();
    expect(measured).toEqual(cellsOf(PLAN).map(cellKey));
    expect(rows(dir).map((r) => `${r.variant} | ${r.scenario}`)).toEqual(measured);
    // --seeds is written into the run's plan, and the measure saw it: (1 + 2) / 2 × level.
    expect(JSON.parse(readFileSync(join(dir, 'plan.json'), 'utf8')).seeds).toBe(2);
    expect(rows(dir)[1]!.value).toBe(15);
    // Once per cell, and once more at the end.
    expect(reports).toEqual([...measured.map((_, i) => i + 1), 10]);
    expect(readFileSync(join(dir, 'report.md'), 'utf8')).toContain('b · x.s=2 | high 60');
    expect(Object.keys(JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')))).toEqual(['commit', 'branch', 'started']);
  });

  it('--resume plays only the cells a stopped run had not finished', async () => {
    const first = fakeSport();
    await runBalance(first.sport, ['--plan', join(tmp, 'plan.json'), '--out', join(tmp, 'out')]);
    const dir = runDir();
    const all = readFileSync(join(dir, 'results.jsonl'), 'utf8').split('\n').filter(Boolean);
    writeFileSync(join(dir, 'results.jsonl'), `${all.slice(0, 4).join('\n')}\n`);
    const again = fakeSport();
    expect(await runBalance(again.sport, ['--resume', dir])).toBe(0);
    expect(again.measured).toEqual(cellsOf(PLAN).map(cellKey).slice(4));
    expect(rows(dir).map((r) => r.value)).toEqual(all.map((l) => (JSON.parse(l) as Row).value));
    expect(again.reports[again.reports.length - 1]).toBe(10);
  });

  it('a worker runs its share of the cells into its own file and leaves the report alone', async () => {
    const first = fakeSport();
    await runBalance(first.sport, ['--plan', join(tmp, 'plan.json'), '--out', join(tmp, 'out')]);
    const dir = runDir();
    rmSync(join(dir, 'results.jsonl'));
    const worker = fakeSport();
    expect(await runBalance(worker.sport, ['--resume', dir, '--shard', '1/2'])).toBe(0);
    expect(worker.measured).toEqual(cellsOf(PLAN).map(cellKey).filter((_, i) => i % 2 === 1));
    expect(rows(dir, 'results.shard-1.jsonl')).toHaveLength(5);
    expect(worker.reports).toEqual([]);
  });

  it('workers that start after others have finished still play every cell between them', async () => {
    const first = fakeSport();
    await runBalance(first.sport, ['--plan', join(tmp, 'plan.json'), '--out', join(tmp, 'out')]);
    const dir = runDir();
    rmSync(join(dir, 'results.jsonl'));
    const { sport, measured } = fakeSport();
    for (const i of [0, 1, 2]) expect(await runBalance(sport, ['--resume', dir, '--shard', `${i}/3`])).toBe(0);
    expect([...measured].sort()).toEqual(cellsOf(PLAN).map(cellKey).sort());
  });

  it('--check and --list play nothing; a bad plan fails', async () => {
    const { sport, measured } = fakeSport();
    expect(await runBalance(sport, ['--check', '--plan', join(tmp, 'plan.json')])).toBe(0);
    expect(log).toHaveBeenLastCalledWith('OK: 10 cells (5 variants × 2 scenarios) × 3 seeds × whole matches');
    expect(await runBalance(sport, ['--list'])).toBe(0);
    expect(log).toHaveBeenLastCalledWith('x.s = 1');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await runBalance(sport, ['--check', '--plan', join(tmp, 'plan.json'), '--seeds', '0'])).toBe(1);
    expect(err).toHaveBeenLastCalledWith('Plan has problems:\n  seeds must be ≥ 1');
    expect(await runBalance(sport, ['--plan', join(tmp, 'missing.json')])).toBe(1);
    err.mockRestore();
    expect(measured).toEqual([]);
  });
});

describe('a cell that throws', () => {
  const script = fileURLToPath(new URL('./crashSport.ts', import.meta.url));
  const play = (...args: string[]) => spawnSync(join('node_modules', '.bin', 'vite-node'), [script, '--', ...args], { encoding: 'utf8' });
  const plan: CrashPlan = {
    name: 'Crash',
    seeds: 1,
    scenarios: [{ name: 'dry' }, { name: 'wet', crashOn: 'a' }],
    variants: [{ name: 'a', tuning: { 'x.k': 1 } }, { name: 'b', tuning: { 'x.k': 2 } }],
  };

  it.each([['on its own', []], ['with --jobs', ['--jobs', '2']]])('%s: exits 1, names the cell, and --resume finishes the run', (_, jobs) => {
    writeFileSync(join(tmp, 'plan.json'), JSON.stringify(plan));
    const crashed = play('--plan', join(tmp, 'plan.json'), '--out', join(tmp, 'out'), ...jobs);
    expect(crashed.status).toBe(1);
    expect(crashed.stderr).toContain('Cell failed: a | wet');
    expect(crashed.stderr).toContain('ball burst');
    expect(crashed.stderr).toMatch(/Run incomplete: \d of 6 cells have no result:\n(?: {2}.*\n)*? {2}a \| wet\n/);
    const dir = runDir();
    const played = (): string[] => readdirSync(dir).filter((f) => f.startsWith('results')).flatMap((f) => rows(dir, f)).map((r) => `${r.variant} | ${r.scenario}`);
    const before = played();
    expect(before).toContain('baseline | dry');
    expect(before).not.toContain('a | wet');

    // The cause fixed, the same run carries on: every cell once, none played again.
    writeFileSync(join(dir, 'plan.json'), JSON.stringify({ ...plan, scenarios: [{ name: 'dry' }, { name: 'wet' }] }));
    const resumed = play('--resume', dir, ...jobs);
    expect(resumed.status).toBe(0);
    expect(resumed.stdout).toContain(`${6 - before.length} to run`);
    expect(played().sort()).toEqual(cellsOf(plan).map(cellKey).sort());
    expect(readFileSync(join(dir, 'report.md'), 'utf8')).toBe('6 cells\n');
  }, 120_000);
});
