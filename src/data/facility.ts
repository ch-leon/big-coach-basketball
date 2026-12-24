// src/data/facility.ts — static facility definitions + catalog + pure helpers.
// See BAK-168 (this spec is authoritative for all numbers). Runtime placed
// instances use PlacedFacility from ../core/state. No mutable state, no Phaser.

export type FacilityDefId =
  | 'trainingPaddock' | 'weightsRoom' | 'videoRoom' | 'physioCentre'
  | 'canteen' | 'sponsorBoard' | 'grandstand' | 'academy'
  | 'coachsOffice' | 'scoutOffice' | 'medicalBay' | 'teamGym';

export const STARTING_FACILITIES = ['trainingPaddock', 'weightsRoom', 'canteen', 'sponsorBoard'] as const satisfies readonly FacilityDefId[];

/** The club loop's currencies (#963, docs/specs/club-loop-stage-1.md). */
export type ClubCurrency = 'electrolytes' | 'smarts' | 'snags';
export const CLUB_CURRENCIES = ['electrolytes', 'smarts', 'snags'] as const satisfies readonly ClubCurrency[];

// The currency keys are legacy save fields. Only their display names change.
export const CURRENCY_LABEL: Readonly<Record<ClubCurrency, string>> = { electrolytes: 'Protein', smarts: 'Electrolytes', snags: 'Snags' };
export const CURRENCY_ROLE: Readonly<Record<ClubCurrency, string>> = {
  electrolytes: 'Physical training and development.',
  smarts: 'Skill sessions, preparation and scouting.',
  snags: 'Community activities, supporters and sponsor catch-ups.',
};

export type FacilitySpecial =
  | 'income' | 'gate' | 'recruitQuality' | 'injuryRecovery' | 'morale';

export interface FacilityDef {
  id: FacilityDefId;
  name: string;
  cost: number; // build cost at level 1
  /** Unused as a League career charge, kept because Finance summaries and QA read legacy upkeep estimates. */
  upkeep: number;
  footprint: { w: number; h: number };
  training?: boolean; // generic XP bonus, configured in PROGRESSION
  special?: FacilitySpecial; // marks facilities with a special effect for the Build screen
  /** Income/gate facilities earn from one copy only, so placement blocks a second (#38). */
  unique?: boolean;
  /** Club loop currency made each week at levels 1-3 (#963); absent makes nothing. */
  production?: { currency: ClubCurrency; weekly: readonly [number, number, number] };
}

export const FACILITY_CATALOG: Record<FacilityDefId, FacilityDef> = {
  trainingPaddock: {
    id: 'trainingPaddock',
    name: 'Outdoor Court',
    cost: 8000,
    upkeep: 80,
    footprint: { w: 2, h: 2 },
    training: true,
    production: { currency: 'electrolytes', weekly: [4, 5, 6] },
  },
  weightsRoom: {
    id: 'weightsRoom',
    name: 'Weights Room',
    cost: 15000,
    upkeep: 150,
    footprint: { w: 2, h: 2 },
    training: true,
    production: { currency: 'electrolytes', weekly: [4, 5, 6] },
  },
  videoRoom: {
    id: 'videoRoom',
    name: 'Film Room',
    cost: 18000,
    upkeep: 180,
    footprint: { w: 2, h: 2 },
    training: true,
    production: { currency: 'smarts', weekly: [4, 5, 6] },
  },
  physioCentre: {
    id: 'physioCentre',
    name: 'Physio Centre',
    cost: 22000,
    upkeep: 220,
    footprint: { w: 2, h: 2 },
    training: true,
    special: 'injuryRecovery',
  },
  canteen: {
    id: 'canteen',
    name: 'Canteen',
    cost: 12000,
    upkeep: 120,
    footprint: { w: 2, h: 2 },
    special: 'morale',
    production: { currency: 'snags', weekly: [4, 5, 6] },
  },
  sponsorBoard: {
    id: 'sponsorBoard',
    name: 'Sponsor Board',
    cost: 10000,
    upkeep: 100,
    footprint: { w: 2, h: 1 },
    special: 'income',
    unique: true,
    production: { currency: 'snags', weekly: [3, 4, 5] },
  },
  grandstand: {
    id: 'grandstand',
    name: 'Home Court',
    cost: 30000,
    upkeep: 1200,
    footprint: { w: 3, h: 3 },
    special: 'gate',
    unique: true,
    production: { currency: 'snags', weekly: [5, 6, 7] },
  },
  academy: {
    id: 'academy',
    name: 'Academy',
    cost: 60000,
    upkeep: 600,
    footprint: { w: 3, h: 3 },
    training: true,
    special: 'recruitQuality',
    production: { currency: 'smarts', weekly: [5, 6, 7] },
  },
  coachsOffice: {
    id: 'coachsOffice',
    name: "Coach's Office",
    cost: 30000,
    upkeep: 300,
    footprint: { w: 2, h: 2 },
    training: true,
    special: 'morale',
    production: { currency: 'smarts', weekly: [4, 5, 6] },
  },
  scoutOffice: {
    id: 'scoutOffice',
    name: 'Scout Office',
    cost: 25000,
    upkeep: 250,
    footprint: { w: 2, h: 2 },
    special: 'recruitQuality',
    production: { currency: 'smarts', weekly: [3, 4, 5] },
  },
  medicalBay: {
    id: 'medicalBay',
    name: 'Medical Bay',
    cost: 35000,
    upkeep: 350,
    footprint: { w: 2, h: 2 },
    special: 'injuryRecovery',
  },
  teamGym: {
    id: 'teamGym',
    name: 'Shooting Cage',
    cost: 40000,
    upkeep: 400,
    footprint: { w: 3, h: 3 },
    training: true,
    production: { currency: 'electrolytes', weekly: [5, 6, 7] },
  },
};

