// src/match/hoops/phases/bringUp.ts — bringing the ball up (spec §4). Whoever has it
// gives it to the point guard (an outlet after a defensive rebound; already done on an
// inbound), and he dribbles up to the top while the others run to their spots and the
// defence gets back to its men. The half-court set starts when he arrives. With the
// clock nearly gone, whoever has it lets it fly from where he is.
import { dist, type Vec } from '../../core/vec';
import { mustShoot } from '../clock';
import { attackDir, depthFrom } from '../court';
import { foulsLate, hurries, runsItOut } from '../endgame';
import { defenceNow } from '../fatigue';
import { HOOPS } from '../knobs';
import { guardSpot, paceTo, send, setShape, spotOf, toward } from '../positions';
import { attack, cover } from '../tactics';
import { catchFlat, holder, inSlot, markOf, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { stopsClock } from './foul';
import { launchPass, stepPass } from './pass';
import { tryFastBreak } from './fastBreak';
import { enterHalfCourt, reached } from './halfCourt';
import { shotStyle, startShot } from './shot';
import { callPlay } from '../plays/run';

const PG = 0;

/**
 * The press (§6.2): two men at the ball in the back court, reaching for it as they go; at half-way it
 * holds or it is beaten, and then the offence runs at whoever is left. True when the play has changed.
 */
function pressing(st: HoopsState, h: HoopsPlayer, d: HoopsPlayer, backCourt: boolean): boolean {
  const p = HOOPS.press;
  const mate = markOf(st, inSlot(st, st.offence, 1));
  if (backCourt) {
    st.cameUp = true;
    if (st.pressed || mate === d) return false;
    send(mate, toward(h.body.pos, mate.body.pos, HOOPS.defence.onBall), HOOPS.move.guard, 'help');
    if (st.tick < st.pressAt || st.ball.kind !== 'held') return false;
    const first = st.pressAt === 0;
    st.pressAt = st.tick + ticks(p.every);
    return !first && reached(st, h);
  }
  if (st.pressed || !st.cameUp || h.slot !== PG) return false;
  st.pressed = true;
  if (st.rng.next() * 100 >= cover(st).beaten + p.perPoint * (h.sheet.stats.handling - defenceNow(d))) return false;
  for (const q of [d, mate]) catchFlat(st, q, p.flat);
  return tryFastBreak(st);
}

/** `dead`: from a whistle, off the sideline, when a side is likelier to have something drawn up. */
export function startBringUp(st: HoopsState, dead = false): void {
  const h = holder(st);
  const pg = inSlot(st, st.offence, PG);
  st.phase = { kind: 'bring-up', start: st.tick, outletAt: h && h.id !== pg.id ? st.tick + ticks(HOOPS.bringUp.outletAfter) : null };
  callPlay(st, dead);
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
  const plan = cover(st);
  send(d, guardSpot(st, d, ballAt, backCourt ? (foulsLate(st) ? HOOPS.defence.onBall : plan.pickUp) : undefined), m.guard, 'guard');
  if (plan.trap && pressing(st, h, d, backCourt)) return;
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
  send(h, spot, hurries(st) ? HOOPS.endgame.hurryPace : b.pace * attack(st).pace, 'handle');
  if (st.ball.kind === 'held') st.ball.dribbling = true;
  if (dist(h.body.pos, spot) < b.arrive || (!backCourt && st.tick - ph.start >= ticks(b.maxTime))) enterHalfCourt(st, HOOPS.decide.firstLook, true);
}
