import { describe, expect, it } from 'vitest';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { hooperMen } from '../../../src/match/hoops/view/art/hooper/cast';
import { VIEWS, type HooperPicture } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';

const { home, away } = labSides('red', 'blue');
const player = hooperMen(new HoopsSim(home, away, 7).snapshot().men)[0]!.look;
const cycle = (build: typeof player.build, view: HooperPicture['view'], anim: HooperPicture['anim'], handle?: HooperPicture['handle'], moving = true) =>
  Array.from({ length: 12 }, (_, frame) => hooperPose({ ...player, build }, {
    anim, frame, view, left: false, moving, ball: anim === 'dribble', handle,
  }));

describe.each(['lean', 'athletic', 'stocky'] as const)('%s running arms', build => {
  it('keeps a bent elbow through the side swing, driving opposite the planting foot', () => {
    const poses = cycle(build, 'side', 'run');
    for (const { nearArm, farArm } of poses) for (const { shoulder, elbow, wrist } of [nearArm, farArm]) {
      const upper = Math.hypot(elbow[0] - shoulder[0], elbow[1] - shoulder[1]);
      const lower = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]);
      expect(upper).toBeCloseTo(21);
      expect(lower).toBeCloseTo(18);
      expect(wrist[0]).toBeGreaterThan(elbow[0]);
      expect(wrist[1]).toBeGreaterThan(shoulder[1] + 5);
    }
    for (const beat of [0, 6]) {
      const { near, far, nearArm, farArm } = poses[beat]!;
      expect((near.ankle[0] - far.ankle[0]) * (nearArm.wrist[0] - farArm.wrist[0])).toBeLessThan(0);
    }
  });

  it('lets the hand trail the push without stretching an arm and keeps the back number clear', () => {
    for (const pose of cycle(build, 'back', 'run')) {
      expect(pose.nearArm.layer).toBe('behind');
      expect(pose.farArm.layer).toBe('behind');
    }
    for (const view of VIEWS) {
      const push = cycle(build, view, 'dribble', 'push');
      for (const [i, pose] of push.entries()) {
        const { shoulder, wrist } = pose.farArm;
        expect(Math.hypot(wrist[0] - shoulder[0], wrist[1] - shoulder[1])).toBeLessThanOrEqual(41);
        if (i === 0 || i === 11) expect(Math.hypot(wrist[0] - pose.ball[0], wrist[1] - pose.ball[1])).toBeLessThan(19);
      }
    }
  });

  it('keeps the same hand pushing the ball into a crossover', () => {
    for (const view of VIEWS) {
      const cross = cycle(build, view, 'dribble', 'cross');
      for (const handle of [undefined, 'push', 'shield'] as const) {
        const from = cycle(build, view, 'dribble', handle);
        // A turn can start through beat three, or wait until the next bounce.
        for (let i = 0; i <= 3; i++) {
          const last = from[(i + 11) % 12]!;
          const next = cross[i]!;
          expect(last.farArm.hand).toBe('palm');
          expect(next.farArm.hand).toBe('palm');
          for (const key of ['nearArm', 'farArm'] as const) {
            const a = last[key];
            const b = next[key];
            // Late entry includes the whole body's dip into the plant.
            const dx = b.elbow[0] - a.elbow[0];
            const dy = b.elbow[1] - a.elbow[1];
            const label = [view, handle, key, i].join('/');
            expect(Math.hypot(dx, dy), label).toBeLessThan(i === 0 ? 14 : 20);
            expect(Math.hypot(dx - (b.shoulder[0] - a.shoulder[0]), dy - (b.shoulder[1] - a.shoulder[1])), label).toBeLessThan(14);
          }
        }
      }
    }
  });

  it('does not swap hands or flip elbows when stopping or starting mid-bounce', () => {
    for (const view of VIEWS) {
      const standing = cycle(build, view, 'dribble', undefined, false);
      const running = cycle(build, view, 'dribble');
      for (const [i, pose] of standing.entries()) {
        for (const step of [-1, 0, 1]) {
          const other = running[(12 + i + step) % 12]!;
          for (const key of ['nearArm', 'farArm'] as const) {
            const a = pose[key];
            const b = other[key];
            expect(a.hand).toBe(b.hand);
            const dx = (a.elbow[0] - a.shoulder[0]) - (b.elbow[0] - b.shoulder[0]);
            const dy = (a.elbow[1] - a.shoulder[1]) - (b.elbow[1] - b.shoulder[1]);
            expect(Math.hypot(dx, dy), [view, key, i, step].join('/')).toBeLessThan(10);
          }
        }
      }
    }
  });

  it('keeps both front running hands below the face and the trailing arm clear of the torso', () => {
    const poses = cycle(build, 'front', 'run');
    for (const { nearArm, farArm } of poses) {
      for (const { shoulder, elbow, wrist } of [nearArm, farArm]) {
        expect(wrist[1]).toBeGreaterThan(shoulder[1] + 5);
        expect(Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1])).toBeGreaterThan(9);
      }
      expect(farArm.wrist[0]).toBeGreaterThan(farArm.shoulder[0] + 6);
    }
    expect(poses[0]!.nearArm.elbow[0]).toBeLessThan(poses[0]!.nearArm.shoulder[0]);
    expect(poses[6]!.farArm.elbow[0]).toBeLessThan(poses[6]!.farArm.shoulder[0]);
  });

  it('turns the front guard inward and keeps the pushing palm over the ball', () => {
    for (const mode of [undefined, 'push', 'shield', 'off', 'cross', 'reverse'] as const) {
      for (const moving of [false, true]) {
        const poses = cycle(build, 'front', 'dribble', mode, moving);
        for (const [i, pose] of poses.entries()) {
          const [guard, palm] = pose.nearArm.hand === 'palm'
            ? [pose.farArm, pose.nearArm] : [pose.nearArm, pose.farArm];
          const outside = guard === pose.nearArm ? -1 : 1;
          expect(guard.hand).toBe('guard');
          expect(palm.hand).toBe('palm');
          // Before and after the low exchange, the forearm folds back across the ribs.
          if ((mode !== 'cross' && mode !== 'reverse') || i < 4 || i > 8) {
            expect((guard.elbow[0] - guard.shoulder[0]) * outside).toBeGreaterThan(4);
            expect((guard.elbow[0] - guard.wrist[0]) * outside).toBeGreaterThan(7);
            expect(guard.wrist[1]).toBeLessThan(guard.elbow[1]);
            expect(Math.cos(guard.aim * Math.PI / 180) * outside).toBeLessThan(0);
          }
          if (i <= 2 || i === 11) {
            expect(pose.ball[1] - palm.wrist[1]).toBeGreaterThanOrEqual(14);
            expect(Math.abs(palm.wrist[0] - pose.ball[0])).toBeLessThan(12);
          }
        }
      }
    }
  });

  it('keeps elbows below shoulders and continuous around the loop, including the free arm and the transfer', () => {
    const handles = [undefined, 'push', 'off', 'shield', 'cross', 'reverse'] as const;
    for (const view of VIEWS) for (const mode of ['run', 'trudge', ...handles] as const) {
      const poses = mode === 'run' || mode === 'trudge' ? cycle(build, view, mode) : cycle(build, view, 'dribble', mode);
      // A crossover finishes on the opposite hand, it never loops into itself.
      const next = mode === 'cross' || mode === 'reverse'
        ? cycle(build, view, 'dribble', mode === 'cross' ? 'off' : 'shield')[0]!
        : poses[0]!;
      for (const [i, p] of poses.entries()) for (const key of ['nearArm', 'farArm'] as const) {
        const a = p[key];
        const b = (poses[i + 1] ?? next)[key];
        expect(a.elbow[1] - a.shoulder[1]).toBeGreaterThan(5);
        expect(Math.hypot(a.elbow[0] - b.elbow[0], a.elbow[1] - b.elbow[1]), [view, mode, key, i].join('/')).toBeLessThan(14);
      }
    }
  });
});
