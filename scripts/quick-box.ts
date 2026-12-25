// scripts/quick-box.ts — fits the box score a quick-scored fixture gets (src/match/club/quickBox.ts)
// to the match itself, and prints how close the two are. Run it with --write after a change to the
// match moves what players average, and commit the JSON.
//   npm run quick-box -- --matches 400 --jobs 4            how close it is now, on matches the fit has not seen
//   npm run quick-box -- --matches 400 --jobs 4 --write    refit first, on as many other matches
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fitQuickBox, playLeagueMatches, checkLines, type MatchRow } from '../src/match/club/quickBoxCheck';

const FILE = 'src/match/club/quickBoxFit.json';
const arg = (name: string, or: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : Number(process.argv[i + 1]);
};
const matches = arg('matches', 400), jobs = arg('jobs', 1), shard = arg('shard', -1), from = arg('from', 0);

/** One worker, its rows read off its output. */
const worker = (first: number, which: number): Promise<MatchRow[]> => new Promise((done, fail) => {
  const child = spawn('node_modules/.bin/vite-node', ['scripts/quick-box.ts', '--', '--matches', String(matches), '--jobs', String(jobs), '--from', String(first), '--shard', String(which)], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (d: Buffer) => { out += d.toString(); });
  child.on('close', (code) => (code === 0 ? done(JSON.parse(out) as MatchRow[]) : fail(new Error(`worker ${which} stopped with ${code}`))));
});
const play = async (first: number): Promise<MatchRow[]> => (await Promise.all(Array.from({ length: jobs }, (_, i) => worker(first, i)))).flat();

if (shard >= 0) {
  const mine = Array.from({ length: matches }, (_, n) => from + n).filter((n) => n % jobs === shard);
  process.stdout.write(JSON.stringify(await playLeagueMatches(mine)));
} else {
  if (process.argv.includes('--write')) {
    const fit = fitQuickBox(await play(1_000_000));
    const text = `${JSON.stringify(fit, null, 1).replace(/\n {3}(-?[\d.])/g, ' $1').replace(/\n {2}\]/g, ' ]')}\n`;
    if (readFileSync(FILE, 'utf8') !== text) writeFileSync(FILE, text);
    console.log(`Wrote ${FILE}`);
  }
  // The workers read the file afresh, so this is the new fit.
  console.log(checkLines(await play(0)));
}
