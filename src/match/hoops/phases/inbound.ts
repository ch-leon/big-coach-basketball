// src/match/hoops/phases/inbound.ts — putting the ball in play (spec §4). After a made
// basket the nearest big man picks it up from under the net, steps behind the baseline
// and inbounds it to the point guard. After a whistle, and to start a quarter, the ball
// goes to the sideline and is inbounded from there. The clocks start when it is caught.
import { dist, type Vec } from '../../core/vec';
import { attackDir, fromBaseline, hoopAt, type Dir, type Side } from '../court';
import { ballPlace } from '../ball';
import { touchedIn } from '../clock';
import { HOOPS } from '../knobs';
import { paceTo, send, setShape } from '../positions';
import { leaving } from '../rotation';
import { giveBall, inSlot, nearest, sideOf, ticks, type HoopsState } from '../state';
import { launchPass, stepPass } from './pass';
import { startBringUp } from './bringUp';

const PG = 0;

function startInbound(st: HoopsState, side: Side, ball: { from: Vec; to: Vec; fromLift: number; time: number }, out: Vec, receive: Vec): void {
  const men = sideOf(st, side).filter((p) => p.slot !== PG);
  const staying = men.filter((p) => !leaving(st, p.id));
  const inbounder = nearest(staying.length ? staying : men, ball.to)!.p;
  st.ball = { kind: 'loose', from: { ...ball.from }, to: { ...ball.to }, t0: st.tick, ticks: ticks(ball.time), fromLift: ball.fromLift, chaser: inbounder.id };
  st.phase = { kind: 'inbound', start: st.tick, stage: 'fetch', inbounder: inbounder.id, receiver: inSlot(st, side, PG).id, setAt: st.tick, out, receive };
  send(inbounder, ball.to, HOOPS.move.run, 'chase');
}

/** `side` inbounds after the other side scored: the ball drops through the net and lies under it. */
export function baselineInbound(st: HoopsState, side: Side): void {
  const own = -attackDir(side) as Dir;
  const i = HOOPS.inbound;
  const under = hoopAt(own);
  startInbound(st, side, { from: under, to: under, fromLift: HOOPS.court.rimHeight, time: i.netDrop }, fromBaseline(own, i.outDepth, i.outAcross), fromBaseline(own, i.receiveDepth, i.receiveAcross));
}

/** The sideline spot nearest `at`, and where the point guard meets the ball: infield, toward his own end. */
export function sidelineSpots(side: Side, at: Vec): { out: Vec; receive: Vec } {
  const i = HOOPS.inbound;
  const c = HOOPS.court;
  const x = Math.max(i.sideMin, Math.min(c.length - i.sideMin, at.x));
  const top = at.y < c.width / 2;
  return {
    out: { x, y: top ? -i.sideOut : c.width + i.sideOut },
    receive: { x: Math.max(i.sideMin / 2, Math.min(c.length - i.sideMin / 2, x - attackDir(side) * Math.abs(i.receiveAcross))), y: top ? i.sideIn : c.width - i.sideIn },
  };
}

/** `side` inbounds from the sideline nearest `at`: the official takes the ball there. */
export function sidelineInbound(st: HoopsState, side: Side, at: Vec): void {
  const { out, receive } = sidelineSpots(side, at);
  const now = ballPlace(st.ball, st.tick, (id) => st.players[id]!.body);
  startInbound(st, side, { from: now.at, to: out, fromLift: now.lift, time: HOOPS.inbound.whistle }, out, receive);
}

export function stepInbound(st: HoopsState, ballAt: Vec): void {
  const ph = st.phase;
  if (ph.kind !== 'inbound') return;
  const i = HOOPS.inbound;
  const inb = st.players[ph.inbounder]!;
  const rec = st.players[ph.receiver]!;
  setShape(st, ballAt, new Set([inb.id, rec.id]));
  if (st.ball.kind === 'pass') {
    // He is back in play once it leaves his hands.
    send(inb, ph.receive, HOOPS.move.jog, 'space');
    if (stepPass(st)) {
      touchedIn(st);
      startBringUp(st, ph.out.y < 0 || ph.out.y > HOOPS.court.width);
    }
    return;
  }
  send(rec, ph.receive, paceTo(rec, ph.receive), 'receive');
  // While a change is being made the ball stays where it is: every wait here starts again after it.
  if (st.subs.length) st.phase = leaving(st, inb.id) ? { ...ph, start: st.tick, setAt: st.tick } : { ...ph, setAt: st.tick };
  const b = st.ball;
  if (ph.stage === 'fetch' && b.kind === 'loose') {
    send(inb, b.to, HOOPS.move.run, 'chase');
    const got = st.tick >= b.t0 + b.ticks && dist(inb.body.pos, b.to) <= i.reach;
    if (got || st.tick - ph.start >= ticks(i.fetchBy)) {
      giveBall(st, inb);
      st.phase = { ...ph, stage: 'set', setAt: st.tick };
    }
    return;
  }
  send(inb, ph.out, HOOPS.move.jog, 'inbound');
  const there = dist(inb.body.pos, ph.out) < i.arrive && dist(rec.body.pos, ph.receive) < i.arrive;
  if (st.subs.length) return;
  const waited = st.tick - ph.setAt;
  if ((there && waited >= ticks(i.passAfter)) || waited >= ticks(i.setBy)) launchPass(st, inb, rec, 'inbound');
}
