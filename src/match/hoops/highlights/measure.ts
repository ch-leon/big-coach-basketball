// src/match/hoops/highlights/measure.ts — how long the highlights take to watch, over many
// matches: the median and the 10th and 90th percentiles, at ×1. Split the seeds across
// processes by hand and give `--json` to put the lists together.
//
//   npx vite-node src/match/hoops/highlights/measure.ts -- --from 1 --seeds 200
import { hoopsFactory } from '../sim';
import { labSides } from '../sheets';
import { pickMoments, reelSeconds, type Reason } from './moments';
import { recordMatch } from './record';

const arg = (name: string, or: number): number => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? or : Number(process.argv[at + 1]);
};
const from = arg('from', 1);
const rows = Array.from({ length: arg('seeds', 20) }, (_, i) => {
  const s = labSides('red', 'blue');
  const m = recordMatch(hoopsFactory(s.home, s.away), from + i);
  const reel = pickMoments(m);
  const why: Partial<Record<Reason, number>> = {};
  for (const c of reel) for (const w of c.why) why[w] = (why[w] ?? 0) + 1;
  return { seed: from + i, seconds: reelSeconds(reel), clips: reel.length, full: m.ticks / 20, why };
});
if (process.argv.includes('--json')) console.log(JSON.stringify(rows));
else {
  const at = (xs: number[], p: number): string => xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))]!.toFixed(1);
  for (const [name, xs] of [['Highlights, s', rows.map((r) => r.seconds)], ['Clips', rows.map((r) => r.clips)], ['Full match, s', rows.map((r) => r.full)]] as const)
    console.log(`${name}: median ${at(xs, 0.5)}, 10th ${at(xs, 0.1)}, 90th ${at(xs, 0.9)}, range ${at(xs, 0)} to ${at(xs, 1)}`);
}
