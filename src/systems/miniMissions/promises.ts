// #1777. The player's side of Give me three games, for when his renewal comes
// up. Words only: read from the mission history, so nothing is saved, priced or
// rolled here. The mission's own ending decides which way he remembers it.
import type { GameState } from '../../core/state';
import type { MiniMissionResult } from '../../data/miniMissions';
import { COACH_ENDED, COACH_ENDED_ABSENT, MISSED_START } from './progress';

export type PromiseOutcome = 'kept' | 'broken' | 'interrupted';
export interface StartsPromise {
  playerId: string; outcome: PromiseOutcome; season: number;
  /** The week it ended, when that season's calendar is still on file. */
  week?: number;
}

const WORDS: Record<PromiseOutcome, { line: string; short: string }> = {
  kept: { line: "You gave me the three games you promised. I haven't forgotten.", short: 'You kept your word' },
  broken: { line: "You promised me three games in my spot. Didn't happen.", short: 'You broke your word' },
  interrupted: { line: "Those three games you promised got cut short. That's basketball. No hard feelings.", short: 'Three games, cut short' },
};

/** Only the coach's own call breaks it: he ran out of spare games, missed the
 * start he needed or called it off. Anything else that ends a run is bad luck,
 * including the general "too few dates" on results saved before #1777. */
function outcomeOf(r: MiniMissionResult): PromiseOutcome | undefined {
  if (r.phase === 'complete') return 'kept';
  if (r.reason.endsWith(' left the club.')) return;
  const last = r.log[r.log.length - 1];
  return r.reason === COACH_ENDED || r.reason === MISSED_START || last?.proof === 'miss' && r.reason === last.reason
    ? 'broken' : 'interrupted';
}

/** His latest finished promise among the results still on file (newest first). */
export function startsPromise(s: GameState, playerId: string): StartsPromise | undefined {
  const mine = (r: { terms: MiniMissionResult['terms'] } | null | undefined) =>
    r?.terms.kind === 'unhappyTalk' && r.terms.people[0].id === playerId;
  if (mine(s.miniMissions?.active)) return;
  const result = s.miniMissions?.results.find(mine);
  const outcome = result && outcomeOf(result);
  if (!outcome) return;
  const { season } = result.terms;
  const start = season === s.season ? s.competitions?.leagueCareer?.accepted?.startInterval
    : s.history.find(h => h.season === season)?.league?.startInterval;
  // Settlement dates an ending to its own week. Ending it by hand is dated to the last week settled.
  const byHand = result.reason === COACH_ENDED || result.reason === COACH_ENDED_ABSENT;
  return { playerId, outcome, season, ...(start === undefined ? {} : { week: result.closedAt - start + Number(byHand) }) };
}

export function promiseWords(p: StartsPromise): { line: string; when: string; short: string } {
  const { line, short } = WORDS[p.outcome];
  return { line: `“${line}”`, short, when: `Season ${p.season}${p.week === undefined ? '' : ` · Week ${p.week}`}` };
}
