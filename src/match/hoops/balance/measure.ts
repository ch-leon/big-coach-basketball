// src/match/hoops/balance/measure.ts — the basketball half of the balance harness
// (spec §12, §14): its plan, what a match is measured on with the bands it should land
// in, and the report. The sweep, the statistics and the run loop are the shared ones in
// src/match/balance/. M8 grows this into the standard plan; M2 needs it to tune by.
import type { SweepPlan, Cell } from '../../balance/sweep';
import { expandVariants } from '../../balance/sweep';
import { delta, MIN_SEEDS_TO_FLAG, stat, type Stat } from '../../balance/stats';
import { applyHoops, checkHoops, HOOPS } from '../knobs';
import { runMatch, type HoopsResult } from '../runMatch';
import { labSides, minutesPlan, POSITIONS, wholeMatch, type Position } from '../sheets';
import { shooting, THREES, type PlayerLine, type TeamTotals } from '../totals';

/** Who plays whom: two lab team ids (`red`, `blue72`), or `pairs` of generated even sides, a new pair each seed. */
export interface HoopsScenario {
  name: string;
  home?: string;
  away?: string;
  /** Ratings for a fresh pair of teams on every seed, so one line-up's quirks do not set the numbers. */
  pairs?: { home: number; away: number };
  /** Each side's rotation and starting legs, on top of either (`deep`, `legs30`, `tight.legs40`: a lab team id's options). */
  with?: { home?: string; away?: string };
  /** Follow the home starter in this position: his own box score is added to the report. */
  man?: Position;
  /** The home side plays to a minutes plan: seconds for its five starters, the rest of each place to the man behind. How far each man lands from his is added to the report. */
  minutes?: number[];
}
export interface HoopsPlan extends SweepPlan<HoopsScenario> {
  seedStart?: number;
}

export const checkHoopsPlan = (p: HoopsPlan): string[] => [
  ...(Number.isInteger(p.seeds) && p.seeds > 0 ? [] : ['seeds: a whole number of matches']),
  ...(p.scenarios?.length ? [] : ['scenarios: at least one']),
  ...(p.scenarios ?? []).filter((s) => s.man && !POSITIONS.includes(s.man)).map((s) => `${s.name}: man is one of ${POSITIONS.join(', ')}`),
  ...(p.scenarios ?? []).filter((s) => s.minutes && !(s.minutes.length === 5 && s.minutes.every((v) => v >= 0 && v <= wholeMatch()))).map((s) => `${s.name}: minutes is seconds for each of the five starters, up to the whole match`),
  ...expandVariants(p).flatMap((v) => checkHoops(v.tuning ?? {}).map((e) => `${v.name}: ${e}`)),
];

/** The two sheets a scenario puts out on a seed. */
export function sidesFor(sc: HoopsScenario, seed: number): ReturnType<typeof labSides> {
  const opt = (side: 'home' | 'away'): string => (sc.with?.[side] ? `.${sc.with[side]}` : '');
  const s = sc.pairs
    ? labSides(`h${seed}x${sc.pairs.home}${opt('home')}`, `a${seed}x${sc.pairs.away}${opt('away')}`)
    : labSides(`${sc.home ?? 'red'}${opt('home')}`, `${sc.away ?? 'blue'}${opt('away')}`);
  return sc.minutes ? { ...s, home: { ...s.home, minutes: minutesPlan(sc.minutes) } } : s;
}

interface Measure {
  key: string;
  label: string;
  /** Spec §12's band, or null when it has none (or the match cannot reach it yet). */
  band: readonly [number, number] | null;
  /** A share is summed over all the matches, top and bottom, not averaged match by match. */
  of(r: HoopsResult): { n: number; per: number };
}
const both = (r: HoopsResult, f: (t: TeamTotals) => number): number => f(r.totals.home) + f(r.totals.away);
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const taken = (t: TeamTotals): number => shooting(t).taken;
const share = (r: HoopsResult, top: (t: TeamTotals) => number, bottom: (t: TeamTotals) => number): { n: number; per: number } => ({ n: 100 * both(r, top), per: both(r, bottom) });

