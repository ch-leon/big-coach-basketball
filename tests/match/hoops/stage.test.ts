// tests/match/hoops/stage.test.ts — where the bodies and the ball are in the picture,
// followed through a whole match at sixty frames a second: the ball leaves the hands it is
// drawn in and arrives in the hands that catch it, a dunk meets the ring, nobody's feet
// leave his spot except to dunk, and none of it touches the match.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Runner, TICK_S } from '../../../src/match/core/engine';
import { COACH, makeCall } from '../../../src/match/hoops/calls';
import { hoopOf } from '../../../src/match/hoops/court';
import { HOOPS } from '../../../src/match/hoops/knobs';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import type { HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { ANIM, emptyMoments, isDunk, readMoments } from '../../../src/match/hoops/view/anim';
import type { HoopsAnim } from '../../../src/match/hoops/view/art/hooper/picture';
import type { Hooper } from '../../../src/match/hoops/view/art/hooper/body';
import { courtToWorld, LIFT_PX } from '../../../src/match/hoops/view/layout';
import { Stage } from '../../../src/match/hoops/view/stage';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const PER_TICK = Math.round(TICK_S * 60);
const stageFor = (s: HoopsSnapshot): Stage => new Stage(s);

function tipped(s: HoopsSnapshot): number {
  const b = s.ball;
  if (b.kind !== 'pass' || b.fate !== 'intercepted' || b.by === null) return -1;
  const at = s.players[b.by]!.at;
  return Math.hypot(at.x - b.to.x, at.y - b.to.y);
}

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
  /** An intercepted pass: how far the man who gets a hand to it is from where that happens. */
  short: number;
  /** On the floor for whoever gets there, not a miss coming down. */
  chase: boolean;
  /** How far the ball is drawn from where the sim has it, and how far through its flight it is. */
  off: number;
  u: number;
  /** A foul or the buzzer on this tick: the ball goes to the official, whoever had it. */
  whistle: boolean;
}

