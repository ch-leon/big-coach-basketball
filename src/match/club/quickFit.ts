// src/match/club/quickFit.ts — checks the quick score rival fixtures get (systems/fixtures.ts
// `cheapSimScore`) against the match itself: the same pairs of clubs, played both ways, by how much
// stronger one is. `npm run quick-fit -- --matches 500 --jobs 4` prints the table; docs/specs/
// basketball-live-match.md §13 keeps the last one.
import type { RivalClub } from '../../core/state';
import { cheapSimScore } from '../../systems/fixtures';
import { makeRng } from '../../utils/rng';
import { runMatch } from './match';
import { teamSheetFromRival } from './sheets';

/** The gaps in strength looked at: level, then the stronger side at home. */
export const GAPS = [0, 10, 20, 30] as const;

/** One pair: the stronger side's margin, and both sides' points together. */
export interface Played {
  gap: number;
  live: { margin: number; points: number };
  quick: { margin: number; points: number };
}

const club = (id: string, strength: number): RivalClub => ({ id, name: id, colors: ['#111111', '#eeeeee'], strength } as RivalClub);

/** Pair `n` at `gap`, around strength 60, played both ways. Every other pair the stronger side is away. */
export function playPair(gap: number, n: number): Played {
  const strong = club(`s${n}`, 60 + gap / 2), weak = club(`w${n}`, 60 - gap / 2);
  const flip = n % 2 === 1;
  const home = flip ? weak : strong, away = flip ? strong : weak;
  const real = runMatch(teamSheetFromRival(home), teamSheetFromRival(away), { seed: n + 1, injuryRate: 0 });
  const quick = cheapSimScore(home, away, makeRng(n + 1));
  const of = (r: { homeScore: number; awayScore: number }): Played['live'] => ({ margin: (r.homeScore - r.awayScore) * (flip ? -1 : 1), points: r.homeScore + r.awayScore });
  return { gap, live: of(real), quick: of(quick) };
}

export interface FitLine {
  /** Matches the stronger side won, %; its average margin; how far a margin strays from that; both sides' points. */
  wins: number;
  margin: number;
  spread: number;
  points: number;
}
export function fitLine(rows: readonly { margin: number; points: number }[]): FitLine {
  const mean = (f: (r: (typeof rows)[number]) => number): number => rows.reduce((a, r) => a + f(r), 0) / rows.length;
  const margin = mean((r) => r.margin);
  return { wins: 100 * mean((r) => (r.margin > 0 ? 1 : 0)), margin, spread: Math.sqrt(mean((r) => (r.margin - margin) ** 2)), points: mean((r) => r.points) };
}
