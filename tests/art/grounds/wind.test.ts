import { describe, expect, it } from 'vitest';
import { CLUB_FLAG_ANCHOR, CLUB_FLAG_FRAMES, clubFlagArt } from '../../../src/art/grounds/matchWeek';
import { LEAF_FRAMES, leafArt } from '../../../src/art/grounds/wind';

describe('grounds wind art', () => {
  it('draws a travelling cloth silhouette on a fixed pole', () => {
    const colours = [0x8f2860, 0xf6cf56] as const;
    const frames = Array.from({ length: CLUB_FLAG_FRAMES }, (_, i) => clubFlagArt(colours, i));
    const silhouettes = new Set<string>();
    for (const frame of frames) {
      expect([frame.w, frame.h]).toEqual([frames[0]!.w, frames[0]!.h]);
      expect(frame.get(CLUB_FLAG_ANCHOR.x, CLUB_FLAG_ANCHOR.y).alpha).toBe(255);
      for (let y = 0; y < frame.h; y++) {
        expect(frame.get(CLUB_FLAG_ANCHOR.x, y)).toEqual(frames[0]!.get(CLUB_FLAG_ANCHOR.x, y));
      }
      silhouettes.add(frame.data.filter((_, i) => i % 4 === 3).join(','));
    }
    expect(silhouettes.size).toBe(CLUB_FLAG_FRAMES);
  });

  it('draws distinct leaf poses in matching animation cells', () => {
    const frames = Array.from({ length: LEAF_FRAMES }, (_, i) => leafArt(i));
    for (const frame of frames) {
      expect([frame.w, frame.h]).toEqual([frames[0]!.w, frames[0]!.h]);
      expect(frame.opaqueCount()).toBeGreaterThan(0);
    }
    expect(new Set(frames.map(frame => frame.data.join(','))).size).toBe(LEAF_FRAMES);
  });
});
