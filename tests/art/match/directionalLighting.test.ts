import { describe, expect, it } from 'vitest';
import { atmosphereGrade, cachedLightmap, lightAt, luma, type Lighting } from '../../../src/art/match/atmosphere';
import { isoProject } from '../../../src/art/match/iso3d';
import { FIELD_LONG, FIELD_WIDE, fieldOffsetX } from '../../../src/scenes/matchField';

const offsetX = fieldOffsetX();

function sample(lighting: Lighting, x: number, y: number): number {
  const p = isoProject(x * FIELD_LONG, y * FIELD_WIDE, 0, offsetX);
  return lightAt(p.x, p.y, offsetX, atmosphereGrade('clear', lighting));
}

describe('directional stadium lighting', () => {
  it('lights the dusk pitch from the left and keeps blue in the shade', () => {
    const sun = sample('dusk', 0.22, 0.78);
    const shade = sample('dusk', 0.78, 0.22);
    expect(luma(sun) - luma(shade)).toBeGreaterThan(25);
    expect((sun >> 16) / (sun & 0xff)).toBeGreaterThan((shade >> 16) / (shade & 0xff));
  });

  it('lights the three bank approaches and midfield while keeping the rest of the pitch legible', () => {
    const shadedCorner = luma(sample('night', 0.88, 0.88));
    expect(shadedCorner).toBeGreaterThan(140);
    for (const [x, y] of [[0.17, 0.14], [0.81, 0.14], [0.16, 0.88], [0.5, 0.5]]) {
      expect(luma(sample('night', x, y)) - shadedCorner).toBeGreaterThan(25);
    }
  });

  it('retains floodlight fill on a wet night without brightening the stands', () => {
    const wet = atmosphereGrade('rain', 'night');
    const dry = atmosphereGrade('clear', 'night');
    expect(luma(wet.pool)).toBeGreaterThan(luma(dry.pool) * 0.85);
    expect(luma(wet.edge)).toBeLessThan(luma(dry.edge));
  });

  it('caches different lighting shapes separately even with the same palette', () => {
    const dusk = atmosphereGrade('wind', 'dusk');
    const night = { ...dusk, lighting: 'night' as const };
    expect(cachedLightmap(offsetX, dusk)).toBe(cachedLightmap(offsetX, { ...dusk, weather: 'clear' }));
    expect(cachedLightmap(offsetX, dusk)).not.toBe(cachedLightmap(offsetX, night));
  });
});
