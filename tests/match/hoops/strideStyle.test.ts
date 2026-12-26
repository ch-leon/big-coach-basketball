import { describe, expect, it } from 'vitest';
import { appearanceFor, type Appearance } from '../../../src/art/prototype/player';
import type { P } from '../../../src/labs/art/chibi/ink';
import { VIEWS, type View } from '../../../src/match/hoops/view/art/hooper/picture';
import { FLOOR, hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';
import { stridePose } from '../../../src/match/hoops/view/art/hooper/strideStyle';

function run(frame: number, view: View, build: Appearance['build'] = 'athletic') {
  const look = { ...appearanceFor('runner'), build };
  return hooperPose(look, { anim: 'run', frame, view, left: false, ball: false, moving: true });
}

const distance = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('off-ball running styles', () => {
  it('leaves the neutral stride alone', () => {
    const base = run(0, 'side');
    expect(stridePose(base, undefined, 'side', 0)).toBe(base);
    expect(stridePose(base, 'standard', 'side', 0)).toBe(base);
  });

  it.each(VIEWS)('changes lean, bounce and recovery in the %s view', view => {
    const plant = run(1, view);
    const flight = run(5, view);
    const bounce = plant.hip[1] - flight.hip[1];
    const glide = stridePose(flight, 'glide', view, 5);
    const drive = stridePose(flight, 'drive', view, 5);
    expect(glide.neck[0]).toBeLessThan(flight.neck[0]);
    expect(drive.neck[0]).toBeGreaterThan(flight.neck[0]);
    expect(stridePose(plant, 'glide', view, 1).hip[1] - glide.hip[1]).toBeLessThan(bounce);
    expect(stridePose(plant, 'drive', view, 1).hip[1] - drive.hip[1]).toBeGreaterThan(bounce);
    expect(glide.near.ankle[1]).toBeGreaterThan(flight.near.ankle[1]);
    expect(drive.near.ankle[1]).toBeLessThan(flight.near.ankle[1]);
  });

  it.each(VIEWS)('separates the two runs at match scale in the %s view', view => {
    // Four drawing texels to a match pixel. Separate the heel at contact,
    // then the returning knee and the hands as they come through.
    const pair = (i: number) => {
      const base = run(i, view);
      return [stridePose(base, 'glide', view, i), stridePose(base, 'drive', view, i)] as const;
    };
    const [easy, hard] = pair(0);
    expect(hard.neck[0] - easy.neck[0]).toBeGreaterThanOrEqual(view === 'back' ? 12 : 20);
    expect(easy.far.ankle[1] - hard.far.ankle[1]).toBeGreaterThanOrEqual(16);
    const drop = (arm: typeof easy.farArm) => arm.wrist[1] - arm.shoulder[1];
    expect(drop(easy.farArm) - drop(hard.farArm)).toBeGreaterThan(8);
    const [glide, drive] = pair(8);
    expect(glide.near.knee[1] - drive.near.knee[1]).toBeGreaterThan(8);
  });

  it('shortens the veteran’s arm swing and opens up the driving stride', () => {
    const plant = run(0, 'side');
    const reach = (style: 'glide' | 'drive' | 'standard') => {
      const { nearArm, farArm } = stridePose(plant, style, 'side', 0);
      return farArm.wrist[0] - nearArm.wrist[0];
    };
    expect(reach('glide')).toBeLessThan(reach('standard'));
    expect(reach('drive')).toBeGreaterThan(reach('standard'));
  });

  it.each(['glide', 'drive'] as const)('%s repeats with the same plants and keeps both arms connected', style => {
    for (const view of VIEWS) for (const build of ['lean', 'athletic', 'stocky'] as const) {
      for (let beat = 0; beat < 12; beat++) {
        const base = run(beat, view, build);
        const pose = stridePose(base, style, view, beat);
        expect(stridePose(base, style, view, beat + 12)).toEqual(pose);
        for (const leg of ['near', 'far'] as const) {
          const phase = (beat + (leg === 'near' ? 0 : 6)) % 12;
          if (phase <= 3 || phase === 11) {
            expect(pose[leg].ankle).toEqual(base[leg].ankle);
            expect(pose[leg].angle).toBe(base[leg].angle);
          } else if (view !== 'back') {
            // Both toe corners in kit.ts must clear the floor in flight.
            const angle = pose[leg].angle * Math.PI / 180;
            for (const [x, y] of [[19, 8], [17, 10]]) {
              const toe = pose[leg].ankle[1] + x * Math.sin(angle) + y * Math.cos(angle);
              expect(toe).toBeLessThan(FLOOR);
            }
          }
        }
        for (const arm of ['nearArm', 'farArm'] as const) {
          const { shoulder, elbow, wrist } = pose[arm];
          const original = base[arm];
          expect(distance(shoulder, elbow)).toBeCloseTo(distance(original.shoulder, original.elbow));
          expect(distance(elbow, wrist)).toBeCloseTo(distance(original.elbow, original.wrist));
          expect(wrist[1]).toBeGreaterThan(shoulder[1] + 5);
          if (view === 'side') expect(wrist[0]).toBeGreaterThan(elbow[0]);
          else {
            // Preserve the base elbow tuck relative to its shoulder.
            expect(elbow[0] - shoulder[0]).toBeCloseTo(original.elbow[0] - original.shoulder[0]);
            expect(elbow[1] - shoulder[1]).toBeCloseTo(original.elbow[1] - original.shoulder[1]);
          }
        }
      }
    }
  });
});
