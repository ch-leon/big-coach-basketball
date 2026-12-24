// src/data/promises.ts — promised minutes (docs/specs/basketball-club-features.md §3): a man signs or
// renews as a Starter, a Rotation man or a Prospect. A bigger role costs less salary and more of the
// match. His share of his last league matches says whether the coach has kept his word. The numbers and
// the rule; systems/promises.ts keeps the matches and reads the coach's plan.
// Unrelated to the mini mission's promised starts (systems/miniMissions/promises.ts).
import type { Player } from '../core/state';

export const ROLES = ['starter', 'rotation', 'prospect'] as const;
export type Role = (typeof ROLES)[number];

export const PROMISES = {
  /**
   * The least share of the match each role is promised, %. 0 is no promise. Set from real seasons
   * (`npm run qa:promises`): on Standard a starter plays about 73 and a bench man about 26, on Tight
   * a bench man about 20, on Deep a starter about 57.
   */
  share: { starter: 55, rotation: 20, prospect: 0 } as Readonly<Record<Role, number>>,
  /** A plan is safe this many points of share over the promise: whistles, fouls and tired legs move a match either way. */
  margin: 3,
  /** The salary he asks, times this. A Prospect of `youngAge` or less asks nothing extra. */
  salary: { starter: 0.92, rotation: 1, prospect: 1.05 } as Readonly<Record<Role, number>>,
  youngAge: 21,
  /** Judged over his last `window` league matches he was available for, and not before `least` of them. */
  window: 5,
  least: 3,
  /** Morale a week while it is kept, and while it is broken. */
  kept: 1,
  broken: -3,
  /** Broken when he comes to renew: his ask, times this. */
  brokenAsk: 1.15,
};

/** Whether a plan that gives him `planned`, %, is likely to keep a promise of `promised`. */
export const planKeeps = (planned: number, promised: number): boolean => planned >= promised + PROMISES.margin;

export const ROLE_NAMES: Readonly<Record<Role, string>> = { starter: 'Starter', rotation: 'Rotation', prospect: 'Prospect' };

/** What the role is worth to him, in a few words. */
export const roleTerms = (role: Role): string => (PROMISES.share[role] ? `${PROMISES.share[role]}%+ of the match` : 'No promise');

/** `salary` as he asks it in `role`, to the nearest 100 as every salary is. No role is the plain quote. */
export function roleSalary(salary: number, age: number, role?: Role): number {
  if (!role || (role === 'prospect' && age <= PROMISES.youngAge)) return salary;
  return Math.round(salary * PROMISES.salary[role] / 100) * 100;
}

type Judged = Pick<Player, 'deal' | 'recentMinutes'>;

/** The share he plays, %, over the matches that count. Null before enough of them are in. */
export function recentShare(p: Pick<Player, 'recentMinutes'>): number | null {
  const log = p.recentMinutes ?? [];
  return log.length < PROMISES.least ? null : Math.round(log.reduce((n, s) => n + s, 0) / log.length);
}

export interface PromiseState {
  role: Role;
  /** The least he was promised, %. */
  promised: number;
  /** What he plays, %, or null when it is too early to say. */
  playing: number | null;
  state: 'early' | 'kept' | 'broken';
}

/** Where the promise in his current deal stands. Null when he was promised no minutes. */
export function promiseState(p: Judged): PromiseState | null {
  const role = p.deal?.promise;
  if (!role || !PROMISES.share[role]) return null;
  const promised = PROMISES.share[role], playing = recentShare(p);
  return { role, promised, playing, state: playing === null ? 'early' : playing >= promised ? 'kept' : 'broken' };
}

/** What his promise does to his morale this week. */
export function promiseMorale(p: Judged): number {
  const state = promiseState(p)?.state;
  return state === 'kept' ? PROMISES.kept : state === 'broken' ? PROMISES.broken : 0;
}

/** Without the matches behind him: a new deal, or a new club, is judged on what comes next. */
export function forgetMinutes<P extends Pick<Player, 'recentMinutes'>>(p: P): P {
  if (!p.recentMinutes) return p;
  const { recentMinutes: _, ...rest } = p;
  return rest as P;
}

/** As he joins another club: what was said here, and the matches behind him, stay here. */
export function forgetPromise<P extends Pick<Player, 'deal' | 'recentMinutes'>>(p: P): P {
  const left = forgetMinutes(p);
  if (!left.deal?.promise && !left.deal?.renewal?.promise) return left;
  const { promise: _, renewal, ...deal } = left.deal;
  if (!renewal) return { ...left, deal };
  const { promise: _next, ...next } = renewal;
  return { ...left, deal: { ...deal, renewal: next } };
}
