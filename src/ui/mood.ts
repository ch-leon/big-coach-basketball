// src/ui/mood.ts — a player's mood in words (docs/specs/basketball-club-features.md §3): his morale as
// a word, then why, worst first. The numbers behind each reason are systems/morale.ts and data/promises.ts.
import { MORALE } from '../config';
import type { GameState, Player } from '../core/state';
import { marketWage } from '../data/player';
import { promiseState, type PromiseState } from '../data/promises';
import { leagueSeasonView } from '../systems/leagueSeasonView';
import { fmtMoney } from '../utils/money';

/** Morale in a word: 70+ happy, 50+ content, 30+ unsettled, 15+ unhappy, else filthy. */
export function moraleWord(m: number): string {
  return m >= 70 ? 'Happy' : m >= 50 ? 'Content' : m >= 30 ? 'Unsettled' : m >= 15 ? 'Unhappy' : 'Filthy';
}

/** The club's run of results this season: 3 is three wins on end, −2 two losses. Trials don't count. */
export function resultRun(state: GameState): number {
  const id = state.clubId;
  const view = state.competitions ? leagueSeasonView(state) : null;
  const wins = view
    ? view.fixtures.filter((f) => f.status === 'completed' && f.stageKind !== 'exhibition' && [f.fixture.homeId, f.fixture.awayId].includes(id))
      .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0)).map((f) => f.winnerId === id)
    : state.league.fixtures.filter((f) => f.result && f.round > 0 && [f.homeId, f.awayId].includes(id)).sort((a, b) => a.round - b.round)
      .map((f) => (f.result!.homeScore > f.result!.awayScore) === (f.homeId === id));
  const last = wins[wins.length - 1];
  if (last === undefined) return 0;
  let run = 0;
  for (let i = wins.length - 1; i >= 0 && wins[i] === last; i--) run++;
  return last ? run : -run;
}

const COUNTS = ['two', 'three', 'four', 'five'];
const inARow = (n: number): string => `${COUNTS[n - 2] ?? n} in a row`;
const wasPromised = (p: PromiseState): string => (p.role === 'starter' ? 'a start' : `${p.promised}% of the match`);

/** Why he feels as he does, worst first. `run` is the club's run of results (resultRun). */
export function moodReasons(p: Player, run = 0): string[] {
  const out: string[] = [];
  const promise = promiseState(p);
  if (promise?.state === 'broken') out.push(`Promised ${wasPromised(promise)}, playing ${promise.playing}%`);
  if (run <= -2) out.push(`Lost ${inARow(-run)}`);
  const market = marketWage(p);
  if (p.wage < market * MORALE.LOW_PAY_RATIO) out.push(`Paid under the market (${fmtMoney(p.wage)} v ${fmtMoney(market)}/wk)`);
  if (p.contractWeeks <= MORALE.EXPIRING_WEEKS) out.push('Contract running down');
  if (p.injuredWeeks > 0) out.push('Injured');
  if ((p.suspendedWeeks ?? 0) > 0) out.push('Suspended');
  if (run >= 2) out.push(`Won ${inARow(run)}`);
  if (promise?.state === 'kept') out.push(`Promised ${wasPromised(promise)}, playing ${promise.playing}%`);
  return out;
}

/** "Unsettled. Promised a start, playing 31%. Lost three in a row." */
export const moodText = (word: string, reasons: readonly string[]): string => [word, ...reasons].map((t) => `${t}.`).join(' ');

/** What his deal promises: "Promised a start: 55% or more of the match, over his last five." Null when no minutes were. */
export function promiseText(p: Player): string | null {
  const promise = promiseState(p);
  if (!promise) return null;
  const when = promise.state === 'early' ? 'judged after three league matches' : 'over his last five league matches';
  return `Promised ${promise.role === 'starter' ? 'a start' : 'Rotation minutes'}: ${promise.promised}% or more of the match, ${when}.`;
}
