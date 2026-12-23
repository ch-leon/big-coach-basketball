// src/match/hoops/insight/scoutCheck.ts — does the scout report know anything? Plays fresh
// pairs of even lab sides and puts each thing the report says (and those tried and dropped)
// beside what happened. Run it again whenever the match's numbers change:
//
//   npx vite-node src/match/hoops/insight/scoutCheck.ts -- --matches 1200 --jobs 6
//   … --spread 15   sides whose men differ three times as much as the lab's
//   … --from 5001   other seeds
//
// Each line is an average with its standard error. A man is put beside his team-mates or his
// opposite number; an area is put beside the other side's, when the side it is best at and the
// other are at least `SCOUT.apart` rating points apart. Under about two standard errors it
// predicts nothing.
import { spawn } from 'node:child_process';
import type { Side } from '../court';
import { applyHoops, HOOPS } from '../knobs';
import { runMatch, type HoopsResult } from '../runMatch';
import { labSides, overall, type HoopsTeamSheet, type StatKey } from '../sheets';
import { AREAS, areaRating, bestScorer, bestShooter, heightGap, SCOUT, sideAreas, type AreaKey } from './scout';

type Tally = Record<string, { n: number; sum: number; sq: number; up: number }>;
function add(t: Tally, key: string, v: number): void {
  const x = (t[key] ??= { n: 0, sum: 0, sq: 0, up: 0 });
  x.n++;
  x.sum += v;
  x.sq += v * v;
  if (v > 0) x.up++;
}

const pct = (a: number, b: number): number => (b ? (100 * a) / b : 0);
const front = (r: HoopsResult, side: Side): number => r.players.filter((p) => p.side === side && p.id % 10 >= 2 && p.id % 10 < 5).reduce((a, p) => a + p.rebounds, 0);

/** What each area should show up as, for `side`; more is better. */
const SHOWS: Readonly<Record<AreaKey, { what: string; of: (r: HoopsResult, side: Side) => number }>> = {
  shooting: {
    what: 'jump shots made, %',
    of: (r, side) => {
      const { shots, makes } = r.totals[side];
      const jump = (z: typeof shots): number => z.short + z.mid + z.three + z.corner;
      return pct(jump(makes), jump(shots));
    },
  },
  handling: { what: 'turnovers saved', of: (r, side) => -r.totals[side].turnovers },
  speed: {
    what: 'drives past their man, %',
    of: (r, side) => {
      const ev = r.events.filter((e) => e.side === side && e.kind === 'drive');
      return pct(ev.filter((e) => e.detail === 'blow-by').length, ev.length);
    },
  },
  inside: { what: 'rebounds by the front three', of: front },
};

