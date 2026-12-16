import { describe, expect, it } from 'vitest';
import { drawText } from '../../../src/art/match/font';
import { buildKit } from '../../../src/art/match/kit';
import { appearanceFor, CENTRE, FOOT, HEIGHT, WIDTH } from '../../../src/art/prototype/player';
import { palette, type PixelBuffer } from '../../../src/labs/art/chibi/ink';
import { drawFrame, uniform } from '../../../src/labs/art/trial/frame';
import { drawSeated } from '../../../src/labs/art/trial/seated';

const kit = buildKit(0x263f73, 0xe43146, 'v');
const look = { ...appearanceFor('reserve', 'prop'), stature: 0, number: 17 };
const reserve = uniform('home', 'reserve', kit, look);

function pixelsMatching(b: PixelBuffer, matches: (color: number) => boolean) {
  const points: [number, number][] = [];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const { alpha, color } = b.get(x, y);
    if (alpha && matches(color)) points.push([x, y]);
  }
  return points;
}

describe.each([44, 88] as const)('seated reserves at %i px', size => {
  const scale = size / WIDTH;

  it('rests above the plank with boots planted forward of the seat', () => {
    const seated = drawSeated(reserve, size);
    const standing = drawFrame(reserve, {
      who: 'reserve', action: 'idle', facing: 'back', frame: 0, possession: false, left: false,
    }, 0, size);
    expect([seated.w, seated.h]).toEqual([size, HEIGHT * scale]);
    const silhouette = pixelsMatching(seated, () => true);
    const top = silhouette[0]![1];
    const bottom = silhouette[silhouette.length - 1]![1];
    expect(top).toBeGreaterThan(pixelsMatching(standing, () => true)[0]![1] + 4 * scale);
    expect(bottom).toBeGreaterThanOrEqual(FOOT * scale - 1);
    expect(bottom).toBeLessThanOrEqual(FOOT * scale);
    expect(seated.get(CENTRE * scale, (FOOT - 6) * scale).alpha).toBeGreaterThan(0);
    const boot = palette(look, kit).boot;
    const toes = pixelsMatching(seated, color => boot.includes(color)).filter(([, y]) => y >= (FOOT - 3) * scale);
    expect(toes.length).toBeGreaterThan(0);
    expect(toes.every(([x]) => x > CENTRE * scale)).toBe(true);
  });

  it('prints both rear digits in reading order', () => {
    const seated = drawSeated(reserve, size);
    const points = pixelsMatching(seated, color => color === 0xfff9df);
    const top = points[0]![1];
    const left = Math.min(...points.map(([x]) => x));
    const expected: [number, number][] = [];
    drawText('17', (x, y) => {
      for (let row = 0; row < scale; row++) for (let col = 0; col < scale; col++) {
        expected.push([left + x * scale + col, top + y * scale + row]);
      }
    });
    expect(points).toEqual(expected.sort(([x, y], [u, v]) => y - v || x - u));
  });

  it('preserves each reserve’s head and build', () => {
    const bare = { ...look, head: 'bald', build: 'lean' } as const;
    const mullet = { ...bare, head: 'mullet' } as const;
    const prop = { ...mullet, build: 'stocky' } as const;
    const b = drawSeated(uniform('home', 'bare', kit, bare), size);
    const m = drawSeated(uniform('home', 'mullet', kit, mullet), size);
    const p = drawSeated(uniform('home', 'prop', kit, prop), size);
    const headEnd = 17 * scale * size * 4;
    const shoulders = 23 * scale * size * 4;
    expect(m.data.slice(0, headEnd)).not.toEqual(b.data.slice(0, headEnd));
    expect(m.data.slice(headEnd, shoulders)).not.toEqual(p.data.slice(headEnd, shoulders));
  });
});
