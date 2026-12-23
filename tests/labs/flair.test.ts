import { describe, expect, it } from 'vitest';
import { buildKit } from '../../src/art/match/kit';
import { groundsHead } from '../../src/art/grounds/playerHead';
import { refereeLook } from '../../src/art/match/bench';
import {
  FLAIR_SHARE, GLASSES, HATS, LOOKBOOK, PAINTS, PIERCINGS, WILD_BEARDS, WILD_EYES, WILD_HAIR, flairEntries, wear, type LookEntry,
} from '../../src/art/prototype/flair';
import { appearanceFor, HEAD_OPTIONS, plainAppearance, type Facing } from '../../src/art/prototype/player';
import { OPENING_CATALOGUE } from '../../src/content/career/playerCatalogue';
import { profileAppearanceKey } from '../../src/data/playerAppearance';
import { drawCarry } from '../../src/labs/art/chibi/carry';
import { head } from '../../src/labs/art/chibi/head';
import type { ChibiLook } from '../../src/labs/art/chibi/identity';
import { ink, palette, type PixelBuffer } from '../../src/labs/art/chibi/ink';
import { reduce } from '../../src/labs/art/chibi/scale';

const kit = buildKit(0x263f73, 0xe43146, 'v');
const views = ['front', 'side', 'back'] as const;
const plain: ChibiLook = {
  skin: 0xf3c9a0, hair: 0x473022, head: 'short', beard: false, jaw: 'round', features: 'soft', restingMouth: 'smile',
  build: 'athletic', tape: false, boots: 0xf3eee0, stature: 0,
};
const dark: ChibiLook = { ...plain, skin: 0x6d4334, hair: 0x211b20 };
const draw = (look: ChibiLook, facing: Facing = 'front', sway = 0) => head(look, palette(look, kit), facing, sway);

function changed(one: PixelBuffer, two: PixelBuffer) {
  let n = 0;
  for (let i = 0; i < one.data.length; i += 4) {
    const step = [0, 1, 2].reduce((sum, k) => sum + Math.abs(one.data[i + k]! - two.data[i + k]!), 0);
    if (one.data[i + 3] !== two.data[i + 3] || step > 36) n++;
  }
  return n;
}

/** Every drawing ends in the dark outline. Any other colour on the border was cut off. */
function cutOff(b: PixelBuffer) {
  const lost: string[] = [];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (x && y && x < b.w - 1 && y < b.h - 1) continue;
    const p = b.get(x, y);
    if (p.alpha && p.color !== ink) lost.push(`${x},${y} ${p.color.toString(16)}`);
  }
  return lost;
}

