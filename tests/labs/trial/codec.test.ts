import { describe, expect, it } from 'vitest';
import { PixelBuffer } from '../../../src/art/pixel';
import { readFrame, storeFrame } from '../../../src/labs/art/trial/codec';

function roundTrip(source: PixelBuffer) {
  const frame = storeFrame(source);
  const target = new PixelBuffer(source.w, source.h);
  readFrame(frame, target);
  expect([...target.data]).toEqual([...source.data]);
  return frame;
}

describe('trial RGBA frame codec', () => {
  it('packs blank frames and row holes, and clears a reused destination', () => {
    const blank = new PixelBuffer(8, 4);
    const empty = storeFrame(blank);
    expect(empty.format).toBe('indexed');
    expect(roundTrip(blank).bytes).toBe(empty.bytes);

    const source = new PixelBuffer(9, 5);
    source.data.set([20, 40, 60, 255], (1 * 9 + 1) * 4);
    source.data.set([70, 80, 90, 0], (1 * 9 + 7) * 4); // Invisible RGB is still a real colour.
    source.data.set([1, 2, 3, 128], (3 * 9 + 4) * 4);
    const frame = storeFrame(source);
    expect(frame.format).toBe('indexed');
    const original = [...source.data];
    source.data.fill(99);
    const reused = new PixelBuffer(9, 5);
    reused.data.fill(255);
    readFrame(frame, reused);
    expect([...reused.data]).toEqual(original);
  });

  it('copies nonaligned four-channel views and owns tight storage', () => {
    const backing = new Uint8Array(14).fill(99);
    const view = new Uint8ClampedArray(backing.buffer, 1, 12);
    view.set([4, 5, 6, 7, 0, 0, 0, 0, 8, 9, 10, 11]);
    const source = new PixelBuffer(3, 1, view);
    const frame = roundTrip(source);
    expect(frame.format).toBe('rgba');
    if (frame.format === 'rgba') {
      expect(frame.pixels.byteOffset).toBe(0);
      expect(frame.pixels.byteLength).toBe(frame.pixels.buffer.byteLength);
      source.data.fill(42);
      expect([...frame.pixels]).toEqual([4, 5, 6, 7, 0, 0, 0, 0, 8, 9, 10, 11]);
    }
  });

  it('decodes to nonaligned staging data without touching the surrounding bytes', () => {
    const size = 16 * 8 * 4;
    const source = new PixelBuffer(16, 8, new Uint8ClampedArray(new ArrayBuffer(size + 1), 1));
    source.fillRect(2, 1, 9, 6, 0x5a4321);
    const frame = storeFrame(source);
    expect(frame.format).toBe('indexed');
    const backing = new Uint8ClampedArray(size + 2).fill(255);
    const target = new PixelBuffer(16, 8, backing.subarray(1, -1));
    readFrame(frame, target);
    expect(target.data).toEqual(source.data);
    expect([backing[0], backing[backing.length - 1]]).toEqual([255, 255]);
  });

  it('keeps 255 nonzero colours plus transparent zero indexed, and falls back at 256', () => {
    const source = new PixelBuffer(255, 11);
    for (let p = 1; p < source.w * source.h; p++) {
      const colour = (p - 1) % 255, at = p * 4;
      source.data.set([colour, 0, 0, 255], at);
    }
    const frame = roundTrip(source);
    expect(frame.format).toBe('indexed');
    const overflow = new PixelBuffer(255, 11);
    for (let p = 0; p < overflow.w * overflow.h; p++) {
      const at = p * 4;
      overflow.data.set([p & 255, p >> 8, 3, 255], at);
    }
    const raw = roundTrip(overflow);
    expect(raw.format).toBe('rgba');
  });

  it('round trips 44 and 88 pixel tall frames and uses raw copies for oversized or larger encodings', () => {
    for (const height of [44, 88]) {
      const source = new PixelBuffer(32, height);
      for (let y = 5; y < height - 4; y++) for (let x = 8; x < 24; x++) {
        source.data.set([30, 50, 70, (x + y) % 2 ? 255 : 128], (y * source.w + x) * 4);
      }
      expect(roundTrip(source).format).toBe('indexed');
    }
    const wide = new PixelBuffer(352, 3);
    wide.fillRect(7, 0, 341, 1, 0xbbffff);
    wide.set(329, 2, 0x442244);
    expect(roundTrip(wide).format).toBe('indexed');
    const tall = new PixelBuffer(1, 256);
    expect(roundTrip(tall).format).toBe('rgba');
    const noisy = new PixelBuffer(2, 1);
    noisy.data.set([1, 2, 3, 255, 4, 5, 6, 255]);
    expect(roundTrip(noisy).format).toBe('rgba');
  });

  it('reports retained payload bytes and rejects mismatched targets', () => {
    const source = new PixelBuffer(12, 8);
    source.data.set([7, 8, 9, 10], 4 * (4 * 12 + 5));
    const frame = storeFrame(source);
    const arrays = frame.format === 'indexed' ? [frame.rows, frame.palette] : [frame.pixels];
    expect(frame.bytes).toBe(arrays.reduce((sum, array) => sum + array.byteLength, 0));
    for (const array of arrays) {
      expect(array.byteOffset).toBe(0);
      expect(array.byteLength).toBe(array.buffer.byteLength);
    }
    expect(() => readFrame(frame, new PixelBuffer(11, 8))).toThrow(/dimensions/);
  });
});
