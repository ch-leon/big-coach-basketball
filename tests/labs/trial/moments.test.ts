import { describe, it, expect } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { highBallAnchor, MOMENT_ACTIONS, PICKUP_BALL_X, TEE, TEED_BALL, TEE_X } from '../../../src/art/match/moments';
import { appearanceFor, CENTRE, FOOT, WIDTH, HEIGHT } from '../../../src/art/prototype/player';
import type { LivePlayerAction } from '../../../src/art/match/livePlayer';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';
import { drawFrame, hand, uniform } from '../../../src/labs/art/trial/frame';
import { aim } from '../../../src/labs/art/trial/passing';
import { matchPose, supported } from '../../../src/labs/art/trial/pose';
import type { Snapshot } from '../../../src/match/core/snapshot';

const person = uniform('home', 'A', buildKit(0x19304d, 0xef3146, 'v'), { ...appearanceFor('A', 'prop'), number: 10 });
function pic(action: LivePlayerAction, frame: number, possession = false, left = false): PlayerPicture {
  return { who: 'A', facing: 'front', action, frame, possession, left };
}
const snap: Snapshot = { players: [], label: '', tick: 7, events: [], ball: { holder: null, lift: 0, x: 4, y: 5 } };

describe('League match moments', () => {
  it('paints every authored moment, scramble and reaction at both pitch sizes', () => {
    const actions = [
      ...MOMENT_ACTIONS, 'idle', 'run', 'tackle', 'tackled', 'down', 'ptb', 'dummyHalf', 'scrumBind', 'scrumHook',
      'pass', 'catch', 'fend', 'carry', 'ready', 'call', 'receive', 'guard', 'dummyPass', 'intercept', 'wrongFoot',
      'handsOnHead', 'handsOnHips', 'armsFolded',
    ] as const;
    // A new action in the game needs an explicit trial decision.
    const missing: Record<Exclude<LivePlayerAction, typeof actions[number]>, never> = {};
    expect(missing).toEqual({});
    for (const action of actions) {
      const p = pic(action, 3, ['carry', 'dummyPass', 'intercept', 'airCatch', 'goalRoutine', 'dive', 'ptb'].includes(action));
      expect(supported(p), action).toBe(true);
      for (const size of [44, 88] as const) {
        const pixels = drawFrame(person, p, 0, size);
        expect([pixels.w, pixels.h]).toEqual([size, HEIGHT * size / WIDTH]);
        expect(pixels.data.some(v => v !== 0), action).toBe(true);
      }
    }
  });

  it('uses the real high-ball anchor on the catch, then hands the player back to travel', () => {
    for (const left of [true, false]) for (const stature of [-1, 0, 1]) {
      const wearer = { ...person, look: { ...person.look, stature } };
      const target = highBallAnchor(wearer.look);
      for (const p of [pic('highReach', 3, false, left), pic('airCatch', 0, false, left), pic('airCatch', 0, true, left)]) {
        expect(hand(wearer, p, 0)).toEqual({ x: left ? -target.x : target.x, y: target.y });
      }
      expect(hand(wearer, pic('groundPickup', 2, true, left), 0)).toEqual({ x: left ? -PICKUP_BALL_X : PICKUP_BALL_X, y: -1.5 });
      for (const action of ['airCatch', 'groundPickup', 'quickTap'] as const) {
        expect(matchPose(wearer.look, pic(action, 5, true, left), 0)).toEqual(matchPose(wearer.look, pic('carry', 0, true, left), 0));
      }
    }
  });

  it('keeps the oval on the tee until the strike and the empty tee on the posts side', () => {
    for (const size of [44, 88] as const) {
      const scale = size / WIDTH;
      for (let f = 0; f < 6; f++) {
        const p = pic('goalRoutine', f, true);
        const frame = drawFrame(person, p, 0, size);
        for (let y = 0; y < TEED_BALL.h; y++) for (let x = 0; x < TEED_BALL.w; x++) {
          const dot = TEED_BALL.get(x, y);
          if (dot.alpha) expect(frame.get((TEE_X + x) * scale, (FOOT - 8 + y) * scale)).toEqual(dot);
        }
      }
      for (const teeFlip of [false, true]) {
        const p = pic('teeKick', 5, false, teeFlip);
        const frame = drawFrame(person, teeFlip ? { ...p, teeFlip: true } : p, 0, size);
        const x0 = teeFlip ? 2 * CENTRE - TEE_X - TEE.w : TEE_X;
        expect(frame.get((x0 + 3) * scale, FOOT * scale)).toEqual(TEE.get(3, 8));
        expect(frame.get((x0 + 3) * scale, (FOOT - 6) * scale).alpha).toBe(0);
      }
    }
  });

  it('turns the dummy and intercept towards the correct hand without changing the original picture', () => {
    for (const action of ['dummyPass', 'intercept'] as const) {
      const one = pic(action, 1, true), other = pic(action, 4, true);
      const a = aim(one, person, snap, snap, 1), b = aim(other, person, snap, snap, 1);
      expect(a.turn).toBeUndefined();
      expect(b.turn).toBe(true);
      expect(b.left).toBe(action === 'dummyPass');
      expect(other.left).toBe(false);
      expect(hand(person, a, 0).x).toBe((action === 'dummyPass' ? 1 : -1) * hand(person, b, 0).x);
    }
  });
});
