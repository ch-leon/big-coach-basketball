import { describe, expect, it } from 'vitest';
import { actionPose } from '../../../src/match/hoops/view/art/hooper/actionStyle';
import { hooperLook } from '../../../src/match/hoops/view/art/hooper/cast';
import { FRAMES, VIEWS, type HoopsAnim, type View } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';

const look = hooperLook({ name: 'Test', side: 'home', num: 12, pos: 'PF' });
const pose = (anim: HoopsAnim, view: View, frame: number) =>
  hooperPose(look, { anim, view, frame, ball: true, moving: false, left: false });

describe('signature actions', () => {
  it('only styles the chosen action, leaving the standard and missing styles alone', () => {
    for (const anim of Object.keys(FRAMES) as HoopsAnim[]) {
      const base = pose(anim, 'front', 1);
      expect(actionPose(base, undefined, anim, 'front', 1)).toBe(base);
      expect(actionPose(base, 'standard', anim, 'front', 1)).toBe(base);
      if (anim !== 'rebound') expect(actionPose(base, 'power', anim, 'front', 1)).toBe(base);
      if (anim !== 'contest') expect(actionPose(base, 'spring', anim, 'front', 1)).toBe(base);
      if (anim !== 'celebrate') expect(actionPose(base, 'spark', anim, 'front', 1)).toBe(base);
    }
  });

  for (const view of VIEWS) {
    it(view + ' keeps the feet, ball and spin on every beat, even after a seek', () => {
      for (const [anim, style] of [['rebound', 'power'], ['contest', 'spring'], ['celebrate', 'spark']] as const) {
        for (let frame = FRAMES[anim] - 1; frame >= 0; frame--) {
          const base = pose(anim, view, frame);
          const q = actionPose(base, style, anim, view, frame);
          expect(base).toEqual(pose(anim, view, frame));
          expect(q).toEqual(actionPose(pose(anim, view, frame), style, anim, view, frame));
          expect(q.ball).toEqual(base.ball);
          expect(q.spin).toBe(base.spin);
          if (q !== base) {
            for (const { shoulder, elbow, wrist } of [q.nearArm, q.farArm]) {
              expect(Math.hypot(shoulder[0] - elbow[0], shoulder[1] - elbow[1])).toBeLessThan(21);
              expect(Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1])).toBeLessThan(21);
            }
          }
          for (const leg of ['near', 'far'] as const) {
            expect(q[leg].ankle).toEqual(base[leg].ankle);
            expect(q[leg].angle).toBe(base[leg].angle);
          }
        }
      }
    });

    it(view + ' braces low and wide on a rebound without moving either hand or changing the catch', () => {
      for (let f = 0; f < FRAMES.rebound; f++) {
        const base = pose('rebound', view, f);
        const q = actionPose(base, 'power', 'rebound', view, f);
        expect(q.nearArm.wrist).toEqual(base.nearArm.wrist);
        expect(q.farArm.wrist).toEqual(base.farArm.wrist);
        if (f >= 2 && f <= 4) expect(q).toBe(base);
        else {
          expect(q.hip[1]).toBeGreaterThan(base.hip[1]);
          if (f === 0) {
            expect(q.nearArm.elbow[0]).toBeLessThan(base.nearArm.elbow[0]);
            expect(q.farArm.elbow[0]).toBeGreaterThan(base.farArm.elbow[0]);
          }
        }
      }
    });

    it(view + ' coils during the live contest gather and meets the shot at the original reach', () => {
      for (let f = 0; f < FRAMES.contest; f++) {
        const base = pose('contest', view, f);
        const q = actionPose(base, 'spring', 'contest', view, f);
        if (f >= 2) expect(q).toBe(base); // A block can start at 2.
        else {
          expect(q.neck[1] - base.neck[1]).toBeGreaterThan(8);
          expect(q.nearArm.wrist[0]).toBeLessThan(base.nearArm.wrist[0]);
          expect(q.farArm.wrist[1]).toBeGreaterThan(base.farArm.wrist[1]);
        }
      }
    });

    it(view + ' punches a different fist into the air on each half of the celebration', () => {
      const pump = (f: number) => actionPose(pose('celebrate', view, f), 'spark', 'celebrate', view, f);
      const first = pump(2);
      const second = pump(6);
      expect(first.nearArm.wrist[1]).toBeLessThan(first.farArm.wrist[1] - 50);
      expect(second.farArm.wrist[1]).toBeLessThan(second.nearArm.wrist[1] - 50);
      expect(first.headAngle * second.headAngle).toBeLessThan(0);
    });
  }
});
