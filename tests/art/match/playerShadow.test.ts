import { describe, expect, it } from 'vitest';
import { drawPlayerShadow } from '../../../src/art/match/props';

describe('match player shadow texture', () => {
  const day = drawPlayerShadow('day');
  const dusk = drawPlayerShadow('dusk');
  const night = drawPlayerShadow('night');

  it('keeps the contact patch at the texture origin with room around the cast', () => {
    for (const shadow of [day, dusk, night]) {
      const cx = shadow.w / 2;
      const cy = shadow.h / 2;
      expect(Number.isInteger(cx) && Number.isInteger(cy)).toBe(true);
      expect(shadow.get(cx, cy).alpha).toBe(day.get(day.w / 2, day.h / 2).alpha);
      expect(shadow.get(cx, cy).alpha).toBeGreaterThan(shadow.get(cx + 8, cy + 4).alpha);
      expect(shadow.get(cx + 8, cy + 4).alpha).toBeGreaterThan(0);
      expect(shadow.get(cx - 8, cy - 4).alpha).toBe(0);
      for (let x = 0; x < shadow.w; x++) {
        expect(shadow.get(x, 0).alpha).toBe(0);
        expect(shadow.get(x, shadow.h - 1).alpha).toBe(0);
      }
      for (let y = 0; y < shadow.h; y++) {
        expect(shadow.get(0, y).alpha).toBe(0);
        expect(shadow.get(shadow.w - 1, y).alpha).toBe(0);
      }
    }
  });

  it('keeps the dusk cast longest and the night cast faintest', () => {
    const cast = (shadow: ReturnType<typeof drawPlayerShadow>) => {
      const cx = shadow.w / 2;
      const cy = shadow.h / 2;
      let reach = 0;
      let peak = 0;
      for (let x = 8; cx + x < shadow.w; x++) {
        const { alpha } = shadow.get(cx + x, cy + Math.floor(x / 2));
        if (alpha > 0) reach = x;
        peak = Math.max(peak, alpha);
      }
      return { reach, peak };
    };
    expect(cast(day).reach).toBeLessThan(cast(night).reach);
    expect(cast(night).reach).toBeLessThan(cast(dusk).reach);
    expect(cast(night).peak).toBeLessThan(cast(day).peak);
    expect(cast(night).peak).toBeLessThan(cast(dusk).peak);
  });
});
