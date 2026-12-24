// npm run qa:sponsors -- --out e2e-output/sponsors
// The sponsors' season table (#1025, docs/specs/club-loop-stage-3b-sponsors.md, Season table).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildNewGameState } from '../src/core/state';
import { runSponsorSeasonTable, sponsorSeasonMarkdown } from '../src/qa/sponsorSeasonTable';

const { values } = parseArgs({
  args: process.argv.slice(2).filter(arg => arg !== '--'),
  options: { out: { type: 'string' }, help: { type: 'boolean' } },
});
if (values.help) {
  console.log('Usage: npm run qa:sponsors -- [--out <directory>]');
} else {
  // No dice in the table: the new game only gives the scripted clubs a career's shape.
  const report = runSponsorSeasonTable(buildNewGameState('Table FC', 9));
  const markdown = sponsorSeasonMarkdown(report);
  if (values.out) {
    mkdirSync(values.out, { recursive: true });
    writeFileSync(join(values.out, 'report.md'), markdown);
    writeFileSync(join(values.out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  }
  console.log(markdown);
}
