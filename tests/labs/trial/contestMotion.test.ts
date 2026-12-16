import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { highBallAnchor } from '../../../src/art/match/moments';
import { appearanceFor, HEAD_OPTIONS } from '../../../src/art/prototype/player';
import { stance } from '../../../src/labs/art/chibi/carry';
import type { P } from '../../../src/labs/art/chibi/ink';
import { drawFrame, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const kit = buildKit(0x19304d, 0xef3146, 'v');
const look = { ...appearanceFor('A', 'winger'), number: 12 };
const person = uniform('home', 'A', kit, look);
const reach: PitchPicture = { who: 'A', action: 'highReach', frame: 0, facing: 'side', left: false, possession: false };
const take: PitchPicture = { ...reach, action: 'airCatch' };
const pose = (p: PitchPicture) => matchPose(look, p, 0);
const gap = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const feet = (q: ReturnType<typeof pose>) => [q.near.ankle, q.far.ankle, q.near.angle, q.far.angle];
const fold = ({ carry }: ReturnType<typeof pose>) => carry.elbow[1] - (carry.shoulder[1] + carry.wrist[1]) / 2;

describe('chibi contest motion', () => {
  it('loads over planted boots, then drives opposite knees with distinct chest and shoulder leads', () => {
    const still = stance(look, false, reach.facing);
    const receiver = pose({ ...reach, jump: 'receive', frame: 3 });
    const chaser = pose({ ...reach, jump: 'chase', frame: 3 });
    expect(chaser.neck[0] - receiver.neck[0]).toBeGreaterThan(12);
    expect(receiver.carry.shoulder[1]).toBeGreaterThan(receiver.free.shoulder[1]);
    expect(chaser.carry.shoulder[1]).toBeLessThan(chaser.free.shoulder[1]);
    for (const jump of ['receive', 'chase'] as const) {
      const leading = jump === 'receive' ? 'far' : 'near';
      const trailing = jump === 'receive' ? 'near' : 'far';
      const plant = pose({ ...reach, jump });
      const rising = pose({ ...reach, jump, frame: 2 });
      const apex = pose({ ...reach, jump, frame: 3 });
      expect(feet(plant)).toEqual(feet(still));
      expect(plant.hip[1] - apex.hip[1]).toBeGreaterThan(12);
      expect(rising[leading].knee[1]).toBeGreaterThan(apex[leading].knee[1]);
      expect(apex[leading].knee[0] - apex[leading].ankle[0]).toBeGreaterThanOrEqual(19);
      expect(apex[trailing].ankle[0]).toBeLessThan(plant[trailing].ankle[0] - 10);
    }
    for (let frame = 0; frame <= 3; frame++) {
      expect(feet(pose({ ...reach, frame }))).toEqual(feet(still));
    }
  });

  it('keeps the first touch neutral and folds into a cushioned landing before returning to travel', () => {
    for (const cue of [{}, { jump: 'receive' }, { jump: 'chase' }] as const) {
      const peak = { ...reach, ...cue, frame: 3 };
      for (const left of [false, true]) {
        const anchor = highBallAnchor(look);
        expect(hand(person, { ...peak, left }, 0)).toEqual({ x: anchor.x * (left ? -1 : 1), y: anchor.y });
      }
      const first = pose({ ...take, ...cue });
      expect(first).toEqual(pose(peak));
      expect(first).toEqual(pose({ ...take, ...cue, possession: true }));
      for (const possession of [true, false]) {
        const catching = { ...take, ...cue, possession, strideFrame: 2 };
        const lowering = pose({ ...catching, frame: 2 });
        const landing = pose({ ...catching, frame: 3 });
        const push = pose({ ...catching, frame: 4 });
        const travel = pose({ ...catching, action: possession ? 'carry' : 'run' });
        expect(fold(landing) - fold(first)).toBeGreaterThan(10);
        expect(landing.hip[1] - lowering.hip[1]).toBeGreaterThan(8);
        expect(landing.hip[1] - push.hip[1]).toBeGreaterThan(5);
        expect(feet(landing)).toEqual(feet(stance(look, false, take.facing)));
        expect(gap(push.hip, travel.hip)).toBeLessThan(gap(landing.hip, travel.hip));
        expect(pose({ ...catching, frame: 5 })).toEqual(travel);
        if (possession) {
          for (const q of [first, lowering, landing, push]) {
            expect(gap(q.carry.wrist, q.centre)).toBeLessThan(17);
            expect(gap(q.free.wrist, q.centre)).toBeLessThan(17);
          }
        }
      }
    }
    const open = pose({ ...take, frame: 2 });
    const hold = pose({ ...take, frame: 2, possession: true });
    expect(gap(open.carry.wrist, open.free.wrist) - gap(hold.carry.wrist, hold.free.wrist)).toBeGreaterThan(20);
  });

  it('leaves room for every head and for both raised arms on the two pitch sizes', () => {
    for (const head of HEAD_OPTIONS) {
      const tall = uniform('home', 'A', kit, { ...look, build: 'stocky', stature: 2, head });
      for (const facing of ['front', 'side', 'back'] as const) {
        for (const jump of ['chase', 'receive'] as const) {
          const peaks = [
            { ...reach, jump, facing, frame: 2 },
            { ...take, jump, facing, frame: 0, possession: true },
            { ...take, jump, facing, frame: 3 },
          ];
          for (const p of peaks) for (const size of [44, 88] as const) {
            const pixels = drawFrame(tall, p, 0, size);
            const margin = [];
            for (let x = 0; x < pixels.w; x++) margin.push(pixels.get(x, 0).alpha, pixels.get(x, pixels.h - 1).alpha);
            for (let y = 0; y < pixels.h; y++) margin.push(pixels.get(0, y).alpha, pixels.get(pixels.w - 1, y).alpha);
            expect(Math.max(...margin), [head, facing, jump, p.action, p.frame, size].join('/')).toBe(0);
          }
        }
      }
    }
  });
});
