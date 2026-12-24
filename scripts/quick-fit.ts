// scripts/quick-fit.ts — how close the quick score rival fixtures get is to the match itself
// (src/match/club/quickFit.ts). `npm run quick-fit -- --matches 500 --jobs 4`: that many a gap.
import { spawn } from 'node:child_process';
import { fitLine, GAPS, playPair, type Played } from '../src/match/club/quickFit';

const arg = (name: string, or: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : Number(process.argv[i + 1]);
};
const matches = arg('matches', 500), jobs = arg('jobs', 1), shard = arg('shard', -1);

const play = (which: number): Played[] => GAPS.flatMap((gap) =>
  Array.from({ length: matches }, (_, n) => n).filter((n) => n % jobs === which).map((n) => playPair(gap, n)));

/** One worker, its rows read off its output. */
const worker = (which: number): Promise<Played[]> => new Promise((done, fail) => {
  const child = spawn('node_modules/.bin/vite-node', ['scripts/quick-fit.ts', '--', '--matches', String(matches), '--jobs', String(jobs), '--shard', String(which)], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (d: Buffer) => { out += d.toString(); });
  child.on('close', (code) => (code === 0 ? done(JSON.parse(out) as Played[]) : fail(new Error(`worker ${which} stopped with ${code}`))));
});

if (shard >= 0) process.stdout.write(JSON.stringify(play(shard)));
else {
  const rows = jobs > 1 ? (await Promise.all(Array.from({ length: jobs }, (_, i) => worker(i)))).flat() : play(0);
  console.log(`${matches} matches a gap. The stronger side's wins %, margin, spread of the margin, points of both sides: match | quick score`);
  for (const gap of GAPS) {
    const at = rows.filter((r) => r.gap === gap);
    const show = (l: ReturnType<typeof fitLine>): string => [l.wins, l.margin, l.spread, l.points].map((v) => v.toFixed(1).padStart(6)).join(' ');
    console.log(`+${String(gap).padEnd(3)} ${show(fitLine(at.map((r) => r.live)))} | ${show(fitLine(at.map((r) => r.quick)))}`);
  }
}
