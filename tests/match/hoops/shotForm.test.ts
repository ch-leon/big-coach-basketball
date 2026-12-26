import { describe, expect, it } from 'vitest';
import { drillPlayerAppearance, drillPose } from '../../../src/art/drillPlayer';
import { sheetFigure } from '../../../src/art/playerFigure';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { hooperAnchors, paintHooper } from '../../../src/match/hoops/view/art/hooper/body';
import { clubLook, hooperMen } from '../../../src/match/hoops/view/art/hooper/cast';
import { HooperFrames } from '../../../src/match/hoops/view/art/hooper/frames';
import { VIEWS, holding, type HooperPicture } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';

const { home, away } = labSides('red', 'blue');
const cast = () => hooperMen(new HoopsSim(home, away, 7).snapshot().men);
const man = cast()[2]!;
const neutral = { ...man, look: { ...man.look, shotForm: 'standard' as const } };

describe('signature shots', () => {
  it('uses the original player across a new sheet, bench, transfer, growth and training', () => {
    const entry = { name: 'Test', id: 'abc', position: 'PG' as const, appearanceKey: 'red/2' };
    const first = sheetFigure(entry)!;
    const awayLook = sheetFigure({ ...entry, position: 'C', heightCm: 206 }, 'other/8')!;
    expect(first.shotForm).toBe('snap');
    expect(clubLook(awayLook, 50).shotForm).toBe(first.shotForm);
    expect(drillPlayerAppearance(entry.id, entry).shotForm).toBe(first.shotForm);
    expect(cast()[2]!.look.shotForm).toBe('snap');
    expect(cast()[11]!.look.shotForm).toBe('high');
    expect(cast()[0]!.look.shotForm).toBe('standard');
  });

  for (const shotForm of ['snap', 'high'] as const) {
    it(shotForm + ' changes the outline in six directions but keeps the last grip, release and unrelated poses', () => {
      const styled = { ...man, look: { ...man.look, shotForm } };
      const frames = new HooperFrames();
      for (const view of VIEWS) for (const left of [true, false]) {
        const p: HooperPicture = { anim: 'jumpShot', frame: 0, view, left, ball: true, moving: false };
        for (let frame = 0; frame < 8; frame++) {
          p.frame = frame;
          expect(holding(p)).toBe(frame < 5);
          if (frame === 4 || frame === 5) {
            expect(hooperAnchors(styled.look, p).ball).toEqual(hooperAnchors(neutral.look, p).ball);
          }
          const a = paintHooper(styled, p);
          if (frame === 7 || frame === 0) {
            const b = paintHooper(neutral, p);
            expect(frames.key(styled, p)).not.toBe(frames.key(neutral, p));
            expect(a.data.filter((v, i) => b.data[i] !== v).length).toBeGreaterThan(120);
          }
          expect(a.data.subarray(0, a.w * 4).some((v, i) => i % 4 === 3 && v > 0)).toBe(false);
        }
        p.anim = 'layup';
        expect(hooperPose(styled.look, p)).toEqual(hooperPose(neutral.look, p));
      }
    });
    it(shotForm + ' follows through in the drill after the same release', () => {
      expect(drillPose('shoot', 3, shotForm)?.prop).toEqual(drillPose('shoot', 3)?.prop);
      expect(drillPose('shoot', 5, shotForm)?.prop).toBeUndefined();
      expect(drillPose('shoot', 5, shotForm)?.near).not.toEqual(drillPose('shoot', 5)?.near);
    });
  }
});
