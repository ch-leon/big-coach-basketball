import { describe, expect, it } from 'vitest';
import { motionFor } from '../../../src/art/playerFigure';
import { TICK_S } from '../../../src/match/core/engine';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { type HoopsSnapshot } from '../../../src/match/hoops/snapshot';
import { ANIM, passWind, readMoments } from '../../../src/match/hoops/view/anim';
import { hooperAnchors } from '../../../src/match/hoops/view/art/hooper/body';
import { hooperLook } from '../../../src/match/hoops/view/art/hooper/cast';
import { GATHERED, holding, VIEWS } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';
import { HOOPER_SCALE, Stage } from '../../../src/match/hoops/view/stage';

describe('two-handed rebound', () => {
  for (const heightCm of [180, 211]) for (const action of ['standard', 'power'] as const) {
    it(heightCm + ' cm, ' + action + ' closes both hands on one ball and plants both feet in six directions', () => {
      const look = { ...hooperLook({ side: 'home', name: 'Test', num: 6, pos: 'PF', heightCm }), motion: { ...motionFor(), action } };
      for (const view of VIEWS) for (const left of [true, false]) {
        const picture = (frame: number) => ({ anim: 'rebound' as const, moving: false, ball: true, view, left, frame });
        const at = (f: number) => hooperAnchors(look, picture(f));
        const pose = (f: number) => hooperPose(look, picture(f));
        const reach = GATHERED.rebound! - 1;
        expect(holding(picture(reach))).toBe(false);
        expect(pose(reach).nearArm.hand).toBe('open');
        expect(pose(reach).farArm.hand).toBe('open');
        expect(Math.abs(at(reach).nearHand.x - at(reach).farHand.x)).toBeGreaterThan(22);
        for (const f of [3, 4, 5, 6]) {
          const { nearHand, farHand, ball } = at(f);
          expect(holding(picture(f))).toBe(true);
          expect((nearHand.x - ball.x) * (left ? -1 : 1)).toBeLessThan(-7);
          expect((farHand.x - ball.x) * (left ? -1 : 1)).toBeGreaterThan(7);
          for (const wrist of [nearHand, farHand]) expect(Math.hypot(wrist.x - ball.x, wrist.y - ball.y)).toBeLessThan(11);
          const before = at(f - 1).ball;
          expect(ball.y).toBeGreaterThan(before.y);
          expect(Math.hypot(ball.x - before.x, ball.y - before.y)).toBeLessThan(25);
        }
        expect(at(3).ball.x).toEqual(at(reach).ball.x);
        expect(at(3).ball.y - at(reach).ball.y).toBe(3.5);
        expect(pose(6).far.ankle[0] - pose(6).near.ankle[0]).toBeGreaterThan(50);
        for (const leg of ['near', 'far'] as const) {
          expect(pose(5)[leg].ankle).toEqual(pose(6)[leg].ankle);
          expect(pose(5)[leg].angle).toBe(0);
          expect(pose(6)[leg].angle).toBe(0);
        }
      }
    });
  }

  it('reconstructs the jump decision on a fresh seek, including a chaser who arrives too late', () => {
    const { home, away } = labSides('red', 'blue');
    const sim = new HoopsSim(home, away, 7);
    const history: HoopsSnapshot['events'] = [];
    let prev = sim.snapshot();
    const live = new Stage(prev);
    let late = 0;
    while (prev.tick < 1689) {
      sim.step();
      const s = sim.snapshot();
      history.push(...s.events);
      if (s.ball.kind === 'loose' && s.phase === 'rebound') {
        readMoments(history, s.tick, live.moments, s.men);
        live.update(prev, s, 1, TICK_S, false);
        const replay = new Stage(s);
        readMoments(history, s.tick, replay.moments, s.men);
        replay.update(s, s, 1, 0, true);
        const i = s.ball.chaser;
        if (s.tick >= 1683) {
          expect(live.ball.by).toBe(-1);
          late++;
        }
        expect(replay.ball.by, 'tick ' + s.tick).toBe(live.ball.by);
        expect(replay.bodies[i]!.motion.boarding).toBe(live.bodies[i]!.motion.boarding);
      }
      prev = s;
    }
    expect(late).toBeGreaterThan(0);
  });

  it('seeking into a long miss on the floor leaves it loose until the actual pickup', () => {
    const sides = labSides('red', 'blue');
    const sim = new HoopsSim(sides.home, sides.away, 7);
    const history: HoopsSnapshot['events'] = [];
    let s = sim.snapshot();
    while (s.tick < 584) {
      sim.step();
      s = sim.snapshot();
      history.push(...s.events);
      if (s.tick < 578) continue;
      const replay = new Stage(s);
      readMoments(history, s.tick, replay.moments, s.men);
      replay.update(s, s, 1, 0, true);
      if (s.tick < 584) {
        expect(replay.ball.by).toBe(-1);
        expect(replay.bodies.some(q => q.picture.anim === 'rebound')).toBe(false);
      } else {
        const winner = s.events.find(e => e.kind === 'rebound')!.player!;
        expect(replay.ball.by).toBe(winner);
        expect(replay.bodies[winner]!.picture).toMatchObject({ anim: 'rebound', frame: 6, ball: true });
      }
    }
  });

  it('keeps the recorded winner on the incoming line from take-off to landing, then yields to an immediate outlet', () => {
    const sides = labSides('red', 'blue');
    const sim = new HoopsSim(sides.home, sides.away, 3);
    let s = sim.snapshot();
    const history: HoopsSnapshot['events'] = [];
    const stage = new Stage(s);
    let turn = '';
    // First miss. Play each tick and independently seek to the same jump frames.
    while (s.tick < 154) {
      const prev = s;
      sim.step();
      s = sim.snapshot();
      history.push(...s.events);
      readMoments(history, s.tick, stage.moments, s.men);
      stage.update(prev, s, 1, TICK_S, false);
      const b = s.ball;
      if (b.kind !== 'loose' || s.phase !== 'rebound') continue;
      const { picture, hooper, x, ground, up } = stage.bodies[b.chaser]!;
      expect(picture.anim).toBe('rebound');
      turn ||= picture.view + picture.left;
      expect(picture.view + picture.left).toBe(turn);
      const replay = new Stage(s);
      readMoments(history, s.tick, replay.moments, s.men);
      replay.update(s, s, 1, 0, true);
      expect(replay.bodies[b.chaser]!.picture).toEqual(picture);
      const got = s.tick - b.t0 >= b.ticks * ANIM.reboundTake;
      expect(stage.ball.by).toBe(got ? b.chaser : -1);
      expect(stage.bodies.filter(q => holding(q.picture))).toHaveLength(got ? 1 : 0);
      if (!got) continue;
      const at = hooperAnchors(hooper.look, picture).ball;
      expect(stage.ball.x).toBeCloseTo(x + at.x * HOOPER_SCALE);
      expect(stage.ball.ground - stage.ball.height).toBeCloseTo(ground - up + at.y * HOOPER_SCALE);
    }
    const winner = s.events.find(e => e.kind === 'rebound')!.player!;
    expect(turn).toBeTruthy();
    expect(stage.ball.by).toBe(winner);
    // A pass starting on the very next tick overlaps the usual 0.2 second brace.
    const pass = { kind: 'pass', t0: s.tick + 1, ticks: 8, passer: winner, receiver: 0, fate: 'complete', by: null,
      from: s.players[winner]!.at, to: s.players[0]!.at, setup: false } as const;
    const show = (tick: number) => {
      const next = { ...s, tick, ball: pass };
      stage.update(next, next, 1, 0, true);
      return stage.bodies[winner]!.picture;
    };
    expect(show(pass.t0)).toMatchObject({ anim: 'pass', ball: true });
    expect(show(pass.t0 + passWind(pass))).toMatchObject({ anim: 'pass', ball: false });
    expect(stage.ball.by).toBe(-1);
  });
});
