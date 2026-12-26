import { describe, expect, it } from 'vitest';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { readMoments } from '../../../src/match/hoops/view/anim';
import { Dribble } from '../../../src/match/hoops/view/dribble';
import { hooperAnchors } from '../../../src/match/hoops/view/art/hooper/body';
import { pictureKey } from '../../../src/match/hoops/view/art/hooper/frames';
import { holding, VIEWS, type HooperPicture } from '../../../src/match/hoops/view/art/hooper/picture';
import { Stage } from '../../../src/match/hoops/view/stage';

function fixture() {
  const { home, away } = labSides('red', 'blue');
  const s = new HoopsSim(home, away, 7).snapshot();
  s.phase = 'half-court';
  const p = s.players[0]!;
  p.at = { x: 0, y: 0 };
  p.heading = { x: 1, y: 0 };
  for (const other of s.players.slice(1)) other.at = { x: 4, y: 4 };
  const picture: HooperPicture = { anim: 'dribble', frame: 0, view: 'front', left: false, moving: true, ball: true };
  return { s, p, picture, track: new Dribble() };
}

describe('one dribble on a change of direction', () => {
  it('keeps the ball on the same side across a slight correction, even if the view flips', () => {
    const { s, p, picture, track } = fixture();
    expect(track.pick(s, 0, picture)).toBeUndefined();
    s.tick++;
    p.heading = { x: 0.96, y: 0.28 };
    picture.left = true;
    picture.frame = 1;
    expect(track.pick(s, 0, picture)).toBe('off');
  });

  it('plants, changes hands once, and forgets a turn on a seek or a new dribble', () => {
    const { s, p, picture, track } = fixture();
    track.pick(s, 0, picture);
    s.tick++;
    p.heading = { x: 0, y: 1 };
    picture.frame = 2;
    expect(track.pick(s, 0, picture)).toBe('cross');
    s.tick++;
    picture.frame = 8;
    expect(track.pick(s, 0, picture)).toBe('cross');
    s.tick++;
    picture.frame = 0;
    expect(track.pick(s, 0, picture)).toBe('off');
    track.reset();
    expect(track.pick(s, 0, picture)).toBeUndefined();
  });

  it('pushes on a break only with space and keeps the bounce down near a defender', () => {
    const { s, p, picture, track } = fixture();
    s.phase = 'fast-break';
    expect(track.pick(s, 0, picture)).toBe('push');
    const defender = s.players.find(q => q.side !== p.side)!;
    defender.at = { x: -0.5, y: 0 };
    track.reset();
    expect(track.pick(s, 0, picture)).toBe('shield');
    defender.at = { x: 0.5, y: 0 };
    expect(track.pick(s, 0, picture)).toBe('shield');
    track.reset();
    expect(track.pick(s, 0, picture)).toBe('off');
  });

  it('steps through a real drive, drops the old transfer on a seek and releases one shot', () => {
    const { home, away } = labSides('red', 'blue');
    const sim = new HoopsSim(home, away, 7);
    let prev = sim.snapshot();
    const stage = new Stage(prev);
    const crosses: number[] = [];
    while (prev.tick < 100) {
      sim.step();
      const now = sim.snapshot();
      stage.update(prev, now, 1, 0, true);
      for (const b of stage.bodies) {
        const f = b.picture;
        if (f.handle === 'cross' || f.handle === 'reverse') {
          crosses.push(f.frame);
          expect(holding(f)).toBe(true);
        }
      }
      if (now.tick === 85) {
        const seek = new Stage(prev);
        seek.update(prev, now, 1, 0, true);
        expect(seek.bodies[seek.ball.by]!.picture).toMatchObject({ anim: 'dribble', frame: 0 });
      }
      prev = now;
    }
    expect(crosses.length).toBeGreaterThan(5);
    expect(crosses).toContain(6);
    expect(stage.ball.by).toBe(-1);
    expect(stage.bodies.every(b => !holding(b.picture) && !b.picture.handle)).toBe(true);
  });

  it('cancels a late change of hand if the dribbler stops before the next push', () => {
    const { s, p, picture, track } = fixture();
    picture.frame = 4;
    track.pick(s, 0, picture);
    s.tick++;
    p.heading = { x: 0, y: -1 };
    picture.frame = 5;
    expect(track.pick(s, 0, picture)).toBeUndefined();
    picture.moving = false;
    picture.frame = 8;
    track.pick(s, 0, picture);
    picture.frame = 0;
    picture.moving = true;
    expect(track.pick(s, 0, picture)).toBeUndefined();
  });

  it('hands the ball over on a strip without finishing a move for its former owner', () => {
    const { home, away } = labSides('red', 'blue');
    const sim = new HoopsSim(home, away, 7);
    while (sim.tick < 474) sim.step();
    const before = sim.snapshot();
    const stage = new Stage(before);
    stage.update(before, before, 1, 0, true);
    const by = stage.ball.by;
    expect(by).toBeGreaterThanOrEqual(0);
    sim.step();
    const after = sim.snapshot();
    stage.update(before, after, 1, 0.05, false);
    expect(after.events.some(e => e.kind === 'turnover' && e.detail === 'stripped')).toBe(true);
    expect(stage.ball.by).not.toBe(by);
    expect(holding(stage.bodies[by]!.picture)).toBe(false);
    expect(stage.bodies[by]!.picture.handle).toBeUndefined();
    expect(stage.bodies.filter(b => holding(b.picture))).toHaveLength(stage.ball.loose ? 0 : 1);
  });

  it.each([[7, 92, 'layup'], [7, 545, 'layup'], [10, 8936, 'pass']] as const)(
    'brings the off-hand bounce into both hands at seed %i tick %i before a %s', (seed, tick, action) => {
      const { home, away } = labSides('red', 'blue');
      const sim = new HoopsSim(home, away, seed);
      let prev = sim.snapshot();
      const stage = new Stage(prev);
      const history = [];
      let owner = -1;
      let x = 0;
      let released = false;
      while (prev.tick <= tick + 10) {
        sim.step();
        const now = sim.snapshot();
        history.push(...now.events);
        readMoments(history, now.tick, stage.moments, now.men);
        for (let j = 0; j < 3; j++) {
          stage.update(prev, now, j / 3, 1 / 60, prev.tick === 0 && j === 0);
          if (prev.tick === tick - 1 && j === 2) {
            owner = stage.ball.by;
            const b = stage.bodies[owner]!;
            expect(b.picture.handle).toBe('off');
            x = stage.ball.x - b.x;
          }
          if (prev.tick < tick || released) continue;
          const b = stage.bodies[owner]!;
          if (prev.tick === tick && !j) expect(b.picture.anim).toBe(action);
          if (stage.ball.by !== owner) {
            expect(b.picture.handle).toBeUndefined();
            released = true;
            continue;
          }
          const next = stage.ball.x - b.x;
          expect(Math.abs(next - x)).toBeLessThan(12);
          x = next;
        }
        prev = now;
      }
      expect(released).toBe(true);
    },
  );

  it('carries a single ball through each hand, with the same floor beat in all six views', () => {
    const { s, picture } = fixture();
    const look = new Stage(s).bodies[0]!.hooper.look;
    for (const view of VIEWS) for (const left of [false, true]) {
      for (const handle of ['cross', 'reverse'] as const) {
        const frames = Array.from({ length: 12 }, (_, frame) => {
          const f = { ...picture, view, left, frame, handle };
          expect(holding(f)).toBe(true);
          expect(pictureKey(f)).not.toEqual(pictureKey({ ...f, handle: 'off' }));
          return hooperAnchors(look, f);
        });
        const sign = (left ? -1 : 1) * (handle === 'cross' ? 1 : -1);
        expect(frames[0]!.ball.x * sign).toBeGreaterThan(10);
        expect(frames[11]!.ball.x * sign).toBeLessThan(-10);
        expect(frames.map(f => f.ball.y).indexOf(-7)).toBe(6);
        expect(Math.abs(frames[6]!.ball.x)).toBeLessThan(3);
        for (const f of [frames[0]!, frames[11]!]) {
          expect(Math.min(...[f.nearHand, f.farHand].map(h => Math.hypot(h.x - f.ball.x, h.y - f.ball.y)))).toBeLessThan(11);
        }
      }
    }
  });
});
