import { describe, expect, it } from 'vitest';
import { mountHead, reflected } from '../../../src/labs/art/chibi/carry';
import { PaintBuffer } from '../../../src/labs/art/chibi/paint';
import { ink } from '../../../src/labs/art/chibi/ink';
import { reduce } from '../../../src/labs/art/chibi/scale';
import { PixelBuffer } from '../../../src/art/pixel';

const pair = (w: number, h: number) => [new PaintBuffer(w, h), new PixelBuffer(w, h)] as const;
const same = (a: { data: Uint8ClampedArray }, b: { data: Uint8ClampedArray }) => expect([...a.data]).toEqual([...b.data]);

describe('PaintBuffer parity with PixelBuffer', () => {
  it('accepts offset buffers and clips translucent blits on both paths', () => {
    const src = new PaintBuffer(6, 5);
    src.fillRect(0, 0, 5, 4, 0x0f5aae);
    src.set(5, 4, 0xee2200, .4);
    for (const offset of [1, 4]) {
      const a = new PaintBuffer(5, 5, new Uint8ClampedArray(new ArrayBuffer(104), offset, 100));
      const b = new PixelBuffer(5, 5);
      for (const out of [a, b]) {
        out.fillRect(0, 0, 5, 5, 0x135724);
        out.blit(src, -2, 0);
        out.blit(src, 3.5, -2.5);
      }
      same(a, b);
    }
  });

  it('matches outline for sparse, edge, partial-alpha, and 1px shapes', () => {
    for (const [w, h, pixels] of [
      [5, 4, [[0, 0, 0xffffff, 1], [4, 3, 0x123456, 0.4], [2, 1, 0xff0000, 0.2]]],
      [1, 1, [[0, 0, 0xabcdef, 0.5]]],
      [1, 4, [[0, 3, 0x00ff00, 1]]],
    ] as const) {
      const [a, b] = pair(w, h);
      for (const [x, y, c, alpha] of pixels) { a.set(x, y, c, alpha); b.set(x, y, c, alpha); }
      a.outline(0x101010); b.outline(0x101010); same(a, b);
    }
  });

  it('keeps the inside and outside of a hollow jersey to one pixel of outline', () => {
    const [a, b] = pair(31, 17);
    for (const p of [a, b]) {
      p.fillRect(3, 1, 18, 2, 0xaacc22);
      p.fillRect(3, 12, 18, 2, 0xaacc22);
      p.fillRect(3, 3, 2, 9, 0x444444);
      p.fillRect(19, 3, 2, 9, 0x444444);
      p.outline(ink);
    }
    same(a, b);
  });

  it('keeps every 2×2 coverage pattern at the right source offset', () => {
    const source = new PaintBuffer(8, 8);
    for (let mask = 0; mask < 16; mask++) {
      for (let i = 0; i < 4; i++) if (mask & (1 << i)) {
        source.set(2 * (mask % 4) + i % 2, 2 * Math.floor(mask / 4) + Math.floor(i / 2), 0xeaa443);
      }
    }
    const out = reduce(source, 2);
    for (let mask = 0; mask < 16; mask++) {
      const n = mask.toString(2).split('1').length - 1;
      expect(out.get(mask % 4, Math.floor(mask / 4))).toEqual({
        alpha: n < 2 ? 0 : 255, color: n < 2 ? 0 : n < 4 ? ink : 0xeaa443,
      });
    }
  });

  it('matches the general reduction for flat colours, nearest-colour ties and partial alpha', () => {
    const fast = new PaintBuffer(8, 4);
    const slow = new PaintBuffer(8, 4, new Uint8ClampedArray(new ArrayBuffer(129), 1, 128));
    const colours = [0xdc426a, 0x25915c, 0xf91522, 0x255691, 0x293421];
    for (let y = 0; y < fast.h; y++) {
      for (let x = 0; x < fast.w; x++) {
        if (x < 2) fast.set(x, y, colours[(x + y) % 2]);
        else if (x < 4) fast.set(x, y, colours[(x + y) % 2], .5);
        else if (x < 6) fast.set(x, y, colours[(x + 2 * y) % colours.length], y % 2);
        else fast.set(x, y, y < 2 ? colours[2] : colours[(x + 2 * y) % colours.length]);
      }
    }
    slow.data.set(fast.data);
    same(reduce(fast, 2), reduce(slow, 2));
  });

  it('matches set, line, fillRect, and alpha-aware blits with clipping and offsets', () => {
    const [a, b] = pair(6, 5);
    for (const p of [a, b]) {
      p.set(-1, 0, 0xffffff); p.set(0, 0, 0x204060, 0.35); p.set(0, 0, 0xe08020, 0.5);
      p.line(-2, 3, 5, 0, 0xabcdef, 0.6); p.fillRect(-1, 1, 4, 3, 0x335577, 0.4);
    }
    same(a, b);
    const [srcA, srcB] = pair(3, 2);
    for (const p of [srcA, srcB]) { p.set(0, 0, 0xff0000); p.set(1, 0, 0x0000ff, 0.3); p.set(2, 1, 0xffffff, 0.7); }
    a.blit(srcA, 4, -1); b.blit(srcB, 4, -1); same(a, b);
    a.blit(srcA, -1, 3); b.blit(srcB, -1, 3); same(a, b);
  });

  it('reflects each row with its original colours and alpha', () => {
    for (const offset of [1, 4]) {
      const source = new PaintBuffer(5, 3, new Uint8ClampedArray(new ArrayBuffer(64), offset, 60));
      const expected = new PaintBuffer(source.w, source.h);
      for (let y = 0; y < source.h; y++) {
        for (let x = 0; x < source.w; x++) {
          const color = 0x307050 + 0x10000 * x + 0x100 * y;
          const alpha = (x + y) / 6;
          source.set(x, y, color, alpha);
          expected.set(source.w - 1 - x, y, color, alpha);
        }
      }
      same(reflected(source), expected);
    }
  });

  it('mounts a head according to the first visible alpha row', () => {
    const out = new PaintBuffer(176, 168);
    const face = new PaintBuffer(60, 64);
    face.set(2, 0, 0xef4923, 0);
    expect(mountHead(out, face, [0, 0], 88)).toEqual([0, 6]);
    face.set(3, 3, 0x594019);
    expect(mountHead(out, face, [0, 0], 88)).toEqual([0, 2]);
    expect(out.get(3, 5)).toEqual({ color: 0x594019, alpha: 255 });
  });

  it('matches even-odd polygon fills and per-pixel shading', () => {
    const polygons = [
      [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 3, y: 5 }],
      [{ x: 0, y: 0 }, { x: 5, y: 1 }, { x: 2, y: 2 }, { x: 5, y: 5 }, { x: 0, y: 4 }],
      [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }, { x: 5, y: 0 }],
      [{ x: -2, y: 2 }, { x: 4, y: -1 }, { x: 7, y: 4 }, { x: 1, y: 6 }],
      [{ x: 0.2, y: 1.4 }, { x: 5.8, y: 4.6 }, { x: 0.2, y: 4.6 }],
    ];
    for (const pts of polygons) {
      const [a, b] = pair(6, 5);
      a.fillPoly(pts, 0x778899); b.fillPoly(pts, 0x778899); same(a, b);
    }
    const [a, b] = pair(6, 5);
    const pts = [{ x: -1, y: 0 }, { x: 5, y: 0.5 }, { x: 4, y: 5 }, { x: 1, y: 3 }];
    a.fillPoly(pts, 0, (x, y) => (x + y) % 2 ? 0xff0000 : 0x00ff00);
    b.fillPoly(pts, 0, (x, y) => (x + y) % 2 ? 0xff0000 : 0x00ff00); same(a, b);
  });
});
