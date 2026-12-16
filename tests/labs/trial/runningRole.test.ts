import { describe, expect, it } from 'vitest';
import { appearanceFor } from '../../../src/art/prototype/player';
import { drawFrame, frameKey, hand, matchCast, uniform } from '../../../src/labs/art/trial/frame';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';
import type { TeamSheet } from '../../../src/sim/events';

const sheet = {
  clubId: 'A', name: 'Club', attack: 65, defense: 62, kicking: 60, fitness: 70, colors: ['#165b91', '#f2c230'],
  roster: [{ name: 'A', id: 'starter', position: 'prop' }],
  bench: [{ name: 'B', id: 'reserve', position: 'halfback' }],
} satisfies TeamSheet;
const cast = matchCast({ home: sheet, away: { ...sheet, clubId: 'B' } },
  { clubId: 'A', squad: [{ name: 'A', id: 'starter', position: 'hooker' }] });
const runner = cast.home.get('starter')!;
const picture: PitchPicture = {
  who: 'starter', facing: 'front', action: 'carry', frame: 0, left: false, strideFrame: 0, possession: true,
};

describe('specialist running styles', () => {
  it('follows the player through tactical assignments and includes the style in each cached frame', () => {
    expect(runner.look).toMatchObject({ ...appearanceFor('starter', 'hooker'), number: 1, runningRole: 'hooker' });
    expect(cast.away.get('starter')!.look.runningRole).toBeUndefined();
    expect(cast.away.get('reserve')!.look.runningRole).toBe('halfback');
    const half = uniform('home', picture.who, runner.kit, { ...runner.look, runningRole: 'halfback' });
    expect(frameKey(half, picture, 0, 88)).not.toBe(frameKey(runner, picture, 0, 88));
    for (const left of [true, false]) {
      const p = { ...picture, left, facing: 'back' as const };
      const one = drawFrame(runner, p, 1, 88);
      const two = drawFrame(half, p, 1, 88);
      expect(one.data.some((v, i) => v !== two.data[i])).toBe(true);
      expect(hand(runner, p, 1)).toEqual(hand(half, p, 1));
    }
  });

  it('separates two identical builds through a jog and sprint without shifting the grip or either boot', () => {
    const plain = appearanceFor('starter', 'hooker');
    for (const facing of ['front', 'side', 'back'] as const) for (const action of ['run', 'carry'] as const) {
      for (let step = 0; step < 24; step++) {
        const p: PitchPicture = { ...picture, action, facing, possession: action === 'carry',
          strideFrame: Math.floor(step / 2), sole: [3, -1] };
        const base = matchPose(plain, p, step % 2);
        const low = matchPose({ ...plain, runningRole: 'hooker' }, p, step % 2);
        const high = matchPose({ ...plain, runningRole: 'halfback' }, p, step % 2);
        expect(low.neck[1] - high.neck[1]).toBeGreaterThan(5);
        expect(low.neck[0] - high.neck[0]).toBeGreaterThan(8);
        for (const q of [low, high]) {
          expect(q.centre).toEqual(base.centre);
          if (p.possession) expect(q.carry.wrist).toEqual(base.carry.wrist);
          expect(q.near.ankle).toEqual(base.near.ankle);
          expect(q.far.ankle).toEqual(base.far.ankle);
        }
      }
    }
  });

  it('leaves special moves, stops and handling to their authored poses', () => {
    const plain = appearanceFor('starter', 'hooker');
    const changes: Partial<PitchPicture>[] = [
      { strideFrame: -1 }, { movement: 'brake' }, { movement: 'cutForward', jink: 1 },
      { action: 'catch' }, { action: 'pass', possession: false }, { action: 'dummyHalf' },
    ];
    for (const change of changes) {
      const p = { ...picture, ...change };
      expect(matchPose(runner.look, p, 0)).toEqual(matchPose(plain, p, 0));
    }
  });
});
