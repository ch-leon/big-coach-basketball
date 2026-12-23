import { describe, expect, it } from 'vitest';
import { buildKit, setKitDesign } from '../../../src/art/match/kit';
import { appearanceFor } from '../../../src/art/prototype/player';
import type { PlayerPicture } from '../../../src/match/view/playerPicture';
import { drawFrame, frameKey, matchCast, uniform } from '../../../src/labs/art/trial/frame';
import type { ChibiLook } from '../../../src/labs/art/chibi/identity';
import type { PitchPicture } from '../../../src/labs/art/trial/pose';
import type { TeamSheet } from '../../../src/sim/events';

const kit = buildKit(0x165b91, 0xf2c230, 'hoops');
const look: ChibiLook = { ...appearanceFor('trial-halfback', 'halfback'), number: 7 };
const person = uniform('home', 'trial-halfback', kit, look);
const picture: PlayerPicture = {
  who: 'trial-halfback', action: 'carry', frame: 2, strideFrame: 3,
  facing: 'side', left: false, possession: true, movement: 'drive',
};

describe('trial frame identity and cache key', () => {
  it('distinguishes a replacement in the same slot and changed fixture identity', () => {
    const key = frameKey(person, picture, 0, 44);
    expect(frameKey(uniform('home', 'replacement', kit, look), picture, 0, 44)).not.toBe(key);
    expect(frameKey(uniform('away', 'trial-halfback', kit, look), picture, 0, 44)).not.toBe(key);
    expect(frameKey(uniform('home', 'trial-halfback', buildKit(0x9e272b, 0xffffff, 'v'), look), picture, 0, 44)).not.toBe(key);
    expect(frameKey(uniform('home', 'trial-halfback', kit, { ...look, number: 8 }), picture, 0, 44)).not.toBe(key);
    expect(frameKey(uniform('home', 'trial-halfback', kit, { ...look, tape: !look.tape }), picture, 0, 44)).not.toBe(key);
  });

  it('uses fresh trial frame identities after a club registers a different strip', () => {
    const home = {
      clubId: 'trial-home-edit', name: 'Home', attack: 65, defense: 62, kicking: 60, fitness: 70,
      colors: ['#165b91', '#f2c230'],
      roster: [{ name: 'Halfback', id: picture.who, position: 'halfback' }],
    } satisfies TeamSheet;
    const away: TeamSheet = { ...home, clubId: 'trial-away-edit', colors: ['#9e272b', '#ffffff'] };
    const sheets = { home, away };
    const original = matchCast(sheets).home.get(picture.who)!;
    try {
      setKitDesign(home.clubId, {
        pattern: 'stripes', trim: '#78cef0', alt: { jersey: '#ffffff', trim: '#165b91', pattern: 'v' },
      });
      const edited = matchCast(sheets).home.get(picture.who)!;
      expect(edited.kit.pattern).toBe('stripes');
      expect(edited.kit.trim).toBe(0x78cef0);
      expect(frameKey(edited, picture, 0, 88)).not.toBe(frameKey(original, picture, 0, 88));
    } finally {
      setKitDesign(home.clubId, null);
    }
  });

  it('keys every picture input that changes the painted pose, plus half and resolution', () => {
    const key = frameKey(person, picture, 0, 44);
    const changes: Partial<PitchPicture>[] = [
      { who: 'replacement' }, { action: 'pass' }, { frame: 3 }, { strideFrame: 4 },
      { facing: 'back' }, { left: true }, { possession: false }, { movement: 'brake' },
      { tired: 1 }, { lookUp: 1 }, { teeFlip: true }, { sole: [8, 0] }, { sole: [0, -8] },
    ];
    for (const change of changes) {
      expect(frameKey(person, { ...picture, ...change }, 0, 44), JSON.stringify(change)).not.toBe(key);
    }
    expect(frameKey(person, picture, 1, 44)).not.toBe(key);
    expect(frameKey(person, picture, 0, 88)).not.toBe(key);
    // Lift is applied by the scene as a transform and does not alter cached pixels.
    expect(frameKey(person, { ...picture, lift: 4 }, 0, 44)).toBe(key);
  });

  it('keys a person by a short tag that equal identities share and different ones never do', () => {
    const key = frameKey(person, picture, 0, 88);
    expect(key).not.toContain(person.id);
    expect(key.length).toBeLessThan(person.id.length);
    expect(frameKey(uniform('home', 'trial-halfback', kit, look), picture, 0, 88)).toBe(key);
    const others = [uniform('away', 'trial-halfback', kit, look), uniform('home', 'replacement', kit, look),
      uniform('home', 'trial-halfback', kit, { ...look, number: 8 })];
    expect(new Set([person, ...others].map(p => p.tag)).size).toBe(4);
    // A tag never contains the bracket that opens the picture, so no two people can share a key.
    for (const p of [person, ...others]) expect(p.tag).toMatch(/^#[0-9a-z]+$/);
  });

  it('draws the shirt number and look into the pixels represented by the identity', () => {
    const numbered = drawFrame(person, { ...picture, facing: 'back', left: false }, 0, 44);
    const changedNumber = drawFrame(uniform('home', 'trial-halfback', kit, { ...look, number: 8 }), { ...picture, facing: 'back', left: false }, 0, 44);
    expect(numbered.data.some((v, i) => v !== changedNumber.data[i])).toBe(true);
  });

  it('keeps the squad build in a different tactical slot and the number on the fixture sheet', () => {
    const sheet = {
      clubId: 'player', name: 'Club', attack: 65, defense: 62, kicking: 60, fitness: 70,
      colors: ['#165b91', '#f2c230'],
      roster: [{ name: 'A', id: 'shared', appearanceKey: 'original', position: 'prop' }],
    } satisfies TeamSheet;
    const rival = { ...sheet, clubId: 'other' };
    const player = { id: 'shared', name: 'A', position: 'winger' } as const;
    const cast = matchCast({ home: sheet, away: rival }, { clubId: 'player', squad: [player] });
    expect(cast.home.get('shared')?.look).toEqual({ ...appearanceFor('original', 'winger'), number: 1 });
    expect(cast.away.get('shared')?.look).toEqual({ ...appearanceFor('original', 'prop'), number: 1 });
    expect(sheet.roster[0]!.position).toBe('prop');
    const duplicate = { ...rival, bench: rival.roster };
    expect(() => matchCast({ home: sheet, away: duplicate })).toThrow('Ambiguous');
  });

  it('assigns identity and shirt numbers to starters and bench players on each side', () => {
    const sheet = (clubId: string, names: string[], bench: string[]) => ({
      clubId, name: clubId, attack: 65, defense: 62, kicking: 60, fitness: 70,
      colors: ['#165b91', '#f2c230'],
      roster: names.map((name, i) => ({ id: `${clubId}-${i}`, name, position: 'halfback' as const })),
      bench: bench.map((name, i) => ({ id: `${clubId}-bench-${i}`, name, position: 'prop' as const })),
    } satisfies TeamSheet);
    const cast = matchCast({
      home: sheet('home', ['A. Half', 'B. Centre'], ['C. Prop']),
      away: sheet('away', ['D. Fullback'], ['E. Hooker']),
    });
    expect(cast.home.get('home-0')?.look.number).toBe(1);
    expect(cast.home.get('home-1')?.look.number).toBe(2);
    expect(cast.home.get('home-bench-0')?.look.number).toBe(3);
    expect(cast.away.get('away-0')?.look.number).toBe(1);
    expect(cast.away.get('away-bench-0')?.look.number).toBe(2);
    expect(cast.home.get('home-bench-0')?.id).not.toBe(cast.away.get('away-bench-0')?.id);
  });
});
