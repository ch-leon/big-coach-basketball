import { describe, expect, it } from 'vitest';
import { FACILITY_CATALOG, SNAGS_PAY, weeklyProduction, type ClubCurrency, type FacilityDefId } from '../../src/data/facility';

// The issue's table (#963), written out so a change to the data has to change this too.
const TABLE: [FacilityDefId, ClubCurrency, number, number, number][] = [
  ['trainingPaddock', 'electrolytes', 4, 5, 6],
  ['weightsRoom', 'electrolytes', 4, 5, 6],
  ['teamGym', 'electrolytes', 5, 6, 7],
  ['videoRoom', 'smarts', 4, 5, 6],
  ['coachsOffice', 'smarts', 4, 5, 6],
  ['academy', 'smarts', 5, 6, 7],
  ['scoutOffice', 'smarts', 3, 4, 5],
  ['canteen', 'snags', 4, 5, 6],
  ['grandstand', 'snags', 5, 6, 7],
  ['sponsorBoard', 'snags', 3, 4, 5],
];
const none = { electrolytes: 0, smarts: 0, snags: 0 };

describe('weekly club loop production (#963)', () => {
  for (const [defId, currency, ...weekly] of TABLE) {
    for (const level of [1, 2, 3] as const) {
      it(`${defId} makes ${weekly[level - 1]} ${currency} at level ${level}`, () => {
        expect(weeklyProduction([{ defId, level }], true)).toEqual({ ...none, [currency]: weekly[level - 1] });
      });
    }
  }

  it('gives every building but the Physio Centre and Medical Bay a production row', () => {
    const producing = (Object.keys(FACILITY_CATALOG) as FacilityDefId[]).filter(id => FACILITY_CATALOG[id].production);
    expect(producing.sort()).toEqual(TABLE.map(([id]) => id).sort());
    for (const defId of ['physioCentre', 'medicalBay'] as const) for (const level of [1, 2, 3] as const)
      expect(weeklyProduction([{ defId, level }], true)).toEqual(none);
  });

  it('makes nothing with no buildings', () => {
    expect(weeklyProduction([], true)).toEqual(none);
    expect(weeklyProduction([])).toEqual(none);
  });

  it('counts each building type once, at its best placed level', () => {
    const paddocks = [{ defId: 'trainingPaddock', level: 1 }, { defId: 'trainingPaddock', level: 3 }, { defId: 'trainingPaddock', level: 2 }] as const;
    expect(weeklyProduction(paddocks, true)).toEqual({ ...none, electrolytes: 6 });
    const canteens = [{ defId: 'canteen', level: 2 }, { defId: 'canteen', level: 2 }] as const;
    expect(weeklyProduction(canteens, true)).toEqual({ ...none, snags: 5 });
  });

  it('adds different building types of one currency together', () => {
    const club = [
      { defId: 'trainingPaddock', level: 1 }, { defId: 'weightsRoom', level: 2 }, { defId: 'teamGym', level: 3 },
      { defId: 'videoRoom', level: 3 }, { defId: 'scoutOffice', level: 1 }, { defId: 'physioCentre', level: 3 },
      { defId: 'canteen', level: 1 }, { defId: 'grandstand', level: 2 },
    ] as const;
    expect(weeklyProduction(club, true)).toEqual({ electrolytes: 4 + 5 + 7, smarts: 6 + 3, snags: 4 + 6 });
  });

  it('pays Snags from Stage 2 (#986), and switching them off only drops Snags', () => {
    expect(SNAGS_PAY).toBe(true);
    const club = [{ defId: 'canteen', level: 3 }, { defId: 'sponsorBoard', level: 1 }, { defId: 'academy', level: 2 }, { defId: 'weightsRoom', level: 1 }] as const;
    expect(weeklyProduction(club)).toEqual({ electrolytes: 4, smarts: 6, snags: 6 + 3 });
    expect(weeklyProduction(club, false)).toEqual({ electrolytes: 4, smarts: 6, snags: 0 });
    expect(weeklyProduction(club, true)).toEqual({ electrolytes: 4, smarts: 6, snags: 6 + 3 });
  });
});
