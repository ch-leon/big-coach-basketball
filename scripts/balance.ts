// scripts/balance.ts — run a rugby league balance experiment (balance/README.md).
//
//   npm run balance -- --plan balance/plans/standard.json
//   npm run balance -- --plan balance/plans/sweep-example.json --seeds 40
//   npm run balance -- --resume balance/runs/20261018-0412-grip-sweep
//   npm run balance -- --plan big.json --jobs 4   split across 4 processes (one per core)
//   npm run balance -- --list            every knob and its current value
//   npm run balance -- --check --plan …  validate a plan without running it
//
// The run loop (flags, run directory, --resume, --jobs workers) is the
// sport-neutral src/match/balance/run.ts; this gives it the league's plan
// check, measures, report and knobs. Run with vite-node so it imports the
// sim's TypeScript directly.
import { checkPlan, type Plan } from '../src/match/balance/plan';
import { measureCell, type CellResult } from '../src/match/balance/measure';
import { reportMarkdown } from '../src/match/balance/report';
import { runBalance } from '../src/match/balance/run';
import { listKnobs } from '../src/match/league/tuning';

import { prepareDraftTrial } from '../src/match/balance/cardWeekDraft';

process.exitCode = await runBalance<Plan, CellResult>({
  script: 'scripts/balance.ts',
  checkPlan,
  measure: async (cell, plan) => {
    const draft = cell.scenario.cardWeekDraft ? await prepareDraftTrial(cell.scenario.cardWeekDraft) : undefined;
    return measureCell(cell, cell.scenario.seeds ?? plan.seeds, plan.minutes, plan.seedStart ?? 1, draft, plan.matchSamples);
  },
  report: reportMarkdown,
  knobs: listKnobs,
}, process.argv.slice(2));
