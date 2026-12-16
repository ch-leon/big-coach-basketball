import { describe, expect, it } from 'vitest';
import { refereeKit, refereeLook, SIX_AGAIN_ARMS } from '../../../src/art/match/bench';
import { TOUCH_JUDGE_POSES, type TouchJudgePose } from '../../../src/art/match/touchJudge';
import { appearanceFor, CENTRE, HEIGHT, WIDTH } from '../../../src/art/prototype/player';
import type { PixelBuffer } from '../../../src/art/pixel';
import { palette } from '../../../src/labs/art/chibi/ink';
import { drawOfficial } from '../../../src/labs/art/trial/officials';
import { drawFrame, uniform } from '../../../src/labs/art/trial/frame';
import type { OfficialFrame } from '../../../src/scenes/matchOfficials';

const kit = refereeKit();
const lowerLegs = (b: PixelBuffer) => b.data.slice((b.h - 6 * b.w / WIDTH) * b.w * 4);
function flag(b: PixelBuffer) {
  const colours = new Set<number>();
  let x = 0, y = 0, n = 0;
  for (let v = 0; v < b.h; v++) for (let u = 0; u < b.w; u++) {
    const { color, alpha } = b.get(u, v);
    if (alpha && (color === 0xffca39 || color === 0xdd3c31)) {
      colours.add(color);
      x += u;
      y += v;
      n++;
    }
  }
  expect(colours.size).toBe(2);
  return { x: x / n, y: y / n };
}

describe.each([44, 88] as const)('chibi officials at %i px', size => {
  function paint(f: OfficialFrame) {
    const b = drawOfficial(f, size);
    expect([b.w, b.h]).toEqual([size, size * HEIGHT / WIDTH]);
    for (let x = 0; x < b.w; x++) {
      expect(b.get(x, 0).alpha + b.get(x, b.h - 1).alpha).toBe(0);
    }
    for (let y = 0; y < b.h; y++) {
      expect(b.get(0, y).alpha + b.get(b.w - 1, y).alpha).toBe(0);
    }
    return b;
  }
  for (const facing of ['front', 'back'] as const) {
    it('keeps the referee on the player stride through the six-again circle from the ' + facing, () => {
      const look = refereeLook();
      const ref = { role: 'referee', look, kit, facing, frame: 0, arm: undefined, stride: undefined } as const;
      const still = paint({ ...ref, signal: null });
      for (const signal of ['advantage', 'penalty', 'try'] as const) {
        const pose = paint({ ...ref, signal });
        expect(lowerLegs(pose)).toEqual(lowerLegs(still));
        expect(pose.data).not.toEqual(still.data);
      }
      const run = drawFrame(uniform('home', 'ref', kit, look), {
        who: 'ref', action: 'run', facing, frame: 1, strideFrame: 7, possession: false, left: false,
      }, 0, size);
      const arms = SIX_AGAIN_ARMS.map((_, arm) => {
        const pose = paint({ ...ref, signal: 'six-again', arm, stride: 7, frame: 1 });
        expect(lowerLegs(pose)).toEqual(lowerLegs(run));
        return pose;
      });
      expect(new Set(arms.map(b => b.data.join())).size).toBe(arms.length);
    });

    it.each([0, 1])('keeps judge %i planted with a visible two-colour flag from the ' + facing, index => {
      const look = { ...appearanceFor('touch-judge-' + index), tape: false, boots: refereeLook().boots };
      const judge = (pose: TouchJudgePose | 'sideline', jog?: number) =>
        paint({ role: 'judge', index, kit, look, facing, pose, jog });
      const rest = judge('ready');
      expect(judge('watch').data).not.toEqual(rest.data);
      for (const pose of TOUCH_JUDGE_POSES) {
        const frame = judge(pose);
        expect(lowerLegs(frame)).toEqual(lowerLegs(rest));
        flag(frame);
      }
      const wave = (['waveIn', 'waveMidIn', 'waveAcross', 'waveMidOut', 'waveOut'] as const).map(p => flag(judge(p)).x);
      expect(wave).toEqual([...wave].sort((a, b) => a - b));
      expect(wave[4]! - wave[0]!).toBeGreaterThan(size / 2);
      expect(flag(judge('up')).y).toBeLessThan(flag(judge('raise')).y);
      expect(flag(judge('raise')).y).toBeLessThan(flag(rest).y);
      // Sample the free arm between chin and shorts, clear of the flag hand.
      const skin = new Set(palette(look, kit).skin);
      const scale = size / WIDTH;
      const steps = Array.from({ length: 6 }, (_, jog) => {
        const b = judge('sideline', jog);
        let count = 0, sum = 0;
        for (let y = 18 * scale; y < 25 * scale; y++) for (let x = 9 * scale; x < CENTRE * scale; x++) {
          if (skin.has(b.get(x, y).color)) { count++; sum += x; }
        }
        expect(count).toBeGreaterThan(10 * scale * scale);
        return { flagX: flag(b).x, armX: sum / count };
      });
      expect(steps[3]!.flagX).toBeGreaterThan(steps[0]!.flagX);
      expect(steps[3]!.armX).toBeLessThan(steps[0]!.armX - 2 * scale);
    });
  }
});