/** Base magnitudes for the facility effects that read this table. */
export const SPECIAL_MAGNITUDE = {
  recruitQuality: 0.1, // +free-agent quality bias per Academy level (Scout Office uses 0.12; freeagency.ts)
  morale: 1, // +morale/week per level of Canteen/Coach's Office (systems/morale.ts)
} satisfies Partial<Record<FacilitySpecial, number>>;

/** Level scaling multiplier applied to the XP bonus and special magnitude. */
export const LEVEL_MULT: readonly [number, number, number] = [1, 1.6, 2.2];

export function levelMult(level: 1 | 2 | 3): number {
  return LEVEL_MULT[level - 1];
}

/** Cost to build/upgrade INTO `level`: def.cost * level. */
export function upgradeCost(def: FacilityDef, level: 1 | 2 | 3): number {
  return def.cost * level;
}

/** Unused as a League career charge, kept because facilityUpkeep scales legacy estimates by level. */
export const UPKEEP_LEVEL_MULT: readonly [number, number, number] = [1, 1.5, 2];

/** Unused as a League career charge, kept because weeklyUpkeep feeds Finance summaries and QA. */
export function facilityUpkeep(def: FacilityDef, level: 1 | 2 | 3): number {
  return Math.round(def.upkeep * UPKEEP_LEVEL_MULT[level - 1]);
}

/** Stage 1 kept Snags in the save and in the table and paid none (#963); Stage 2 pays them (#986). */
export const SNAGS_PAY = true;

/**
 * Weekly club loop production (#963): each building type makes its best placed
 * level's amount, and extra copies add nothing. The one read model slot
 * settlement and the screens share (with the supporters' share, `weeklyClubIncome`).
 * With `snags` off Snags read zero.
 */
export function weeklyProduction(facilities: readonly { defId: FacilityDefId; level: 1 | 2 | 3 }[],
  snags: boolean = SNAGS_PAY): Record<ClubCurrency, number> {
  const made: Record<ClubCurrency, number> = { electrolytes: 0, smarts: 0, snags: 0 };
  for (const { currency, amount } of weeklyProducers(facilities, snags)) made[currency] += amount;
  return made;
}

/** Each paying facility, in placement order by type. Ties pay from the first placed copy. */
export function weeklyProducers<F extends { defId: FacilityDefId; level: 1 | 2 | 3 }>(
  facilities: readonly F[], snags: boolean = SNAGS_PAY,
): { facility: F; currency: ClubCurrency; amount: number }[] {
  const best = new Map<FacilityDefId, F>();
  for (const facility of facilities) {
    const previous = best.get(facility.defId);
    if (!previous || facility.level > previous.level) best.set(facility.defId, facility);
  }
  return [...best.values()].flatMap(facility => {
    const production = FACILITY_CATALOG[facility.defId].production;
    if (!production || (!snags && production.currency === 'snags')) return [];
    return [{ facility, currency: production.currency, amount: production.weekly[facility.level - 1] }];
  });
}

/** The building's name with its article: "an Outdoor Court", "a Canteen". */
export function aFacility(id: FacilityDefId): string {
  const { name } = FACILITY_CATALOG[id];
  return `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`;
}
