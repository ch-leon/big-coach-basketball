// src/match/hoops/phases/pass.ts — a pass from one man to another (§5.3). The contest is
// rolled as it is thrown, and the flight is planned to its end: the receiver's hands, a
// defender's hand on the way (deflected to a loose ball, or picked off), or out of
// bounds. An outlet or an inbound nobody is near is a pass like any other, but a safe one.
import { dist, lerp, type Vec } from '../../core/vec';
import { jumpContest, lobChance, passContest, type PassOutcome, type PassSituation } from '../contests';
import { attackDir, distToHoop, otherSide } from '../court';
import { defenceNow } from '../fatigue';
import { HOOPS } from '../knobs';
import { finishRating, passingRating } from '../sheets';
import { cover } from '../tactics';
import { catchFlat, emit, giveBall, markOf, tag, ticks, type HoopsPlayer, type HoopsState } from '../state';
import { send } from '../positions';
import { startLoose } from './loose';
import { stolen, thrownAway } from './turnover';

/** How far along a→b the nearest point to `p` is (0..1), and how far off the line he is. */
function onSegment(p: Vec, a: Vec, b: Vec): { t: number; d: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2)) : 0;
  return { t, d: dist(p, { x: a.x + abx * t, y: a.y + aby * t }) };
}

const defendersOf = (st: HoopsState, p: HoopsPlayer): HoopsPlayer[] => st.players.filter((q) => q.side !== p.side);

/** The pass contest's situation for `from` to `to`, caught at `at`, now. */
export function passSituation(st: HoopsState, from: HoopsPlayer, to: HoopsPlayer, at: Vec = to.body.pos): PassSituation {
  const p = HOOPS.pass;
  const a = from.body.pos;
  const defenders = defendersOf(st, from);
  // In the lane: near the line of the pass, away from both ends (the men at the ends are pressure, not the lane).
  const lane = defenders.some((d) => dist(d.body.pos, a) > p.endM && dist(d.body.pos, at) > p.endM && onSegment(d.body.pos, a, at).d < p.laneM);
  const pressure = dist(markOf(st, from).body.pos, a) < p.pressureM;
  const clear = !lane && defenders.every((d) => dist(d.body.pos, a) > p.clearM && dist(d.body.pos, at) > p.clearM);
  return { length: dist(a, at), passing: passingRating(from.sheet.stats), lane, pressure, clear, plan: cover(st).pass - cover(st).read * Math.max(0, st.passes - HOOPS.coverFrom.passes) };
}

/**
 * Could `to` meet a ball `from` throws up at `at`: close enough in and far enough from the passer, he can be
 * there in time, and nobody is waiting there?
 */
export function lobIsOn(st: HoopsState, from: HoopsPlayer, to: HoopsPlayer, at: Vec): boolean {
  const l = HOOPS.lob;
  const long = dist(from.body.pos, at);
  if (distToHoop(at, attackDir(from.side)) > l.within || long < l.from) return false;
  // He has to be there when it is.
  if (dist(to.body.pos, at) > to.body.maxSpeed * l.pace * (long / l.speed)) return false;
  return !defendersOf(st, from).some((d) => st.tick >= d.flatUntil && dist(d.body.pos, at) < l.room);
}

/** Does `from` throw it up at the rim for `to`, who would meet it at `at` (§5.3)? One roll, and only when it is on. */
export function throwsLob(st: HoopsState, from: HoopsPlayer, to: HoopsPlayer, at: Vec): boolean {
  return lobIsOn(st, from, to, at) && st.rng.next() < lobChance({ finish: finishRating(to.sheet.stats), heightCm: to.sheet.heightCm, passing: passingRating(from.sheet.stats) });
}

/** Where a ball thrown past `to` crosses the line, or comes down if it never does. */
function overthrown(a: Vec, b: Vec): Vec {
  const c = HOOPS.court;
  const out = HOOPS.inbound.sideOut;
  const len = Math.max(1e-6, dist(a, b));
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  // Metres past the receiver to a point just over each line it is heading for.
  const reach = (at: number, dir: number, max: number): number => (dir > 1e-6 ? (max + out - at) / dir : dir < -1e-6 ? (-out - at) / dir : Infinity);
  const past = Math.max(0, Math.min(HOOPS.pass.overthrow, reach(b.x, u.x, c.length), reach(b.y, u.y, c.width)));
  return { x: b.x + u.x * past, y: b.y + u.y * past };
}

