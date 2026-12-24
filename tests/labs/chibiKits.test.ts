import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildKit, KIT_PATTERNS, kitDesignFor, setKitDesign } from '../../src/art/match/kit';
import { KIT_CLASH_MIN, kitContrast } from '../../src/art/match/kitClash';
import { drawCarry } from '../../src/labs/art/chibi/carry';
import { fixtureKits } from '../../src/labs/art/chibi/fixtureKits';
import { chibiLook } from '../../src/labs/art/chibi/identity';
import { palette } from '../../src/labs/art/chibi/ink';
import { carryStride, STRIDE_FRAMES, TRACK_STEP } from '../../src/labs/art/chibi/stride';
import { STUDY_STRIPS } from '../../src/labs/art/chibi/strips';

const CARRIERS = [
  { id: 'demo-792', position: 'PG' }, { id: 'demo-978', position: 'C' },
  { id: 'demo-132', position: 'SF' }, { id: 'demo-38', position: 'PF' },
] as const;

describe('chibi strip study (#1402)', () => {
  it('uses all five club patterns and keeps the study accents out of the club design', () => {
    expect(STUDY_STRIPS.map(s => s.name)).toEqual([
      'Harbour', 'Valley', 'Coast', 'Midnight', 'Royals', 'Goldfields', 'Snowline', 'Ranges',
    ]);
    expect(new Set(STUDY_STRIPS.map(s => s.kit.pattern))).toEqual(new Set(KIT_PATTERNS));
    const player = chibiLook({ id: 'demo-792', name: 'Study', position: 'SG' });
    const club = buildKit(0x263f73, 0xe43146, 'sleeves');
    const p = palette(player, club);
    expect([p.top[1], p.top[2], p.top[3]]).toEqual([club.jerseyShade, club.jersey, club.jerseyLight]);
    expect([p.sleeve[2], p.cuff[2]]).toEqual([club.trim, club.jersey]);
    expect([p.pants[2], p.pants[1]]).toEqual([club.shorts, club.shortsShade]);
    expect([p.sock[2], p.hoop[2]]).toEqual([club.sock, club.sockHoop]);
    const midnight = STUDY_STRIPS[3]!;
    const study = palette(player, midnight.kit, midnight.piping, midnight.shorts);
    expect([study.pants[2], study.pipe[2]]).toEqual([0x353554, 0x7de4c6]);
    expect(study.boot).toEqual(p.boot);
    expect(study.bootStripe).toBe(p.bootStripe);
  });

  for (const player of CARRIERS) {
    it('changes the strip without changing the ' + player.position + ' or losing the ball', () => {
      const look = chibiLook({ ...player, name: 'Study' });
      const pose = carryStride(look, 'front', 1);
      const colours = new Set<string>();
      for (const strip of STUDY_STRIPS) {
        const { pixels, anchors } = drawCarry(look, { ...strip, pose, resolution: 44 });
        expect(anchors.ground).toEqual([19, 37]);
        expect(anchors.heldBall).toEqual(pose.centre.map(v => v / 4));
        expect(anchors.carryingHand).toEqual(pose.carry.wrist.map(v => v / 4));
        colours.add(createHash('sha256').update(pixels.data).digest('hex'));
      }
      expect(colours.size).toBe(8);
      const patterns = KIT_PATTERNS.map(pattern => {
        const kit = buildKit(0x203d77, 0xffab42, pattern);
        const { pixels } = drawCarry(look, { kit, pose, resolution: 44 });
        return createHash('sha256').update(pixels.data).digest('hex');
      });
      expect(new Set(patterns).size).toBe(5);
    });
  }

  it('puts a foot down on the same patch of grass at each end of the stride', () => {
    const a = chibiLook({ id: 'demo-978', name: 'Study', position: 'C' });
    const at = (frame: number) => carryStride(a, 'front', frame);
    expect(at(STRIDE_FRAMES)).toEqual(at(0));
    for (const [leg, frame] of [['near', 0], ['far', STRIDE_FRAMES / 2]] as const) {
      for (const j of [frame, frame + 1]) {
        const [x, y] = at(j)[leg].ankle;
        expect(at(j + 1)[leg].ankle).toEqual([x - TRACK_STEP, y]);
      }
    }
  });

  it('preserves the existing home, alternate and clash choices and restores the club design', () => {
    const id = 'rival-gulls';
    const prior = kitDesignFor(id);
    const saved = { pattern: 'stripes', trim: '#888888', alt: { pattern: 'hoops', trim: '#00ff00', jersey: '#222222' } } as const;
    try {
      setKitDesign(id, saved);
      const choices = fixtureKits().map(item => item.choice);
      expect(kitDesignFor(id)).toBe(saved);
      expect(choices.map(c => c.awayStrip)).toEqual(['home', 'clash', 'clash', 'alt']);
      expect(choices[3]?.away.pattern).toBe('hoops');
      for (const choice of choices) {
        expect(kitContrast(choice.home, choice.away)).toBeGreaterThanOrEqual(KIT_CLASH_MIN);
        expect(choice.ringStyles).toEqual({ home: 'solid', away: 'dashed' });
      }
    } finally {
      setKitDesign(id, prior);
    }
  });
});
