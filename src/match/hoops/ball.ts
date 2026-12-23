// src/match/hoops/ball.ts — where the ball is and how high, from its state. core/ball.ts
// flights end on the ground (a kick, a pass to the hands of a rugby player running
// onto it); a basketball pass is caught at chest height and a shot ends at a rim
// 3.05 m up, so the lift curves live here. The planar path is the same straight line.
import { dist, lerp, type Vec } from '../core/vec';
import { HOOPS } from './knobs';
import type { HoopsBall } from './snapshot';

/** Progress of a flight at `tick`, clamped to [0, 1]. */
export const progress = (f: { t0: number; ticks: number }, tick: number): number => Math.max(0, Math.min(1, (tick - f.t0) / f.ticks));

/** A lift from `a` to `b` with an arc of `peak` above the straight line at the middle. */
export const arcLift = (a: number, b: number, peak: number, u: number): number => a * (1 - u) + b * u + 4 * peak * u * (1 - u);

/** The ball's floor position and lift at `tick`. `holderAt` gives a holder's hand. */
export function ballPlace(ball: HoopsBall, tick: number, holderAt: (id: number) => { pos: Vec; heading: Vec }): { at: Vec; lift: number } {
  const b = HOOPS.ball;
  switch (ball.kind) {
    case 'held': {
      const h = holderAt(ball.by);
      return { at: { x: h.pos.x + h.heading.x * b.handReach, y: h.pos.y + h.heading.y * b.handReach }, lift: b.carry };
    }
    case 'pass': {
      const u = progress(ball, tick);
      return { at: lerp(ball.from, ball.to, u), lift: ball.lob ? arcLift(b.catchLift, HOOPS.court.rimHeight, HOOPS.lob.arc, u) : arcLift(b.catchLift, b.catchLift, HOOPS.pass.arc, u) };
    }
    case 'shot': {
      const u = progress(ball, tick);
      const s = HOOPS.shot;
      const len = dist(ball.from, ball.to);
      return { at: lerp(ball.from, ball.to, u), lift: arcLift(s.releaseLift, HOOPS.court.rimHeight, s.arcBase + s.arcPerM * len, u) };
    }
    case 'toss':
      return { at: { ...ball.at }, lift: arcLift(b.catchLift, HOOPS.shot.releaseLift, HOOPS.tip.peak - HOOPS.shot.releaseLift, progress(ball, tick)) };
    case 'loose': {
      const u = progress(ball, tick);
      // Off the rim (or through the net) and down to the floor with one hop on the way.
      return { at: lerp(ball.from, ball.to, u), lift: Math.max(b.floor, arcLift(ball.fromLift, b.floor, b.hop, u)) };
    }
  }
}
