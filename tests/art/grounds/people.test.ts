import { mix } from '../../../src/art/pixel';
import { describe, it, expect } from 'vitest';
import { personAtlas, personFrameX, personKey, personLook, lifePropTextures, PERSON_FRAMES, PERSON_FRAMES_PER_DIR } from '../../../src/art/grounds/people';
import { CHAR_DIRS, CHAR_W, CHAR_H, CHAR_FOOT_Y, managerHead, type CharDir } from '../../../src/art/grounds/manager';
import { buildKit, kitFromColors } from '../../../src/art/match/kit';
import { LOOKS, lookForPlayer } from '../../../src/art/match/players';
import { appearanceFor } from '../../../src/art/prototype/player';
import { PixelBuffer } from '../../../src/art/pixel';
import { facesCamera, figureFrame, idleFigureFrame, type FigureFrame } from '../../../src/art/grounds/figure';
import { complexion } from '../../../src/labs/art/chibi/ink';
import { groundsHead } from '../../../src/art/grounds/playerHead';

const kit = kitFromColors(['#d81e2c', '#f4f1e8'], 'player');

function colours(buf: { data: Uint8ClampedArray }): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < buf.data.length; i += 4) {
    if (buf.data[i + 3]! > 0) out.add((buf.data[i]! << 16) | (buf.data[i + 1]! << 8) | buf.data[i + 2]!);
  }
  return out;
}

function rows(atlas: PixelBuffer, dir: CharDir, frame: FigureFrame, from: number, to: number): PixelBuffer {
  const out = new PixelBuffer(CHAR_W, to - from);
  for (let y = from; y < to; y++) {
    const start = (y * atlas.w + personFrameX(dir, frame)) * 4;
    out.data.set(atlas.data.subarray(start, start + CHAR_W * 4), (y - from) * CHAR_W * 4);
  }
  return out;
}

