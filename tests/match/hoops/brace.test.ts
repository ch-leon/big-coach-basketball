import { describe, expect, it } from 'vitest';
import { hooperLook } from '../../../src/match/hoops/view/art/hooper/cast';
import { FRAMES, VIEWS } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';

const look = hooperLook({ name: 'Test', side: 'home', num: 12, pos: 'PF' });

describe('bracing on a ball screen', () => {
  for (const view of VIEWS) {
    it(view + ' plants wider, keeps the hands in and only lifts a shoe while moving', () => {
      const draw = (frame: number, moving: boolean, build: 'lean' | 'stocky', stature: number) =>
        hooperPose({ ...look, build, stature }, { anim: 'brace', view, left: false, frame, moving, ball: false });
      for (const h of [-3, 6]) {
        for (const moving of [false, true]) {
          for (let f = 0; f < FRAMES.brace; f++) {
            const light = draw(f, moving, 'lean', h);
            const heavy = draw(f, moving, 'stocky', h);
            expect(heavy.hip[1] - light.hip[1]).toBeGreaterThanOrEqual(5);
            for (const pose of [light, heavy]) {
              expect(pose.far.ankle[0] - pose.near.ankle[0]).toBeGreaterThan(moving ? 40 : 68);
              for (const arm of [pose.nearArm, pose.farArm]) {
                expect(Math.abs(arm.wrist[0] - pose.neck[0])).toBeLessThan(24);
                expect(arm.hand).toBe('fist');
              }
            }
            const planted = draw(0, false, 'stocky', h);
            for (const leg of ['near', 'far'] as const) {
              if (!moving) expect(heavy[leg].ankle).toEqual(planted[leg].ankle);
              else if (f === (leg === 'near' ? 2 : 6)) expect(heavy[leg].ankle[1]).toBeLessThan(planted[leg].ankle[1]);
            }
          }
        }
      }
    });
  }
});
