import { readFileSync } from 'node:fs';

const cases = [
  { label: 'Standard', persona: 'casual-weekly', cardWeek: false },
  { label: 'Card Week', persona: 'min-maxer', cardWeek: true },
];
const paths = process.argv.slice(2);
if (paths.length !== cases.length) {
  console.error('Usage: node scripts/check-league-soak.mjs <standard.json> <card-week.json>');
  process.exit(1);
}

function check(path, { label, persona, cardWeek }) {
  const report = JSON.parse(readFileSync(path, 'utf8'));
  if (report?.careerMode !== 'league' || report.cardWeek !== cardWeek || report.pack !== 'au'
    || report.seasons !== 2 || report.seeds !== 1 || report.climb !== true) {
    throw new Error(`Expected a two-season climbing ${label} League report for one AU seed.`);
  }
  if (!Array.isArray(report.results) || report.results.length !== 1) {
    throw new Error('Expected exactly one career in the report.');
  }
  const [run] = report.results;
  if (run?.careerMode !== 'league' || run.cardWeek !== cardWeek || run.pack !== 'au'
    || run.persona !== persona || run.difficulty !== 'normal' || run.seed !== 7919) {
    throw new Error(`Expected the ${label} career for ${persona}, AU Normal, seed 7919.`);
  }
  if (!Array.isArray(run.problems)) throw new Error('Missing career problems list.');
  if (run.problems.length) throw new Error(run.problems.join('\n'));

  const seasons = Array.isArray(run.seasons) ? run.seasons : [];
  const [first, second] = seasons;
  if (seasons.length !== 2 || first?.season !== 1 || first.status !== 'complete'
    || second?.season !== 2 || second.status !== 'complete') {
    const seen = seasons.map(row => `${row?.season ?? '?'} ${row?.status ?? '?'}`).join(', ');
    throw new Error(`Expected exactly two complete endpoints for seasons 1 and 2. Saw ${seen || 'none'}.`);
  }
  // The runner records this only after normal League admission and a successful save reload.
  if (!Array.isArray(run.saves) || !run.saves.includes('season-2-entry')) {
    throw new Error('Missing season-two admission and reload.');
  }
  // A coach that never spends proves nothing about signings, buildings or the economy (#1769).
  const bought = seasons.flatMap(row => (row.spending ?? []).flatMap(week => week.bought));
  const signings = bought.filter(b => b.kind === 'signing').length;
  const buildings = bought.filter(b => b.kind === 'building').length;
  if (!signings || !buildings) {
    throw new Error(`Expected at least one signing and one building over two seasons. Saw ${signings} signings and ${buildings} buildings or upgrades.`);
  }
  return `${signings} signings, ${buildings} buildings or upgrades, ${first.leagueId} then ${second.leagueId}, closing cash $${second.cash}`;
}

for (const [index, cohort] of cases.entries()) {
  console.log(`## ${cohort.label}`);
  try {
    const summary = check(paths[index], cohort);
    console.log(`PASS — ${cohort.persona}, AU Normal, seed 7919. Seasons 1 and 2 complete with season-two admission and no problems. ${summary}.\n`);
  } catch (error) {
    console.log(`FAIL — ${paths[index]}\n\n${error.message}\n`);
    process.exitCode = 1;
  }
}
