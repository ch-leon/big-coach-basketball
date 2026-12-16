import { describe, expect, it } from 'vitest';
import { FOOT } from '../../../src/art/prototype/player';
import { referenceLook } from '../../../src/labs/art/chibi/identity';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const look = referenceLook('demo-38', 'hooker');
const bind: PitchPicture = { who: 'A', facing: 'side', action: 'scrumBind', frame: 0, possession: false, left: false };

describe('Chibi scrum', () => {
  it('keeps the anchor boot planted while the hooker reaches, rakes and recovers', () => {
    const frames = Array.from({ length: 6 }, (_, frame) => matchPose(look, { ...bind, action: 'scrumHook', frame }, 0));
    const [set, , reach, , rake, recovery] = frames;
    expect(frames.every(p => p.far.ankle[1] === 4 * FOOT - 10)).toBe(true);
    expect(frames.every(p => p.far.ankle[0] === set!.far.ankle[0])).toBe(true);
    expect(reach!.near.ankle[0]).toBeGreaterThan(set!.near.ankle[0]);
    expect(reach!.near.ankle[1]).toBeLessThan(set!.near.ankle[1]);
    expect(rake!.near.ankle[0]).toBeLessThan(set!.near.ankle[0]);
    expect(recovery!.near.ankle).toEqual(set!.near.ankle);
  });

  it('keeps both boots grounded and both arms locked during the bind drive', () => {
    const set = matchPose(look, bind, 0);
    const drive = matchPose(look, { ...bind, frame: 1 }, 0);
    expect(drive.near.ankle).toEqual(set.near.ankle);
    expect(drive.far.ankle).toEqual(set.far.ankle);
    expect(drive.neck[0]).toBeGreaterThan(drive.hip[0] + 25);
    expect(drive.carry.wrist[0]).toBeGreaterThan(drive.carry.shoulder[0] + 25);
    expect(drive.free.wrist[0]).toBeGreaterThan(drive.free.shoulder[0] + 25);
  });
});
