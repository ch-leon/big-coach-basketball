// src/match/hoops/insight/scout.ts — the scout report: two team sheets in, what a coach
// should know before the tip out. Pure, no dice and no words (view/scoutCard.ts has
// those). Everything it says has been checked against played matches by scoutCheck.ts,
// and what turned out to predict nothing is not here.
import type { HoopsPlayerSheet, HoopsTeamSheet, Position, StatKey } from '../sheets';

export type AreaKey = 'shooting' | 'handling' | 'speed' | 'inside';

/** What a side is good or bad at: one stat, over the starters whose job it is. */
export const AREAS: Readonly<Record<AreaKey, { stat: StatKey; who: readonly Position[] }>> = {
  shooting: { stat: 'shooting', who: ['PG', 'SG', 'SF', 'PF'] },
  handling: { stat: 'handling', who: ['PG', 'SG'] },
  speed: { stat: 'speed', who: ['PG', 'SG', 'SF', 'PF', 'C'] },
  inside: { stat: 'strength', who: ['SF', 'PF', 'C'] },
};
const KEYS = Object.keys(AREAS) as AreaKey[];

export const SCOUT = {
  /** The point guard has the ball, and scores about twice what anyone else does: worth this many points of Shooting when picking the man who scores most. */
  ball: 30,
  /** Opposite numbers this many cm apart are a mismatch. */
  mismatch: 6,
  /** A side this many rating points ahead in an area is better at it. Less than that does not show in a match. */
  ahead: 6,
} as const;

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
export interface ScoutReport {
  /** The man of theirs who will score most. */
  scorer: HoopsPlayerSheet;
  /** Of the rest who shoot from outside, the one to stay close to. */
  shooter: HoopsPlayerSheet;
  /** The biggest gap between opposite numbers, either way; null when nobody towers over anybody. */
  height: HeightGap | null;
  /** What we are furthest ahead in, which is their worst area against us, and what they are; null when it is too little to matter. */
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

export function bestScorer(t: HoopsTeamSheet): HoopsPlayerSheet {
  return top(t.players, (p) => p.stats.shooting + (p.pos === 'PG' ? SCOUT.ball : 0));
}

export function bestShooter(t: HoopsTeamSheet, but: HoopsPlayerSheet): HoopsPlayerSheet {
  return top(t.players.filter((p) => p !== but && AREAS.shooting.who.includes(p.pos)), (p) => p.stats.shooting);
}

export function heightGap(us: HoopsTeamSheet, them: HoopsTeamSheet): HeightGap | null {
  const pairs = us.players.map((p, i) => ({ us: p, them: them.players[i]!, cm: p.heightCm - them.players[i]!.heightCm }));
  const g = top(pairs, (x) => Math.abs(x.cm));
  return Math.abs(g.cm) < SCOUT.mismatch ? null : { taller: g.cm > 0 ? 'us' : 'them', us: g.us, them: g.them, cm: Math.abs(g.cm) };
}

export function scoutReport(us: HoopsTeamSheet, them: HoopsTeamSheet): ScoutReport {
  const scorer = bestScorer(them);
  return { scorer, shooter: bestShooter(them, scorer), height: heightGap(us, them), ...areaEdges(us, them) };
}
