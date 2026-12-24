import type { Player } from '../core/state';

export interface CareerDate { season: number; week: number }
export type ClubArrival = 'opening' | 'observed' | 'signing' | 'transfer' | 'emergency';
export type ClubDeparture = 'transfer' | 'release' | 'expiry' | 'retirement';
export interface ClubSpell {
  clubId: string;
  start: CareerDate;
  arrival: ClubArrival;
  end?: CareerDate;
  departure?: ClubDeparture;
  transferFee?: number;
}
export interface PlayerCareerHistory { spells: ClubSpell[]; academyDiscountUsed: boolean }
/** A final snapshot, without a live contract, fitness or morale. No second live registry. */
export type RetiredPlayerRecord = Pick<Player,
  'id' | 'catalogueId' | 'appearanceKey' | 'name' | 'age' | 'position' | 'heightCm' | 'learnedCentre' | 'career' | 'seasonStats' | 'stats' | 'ceilings' | 'traits'
  | 'xp' | 'level' | 'unspentPoints' | 'joinedSeason'> & {
    retiredAt: CareerDate;
    clubHistory: PlayerCareerHistory;
  };
export type CatalogueAdmissions = { admittedIds: string[] } & (
  | { openingVersion: 1; openingSeed: number; intakeVersion?: 1 }
  | { openingVersion?: never; openingSeed?: never; intakeVersion: 1 }
);

export const validCatalogueId = (value: unknown): value is string => typeof value === 'string' && value.length <= 80
  && /^v[1-9][0-9]*-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export interface PlayerPopulation {
  schemaVersion: 1;
  shortlistIds: string[];
  catalogue?: CatalogueAdmissions;
  retired: RetiredPlayerRecord[];
  nextPlayerOrdinal: number;
  lastMarketIntakeSeason: number;
  lastAcademyIntakeSeason: number;
}
