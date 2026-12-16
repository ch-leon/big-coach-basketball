import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { PICKUP_BALL_X } from '../../../src/art/match/moments';
import { appearanceFor, CENTRE, FOOT } from '../../../src/art/prototype/player';
import { drawFrame, hand, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';
import { BALL_CENTRE_Y } from '../../../src/match/view/aerialBall';
import { playerPicture } from '../../../src/match/view/playerPicture';
import type { PlayerSnap } from '../../../src/match/core/snapshot';

const look = { ...appearanceFor('A', 'prop'), number: 10 };
const person = uniform('home', 'A', buildKit(0x19304d, 0xef3146, 'v'), look);
const pose = (p: PitchPicture) => matchPose(look, p, 0);
const pickup: PitchPicture = { who: 'A', action: 'groundPickup', frame: 0, facing: 'front', possession: false, left: false };
const runner: PlayerSnap = { who: 'A', side: 'home', slot: 0, x: 40, y: 20, speed: 5, headX: 1,
  pose: 'fend', poseUntil: 106 };

describe('chibi fend and ground pickup', () => {
  it('loads the free arm, palms away and rejoins the current distance stride', () => {
    const beats = Array.from({ length: 6 }, (_, n) => playerPicture(
      { ...runner, odometer: 3 + n / 4 }, runner, 100 + n, runner, 1));
    for (const facing of ['front', 'side', 'back'] as const) {
      const stride = { facing, sole: [6, -1] as [number, number] };
      const phases = beats.map(p => pose({ ...p, ...stride }));
      const [load, extend, , fold] = phases;
      expect(load!.free.elbow[0]).toBeLessThan(load!.free.shoulder[0]);
      expect(extend!.free.wrist[0] - extend!.free.shoulder[0]).toBeGreaterThan(32);
      expect(extend!.farHand).toBe('palm');
      expect(fold!.free.wrist[0] - fold!.free.shoulder[0]).toBeLessThan(35);
      for (const [i, p] of beats.entries()) {
        expect(p).toMatchObject({ action: 'fend', possession: true, frame: [2, 3, 3, 4, 4, 5][i] });
        const carry = pose({ ...p, ...stride, action: 'carry', frame: 0 });
        const q = phases[i]!;
        expect([q.near.ankle, q.far.ankle]).toEqual([carry.near.ankle, carry.far.ankle]);
        expect(q.carry.wrist).toEqual(carry.carry.wrist);
        expect(q.centre).toEqual(carry.centre);
        if (i === 5) expect(q).toEqual(carry);
      }
    }
  });

  it.each([false, true])('joins the turf ball with both palms before lifting it with left=%s', left => {
    const p = { ...pickup, left };
    const bend = pose(p);
    const reaching = pose({ ...p, frame: 1 });
    const taken = { ...p, frame: 2, possession: true };
    const scoop = pose(taken);
    expect(bend.neck[1]).toBeLessThan(scoop.neck[1]);
    expect(scoop).toEqual(reaching);
    expect([scoop.nearHand, scoop.farHand]).toEqual(['palm', 'palm']);
    expect(scoop.free.wrist[0]).toBeLessThan(scoop.centre[0]);
    expect(scoop.carry.wrist[0]).toBeGreaterThan(scoop.centre[0]);
    expect(hand(person, taken, 0)).toEqual({ x: left ? -PICKUP_BALL_X : PICKUP_BALL_X, y: BALL_CENTRE_Y });
    const rises = [3, 4].map(frame => pose({ ...taken, frame }));
    for (const [i, q] of [scoop, ...rises].entries()) {
      expect(q.centre[1]).toBeLessThan(i === 0 ? 4 * FOOT : [scoop, ...rises][i - 1]!.centre[1]);
      expect(q.near.ankle[1]).toEqual(bend.near.ankle[1]);
      expect(q.far.ankle[1]).toEqual(bend.far.ankle[1]);
    }
    expect(pose({ ...taken, frame: 5, strideFrame: 3 })).toEqual(pose({ ...taken, action: 'carry', frame: 0, strideFrame: 3 }));
  });

  it.each([44, 88] as const)('contains the silhouette and draws a single oval on receipt at %i px', size => {
    for (const facing of ['front', 'side', 'back'] as const) for (const left of [false, true]) {
      const p = { ...pickup, facing, left };
      const empty = drawFrame(person, { ...p, frame: 1 }, 0, size);
      const held = drawFrame(person, { ...p, frame: 2, possession: true }, 0, size);
      expect(drawFrame(person, { ...p, frame: 2 }, 0, size).data).toEqual(empty.data);
      const x = (CENTRE + PICKUP_BALL_X) * size / 44, y = (FOOT + BALL_CENTRE_Y) * size / 44;
      let changed = 0;
      for (let row = 0; row < held.h; row++) for (let col = 0; col < held.w; col++) {
        if (empty.get(col, row).color === held.get(col, row).color && empty.get(col, row).alpha === held.get(col, row).alpha) continue;
        changed++;
        expect(Math.abs(col - x) * 44 / size).toBeLessThan(6);
        expect(Math.abs(row - y) * 44 / size).toBeLessThan(4);
      }
      expect(changed).toBeGreaterThan(8);
      const pickupFrames = Array.from({ length: 6 }, (_, frame) => ({ ...p, frame, possession: frame >= 2 }));
      const fendFrames = Array.from({ length: 6 }, (_, strideFrame) => ({
        ...p, action: 'fend' as const, frame: 3, possession: true, strideFrame,
      }));
      for (const sample of [...pickupFrames, ...fendFrames]) {
        const tile = drawFrame(person, sample, 0, size);
        let edgeOpacity = 0;
        for (let row = 0; row < tile.h; row++) {
          edgeOpacity += tile.get(0, row).alpha + tile.get(tile.w - 1, row).alpha;
        }
        for (let col = 0; col < tile.w; col++) {
          edgeOpacity += tile.get(col, 0).alpha + tile.get(col, tile.h - 1).alpha;
        }
        expect(edgeOpacity, JSON.stringify(sample)).toBe(0);
      }
    }
  });
});
