// src/match/hoops/positions.ts — where everyone stands and how they get there: the
// offence's spots, man-to-man defence (one defender per attacker, between his man
// and the hoop, sagging off the ball), boxing out, and moving every body one tick
// with the shared steering in core/body.ts.
import { TICK_S } from '../core/engine';
import { arrive, integrate, separate } from '../core/body';
import { add, dist, lerp, norm, scale, sub, type Vec } from '../core/vec';
import { attackDir, clampToFloor, depthFrom, fromBaseline, type Side } from './court';
import { HOOPS } from './knobs';
import { followed, playJob } from './plays/where';
import { cover, zoneSpot } from './tactics';
import { attackHoop, inSlot, markOf, type HoopsPlayer, type HoopsState } from './state';

const SPOT_KEYS = ['pg', 'sg', 'sf', 'pf', 'c'] as const;

/** Slot `slot`'s spot in `side`'s half-court set; `out` metres further from the baseline. */
export function spotOf(side: Side, slot: number, out = 0): Vec {
  const s = HOOPS.spots[SPOT_KEYS[slot]!];
  return fromBaseline(attackDir(side), s.depth + out, s.across);
}

/** A point `d` metres from `from` toward `to`. */
export const toward = (from: Vec, to: Vec, d: number): Vec => add(from, scale(norm(sub(to, from)), d));

/**
 * Where defender `d` stands: between his man and the hoop, tight on the ball, sagging
 * toward the hoop the further his man is from the ball. `onBall` overrides the distance
 * when his man has it (the pick-up in the back court).
 */
export function guardSpot(st: HoopsState, d: HoopsPlayer, ballAt: Vec, onBall = HOOPS.defence.onBall * cover(st).onBall): Vec {
  const c = cover(st);
  const man = markOf(st, d);
  const hoop = attackHoop(st);
  const df = HOOPS.defence;
  const hasBall = st.ball.kind === 'held' && st.ball.by === man.id;
  if (hasBall) return toward(man.body.pos, hoop, Math.min(onBall, dist(man.body.pos, hoop)));
  // The man a set play is for, and the man screening for him, are followed closer than anyone else off the ball.
  const close = followed(st, man) ? HOOPS.play.follow : 1;
  const base = toward(man.body.pos, hoop, Math.min(df.offBall * c.offBall * close, dist(man.body.pos, hoop) * df.halfWay));
  const sag = Math.min(df.sagMax, df.sagPerM * dist(man.body.pos, ballAt)) * c.sag * close;
  const spot = lerp(base, hoop, sag);
  return c.zone > 0 ? lerp(spot, zoneSpot(st.offence, placeInZone(st, d), ballAt), c.zone) : spot;
}

/** The zone has a place for each of theirs: a man told to take another's man has that place too. */
function placeInZone(st: HoopsState, d: HoopsPlayer): number {
  return st.matchUps[d.side]?.guards.indexOf(d.slot) ?? d.slot;
}

/** A defender boxing out: tight on his man, on the hoop side. */
export function boxOutSpot(st: HoopsState, d: HoopsPlayer): Vec {
  const man = markOf(st, d);
  return toward(man.body.pos, attackHoop(st), HOOPS.rebound.boxOut);
}

/** Point `p` at `target` at `pace` of his top speed, doing `job`. */
export function send(p: HoopsPlayer, target: Vec, pace: number, job: HoopsPlayer['job']): void {
  p.target = target;
  p.pace = pace;
  p.job = job;
}

/** A jog near his spot, a run when he has the court to cover. */
export function paceTo(p: HoopsPlayer, target: Vec): number {
  const m = HOOPS.move;
  return dist(p.body.pos, target) > m.runFrom ? Math.max(m.run, m.jog) : m.jog;
}

/** The press's second man: the shooting guard's, who stays up the floor with the ball while it is in the back court. */
export function trapper(st: HoopsState, ballAt: Vec): HoopsPlayer | null {
  const kind = st.phase.kind;
  if (!cover(st).trap || st.pressed || (kind !== 'inbound' && kind !== 'bring-up') || depthFrom(ballAt, attackDir(st.offence)) < HOOPS.court.length / 2) return null;
  return markOf(st, inSlot(st, st.offence, 1));
}

/** Every attacker not on the ball to his spot; every defender to his man. */
export function setShape(st: HoopsState, ballAt: Vec, skip: ReadonlySet<number> = new Set()): void {
  const m = HOOPS.move;
  const second = trapper(st, ballAt);
  for (const p of st.players) {
    if (skip.has(p.id)) continue;
    const spot = spotOf(p.side, p.slot);
    // A set play has its own spots (§7).
    const play = p.side === st.offence ? playJob(st, p) : null;
    if (play) send(p, play.at, play.pace, play.job);
    else if (p.side === st.offence) send(p, spot, paceTo(p, spot), 'space');
    else if (p === second) send(p, toward(ballAt, p.body.pos, HOOPS.press.wait), m.guard, 'help');
    else send(p, guardSpot(st, p, ballAt), m.guard, 'guard');
  }
}

/** Steer, move and separate every body one tick; a man caught flat stands; nobody leaves the floor's margin. */
export function moveBodies(st: HoopsState): void {
  for (const p of st.players) {
    arrive(p.body, st.tick < p.flatUntil ? p.body.pos : p.target, TICK_S, { maxSpeed: p.body.maxSpeed * p.pace });
    integrate(p.body, TICK_S);
  }
  const bodies = st.players.map((p) => p.body);
  for (let k = 0; k < Math.round(HOOPS.move.untangle); k++) separate(bodies, HOOPS.move.bodyRadius);
  for (const p of st.players) p.body.pos = clampToFloor(p.body.pos);
}