describe('whole matches on the stage', () => {
  const shown: Shown[] = [];
  const dunks: { gap: number; first: boolean }[] = [];
  let sideways = 0;
  let highest = 0;

  const follow = (seed: number): void => {
    const t = labSides('red', 'blue');
    const sim = new HoopsSim(t.home, t.away, seed);
    const first = shown.length;
    const history: HoopsSnapshot['events'] = [];
    let prev = sim.snapshot();
    const stage = stageFor(prev);
    const pt = { x: 0, y: 0 };
    while (!sim.finished) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      history.push(...cur.events);
      readMoments(history, cur.tick, stage.moments, cur.men);
      for (let k = 0; k < PER_TICK; k++) {
        const alpha = k / PER_TICK;
        stage.update(prev, cur, alpha, 1 / 60, shown.length === first);
        const b = stage.ball;
        const who = b.by < 0 ? null : stage.bodies[b.by]!.picture;
        const [m, n] = [prev.ballAt, cur.ballAt];
        courtToWorld(m.x + (n.x - m.x) * alpha, m.y + (n.y - m.y) * alpha, prev.ballLift + (cur.ballLift - prev.ballLift) * alpha, pt);
        const off = Math.hypot(b.x - pt.x, b.ground - b.height - pt.y);
        const u = 't0' in prev.ball ? (prev.tick + alpha - prev.ball.t0) / prev.ball.ticks : 0;
        shown.push({ whistle: prev.events.some((e) => e.kind === 'foul' || e.kind === 'quarter-end'), chase: prev.phase !== 'rebound', off, u, tick: prev.tick, kind: prev.ball.kind, loose: b.loose, by: b.by, anim: who?.anim ?? null, views: stage.bodies.map((q) => q.facing.view + q.facing.left), x: b.x, y: b.ground - b.height, short: tipped(prev) });
        stage.bodies.forEach((body, i) => {
          expect(Number.isFinite(body.x + body.ground + body.up)).toBe(true);
          expect(body.up).toBeGreaterThanOrEqual(0);
          if (body.picture.anim === 'jumpShot') highest = Math.max(highest, body.up);
          if (body.away) return;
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
  };
  // Seeds 6 and 8 have passes stolen out of the air, and passes tipped by a man who can't get to them.
  beforeAll(() => [6, 8].forEach(follow));

  /** How far the ball moves on screen between two frames running, where `when` holds. */
  const jumps = (when: (a: Shown, b: Shown) => boolean): number[] => {
    const out: number[] = [];
    for (let i = 1; i < shown.length; i++) if (shown[i]!.tick >= shown[i - 1]!.tick && when(shown[i - 1]!, shown[i]!)) out.push(Math.hypot(shown[i]!.x - shown[i - 1]!.x, shown[i]!.y - shown[i - 1]!.y));
    return out;
  };
  const mean = (a: number[]): number => a.reduce((n, v) => n + v, 0) / a.length;

  it('a body is drawn where he stands, unless a dunk has him somewhere else', () => {
    expect(sideways).toBeLessThan(1e-6);
  });

  it('a ball in the air never jumps: not as it is let go, tipped, comes off the rim or lands, nor when a man turns under it', () => {
    const free = jumps((a, b) => a.by < 0 && b.by < 0 && a.kind !== 'held' && b.kind !== 'held');
    expect(free.length).toBeGreaterThan(5000);
    // The longest passes cross the most ground: 17 px is the worst frame in 24 matches.
    expect(Math.max(...free)).toBeLessThan(18);
    const letGo = jumps((a, b) => a.by >= 0 && !a.loose && b.by < 0 && b.kind !== 'held');
    expect(letGo.length).toBeGreaterThan(100);
    expect(Math.max(...letGo)).toBeLessThan(14);
  });

  it('a tipped pass its man can\'t reach goes to the floor where the sim has it, not to him and back', () => {
    const missed = jumps((a, b) => a.short > HOOPS.loose.reach && b.kind === 'loose');
    expect(missed.length).toBeGreaterThan(0);
    expect(Math.max(...missed)).toBeLessThan(8);
    // It is where the sim has it as it is tipped, not where he is.
    const last = shown.filter((a, i) => a.short > HOOPS.loose.reach && shown[i + 1]?.kind === 'loose');
    expect(last.length).toBeGreaterThan(0);
    for (const a of last) expect(a.off, `tick ${a.tick}`).toBeLessThan(14);
  });

  it('and one he can reach ends in his hand', () => {
    const taken = jumps((a, b) => a.short >= 0 && a.by < 0 && b.by >= 0);
    expect(taken.length).toBeGreaterThan(0);
    expect(Math.max(...taken)).toBeLessThan(14);
  });

  it('a gap closes quickly: a loose ball is soon where the sim has it', () => {
    const loose = shown.filter((a) => a.kind === 'loose' && a.by < 0 && a.anim === null && a.chase && a.u > 0.4 && a.u < 0.5);
    expect(loose.length).toBeGreaterThan(20);
    // Longest when a rebounder is drawn holding it as a foul is called and it goes to the official.
    expect(Math.max(...loose.map((a) => a.off))).toBeLessThan(3.5);
  });

  it('a rebounder who has it keeps it until the sim gives it to him', () => {
    let taken = 0;
    for (let i = 1; i < shown.length; i++) {
      const [a, b] = [shown[i - 1]!, shown[i]!];
      if (a.anim !== 'rebound' || a.loose || a.kind !== 'loose') continue;
      taken++;
      if (b.whistle) continue;
      expect(b.by, `tick ${b.tick}`).toBe(a.by);
    }
    expect(taken).toBeGreaterThan(200);
  });

  it('a pass leaves the passer\'s hands: no gap between the ball he holds and the ball in flight', () => {
    const away = jumps((a, b) => a.anim === 'pass' && !a.loose && b.kind === 'pass' && b.by < 0);
    expect(away.length).toBeGreaterThan(50);
    expect(mean(away)).toBeLessThan(4);
  });

  it('and is caught: the ball in flight ends in the hands that take it', () => {
    // A live receiver meets the pass. A tap or inbound still goes to a standing hold.
    const caught = jumps((a, b) => a.kind === 'pass' && a.by < 0 && (b.anim === 'hold' || b.anim === 'receive') && !b.loose);
    expect(caught.length).toBeGreaterThan(100);
    expect(mean(caught)).toBeLessThan(6.5);
    expect(Math.max(...caught)).toBeLessThan(22);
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
    expect(Math.max(...taken)).toBeLessThan(12);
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

describe('a timeout that moves men between places', () => {
  it('nobody jumps on the screen: each man is drawn from where he was', () => {
    const t = labSides('red', 'blue');
    const sim = new HoopsSim({ ...t.home, calls: COACH }, t.away, 4);
    while (!(sim.state.clock.quarter === 2 && sim.state.offence === 'home' && sim.state.phase.kind === 'bring-up' && sim.state.ball.kind === 'held')) sim.step();
    const st = stageFor(sim.snapshot());
    let prev = structuredClone(sim.snapshot());
    expect(makeCall(sim.state, { side: 'home', call: 'timeout', five: [4, 3, 5, 1, 0] })).toBe(true);
    const was = new Map<Hooper, readonly [number, number]>();
    let most = 0;
    for (let k = 0; k < 20; k++) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      for (const alpha of [0.25, 0.5, 0.75, 1]) {
        st.update(prev, cur, alpha, TICK_S / 4, k === 0 && alpha === 0.25);
        for (const b of st.bodies.slice(0, 5)) {
          const at = was.get(b.hooper);
          if (at) most = Math.max(most, Math.hypot(b.x - at[0], b.ground - at[1]));
          was.set(b.hooper, [b.x, b.ground]);
        }
      }
      prev = cur;
    }
    expect(sim.state.phase.kind).toBe('timeout');
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(6);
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
          x.facing = { view: 'front', left: false };
        });
        Object.assign(st.moments, readMoments(history, shots[k]!.tick, emptyMoments(), shots[k]!.men));
        st.update(shots[k - 1]!, shots[k]!, 1, 0, true);
      }
      expect(b.ball).toEqual(a.ball);
      expect(b.bodies.map((x) => [x.picture, x.x, x.ground, x.up])).toEqual(a.bodies.map((x) => [x.picture, x.x, x.ground, x.up]));
    }
    expect(shots).toEqual(copy);
  });

  it('played to the end, the winners celebrate, though the play stops part of the way to the last tick', () => {
    const t = labSides('red', 'blue');
    const runner = new Runner<HoopsSnapshot>((seed) => new HoopsSim(t.home, t.away, seed), 7);
    const stage = stageFor(runner.cur);
    runner.play();
    runner.setSpeed(4);
    for (let i = 0; i < 100_000 && !runner.cur.finished; i++) runner.update(16.7);
    const { cur } = runner;
    expect(cur.finished).toBe(true);
    expect(cur.score.home).not.toBe(cur.score.away);
    readMoments(runner.history, cur.tick, stage.moments, cur.men);
    runner.update(16.7);
    stage.update(runner.prev, cur, runner.alpha, 1 / 60, false);
    const won = cur.score.home > cur.score.away ? 'home' : 'away';
    cur.players.forEach((p, i) => {
      expect(stage.bodies[i]!.picture.anim === 'celebrate').toBe(p.side === won);
      expect(stage.bodies[i]!.up).toBe(0);
    });
  });

  it('stepped through a tick at a time, the same men go up for a rebound as in play', () => {
    const t = labSides('red', 'blue');
    const sim = new HoopsSim(t.home, t.away, 1);
    let prev = sim.snapshot();
    const [play, step] = [stageFor(prev), stageFor(prev)];
    let boards = 0;
    let seen = 0;
    while (!sim.finished && prev.tick < 9000) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      for (let k = 0; k < PER_TICK; k++) play.update(prev, cur, k / PER_TICK, 1 / 60, false);
      play.update(prev, cur, 1, 0, false);
      step.update(prev, cur, 1, 0, true);
      const b = cur.ball;
      if (b.kind === 'loose' && cur.phase === 'rebound') {
        seen++;
        if (step.bodies[b.chaser]!.motion.boarding) boards++;
        expect(step.bodies[b.chaser]!.motion.boarding, `tick ${cur.tick}`).toBe(play.bodies[b.chaser]!.motion.boarding);
      }
      prev = cur;
    }
    expect(boards).toBeGreaterThan(50);
    expect(boards).toBeLessThan(seen);
  });

  it('stepped through a tick at a time, a shooter still winds up', () => {
    const t = labSides('red', 'blue');
    const sim = new HoopsSim(t.home, t.away, 1);
    let prev = sim.snapshot();
    const stage = stageFor(prev);
    const wound: number[] = [];
    while (!sim.finished && wound.length < 7) {
      sim.step();
      const cur = structuredClone(sim.snapshot());
      stage.update(prev, cur, 1, 0, true);
      if (cur.phase === 'shot' && cur.ball.kind === 'held') wound.push(stage.bodies[cur.ball.by]!.picture.frame);
      prev = cur;
    }
    expect(wound[0]).toBe(0);
    expect(wound[6]).toBeGreaterThan(1);
    expect(wound).toEqual([...wound].sort((a, b) => a - b));
  });
});
