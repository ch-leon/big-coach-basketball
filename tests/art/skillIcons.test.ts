import { describe, expect, it } from 'vitest';
import { drawGearIcon } from '../../src/art/gearIcons';
import { GEAR_IDS } from '../../src/data/gear';
import { luminance } from '../../src/art/match/kit';
import { drawSkillIcon, type SkillIcon } from '../../src/art/skillIcons';
import { contrastRatio } from '../../src/ui/contrast';
import { COLOR_TOKENS } from '../../src/ui/tokens';

const skills: SkillIcon[] = [
  'speed', 'strength', 'stamina', 'handling', 'shooting', 'hoopsIQ',
  'defence', 'captain', 'ball', 'cone', 'tacklePad', 'cornerFlag',
];

describe.each([16, 48] as const)('%i px skill and equipment icons', size => {
  const icons = [
    ...skills.map(key => ({ key, draw: () => drawSkillIcon(key, size) })),
    ...GEAR_IDS.map(key => ({ key, draw: () => drawGearIcon(key, size) })),
  ];
  it.each(icons)('$key has deterministic, hard-edged pixels and a clear margin', ({ draw }) => {
    const b = draw();
    expect([b.w, b.h]).toEqual([size, size]);
    expect(b.data).toEqual(draw().data);
    const alpha = b.data.filter((_, i) => i % 4 === 3);
    expect(new Set(alpha)).toEqual(new Set([0, 255]));
    for (let i = 0; i < size; i++) {
      const edge = [b.get(i, 0), b.get(0, i), b.get(i, size - 1), b.get(size - 1, i)];
      expect(edge.every(p => !p.alpha)).toBe(true);
    }
  });

  it.each(['silhouette', COLOR_TOKENS.panel, '#fbf6e8'])('keeps distinct shapes (%s)', surface => {
    // Compare the whole silhouette, then just the pixels that keep at least
    // 3:1 contrast on each background once all colour cues are removed.
    const masks = icons.map(({ key, draw }) => {
      const b = draw();
      const mask = new Set<number>();
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const { color, alpha } = b.get(x, y);
        if (!alpha) continue;
        if (surface !== 'silhouette') {
          const grey = Math.round(luminance(color)).toString(16).padStart(2, '0');
          if (contrastRatio('#' + grey.repeat(3), surface) < 3) continue;
        }
        mask.add(y * size + x);
      }
      // Each needs a visible area at least as large as a quarter-width square.
      expect(mask.size, key).toBeGreaterThan(size * size / 16);
      return mask;
    });

    // A change to just a few pixels should not pass as a different icon.
    masks.forEach((a, i) => masks.slice(0, i).forEach((b, j) => {
      const shared = [...a].filter(pixel => b.has(pixel)).length;
      const union = a.size + b.size - shared;
      expect(shared / union, `${icons[i]!.key} and ${icons[j]!.key}`).toBeLessThan(0.85);
    }));
  });

  it('keeps the loose ball oval and the kicking tee under the set ball', () => {
    const ball = drawSkillIcon('ball', size), kicking = drawSkillIcon('shooting', size);
    const xs = Array.from({ length: size }, (_, x) => x);
    const long = xs.filter(x => ball.get(x, size - x - 1).alpha).length;
    const short = xs.filter(x => ball.get(x, x).alpha).length;
    expect(long).toBeGreaterThan(1.3 * short);
    const base = Math.floor(5 * size / 6);
    expect(xs.filter(x => kicking.get(x, base).alpha).length).toBeGreaterThan(size / 2);
    expect(xs.filter(x => ball.get(x, base).alpha).length).toBeLessThan(size / 4);
  });
});

it.each(GEAR_IDS)('%s retains its own contour when locked', id => {
  const item = drawGearIcon(id, 48), locked = drawGearIcon(id, 48, true);
  const mismatches = [];
  for (let y = 0; y < item.h; y++) for (let x = 0; x < item.w; x++) {
    const expected = item.get(x, y).color === 0x191629;
    const pixel = locked.get(x, y);
    if (expected ? pixel.alpha !== 255 || pixel.color !== 0xffffff : pixel.alpha) mismatches.push([x, y]);
  }
  expect(mismatches).toEqual([]);
  expect(locked.opaqueCount()).toBeGreaterThan(100);
  expect(locked.opaqueCount()).toBeLessThan(item.opaqueCount());
});
