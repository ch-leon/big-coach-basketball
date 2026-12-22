// Specials 5/6 (#1584): The Go-Fasters. Gold boots that lend Jets III (Flat chat), won with
// the Open Cup, kept in the save, drawn in pixels, and read by the match only as a trait.
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { drawGearIcon } from '../../src/art/gearIcons';
import { validateInput } from '../../src/core/saveValidation';
import { createNewGame, SAVE_VERSION } from '../../src/core/state';
import { GEAR_SOURCE_TEXT, GEAR_SOURCES, GEAR_IDS, gearDef, lendEffectText } from '../../src/data/gear';
import { sheetSpecials } from '../../src/match/league/specials';
import { grantGear, lendTraitLevel, lentTraits } from '../../src/systems/gear';
import { gearTier } from '../../src/ui/gearCopy';

const JETS = { trait: 'jets', level: 3 } as const;

describe('The Go-Fasters', () => {
  it('are Gold boots that lend Jets III, won with the Open Cup', () => {
    const boots = gearDef('goFasters');
    expect(boots).toMatchObject({ name: 'The Go-Fasters', kind: 'boots', source: 'openCupTitle', lend: JETS,
      line: 'Two white stripes down the side. Everyone knows the stripes do the work.' });
    expect(boots.effect).toBe(lendEffectText(JETS));
    expect(boots.effect).toBe('Lends the wearer Jets III, or one level above his own if that is higher (never above III). That opens Flat chat.');
    expect(gearTier(boots)).toBe('gold');
    expect(GEAR_IDS).toContain('goFasters');
    expect(GEAR_SOURCES).toContain('openCupTitle');
    expect(GEAR_SOURCE_TEXT.openCupTitle).toBe('Win the Open Cup');
  });

  it('put Jets III on any wearer, which opens Flat chat at Gold on the sheet', () => {
    for (const own of [0, 1, 2, 3] as const) expect(lendTraitLevel(own, 3)).toBe(3);
    const bare = lentTraits([], JETS);
    expect(bare).toEqual([{ id: 'jets', level: 3 }]);
    expect(lentTraits([{ id: 'jets', level: 1 }, { id: 'hitman', level: 1 }], JETS))
      .toEqual([{ id: 'jets', level: 3 }, { id: 'hitman', level: 1 }]);
    expect(sheetSpecials([{ key: 'w', traits: bare }])).toEqual([{ key: 'w', id: 'flat-chat', level: 3 }]);
  });

  it('are a career the save boundary accepts, owned and worn, and only from their own source ids', () => {
    const s = createNewGame('Kit FC', 1584);
    const owned = grantGear(s, 'goFasters', 'openCupTitle').state;
    expect(owned.clubLoop.gear.owned).toMatchObject([{ gearId: 'goFasters', source: 'openCupTitle' }]);
    expect(validateInput(owned as never, SAVE_VERSION)).toBeNull();
    const wearer = owned.squad.find((p) => !p.junior)!.id;
    const worn = { ...owned, clubLoop: { ...owned.clubLoop, gear: { ...owned.clubLoop.gear,
      worn: { goFasters: { playerId: wearer, season: owned.season, elapsedIntervals: 0 } } } } };
    expect(validateInput(worn as never, SAVE_VERSION)).toBeNull();
    const forged = (gearId: string, source: string) => ({ ...owned, clubLoop: { ...owned.clubLoop, gear: { ...owned.clubLoop.gear,
      owned: [{ ...owned.clubLoop.gear.owned[0]!, gearId, source }] } } });
    expect(validateInput(forged('goFaster', 'openCupTitle') as never, SAVE_VERSION)).toBe('Invalid save data: gear owned.');
    expect(validateInput(forged('goFasters', 'openCupWin') as never, SAVE_VERSION)).toBe('Invalid save data: gear owned.');
  });

  it('draw a boot with white stripes at both sizes, the same every time and unlike the other boots', () => {
    const chalk = 0xfff9e7;
    for (const size of [16, 48] as const) {
      const icon = drawGearIcon('goFasters', size);
      expect(icon.data).toEqual(drawGearIcon('goFasters', size).data);
      let stripes = 0;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (icon.get(x, y).alpha && icon.get(x, y).color === chalk) stripes++;
      expect(stripes).toBeGreaterThan(size === 48 ? 10 : 3);
      for (const other of ['sportsStoreSpecials', 'kevsLastPair', 'whiteBoots'] as const)
        expect(icon.data).not.toEqual(drawGearIcon(other, size).data);
    }
  });

  it('keep the tier frames apart from gear: the match card and the trait chip read a frame, never the kit bag', () => {
    // Each file's imports, as paths under src/ ("data/cards", "ui/cards/tierFrames").
    const imports = (file: string) => ts.preProcessFile(readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8'), true, true)
      .importedFiles.map((ref) => posix.join(posix.dirname(file), ref.fileName));
    // The frames module stands alone: no card styles, no gear art, no catalogue.
    expect(imports('ui/cards/tierFrames.ts')).toEqual(['data/cards']);
    for (const file of ['match/view/specialCard.ts', 'ui/playerTable.ts', 'ui/parts.ts', 'data/traits.ts', 'ui/lineupSpecials.ts']) {
      const banned = imports(file).filter((ref) => /(?:^|\/)gear[^/]*$/i.test(ref) || /^ui\/cards(?:\/(?:index|styles))?$/.test(ref));
      expect(banned, file).toEqual([]);
    }
  });
});
