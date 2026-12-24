// src/ui/matchSummary.ts — a finished match in a line or two, for the full-time card and the
// report. Read off the result alone: the quarters, the lead and the best man. No dice.
import { shortName } from '../match/club/sheets';
import type { MatchResult } from '../sim/events';

export interface SummarySide {
  id: string;
  /** The club's nickname, as the card uses it. */
  short: string;
}

const QUARTER = ['first quarter', 'second quarter', 'third quarter', 'last quarter'] as const;
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The biggest lead each side had, points. */
export function biggestLeads(result: Pick<MatchResult, 'events'>): { home: number; away: number } {
  const out = { home: 0, away: 0 };
  for (const e of result.events) {
    if (!e.score) continue;
    const by = e.score[0] - e.score[1];
    out.home = Math.max(out.home, by);
    out.away = Math.max(out.away, -by);
  }
  return out;
}

/** The story of it, most telling first: how it was won, the quarter that did it, and who. */
export function matchSummary(result: MatchResult, home: SummarySide, away: SummarySide): string[] {
  const { homeScore, awayScore, periods } = result;
  const homeWon = homeScore > awayScore;
  const [won, lost] = homeWon ? [home, away] : [away, home];
  const margin = Math.abs(homeScore - awayScore);
  const mine = homeWon ? periods.home : periods.away;
  const theirs = homeWon ? periods.away : periods.home;
  const overtimes = Math.max(0, periods.home.length - 4);
  const deficit = biggestLeads(result)[homeWon ? 'away' : 'home'];
  const half = sum(mine.slice(0, 2)) - sum(theirs.slice(0, 2));
  const three = sum(mine.slice(0, 3)) - sum(theirs.slice(0, 3));
  const out: string[] = [];
  if (overtimes) out.push(`${won.short} got there in ${overtimes > 1 ? `overtime number ${overtimes}` : 'overtime'}, by ${margin}.`);
  else if (deficit >= 8) out.push(`${won.short} were down by ${deficit} and still won it. ${lost.short} won’t want to talk about it.`);
  else if (three <= 0 && margin > 0) out.push(`${won.short} trailed or were level after three quarters, then won the last ${mine[3]}–${theirs[3]}.`);
  else if (margin <= 3) out.push(`${won.short} hung on by ${margin}. Nobody sat down for the last minute.`);
  else if (half >= 10) out.push(`${won.short} were ${half} up at half-time and never looked back.`);
  else if (margin >= 15) out.push(`${won.short} ran away with it by ${margin}.`);
  else out.push(`${won.short} got the job done by ${margin}.`);

  // The quarter that did it, unless the first line was about it.
  const swings = mine.slice(0, 4).map((p, i) => p - theirs[i]!);
  const best = swings.indexOf(Math.max(...swings));
  if (swings[best]! >= 6 && !out[0]!.includes('won the last')) out.push(`They won the ${QUARTER[best]} ${mine[best]}–${theirs[best]}.`);

  const top = [...result.players].filter((p) => p.points > 0).sort((a, b) => b.points - a.points || b.score - a.score)[0];
  if (top) {
    const more = [...(top.rebounds >= 5 ? [plural(top.rebounds, 'rebound')] : []), ...(top.assists >= 4 ? [plural(top.assists, 'assist')] : [])];
    out.push(`${shortName(top.name)} (${top.teamId === home.id ? home.short : away.short}) top-scored with ${top.points}${more.length ? `, plus ${more.join(' and ')}` : ''}.`);
  }
  return out;
}
