import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CLUB_STAND_ANCHOR, clubHoopArt, clubPitchArt, clubStandArt } from '../../../src/art/grounds/clubPitch';
import { IsoPainter } from '../../../src/art/grounds/iso3d';
import { awayBusArt } from '../../../src/art/grounds/matchWeek';
import { kitFromColors } from '../../../src/art/match/kit';
import type { PixelBuffer } from '../../../src/art/pixel';

function clearEdges(buf: PixelBuffer): boolean {
  for (let x = 0; x < buf.w; x++) {
    if (buf.get(x, 0).alpha || buf.get(x, buf.h - 1).alpha) return false;
  }
  for (let y = 0; y < buf.h; y++) {
    if (buf.get(0, y).alpha || buf.get(buf.w - 1, y).alpha) return false;
  }
  return true;
}

describe('grounds venue art', () => {
  it('preserves every club court pixel from the isometric polygon renderer', () => {
    const pitch = clubPitchArt();
    const digest = createHash('sha256').update(pitch.data).digest('hex');
    expect(digest).toBe('9ee573eeded84e70b56c7107ae732550b4464283aaee08a9d0000a18e442a86d');
  });

  it('keeps the coach roof, wheels and both hoops inside their textures', () => {
    const coach = awayBusArt(kitFromColors(['#e7bb20', '#28477d'], 'home'));
    expect(clearEdges(coach)).toBe(true);
    for (const facing of [1, -1] as const) expect(clearEdges(clubHoopArt(facing))).toBe(true);
  });

  it('continues the roof corrugations on both sides of the press box', () => {
    const stand = clubStandArt(3);
    const iso = new IsoPainter(stand, CLUB_STAND_ANCHOR.x, CLUB_STAND_ANCHOR.y);
    for (const start of [-170, 170]) {
      const colours = new Set<number>();
      for (let u = start; u < start + 28; u++) {
        const { x, y } = iso.p(u, -35, 77);
        colours.add(stand.get(x, y).color);
      }
      expect(colours.size).toBeGreaterThan(2);
    }
  });
});
