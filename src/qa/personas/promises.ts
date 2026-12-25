// QA only (#96). A coach who promises what his squad can bear: his best five a start, the next five
// Rotation minutes. Counts how many of those promises a season of real matches lets him keep.
import { getState, setState, type GameState, type Player } from '../../core/state';
import { PROMISES, promiseState, recentShare, type Role } from '../../data/promises';
import type { Rotation } from '../../match/club/plans';
import { autoPick, setRotation } from '../../systems/lineup';
import { doItForMe } from '../../ui/screens/minutes';

/** The role his place in the squad's best ten earns him. */
export function sensibleRole(s: Pick<GameState, 'squad'>, p: Player): Role {
  const fit = (q: Player): Player => ({ ...q, injuredWeeks: 0, suspendedWeeks: 0 });
  const side = autoPick([...s.squad.filter((q) => q.id !== p.id), p].map(fit));
  return side.starters.includes(p.id) ? 'starter' : side.bench.includes(p.id) ? 'rotation' : 'prospect';
}

interface RoleTally {
  /** Times a promise was judged after a round, and how many of those it was kept. */
  judged: number; kept: number;
  /** The share he was playing at each judging, %. */
  shares: number[];
}
export type PromiseSeason = Record<'starter' | 'rotation', RoleTally> & { /** Mean morale of the promised men at the end. */ morale: number };

/** How the coach shares the minutes: a preset, or "Do it for me" on the board before every match. */
export type PromisePlan = Rotation | 'board';

export function createPromiseWatch(plan: PromisePlan) {
  const fresh = (): RoleTally => ({ judged: 0, kept: 0, shares: [] });
  let tally = { starter: fresh(), rotation: fresh() };
  return {
    /** Everyone with nothing said to him is told his role, and the coach picks his preset. */
    newSeason(): void {
      tally = { starter: fresh(), rotation: fresh() };
      const s = getState();
      setState({
        ...(plan === 'board' ? {} : { lineup: setRotation(s.lineup, plan) }),
        squad: s.squad.map((p) => (p.deal && !p.deal.promise ? { ...p, deal: { ...p.deal, promise: sensibleRole(s, p) } } : p)),
      });
    },
    /** With the side picked for the day. */
    beforeMatch(): void {
      if (plan === 'board') setState({ lineup: doItForMe(getState()) });
    },
    afterRound(): void {
      for (const p of getState().squad) {
        const promise = promiseState(p), share = recentShare(p);
        if (!promise || share === null || (promise.role !== 'starter' && promise.role !== 'rotation')) continue;
        const t = tally[promise.role];
        t.judged++;
        if (promise.state === 'kept') t.kept++;
        t.shares.push(share);
      }
    },
    season(): PromiseSeason {
      const men = getState().squad.filter((p) => PROMISES.share[p.deal?.promise ?? 'prospect'] > 0);
      return { ...tally, morale: Math.round(men.reduce((n, p) => n + p.morale, 0) / Math.max(1, men.length)) };
    },
  };
}
