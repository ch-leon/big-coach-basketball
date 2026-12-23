import { describe, expect, it } from 'vitest';
import { buildKit } from '../../src/art/match/kit';
import { personAtlas, personHead, personKey, personLook, type PersonLook } from '../../src/art/grounds/people';
import { CAP_PANELS, CUTS, cutOf, EYES, MARKS, NOSES, type Cut } from '../../src/art/prototype/details';
import { appearanceFor, type Facing, type Head } from '../../src/art/prototype/player';
import { CAPTAIN_ID, OPENING_CATALOGUE } from '../../src/content/career/playerCatalogue';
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
const draw = (look: ChibiLook, facing: Facing = 'front', sway = 0) => head(look, palette(look, kit), facing, sway);
const atMatchSize = (look: ChibiLook, facing: Facing) => reduce(draw(look, facing), 2);
const haircuts = Object.entries(CUTS).flatMap(([style, cuts]) =>
  [undefined, ...cuts].map(cut => ({ head: style as Head, ...(cut ? { cut: cut as Cut } : {}) })));
const name = (look: { head: Head; cut?: Cut }) => look.cut ?? look.head;

/** Pixels a viewer could tell apart. */
function changed(one: PixelBuffer, two: PixelBuffer) {
  let n = 0;
  for (let i = 0; i < one.data.length; i += 4) {
    const step = [0, 1, 2].reduce((sum, k) => sum + Math.abs(one.data[i + k]! - two.data[i + k]!), 0);
    if (one.data[i + 3] !== two.data[i + 3] || step > 36) n++;
  }
  return n;
}

/** The original braids, which Mick wears, have always brushed the left edge. They stay as they are. */
const fitted = haircuts.filter(look => name(look) !== 'braids');

/** Every drawing ends in the dark outline. Any other colour on the border was cut off. */
function cutOff(b: PixelBuffer) {
  const lost: string[] = [];
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (x && y && x < b.w - 1 && y < b.h - 1) continue;
    const p = b.get(x, y);
    if (p.alpha && p.color !== ink) lost.push(`${x},${y}`);
  }
  return lost;
}

