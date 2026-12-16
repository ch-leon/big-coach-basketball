import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { drawFrame, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const person = uniform('home', 'A', buildKit(0x19304d, 0xef3146, 'v'), appearanceFor('A', 'halfback'));
const picture: PitchPicture = { who: 'A', action: 'ready', facing: 'side', left: false, frame: 0, possession: false };
const pose = (p: PitchPicture, half = 0) => matchPose(person.look, p, half);
const ankles = (q: ReturnType<typeof pose>) => [q.near.ankle, q.far.ankle];

describe('chibi defensive reactions', () => {
  it('shifts across the same two planted boots and rises on the last ready beat', () => {
    const first = pose(picture);
    const second = pose({ ...picture, frame: 1 });
    const rise = pose({ ...picture, frame: 2 });
    expect(ankles(first)).toEqual(ankles(second));
    expect(ankles(first)).toEqual(ankles(rise));
    expect(first.hip[0]).toBeLessThan(second.hip[0]);
    expect(rise.hip[1]).toBeLessThan(second.hip[1]);
    expect(first.free.wrist[1]).toBeLessThan(first.carry.wrist[1]);
  });

  it('keeps the rear knee below the hip and tracking the planted toe through every ready beat', () => {
    for (const facing of ['front', 'side', 'back'] as const) {
      for (const stature of [-2, 0, 2]) {
        const look = { ...person.look, stature };
        const ready = { ...picture, facing };
        const plant = matchPose(look, ready, 0);
        for (const frame of [0, 1, 2]) {
          const current = matchPose(look, { ...ready, frame }, 0);
          const { hip, knee, ankle, left, angle } = current.far;
          expect(ankles(current)).toEqual(ankles(plant));
          expect(knee[1]).toBeGreaterThan(hip[1]);
          expect(knee[1]).toBeLessThan(ankle[1] - 10);
          const profile = facing === 'side';
          expect((knee[0] - ankle[0]) * (profile ? 1 : -1)).toBeGreaterThan(0);
          expect(Math.abs(knee[0] - ankle[0])).toBeLessThan(8);
          expect(left).toBe(!profile);
          expect(angle).toBe(0);
          expect(matchPose(look, { ...ready, frame, left: true }, 0).far).toEqual(current.far);
        }
      }
    }
  });

  it('lowers a moving guard as the carrier closes while preserving the stride anchors', () => {
    for (const facing of ['front', 'side', 'back'] as const) {
      for (const half of [0, 1]) {
        const run = { ...picture, facing, action: 'run', strideFrame: 2, movement: 'drive' } as const;
        const alert = pose({ ...run, action: 'guard' }, half);
        const close = pose({ ...run, action: 'guard', frame: 1 }, half);
        expect(ankles(alert)).toEqual(ankles(pose(run, half)));
        expect(ankles(alert)).toEqual(ankles(close));
        expect(alert.centre).toEqual(close.centre);
        expect(alert.hip[1]).toBeLessThan(close.hip[1]);
        expect(alert.free.wrist[0]).toBeLessThan(close.free.wrist[0]);
        expect(close.free.wrist[1]).toBeLessThan(close.carry.wrist[1]);
        expect([close.nearHand, close.farHand]).toEqual(['palm', 'palm']);
      }
    }
  });

  it('draws distinct defensive silhouettes at both pitch sizes', () => {
    const guard = { ...picture, action: 'guard', strideFrame: 2 } as const;
    const frames = [picture, { ...picture, frame: 1 }, { ...picture, frame: 2 }, guard, { ...guard, frame: 1 }];
    for (const size of [44, 88] as const) {
      const rendered = frames.map(p => drawFrame(person, p, 0, size));
      const silhouettes = rendered.map(({ data }) => data.filter((_, i) => i % 4 === 3).join(','));
      expect(new Set(silhouettes).size).toBe(frames.length);
    }
  });
});
