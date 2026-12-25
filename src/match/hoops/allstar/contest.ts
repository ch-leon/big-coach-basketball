// src/match/hoops/allstar/contest.ts — either contest as the club sees it: who is in it, what the
// coach picks, and how it came out. Pure, so a week can settle one with nobody watching.
import { dunkContest, type Contestant } from './dunks';
import type { Tier } from './knobs';
import { shootout, type ThreePick } from './threes';

/** One night: its seed, the field, and which of them is the coach's man. */
export interface StarSetup {
  seed: number;
  field: readonly Contestant[];
  ours: number | null;
}
/** What the coach has picked so far. */
export type StarPicks = { event: 'dunk'; dunks: readonly Tier[] } | { event: 'threes'; threes: ThreePick | null };
export interface StarOutcome {
  /** The men, first to last. */
  places: readonly number[];
  /** By man. */
  totals: readonly number[];
}

/** A contest's outcome with whatever picks there are; `rest` has the coach's man finish it by himself. */
export function outcome(setup: StarSetup, picks: StarPicks, rest = false): StarOutcome | null {
  const c = picks.event === 'dunk' ? dunkContest(setup.seed, setup.field, setup.ours, picks.dunks, rest) : shootout(setup.seed, setup.field, setup.ours, picks.threes, rest);
  return c.places && { places: c.places, totals: c.totals };
}
