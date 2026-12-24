// src/match/hoops/words/teamNames.ts — what to call a side where there is no room for all of
// its name: on the scoreboard, and in a headline. Pure, so a match with nobody watching can use it.
import type { Side } from '../court';

/** The most letters of a name the board shows whole. */
export const BOARD_NAME = 14;

/** What to call two sides where there is no room for all of it: `Redcliffe Reapers` is `Reapers`, unless the other side are Reapers too. */
export function boardNames(teams: Readonly<Record<Side, string>>): Record<Side, string> {
  const fits = (s: string): boolean => s.length <= BOARD_NAME;
  const words = (s: string): string[] => s.trim().split(/\s+/);
  const last = (s: string): string => {
    if (fits(s)) return s;
    const w = words(s);
    const end = w[w.length - 1]!;
    // `Echidnas FC`, not `FC`.
    const two = w.slice(-2).join(' ');
    return end.length <= 3 && fits(two) ? two : end;
  };
  const first = (s: string): string => (fits(s) ? s : words(s)[0]!);
  for (const cut of [last, first]) {
    const out = { home: cut(teams.home), away: cut(teams.away) };
    if (out.home.toLowerCase() !== out.away.toLowerCase()) return out;
  }
  return { ...teams };
}

/** What the paper calls them: `Dubbo Diggers` are `Diggers` and `Live Test FC` are `Test FC`, unless both would be the same. */
export function paperNames(teams: Readonly<Record<Side, string>>): Record<Side, string> {
  const nickname = (s: string): string => {
    const w = s.trim().split(/\s+/);
    return w.slice(w[w.length - 1]!.length <= 3 ? -2 : -1).join(' ');
  };
  const out = { home: nickname(teams.home), away: nickname(teams.away) };
  return out.home.toLowerCase() === out.away.toLowerCase() ? { ...teams } : out;
}
