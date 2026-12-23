// tests/match/hoops/stage.test.ts — where the bodies and the ball are in the picture,
// followed through a whole match at sixty frames a second: the ball leaves the hands it is
// drawn in and arrives in the hands that catch it, a dunk meets the ring, nobody's feet
// leave his spot except to dunk, and none of it touches the match.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TICK_S } from '../../../src/match/core/engine';
import { hoopOf } from '../../../src/match/hoops/court';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { ANIM, emptyMoments, isDunk, readMoments } from '../../../src/match/hoops/view/anim';
import { hooperTeam } from '../../../src/match/hoops/view/art/hooper/cast';
import type { HoopsAnim } from '../../../src/match/hoops/view/art/hooper/picture';
import { courtToWorld, LIFT_PX } from '../../../src/match/hoops/view/layout';
import { Stage } from '../../../src/match/hoops/view/stage';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const PER_TICK = Math.round(TICK_S * 60);
const stageFor = (s: HoopsSnapshot): Stage =>
  new Stage((['home', 'away'] as const).flatMap((side) => hooperTeam(s.players.filter((p) => p.side === side).map((p) => ({ side, name: p.name, num: p.num, pos: p.pos })))));

/** One frame of the match as shown. */
interface Shown {
  tick: number;
  kind: HoopsSnapshot['ball']['kind'];
  loose: boolean;
  by: number;
  anim: HoopsAnim | null;
  /** The way each player faces. */
  views: string[];
  x: number;
  y: number;
}

describe('a whole match on the stage', () => {
  const shown: Shown[] = [];
  const dunks: { gap: number; first: boolean }[] = [];
  let sideways = 0;
  let highest = 0;

  beforeAll(() => {
    const t = labSides('red', 'blue');
    const sim = new HoopsSim(t.home, t.away, 7);
    const history: HoopsSnapshot['events'] = [];
    let prev = sim.snapshot();
    const stage = stageFor(prev);
    const pt = { x: 0, y: 0 };
    while (!sim.finished) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      history.push(...cur.events);
      readMoments(history, cur.tick, stage.moments);
      for (let k = 0; k < PER_TICK; k++) {
        const alpha = k / PER_TICK;
        stage.update(prev, cur, alpha, 1 / 60, shown.length === 0);
        const b = stage.ball;
        const who = b.by < 0 ? null : stage.bodies[b.by]!.picture;
        shown.push({ tick: prev.tick, kind: prev.ball.kind, loose: b.loose, by: b.by, anim: who?.anim ?? null, views: stage.bodies.map((q) => q.facing.view + q.facing.left), x: b.x, y: b.ground - b.height });
        stage.bodies.forEach((body, i) => {
          expect(Number.isFinite(body.x + body.ground + body.up)).toBe(true);
          expect(body.up).toBeGreaterThanOrEqual(0);
          if (body.picture.anim === 'jumpShot') highest = Math.max(highest, body.up);
          if (body.picture.anim === 'dunk') return;
          const [p, q] = [prev.players[i]!.at, cur.players[i]!.at];
          courtToWorld(p.x + (q.x - p.x) * alpha, p.y + (q.y - p.y) * alpha, 0, pt);
          sideways = Math.max(sideways, Math.hypot(body.x - pt.x, body.ground - pt.y));
        });
        // The last moment before the sim scores a dunk: the ball in his hand is over the ring.
        if (isDunk(prev) && prev.ball.kind === 'shot' && prev.tick + alpha >= prev.ball.t0 + prev.ball.ticks - 1 / PER_TICK - 1e-6) {
          const hoop = hoopOf(prev.players[prev.ball.shooter]!.side);
          courtToWorld(hoop.x, hoop.y, HOOPS.court.rimHeight, pt);
          dunks.push({ gap: Math.hypot(b.x - pt.x, b.ground - b.height - pt.y), first: b.loose });
        }
      }
      prev = cur;
    }
  });

  /** How far the ball moves on screen between two frames running, where `when` holds. */
  const jumps = (when: (a: Shown, b: Shown) => boolean): number[] => {
    const out: number[] = [];
    for (let i = 1; i < shown.length; i++) if (when(shown[i - 1]!, shown[i]!)) out.push(Math.hypot(shown[i]!.x - shown[i - 1]!.x, shown[i]!.y - shown[i - 1]!.y));
    return out;
  };
  const mean = (a: number[]): number => a.reduce((n, v) => n + v, 0) / a.length;

  it('a body is drawn where he stands, unless he is on his way to the ring', () => {
    expect(sideways).toBeLessThan(1e-6);
  });

  it('a pass leaves the passer\'s hands: no gap between the ball he holds and the ball in flight', () => {
    const away = jumps((a, b) => a.anim === 'pass' && !a.loose && b.kind === 'pass' && b.by < 0);
    expect(away.length).toBeGreaterThan(50);
    expect(mean(away)).toBeLessThan(4);
  });

  it('and is caught: the ball in flight ends in the hands that take it', () => {
    const caught = jumps((a, b) => a.kind === 'pass' && a.by < 0 && b.anim === 'hold' && !b.loose && a.views[b.by] === b.views[b.by]);
    // (Not counting the ones who turn to the hoop as they take it.)
    expect(caught.length).toBeGreaterThan(20);
    expect(mean(caught)).toBeLessThan(5);
  });

  it('a shot leaves the hands over his head, at the top of his jump', () => {
    expect(highest).toBeGreaterThan(ANIM.jumpShot * LIFT_PX * 0.9);
    expect(highest).toBeLessThanOrEqual(ANIM.jumpShot * LIFT_PX + 1e-6);
    const shots = jumps((a, b) => (a.anim === 'jumpShot' || a.anim === 'layup') && !a.loose && b.kind === 'shot' && b.by < 0);
    expect(shots.length).toBeGreaterThan(20);
    expect(mean(shots)).toBeLessThan(5);
  });

  it('a rebound is taken out of the air', () => {
    const taken = jumps((a, b) => a.kind === 'loose' && a.by < 0 && b.anim === 'rebound' && b.kind === 'loose');
    expect(taken.length).toBeGreaterThan(10);
    expect(mean(taken)).toBeLessThan(8);
  });

  it('a dribble moves smoothly between turns', () => {
    const steps = jumps((a, b) => a.anim === 'dribble' && b.anim === 'dribble' && a.by === b.by && a.views[a.by] === b.views[b.by]);
    expect(steps.length).toBeGreaterThan(5000);
    expect(mean(steps)).toBeLessThan(2.5);
    expect(Math.max(...steps)).toBeLessThan(14);
  });

  it('a dunk is in his hand at the ring when the sim scores it', () => {
    expect(dunks.length).toBeGreaterThan(3);
    for (const d of dunks) {
      expect(d.first).toBe(false);
      expect(d.gap).toBeLessThan(7);
    }
  });

  it('the ball is drawn once: in the frame of the man who has it, or on its own', () => {
    for (const s of shown) if (s.by < 0) expect(s.loose).toBe(true);
    expect(shown.some((s) => !s.loose)).toBe(true);
  });
});

