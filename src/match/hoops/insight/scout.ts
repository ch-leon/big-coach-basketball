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
  /** A best and a worst area this close, in rating points, are neither. */
  apart: 3,
} as const;

export interface AreaRating {
  key: AreaKey;
  /** The mean of its stat over its men, 1 to 100. */
  rating: number;
}
export interface SideAreas {
  best: AreaRating;
  worst: AreaRating;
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
  /** Each side's own best and worst; null for a side with nothing between them. */
  us: SideAreas | null;
  them: SideAreas | null;
}

/** The first of the highest: sheets come in position order, so a tie goes to the smaller man. */
const top = <T>(xs: readonly T[], of: (x: T) => number): T => xs.reduce((a, x) => (of(x) > of(a) ? x : a));

export function areaRating(t: HoopsTeamSheet, key: AreaKey): number {
  const { stat, who } = AREAS[key];
  const men = t.players.filter((p) => who.includes(p.pos));
  return men.reduce((a, p) => a + p.stats[stat], 0) / men.length;
}

export function sideAreas(t: HoopsTeamSheet): SideAreas | null {
  const all = KEYS.map((key) => ({ key, rating: areaRating(t, key) }));
  const best = top(all, (a) => a.rating);
  const worst = top(all, (a) => -a.rating);
  return best.rating - worst.rating >= SCOUT.apart ? { best, worst } : null;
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
  return { scorer, shooter: bestShooter(them, scorer), height: heightGap(us, them), us: sideAreas(us), them: sideAreas(them) };
}