describe('face, hair and headwear details (#1616)', () => {
  it('tells every cut apart at match size from the front, side and back, on light and dark skin', () => {
    for (const [skin, hair] of [[0xf3c9a0, 0xdcca9a], [0xe5b283, 0x473022], [0x6d4334, 0x211b20]] as const) {
      for (const facing of views) {
        const drawn = haircuts.map(cut => atMatchSize({ ...plain, ...cut, skin, hair }, facing));
        drawn.forEach((one, i) => drawn.slice(i + 1).forEach((two, j) => {
          const pair = `${name(haircuts[i]!)} and ${name(haircuts[i + j + 1]!)}, ${facing}, skin ${skin.toString(16)}`;
          expect(changed(one, two), pair).toBeGreaterThan(40);
        }));
      }
    }
  });

  it('carries clippered hair below a band, so the back of the head is not a blank face', () => {
    for (const [skin, hair] of [[0xe5b283, 0x211b20], [0x6d4334, 0x211b20]] as const) {
      for (const cut of haircuts.filter(look => look.cut)) {
        const look: ChibiLook = { ...plain, ...cut, skin, hair, headwear: { kind: 'band', color: 0x2b2f3a } };
        const c = palette(look, kit), b = draw(look, 'back');
        const apart = (one: number, two: number) =>
          [16, 8, 0].reduce((sum, k) => sum + Math.abs((one >> k & 255) - (two >> k & 255)), 0);
        // A faint tint still looks bare. Count anything nearer to skin than a third of the way to the hair.
        const faint = apart(c.skin[2], c.hair[1]) / 3;
        let shown = 0;
        for (let y = 33; y < 42; y++) for (let x = 14; x < 40; x++) if (apart(b.get(x, y).color, c.skin[2]) < faint) shown++;
        // Shaved lines and partings show some skin.
        expect(shown / (9 * 26), `${name(cut)}, skin ${skin.toString(16)}`).toBeLessThan(.3);
      }
    }
  });

  it('fits every cut and headwear combination inside the head, with hair swinging both ways', () => {
    const wear = [undefined, { kind: 'band', color: 0xb35244 }, { kind: 'tape', color: 0xebdfc9 }] as const;
    for (const facing of views) for (const sway of [-3, 0, 3]) {
      for (const cut of fitted) for (const headwear of wear) {
        const look: ChibiLook = { ...plain, ...cut, beard: true, mark: 'ear', nose: 'long', ...(headwear ? { headwear } : {}) };
        expect(cutOff(draw(look, facing, sway)), `${name(cut)} ${headwear?.kind ?? 'bare'} ${facing} ${sway}`).toEqual([]);
      }
      for (const capPanel of CAP_PANELS) for (const capHair of [undefined, 'mullet', 'braids'] as const) {
        const look: ChibiLook = { ...plain, head: 'headgear', headwear: { kind: 'cap', color: 0x953f52 }, capPanel,
          capAccent: 0xe2b44a, ...(capHair ? { capHair } : {}) };
        expect(cutOff(draw(look, facing, sway)), `cap ${capPanel} ${capHair ?? 'tucked'} ${facing} ${sway}`).toEqual([]);
      }
    }
  });

  it('keeps the tallest and widest players inside the match frame', () => {
    for (const cut of haircuts) for (const build of ['lean', 'stocky'] as const) for (const facing of views) {
      const { pixels } = drawCarry({ ...plain, ...cut, build, stature: 2 }, { kit, resolution: 88, facing });
      expect(cutOff(pixels), `${name(cut)} ${build} ${facing}`).toEqual([]);
    }
  });

  it('changes the face for each pair of eyes, nose, mark and beard', () => {
    const faces: Partial<ChibiLook>[] = [
      ...EYES.slice(1).map(eyes => ({ eyes })), ...NOSES.slice(1).map(nose => ({ nose })), ...MARKS.map(mark => ({ mark })),
      { iris: [0x2f6790, 0x86c8e6] }, { beard: true }, { beard: true, whiskers: 'goatee' }, { beard: true, whiskers: 'chops' },
      { facialHair: 'moustache' }, { facialHair: 'moustache', whiskers: 'handlebar' },
    ];
    for (const facing of ['front', 'side'] as const) {
      const seen = [{}, ...faces].map(face => Buffer.from(draw({ ...plain, ...face }, facing).data).toString('base64'));
      expect(new Set(seen).size, facing).toBe(faces.length + 1);
    }
  });

  it('leaves at least a hundred clear pixels between any two squad mates’ faces, with names hidden', () => {
    const looks = OPENING_CATALOGUE.map(p => appearanceFor(profileAppearanceKey(p.id), p.position));
    const faces = looks.map(look => atMatchSize(look, 'front'));
    for (let squad = 0; squad + 17 <= faces.length; squad += 17) {
      for (let i = squad; i < squad + 17; i++) for (let j = i + 1; j < squad + 17; j++) {
        expect(changed(faces[i]!, faces[j]!), `${OPENING_CATALOGUE[i]!.name} and ${OPENING_CATALOGUE[j]!.name}`).toBeGreaterThan(100);
      }
    }
  });

  it('gives every option to someone in the opening catalogue', () => {
    const looks = OPENING_CATALOGUE.map(p => appearanceFor(profileAppearanceKey(p.id), p.position));
    expect(new Set(looks.map(look => look.cut).filter(Boolean))).toEqual(new Set(Object.values(CUTS).flat()));
    expect(new Set(looks.map(look => look.eyes).filter(Boolean))).toEqual(new Set(EYES));
    expect(new Set(looks.map(look => look.nose).filter(Boolean))).toEqual(new Set(NOSES));
    expect(new Set(looks.map(look => look.mark).filter(Boolean))).toEqual(new Set(MARKS));
    expect(new Set(looks.map(look => look.capPanel).filter(Boolean))).toEqual(new Set(CAP_PANELS));
  });

  it('keeps Mick Barrow’s title-screen face', () => {
    const mick = appearanceFor(profileAppearanceKey(CAPTAIN_ID), 'prop');
    for (const detail of ['cut', 'eyes', 'iris', 'nose', 'mark', 'whiskers', 'capHair'] as const) expect(mick[detail]).toBeUndefined();
  });

  it('drops the cut when the haircut changes, and never touches the four reference players', () => {
    expect(cutOf({ head: 'curls', cut: 'afro' })).toBe('afro');
    expect(cutOf({ head: 'short', cut: 'afro' })).toBeUndefined();
    expect(draw({ ...plain, cut: 'afro' }).data).toEqual(draw(plain).data);
    for (const facing of views) {
      const reference: ChibiLook = { ...plain, head: 'curls', reference: true };
      expect(draw({ ...reference, cut: 'afro', eyes: 'heavy', nose: 'bent', mark: 'ear' }, facing).data).toEqual(draw(reference, facing).data);
    }
  });

  it('carries each cut around the grounds in its own atlas', () => {
    const base = personLook('player', 'grounds', kit);
    const { headwear: _, cut: __, facialHair: ___, whiskers: ____, capHair: _____, ...bare } = base.player!;
    const people = haircuts.map(cut => ({ ...base, player: { ...bare, beard: false, ...cut } }));
    expect(new Set(people.map(personKey)).size).toBe(haircuts.length);
    expect(new Set(people.map(p => Buffer.from(personAtlas(p).data).toString('base64'))).size).toBe(haircuts.length);
  });

  describe('the grounds heads after the club grounds took the match head', () => {
    const head = (key: string, front: boolean, edit: (p: NonNullable<PersonLook['player']>) => void = () => {}) => {
      const look = personLook('player', key, kit);
      // These check the haircut itself. Hats and earrings over it are checked in flair.test.ts.
      delete look.player!.flair;
      edit(look.player!);
      return personHead(look, front, false);
    };
    const colours = (b: PixelBuffer) => {
      const set = new Set<number>();
      for (let i = 0; i < b.data.length; i += 4) if (b.data[i + 3]) set.add((b.data[i]! << 16) | (b.data[i + 1]! << 8) | b.data[i + 2]!);
      return set;
    };

    it.each([
      ['a headband', 'profile-art-v1:v1-local-017'],
      ['ear tape', 'profile-art-v1:v1-local-019'],
    ])('keeps %s on show when the player also has a finer cut', (_name, key) => {
      const gear = appearanceFor(key).headwear!;
      expect(cutOf(appearanceFor(key))).toBeDefined();
      for (const front of [true, false]) {
        const withCut = head(key, front);
        const withoutCut = head(key, front, p => { delete p.cut; });
        // The band or tape is drawn over the cut, so its colour shows either way.
        expect(colours(withCut).has(gear.color)).toBe(true);
        let gearPixels = 0, kept = 0;
        for (let y = 0; y < withCut.h; y++) for (let x = 0; x < withCut.w; x++) {
          if (withoutCut.get(x, y).color !== gear.color || !withoutCut.get(x, y).alpha) continue;
          gearPixels++;
          if (withCut.get(x, y).color === gear.color) kept++;
        }
        expect(gearPixels).toBeGreaterThan(4);
        expect(kept).toBe(gearPixels);
      }
    });

    it('drops the ponytail tail and its tie for a topknot, as the match does', () => {
      const key = 'profile-art-v1:v1-local-001';
      expect(cutOf(appearanceFor(key))).toBe('topknot');
      const tie = appearanceFor(key).hairTie!;
      for (const front of [true, false]) {
        const knot = head(key, front);
        for (let y = 6; y <= 13; y++) for (const x of [0, 1]) expect(knot.get(x, y).alpha, `${front} ${x},${y}`).toBe(0);
        expect(colours(knot).has(tie)).toBe(false);
        // The same player without the cut still wears the ponytail.
        expect(colours(head(key, front, p => { delete p.cut; })).has(tie)).toBe(true);
      }
    });

    it('shapes a goatee, chops and a handlebar on the face of the small head', () => {
      const goatee = 'profile-art-v1:v1-local-004', chops = 'profile-art-v1:v1-local-032', bar = 'grounds-4';
      const full = head(goatee, true, p => { delete p.whiskers; });
      const goat = head(goatee, true);
      const skin = (b: PixelBuffer, x: number, y: number) => b.get(x, y).color;
      // The goatee loses the beard on the cheeks but keeps the chin, and leaves the jaw outline alone.
      expect(skin(goat, 5, 12)).not.toBe(skin(full, 5, 12));
      expect(skin(goat, 13, 12)).not.toBe(skin(full, 13, 12));
      expect(skin(goat, 9, 14)).toBe(skin(full, 9, 14));
      expect(skin(goat, 3, 12)).toBe(skin(full, 3, 12));

      const fullChops = head(chops, true, p => { delete p.whiskers; });
      const side = head(chops, true);
      // Chops keep the sideburns and lose the chin.
      expect(skin(side, 5, 12)).toBe(skin(fullChops, 5, 12));
      expect(skin(side, 9, 14)).not.toBe(skin(fullChops, 9, 14));
      expect(skin(side, 6, 13)).not.toBe(skin(fullChops, 6, 13));

      const plain = head(bar, true, p => { delete p.whiskers; });
      const handle = head(bar, true);
      let diff: [number, number][] = [];
      for (let y = 0; y < plain.h; y++) for (let x = 0; x < plain.w; x++) {
        if (plain.get(x, y).color !== handle.get(x, y).color) diff.push([x, y]);
      }
      expect(diff).toEqual([[6, 12], [14, 12]]);
    });

    it('draws each cut in place of its haircut, so none of the old crown shows through', () => {
      const mask = (b: PixelBuffer, y0: number, y1: number) => {
        const rows: string[] = [];
        for (let y = y0; y <= y1; y++) {
          let l = '';
          for (let x = 0; x < b.w; x++) l += b.get(x, y).alpha ? '#' : '.';
          rows.push(l);
        }
        return rows;
      };
      const found = new Map<Cut, string>();
      for (let i = 0; i < 3000 && found.size < 13; i++) {
        const key = 'profile-art-v1:v1-local-' + String(i).padStart(3, '0');
        const a = appearanceFor(key);
        const cut = cutOf(a);
        if (cut && !a.headwear && !found.has(cut)) found.set(cut, key);
      }
      expect(found.size).toBe(13);
      for (const [cut, key] of found) {
        // The crown is the same shape from behind as in front, so the back shows the cut too.
        expect(mask(head(key, false), 0, 5), cut + ' back crown').toEqual(mask(head(key, true), 0, 5));
        for (const front of [true, false]) {
          const withCut = head(key, front);
          const base = head(key, front, p => { delete p.cut; });
          // Where the cut is narrower than the haircut, the haircut's edge is gone.
          const narrower: Partial<Record<Cut, [number, number][]>> = {
            topknot: [[2, 4], [3, 4]],
            cornrows: [[0, 4], [0, 8]],
            curlFade: [[1, 5], [3, 3]],
            frohawk: [[2, 13], [3, 13]],
            perm: [[0, 12], [1, 13]],
          };
          for (const [y, x] of narrower[cut] ?? []) {
            expect(base.get(x, y).alpha, cut + ' base ' + x + ',' + y).toBeGreaterThan(0);
            expect(withCut.get(x, y).alpha, cut + ' ' + front + ' ' + x + ',' + y).toBe(0);
          }
          expect(mask(withCut, 0, 5).some(r => r.includes('#')), cut).toBe(true);
        }
        // From behind, bare and clippered scalp stays skin, as it is in front, instead of turning to hair.
        if (['horseshoe', 'topknot', 'curlFade', 'frohawk', 'crop'].includes(cut)) {
          const f = head(key, true), b = head(key, false);
          for (let y = 1; y <= 5; y++) for (let x = 0; x < f.w; x++) {
            if (!f.get(x, y).alpha) continue;
            expect(b.get(x, y).color, cut + ' back scalp ' + x + ',' + y).toBe(f.get(x, y).color);
          }
        }
        if (cut === 'horseshoe') {
          const b = head(key, false), f = head(key, true);
          for (let x = 5; x <= 10; x++) expect(b.get(x, 3).color, 'horseshoe bald top').toBe(f.get(x, 3).color);
        }
      }
    });

    it('leaves the nape bare from behind for clippered cuts, even at the jaw side, when the player has no beard or stubble', () => {
      const clippered = ['crop', 'bleach', 'topknot', 'curlFade', 'frohawk', 'horseshoe'];
      const mask = (b: PixelBuffer, y: number) => {
        let l = '';
        for (let x = 0; x < b.w; x++) l += b.get(x, y).alpha ? '#' : '.';
        return l;
      };
      let checked = 0;
      const cuts = new Set<string>();
      for (let i = 0; i < 3000; i++) {
        const key = 'profile-art-v1:v1-local-' + String(i).padStart(3, '0');
        const a = appearanceFor(key);
        const cut = cutOf(a);
        if (!cut || !clippered.includes(cut) || a.headwear || a.beard || a.facialHair === 'stubble') continue;
        // A clippered neckline leaves the whole nape bare, cols 11-13 included, instead of keeping old nape pixels.
        expect(mask(head(key, false), 13), key + ' ' + cut + ' nape').toBe('................');
        cuts.add(cut);
        checked++;
      }
      expect(cuts.size).toBe(6);
      expect(checked).toBeGreaterThan(10);
    });

    it('keeps the beard and stubble that show past the jaw from behind when the player has a finer cut', () => {
      let checked = 0;
      for (let i = 0; i < 3000; i++) {
        const key = 'profile-art-v1:v1-local-' + String(i).padStart(3, '0');
        const a = appearanceFor(key);
        if (!cutOf(a) || a.headwear || !(a.beard || a.facialHair === 'stubble')) continue;
        const withCut = head(key, false);
        // The same player without the cut, on the short base the grounds uses for topknot, cornrows and perm,
        // so the ponytail, braid and mullet tail never stand in for the beard.
        const base = head(key, false, p => { delete p.cut; if (['ponytail', 'braids', 'mullet'].includes(p.head) && cutOf(a) !== 'locs') p.head = 'short'; });
        const cells: readonly (readonly [number, number])[] = a.beard
          ? [[11, 12], [12, 12], [13, 12], [11, 13], [12, 13]]
          : [[12, 12], [11, 13]];
        for (const [x, y] of cells) {
          if (!base.get(x, y).alpha) continue;
          // Only where the cut itself leaves the cell empty.
          if (withCut.get(x, y).alpha && withCut.get(x, y).color !== base.get(x, y).color) continue;
          expect(withCut.get(x, y).alpha, key + ' ' + x + ',' + y).toBeGreaterThan(0);
          expect(withCut.get(x, y).color, key + ' ' + x + ',' + y).toBe(base.get(x, y).color);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(10);
    });

    it('drops the braid and its tie for cornrows, and the mullet tail for a perm, as the match does', () => {
      for (const cut of ['cornrows', 'perm'] as const) {
        let key = '';
        for (let i = 0; i < 3000 && !key; i++) {
          const k = 'profile-art-v1:v1-local-' + String(i).padStart(3, '0');
          const a = appearanceFor(k);
          if (cutOf(a) === cut && !a.headwear) key = k;
        }
        expect(key, cut).not.toBe('');
        const front = head(key, true);
        const short = head(key, true, p => { delete p.cut; p.head = 'short'; });
        for (let y = 8; y <= 11; y++) for (const x of [1, 2, 3]) {
          expect(front.get(x, y).alpha, cut + ' ' + x + ',' + y).toBe(short.get(x, y).alpha);
          if (short.get(x, y).alpha) expect(front.get(x, y).color, cut + ' ' + x + ',' + y).toBe(short.get(x, y).color);
        }
        if (cut === 'cornrows') {
          const tie = appearanceFor(key).hairTie;
          if (tie !== undefined) expect(colours(front).has(tie) && !colours(short).has(tie)).toBe(false);
        }
      }
    });
  });
});
