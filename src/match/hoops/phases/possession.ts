// src/match/hoops/phases/possession.ts — the ball changes hands (spec §4): after a make the
// other side inbounds from under the hoop; after a rebound or a steal it is live, and
// goes on a fast break or is brought up; after a whistle it is inbounded from the side.
import type { Vec } from '../../core/vec';
import type { Side } from '../court';
import { tripOver } from '../calls';
import { afterFoul, afterMake, resetShotClock, stopClocks, touchedIn } from '../clock';
import { callSubs } from '../rotation';
import { attack } from '../tactics';
import { emit, type HoopsState } from '../state';
import { baselineInbound, sidelineInbound } from './inbound';
import { startBringUp } from './bringUp';
import { tryFastBreak } from './fastBreak';

/** Count and announce a new possession for `side`, with a full shot clock. */
export function newPossession(st: HoopsState, side: Side): void {
  tripOver(st);
  st.possession++;
  st.offence = side;
  st.passes = 0;
  st.drove = false;
  st.fast = false;
  st.swap = null;
  st.pressed = false;
  st.cameUp = false;
  st.pressAt = 0;
  resetShotClock(st);
  emit(st, 'possession', side, `${st.teams[side].name} ball`);
}

/** A made basket: `side` inbounds from under the hoop. */
export function afterBasket(st: HoopsState, side: Side): void {
  afterMake(st);
  newPossession(st, side);
  baselineInbound(st, side);
}

/** `side` has it live, in a man's hands, off a steal or a rebound (`long` when it came off long). */
export function liveChange(st: HoopsState, side: Side, how: 'steal' | 'rebound' | 'long-rebound'): void {
  newPossession(st, side);
  touchedIn(st);
  // Only a side that runs everything goes off a rebound that is not a long one.
  const goes = how !== 'rebound' || (attack(st).boards > 0 && st.rng.next() * 100 < attack(st).boards);
  if (!goes || !tryFastBreak(st)) startBringUp(st);
}

/** A foul on the defence with no free throws: the offence keeps the ball, from the side nearest `at`. */
export function keepsIt(st: HoopsState, at: Vec): void {
  afterFoul(st);
  st.fast = false;
  st.drove = false;
  callSubs(st);
  sidelineInbound(st, st.offence, at);
}

/** A whistle: the clocks stop and `side` inbounds from the side nearest `at`. */
export function whistle(st: HoopsState, side: Side, at: Vec): void {
  stopClocks(st);
  newPossession(st, side);
  callSubs(st);
  sidelineInbound(st, side, at);
}