describe('the stage only watches', () => {
  it('leaves the snapshots as they were, and shows the same picture for the same ones after a seek', () => {
    const t = labSides('red', 'blue');
    const sim = new HoopsSim(t.home, t.away, 3);
    const shots: HoopsSnapshot[] = [];
    while (shots.length < 700) {
      sim.step();
      shots.push(structuredClone(sim.snapshot()));
    }
    const copy = structuredClone(shots);
    const history = shots.flatMap((s) => s.events);
    const [a, b] = [stageFor(shots[0]!), stageFor(shots[0]!)];
    for (const k of [650, 120, 401]) {
      for (const st of [a, b]) {
        // One of them has been somewhere else first.
        if (st === b) st.update(shots[k + 20]!, shots[k + 21]!, 0.5, 1 / 60, false);
        // The strides so far and the side he last turned to are his own history; a seek keeps them.
        st.bodies.forEach((x) => {
          x.motion.cycle = 0.4;
          x.motion.moving = false;
          x.facing = { view: 'front', left: false };
        });
        Object.assign(st.moments, readMoments(history, shots[k]!.tick, emptyMoments()));
        st.update(shots[k - 1]!, shots[k]!, 1, 0, true);
      }
      expect(b.ball).toEqual(a.ball);
      expect(b.bodies.map((x) => [x.picture, x.x, x.ground, x.up])).toEqual(a.bodies.map((x) => [x.picture, x.x, x.ground, x.up]));
    }
    expect(shots).toEqual(copy);
  });
});
