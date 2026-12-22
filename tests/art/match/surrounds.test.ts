import { describe, expect, it } from 'vitest';
import { kitFromColors } from '../../../src/art/match/kit';
import { Canvas3D, isoProject, isoUnproject, noiseTile } from '../../../src/art/match/iso3d';
import { luma } from '../../../src/art/match/atmosphere';
import { BACK_FAR, FRONT_TIERS, HILL_D, RING, TIER_D, paintBackground, stadiumWorldBounds } from '../../../src/art/match/stadium';
import { drawCar, layParkland, paintSurrounds, type StadiumFootprint } from '../../../src/art/match/surrounds';
import { FIELD_LONG, FIELD_WIDE, fieldOffsetX } from '../../../src/scenes/matchField';

// What is outside the ground (#1725): streets, a car park and trees, quieter than the pitch.
const off = fieldOffsetX();
const b = stadiumWorldBounds(off);
const x1 = FIELD_LONG + RING;
const y1 = FIELD_WIDE + RING;
const footprint: StadiumFootprint = { x0: -RING, x1, y0: -RING, y1, hillFar: -RING - HILL_D, backFar: BACK_FAR };
const kits = [kitFromColors(['#f4d03f', '#1a1a2e'], 'player'), kitFromColors(['#8e1c1c', '#f2c14e'], 'rival-reapers')] as const;
const planted = (): Canvas3D => {
  const cv = new Canvas3D(b.x, b.y, b.width, b.height, off);
  paintSurrounds(cv, footprint);
  return cv;
};

describe('the match ground\'s surroundings', () => {
  const cv = planted();
  const bg = paintBackground(off, ...kits);

  it('plants and parks the same way every time', () => {
    expect(cv.buf.opaqueCount()).toBeGreaterThan(100_000);
    expect(Buffer.from(planted().buf.data.buffer).equals(Buffer.from(cv.buf.data.buffer))).toBe(true);
  });

  it('keeps every tree and car off the pitch, the concourse and the near terraces', () => {
    const depth = FRONT_TIERS * TIER_D;
    let over = 0;
    for (let y = 0; y < cv.buf.h; y++) {
      for (let x = 0; x < cv.buf.w; x++) {
        if (cv.buf.data[(y * cv.buf.w + x) * 4 + 3] === 0) continue;
        const { gx, gy } = isoUnproject(x + b.x + 0.5, y + b.y + 0.5, off);
        if (gx > -RING && gx < x1 + depth && gy > -RING && gy < y1 + depth) over++;
      }
    }
    expect(over).toBe(0);
  });

  it('is darker than the pitch, with nothing near the white of a line', () => {
    const lumas = (gx0: number, gx1: number, gy0: number, gy1: number): number[] => {
      const out: number[] = [];
      for (let gx = gx0; gx < gx1; gx += 0.05) for (let gy = gy0; gy < gy1; gy += 0.05) {
        const p = isoProject(gx, gy, 0, off);
        out.push(luma(bg.buf.get(Math.floor(p.x - bg.ox), Math.floor(p.y - bg.oy)).color));
      }
      return out;
    };
    const mean = (v: number[]): number => v.reduce((a, n) => a + n, 0) / v.length;
    const pitch = mean(lumas(4, FIELD_LONG - 4, 2, FIELD_WIDE - 2));
    // Past the near touchline (the street and the park beyond) and past the dead-ball line (the car park).
    for (const area of [lumas(4, 24, y1 + 4, y1 + 12), lumas(x1 + 4, x1 + 12, 2, 16)]) {
      expect(mean(area)).toBeLessThan(pitch - 15);
      expect(area.reduce((a, n) => Math.max(a, n), 0)).toBeLessThan(185);
    }
  });

  it('reaches the finished ground: the roads end to end, and what stands beside them', () => {
    // Bare grass everywhere, which is what a pixel the ground pass skips is left with.
    const grass = new Canvas3D(b.x, b.y, b.width, b.height, off);
    layParkland(grass.buf, noiseTile(256, 32, 41));
    const at = (gx: number, gy: number): number => {
      const p = isoProject(gx, gy, 0, off);
      return Math.floor(p.y - bg.oy) * bg.buf.w + Math.floor(p.x - bg.ox);
    };
    const pixel = (d: Uint8ClampedArray, i: number): number => (d[i * 4]! << 16) | (d[i * 4 + 1]! << 8) | d[i * 4 + 2]!;
    const paved = (gx: number, gy: number): boolean => pixel(bg.buf.data, at(gx, gy)) !== pixel(grass.buf.data, at(gx, gy));
    const share = (points: readonly (readonly [number, number])[]): number => points.filter(([gx, gy]) => paved(gx, gy)).length / points.length;
    const along = (from: number, to: number): number[] => Array.from({ length: 60 }, (_, i) => from + ((to - from) * i) / 59);
    // The left end of every row is the near street, the right end the one behind the grandstand.
    expect(share(along(-RING, x1).map((gx) => [gx, y1 + 4.8] as const))).toBeGreaterThan(0.95);
    expect(share(along(x1 + 3, x1 + 8).map((gx) => [gx, BACK_FAR - 5.4] as const))).toBeGreaterThan(0.95);
    expect(share(along(4, FIELD_WIDE - 4).map((gy) => [x1 + 6, gy] as const))).toBeGreaterThan(0.95);
    // Trees and cars past the near sides, where nothing of the stadium covers them.
    let planting = 0;
    let shown = 0;
    for (let i = 0; i < cv.buf.w * cv.buf.h; i++) {
      if (cv.buf.data[i * 4 + 3] !== 255) continue;
      const { gx, gy } = isoUnproject((i % cv.buf.w) + b.x + 0.5, Math.floor(i / cv.buf.w) + b.y + 0.5, off);
      if (gy < y1 + 3 && gx < x1 + 3) continue;
      planting++;
      if (pixel(cv.buf.data, i) === pixel(bg.buf.data, i)) shown++;
    }
    expect(planting).toBeGreaterThan(50_000);
    expect(shown / planting).toBeGreaterThan(0.98);
  });

  it('draws a whole car inside its frame', () => {
    const car = drawCar(0x868f90);
    expect(car.opaqueCount()).toBeGreaterThan(500);
    for (let x = 0; x < car.w; x++) expect(car.get(x, 0).alpha + car.get(x, car.h - 1).alpha).toBe(0);
    for (let y = 0; y < car.h; y++) expect(car.get(0, y).alpha + car.get(car.w - 1, y).alpha).toBe(0);
  });
});
