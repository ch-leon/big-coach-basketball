import { describe, expect, it } from 'vitest';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import { drawFrame, hand, uniform } from '../../../src/labs/art/trial/frame';
import { turn } from '../../../src/labs/art/chibi/limbs';
import { matchPose, type PitchPicture } from '../../../src/labs/art/trial/pose';

const person = uniform('home', 'Tap', buildKit(0x19304d, 0xef3146, 'v'), {
  ...appearanceFor('Tap', 'halfback'), number: 7,
});

function picture(frame: number): PitchPicture {
  return { who: 'Tap', action: 'quickTap', frame, facing: 'front', possession: true, left: false };
}

describe('chibi quick tap', () => {
  it('drops to the lifted toe and gathers before driving off the rear boot', () => {
    const [present, drop, touch, gather, drive] = Array.from({ length: 5 }, (_, i) => matchPose(person.look, picture(i), 0));
    expect(drop!.centre[1]).toBeGreaterThan(present!.centre[1]);
    expect(touch!.centre[1]).toBeGreaterThan(drop!.centre[1]);
    const toe = turn(touch!.near.ankle, touch!.near.angle)(16, 2);
    expect(Math.hypot(toe[0] - touch!.centre[0], toe[1] - touch!.centre[1])).toBeLessThan(12);
    expect(touch!.carry.wrist[1]).toBeLessThan(touch!.centre[1] - 18);
    expect(touch!.far.ankle).toEqual(drop!.far.ankle);
    expect(gather!.centre[1]).toBeLessThan(touch!.centre[1] - 16);
    expect(gather!.near.ankle[1]).toBeGreaterThan(touch!.near.ankle[1]);
    expect(drive!.far.angle).toBeGreaterThan(gather!.far.angle);
    expect(drive!.near.knee[1]).toBeLessThan(gather!.near.knee[1]);
    expect(matchPose(person.look, picture(5), 0)).toEqual(matchPose(person.look, { ...picture(0), action: 'carry' }, 0));
  });

  it('keeps the ball anchor mirrored and draws each beat distinctly from play-the-ball', () => {
    for (const size of [44, 88] as const) {
      const beats = new Set<string>();
      for (let frame = 0; frame < 5; frame++) {
        const p = picture(frame);
        const right = hand(person, p, 0);
        expect(hand(person, { ...p, left: true }, 0)).toEqual({ x: -right.x, y: right.y });
        const tap = drawFrame(person, p, 0, size);
        expect(tap.data).not.toEqual(drawFrame(person, { ...p, action: 'ptb' }, 0, size).data);
        beats.add(tap.data.join(','));
      }
      expect(beats.size).toBe(5);
    }
  });
});