describe('hats, glasses, piercings and paint', () => {
  it('names every option once', () => {
    expect(new Set(LOOKBOOK.map(e => e.id)).size).toBe(LOOKBOOK.length);
    const flairs = LOOKBOOK.map(e => e.flair);
    expect(new Set(flairs.map(f => f.hat).filter(Boolean))).toEqual(new Set(HATS));
    expect(new Set(flairs.map(f => f.glasses).filter(Boolean))).toEqual(new Set(GLASSES));
    expect(new Set(flairs.flatMap(f => f.piercings ?? []))).toEqual(new Set(PIERCINGS));
    expect(new Set(flairs.map(f => f.paint).filter(Boolean))).toEqual(new Set(PAINTS));
    expect(new Set(flairs.map(f => f.hair).filter(Boolean))).toEqual(new Set(WILD_HAIR));
    expect(new Set(flairs.map(f => f.whiskers).filter(Boolean))).toEqual(new Set(WILD_BEARDS));
    expect(new Set(flairs.map(f => f.eyes).filter(Boolean))).toEqual(new Set(WILD_EYES));
  });

  it('dresses about eight career players in ten, and changes nothing else about them', () => {
    const cast = OPENING_CATALOGUE.map(p => {
      const key = profileAppearanceKey(p.id);
      return { key, now: appearanceFor(key, p.position), plain: plainAppearance(key, p.position) };
    });
    const dressed = cast.filter(({ now, plain }) => now.flair || now.hair !== plain.hair);
    expect(dressed.length / cast.length).toBeGreaterThan(.72);
    expect(dressed.length / cast.length).toBeLessThan(.88);
    // Hats stay on in matches, so they stay a minority.
    const hats = cast.filter(({ now }) => now.flair?.hat).length;
    expect(hats / cast.length).toBeGreaterThan(.05);
    expect(hats / cast.length).toBeLessThan(.2);
    for (const { now, plain } of cast) {
      for (const field of ['skin', 'head', 'build', 'stature', 'tape', 'boots', 'jaw', 'features', 'headwear', 'restingMouth'] as const) {
        expect(now[field]).toEqual(plain[field]);
      }
    }
  });

  it('gives every look to somebody', () => {
    const worn = new Set(Array.from({ length: 3000 }, (_, i) => `v1-player-${i}`)
      .flatMap(key => flairEntries(key, plainAppearance(key), FLAIR_SHARE).map(e => e.id)));
    expect(LOOKBOOK.map(e => e.id).filter(id => !worn.has(id))).toEqual([]);
  });

  it('leaves Mick Barrow and the referee as they were', () => {
    const mick = profileAppearanceKey('v1-captain-mick-barrow');
    expect(appearanceFor(mick, 'prop')).toEqual(plainAppearance(mick, 'prop'));
    expect(refereeLook()).not.toHaveProperty('flair');
  });

  it('shows on the small heads around the grounds', () => {
    for (const look of [plain, dark]) {
      const both = (l: ChibiLook) => [groundsHead(l, true, false), groundsHead(l, false, false)] as const;
      const [front, back] = both(look);
      for (const one of LOOKBOOK) {
        const [f, b] = both(wear(look, [one]));
        expect(changed(front, f) + changed(back, b), `${one.name}, skin ${look.skin.toString(16)}`).toBeGreaterThan(0);
      }
    }
  });

  it('shows at match size from the front, on light and dark skin', () => {
    for (const look of [plain, dark]) {
      const before = reduce(draw(look), 2);
      for (const one of LOOKBOOK) {
        expect(changed(before, reduce(draw(wear(look, [one])), 2)), `${one.name}, skin ${look.skin.toString(16)}`).toBeGreaterThan(3);
      }
    }
  });

  it('fits every hat over every haircut, with the hair swinging both ways', () => {
    for (const style of HEAD_OPTIONS) for (const facing of views) for (const sway of [-3, 0, 3]) {
      const look: ChibiLook = { ...plain, head: style, ...(style === 'headgear' ? { headwear: { kind: 'cap', color: 0x953f52 } } : {}) };
      // The original braids already touch the left edge. A hat does not have to fix that.
      const already = new Set(cutOff(draw(look, facing, sway)).map(at => at.split(' ')[0]));
      for (const one of LOOKBOOK.filter(e => e.group === 'Hats')) {
        const lost = cutOff(draw(wear(look, [one]), facing, sway)).filter(at => !already.has(at.split(' ')[0]));
        expect(lost, `${one.name} on ${style}, ${facing}, ${sway}`).toEqual([]);
      }
    }
  });

  it('keeps every look inside the head and the match frame', () => {
    for (const one of LOOKBOOK) for (const facing of views) {
      expect(cutOff(draw(wear(plain, [one]), facing)), `${one.name}, ${facing}`).toEqual([]);
      const tall = wear<ChibiLook>({ ...plain, build: 'stocky', stature: 2 }, [one]);
      expect(cutOff(drawCarry(tall, { kit, resolution: 88, facing }).pixels), `${one.name}, ${facing}, tallest player`).toEqual([]);
    }
  });

  it('keeps paint off a black beard on dark skin', () => {
    const bearded: ChibiLook = { ...dark, beard: true };
    const before = draw(bearded);
    const { hair } = palette(bearded, kit);
    for (const one of LOOKBOOK.filter(e => ['tiger', 'skull', 'halves'].includes(e.id))) {
      const after = draw(wear(bearded, [one]));
      let lost = 0;
      for (let y = 54; y < 62; y++) for (let x = 15; x < 55; x++) {
        const was = before.get(x, y);
        if (was.alpha && hair.includes(was.color) && after.get(x, y).color !== was.color) lost++;
      }
      // The skull draws a few teeth lines over it.
      expect(lost, one.name).toBeLessThan(12);
    }
  });

  it('puts several looks on one player, with piercings adding up', () => {
    const pick = (id: string) => LOOKBOOK.find(e => e.id === id) as LookEntry;
    const look = wear(plain, ['beanie', 'cone', 'servo', 'hoop', 'septum', 'pink'].map(pick));
    expect(look.flair).toEqual({ hat: 'cone', glasses: 'servo', piercings: ['hoop', 'septum'] });
    expect(look.hair).toBe(0xe85a9b);
    expect(plain).not.toHaveProperty('flair');
  });

  it('samples the same players every time, and only adds players as the share grows', () => {
    const wearing = (share: number) => OPENING_CATALOGUE.filter(p => {
      const key = profileAppearanceKey(p.id);
      return flairEntries(key, plainAppearance(key, p.position), share).length > 0;
    }).map(p => p.id);
    const [none, few, heaps] = [wearing(0), wearing(.3), wearing(.8)];
    expect(none).toEqual([]);
    expect(few).toEqual(wearing(.3));
    expect(heaps).toEqual(expect.arrayContaining(few));
    expect(few.length / OPENING_CATALOGUE.length).toBeGreaterThan(.2);
    expect(few.length / OPENING_CATALOGUE.length).toBeLessThan(.4);
  });
});
