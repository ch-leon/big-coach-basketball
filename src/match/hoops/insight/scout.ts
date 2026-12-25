// src/match/hoops/insight/scout.ts — the scout report: two team sheets in, what a coach
// should know before the tip out. Pure, no dice and no words (view/scoutCard.ts has
// those). Everything it says has been checked against played matches by scoutCheck.ts,
// and what turned out to predict nothing is not here.
import { HOOPS } from '../knobs';
import type { Plan } from '../tactics';
import type { HoopsPlayerSheet, HoopsTeamSheet, Position, StatKey } from '../sheets';

export type AreaKey = 'speed' | 'inside';

/** What a side can be better at: one stat, over the starters whose job it is. Shooting and Handling were tried, and a lead in them was too faint to call. */
export const AREAS: Readonly<Record<AreaKey, { stat: StatKey; who: readonly Position[] }>> = {
  speed: { stat: 'speed', who: ['PG', 'SG', 'SF', 'PF', 'C'] },
  inside: { stat: 'strength', who: ['SF', 'PF', 'C'] },
};
const KEYS = Object.keys(AREAS) as AreaKey[];

export const SCOUT = {
  /** Opposite numbers this many cm apart are a mismatch. */
  mismatch: 6,
  /** A side this many rating points ahead in an area is better at it. */
  ahead: 6,
} as const;

/** Who shoots from outside, besides the point guard. */
const OUTSIDE: readonly Position[] = ['SG', 'SF', 'PF'];

/** An area one side is ahead in, and both sides' ratings: the mean of its stat over its men, 1 to 100. */
export interface AreaEdge {
  key: AreaKey;
  us: number;
  them: number;
}
export interface HeightGap {
  /** Which side has the taller man, and the two of them. */
  taller: 'us' | 'them';
  us: HoopsPlayerSheet;
  them: HoopsPlayerSheet;
  cm: number;
}
/** How much the scout knows: 0 what anyone can see, 1 who scores, 2 how they play, 3 what they do when behind. */
export type ScoutDetail = 0 | 1 | 2 | 3;

export interface ScoutReport {
  /** The man of theirs who will score most; null when the scout does not know. */
  scorer: HoopsPlayerSheet | null;
  /** Of the rest who shoot from outside, the one to stay close to; null with the scorer. */
  shooter: HoopsPlayerSheet | null;
  /** What they run at each end; null when the scout does not know. */
  plan: Plan | null;
  /** What they turn to at a break they reach `by` or more points behind; null when the scout does not know, or they have no other plan. */
  turns: (Plan & { by: number }) | null;
  /** What a side behind late does (endgame.ts), and our best man at the line for when they foul; null when the scout does not know. */
  behind: { threeFrom: number; foulFrom: number; atLine: HoopsPlayerSheet } | null;
  /** The biggest gap between opposite numbers, either way; null when nobody towers over anybody. */
  height: HeightGap | null;
  /** What we are furthest ahead in, and what they are; null when it is too little to matter. */
  ours: AreaEdge | null;
  theirs: AreaEdge | null;
}

/** The first of the highest: sheets come in position order, so a tie goes to the smaller man. */
const top = <T>(xs: readonly T[], of: (x: T) => number): T => xs.reduce((a, x) => (of(x) > of(a) ? x : a));

export function areaRating(t: HoopsTeamSheet, key: AreaKey): number {
  const { stat, who } = AREAS[key];
  const men = t.players.filter((p) => who.includes(p.pos));
  return men.reduce((a, p) => a + p.stats[stat], 0) / men.length;
}

/** What `a` is furthest ahead of `b` in. */
function lead(a: HoopsTeamSheet, b: HoopsTeamSheet): AreaKey | null {
  const by = (key: AreaKey): number => areaRating(a, key) - areaRating(b, key);
  const best = top(KEYS, by);
  return by(best) >= SCOUT.ahead ? best : null;
}

export function areaEdges(us: HoopsTeamSheet, them: HoopsTeamSheet): Pick<ScoutReport, 'ours' | 'theirs'> {
  const edge = (key: AreaKey | null): AreaEdge | null => key && { key, us: areaRating(us, key), them: areaRating(them, key) };
  return { ours: edge(lead(us, them)), theirs: edge(lead(them, us)) };
}

/** The point guard, who has the ball most. Not even a team-mate who shoots 30 better can be counted on to outscore him. */
export function bestScorer(t: HoopsTeamSheet): HoopsPlayerSheet {
  return t.players.find((p) => p.pos === 'PG')!;
}

export function bestShooter(t: HoopsTeamSheet): HoopsPlayerSheet {
  return top(t.players.filter((p) => OUTSIDE.includes(p.pos)), (p) => p.stats.shooting);
}

export function heightGap(us: HoopsTeamSheet, them: HoopsTeamSheet): HeightGap | null {
  const pairs = us.players.map((p, i) => ({ us: p, them: them.players[i]!, cm: p.heightCm - them.players[i]!.heightCm }));
  const g = top(pairs, (x) => Math.abs(x.cm));
  return Math.abs(g.cm) < SCOUT.mismatch ? null : { taller: g.cm > 0 ? 'us' : 'them', us: g.us, them: g.them, cm: Math.abs(g.cm) };
}

export function scoutReport(us: HoopsTeamSheet, them: HoopsTeamSheet, detail: ScoutDetail = 1): ScoutReport {
  const { threeFrom, foulFrom } = HOOPS.endgame;
  return {
    scorer: detail >= 1 ? bestScorer(them) : null, shooter: detail >= 1 ? bestShooter(them) : null,
    plan: detail >= 2 ? { offence: them.offence ?? 'balanced', defence: them.defence ?? 'man' } : null,
    turns: detail >= 3 && them.behind ? { offence: them.offence, defence: them.defence, ...them.behind } : null,
    behind: detail >= 3 ? { threeFrom, foulFrom, atLine: top(us.players, (p) => p.stats.shooting) } : null,
    height: heightGap(us, them), ...areaEdges(us, them),
  };
}
