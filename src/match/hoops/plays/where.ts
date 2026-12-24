// src/match/hoops/plays/where.ts — where a set play wants each man now. positions.ts asks it for
// every attacker off the ball, so a play's shape holds while the ball is brought up and passed.
import { attackDir, fromBaseline } from '../court';
import { HOOPS } from '../knobs';
import type { HoopsPlayer, HoopsState, PlayRun } from '../state';
import type { Vec } from '../../core/vec';
import type { Job } from '../snapshot';
import { PLAYS, ROLES, type Role, type Spot } from './book';

export const roleOf = (run: PlayRun, id: number): Role | undefined => ROLES.find((r) => run.cast[r] === id);

/** The spot `role` is at or headed for: the last one a step up to now gave him. */
export function spotFor(run: PlayRun, role: Role): { spot: Spot; moving: boolean } {
  const { spots, steps } = PLAYS[run.id];
  // Past the last step they finish what it sent them to do.
  const now = Math.min(run.step, steps.length - 1);
  for (let i = now; i >= 0; i--) {
    const to = steps[i]?.to?.[role];
    if (to) return { spot: to, moving: i === now };
  }
  return { spot: spots[role], moving: false };
}

export const playVec = (st: HoopsState, run: PlayRun, s: Spot): Vec => fromBaseline(attackDir(st.offence), s.depth, s.across * run.turn);

/** The play on now: this trip's, or null. */
export const playOn = (st: HoopsState): PlayRun | null => (st.play && st.play.possession === st.possession ? st.play : null);

/** Is `p` one of the two the defence watches: the man it is for, and the big man? */
export function followed(st: HoopsState, p: HoopsPlayer): boolean {
  const run = playOn(st);
  return run !== null && run.started && (run.cast.star === p.id || run.cast.big === p.id);
}

/** What the play has `p` doing now; null when there is none, or he is not in it. */
export function playJob(st: HoopsState, p: HoopsPlayer): { at: Vec; pace: number; job: Job } | null {
  const run = playOn(st);
  const role = run && roleOf(run, p.id);
  if (!run || !role) return null;
  const { spot, moving } = spotFor(run, role);
  const act = PLAYS[run.id].steps[run.step]?.act;
  const screens = act?.kind === 'off-screen' && act.by === role;
  const seals = act?.kind === 'seal' && act.who === role;
  return { at: playVec(st, run, spot), pace: moving ? HOOPS.play.pace : HOOPS.play.line, job: screens || seals ? 'screen' : moving ? 'cut' : 'space' };
}
