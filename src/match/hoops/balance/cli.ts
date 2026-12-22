// src/match/hoops/balance/cli.ts — run a basketball balance plan with the shared run loop
// (balance/README.md has the flags). Kept here, not in package.json, while the fork is in Stage 1.
//
//   npx vite-node src/match/hoops/balance/cli.ts -- --plan src/match/hoops/balance/m2.json --jobs 4
//   npx vite-node src/match/hoops/balance/cli.ts -- --list
import { runBalance } from '../../balance/run';
import { listHoops } from '../knobs';
import { checkHoopsPlan, hoopsReport, measureHoopsCell, type HoopsCell, type HoopsPlan } from './measure';

process.exitCode = await runBalance<HoopsPlan, HoopsCell>(
  { script: 'src/match/hoops/balance/cli.ts', checkPlan: checkHoopsPlan, measure: measureHoopsCell, report: hoopsReport, knobs: listHoops },
  process.argv.slice(2),
);
