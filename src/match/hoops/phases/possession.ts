// src/match/hoops/phases/possession.ts — a possession ends in a make (the other side
// inbounds) or a defensive rebound (the rebounder's side brings it up). M1 runs a set
// number of possessions (`match.possessions`) and then stops.
import type { Side } from '../court';
import { HOOPS } from '../knobs';
import { emit, nearest, scoreLine, sideOf, ticks, type HoopsState } from '../state';
import { send } from '../positions';
import { startInbound } from './inbound';
import { startBringUp } from './bringUp';

export function possessionWords(st: HoopsState, side: Side): string {
  return `Possession ${st.possession} of ${st.possessions}: ${st.teams[side].name} ball`;
}

/** The ball goes to `side`, by an inbound after a make or straight into the bring-up after a rebound. */
export function changePossession(st: HoopsState, side: Side, how: 'inbound' | 'bring-up'): void {
  if (st.possession >= st.possessions) {
    st.finished = true;
    // The last make drops through the net; the side due the ball goes to get it.
    const b = st.ball;
    if (b.kind === 'shot') {
      const chaser = nearest(sideOf(st, side), b.to)!.p;
      st.ball = { kind: 'loose', from: { ...b.to }, to: { ...b.to }, t0: st.tick, ticks: ticks(HOOPS.inbound.netDrop), fromLift: HOOPS.court.rimHeight, chaser: chaser.id };
      send(chaser, b.to, HOOPS.move.jog, 'chase');
    }
    st.phase = { kind: 'over', start: st.tick };
    emit(st, 'end', side, `End of the lab: ${scoreLine(st)}`);
    return;
  }
  st.possession++;
  st.offence = side;
  st.passes = 0;
  emit(st, 'possession', side, possessionWords(st, side));
  if (how === 'inbound') startInbound(st, side);
  else startBringUp(st);
}
