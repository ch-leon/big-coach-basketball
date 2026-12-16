import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor, CENTRE, FOOT } from '../../../src/art/prototype/player';
import type { P } from '../../../src/labs/art/chibi/ink';
import { hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const person = uniform('home', 'A', buildKit(0x19304d, 0xef3146, 'v'), appearanceFor('A', 'halfback'));
const picture: PitchPicture = { who: 'A', action: 'pass', facing: 'side', left: false, frame: 0, strideFrame: 2, possession: false };
const pose = (p: PitchPicture) => matchPose(person.look, p, 0);
const distance = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const tuckWeights = [1, .9, .75, .46, .18, 0];

function catchCentre(settled: ReturnType<typeof pose>, facing: PitchPicture['facing'], frame: number): P {
  const [x, y] = settled.centre;
  const [neckX, neckY] = settled.neck;
  const weight = tuckWeights[frame]!;
  return [x + (neckX + (facing === 'side' ? 30 : 16) - x) * weight, y + (neckY + 17 - y) * weight];
}

describe('chibi pass and catch articulation', () => {
  it('keeps the two release palms at the scripted carry point in either direction', () => {
    for (const facing of ['front', 'side', 'back'] as const) {
      for (const turn of [undefined, true] as const) {
        const release = { x: -6, y: -15 };
        const p = { ...picture, facing, ...(turn && { turn }) };
        const launch = pose({ ...p, release });
        const joint = pose({ ...p, frame: 5 });
        const centre: P = [4 * (CENTRE + release.x * (turn ? -1 : 1)), 4 * (FOOT + release.y)];
        expect(distance(launch.carry.wrist, centre)).toBeLessThan(16);
        expect(distance(launch.free.wrist, centre)).toBeLessThan(16);
        expect(launch.carry.shoulder[1] - launch.free.shoulder[1]).toBeGreaterThan(5);
        expect(launch.near).toEqual(joint.near);
        expect(launch.far).toEqual(joint.far);
        expect(launch.centre).toEqual(joint.centre);
      }
    }
  });

  it('sweeps the empty arms across the body before rejoining the current stride', () => {
    const follow = pose({ ...picture, frame: 1 });
    const recover = pose({ ...picture, frame: 3 });
    const travel = pose({ ...picture, frame: 5 });
    expect(follow.carry.shoulder[1] - follow.free.shoulder[1]).toBeLessThan(-7);
    expect(follow.carry.wrist[0]).toBeGreaterThan(recover.carry.wrist[0]);
    expect(recover.carry.wrist[0]).toBeGreaterThan(travel.carry.wrist[0]);
    expect([follow.near, follow.far]).toEqual([travel.near, travel.far]);
    expect(travel.nearHand).toBe('fist');
    expect(travel.farHand).toBeUndefined();
    expect(travel.tilt).toBeUndefined();
  });

  it('opens both hands for a tracked incoming pass before the catch closes them', () => {
    const ready = pose({ ...picture, action: 'receive' });
    const reach = pose({ ...picture, action: 'receive', frame: 1 });
    const gather = pose({ ...picture, action: 'catch', possession: true });
    expect(ready.nearHand).toBe('palm');
    expect(ready.farHand).toBe('palm');
    expect(reach.carry.wrist[0]).toBeGreaterThan(ready.carry.wrist[0]);
    expect(distance(reach.carry.wrist, reach.free.wrist)).toBeGreaterThan(distance(gather.carry.wrist, gather.free.wrist));
    expect(reach.centre).toEqual(ready.centre);
    expect([reach.near, reach.far]).toEqual([ready.near, ready.far]);
  });

  it('gathers with bent elbows along the original catch centres through the tuck', () => {
    for (const facing of ['front', 'side', 'back'] as const) {
      for (const left of [true, false]) {
        const p = { ...picture, action: 'catch' as const, facing, left, possession: true };
        const settled = pose({ ...p, frame: 5 });
        for (const frame of [0, 1, 2, 3, 4, 5]) {
          const q = pose({ ...p, frame });
          const centre = catchCentre(settled, facing, frame);
          expect(q.centre).toEqual(centre);
          expect(hand(person, { ...p, frame }, 0)).toEqual({
            x: (centre[0] / 4 - CENTRE) * (left ? -1 : 1), y: centre[1] / 4 - FOOT,
          });
          expect([q.near, q.far]).toEqual([settled.near, settled.far]);
        }
        const gather = pose(p);
        const cushion = pose({ ...p, frame: 1 });
        const bend = (q: ReturnType<typeof pose>) => q.carry.elbow[1] - (q.carry.wrist[1] + q.carry.shoulder[1]) / 2;
        expect(bend(cushion)).toBeGreaterThan(bend(gather));
        expect(cushion.neck[1]).toBeGreaterThan(gather.neck[1]);
        expect(distance(gather.carry.wrist, gather.centre)).toBeLessThan(16);
        expect(distance(gather.free.wrist, gather.centre)).toBeLessThan(16);
      }
    }
  });
});
