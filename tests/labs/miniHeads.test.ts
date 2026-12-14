import { describe, expect, it } from 'vitest';
import { buildKit } from '../../src/art/match/kit';
import { appearanceFor, HEAD_OPTIONS, type Facing } from '../../src/art/prototype/player';
import { littleHead } from '../../src/labs/art/chibi/mini';
import { palette as makePalette } from '../../src/labs/art/chibi/ink';
import type { ChibiLook } from '../../src/labs/art/chibi/identity';

const kit = buildKit(0x263f73, 0xe43146, 'v');
const seed = appearanceFor('demo-792', 'halfback');
const cleanSeed = { ...seed };
delete cleanSeed.facialHair;
delete cleanSeed.headwear;
const colours = makePalette(seed, kit, 0xf6f5fd);
const alternateColours = makePalette(seed, buildKit(0x263f73, 0x50c878, 'plain'), 0xf6f5fd);
const plain = (head: ChibiLook['head']): ChibiLook => ({
  ...cleanSeed,
  head,
  beard: false,
  reference: false,
});
const pixels = (look: ChibiLook, facing: Facing = 'front') => littleHead(look, colours, facing);
const signature = (look: ChibiLook, facing: Facing) => {
  const b = pixels(look, facing);
  return Array.from(b.data).join(',');
};

describe('native mini heads (#1401)', () => {
  it('draws a deliberate 15×16 crown for every option in every view', () => {
    for (const facing of ['front', 'side', 'back'] as const) {
      const crowns = new Map<string, string>();
      const duplicates: string[] = [];
      for (const head of HEAD_OPTIONS) {
        const b = pixels(plain(head), facing);
        expect([b.w, b.h]).toEqual([15, 16]);
        expect(b.opaqueCount()).toBeGreaterThan(50);
        const sig = signature(plain(head), facing);
        const prior = crowns.get(sig);
        if (prior) duplicates.push(`${prior}/${head}`);
        crowns.set(sig, head);
      }
      expect(crowns.size, `${facing}: ${duplicates.join(', ')}`).toBe(HEAD_OPTIONS.length);
    }
  });

  it('gives each style a visible front, profile and rear drawing', () => {
    for (const head of HEAD_OPTIONS) {
      const look = plain(head);
      const front = signature(look, 'front');
      expect(signature(look, 'side')).not.toBe(front);
      expect(signature(look, 'back')).not.toBe(front);
      expect(signature(look, 'back')).not.toBe(signature(look, 'side'));
    }
  });

  it('covers the forehead when the player faces away and leaves a bare scalp clear', () => {
    for (const head of HEAD_OPTIONS) {
      if (head === 'bald') continue;
      const back = pixels(plain(head), 'back');
      for (let x = 4; x <= 11; x++) {
        const pixel = back.get(x, 5);
        expect(pixel.alpha).toBeGreaterThan(0);
        expect(colours.skin).not.toContain(pixel.color);
      }
    }
    const bald = plain('bald');
    const fair = makePalette({ ...bald, hair: 0xdcca9a }, kit, 0xf6f5fd);
    expect(littleHead(bald, colours, 'back').data).toEqual(littleHead(bald, fair, 'back').data);
  });

  it('keeps nose and cheek tape controlled by their flags across every haircut', () => {
    for (const head of HEAD_OPTIONS) {
      const base = plain(head);
      const nose = pixels({ ...base, noseTape: true });
      const cheek = pixels({ ...base, cheekTape: true });
      expect(nose.get(8, 10).color).not.toBe(pixels(base).get(8, 10).color);
      expect(cheek.get(4, 12).color).not.toBe(pixels(base).get(4, 12).color);

      const sideCheek = pixels({ ...base, cheekTape: true }, 'side');
      expect(sideCheek.get(9, 11).color).not.toBe(pixels(base, 'side').get(9, 11).color);
      const shirtChanged = littleHead({ ...base, cheekTape: true, noseTape: true }, alternateColours);
      expect(shirtChanged.get(8, 10).color).toBe(nose.get(8, 10).color);
      expect(shirtChanged.get(4, 12).color).toBe(cheek.get(4, 12).color);
    }
    const mullet = { ...plain('mullet'), noseTape: true, cheekTape: true };
    expect(signature(mullet, 'front')).not.toBe(signature(plain('mullet'), 'front'));
    expect(signature(plain('short'), 'front')).not.toBe(signature(mullet, 'front'));
  });

  it('shows coloured caps, cloth bands and ear tape, including from behind', () => {
    const look = plain('short');
    const cap = { ...look, headwear: { kind: 'cap' as const, color: 0xb12640 } };
    const band = { ...look, headwear: { kind: 'band' as const, color: 0x42bca6 } };
    const earTape = { ...look, headwear: { kind: 'tape' as const, color: 0xf0d8a0 } };
    for (const facing of ['front', 'side', 'back'] as const) {
      for (const example of [cap, band, earTape]) {
        const b = pixels(example, facing);
        let matches = 0;
        for (let y = 0; y < b.h; y++) {
          for (let x = 0; x < b.w; x++) if (b.get(x, y).color === example.headwear.color) matches++;
        }
        expect(matches).toBeGreaterThan(2);
        expect(b.data).toEqual(littleHead(example, alternateColours, facing).data);
      }
    }
  });

  it('adds beard, moustache and stubble as separate face details', () => {
    const clean = plain('short');
    const bearded = { ...clean, beard: true };
    const moustache = { ...clean, facialHair: 'moustache' as const };
    const stubble = { ...clean, facialHair: 'stubble' as const };
    for (const facing of ['front', 'side', 'back'] as const) {
      expect(signature(bearded, facing)).not.toBe(signature(clean, facing));
      if (facing !== 'back') {
        expect(signature(moustache, facing)).not.toBe(signature(clean, facing));
        expect(signature(stubble, facing)).not.toBe(signature(clean, facing));
      }
    }
  });

  it('retains the original four front reference heads and the halfback tape detail', () => {
    for (const head of ['mullet', 'curls', 'braids', 'headgear'] as const) {
      const ref = { ...plain(head), reference: true };
      expect([pixels(ref).w, pixels(ref).h]).toEqual([15, 16]);
    }
    const taped = { ...plain('mullet'), reference: true, noseTape: true, cheekTape: true };
    expect(pixels(taped).get(6, 11).color).toBe(0xfff6df);
    const noNose = pixels({ ...taped, noseTape: false });
    expect(pixels(taped).get(7, 11).color).toBe(0xfff6df);
    expect(noNose.get(7, 11).color).not.toBe(pixels(taped).get(7, 11).color);
    expect(noNose.get(6, 11).color).toBe(pixels(taped).get(6, 11).color);
    const oldReferenceNoseOnly = pixels({ ...plain('mullet'), reference: true, noseTape: true });
    const oldReferenceCheek = pixels({ ...plain('mullet'), reference: true, cheekTape: true });
    expect(oldReferenceNoseOnly.get(6, 11).color).toBe(pixels({ ...plain('mullet'), reference: true }).get(6, 11).color);
    expect(oldReferenceCheek.get(6, 11).color).not.toBe(pixels({ ...plain('mullet'), reference: true }).get(6, 11).color);
  });
});
