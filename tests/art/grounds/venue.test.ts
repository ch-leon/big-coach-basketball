import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { clubHoopArt, clubPitchArt } from '../../../src/art/grounds/clubPitch';
import { homeCourtArt } from '../../../src/art/grounds/homeCourt';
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
    expect(digest).toBe('19a7e927790e3d56267e07166db1ef201ba624e49c92d6f76e9f59d0dc6e1a66');
  });

  it('keeps the coach roof, wheels and both hoops inside their textures', () => {
    const coach = awayBusArt(kitFromColors(['#e7bb20', '#28477d'], 'home'));
    expect(clearEdges(coach)).toBe(true);
    for (const facing of [1, -1] as const) expect(clearEdges(clubHoopArt(facing))).toBe(true);
  });

  it('draws a different building at every level, inside its texture, wider each time', () => {
    const levels = [0, 1, 2, 3] as const;
    const arts = levels.map(level => homeCourtArt(level));
    for (const art of arts) expect(clearEdges(art)).toBe(true);
    const wide = arts.map(art => {
      let first = art.w, last = 0;
      for (let x = 0; x < art.w; x++) for (let y = 0; y < art.h; y++) if (art.get(x, y).alpha) { first = Math.min(first, x); last = x; }
      return last - first;
    });
    for (const level of [1, 2, 3] as const) expect(wide[level]).toBeGreaterThan(wide[level - 1]!);
    expect(homeCourtArt(2).data).toEqual(arts[2]!.data);
  });

  it('turns the lights on for a match day, with a longer queue for a bigger gate', () => {
    const colours = { home: [0xf4d03f, 0x1a1a2e], away: [0xc0392b, 0xffffff] } as const;
    const differ = (a: PixelBuffer, b: PixelBuffer): number => {
      let n = 0;
      for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1]) n++;
      return n;
    };
    for (const level of [0, 1, 2, 3] as const) {
      const empty = homeCourtArt(level, { occupancy: 0, ...colours });
      expect(differ(homeCourtArt(level), empty)).toBeGreaterThan(200);
      const half = differ(empty, homeCourtArt(level, { occupancy: 0.5, ...colours }));
      const full = differ(empty, homeCourtArt(level, { occupancy: 1, ...colours }));
      expect(half).toBeGreaterThan(0);
      expect(full).toBeGreaterThan(half);
    }
  });
});
