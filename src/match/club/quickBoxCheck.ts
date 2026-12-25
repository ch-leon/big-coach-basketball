// src/match/club/quickBoxCheck.ts — plays league matches on the match itself, fits the quick box
// score's rates to them (quickBox.ts) and compares what players average in the two. Used by
// scripts/quick-box.ts and tests/systems/quickBox.test.ts; the game never loads it.
import type { GameState, RivalClub } from '../../core/state';
import type { PlayerBox } from '../../sim/events';
import { prepareLeagueCareer } from '../../systems/leagueCareerSetup';
import { LINEUP_SLOTS } from '../../systems/lineup';
import { rivalSheet } from '../../systems/rivalRound';
import { makeRng } from '../../utils/rng';
import { runMatch } from './match';
import { ROTATIONS } from './plans';
import { COUNTS, features, paper, quickBox, type Count, type QuickBoxFit } from './quickBox';
import { hoopsSides } from './sheets';

/** One man's match, on the match and on the quick box for the same sheets and the same score. */
export interface ManRow {
  x: number[];
  position: string;
  starter: boolean;
  rotation: (typeof ROTATIONS)[number];
  live: PlayerBox;
  quick: PlayerBox;
}
export type MatchRow = ManRow[];

const careers = new Map<number, Promise<GameState>>();
const career = (seed: number): Promise<GameState> => {
  if (!careers.has(seed)) careers.set(seed, prepareLeagueCareer({ clubName: 'League FC', seed }));
  return careers.get(seed)!;
};

/** Match `n`: two rivals of one league, in one of a few careers' opening squads. */
export async function playLeagueMatches(which: readonly number[], fit?: QuickBoxFit): Promise<MatchRow[]> {
  const out: MatchRow[] = [];
  for (const n of which) {
    const rng = makeRng(n + 77);
    const s = await career(900 + (n % 8));
    const leagues = s.competitions!.instances.filter((i) => i.definition.format.kind === 'league');
    const ids = leagues[n % leagues.length]!.entrantIds.filter((id) => id !== s.clubId);
    const [a, b] = rng.shuffle([...ids]).slice(0, 2).map((id) => rivalSheet(s.league.clubs.find((c) => c.id === id) as RivalClub));
    const live = runMatch(a!, b!, { seed: n + 1, injuryRate: 1 });
    const quick = quickBox(a!, b!, live, n + 1, fit);
    const sides = hoopsSides(a!, b!);
    out.push(sides.men.map((m, i): ManRow => ({
      x: features(m, sides[m.side].offence ?? 'balanced', paper(sides.men.filter((o) => o.side !== m.side))),
      position: m.sheet.pos, starter: m.starter, rotation: sides[m.side].rotation ?? 'standard',
      live: live.players[i]!, quick: quick[i]!,
    })));
  }
  return out;
}

const count = (b: PlayerBox): Record<Count, number> => ({
  two: b.shotsMade - b.threesMade, twoMiss: b.shotsTaken - b.shotsMade - (b.threesTaken - b.threesMade), three: b.threesMade, threeMiss: b.threesTaken - b.threesMade,
  free: b.freeMade, freeMiss: b.freeTaken - b.freeMade, rebounds: b.rebounds, assists: b.assists, steals: b.steals, blocks: b.blocks, turnovers: b.turnovers, fouls: b.fouls,
});

/** Solve `a·x = b` (a is small and positive definite). */
function solve(a: number[][], b: number[]): number[] {
  const m = a.map((row, i) => [...row, b[i]!]), n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r]![i]!) > Math.abs(m[p]![i]!)) p = r;
    [m[i], m[p]] = [m[p]!, m[i]!];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = m[r]![i]! / m[i]![i]!;
      for (let c = i; c <= n; c++) m[r]![c]! -= f * m[i]![c]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** The log of a rate a minute, by Poisson regression; a light pull to 0 steadies what is rarely seen. */
