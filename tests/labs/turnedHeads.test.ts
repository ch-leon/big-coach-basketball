import { describe, expect, it } from 'vitest';
import { buildKit } from '../../src/art/match/kit';
import { PROFILE_JAWS } from '../../src/art/prototype/head';
import { HEAD_OPTIONS, appearanceFor, type Facing } from '../../src/art/prototype/player';
import { head } from '../../src/labs/art/chibi/head';
import { palette, type PixelBuffer } from '../../src/labs/art/chibi/ink';
import type { ChibiLook } from '../../src/labs/art/chibi/identity';
import { littleHead } from '../../src/labs/art/chibi/mini';
import { reduce } from '../../src/labs/art/chibi/scale';

const seed: ChibiLook = { ...appearanceFor('demo-792', 'halfback'), head: 'short', beard: false };
const home = palette(seed, buildKit(0x263f73, 0xe43146, 'v'), 0xf6f5fd);
const away = palette(seed, buildKit(0x7e2444, 0xffba4c, 'v'), 0xfff0c9);
const distinct = (drawings: PixelBuffer[]) =>
  new Set(drawings.map(b => Buffer.from(b.data).toString('base64'))).size;

describe('60 × 64 player heads (#1401)', () => {
  it('keeps all eleven hairstyles distinct from the front, side and back', () => {
    for (const facing of ['front', 'side', 'back'] as const) {
      const views = HEAD_OPTIONS.map(option => head({ ...seed, head: option }, home, facing));
      expect(views.every(view => view.w === 60 && view.h === 64
        && view.data.filter((n, i) => i % 4 === 3 && n).length > 500)).toBe(true);
      expect(distinct(views)).toBe(HEAD_OPTIONS.length);
    }
  });

  it('tells all eleven hairstyles apart from behind at match size, on light and dark skin and hair (#1719)', () => {
    const kit = buildKit(0x263f73, 0xe43146, 'v');
    for (const skin of [0xf3c9a0, 0x6d4334]) for (const hair of [0x211b20, 0xdcca9a, 0x85828e]) {
      const views = HEAD_OPTIONS.map(option => {
        const look: ChibiLook = { ...seed, head: option, skin, hair, jaw: 'round' };
        delete look.headwear;
        delete look.facialHair;
        return reduce(head(look, palette(look, kit), 'back'), 2);
      });
      views.forEach((one, i) => views.slice(i + 1).forEach((two, j) => {
        let changed = 0;
        for (let y = 0; y < one.h; y++) for (let x = 0; x < one.w; x++) {
          const p = one.get(x, y), q = two.get(x, y);
          const step = [16, 8, 0].reduce((sum, bits) => sum + Math.abs((p.color >> bits & 255) - (q.color >> bits & 255)), 0);
          if (p.alpha !== q.alpha || step > 36) changed++;
        }
        const pair = `${HEAD_OPTIONS[i]} and ${HEAD_OPTIONS[i + j + 1]}, skin ${skin.toString(16)}, hair ${hair.toString(16)}`;
        // The head covers about 700 of the 960 pixels.
        expect(changed, pair).toBeGreaterThan(100);
      }));
    }
  });

  it('leaves nothing on the back of a braided head that reads as a mouth or a chin (#1719)', () => {
    const tie = 0x3f908d;
    for (const draw of [head, littleHead]) {
      const b = draw({ ...seed, head: 'braids', hairTie: tie }, home, 'back');
      const xs: number[] = [];
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.get(x, y).color === tie) xs.push(x);
      expect(xs.length).toBeGreaterThan(2);
      // One tie on the outside braid. A row of beads was teeth, and a tie in the middle was a mouth.
      expect(Math.max(...xs)).toBeLessThan(b.w * .35);
    }
    // The ropes cover the neck: no skin shows between the tie and the ear.
    const bare = (cut: ChibiLook['head']) => {
      const [pale, dark] = [0xf3c9a0, 0x6d4334].map(skin => {
        const look: ChibiLook = { ...seed, skin, head: cut, hairTie: tie };
        return head(look, palette(look, buildKit(0x263f73, 0xe43146, 'v')), 'back');
      });
      let n = 0;
      for (let y = 26; y < 58; y++) for (let x = 10; x < 38; x++) if (pale.get(x, y).color !== dark.get(x, y).color) n++;
      return n;
    };
    expect(bare('bald')).toBeGreaterThan(400); // the count does see skin
    expect(bare('braids')).toBe(0);
  });

  it('keeps the wearer’s cap, band, ear wrap or hair ties when the shirt changes', () => {
    const gear = 0x3f908d;
    const looks: ChibiLook[] = [
      ...(['cap', 'band', 'tape'] as const).map(kind => ({ ...seed, headwear: { kind, color: gear } })),
      { ...seed, head: 'braids', hairTie: gear },
      { ...seed, head: 'ponytail', hairTie: gear },
    ];
    for (const facing of ['front', 'side', 'back'] as const) {
      for (const look of looks) {
        const b = head(look, home, facing);
        let visible = 0;
        for (let y = 0; y < b.h; y++) {
          for (let x = 0; x < b.w; x++) if (b.get(x, y).color === gear) visible++;
        }
        expect(visible).toBeGreaterThan(2);
        expect(distinct([b, head(look, away, facing)])).toBe(1);
      }
    }
  });

  it('changes the nose and cheek tape independently of haircut', () => {
    for (const facing of ['front', 'side'] as const) {
      const variants = [seed, { ...seed, noseTape: true }, { ...seed, cheekTape: true },
        { ...seed, noseTape: true, cheekTape: true }];
      expect(distinct(variants.map(look => head(look, home, facing)))).toBe(variants.length);
    }
  });
});

for (const draw of [head, littleHead]) {
  it('keeps rear jaw contours and facial hair distinct at ' + draw(seed, home).w + ' px', () => {
    const rearLook = { ...seed };
    delete rearLook.headwear;
    delete rearLook.hairTie;
    delete rearLook.facialHair;
    const rear = (look: ChibiLook) => draw(look, home, 'back');
    expect(distinct(PROFILE_JAWS.map(jaw => rear({ ...rearLook, jaw })))).toBe(PROFILE_JAWS.length);
    expect(distinct([
      rear(rearLook),
      rear({ ...rearLook, beard: true }),
      rear({ ...rearLook, facialHair: 'stubble' }),
    ])).toBe(3);
  });

  it('distinguishes the six jaws, three brow styles and four facial hair treatments at ' + draw(seed, home).w + ' px', () => {
    const drawFace = (facing: Facing) => (details: Partial<ChibiLook>) => draw({ ...seed, ...details }, home, facing);
    for (const facing of ['front', 'side'] as const) {
      const face = drawFace(facing);
      expect(distinct(PROFILE_JAWS.map(jaw => face({ jaw })))).toBe(PROFILE_JAWS.length);
      expect(distinct([face({ features: 'fine' }), face({ features: 'strong' }), face({ features: 'soft' })])).toBe(3);
      expect(distinct([face({}), face({ beard: true }), face({ facialHair: 'moustache' }), face({ facialHair: 'stubble' })])).toBe(4);
    }
  });
}
