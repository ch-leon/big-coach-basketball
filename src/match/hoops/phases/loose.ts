// src/match/hoops/phases/loose.ts — a loose ball (§5.7): it bounces off a hand and
// whoever can reach it first takes it, a near tie going to one roll by Speed. The
// offence plays on with whatever is left on the shot clock; the defence has a steal.
import { dist, type Vec } from '../../core/vec';
import { attackDir, depthFrom } from '../court';
import { looseContest } from '../contests';
import { touchedIn } from '../clock';
import { sinCos } from '../exact';
import { HOOPS } from '../knobs';
import { send, setShape } from '../positions';
import { emit, giveBall, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { startBringUp } from './bringUp';
import { enterHalfCourt } from './halfCourt';
import { stolen } from './turnover';

/** The ball comes loose at `from` off `passer`'s pass. `only` is a man who already has it beaten (an interception he must run to). */
export function startLoose(st: HoopsState, from: Vec, passer: HoopsPlayer, only: HoopsPlayer | null): void {
  const l = HOOPS.loose;
  const c = HOOPS.court;
  const m = HOOPS.rebound.inBounds;
  let to = { ...from };
  if (!only) {
    const angle = st.rng.next() * 2 * Math.PI;
    const { sin, cos } = sinCos(angle);
    const far = l.bounceMin + st.rng.next() * (l.bounceMax - l.bounceMin);
    to = { x: Math.max(m, Math.min(c.length - m, from.x + cos * far)), y: Math.max(m, Math.min(c.width - m, from.y + sin * far)) };
  }
  const men = st.players.map((p) => ({ eta: Math.max(l.time, dist(p.body.pos, to) / (p.body.maxSpeed * HOOPS.move.crash)), speed: p.sheet.stats.speed }));
  const winner = only ?? st.players[looseContest(st.rng.next(), men)]!;
  // An inbound knocked loose has been touched in play: the clocks start.
  if (st.tripAt === null) touchedIn(st);
  st.ball = { kind: 'loose', from: { ...from }, to, t0: st.tick, ticks: ticks(l.time), fromLift: HOOPS.ball.catchLift, chaser: winner.id };
  st.phase = { kind: 'loose', start: st.tick, winner: winner.id, passer: passer.id };
  send(winner, to, HOOPS.move.crash, 'chase');
}

export function stepLoose(st: HoopsState, ballAt: Vec): void {
  const ph = st.phase;
  const b = st.ball;
  if (ph.kind !== 'loose' || b.kind !== 'loose') return;
  const l = HOOPS.loose;
  const winner = st.players[ph.winner]!;
  setShape(st, ballAt, new Set([winner.id]));
  send(winner, b.to, HOOPS.move.crash, 'chase');
  const there = st.tick >= b.t0 + b.ticks && dist(winner.body.pos, b.to) <= l.reach;
  if (!there && st.tick - ph.start < ticks(l.time + l.gatherBy)) return;
  if (winner.side !== st.offence) return stolen(st, winner, st.players[ph.passer]!, 'bad-pass');
  giveBall(st, winner);
  emit(st, 'loose-ball', winner.side, `${tag(winner)} gets to the loose ball`, { player: winner.id });
  if (depthFrom(winner.body.pos, attackDir(st.offence)) > HOOPS.court.length / 2) startBringUp(st);
  else enterHalfCourt(st, HOOPS.decide.firstLook);
}
