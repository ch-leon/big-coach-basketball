import type { CompetitionFixture, CompetitionInstance } from './competition';
import type { OfferedCard } from '../core/state';
import { CARDS } from './cards';

export type StartingClubId = 'local' | 'academy';
export const ACADEMY_GOAL = { age: 21, starts: 6, players: 2 } as const;
export const ACADEMY_REQUIREMENT = `Qualify for Local League finals with ${ACADEMY_GOAL.players} players aged ${ACADEMY_GOAL.age} or under who each start ${ACADEMY_GOAL.starts} regular-season matches that season.`;
export const ACADEMY_SQUAD = {
  starters: { target: 41, ages: [24, 29] },
  juniors: [
    { position: 'halfback', age: 19, target: 49 },
    { position: 'centre', age: 20, target: 49 },
  ],
  reserves: { target: 30, ages: [29, 32], positions: ['fullback', 'winger', 'centre', 'five-eighth', 'halfback', 'hooker', 'prop', 'second-row'] },
} as const;

export interface AcademyStart {
  fixtureId: string;
  juniors: { id: string; name: string; age: number }[];
}

export interface AcademyReview {
  finalsQualified: boolean;
  startsRequired: number;
  juniors: { id: string; name: string; starts: number }[];
  met: boolean;
}

export const OPENING_PACK_SIZE = 8;
export const OPENING_LIBRARY_PICKS = 3;
export const OPENING_CARD_DEFS = CARDS.filter(def =>
  def.kind === 'player' || def.kind === 'staff' || def.kind === 'blueprint' || def.kind === 'trait'
  || def.kind === 'training' || def.kind === 'cash' || def.kind === 'capBoost');
const OPENING_CARD_IDS = new Set(OPENING_CARD_DEFS.map(def => def.id));

export const isOpeningCardId = (id: string): boolean => OPENING_CARD_IDS.has(id);

export interface RogueliteOpening {
  pack: OfferedCard[];
  library: OfferedCard[];
  picks: string[];
  confirmed: boolean;
  /** Once confirmed, the cards that can still be played or moved to the hand. */
  remaining: string[];
}

export interface RogueliteCareer {
  startingClub: StartingClubId;
  /** Only fresh, unpinned AU runs pin a deck. Absence keeps all original draws. */
  deckVersion?: number;
  /** Earlier seasons have no reliable actual-starter evidence. */
  academyStartsFromSeason?: number;
  academyStarts?: AcademyStart[];
  opening: RogueliteOpening;
  mick?: import('./mickDerby').MickBranch;
  /** The first durable season close earns the founding pack's definition IDs. */
  libraryEarned?: true;
}

export function isCountedAcademyFixture(instance: CompetitionInstance, fixture: CompetitionFixture, clubId: string): boolean {
  return (fixture.homeId === clubId || fixture.awayId === clubId) && fixture.status === 'completed'
    && !!fixture.result && fixture.result.decider !== 'forfeit'
    && instance.definition.stages.some(stage => stage.id === fixture.stageId && stage.kind === 'league');
}

export function academyJuniorLeaders(fixtures: readonly AcademyStart[]): AcademyReview['juniors'] {
  const players = new Map<string, AcademyReview['juniors'][number]>();
  for (const fixture of fixtures) {
    for (const junior of fixture.juniors) {
      const prior = players.get(junior.id);
      players.set(junior.id, { id: junior.id, name: junior.name, starts: (prior?.starts ?? 0) + 1 });
    }
  }
  return [...players.values()].sort((a, b) => b.starts - a.starts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, ACADEMY_GOAL.players);
}
