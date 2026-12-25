// src/match/hoops/phases/freeThrows.ts — free throws (spec §5.8). The clocks are stopped. The
// shooter takes the ball at the line while the rest take their places: the defence nearest
// the hoop on each side of the key, two of the offence beside them, a third defender, and
// everyone else back beyond the arc. Each shot is one roll at the release. After one that
// is not his last a team-mate at the lane sends the ball back; the last is a basket or a
// live rebound.
import { dist, norm, sub, type Vec } from '../../core/vec';
import { ballPlace } from '../ball';
import { quarterOver, stopClocks } from '../clock';
import { freeThrowContest } from '../contests';
import { attackDir, fromBaseline, hoopOf, otherSide } from '../court';
import { HOOPS } from '../knobs';
import { paceTo, send, toward } from '../positions';
import { defenceOf, emit, giveBall, offenceOf, scoreLine, tag, ticks, type FreeThrows, type HoopsPlayer, type HoopsState } from '../state';
import { callSubs } from '../rotation';
import { launchPass, stepPass } from './pass';
import { afterBasket } from './possession';
import { endQuarter } from './quarter';
import { startRebound } from './rebound';

/** `p` goes to the line for `shots`. The official has the ball there once the whistle is done. */
export function startFreeThrows(st: HoopsState, p: HoopsPlayer, shots: number): void {
  stopClocks(st);
  st.tripAt = null;
  const now = ballPlace(st.ball, st.tick, (id) => st.players[id]!.body);
  st.ball = { kind: 'loose', from: now.at, to: laneSpots(st, p).get(p.id)!, t0: st.tick, ticks: ticks(HOOPS.inbound.whistle), fromLift: now.lift, chaser: p.id };
  st.phase = { kind: 'free-throws', start: st.tick, shooter: p.id, n: 1, of: shots, stage: 'line-up', at: st.tick };
  emit(st, 'free-throws', p.side, `${tag(p)} goes to the line for ${shots}`, { player: p.id, shots });
  callSubs(st, p.id);
  placeAll(st, p);
  send(p, st.ball.to, paceTo(p, st.ball.to), 'chase');
}

/** Where all ten stand for `shooter`'s free throws. The bigs take the lane; a man and his marker share a side of it. */
export function laneSpots(st: HoopsState, shooter: HoopsPlayer): Map<number, Vec> {
  const f = HOOPS.free;
  const at = (depth: number, across: number): Vec => fromBaseline(attackDir(shooter.side), depth, across);
  // Biggest first: slots run from the point guard to the centre.
  const [o1, o2, ...oRest] = offenceOf(st).filter((p) => p.id !== shooter.id).reverse();
  const [d1, d2, d3, ...dRest] = defenceOf(st).slice().reverse();
  const out = new Map<number, Vec>([
    [shooter.id, at(f.shooterDepth, 0)],
    [d1!.id, at(f.lowDepth, f.laneAcross)],
    [d2!.id, at(f.lowDepth, -f.laneAcross)],
    [o1!.id, at(f.midDepth, f.laneAcross)],
    [o2!.id, at(f.midDepth, -f.laneAcross)],
    [d3!.id, at(f.highDepth, f.laneAcross)],
  ]);
  oRest.forEach((p, i) => out.set(p.id, at(f.backDepth, i ? -f.backOffence : f.backOffence)));
  dRest.forEach((p, i) => out.set(p.id, at(f.backDepth, i ? -f.backDefence : f.backDefence)));
  return out;
}

/** Everyone to his place, and turned to the hoop once he is there. True when they are all there. */
function placeAll(st: HoopsState, shooter: HoopsPlayer): boolean {
  let set = true;
  const hoop = hoopOf(shooter.side);
  const spots = laneSpots(st, shooter);
  for (const p of st.players) {
    const spot = spots.get(p.id)!;
    send(p, spot, paceTo(p, spot), p === shooter ? 'handle' : 'space');
    if (dist(p.body.pos, spot) > HOOPS.free.arrive) set = false;
    else p.body.heading = norm(sub(hoop, p.body.pos));
  }
  return set;
}

/** The team-mate at the lane who fetches the ball between shots: the nearer to it of the offence's men there. */
function fetcher(st: HoopsState, shooter: HoopsPlayer): HoopsPlayer {
  const hoop = hoopOf(shooter.side);
  return offenceOf(st)
    .filter((p) => p.id !== shooter.id)
    .reduce((a, b) => (dist(b.body.pos, hoop) < dist(a.body.pos, hoop) ? b : a));
}

