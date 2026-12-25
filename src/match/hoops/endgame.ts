// src/match/hoops/endgame.ts — playing the clock (spec §5.10): the last shot of a quarter is
// held for, a lead late in the match is sat on, a side three or more behind hunts a three, and a
// side behind with no time left fouls to stop the clock. It is read from the clocks and the score
// alone: no rolls.
import { called } from './calls';
import { lastPeriod, timeLeft } from './clock';
import type { Zone } from './court';
import { otherSide, zonePoints } from './court';
import { HOOPS } from './knobs';
import { ticks, type HoopsState } from './state';

/** How far ahead the side with the ball is. */
const margin = (st: HoopsState): number => st.score[st.offence] - st.score[otherSide(st.offence)];
const late = (st: HoopsState, s: number): boolean => lastPeriod(st.clock) && st.clock.game <= ticks(s);

/** Ahead with less left in the match than on the shot clock: they need not shoot again. */
export const runsItOut = (st: HoopsState): boolean => lastPeriod(st.clock) && margin(st) > 0 && st.clock.game <= st.clock.shot;

/** Does the man with the ball stand and let the clock go? */
export function holds(st: HoopsState): boolean {
  const e = HOOPS.endgame;
  const { game, shot } = st.clock;
  if (runsItOut(st)) return true;
  // The coach has called for the last shot: they wait, up to the shot clock if that is all there is.
  if (called(st, st.offence, 'hold')) return timeLeft(st) > ticks(HOOPS.call.hold.until);
  if (late(st, e.leadFrom) && margin(st) > 0) return shot > ticks(e.leadShot);
  // The last shot of the period is theirs. Too far behind to win or level it, they do not wait.
  if (game > shot + ticks(e.spare) || game <= ticks(e.lastShot)) return false;
  return !lastPeriod(st.clock) || margin(st) >= -e.holdBehind;
}

/** Behind late in the match: no waiting for a better shot, and up the floor at a run. */
export const hurries = (st: HoopsState): boolean => late(st, HOOPS.endgame.hurryFrom) && margin(st) < 0;

/** What the state of the match does to the offence's taste for a shot from `zone`. */
export function lateTaste(st: HoopsState, zone: Zone): number {
  const e = HOOPS.endgame;
  if (!late(st, e.threeFrom) || margin(st) > -zonePoints('three')) return 1;
  return zone === 'three' || zone === 'corner' || zone === 'heave' ? e.three : e.two;
}

/** Does the side without the ball foul whoever has it? Behind, still in reach, and the other side could run most of it out. */
export function foulsLate(st: HoopsState): boolean {
  const e = HOOPS.endgame;
  const up = margin(st);
  if (called(st, otherSide(st.offence), 'foul')) return up > 0;
  return late(st, e.foulFrom) && up > 0 && up <= e.foulBehind && st.clock.game <= st.clock.shot + ticks(e.foulSpare);
}
