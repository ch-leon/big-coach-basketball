// Repeatable production evidence, using the same registered QA systems as soak.
// npx vite-node scripts/qa-league-career.ts [--pack au|uk] [--seed 573] [--seasons 2]
import './primeField';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recruitmentStress } from '../src/qa/specialRecruitStress';
import { generateLeagueCareerUIFixtures, runLeagueCareerQA } from '../src/qa/leagueCareer';
const args = process.argv.slice(2);
const option = (key: string, fallback: string) => args.includes(key) ? args[args.indexOf(key) + 1]! : fallback;
const packs = option('--pack', 'au,uk').split(',');
if (packs.some(pack => pack !== 'au' && pack !== 'uk')) throw new Error('--pack must be au or uk');
const seed = Number(option('--seed', '573'));
const seasons = Number(option('--seasons', '2'));
const out = option('--out', 'e2e-output/league-career');
mkdirSync(out, { recursive: true });
const stress = option('--recruitment-stress', '');
if (stress !== '' && stress !== 'scouts' && stress !== 'cards') throw new Error('--recruitment-stress must be scouts or cards');
if (stress && (packs.length !== 1 || packs[0] !== 'au' || !args.includes('--controlled-only') || seasons < 24))
  throw new Error('Recruitment stress requires --pack au --seasons 24 or longer --controlled-only');
const results = [];
for (const pack of packs as Array<'au'>) {
  const recruitment = stress ? recruitmentStress(stress) : undefined;
  const options = { pack, seed, ...(recruitment ? { recruitment } : {}),
    snapshot: (name: string, state: import('../src/core/state').GameState) => writeFileSync(join(out, `${pack}-${name}.json`), JSON.stringify(state)) };
  const result = args.includes('--controlled-only')
    ? await generateLeagueCareerUIFixtures({ ...options,
      ...(args.includes('--seasons') ? { seasons } : {}), titleRewards: args.includes('--title-rewards') })
    : await runLeagueCareerQA({ ...options, seasons });
  const report = recruitment ? { ...result, recruitment: recruitment.observed } : result;
  results.push(report);
  console.log(JSON.stringify(report, null, 2));
}
writeFileSync(join(out, 'report.json'), JSON.stringify(results, null, 2));
if (results.some(result => result.problems.length)) process.exitCode = 1;
