// tests/systems/facilityLevels.test.ts — every facility level has something to say, and says something
// new (docs/specs/basketball-grounds.md §2).
import { beforeEach, describe, expect, it } from 'vitest';
import { officeCallsLine } from '../../src/match/club/plans';
import { createNewGame, getState } from '../../src/core/state';
import { FACILITY_CATALOG, type FacilityDefId } from '../../src/data/facility';
import { levelLine, nextLevelLine } from '../../src/systems/facilityLevels';
import { facilityMoraleBonus } from '../../src/systems/morale';
import { competitions, progress } from '../data/leagueCareerFixtures';
import { buildCardOffer } from '../../src/ui/screens/build';

const IDS = Object.keys(FACILITY_CATALOG) as FacilityDefId[];

describe('what each level changes', () => {
  it.each(IDS)('%s: a plain sentence at every level, no two the same', (id) => {
    const lines = ([1, 2, 3] as const).map(level => levelLine(id, level));
    expect(new Set(lines).size).toBe(3);
    for (const line of lines) {
      expect(line).toMatch(/^[A-Z].{12,90}[^.]$/);
      expect(line).not.toMatch(/undefined|NaN|\b0 /);
    }
  });

  it('promises the morale the squad gets', () => {
    for (const id of ['canteen', 'coachsOffice'] as const) for (const level of [1, 2, 3] as const) {
      const state = { ...createNewGame('Morale', 88), facilities: [{ id: 'f', defId: id, level, x: 0, y: 0 }] };
      const calls = id === 'coachsOffice' ? `, and you get ${officeCallsLine(level)} in a match` : '';
      expect(levelLine(id, level)).toBe(`The squad gains ${facilityMoraleBonus(state)} morale a week${calls}`);
    }
  });

  it('names the next level to buy, and nothing past the last', () => {
    expect(nextLevelLine('weightsRoom', 0)).toBe('Level 1: Drills here take up to 3 players.');
    expect(nextLevelLine('videoRoom', 1)).toBe('Level 2: The scout report shows how they play.');
    for (const id of IDS) expect(nextLevelLine(id, 3)).toBeNull();
  });
});

describe('the Build cards', () => {
  beforeEach(() => {
    const s = createNewGame('Cards', 88);
    s.competitions = { ...competitions(1, false), leagueCareer: { ...progress(), phase: 'active' } };
  });
  it.each(IDS)('%s says what the next level changes', (id) => {
    for (const level of [0, 1, 2] as const) {
      const s = { ...getState(), facilities: level ? [{ id: 'f', defId: id, level, x: 0, y: 0 }] : [] };
      expect(buildCardOffer(FACILITY_CATALOG[id], s).face.hint).toContain(nextLevelLine(id, level)!);
    }
  });
});
