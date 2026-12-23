// src/match/hoops/phases/bringUp.ts — bringing the ball up (spec §4). Whoever has it
// gives it to the point guard (an outlet after a defensive rebound; already done on an
// inbound), and he dribbles up to the top while the others run to their spots and the
// defence gets back to its men. The half-court set starts when he arrives. With the
// clock nearly gone, whoever has it lets it fly from where he is.
import { dist, type Vec } from '../../core/vec';
import { mustShoot } from '../clock';
import { attackDir, depthFrom } from '../court';
import { foulsLate, hurries, runsItOut } from '../endgame';
import { HOOPS } from '../knobs';
import { guardSpot, paceTo, send, setShape, spotOf, toward } from '../positions';
import { holder, inSlot, markOf, ticks, type HoopsState } from '../state';
import { stopsClock } from './foul';
import { launchPass, stepPass } from './pass';
import { enterHalfCourt } from './halfCourt';
import { shotStyle, startShot } from './shot';

const PG = 0;

export function startBringUp(st: HoopsState): void {
  const h = holder(st);
  const pg = inSlot(st, st.offence, PG);
  st.phase = { kind: 'bring-up', start: st.tick, outletAt: h && h.id !== pg.id ? st.tick + ticks(HOOPS.bringUp.outletAfter) : null };
}

export function stepBringUp(st: HoopsState, ballAt: Vec): void {
  const ph = st.phase;
  if (ph.kind !== 'bring-up') return;
  const m = HOOPS.move;
  const b = HOOPS.bringUp;
  const pg = inSlot(st, st.offence, PG);
  if (st.ball.kind === 'pass') {
    setShape(st, ballAt, new Set([pg.id]));
    stepPass(st);
    return;
  }
  const h = holder(st);
  if (!h) return;
  setShape(st, ballAt, new Set([h.id, pg.id]));
  if (stopsClock(st, h)) return;
  if (mustShoot(st) && !runsItOut(st)) return startShot(st, h, shotStyle(st));
  // The ball handler's man picks him up loosely in the back court, tight once over half-way.
  const backCourt = depthFrom(h.body.pos, attackDir(st.offence)) > HOOPS.court.length / 2;
  const d = markOf(st, h);
  send(d, guardSpot(st, d, ballAt, backCourt && !foulsLate(st) ? HOOPS.defence.pickUp : HOOPS.defence.onBall), m.guard, 'guard');
  if (h.id !== pg.id) {
    // The outlet: the rebounder holds, the point guard comes back toward him.
    send(h, h.body.pos, m.jog, 'handle');
    const meet = toward(h.body.pos, { x: HOOPS.court.length / 2, y: HOOPS.court.width / 2 }, b.outletM);
    send(pg, meet, paceTo(pg, meet), 'receive');
    if (ph.outletAt !== null && st.tick >= ph.outletAt) {
      st.phase = { ...ph, outletAt: null };
      launchPass(st, h, pg);
    }
    return;
  }
  const spot = spotOf(st.offence, PG);
  send(h, spot, hurries(st) ? HOOPS.endgame.hurryPace : b.pace, 'handle');
  if (st.ball.kind === 'held') st.ball.dribbling = true;
  if (dist(h.body.pos, spot) < b.arrive || (!backCourt && st.tick - ph.start >= ticks(b.maxTime))) enterHalfCourt(st, HOOPS.decide.firstLook);
}
