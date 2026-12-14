import type { PixelBuffer } from './pixel';

export const ink = 0x191629;
export const gold = [0x8a3f25, 0xd0752c, 0xf9b527, 0xffe366, 0xfffee0];
export const orange = [0x813735, 0xb8472a, 0xef682b, 0xff9642, 0xffd478];

// Rotate icon shapes before rasterising. A stroke includes both endpoints,
// even on the narrowest detail.
export function brushes(b: PixelBuffer, cx = 0, cy = 0, degrees = 0, mirror = false) {
  const angle = degrees * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  function point(x: number, y: number) {
    if (mirror) x = -x;
    return { x: Math.round(cx + x * cos - y * sin), y: Math.round(cy + x * sin + y * cos) };
  }
  function shape(colour: number, edge: number, ...coords: number[]) {
    const points = [];
    for (let i = 0; i < coords.length; i += 2) points.push(point(coords[i], coords[i + 1]));
    b.fillPoly(points, colour);
    b.strokePoly(points, edge);
  }
  function fill(colour: number, ...coords: number[]) {
    shape(colour, colour, ...coords);
  }
  function line(colour: number, ...coords: number[]) {
    let start = point(coords[0], coords[1]);
    for (let i = 2; i < coords.length; i += 2) {
      const end = point(coords[i], coords[i + 1]);
      b.line(start.x, start.y, end.x, end.y, colour);
      start = end;
    }
  }
  function rect(colour: number, x: number, y: number, w = 1, h = 1) {
    fill(colour, x, y, x + w - 1, y, x + w - 1, y + h - 1, x, y + h - 1);
  }
  return { shape, fill, line, rect };
}