/** The last minute of the match, within one score. */
const clutch = (st: HoopsState): boolean =>
  st.clock.quarter >= st.clock.quarters && st.clock.game <= ticks(HOOPS.free.clutchTime) && Math.abs(st.score.home - st.score.away) <= HOOPS.free.clutchMargin;

export function stepFreeThrows(st: HoopsState): void {
  const ph = st.phase;
  if (ph.kind !== 'free-throws') return;
  const f = HOOPS.free;
  const shooter = st.players[ph.shooter]!;
  const set = placeAll(st, shooter);
  const b = st.ball;
  const waited = st.tick - ph.at;
  const next = (stage: FreeThrows['stage'], n = ph.n): void => {
    st.phase = { ...ph, stage, n, at: st.tick };
  };
  switch (ph.stage) {
    case 'line-up':
      // The changes are made first; the wait for the rest starts after them.
      if (st.subs.length) st.phase = { ...ph, at: st.tick };
      if (b.kind === 'loose') {
        send(shooter, b.to, paceTo(shooter, b.to), 'chase');
        const got = st.tick >= b.t0 + b.ticks && dist(shooter.body.pos, b.to) <= HOOPS.inbound.reach;
        if (got || waited >= ticks(f.lineUpBy)) giveBall(st, shooter);
        return;
      }
      if (!st.subs.length && (set || waited >= ticks(f.lineUpBy))) next('settle');
      return;
    case 'settle':
      // A few bounces, then up.
      if (b.kind === 'held') b.dribbling = waited < ticks(f.settle) - 1;
      if (waited >= ticks(f.settle)) next('gather');
      return;
    case 'gather': {
      if (waited < ticks(HOOPS.shot.gather)) return;
      const hoop = hoopOf(shooter.side);
      const from = ballPlace(b, st.tick, (id) => st.players[id]!.body).at;
      const s = shooter.sheet.stats;
      const made = freeThrowContest(st.rng.next(), { shooting: s.shooting, iq: s.iq, clutch: clutch(st), noise: st.teams[otherSide(shooter.side)].homeEdge ?? 0 });
      st.ball = { kind: 'shot', from, to: { ...hoop }, t0: st.tick, ticks: ticks(HOOPS.shot.flightBase + HOOPS.shot.flightPerM * dist(from, hoop)), shooter: shooter.id, made, zone: 'mid', points: 1, assist: null, fast: st.fast };
      return next('flight');
    }
    case 'flight':
      if (b.kind === 'shot' && st.tick >= b.t0 + b.ticks) landed(st, ph, shooter, b.made, b.from);
      return;
    case 'return': {
      if (b.kind === 'pass') {
        if (stepPass(st)) next('settle', ph.n + 1);
        return;
      }
      if (b.kind === 'loose') {
        const mate = st.players[b.chaser]!;
        send(mate, b.to, HOOPS.move.jog, 'chase');
        const got = st.tick >= b.t0 + b.ticks && dist(mate.body.pos, b.to) <= HOOPS.inbound.reach;
        if (!got && waited < ticks(f.returnTime + HOOPS.loose.gatherBy)) return;
        giveBall(st, mate);
        launchPass(st, mate, shooter, 'tap');
      }
      return;
    }
  }
}

/** One comes down: it counts or it doesn't, and what happens next depends on whether it was his last. */
function landed(st: HoopsState, ph: FreeThrows, shooter: HoopsPlayer, made: boolean, from: Vec): void {
  const free = { n: ph.n, of: ph.of };
  const extra = { player: shooter.id, points: 1 as const, fast: st.fast, free };
  if (made) {
    st.score[shooter.side]++;
    st.periods[shooter.side][st.clock.quarter - 1]!++;
    emit(st, 'make', shooter.side, `${tag(shooter)} makes free throw ${ph.n} of ${ph.of}. ${scoreLine(st)}`, extra);
  } else emit(st, 'miss', shooter.side, `${tag(shooter)} misses free throw ${ph.n} of ${ph.of}`, extra);
  if (ph.n < ph.of) {
    const mate = fetcher(st, shooter);
    const hoop = hoopOf(shooter.side);
    const to = toward(mate.body.pos, hoop, HOOPS.free.returnM);
    st.ball = { kind: 'loose', from: { ...hoop }, to, t0: st.tick, ticks: ticks(HOOPS.free.returnTime), fromLift: HOOPS.court.rimHeight, chaser: mate.id };
    send(mate, to, HOOPS.move.jog, 'chase');
    st.phase = { ...ph, stage: 'return', at: st.tick };
    return;
  }
  if (quarterOver(st)) endQuarter(st);
  else if (made) afterBasket(st, otherSide(shooter.side));
  else startRebound(st, from);
}
