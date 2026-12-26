import { describe, expect, it } from 'vitest';
import { hooperLook } from '../../../src/match/hoops/view/art/hooper/cast';
import { handlePose } from '../../../src/match/hoops/view/art/hooper/handleStyle';
import { BALL_R } from '../../../src/match/hoops/view/art/hooper/kit';
import { FRAMES, VIEWS, type View } from '../../../src/match/hoops/view/art/hooper/picture';
import { FLOOR, hooperPose, type Pose } from '../../../src/match/hoops/view/art/hooper/poses';

const look = hooperLook({ name: 'Demo', num: 1, pos: 'PG', side: 'home' });
const cycle = (view: View, moving: boolean, build = look.build, stature = look.stature) =>
  Array.from({ length: FRAMES.dribble }, (_, frame) =>
    hooperPose({ ...look, build, stature }, { anim: 'dribble', view, frame, moving, left: false, ball: true }));
const palm = (p: Pose) => p.nearArm.hand === 'palm' ? p.nearArm : p.farArm;

describe('signature handles', () => {
  it('leaves the original pose alone for a missing or standard style', () => {
    const base = cycle('front', true)[0]!;
    expect(handlePose(base, undefined, 'front', 0)).toBe(base);
    expect(handlePose(base, 'standard', 'front', 0)).toBe(base);
  });

  it('shows a low early punch and a high hesitation before the steeper drop', () => {
    for (const view of VIEWS) for (const moving of [false, true]) {
      const poses = cycle(view, moving);
      const low = poses.map((p, i) => handlePose(p, 'low', view, i));
      const hang = poses.map((p, i) => handlePose(p, 'hang', view, i));
      expect(low[3]!.neck[1] - hang[3]!.neck[1]).toBeGreaterThan(10);
      expect(low[3]!.ball[1] - hang[3]!.ball[1]).toBeGreaterThan(20);
      expect(hang[6]!.ball[1] - hang[4]!.ball[1]).toBeGreaterThan(low[6]!.ball[1] - low[4]!.ball[1]);
      expect(handlePose(poses[3]!, 'low', view, 3)).toEqual(low[3]);
    }
  });

  it.each(['low', 'hang'] as const)('%s keeps its stride, one floor contact, guard and pickup on every build', style => {
    for (const view of VIEWS) for (const moving of [false, true])
      for (const build of ['lean', 'athletic', 'stocky'] as const) for (const stature of [-3, 1, 6]) {
        const bases = cycle(view, moving, build, stature);
        const poses = bases.map((p, i) => handlePose(p, style, view, i));
        for (const [i, p] of poses.entries()) {
          const base = bases[i]!;
          const label = [view, moving, build, stature, i].join('/');
          expect(p.near).toBe(base.near);
          expect(p.far).toBe(base.far);
          expect(p.ball[0]).toBe(base.ball[0]);
          if (i === 6) expect(p.ball[1]).toBe(FLOOR - BALL_R);
          else expect(p.ball[1], label).toBeLessThan(FLOOR - BALL_R);
          const { shoulder, elbow, wrist } = palm(p);
          expect(Math.hypot(wrist[0] - shoulder[0], wrist[1] - shoulder[1]), label).toBeLessThanOrEqual(41);
          expect(Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]), label).toBeLessThan(23);
          if (i === 0 || i === 1 || i === 11) {
            expect(Math.hypot(wrist[0] - p.ball[0], wrist[1] - p.ball[1]), label).toBeLessThan(19);
          }
          if (view === 'front') {
            expect(p.nearArm.hand).toBe(base.nearArm.hand);
            expect(p.nearArm.aim).toBe(base.nearArm.aim);
            if (base.nearArm.wrist[1] < base.nearArm.elbow[1]) {
              expect(p.nearArm.wrist[1], label).toBeLessThan(p.nearArm.elbow[1]);
            }
          }
        }
      }
  });
});