describe('people art', () => {
  it('matches the separately rendered RGBA cell for every pose and direction', () => {
    const playerLooks = (['plain', 'v', 'hoops', 'stripes', 'sleeves'] as const).flatMap(pattern =>
      ['profile-art-v1:v1-local-022', 'profile-art-v1:v1-local-170'].map(id =>
        personLook('player', id, buildKit(0x19304d, 0xef3146, pattern))));
    const fan = personLook('fan', 'queue-0', kit);
    const looks = [
      ...playerLooks,
      personLook('coach', 'coach', kit),
      personLook('physio', 'physio', kit),
      personLook('groundskeeper', 'groundskeeper', kit),
      { ...fan, supporter: 'cap' as const },
      { ...fan, supporter: 'scarf' as const },
    ];
    for (const look of looks) {
      const atlas = personAtlas(look);
      for (const dir of CHAR_DIRS) {
        const front = facesCamera(dir);
        for (const frame of PERSON_FRAMES) {
          const blink = frame === 'blink';
          const cap = look.role === 'groundskeeper' ? 0x696b38
            : look.supporter === 'cap' ? mix(look.trim, 0x344451, 0.3) : undefined;
          const { skin, hair } = look;
          const head = look.role === 'coach' ? managerHead(front, blink, skin) : groundsHead({
            skin, hair,
            ...(look.player ?? { head: look.role === 'physio' ? 'ponytail' as const : 'short' as const, beard: false }),
          }, front, blink, cap === undefined ? undefined : { color: cap });
          const expected = figureFrame(look, dir, frame, head);
          expect(rows(atlas, dir, frame, 0, CHAR_H).data, `${personKey(look)} ${dir} ${frame}`).toEqual(expected.data);
        }
      }
    }
  });

  it.each(['pl-07', 'Legacy Rival'])('uses the shared appearance and kit for legacy key %s', key => {
    const look = personLook('player', key, kit);
    const m = appearanceFor(key);
    expect(look.skin).toBe(m.skin);
    expect(look.hair).toBe(m.hair);
    expect(look.player?.head).toBe(m.head);
    expect(look.shirt).toBe(kit.jersey);
    expect(look.trim).toBe(kit.trim);
    const used = colours(personAtlas(look));
    expect(used.has(kit.jersey)).toBe(true);
    expect(used.has(m.skin)).toBe(true);
    expect(used.has(m.boots)).toBe(true);
    expect(personKey(look)).not.toBe(personKey({ ...look, player: { ...look.player!, boots: 0x112233 } }));
    expect(used.has(0xf4c430)).toBe(false); // manager gold fully swapped out
  });

  it('distinguishes Ollie Whakarua’s mullet and Tama Yeomans’ headband in every walk direction', () => {
    expect(lookForPlayer('opening:uqjuql:v1-local-022')).toBe(lookForPlayer('opening:uqjuql:v1-local-170'));
    const mullet = personLook('player', 'profile-art-v1:v1-local-022', kit);
    const band = personLook('player', 'profile-art-v1:v1-local-170', kit);
    expect(mullet.player?.head).toBe('mullet');
    expect(band.player?.headwear?.kind).toBe('band');
    expect(personKey(mullet)).not.toBe(personKey(band));
    expect(personKey(mullet)).not.toBe(personKey({ ...mullet, player: band.player! }));
    expect(personKey(band)).not.toBe(personKey({ ...band, player: { ...band.player!, headwear: { kind: 'band', color: 0x112233 } } }));
    const mulletAtlas = personAtlas(mullet);
    const bandAtlas = personAtlas(band);
    for (const dir of CHAR_DIRS) {
      for (const frame of [null, 0, 1, 2, 3]) {
        const a = rows(mulletAtlas, dir, frame, 0, 16);
        const b = rows(bandAtlas, dir, frame, 0, 16);
        const silhouette = (pixels: PixelBuffer) => pixels.data.filter((_, i) => i % 4 === 3);
        expect(silhouette(a)).not.toEqual(silhouette(b));
        expect(complexion({ ...mullet, head: 'mullet' }).hair.some(c => colours(a).has(c))).toBe(true);
        expect(colours(b)).toContain(band.player?.headwear?.color);
        expect(colours(a)).toContain(mullet.skin);
        expect(colours(b)).toContain(band.skin);
      }
    }
  });

  it('redresses the kit in every direction without changing the profile head', () => {
    const key = 'profile-art-v1:v1-local-170';
    const home = personLook('player', key, buildKit(0xd81e2c, 0xf4f1e8, 'plain'));
    const hoops = personLook('player', key, buildKit(0xd81e2c, 0xf4f1e8, 'hoops'));
    const away = personLook('player', key, buildKit(0x19304d, 0xef3146, 'hoops'));
    expect(new Set([home, hoops, away].map(personKey)).size).toBe(3);
    expect(personKey({ ...home, shirtShade: 0x112233 })).not.toBe(personKey(home));
    expect(personKey({ ...home, legsShade: 0x112233 })).not.toBe(personKey(home));
    const [a, b, c] = [home, hoops, away].map(personAtlas) as [PixelBuffer, PixelBuffer, PixelBuffer];
    for (const dir of CHAR_DIRS) {
      expect(rows(a, dir, null, 0, 16).data).toEqual(rows(c, dir, null, 0, 16).data);
      expect(rows(a, dir, null, 18, 21).data).not.toEqual(rows(b, dir, null, 18, 21).data);
      expect(colours(rows(c, dir, null, 18, 21))).toContain(away.trim);
    }
  });

  it('is deterministic and shares one atlas per look', () => {
    const a = personLook('player', 'pl-01', kit);
    expect(personAtlas(a).data).toEqual(personAtlas(personLook('player', 'pl-01', kit)).data);
    expect(personKey(a)).toBe(personKey(personLook('player', 'pl-01', kit)));
    expect(personKey(a)).not.toBe(personKey(personLook('coach', 'coach', kit)));
  });

  it.each([
    ['coach', 0xe1d2ac],
    ['physio', 0xe8ded0],
    ['groundskeeper', 0xd2ab61],
  ] as const)('keeps the %s prop in view while walking, standing or working', (role, prop) => {
    const atlas = personAtlas(personLook(role, role, kit));
    for (const dir of CHAR_DIRS) {
      for (const frame of PERSON_FRAMES) {
        expect(colours(rows(atlas, dir, frame, 12, CHAR_FOOT_Y))).toContain(prop);
      }
      expect(rows(atlas, dir, 'work', 12, CHAR_FOOT_Y).data).not.toEqual(rows(atlas, dir, null, 12, CHAR_FOOT_Y).data);
    }
  });

  it.each(['player', 'coach', 'physio', 'groundskeeper', 'fan'] as const)(
    'keeps %s frames in a bounded atlas with a planted shoe',
    role => {
      const atlas = personAtlas(personLook(role, role, kit));
      expect(atlas.w).toBe(CHAR_W * CHAR_DIRS.length * PERSON_FRAMES_PER_DIR);
      expect(atlas.h).toBe(CHAR_H);
      for (const dir of CHAR_DIRS) {
        for (const f of PERSON_FRAMES) {
          const contact = rows(atlas, dir, f, CHAR_FOOT_Y, CHAR_FOOT_Y + 1);
          expect(contact.data.filter((v, i) => i % 4 === 3 && v === 255).length).toBeGreaterThanOrEqual(4);
          const belowShoe = rows(atlas, dir, f, CHAR_FOOT_Y + 1, CHAR_H);
          expect(belowShoe.data.filter((v, i) => i % 4 === 3 && v === 255).length).toBe(0);
        }
      }
    },
  );

  it('bounds supporter looks and shows both clothing variants', () => {
    const fans = Array.from({ length: 120 }, (_, i) => personLook('fan', `queue-${i}`, kit));
    expect(new Set(fans.map(fan => fan.supporter))).toEqual(new Set(['cap', 'scarf']));
    expect(new Set(fans.map(personKey)).size).toBeLessThanOrEqual(LOOKS.length);
  });

  it('holds the standing pose under reduced motion', () => {
    expect(idleFigureFrame(0, false, false)).toBeNull();
    expect(idleFigureFrame(3100, false, false)).toBe('blink');
    expect(idleFigureFrame(1250, true, false)).toBe('work');
    expect(idleFigureFrame(3100, false, true)).toBeNull();
    expect(idleFigureFrame(1250, true, true)).toBeNull();
  });

  it('draws props and emotes', () => {
    for (const { buf } of lifePropTextures()) expect(colours(buf).size).toBeGreaterThan(1);
  });
});
