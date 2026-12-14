import { describe, it, expect } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor, CENTRE, FOOT } from '../../../src/art/prototype/player';
import type { BallFlightSnap, Snapshot } from '../../../src/match/core/snapshot';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';
import { drawCarry } from '../../../src/labs/art/chibi/carry';
import { drawFrame, frameKey, hand, uniform } from '../../../src/labs/art/trial/frame';
import { aim } from '../../../src/labs/art/trial/passing';
import { matchPose, substep, supported } from '../../../src/labs/art/trial/pose';

const player = { who: 'A', side: 'home', slot: 0 } as const;
const receiver = { who: 'B', side: 'home', slot: 1 } as const;
const kit = buildKit(0x19304d, 0xef3146, 'v');
const person = uniform('home', 'A', kit, { ...appearanceFor('A', 'halfback'), number: 10 });
const p: PlayerPicture = { who: 'A', facing: 'front', left: false, action: 'carry', frame: 0, strideFrame: 0, possession: true };
const flight: BallFlightSnap = {
  via: 'pass', from: { x: 22, y: 25 }, to: { x: 20, y: 30 }, fromLift: 1, startedTick: 100, arrivesTick: 107,
  receiver, source: { player, speed: 6, headX: 1, headY: 0, odometer: 1.6, legs: 90, blown: false },
};
const snapshot: Snapshot = { tick: 100, phase: { kind: 'play', since: 90 }, players: [], label: '', events: [],
  ball: { holder: null, x: 22, y: 25, lift: 1, flight } };

describe('ordinary movement at either lab size', () => {
  it('checks known pictures and prohibits a held ball on a passer or runner', () => {
    expect(supported({ ...p, action: 'run' })).toBe(false);
    expect(supported({ ...p, action: 'airCatch' })).toBe(true);
    expect(supported({ ...p, action: 'pass', possession: false })).toBe(true);
    expect(supported({ ...p, action: 'pass', possession: true })).toBe(false);
    expect(supported({ ...p, action: 'unknown' } as unknown as PlayerPicture)).toBe(false);
  });

  it('never advances a planted boot from the wall clock', () => {
    const moving = { odometer: .45, slot: 0 };
    expect(substep(moving, p)).toBe(1);
    expect(substep({ ...moving, odometer: .2 }, p)).toBe(0);
    expect(substep(moving, { ...p, strideFrame: -1 })).toBe(0);
    expect(substep(moving, { ...p, movement: 'brake' })).toBe(0);
    expect(substep({ slot: 2 }, p)).toBe(0);
  });

  it('keeps both pass endpoints at the painted centres, including a mirrored catch', () => {
    for (const left of [true, false]) for (const action of ['catch', 'carry'] as const) {
      for (const facing of ['front', 'back', 'side'] as const) for (const resolution of [44, 88] as const) {
        const picture = { ...p, facing, left, action };
        const pose = matchPose(person.look, picture, 1);
        const { anchors } = drawCarry(person.look, { resolution, pose, kit, left, facing });
        const point = hand(person, picture, 1);
        expect(point.x).toBeCloseTo(anchors.heldBall[0] - anchors.ground[0]);
        expect(point.y).toBeCloseTo(anchors.heldBall[1] - FOOT);
      }
    }
  });

  it('turns the upper body to the actual pass while preserving the feet and keying the release', () => {
    const pass: PlayerPicture = { ...p, action: 'pass', possession: false, strideFrame: 2, facing: 'back' };
    const release = aim(pass, person, snapshot, snapshot, 1);
    const other = aim(pass, person, snapshot, snapshot, -1);
    expect(!!release.turn).not.toBe(!!other.turn);
    expect(release.release).toBeDefined();
    expect(frameKey(person, release, 1, 44)).not.toBe(frameKey(person, pass, 1, 44));
    expect(frameKey(person, { ...pass, turn: true }, 1, 44)).not.toBe(frameKey(person, pass, 1, 44));
    const { release: start } = release;
    expect(frameKey(person, { ...pass, release: { x: start!.x, y: start!.y + 1 } }, 1, 44))
      .not.toBe(frameKey(person, { ...pass, release: start! }, 1, 44));
    for (const size of [44, 88] as const) {
      const before = drawFrame(person, pass, 1, size);
      const after = drawFrame(person, { ...pass, turn: true }, 1, size);
      const row = 32 * size / 44;
      const start = row * size * 4;
      expect(after.data.slice(start).some(v => v !== 0)).toBe(true);
      expect(after.data.slice(start).every((v, i) => v === before.data[start + i])).toBe(true);
    }
  });

  it('reconstructs the same catch direction on a fresh seek with only the previous flight', () => {
    const receiving = uniform('home', 'B', kit, appearanceFor('B', 'winger'));
    const catchPic = { ...p, action: 'catch' as const, who: 'B' };
    const prev = { ...snapshot, tick: 106 };
    const held = { ...snapshot, tick: 107, ball: { holder: receiver, x: 20, y: 30, lift: 1 } };
    const before = aim(catchPic, receiving, prev, prev, -1);
    const after = aim(catchPic, receiving, prev, held, -1);
    expect(before).toEqual(after);
    expect(after.turn).toBe(true);
    const pose = matchPose(receiving.look, after, 0);
    expect(hand(receiving, after, 0).x).toBeCloseTo(CENTRE - pose.centre[0] / 4);
    expect(aim(catchPic, receiving, held, held, -1).turn).toBeUndefined();
  });
});
