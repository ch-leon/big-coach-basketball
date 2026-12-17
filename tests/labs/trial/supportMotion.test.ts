import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import type { Snapshot } from '../../../src/match/core/snapshot';
import { pictureContext, playerPicture } from '../../../src/match/view/playerPicture';
import { aim } from '../../../src/labs/art/trial/passing';
import { drawFrame, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const person = uniform('home', 'A', buildKit(0x19304d, 0xef3146, 'v'), appearanceFor('A', 'halfback'));
const facings = ['front', 'side', 'back'] as const;
const travel: readonly Pick<PitchPicture, 'action' | 'strideFrame' | 'sole'>[] = [
  { action: 'idle', strideFrame: -1 },
  { action: 'run', strideFrame: 2, sole: [3, -1] },
];
const beats = [0, 1] as const;
const pose = (p: PitchPicture, half: number) => matchPose(person.look, p, half);
const boots = (q: ReturnType<typeof pose>) => [q.near, q.far].map(({ ankle, left, angle }) => ({ ankle, left, angle }));

describe('chibi off-ball call', () => {
  it('turns only the committed runner towards the dummy half, even on a cold seek', () => {
    const from = { side: 'home', slot: 6, who: 'B' } as const;
    const to = { side: 'home', slot: 1, who: 'A' } as const;
    const runner = { ...to, x: 30, y: 34, pose: 'run', headX: 1, speed: 4, odometer: 12 };
    const s: Snapshot = {
      tick: 125, label: '', events: [], phase: { kind: 'ruck', since: 110 },
      players: [runner, { ...from, pose: 'dummyHalf', x: 25, y: 34, headX: 1, speed: 0 }],
      ball: { holder: from, x: 25, y: 34, lift: 1 },
      passCall: { from, to, startedTick: 124, releasesTick: 128 },
    };
    for (const dir of [1, -1]) {
      const raw = playerPicture(runner, runner, s.tick, from, dir, pictureContext(s, s));
      expect(raw.action).toBe('call');
      const turned = aim(raw, person, s, s, dir);
      expect(turned).toEqual({ ...raw, turn: true });
      const other = { ...raw, who: 'C' };
      expect(aim(other, person, s, s, dir)).toEqual(other);
      const released = { ...s, tick: 128 };
      expect(aim(raw, person, s, released, dir)).toEqual(raw);
      const expired = playerPicture(runner, runner, 128, from, dir, pictureContext(released, s));
      expect(expired.action).not.toBe('call');
    }
  });

  it('lowers the raised hand into a two-handed target as the pass arrives', () => {
    const base = { who: 'A', action: 'call', facing: 'side', left: false, frame: 1, possession: false } as const;
    const signal = pose(base, 0);
    const wait = pose({ ...base, action: 'receive', frame: 0 }, 0);
    const meet = pose({ ...base, action: 'receive' }, 0);
    expect(signal.free.wrist[1]).toBeLessThan(wait.free.wrist[1]);
    expect(wait.free.wrist[1]).toBeLessThan(meet.free.wrist[1]);
    expect(wait.free.wrist[0]).toBeGreaterThan(wait.neck[0] + 30);
    expect([meet.nearHand, meet.farHand]).toEqual(['palm', 'palm']);
    expect(boots(signal)).toEqual(boots(meet));
  });

  it.each(facings)('raises an open palm without moving either boot when facing %s', facing => {
    for (const gait of travel) for (const tired of [undefined, 1, 2] as const) {
      for (const half of beats) for (const frame of beats) {
        const base: PitchPicture = { who: 'A', ...gait, facing, ...(tired ? { tired } : {}), left: false, frame: 0, possession: false };
        const normal = pose(base, half);
        const call = pose({ ...base, action: 'call', frame }, half);
        expect(boots(call)).toEqual(boots(normal));
        if (!tired) expect([call.near, call.far]).toEqual([normal.near, normal.far]);
        const arms = [
          { arm: call.carry, hand: call.nearHand },
          { arm: call.free, hand: call.farHand },
        ];
        // The open wrist rises higher on the second beat.
        expect(arms.some(({ arm, hand }) => hand === 'signal' && arm.shoulder[1] - arm.wrist[1] >= (frame ? 24 : 12))).toBe(true);
      }
    }
  });

  it.each([44, 88] as const)('shows the call above the shoulders within the %ipx tile', size => {
    for (const facing of facings) for (const gait of travel) for (const frame of beats) {
      const base: PitchPicture = { who: 'A', ...gait, facing, left: false, frame: 0, possession: false, tired: 2 };
      const signal = { ...base, action: 'call', frame } as const;
      const normal = drawFrame(person, base, 0, size);
      const drawn = drawFrame(person, signal, 0, size);
      const call = pose(signal, 0);
      const shoulderRow = Math.floor(Math.min(call.carry.shoulder[1], call.free.shoulder[1]) * size / 176);
      const alpha = (pixels: typeof drawn, x: number, y: number) => pixels.data[(y * pixels.w + x) * 4 + 3];
      let addedAboveShoulders = 0;
      for (let y = 0; y < drawn.h; y++) for (let x = 0; x < drawn.w; x++) {
        if (x === 0 || x === drawn.w - 1 || y === 0 || y === drawn.h - 1) {
          expect(alpha(drawn, x, y)).toBe(0);
        }
        if (y < shoulderRow && alpha(drawn, x, y) && !alpha(normal, x, y)) addedAboveShoulders++;
      }
      expect(addedAboveShoulders).toBeGreaterThanOrEqual(size / 11);
    }
  });
});
