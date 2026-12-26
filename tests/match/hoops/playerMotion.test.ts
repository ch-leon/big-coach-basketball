import { describe, expect, it } from 'vitest';
import { drawDrillPlayer, drillPlayerAppearance } from '../../../src/art/drillPlayer';
import { buildKit } from '../../../src/art/match/kit';
import { motionFor, sheetFigure } from '../../../src/art/playerFigure';
import { labSides } from '../../../src/match/hoops/sheets';
import { HoopsSim } from '../../../src/match/hoops/sim';
import { paintHooper } from '../../../src/match/hoops/view/art/hooper/body';
import { clubLook, hooperMen } from '../../../src/match/hoops/view/art/hooper/cast';
import { HooperFrames } from '../../../src/match/hoops/view/art/hooper/frames';
import { VIEWS, type HooperPicture } from '../../../src/match/hoops/view/art/hooper/picture';
import { hooperPose } from '../../../src/match/hoops/view/art/hooper/poses';

const { home, away } = labSides('red', 'blue');
const cast = () => hooperMen(new HoopsSim(home, away, 7).snapshot().men);
const neutral = motionFor();
const player = cast()[2]!;
const samePlayer = (motion: typeof neutral) => ({ ...player, look: { ...player.look, motion } });

describe('a stable movement signature', () => {
  it('combines different skills on one drawing and carries it through a new club, role and training', () => {
    const entry = { id: 'career-1', name: 'Guard', position: 'PG' as const, appearanceKey: 'red/2' };
    const look = sheetFigure(entry)!;
    expect(look.shotForm).toBe('snap');
    expect(look.motion).toEqual({ stride: 'standard', handle: 'hang', action: 'spark', dunk: 'windmill' });
    const moved = sheetFigure({ ...entry, id: 'career-2', position: 'C', heightCm: 210 }, 'blue/7')!;
    expect(clubLook(moved, 44).motion).toEqual(look.motion);
    expect(drillPlayerAppearance(entry.id, entry).motion).toEqual(look.motion);
    expect(player.look.motion).toEqual(look.motion);
    const saved = JSON.parse(JSON.stringify(cast().map(h => h.look.motion)));
    expect(cast().map(h => h.look.motion)).toEqual(saved);
    const rival = { name: 'Rival', position: 'SF' as const };
    expect(sheetFigure(rival, 'red/2')!.motion).toEqual(sheetFigure(rival, 'blue/3')!.motion);
    expect(motionFor('')).toEqual({ stride: 'standard', handle: 'standard', action: 'standard', dunk: 'tomahawk' });
  });

  it('shows the same running choice during the chase drill', () => {
    const kit = buildKit(0x257657, 0xfaec94, 'v');
    const frames = (stride: typeof neutral.stride) => Array.from({ length: 6 }, (_, f) =>
      drawDrillPlayer(samePlayer({ ...neutral, stride }).look, kit, 'run', f).pixels.data);
    const usual = frames('standard');
    for (const variant of ['glide', 'drive'] as const) {
      expect(frames(variant).some((data, i) => data.some((v, j) => v !== usual[i]![j]))).toBe(true);
    }
  });

  const examples: [HooperPicture['anim'], number, Partial<typeof neutral>][] = [
    ['run', 4, { stride: 'drive' }], ['run', 4, { stride: 'glide' }],
    ['dribble', 3, { handle: 'low' }], ['dribble', 3, { handle: 'hang' }],
    ['rebound', 0, { action: 'power' }], ['contest', 1, { action: 'spring' }], ['celebrate', 2, { action: 'spark' }],
  ];
  it.each(examples)('paints %s frame %i in six directions with %o and keeps the neutral frame available', (anim, frame, choice) => {
    const original = samePlayer(neutral);
    const styled = samePlayer({ ...neutral, ...choice });
    const frames = new HooperFrames();
    for (const view of VIEWS) for (const left of [true, false]) {
      const p = { anim, frame, view, left, moving: true, ball: anim === 'dribble' };
      const a = paintHooper(original, p);
      const b = paintHooper(styled, p);
      expect(b.data.filter((v, i) => a.data[i] !== v).length).toBeGreaterThan(80);
      expect(frames.key(original, p)).not.toBe(frames.key(styled, p));
      expect(frames.key(samePlayer({ ...neutral, ...choice }), p)).toBe(frames.key(styled, p));
      const release = { ...p, anim: 'jumpShot' as const, frame: 5 };
      expect(hooperPose(styled.look, release)).toEqual(hooperPose(original.look, release));
    }
  });
});
