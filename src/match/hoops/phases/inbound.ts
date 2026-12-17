// src/match/hoops/phases/inbound.ts — after a made basket the other side takes the ball
// out under the hoop it defends: the nearest big man picks it up from under the net,
// steps behind the baseline, and inbounds it to the point guard (spec §4). The first
// possession starts the same way, already set (M1 has no tip-off).
import { dist } from '../../core/vec';
import { attackDir, fromBaseline, hoopAt, otherSide, type Dir, type Side } from '../court';
import { HOOPS } from '../knobs';
import { send, setShape } from '../positions';
import { giveBall, inSlot, nearest, sideOf, ticks, type HoopsState } from '../state';
import { launchPass, stepPass } from './pass';
import { startBringUp } from './bringUp';

const PG = 0;
const C = 4;

/** Where `side` takes the ball out, and where the point guard meets it. */
function inboundSpots(side: Side): { out: ReturnType<typeof fromBaseline>; receive: ReturnType<typeof fromBaseline> } {
  const own = (-attackDir(side)) as Dir;
  const i = HOOPS.inbound;
  return { out: fromBaseline(own, i.outDepth, i.outAcross), receive: fromBaseline(own, i.receiveDepth, i.receiveAcross) };
}

/** `side` inbounds after the other side scored: the ball drops through the net and lies under it. */
export function startInbound(st: HoopsState, side: Side): void {
  st.offence = side;
  st.passes = 0;
  const own = (-attackDir(side)) as Dir;
  const under = hoopAt(own);
  const bigs = sideOf(st, side).filter((p) => p.slot !== PG);
  const inbounder = nearest(bigs, under)!.p;
  st.ball = { kind: 'loose', from: { ...under }, to: { ...under }, t0: st.tick, ticks: ticks(HOOPS.inbound.netDrop), fromLift: HOOPS.court.rimHeight, chaser: inbounder.id };
  st.phase = { kind: 'inbound', start: st.tick, stage: 'fetch', inbounder: inbounder.id, receiver: inSlot(st, side, PG).id, setAt: st.tick };
  send(inbounder, under, HOOPS.move.jog, 'chase');
}

/** The first possession: everyone placed, the home centre already behind the baseline with the ball. */
export function openingInbound(st: HoopsState, side: Side): void {
  st.offence = side;
  const own = (-attackDir(side)) as Dir;
  const s = HOOPS.start;
  const spots = inboundSpots(side);
  for (const p of sideOf(st, side)) {
    p.body.pos = p.slot === C ? { ...spots.out } : p.slot === PG ? { ...spots.receive } : fromBaseline(own, s.depth + s.step * p.slot, p.slot % 2 ? s.across : -s.across);
  }
  for (const d of sideOf(st, otherSide(side))) {
    const man = inSlot(st, side, d.slot).body.pos;
    d.body.pos = { x: man.x + attackDir(side) * s.markGap, y: man.y };
  }
  for (const p of st.players) p.target = { ...p.body.pos };
  const inb = inSlot(st, side, C);
  giveBall(st, inb);
  st.phase = { kind: 'inbound', start: st.tick, stage: 'set', inbounder: inb.id, receiver: inSlot(st, side, PG).id, setAt: st.tick };
}

export function stepInbound(st: HoopsState, ballAt: { x: number; y: number }): void {
  const ph = st.phase;
  if (ph.kind !== 'inbound') return;
  const i = HOOPS.inbound;
  const m = HOOPS.move;
  const inb = st.players[ph.inbounder]!;
  const rec = st.players[ph.receiver]!;
  const spots = inboundSpots(st.offence);
  setShape(st, ballAt, new Set([inb.id, rec.id]));
  if (st.ball.kind === 'pass') {
    if (stepPass(st)) startBringUp(st);
    return;
  }
  if (ph.stage === 'fetch') {
    send(inb, ballAt, m.jog, 'chase');
    send(rec, spots.receive, m.jog, 'receive');
    const b = st.ball;
    if (b.kind === 'loose' && st.tick >= b.t0 + b.ticks && dist(inb.body.pos, ballAt) <= i.reach) {
      giveBall(st, inb);
      st.phase = { ...ph, stage: 'set', setAt: st.tick };
    }
    return;
  }
  send(inb, spots.out, m.jog, 'inbound');
  send(rec, spots.receive, m.jog, 'receive');
  const there = dist(inb.body.pos, spots.out) < i.arrive && dist(rec.body.pos, spots.receive) < i.arrive;
  const waited = st.tick - ph.setAt;
  if ((there && waited >= ticks(i.passAfter)) || waited >= ticks(i.setBy)) launchPass(st, inb, rec, false, 'inbound');
}
