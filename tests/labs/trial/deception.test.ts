import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor, CENTRE, FOOT } from '../../../src/art/prototype/player';
import type { Snapshot } from '../../../src/match/core/snapshot';
import type { P } from '../../../src/labs/art/chibi/ink';
import { drawFrame, hand, uniform } from '../../../src/labs/art/trial/frame';
import { emptyTackle } from '../../../src/labs/art/trial/miss';
import { launchHeight, missedPose } from '../../../src/labs/art/trial/missPose';
import { aim } from '../../../src/labs/art/trial/passing';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const person = uniform('home', 'A', buildKit(0x19304d, 0xef3146, 'v'), {
  ...appearanceFor('A', 'halfback'), runningRole: 'halfback', number: 7,
});
const snap: Snapshot = { players: [], label: '', tick: 7, events: [], ball: { holder: null, lift: 0, x: 4, y: 5 } };
const picture: PitchPicture = { who: 'A', action: 'carry', facing: 'front', left: false, frame: 0, possession: true };
const pose = (p: PitchPicture) => matchPose(person.look, p, 0);
const distance = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function beats(p: PitchPicture, opposite: boolean) {
  return [0, 1, 2].map(beat => aim({ ...p, frame: beat + (opposite ? 3 : 0) }, person, snap, snap, 1));
}

describe('chibi dummy pass and interception', () => {
  it('shows and withdraws the same ball while the boots follow the recorded gait', () => {
    for (const facing of ['front', 'side', 'back'] as const) for (const strideFrame of [-1, 2, 7]) {
      const carry: PitchPicture = { ...picture, facing, strideFrame, ...(strideFrame >= 0 && { sole: [3, 0] }) };
      const settled = pose(carry);
      for (const opposite of [true, false]) {
        const [prep, show, withdraw] = beats({ ...carry, action: 'dummyPass', left: opposite }, opposite);
        const [ready, extended, tucked] = [prep, show, withdraw].map(pose);
        expect(extended.centre[0] - ready.centre[0]).toBeGreaterThan(30);
        expect(distance(extended.carry.wrist, extended.centre)).toBeLessThan(16);
        expect(distance(extended.free.wrist, extended.centre)).toBeLessThan(16);
        expect(extended.farHand).toBe('palm');
        const dx = hand(person, show, 0).x;
        expect(Math.sign(dx)).toBe(opposite ? -1 : 1);
        expect(withdraw.left).toBe(carry.left);
        expect(hand(person, withdraw, 0)).toEqual(hand(person, carry, 0));
        for (const q of [ready, extended, tucked]) expect([q.near, q.far]).toEqual([settled.near, settled.far]);
      }
    }
  });

  it('opens up, tackles empty air in the passing lane and lands on the correct side', () => {
    const at = { x: 100, y: 80 };
    for (const towardY of [-1, 1] as const) for (const mirror of [-1, 1]) {
      const frame = (age: number) => emptyTackle({ startedTick: 18, towardY }, 18 + age, mirror, at);
      expect(frame(1)).toBeUndefined();
      const jump = frame(7)!;
      expect(jump.left).toBe(towardY * mirror > 0);
      expect(jump.back).toBe(towardY < 0);
      expect(Math.sign(jump.x - at.x)).toBe(-towardY * mirror);
      expect(Math.sign(jump.y - at.y)).toBe(towardY);
      const reach = (age: number) => {
        const { carry, free } = missedPose(frame(age)!).pose;
        return distance(carry.wrist, free.wrist);
      };
      expect(reach(5.6)).toBeGreaterThan(reach(8.8));
      expect(launchHeight(jump)).toBeGreaterThan(0);
      expect(launchHeight(frame(12)!)).toBe(0);
      expect(frame(17.9)).toMatchObject(at);
      expect(frame(18)).toBeUndefined();
    }
  });

  it('shows a convincing fake with both wrists still on the ball', () => {
    const common: PitchPicture = { ...picture, frame: 1, action: 'dummyPass', strideFrame: 4 };
    const easy = pose(common), sold = pose({ ...common, showBall: 2 });
    expect(sold.centre[0]).toBeGreaterThan(easy.centre[0]);
    for (const arm of [sold.free, sold.carry]) expect(distance(arm.wrist, sold.centre)).toBeLessThan(16);
    expect(sold.near.ankle).toEqual(easy.near.ankle);
    expect(sold.far.ankle).toEqual(easy.far.ankle);
  });

  it('reaches with one arm, supports the take with both hands, then resumes the return', () => {
    for (const facing of ['front', 'side', 'back'] as const) for (const left of [true, false]) {
      const carry = { ...picture, facing, left, strideFrame: 5 };
      const settled = pose(carry);
      for (const opposite of [true, false]) {
        const [reach, take, turn] = beats({ ...carry, action: 'intercept' }, opposite);
        const [r, t, c] = [reach, take, turn].map(pose);
        expect(Math.sign(hand(person, reach, 0).x)).toBe(left !== opposite ? -1 : 1);
        expect(Math.abs(hand(person, take, 0).x)).toBeLessThan(Math.abs(hand(person, reach, 0).x));
        expect(r.nearHand).toBe('palm');
        expect(r.farHand).toBeUndefined();
        expect(r.carry.wrist[1]).toBeLessThan(r.free.wrist[1]);
        expect(distance(r.carry.wrist, r.centre)).toBeLessThan(16);
        expect(t.farHand).toBe('palm');
        expect(distance(t.free.wrist, t.centre)).toBeLessThan(16);
        expect([r.near, r.far, t.near, t.far]).toEqual([settled.near, settled.far, settled.near, settled.far]);
        expect(c).toEqual(settled);
        expect(hand(person, turn, 0)).toEqual(hand(person, carry, 0));
      }
    }
  });

  it('shows the oval on the reach and hides it when the returner tucks it out of sight', () => {
    const ballGreen = 0x309960;
    for (const facing of ['front', 'side', 'back'] as const) for (const action of ['dummyPass', 'intercept'] as const) {
      for (const opposite of [true, false]) for (const size of [44, 88] as const) {
        const frames = beats({ ...picture, action, facing, left: true, strideFrame: 0 }, opposite);
        const hashes = frames.map(p => drawFrame(person, p, 0, size).data.join(','));
        expect(new Set(hashes).size).toBe(3);
        for (const p of frames) {
          const held = drawFrame(person, p, 0, size);
          const empty = drawFrame(person, { ...p, possession: false }, 0, size);
          const grip = hand(person, { ...p, left: false }, 0);
          const mirrored = hand(person, { ...p, left: true }, 0);
          expect(grip).toEqual({ x: -mirrored.x, y: mirrored.y });
          const scale = size / 44;
          const x = Math.round((CENTRE + grip.x) * scale), y = Math.round((FOOT + grip.y) * scale);
          let withBall = false, withoutBall = false;
          for (let row = y - 4 * scale; row <= y + 4 * scale; row++) for (let col = x - 5 * scale; col <= x + 5 * scale; col++) {
            withBall ||= held.get(col, row).color === ballGreen;
            withoutBall ||= empty.get(col, row).color === ballGreen;
          }
          const hidden = facing === 'back' && p.frame % 3 === 2;
          expect(withBall, `${action} ${facing} ${p.frame} ${size}`).toBe(!hidden);
          expect(withoutBall).toBe(false);
          for (let row = 0; row < held.h; row++) {
            expect(held.get(0, row).alpha).toBe(0);
            expect(held.get(held.w - 1, row).alpha).toBe(0);
          }
        }
      }
    }
  });
});
