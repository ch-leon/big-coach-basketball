import { describe, expect, it } from 'vitest';
import { luminance } from '../../src/art/match/kit';
import { drawSkillIcon, type SkillIcon } from '../../src/art/skillIcons';
import { contrastRatio } from '../../src/ui/contrast';
import { COLOR_TOKENS } from '../../src/ui/tokens';

const icons: SkillIcon[] = [
  'speed', 'strength', 'stamina', 'handling', 'kicking', 'footyIQ',
  'defence', 'captain', 'ball', 'cone', 'tacklePad', 'cornerFlag',
];

describe.each([16, 48] as const)('%i px skill and equipment icons', size => {
  it.each(icons)('%s has deterministic, hard-edged pixels and a clear margin', key => {
    const b = drawSkillIcon(key, size);
    expect([b.w, b.h]).toEqual([size, size]);
    expect(b.data).toEqual(drawSkillIcon(key, size).data);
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
    const masks = icons.map(key => {
      const b = drawSkillIcon(key, size);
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
      expect(shared / union, `${icons[i]} and ${icons[j]}`).toBeLessThan(0.85);
    }));
  });

  it('keeps the loose ball oval and the kicking tee under the set ball', () => {
    const ball = drawSkillIcon('ball', size), kicking = drawSkillIcon('kicking', size);
    const xs = Array.from({ length: size }, (_, x) => x);
    const long = xs.filter(x => ball.get(x, size - x - 1).alpha).length;
    const short = xs.filter(x => ball.get(x, x).alpha).length;
    expect(long).toBeGreaterThan(1.3 * short);
    const base = Math.floor(5 * size / 6);
    expect(xs.filter(x => kicking.get(x, base).alpha).length).toBeGreaterThan(size / 2);
    expect(xs.filter(x => ball.get(x, base).alpha).length).toBeLessThan(size / 4);
  });
});
