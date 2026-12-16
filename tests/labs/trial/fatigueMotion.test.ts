import { describe, expect, it } from 'vitest';
import { drawCarry } from '../../../src/labs/art/chibi/carry';
import { appearanceFor } from '../../../src/art/prototype/player';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const look = appearanceFor('fatigue', 'prop');
const still: PitchPicture = { who: 'fatigue', action: 'idle', facing: 'side', left: false, possession: false, frame: 0 };

describe('chibi fatigue motion', () => {
  it('lowers the head and shoulders in steps while keeping both boots and the ball grip', () => {
    for (const facing of ['front', 'side', 'back'] as const) {
      for (const action of ['idle', 'run', 'carry'] as const) {
        for (let step = 0; step < 24; step++) {
          const p: PitchPicture = { ...still, action, facing, possession: action === 'carry',
            strideFrame: action === 'idle' ? -1 : Math.floor(step / 2), sole: [3, -1] };
          const pose = (tired?: PitchPicture['tired']) => matchPose(look, { ...p, ...(tired && { tired }) }, step % 2);
          const fresh = pose(), tired = pose(1), spent = pose(2);
          expect(tired.neck[1] - fresh.neck[1]).toBeGreaterThanOrEqual(6);
          expect(spent.neck[1] - tired.neck[1]).toBeGreaterThanOrEqual(6);
          expect(spent.headLift! - tired.headLift!).toBeGreaterThan(2);
          expect(spent.free.elbow).not.toEqual(tired.free.elbow);
          expect(spent.near.knee).not.toEqual(tired.near.knee);
          for (const q of [tired, spent]) {
            expect(q.near.ankle).toEqual(fresh.near.ankle);
            expect(q.far.ankle).toEqual(fresh.far.ankle);
            expect(q.centre).toEqual(fresh.centre);
            if (p.possession) expect(q.carry.wrist).toEqual(fresh.carry.wrist);
          }
        }
      }
    }
  });

  it('changes only the mounted face and leaves the rear view alone at either size', () => {
    for (const resolution of [44, 88] as const) for (const facing of ['front', 'side', 'back'] as const) {
      const pose = matchPose(look, { ...still, facing, action: 'blowing' }, 0);
      const render = (effort: 'tired' | 'spent' | 'exhale') =>
        drawCarry(look, { resolution, facing, pose: { ...pose, effort }, possession: false }).pixels.data;
      const tired = render('tired'), spent = render('spent'), exhale = render('exhale');
      for (const other of [tired, exhale]) {
        expect(spent.some((v, i) => v !== other[i])).toBe(facing !== 'back');
        expect(spent.every((v, i) => i % 4 !== 3 || v === other[i])).toBe(true);
      }
    }
  });

  it('heaves through the shoulders with the hands braced above the knees', () => {
    const p: PitchPicture = { ...still, action: 'blowing' };
    const down = matchPose(look, p, 0);
    const up = matchPose(look, { ...p, frame: 1 }, 0);
    expect(down.neck[1] - up.neck[1]).toBe(4);
    expect(down.carry.wrist[1]).toBe(down.near.knee[1] - 4);
    expect(down.free.wrist[1]).toBe(down.far.knee[1] - 4);
    expect(down.carry.wrist).toEqual(up.carry.wrist);
    expect(down.free.wrist).toEqual(up.free.wrist);
  });

  it('keeps tracking, calls, handling and cuts on their authored poses', () => {
    const changes: Partial<PitchPicture>[] = [
      { lookUp: 2 }, { action: 'call' }, { action: 'receive' }, { action: 'pass' },
      { action: 'catch', possession: true }, { action: 'carry', possession: true, movement: 'cutBack', jink: 1 },
      { action: 'carry', possession: true, movement: 'cutForward' },
    ];
    for (const change of changes) {
      const p = { ...still, strideFrame: 1, ...change };
      const fresh = matchPose(look, p, 0);
      const spent = matchPose(look, { ...p, tired: 2 }, 0);
      expect(spent.effort).toBeUndefined();
      // The existing catch target follows the two-pixel-per-level shoulder drop.
      expect(spent.centre).toEqual(p.action === 'catch' ? [fresh.centre[0], fresh.centre[1] + 4] : fresh.centre);
      expect(spent.near.ankle).toEqual(fresh.near.ankle);
      expect(spent.far.ankle).toEqual(fresh.far.ankle);
    }
  });
});
