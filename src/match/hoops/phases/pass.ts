// src/match/hoops/phases/pass.ts — a pass from one man to another. In the half court
// it is the pass contest (§5.3); an inbound or an outlet in the back court is not
// contested in M1. A failed pass is tipped and reaches its man late (M1 has no steals).
import { dist, type Vec } from '../../core/vec';
import { m1Pass, passContest, type PassSituation } from '../contests';
import { HOOPS } from '../knobs';
import { passingRating } from '../sheets';
import { emit, giveBall, markOf, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { send } from '../positions';

/** Shortest distance from `p` to the segment a→b. */
function segDist(p: Vec, a: Vec, b: Vec): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2)) : 0;
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
}

/** The pass contest's situation for `from` to `to` now. */
export function passSituation(st: HoopsState, from: HoopsPlayer, to: HoopsPlayer): PassSituation {
  const p = HOOPS.pass;
  const a = from.body.pos;
  const b = to.body.pos;
  const defenders = st.players.filter((q) => q.side !== from.side);
  // In the lane: near the line of the pass, away from both ends (the men at the ends are pressure, not the lane).
  const lane = defenders.some((d) => dist(d.body.pos, a) > p.pressureM && dist(d.body.pos, b) > p.pressureM && segDist(d.body.pos, a, b) < p.laneM);
  const pressure = dist(markOf(st, from).body.pos, a) < p.pressureM;
  return { length: dist(a, b), passing: passingRating(from.sheet.stats), lane, pressure };
}

/**
 * Put the ball in the air from `from` to `to`. `contested` rolls §5.3; otherwise it
 * is always caught. Returns whether it was tipped.
 */
export function launchPass(st: HoopsState, from: HoopsPlayer, to: HoopsPlayer, contested: boolean, kind: 'pass' | 'inbound' = 'pass'): boolean {
  const p = HOOPS.pass;
  const tipped = contested ? m1Pass(passContest(st.rng.next(), passSituation(st, from, to))) === 'tipped' : false;
  const fromAt = { ...from.body.pos };
  const toAt = { ...to.body.pos };
  const n = ticks(dist(fromAt, toAt) / p.speed + (tipped ? p.tipDelay : 0));
  st.ball = { kind: 'pass', from: fromAt, to: toAt, t0: st.tick, ticks: n, passer: from.id, receiver: to.id, tipped };
  send(to, toAt, HOOPS.move.jog, 'receive');
  const words = kind === 'inbound' ? `${tag(from)} inbounds to ${tag(to)}` : `${tag(from)} passes to ${tag(to)}${tipped ? ', tipped' : ''}`;
  emit(st, kind, from.side, words, { player: from.id, to: to.id, ...(tipped ? { detail: 'tipped' } : {}) });
  return tipped;
}

/** A pass in the air: the receiver waits on the spot; on arrival he has it. Returns the catcher, or null. */
export function stepPass(st: HoopsState): HoopsPlayer | null {
  const b = st.ball;
  if (b.kind !== 'pass') return null;
  const r = st.players[b.receiver]!;
  send(r, b.to, HOOPS.move.jog, 'receive');
  if (st.tick < b.t0 + b.ticks) return null;
  giveBall(st, r);
  return r;
}