function fitRate(rows: readonly { x: number[]; minutes: number; n: number }[]): number[] {
  const k = rows[0]!.x.length, pull = 2;
  const start = Math.log(rows.reduce((a, r) => a + r.n, 0) / rows.reduce((a, r) => a + r.minutes, 0));
  let w = Array.from({ length: k }, (_, i) => (i < LINEUP_SLOTS.length ? start : 0));
  for (let step = 0; step < 12; step++) {
    const h = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => (i === j ? pull : 0)));
    const g = w.map((v, i) => -pull * (v - (i < LINEUP_SLOTS.length ? start : 0)));
    for (const r of rows) {
      const mu = r.minutes * Math.exp(r.x.reduce((a, v, i) => a + v * w[i]!, 0));
      for (let i = 0; i < k; i++) {
        if (!r.x[i]) continue;
        g[i]! += (r.n - mu) * r.x[i]!;
        for (let j = 0; j < k; j++) h[i]![j]! += mu * r.x[i]! * r.x[j]!;
      }
    }
    const d = solve(h, g);
    w = w.map((v, i) => v + d[i]!);
  }
  return w.map((v) => Math.round(v * 1000) / 1000);
}

const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function fitQuickBox(matches: readonly MatchRow[]): QuickBoxFit {
  const men = matches.flat().filter((m) => m.live.seconds > 0);
  const rates = Object.fromEntries(COUNTS.map((c) => [c, fitRate(men.map((m) => ({ x: m.x, minutes: m.live.seconds / 60, n: count(m.live)[c] })))])) as QuickBoxFit['rates'];
  // What share of a man's place he had, of all the time his side played.
  const shares = matches.flatMap((rows) => [rows.slice(0, 10), rows.slice(10)].flatMap((side) => {
    const each = side.reduce((a, m) => a + m.live.seconds, 0) / LINEUP_SLOTS.length;
    return side.filter((m) => m.starter).map((m) => ({ rotation: m.rotation, share: m.live.seconds / each }));
  }));
  const starter = Object.fromEntries(ROTATIONS.map((r) => [r, Math.round(1000 * mean(shares.filter((s) => s.rotation === r).map((s) => s.share))) / 1000])) as QuickBoxFit['starter'];
  return { rates, starter, stray: Math.round(1000 * Math.sqrt(mean(shares.map((s) => (s.share - starter[s.rotation]) ** 2)))) / 1000 };
}

/** What a season page shows, for a group of men: per game, and percentages of all their shots. */
export function averages(boxes: readonly PlayerBox[]): Record<string, number> {
  const per = (f: (b: PlayerBox) => number): number => mean(boxes.map(f));
  const pct = (made: (b: PlayerBox) => number, taken: (b: PlayerBox) => number): number => 100 * per(made) / (per(taken) || 1);
  return {
    minutes: per((b) => b.seconds / 60), points: per((b) => b.points), rebounds: per((b) => b.rebounds), assists: per((b) => b.assists), steals: per((b) => b.steals), blocks: per((b) => b.blocks),
    'FG%': pct((b) => b.shotsMade, (b) => b.shotsTaken), '3PT%': pct((b) => b.threesMade, (b) => b.threesTaken), 'FT%': pct((b) => b.freeMade, (b) => b.freeTaken),
  };
}

export interface CheckRow { who: string; live: Record<string, number>; quick: Record<string, number> }

/** Both kinds of box, averaged for each position's starters and bench, and for the best men on paper. */
export function compare(matches: readonly MatchRow[]): CheckRow[] {
  const men = matches.flat();
  const row = (who: string, of: readonly ManRow[]): CheckRow => ({ who, live: averages(of.map((m) => m.live)), quick: averages(of.map((m) => m.quick)) });
  const level = (m: ManRow): number => mean(m.x.slice(LINEUP_SLOTS.length, LINEUP_SLOTS.length + 6));
  const starters = men.filter((m) => m.starter).sort((a, b) => level(b) - level(a));
  return [
    row('everyone', men),
    ...LINEUP_SLOTS.flatMap((p) => [row(`${p} starting`, men.filter((m) => m.position === p && m.starter)), row(`${p} bench`, men.filter((m) => m.position === p && !m.starter))]),
    row('top tenth of starters', starters.slice(0, Math.ceil(starters.length / 10))),
    row('bottom tenth of starters', starters.slice(-Math.ceil(starters.length / 10))),
  ];
}

/** The comparison as a table: the match | the quick box. */
export function checkLines(matches: readonly MatchRow[]): string {
  const rows = compare(matches);
  const keys = Object.keys(rows[0]!.live);
  return [`${matches.length} matches: what a man averages, match | quick box`, `| Who | ${keys.join(' | ')} |`, `| --- |${keys.map(() => ' --- |').join('')}`,
    ...rows.map((r) => `| ${r.who} | ${keys.map((k) => `${r.live[k]!.toFixed(1)} / ${r.quick[k]!.toFixed(1)}`).join(' | ')} |`)].join('\n');
}
