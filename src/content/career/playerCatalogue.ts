import type { PlayerStats, Position, TraitInstance } from '../../core/state';
import { cleanName } from '../../data/names';
import { POSITIONS } from '../../data/player';
import { TRAITS } from '../../data/traits';
import { openingPlayersV1 } from './players.v1';

export const OPENING_CATALOGUE_VERSION = 1;
export const CAPTAIN_ID = 'v1-captain-mick-barrow';

export type OpeningCohort = 'local' | 'championship' | 'premier' | 'market' | 'captain' | 'standout'
  | 'academy' | 'preset' | 'later' | 'emergency' | 'card-week';
export interface CanonicalPlayer {
  readonly id: string;
  readonly name: string;
  readonly age: number;
  readonly position: Position;
  readonly heightCm: number;
  readonly cohort: OpeningCohort;
  readonly stats: Readonly<PlayerStats>;
  readonly ceilings: Readonly<PlayerStats>;
  readonly injuryRisk: number;
  readonly traits: readonly Readonly<TraitInstance>[];
}

export const OPENING_CATALOGUE: readonly CanonicalPlayer[] = openingPlayersV1.players;
export const RIVAL_REGULARS: Readonly<Partial<Record<string, string>>> = openingPlayersV1.regulars;

/** New display names preserve the authored club IDs and all competition roles. */
export const OPENING_CLUB_NAMES: Readonly<Partial<Record<string, string>>> = {
  'rival-au-bellbirds': 'Bendigo Blow-Ins',
  'rival-au-saltbush': 'Port Augusta Dust Devils',
  'rival-au-timberjacks': 'Tumut Stump Jumpers',
  'rival-au-sandpipers': 'Busselton Bin Chickens',
};

const statKeys: readonly (keyof PlayerStats)[] = ['speed', 'strength', 'stamina', 'handling', 'shooting', 'hoopsIQ'];
const cohorts: readonly OpeningCohort[] = ['local', 'championship', 'premier', 'market', 'captain', 'standout', 'academy', 'preset', 'later', 'emergency', 'card-week'];
const wholeBetween = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

export function validatePlayerCatalogue(players: readonly CanonicalPlayer[]): string[] {
  const ids = new Set<string>();
  const names = new Set<string>();
  const problems: string[] = [];
  for (const player of players) {
    const name = cleanName(player.name);
    const normalized = player.name.normalize('NFKC').toLowerCase();
    if (!name.ok || name.name !== player.name) problems.push(`${player.id}: invalid name`);
    if (ids.has(player.id)) problems.push(`${player.id}: duplicate ID`);
    if (names.has(normalized)) problems.push(`${player.id}: duplicate name`);
    ids.add(player.id);
    names.add(normalized);
    if (!cohorts.includes(player.cohort) || !new RegExp(`^v[1-9][0-9]*-${player.cohort}-[a-z0-9-]+$`).test(player.id)) {
      problems.push(`${player.id}: invalid catalogue key`);
    }
    if (!POSITIONS.includes(player.position) || !wholeBetween(player.age, 17, 36) || !wholeBetween(player.injuryRisk, 1, 100) || !wholeBetween(player.heightCm, 160, 230)) {
      problems.push(`${player.id}: invalid age, position, height or injury risk`);
    }
    for (const stat of statKeys) {
      const entry = player.stats[stat];
      if (!wholeBetween(entry, 1, 100) || !wholeBetween(player.ceilings[stat], entry, 100)) {
        problems.push(`${player.id}: invalid ${stat} or ceiling`);
      }
    }
    const traits = new Set(player.traits.map(trait => trait.id));
    if (traits.size !== player.traits.length || player.traits.some(t => !Object.prototype.hasOwnProperty.call(TRAITS, t.id) || !wholeBetween(t.level, 1, 3))) {
      problems.push(`${player.id}: invalid traits`);
    }
  }
  return problems;
}
