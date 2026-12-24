// Repeatable production evidence, using the same registered QA systems as soak.
// npx vite-node scripts/qa-league-career.ts [--seed 573] [--seasons 2]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateLeagueCareerUIFixtures, runLeagueCareerQA } from '../src/qa/leagueCareer';
const args = process.argv.slice(2);
const option = (key: string, fallback: string) => args.includes(key) ? args[args.indexOf(key) + 1]! : fallback;
const seed = Number(option('--seed', '573'));
const seasons = Number(option('--seasons', '2'));
const out = option('--out', 'e2e-output/league-career');
mkdirSync(out, { recursive: true });
const pack = 'au' as const;
const options = { pack, seed,
  snapshot: (name: string, state: import('../src/core/state').GameState) => writeFileSync(join(out, `${pack}-${name}.json`), JSON.stringify(state)) };
const result = args.includes('--controlled-only')
  ? await generateLeagueCareerUIFixtures({ ...options,
    ...(args.includes('--seasons') ? { seasons } : {}), titleRewards: args.includes('--title-rewards') })
  : await runLeagueCareerQA({ ...options, seasons });
console.log(JSON.stringify(result, null, 2));
writeFileSync(join(out, 'report.json'), JSON.stringify([result], null, 2));
if (result.problems.length) process.exitCode = 1;