/**
 * Put the ball in the air from `from` to `to`. `lead` is where a man on the move will
 * catch it; left out, he waits where he is. A half-court pass may also be jumped by the
 * receiver's man (§5.7): he picks it off, or he is out of the play and his man is open.
 * A `lob` goes over them all; the man who catches it is already on his way up (`isLob`).
 */
export function launchPass(st: HoopsState, from: HoopsPlayer, to: HoopsPlayer, kind: 'pass' | 'inbound' | 'tap' = 'pass', lead?: Vec, lob = false): void {
  const p = HOOPS.pass;
  const a = { ...from.body.pos };
  const at = { ...(lead ?? to.body.pos) };
  const man = markOf(st, to);
  let fate: PassOutcome = 'complete';
  let by: HoopsPlayer | null = null;
  if (kind !== 'tap') {
    const sit = { ...passSituation(st, from, to, at), backCourt: st.phase.kind === 'inbound' || st.phase.kind === 'bring-up', lob };
    fate = passContest(st.rng.next(), sit);
    if (kind === 'pass' && !lob && !sit.clear && st.phase.kind === 'half-court' && st.tick >= man.flatUntil && st.rng.next() * 100 < HOOPS.steal.jumpRate) {
      if (jumpContest(st.rng.next(), { defence: defenceNow(man), passing: sit.passing })) {
        fate = 'intercepted';
        by = man;
      } else catchFlat(st, man, HOOPS.steal.outFor);
    }
  }
  let end = at;
  if (fate === 'deflected' || fate === 'intercepted') {
    // The defender nearest the line gets the hand to it, where he is nearest it.
    const seg = (d: HoopsPlayer): { t: number; d: number } => onSegment(d.body.pos, a, at);
    by ??= defendersOf(st, from).reduce((x, y) => (seg(x).d <= seg(y).d ? x : y));
    end = lerp(a, at, Math.max(p.touchFrom, Math.min(p.touchTo, seg(by).t)));
  } else if (fate === 'thrown-away') end = overthrown(a, at);
  st.ball = { kind: 'pass', from: a, to: end, t0: st.tick, ticks: ticks(dist(a, end) / (lob ? HOOPS.lob.speed : p.speed)), passer: from.id, receiver: to.id, fate, by: by?.id ?? null, setup: kind === 'pass', ...(lob ? { lob: true } : {}) };
  if (kind === 'tap') return;
  const words = kind === 'inbound' ? `${tag(from)} inbounds to ${tag(to)}` : lob ? `${tag(from)} lobs it up for ${tag(to)}` : `${tag(from)} passes to ${tag(to)}`;
  emit(st, kind, from.side, words, { player: from.id, to: to.id, ...(lob ? { lob: true } : {}), ...(fate === 'complete' ? {} : { detail: fate }) });
}

/**
 * A pass in the air: the receiver goes to meet it and a defender with a hand on it goes
 * to his. Returns the catcher on the tick it is caught, or null: still in the air, or
 * lost, in which case the phase has already moved on.
 */
export function stepPass(st: HoopsState): HoopsPlayer | null {
  const b = st.ball;
  if (b.kind !== 'pass') return null;
  const r = st.players[b.receiver]!;
  const by = b.by === null ? null : st.players[b.by]!;
  if (b.fate === 'complete') send(r, b.to, HOOPS.move.run, 'receive');
  if (by) send(by, b.to, HOOPS.move.crash, 'jump');
  if (st.tick < b.t0 + b.ticks) return null;
  const passer = st.players[b.passer]!;
  switch (b.fate) {
    case 'complete':
      // An inbound or the tip-off tap is not a pass that sets up a basket: no assist, no catch-and-shoot.
      giveBall(st, r, b.setup ? b.passer : null);
      return r;
    case 'intercepted':
      if (dist(by!.body.pos, b.to) <= HOOPS.loose.reach) stolen(st, by!, passer, 'bad-pass');
      else startLoose(st, b.to, passer, by!);
      return null;
    case 'deflected':
      startLoose(st, b.to, passer, null);
      return null;
    case 'thrown-away':
      thrownAway(st, passer, otherSide(passer.side), b.to);
      return null;
  }
}
