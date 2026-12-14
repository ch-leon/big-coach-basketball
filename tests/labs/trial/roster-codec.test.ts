import { describe, expect, it } from 'vitest';
import { PixelBuffer } from '../../../src/art/pixel';
import { carryStride } from '../../../src/labs/art/chibi/stride';
import { CARRIERS, referenceLook } from '../../../src/labs/art/chibi/identity';
import { drawCarry } from '../../../src/labs/art/chibi/carry';
import { fixtureKits } from '../../../src/labs/art/chibi/fixtureKits';
import { readFrame, storeFrame } from '../../../src/labs/art/trial/codec';

function mismatchCount(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let mismatches = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) mismatches++;
  return mismatches;
}

describe('trial codec on roster chibi frames', () => {
  it('round trips actual 44 and 88 pixel frames in both fixture kits into reused buffers', () => {
    const fixture = fixtureKits()[3]!;
    const kits = [fixture.choice.home, fixture.choice.away];
    const frames = [0, 3, 8];

    for (const resolution of [44, 88] as const) {
      let target: PixelBuffer | undefined;
      for (let kitIndex = 0; kitIndex < kits.length; kitIndex++) {
        for (let i = 0; i < frames.length; i++) {
          const carrier = CARRIERS[(kitIndex * frames.length + i) % CARRIERS.length]!;
          const look = referenceLook(carrier.id, carrier.position);
          const left = (kitIndex + i) % 2 === 1;
          const source = drawCarry(look, {
            resolution,
            kit: kits[kitIndex],
            left,
            pose: carryStride(look, left ? 'side' : 'front', frames[i]!),
          }).pixels;
          const stored = storeFrame(source);
          target ??= new PixelBuffer(source.w, source.h);
          expect([stored.width, stored.height]).toEqual([source.w, source.h]);

          // Poison the old contents so transparent pixels must be cleared on every read.
          target.data.fill(0xa5);
          readFrame(stored, target);
          expect(mismatchCount(target.data, source.data), `${resolution}px kit ${kitIndex} frame ${frames[i]} left=${left}`).toBe(0);
        }
      }
    }
  });
});