function check(t: Tally, us: HoopsTeamSheet, them: HoopsTeamSheet, r: HoopsResult): void {
  const sheets = { home: us, away: them };
  const line = (side: Side, i: number): HoopsResult['players'][number] => r.players[(side === 'home' ? 0 : 10) + i]!;
  const bench = { home: 0, away: 0 };
  for (const side of ['home', 'away'] as const) {
    const five = sheets[side].players;
    const other: Side = side === 'home' ? 'away' : 'home';
    const pts = five.map((_, i) => line(side, i).points);
    const over = (i: number, others: readonly number[]): number => pts[i]! - others.reduce((a, k) => a + pts[k]!, 0) / others.length;
    const star = bestScorer(sheets[side]);
    const s = five.indexOf(star);
    add(t, 'scorer: points over the other four\'s average', over(s, [0, 1, 2, 3, 4].filter((k) => k !== s)));
    add(t, 'scorer: top of his five, or level (1 is always)', pts[s] === Math.max(...pts) ? 1 : 0);
    if (s !== 0) add(t, 'scorer: when not the point guard, points over him', over(s, [0]));
    const sh = five.indexOf(bestShooter(sheets[side], star));
    add(t, 'shooter: points over the other outside men\'s average', over(sh, [0, 1, 2, 3].filter((k) => k !== sh && k !== s)));
    const a = sideAreas(sheets[side]);
    for (const [name, x] of a ? ([['best', a.best], ['worst', a.worst]] as const) : []) {
      const edge = x.rating - areaRating(sheets[other], x.key);
      const up = name === 'best' ? 1 : -1;
      if (edge * up >= SCOUT.apart) add(t, `area ${x.key}, ${name}: ${SHOWS[x.key].what}, over them`, SHOWS[x.key].of(r, side) - SHOWS[x.key].of(r, other));
    }
    bench[side] = [5, 6, 7, 8, 9].reduce((x, i) => x + line(side, i).points, 0);
  }
  const margin = r.score.home - r.score.away;
  // Every area, whether or not it is anybody's best: the side ahead in it against the other.
  for (const key of Object.keys(AREAS) as AreaKey[]) {
    const d = areaRating(us, key) - areaRating(them, key);
    if (Math.abs(d) >= SCOUT.apart) add(t, `edge ${key}: ${SHOWS[key].what}, over them`, Math.sign(d) * (SHOWS[key].of(r, 'home') - SHOWS[key].of(r, 'away')));
  }
  const g = heightGap(us, them);
  if (g) {
    const [i, tall, short]: [number, Side, Side] = g.taller === 'us' ? [us.players.indexOf(g.us), 'home', 'away'] : [them.players.indexOf(g.them), 'away', 'home'];
    const where = i < 2 ? 'guards' : i < 4 ? 'forwards' : 'centres';
    for (const w of ['all', where]) {
      add(t, `height, ${w}: points over his man`, line(tall, i).points - line(short, i).points);
      add(t, `height, ${w}: rebounds over his man`, line(tall, i).rebounds - line(short, i).rebounds);
    }
  }
  // Tried and dropped: IQ as an area, and the deeper bench.
  const iq = (s: HoopsTeamSheet, k: StatKey = 'iq'): number => s.players.reduce((a, p) => a + p.stats[k], 0) / 5;
  const q = iq(us) - iq(them);
  if (Math.abs(q) >= SCOUT.apart) add(t, 'dropped, IQ: turnovers saved, over them', Math.sign(q) * (r.totals.away.turnovers - r.totals.home.turnovers));
  const deep = (s: HoopsTeamSheet): number => s.bench.reduce((a, p) => a + overall(p), 0) / 5;
  const d = deep(us) - deep(them);
  if (Math.abs(d) >= 1) {
    add(t, 'dropped, bench: the deeper side\'s margin', Math.sign(d) * margin);
    add(t, 'dropped, bench: its bench\'s points over the other\'s', Math.sign(d) * (bench.home - bench.away));
  }
}

const arg = (name: string, or: number): number => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : Number(process.argv[i + 1]);
};
const [matches, jobs, from, spread] = [arg('matches', 1200), arg('jobs', 4), arg('from', 1), arg('spread', HOOPS.sheet.spread)];

if (process.argv.includes('--shard')) {
  applyHoops({ 'sheet.spread': spread });
  const t: Tally = {};
  for (let seed = from; seed < from + matches; seed++) {
    const s = labSides(`h${seed}x60`, `a${seed}x60`);
    check(t, s.home, s.away, runMatch(s.home, s.away, { seed }));
  }
  process.stdout.write(JSON.stringify(t));
} else {
  const each = Math.ceil(matches / jobs);
  const shard = (k: number): Promise<Tally> =>
    new Promise((done, fail) => {
      const args = ['vite-node', 'src/match/hoops/insight/scoutCheck.ts', '--', '--shard', '--matches', String(each), '--from', String(from + k * each), '--spread', String(spread)];
      const p = spawn('npx', args, { stdio: ['ignore', 'pipe', 'inherit'] });
      let out = '';
      p.stdout.on('data', (d) => (out += d));
      p.on('close', (code) => (code ? fail(new Error(`shard ${k} stopped with ${code}`)) : done(JSON.parse(out) as Tally)));
    });
  const all: Tally = {};
  for (const s of await Promise.all(Array.from({ length: jobs }, (_, k) => shard(k))))
    for (const [key, x] of Object.entries(s)) {
      const a = (all[key] ??= { n: 0, sum: 0, sq: 0, up: 0 });
      a.n += x.n;
      a.sum += x.sum;
      a.sq += x.sq;
      a.up += x.up;
    }
  console.log(`${each * jobs} matches from seed ${from}, stats within ${spread} of the rating\n`);
  for (const key of Object.keys(all).sort()) {
    const { n, sum, sq, up } = all[key]!;
    const mean = sum / n;
    const se = Math.sqrt((sq / n - mean * mean) / n);
    console.log(`${key.padEnd(62)} ${mean.toFixed(2).padStart(7)} ± ${se.toFixed(2)}  (${(mean / se).toFixed(1).padStart(5)} se)  up ${pct(up, n).toFixed(0).padStart(3)}%  n ${n}`);
  }
}
