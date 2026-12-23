// tests/match/balance/crashSport.ts — an entry script like scripts/balance.ts for
// run.test.ts (#1608): a fake sport whose measure throws on the cell the plan's
// scenario names, so the real exit code can be read with and without --jobs.
import { fileURLToPath } from 'node:url';
import { runBalance, type CellRow } from '../../../src/match/balance/run';
import type { SweepPlan } from '../../../src/match/balance/sweep';

/** `crashOn` is the variant this scenario throws for. */
export type CrashPlan = SweepPlan<{ name: string; crashOn?: string }>;

process.exitCode = await runBalance<CrashPlan, CellRow>({
  script: fileURLToPath(import.meta.url),
  checkPlan: () => [],
  measure: (cell) => {
    if (cell.scenario.crashOn === cell.variant.name) throw new Error('ball burst');
    return { variant: cell.variant.name, scenario: cell.scenario.name, ms: 0 };
  },
  report: ({ results }) => `${results.length} cells\n`,
  knobs: () => [],
}, process.argv.slice(2));
