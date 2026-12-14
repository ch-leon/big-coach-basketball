import { describe, expect, it } from 'vitest';
import { buildKit } from '../../src/art/match/kit';
import { drawLivePlayer } from '../../src/art/match/livePlayer';
import { opaqueBounds } from '../../src/art/match/players';
import { appearanceFor, CENTRE, FOOT, HEIGHT, WIDTH } from '../../src/art/prototype/player';
import { CARRIERS, chibiCarry, releasedCarry } from '../../src/labs/art/chibi/carry';
import { cloth, ink } from '../../src/labs/art/chibi/ink';

describe('four-player art lab (#1400)', () => {
  it('compares the reference cast with the released standing carry, including position and kit', () => {
    expect(CARRIERS.map(p => [p.id, p.position])).toEqual([
      ['demo-792', 'halfback'], ['demo-978', 'prop'], ['demo-132', 'winger'], ['demo-38', 'hooker'],
    ]);
    const kit = buildKit(0x263f73, 0xe43146, 'v');
    for (const player of CARRIERS) {
      const look = appearanceFor(player.id, player.position);
      const current = drawLivePlayer(look, kit, 'carry', 0, 'front', true, -1);
      expect(releasedCarry(player).data.every((byte, i) => byte === current.data[i])).toBe(true);
    }
  });

  for (const width of [44, 88, 176] as const) {
    it(`keeps the boots grounded and four distinct silhouettes inside the ${width}px drawing`, () => {
      const scale = width / WIDTH;
      const players = CARRIERS.map(player => chibiCarry(player, width));
      const bounds = players.map(p => opaqueBounds(p)!);
      expect([WIDTH, HEIGHT, CENTRE, FOOT]).toEqual([44, 42, 19, 37]);
      const silhouettes = new Set<string>();
      players.forEach((sprite, i) => {
        expect([sprite.w, sprite.h]).toEqual([width, HEIGHT * scale]);
        expect(bounds[i].x0).toBeGreaterThan(0);
        expect(bounds[i].x1).toBeLessThan(sprite.w - 1);
        expect(bounds[i].y0).toBeGreaterThan(0);
        expect(bounds[i].y1).toBe(FOOT * scale);
        const alpha = sprite.data.filter((_, j) => j % 4 === 3);
        expect(new Set(alpha)).toEqual(new Set([0, 255]));
        silhouettes.add(alpha.join(''));
      });
      expect(silhouettes.size).toBe(4);
      const [half, prop, winger, hooker] = bounds;
      expect(prop.x1 - prop.x0).toBeGreaterThan(winger.x1 - winger.x0);
      expect(hooker.y0).toBeGreaterThan(half.y0);
    });

    it(`repaints the same taped halfback and keeps the V and ball at ${width}px`, () => {
      const half = chibiCarry(CARRIERS[0], width);
      expect(chibiCarry(CARRIERS[0], width).data.every((byte, i) => byte === half.data[i])).toBe(true);
      const scale = width / WIDTH;
      const colours = (x: number, y: number, w: number, h: number) => {
        const palette = new Set<number>();
        for (let u = x * scale; u < (x + w) * scale; u++) {
          for (let v = y * scale; v < (y + h) * scale; v++) palette.add(half.get(u, v).color);
        }
        return palette;
      };
      const shirt = colours(15, 15, 11, 11);
      for (const colour of [0x263f73, 0xe43146, 0xf6f5fd]) expect(shirt.has(colour)).toBe(true);
      expect(colours(9, 16, 10, 10).has(0x309960)).toBe(true);
      const wrist = colours(23, 21, 7, 5);
      expect(cloth.slice(2).some(colour => wrist.has(colour))).toBe(true);
      expect(colours(12, 0, 16, 16).has(ink)).toBe(true);
    });
  }
});
