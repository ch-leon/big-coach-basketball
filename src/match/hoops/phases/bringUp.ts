// src/match/hoops/phases/bringUp.ts — bringing the ball up (spec §4). Whoever has it
// gives it to the point guard (an outlet after a defensive rebound; already done on an
// inbound), and he dribbles up to the top while the others run to their spots and the
// defence gets back to its men. The half-court set starts when he arrives.
import { dist } from '../../core/vec';
import { attackDir, depthFrom, type Dir } from '../court';
import { HOOPS } from '../knobs';
import { guardSpot, send, setShape, spotOf, toward } from '../positions';
import { holder, inSlot, markOf, ticks, type HoopsState } from '../state';
import { launchPass, stepPass } from './pass';
import { enterHalfCourt } from './halfCourt';

const PG = 0;

export function startBringUp(st: HoopsState): void {
  const h = holder(st);
  const pg = inSlot(st, st.offence, PG);
  st.phase = { kind: 'bring-up', start: st.tick, outletAt: h && h.id !== pg.id ? st.tick + ticks(HOOPS.bringUp.outletAfter) : null };
}

export function stepBringUp(st: HoopsState, ballAt: { x: number; y: number }): void {
  const ph = st.phase;
  if (ph.kind !== 'bring-up') return;
  const m = HOOPS.move;
  const b = HOOPS.bringUp;
  const pg = inSlot(st, st.offence, PG);
  const dir = attackDir(st.offence);
  if (st.ball.kind === 'pass') {
    setShape(st, ballAt, new Set([pg.id]));
    stepPass(st);
    return;
  }
  const h = holder(st);
  if (!h) return;
  setShape(st, ballAt, new Set([h.id, pg.id]));
  // The ball handler's man picks him up loosely in the back court, tight once over half-way.
  const backCourt = depthFrom(h.body.pos, dir as Dir) > HOOPS.court.length / 2;
  const d = markOf(st, h);
  send(d, guardSpot(st, d, ballAt, backCourt ? HOOPS.defence.pickUp : HOOPS.defence.onBall), m.guard, 'guard');
  if (h.id !== pg.id) {
    // The outlet: the rebounder holds, the point guard comes back toward him.
    send(h, h.body.pos, m.jog, 'handle');
    send(pg, toward(h.body.pos, { x: HOOPS.court.length / 2, y: HOOPS.court.width / 2 }, b.outletM), m.jog, 'receive');
    if (ph.outletAt !== null && st.tick >= ph.outletAt) {
      launchPass(st, h, pg, false);
      st.phase = { ...ph, outletAt: null };
    }
    return;
  }
  const spot = spotOf(st.offence, PG);
  send(h, spot, m.dribble, 'handle');
  if (st.ball.kind === 'held') st.ball.dribbling = true;
  if (dist(h.body.pos, spot) < b.arrive || (!backCourt && st.tick - ph.start >= ticks(b.maxTime))) enterHalfCourt(st, HOOPS.decide.firstLook);
}
