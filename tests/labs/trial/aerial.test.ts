import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import type { PlayerSnap, Snapshot } from '../../../src/match/core/snapshot';
import { approachKick, watchKick } from '../../../src/labs/art/trial/aerial';
import { drawFrame, frameKey, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const ref = { who: 'A', side: 'home', slot: 0 } as const;
const fielder = { ...ref, x: 20, y: 30, speed: 0, headX: -1, pose: 'idle' } satisfies PlayerSnap;
const f = { via: 'kick', receiver: ref, startedTick: 4, arrivesTick: 80, fromLift: .4,
  from: { x: 50, y: 30 }, to: { x: 20, y: 30 } } as const;
const snapshot: Snapshot = {
  tick: 72, players: [fielder], events: [], phase: { kind: 'play', since: 0 }, label: '',
  ball: { x: 22, y: 30, holder: null, lift: 7, flight: f },
};
const person = uniform('home', 'A', buildKit(0x214459, 0xffdd49, 'v'), { ...appearanceFor('A', 'prop'), number: 10 });
const idle: PitchPicture = { who: 'A', action: 'idle', facing: 'back', left: true, frame: 0, possession: false };
const peak: PitchPicture = { ...idle, action: 'highReach', frame: 3, facing: 'front' };
const caught: PitchPicture = { ...peak, action: 'airCatch', frame: 0, possession: true };

describe('high kick in the trial', () => {
  it('guides only the final descent and cannot move the approach more than the ball radius per axis', () => {
    const loose = { x: 7, y: -21 }, palm = { x: 11, y: -25 };
    for (const progress of [0, 1]) expect(approachKick(loose, palm, progress)).toBe(loose);
    expect(approachKick(loose, palm, .5)).toEqual({ x: 10, y: -24 });
    expect(approachKick({ x: -7, y: -36 }, { x: -11, y: -25 }, .5)).toEqual({ x: -10, y: -36 });
    expect(approachKick({ x: 0, y: 0 }, palm, .5)).toEqual({ x: 4, y: -3 });
  });

  it('turns the named fielder in anticipation and leaves a runner’s stride and heading alone', () => {
    const tired: PitchPicture = { ...idle, action: 'blowing' };
    for (const dir of [-1, 1]) {
      const p = watchKick(tired, fielder, snapshot, dir);
      expect(p).toMatchObject({ action: 'idle', facing: 'front', left: dir < 0, lookUp: 2, possession: false });
      const run = { ...idle, action: 'run', strideFrame: 4 } as const;
      expect(watchKick(run, fielder, snapshot, dir)).toEqual({ ...run, lookUp: 2 });
    }
    expect(watchKick(tired, fielder, { ...snapshot, tick: 67 }, 1)).toBe(tired);
    expect(watchKick(idle, { ...fielder, x: 10 }, snapshot, 1)).toBe(idle);
    expect(watchKick(idle, { ...fielder, slot: 1 }, snapshot, 1)).toBe(idle);
    expect(watchKick(idle, { ...fielder, binned: true }, snapshot, 1)).toBe(idle);
    for (const flight of [{ ...f, grubber: { peak: .5, bounces: 2 } }, { ...f, via: 'pass' as const }]) {
      expect(watchKick(idle, fielder, { ...snapshot, ball: { ...snapshot.ball, flight } }, 1)).toBe(idle);
    }
  });

  it('raises opposite knees only for actual jumpers and keeps a fixed first touch on both sizes', () => {
    const other = { ...fielder, side: 'away' as const, who: 'B' };
    const pair: Snapshot = { ...snapshot, tick: 79,
      highCatch: { at: f.to, plantTick: 76, arrivesTick: 80, players: [other, fielder] } };
    const one = watchKick(peak, fielder, snapshot, 1);
    const two = watchKick(peak, fielder, pair, 1);
    const chase = watchKick({ ...peak, who: 'B' }, other, pair, 1);
    expect(one.jump).toBeUndefined();
    expect(two.jump).toBe('receive');
    expect(chase.jump).toBe('chase');
    const pose = (p: PitchPicture) => matchPose(person.look, p, 0);
    expect(pose(two).far.ankle[1]).toBeLessThan(pose(one).far.ankle[1] - 16);
    expect(pose(chase).near.ankle[1]).toBeLessThan(pose(one).near.ankle[1] - 16);
    for (const size of [44, 88] as const) {
      expect(frameKey(person, two, 0, size)).not.toBe(frameKey(person, one, 0, size));
      expect(frameKey(person, two, 0, size)).toBe(frameKey(person, { ...two, lift: 6 }, 0, size));
      for (const p of [one, two, chase]) {
        const touch = { ...p, action: 'airCatch', frame: 0 } as const;
        expect(pose(touch)).toEqual(pose(p));
        const painted = (p: PitchPicture) => drawFrame(person, p, 0, size).data;
        expect(painted(touch)).toEqual(painted(p));
        expect(painted({ ...touch, possession: true })).not.toEqual(painted(p));
      }
    }
  });

  it('brings the catch to the chest without a hip dip or a jump across the shirt, then joins the real carry', () => {
    for (const facing of ['side', 'front', 'back'] as const) for (const left of [true, false]) {
      for (const strideFrame of [-1, 2, 5, 8]) {
        const p = { ...caught, facing, left, strideFrame };
        const carry = { ...p, action: 'carry' as const };
        const end = hand(person, carry, 1);
        let previous = hand(person, p, 1);
        for (let frame = 1; frame < 6; frame++) {
          const next = hand(person, { ...p, frame }, 1);
          expect(next.y).toBeLessThanOrEqual(end.y + .5);
          expect(Math.hypot(next.x - previous.x, next.y - previous.y)).toBeLessThan(7);
          previous = next;
        }
        expect(previous).toEqual(end);
        expect(matchPose(person.look, { ...p, frame: 5 }, 1)).toEqual(matchPose(person.look, carry, 1));
      }
    }
  });

  it('opens empty hands on a miss instead of cradling an invisible ball', () => {
    const gap = (possession: boolean) => {
      const pose = matchPose(person.look, { ...caught, frame: 2, possession }, 0);
      return pose.free.wrist[0] - pose.carry.wrist[0];
    };
    expect(gap(false)).toBeGreaterThan(gap(true) + 20);
  });
});
