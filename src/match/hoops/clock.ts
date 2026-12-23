// src/match/hoops/clock.ts — the game clock and the shot clock (spec §2), in whole ticks.
//
// The game clock runs from the moment the ball is touched in play until a whistle. A
// made basket does not stop it, except in the last minute of the last quarter. The shot
// clock runs while the offence has the ball in play, stands still once a shot is up, and
// is set to 7 s by an offensive rebound. Both are only started and stopped here.
import { HOOPS } from './knobs';
import { ticks, type Clocks, type HoopsState } from './state';

export function makeClocks(): Clocks {
  const c = HOOPS.clock;
  return { quarter: 1, quarters: Math.round(HOOPS.match.quarters), game: ticks(c.quarter), running: false, shot: ticks(c.shot), shotRunning: false };
}

/** Is the last quarter, or an overtime, being played? */
export const lastPeriod = (c: { quarter: number; quarters: number }): boolean => c.quarter >= c.quarters;

/** How long period `quarter` is, ticks. */
export const periodTicks = (c: { quarters: number }, quarter: number): number => ticks(quarter > c.quarters ? HOOPS.clock.overtime : HOOPS.clock.quarter);

/** `Q3`, `OT`, `OT2`. */
export const periodName = (c: { quarters: number }, quarter: number): string => (quarter <= c.quarters ? `Q${quarter}` : quarter === c.quarters + 1 ? 'OT' : `OT${quarter - c.quarters}`);

/** One tick off each clock that is running. Which buzzer went, if one did: the quarter's comes first. */
export function runClocks(st: HoopsState): 'quarter' | 'shot' | null {
  const c = st.clock;
  if (c.running && --c.game <= 0) {
    c.game = 0;
    stopClocks(st);
    return 'quarter';
  }
  if (c.shotRunning && --c.shot <= 0) {
    c.shot = 0;
    c.shotRunning = false;
    return 'shot';
  }
  return null;
}

/** A whistle: both stop. */
export function stopClocks(st: HoopsState): void {
  st.clock.running = false;
  st.clock.shotRunning = false;
}

/** The ball is touched in play by the side that has it: both run, and the possession cap counts from here. */
export function touchedIn(st: HoopsState): void {
  st.clock.running = true;
  st.clock.shotRunning = true;
  st.tripAt = st.tick;
}

/** A new possession: a full shot clock, not started until the ball is touched in. */
export function resetShotClock(st: HoopsState): void {
  st.clock.shot = ticks(HOOPS.clock.shot);
  st.clock.shotRunning = false;
  st.tripAt = null;
}

/** A defensive foul: the offence keeps it, with at least `clock.shotFoul` on the shot clock. */
export function afterFoul(st: HoopsState): void {
  stopClocks(st);
  st.clock.shot = Math.max(st.clock.shot, ticks(HOOPS.clock.shotFoul));
  st.tripAt = null;
}

/** An offensive rebound: seven seconds more. (Off a free throw, the touch starts the game clock too.) */
export function goAgain(st: HoopsState): void {
  st.clock.running = true;
  st.clock.shot = ticks(HOOPS.clock.shotAgain);
  st.clock.shotRunning = true;
  st.tripAt = st.tick;
}

/** A made basket: the clock runs on, except late in the last quarter. */
export function afterMake(st: HoopsState): void {
  const c = st.clock;
  if (lastPeriod(c) && c.game <= ticks(HOOPS.clock.stopLast)) c.running = false;
}

/** The quarter's time is up (a shot may still be in the air). */
export const quarterOver = (st: HoopsState): boolean => st.clock.game <= 0;

/** Ticks the offence has left to get a shot away: the lower of the two clocks. */
export const timeLeft = (st: HoopsState): number => Math.min(st.clock.game, st.clock.shot);

/** The possession cap has run out: he must shoot now, whatever the clocks say. */
export const capReached = (st: HoopsState): boolean => st.tripAt !== null && st.tick - st.tripAt >= ticks(HOOPS.match.possessionCap);

/** The handler has to let it go: time is nearly up, or the cap is reached. */
export const mustShoot = (st: HoopsState): boolean => timeLeft(st) <= ticks(HOOPS.decide.forceAt) || capReached(st);