/** Who gets the rebounds: a big man most, nobody none (§12). A man's id says his position: five starters, then five on the bench, on each side. */
const REB_BANDS: Readonly<Record<Position, readonly [number, number]>> = { PG: [5, 12], SG: [6, 14], SF: [13, 22], PF: [20, 30], C: [30, 45] };

export const MEASURES: readonly Measure[] = [
  { key: 'poss', label: 'Possessions, each side', band: [26, 32], of: (r) => ({ n: both(r, (t) => t.possessions), per: 2 }) },
  { key: 'points', label: 'Points, each side', band: [26, 36], of: (r) => ({ n: both(r, (t) => t.points), per: 2 }) },
  { key: 'fg', label: 'Field goals made, %', band: [43, 49], of: (r) => share(r, (t) => shooting(t).made, taken) },
  { key: 'rim', label: 'Shots at the rim, %', band: [30, 40], of: (r) => share(r, (t) => t.shots.rim, taken) },
  { key: 'mid', label: 'Short and mid-range, %', band: [20, 30], of: (r) => share(r, (t) => t.shots.short + t.shots.mid, taken) },
  { key: 'three', label: 'Threes, share of shots, %', band: [30, 40], of: (r) => share(r, (t) => shooting(t, THREES).taken, taken) },
  { key: 'threePct', label: 'Threes made, %', band: [32, 38], of: (r) => share(r, (t) => shooting(t, THREES).made, (t) => shooting(t, THREES).taken) },
  { key: 'rimPct', label: 'Made at the rim, %', band: null, of: (r) => share(r, (t) => t.makes.rim, (t) => t.shots.rim) },
  { key: 'tov', label: 'Turnovers, % of possessions', band: [12, 16], of: (r) => share(r, (t) => t.turnovers, (t) => t.possessions) },
  { key: 'steals', label: 'Steals, both sides', band: [4, 7], of: (r) => ({ n: both(r, (t) => t.steals), per: 1 }) },
  { key: 'blocks', label: 'Blocks, both sides', band: [2, 4], of: (r) => ({ n: both(r, (t) => t.blocks), per: 1 }) },
  { key: 'lobs', label: 'Lobs thrown, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.lobs), per: 1 }) },
  { key: 'oops', label: 'Alley-oops, both sides', band: [1, 2], of: (r) => ({ n: both(r, (t) => t.oops), per: 1 }) },
  { key: 'badPass', label: 'Lost on a pass, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.lost['bad-pass']), per: 1 }) },
  { key: 'stripped', label: 'Stripped, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.lost.stripped), per: 1 }) },
  { key: 'passes', label: 'Passes, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.passes), per: 1 }) },
  { key: 'open', label: 'Shots with nobody near, %', band: null, of: (r) => share(r, (t) => t.open, taken) },
  { key: 'late', label: 'Shots late in the clock, %', band: null, of: (r) => share(r, (t) => t.late, taken) },
  { key: 'clock', label: 'Shot-clock violations, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.lost['shot-clock']), per: 1 }) },
  { key: 'oreb', label: 'Offensive rebounds, % of misses', band: [22, 30], of: (r) => share(r, (t) => t.offReb, (t) => t.offReb + t.defReb) },
  ...POSITIONS.map((pos, slot): Measure => ({ key: `reb-${pos}`, label: `Rebounds by the ${pos}s, %`, band: REB_BANDS[pos], of: (r) => ({ n: 100 * sum(r.players.filter((p) => p.id % 5 === slot).map((p) => p.rebounds)), per: sum(r.players.map((p) => p.rebounds)) }) })),
  { key: 'assisted', label: 'Makes assisted, %', band: [50, 65], of: (r) => share(r, (t) => t.assists, (t) => shooting(t).made) },
  { key: 'breaks', label: 'Points from fast breaks, %', band: [10, 18], of: (r) => share(r, (t) => t.breakPoints, (t) => t.points) },
  { key: 'screens', label: 'Screens, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.screens), per: 1 }) },
  { key: 'posts', label: 'Post-ups, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.posts), per: 1 }) },
  { key: 'drives', label: 'Drives, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.drives), per: 1 }) },
  { key: 'fouls', label: 'Fouls, both sides', band: [9, 14], of: (r) => ({ n: both(r, (t) => t.fouls), per: 1 }) },
  ...(['shooting', 'drive', 'reach', 'rebound', 'charge'] as const).map(
    (k): Measure => ({ key: `foul-${k}`, label: `Fouls: ${k}, both sides`, band: null, of: (r) => ({ n: both(r, (t) => t.foulsBy[k]), per: 1 }) }),
  ),
  { key: 'fta', label: 'Free throws attempted, both sides', band: [7, 12], of: (r) => ({ n: both(r, (t) => t.freeTaken), per: 1 }) },
  { key: 'ftPct', label: 'Free throws made, %', band: [68, 78], of: (r) => share(r, (t) => t.freeMade, (t) => t.freeTaken) },
  { key: 'andOnes', label: 'And ones, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.andOnes), per: 1 }) },
  { key: 'foulOuts', label: 'Men fouled out, both sides', band: [0, 0.15], of: (r) => ({ n: both(r, (t) => t.fouledOut), per: 1 }) },
  { key: 'subs', label: 'Substitutions, both sides', band: null, of: (r) => ({ n: both(r, (t) => t.subs), per: 1 }) },
  { key: 'starters', label: 'Starters\' share of the minutes, %', band: null, of: (r) => ({ n: 100 * sum(r.men.filter((m) => m.starter).map((m) => m.played)), per: sum(r.men.map((m) => m.played)) }) },
  { key: 'legs', label: 'Legs on the floor, average', band: null, of: (r) => ({ n: r.legs.home + r.legs.away, per: 2 }) },
  { key: 'legsEnd', label: 'Starters\' legs at full time', band: null, of: (r) => ({ n: sum(r.men.filter((m) => m.starter).map((m) => m.legs)), per: 10 }) },
  { key: 'homeFg', label: 'Field goals made, home, %', band: null, of: (r) => ({ n: 100 * shooting(r.totals.home).made, per: taken(r.totals.home) }) },
  { key: 'awayFg', label: 'Field goals made, away, %', band: null, of: (r) => ({ n: 100 * shooting(r.totals.away).made, per: taken(r.totals.away) }) },
  { key: 'homeThree', label: 'Threes made, home, %', band: null, of: (r) => ({ n: 100 * shooting(r.totals.home, THREES).made, per: shooting(r.totals.home, THREES).taken }) },
  { key: 'homeEdge', label: 'Home margin, points', band: null, of: (r) => ({ n: r.score.home - r.score.away, per: 1 }) },
  { key: 'gap', label: 'Final margin, average, points', band: null, of: (r) => ({ n: Math.abs(r.score.home - r.score.away), per: 1 }) },
  { key: 'close', label: 'Margin of 5 or fewer, % of matches', band: [45, 55], of: (r) => ({ n: Math.abs(r.score.home - r.score.away) <= 5 ? 100 : 0, per: 1 }) },
  { key: 'level', label: 'Level after four quarters (overtime), % of matches', band: [4, 7], of: (r) => ({ n: r.score.home === r.score.away || r.periods.home.length > HOOPS.match.quarters ? 100 : 0, per: 1 }) },
  { key: 'decided', label: 'Home wins, % of matches not level', band: null, of: (r) => ({ n: r.score.home > r.score.away ? 100 : 0, per: r.score.home === r.score.away ? 0 : 1 }) },
  { key: 'home', label: 'Home wins, % of matches', band: null, of: (r) => ({ n: r.score.home > r.score.away ? 100 : 0, per: 1 }) },
  { key: 'real', label: 'Seconds to watch, stoppages in', band: null, of: (r) => ({ n: r.ticks / 20, per: 1 }) },
];

/** A ratio's value over all the matches, and its standard error from how far each match sits off it. */
function ratio(xs: readonly { n: number; per: number }[]): Stat {
  const per = xs.reduce((a, x) => a + x.per, 0);
  const mean = per ? xs.reduce((a, x) => a + x.n, 0) / per : 0;
  const each = per / xs.length;
  return { mean, se: each ? stat(xs.map((x) => (x.n - mean * x.per) / each)).se : 0 };
}

/** How lucky the home side's shots were, points: each unfouled, unblocked shot's points less its chance's worth, home less away. Nought on average. */
export function shotLuck(r: HoopsResult): number {
  let luck = 0;
  let up: HoopsResult['events'][number] | null = null;
  for (const e of r.events) {
    if (e.kind === 'shot') up = e.fouled ? null : e;
    else if (e.kind === 'block') up = null;
    else if (up && !e.free && (e.kind === 'make' || e.kind === 'miss')) {
      luck += (up.side === 'home' ? 1 : -1) * up.points! * ((e.kind === 'make' ? 1 : 0) - up.chance!);
      up = null;
    }
  }
  return luck;
}

/**
 * The mean of `ys` with the part `luck` explains taken out. `luck` averages nought over enough matches, so
 * the answer is the same one, only surer (a control variate): a margin is as sure as from nearly three times the matches, a win share from half as many again.
 */
function lessLuck(ys: readonly number[], luck: readonly number[]): Stat {
  const [y, x] = [stat(ys).mean, stat(luck).mean];
  const varx = luck.reduce((a, l) => a + (l - x) ** 2, 0);
  const k = varx > 0 ? luck.reduce((a, l, i) => a + (l - x) * (ys[i]! - y), 0) / varx : 0;
  return stat(ys.map((v, i) => v - k * luck[i]!));
}

/** The two that say who is better, with the luck of the shots taken out. */
export const FAIR = [
  { key: 'homeFair', label: 'Home wins, shot luck out, %', of: (r: HoopsResult) => (r.score.home > r.score.away ? 100 : 0) },
  { key: 'edgeFair', label: 'Home margin, shot luck out, points', of: (r: HoopsResult) => r.score.home - r.score.away },
] as const;

/** One starter's box score, a match (the scenario's `man`). */
type HisLine = PlayerLine & { played: number };
const MAN: readonly { key: string; label: string; of(l: HisLine): { n: number; per: number } }[] = [
  { key: 'man-minutes', label: 'His minutes', of: (l) => ({ n: l.played / 60, per: 1 }) },
  { key: 'man-points', label: 'His points', of: (l) => ({ n: l.points, per: 1 }) },
  { key: 'man-fg', label: 'His field goals made, %', of: (l) => ({ n: 100 * l.shotsMade, per: l.shotsTaken }) },
  { key: 'man-shots', label: 'His shots', of: (l) => ({ n: l.shotsTaken, per: 1 }) },
  { key: 'man-rebounds', label: 'His rebounds', of: (l) => ({ n: l.rebounds, per: 1 }) },
  { key: 'man-assists', label: 'His assists', of: (l) => ({ n: l.assists, per: 1 }) },
  { key: 'man-steals', label: 'His steals and blocks', of: (l) => ({ n: l.steals + l.blocks, per: 1 }) },
  { key: 'man-lost', label: 'His turnovers', of: (l) => ({ n: l.turnovers, per: 1 }) },
];

/** Each home man against his minutes, seconds a match, over the matches he saw out: not fouled out or hurt (the scenario's `minutes`). */
const PLAN = Array.from({ length: 10 }, (_, i) => ({ key: `plan-${i}`, label: `${i < 5 ? 'Starting' : 'Bench'} ${POSITIONS[i % 5]}: seconds over his minutes` }));
const offPlan = (results: readonly HoopsResult[], minutes: readonly number[]): [string, Stat][] =>
  minutesPlan(minutes).map((due, i) => {
    const seen = results.filter((r) => r.players[i]!.fouls < HOOPS.foul.out && !r.injuries.some((h) => h.id === i));
    return [PLAN[i]!.key, stat(seen.map((r) => r.men[i]!.played - due))];
  });

export interface HoopsCell {
  variant: string;
  scenario: string;
  ms: number;
  seeds: number;
  stats: Record<string, Stat>;
}

export function measureMatches(results: readonly HoopsResult[], man?: Position, minutes?: readonly number[]): Record<string, Stat> {
  const luck = results.map(shotLuck);
  const at = man ? POSITIONS.indexOf(man) : 0;
  const his = man ? results.map((r) => ({ ...r.players[at]!, played: r.men[at]!.played })) : [];
  return Object.fromEntries([...MEASURES.map((m) => [m.key, ratio(results.map((r) => m.of(r)))]), ...FAIR.map((m) => [m.key, lessLuck(results.map(m.of), luck)]), ...(man ? MAN.map((m) => [m.key, ratio(his.map((l) => m.of(l)))]) : []), ...(minutes ? offPlan(results, minutes) : [])]);
}

export function measureHoopsCell(cell: Cell<HoopsScenario>, plan: HoopsPlan): HoopsCell {
  const t0 = Date.now();
  const undo = applyHoops(cell.variant.tuning ?? {});
  try {
    const first = plan.seedStart ?? 1;
    const results = Array.from({ length: plan.seeds }, (_, i) => {
      const s = sidesFor(cell.scenario, first + i);
      return runMatch(s.home, s.away, { seed: first + i });
    });
    return { variant: cell.variant.name, scenario: cell.scenario.name, ms: Date.now() - t0, seeds: plan.seeds, stats: measureMatches(results, cell.scenario.man, cell.scenario.minutes) };
  } finally {
    undo();
  }
}

export const inBand = (v: number, band: readonly [number, number] | null): boolean | null => (band ? v >= band[0] && v <= band[1] : null);

export function hoopsReport(input: { plan: HoopsPlan; meta: Record<string, string>; results: readonly HoopsCell[] }): string {
  const { plan, meta, results } = input;
  const out = [`# ${plan.name}`, '', ...(plan.description ? [plan.description, ''] : []), `${plan.seeds} matches a cell. ${Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join(' · ')}`, ''];
  for (const sc of plan.scenarios) {
    const rows = results.filter((r) => r.scenario === sc.name);
    const base = rows.find((r) => r.variant === 'baseline');
    if (!rows.length) continue;
    out.push(`## ${sc.name}`, '', `| Measure | Band | ${rows.map((r) => r.variant).join(' | ')} |`, `|---|---|${rows.map(() => '---').join('|')}|`);
    for (const m of [...MEASURES, ...[...FAIR, ...(sc.man ? MAN : []), ...(sc.minutes ? PLAN : [])].map((f) => ({ ...f, band: null }))]) {
      const cells = rows.map((r) => {
        const s = r.stats[m.key]!;
        const ok = inBand(s.mean, m.band);
        const d = base && r !== base ? ` (${delta(s, base.stats[m.key]!, r.seeds >= MIN_SEEDS_TO_FLAG)})` : ` ±${s.se.toFixed(1)}`;
        return `${s.mean.toFixed(m.key === 'foulOuts' ? 2 : 1)}${d}${ok === null ? '' : ok ? ' ✓' : ' ✗'}`;
      });
      out.push(`| ${m.label} | ${m.band ? `${m.band[0]}–${m.band[1]}` : ''} | ${cells.join(' | ')} |`);
    }
    out.push('');
  }
  return out.join('\n');
}
