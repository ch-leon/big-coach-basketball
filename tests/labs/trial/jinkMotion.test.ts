import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { CARRIERS, referenceLook } from '../../../src/labs/art/chibi/identity';
import type { P } from '../../../src/labs/art/chibi/ink';
import { drawFrame, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';
import type { PlayerSnap } from '../../../src/match/core/snapshot';
import { playerPicture } from '../../../src/match/view/playerPicture';

const runner = CARRIERS[2];
const look = referenceLook(runner.id, runner.position);
const person = uniform('home', runner.id, buildKit(0x19304d, 0xef3146, 'v'), look);
const spine = (q: ReturnType<typeof matchPose>) => q.neck[0] - q.hip[0];
const runnerPicture: PitchPicture = {
  who: runner.id, action: 'carry', frame: 0, strideFrame: 0, facing: 'front', left: false, possession: true,
};

describe('a successful chibi sidestep', () => {
  it.each(['cutForward', 'cutBack'] as const)('feints away from %s, compresses, then counterleans and rises', movement => {
    const side = movement === 'cutForward' ? 1 : -1;
    for (const facing of ['front', 'back', 'side'] as const) {
      const beat = (jink: 0 | 1 | 2 | 3) => {
        const frame = jink < 2 ? 0 : 3;
        const sole: P = [4, 0];
        const p = { ...runnerPicture, movement, facing, frame, strideFrame: frame, sole };
        const cut: PitchPicture = { ...p, jink };
        const q = matchPose(look, cut, 0);
        const base = matchPose(look, p, 0);
        expect(q.centre).toEqual(base.centre);
        expect(q.carry.wrist).toEqual(base.carry.wrist);
        expect([q.near.ankle, q.near.angle, q.far.ankle, q.far.angle])
          .toEqual([base.near.ankle, base.near.angle, base.far.ankle, base.far.angle]);
        const ball = hand(person, cut, 0);
        expect(hand(person, { ...cut, left: true }, 0)).toEqual({ x: -ball.x, y: ball.y });
        return q;
      };
      const [feint, load, cut, exit] = [beat(0), beat(1), beat(2), beat(3)] as const;
      expect(side * spine(feint)).toBeLessThan(0);
      expect(side * spine(load)).toBeLessThan(side * spine(feint));
      expect(load.hip[1]).toBeGreaterThan(feint.hip[1]);
      expect(side * spine(cut)).toBeGreaterThan(12);
      expect(side * (cut.free.wrist[0] - cut.free.shoulder[0])).toBeLessThan(-12);
      expect(Math.abs(spine(exit))).toBeLessThan(Math.abs(spine(cut)));
      expect(exit.hip[1]).toBeLessThan(cut.hip[1]);
    }
  });

  it('stretches toward the missed lane before recoiling and recovering on the same boots', () => {
    const p: PitchPicture = { ...runnerPicture, action: 'wrongFoot', possession: false, strideFrame: -1 };
    const reach = matchPose(look, { ...p, frame: 1 }, 0);
    const recoil = matchPose(look, { ...p, frame: 3 }, 0);
    const ready = matchPose(look, { ...p, frame: 5 }, 0);
    expect(reach.nearHand).toBe('palm');
    expect(reach.farHand).toBe('palm');
    expect(reach.free.wrist[0] - reach.free.shoulder[0]).toBeGreaterThan(32);
    expect(spine(reach)).toBeGreaterThan(12);
    expect(spine(recoil)).toBeLessThan(0);
    expect(recoil.hip[1]).toBeLessThan(reach.hip[1]);
    expect(ready).toEqual(matchPose(look, { ...p, action: 'idle' }, 0));
    for (const q of [reach, recoil]) {
      expect([q.near.ankle, q.far.ankle]).toEqual([ready.near.ankle, ready.far.ankle]);
    }
    for (const size of [44, 88] as const) {
      const frames = [1, 3, 5].map(frame => drawFrame(person, { ...p, frame }, 0, size).data);
      expect(frames[0]).not.toEqual(frames[1]);
      expect(frames[1]).not.toEqual(frames[2]);
    }
  });

  it('only reacts to a recorded defender lock and mirrors the attempted lane with the pitch', () => {
    const defender: PlayerSnap = {
      side: 'home', who: runner.id, slot: 0, x: 40, y: 30, speed: 0, headX: 1, headY: 0,
      pose: 'tackled', poseUntil: 112,
    };
    const stepped: PlayerSnap = {
      ...defender, step: { role: 'defender', startedTick: 100, untilTick: 112, reachX: 0, reachY: 1 },
    };
    const picture = (p: PlayerSnap, tick: number, screenDir: number) => playerPicture(p, p, tick, null, screenDir);
    expect(picture(stepped, 99, 1)).toEqual(picture(defender, 99, 1));
    expect(picture(defender, 102, 1).action).toBe('tackled');
    expect(picture(stepped, 112, 1)).toEqual(picture(defender, 112, 1));
    const reach = picture(stepped, 102, 1), mirror = picture(stepped, 102, -1);
    expect(reach).toMatchObject({ action: 'wrongFoot', frame: 1, facing: 'front' });
    expect(mirror).toEqual({ ...reach, left: !reach.left });
    expect(matchPose(look, mirror, 0)).toEqual(matchPose(look, reach, 0));
  });
});
