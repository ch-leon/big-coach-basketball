// A release is additive. New games pin the newest release, a resumed career
// keeps the exact list it started with. Never add these cards to CARDS.
import type { CardDef } from './cards';
import { ROGUELITE_SPONSOR_CARDS } from './rogueliteSponsors';
import { TRAITS_ONE, TRAITS_TWO } from './rogueliteTraits';
import { SPECIALISTS_ONE, SPECIALISTS_EDGES, SPECIALISTS_MIDDLE } from './rogueliteSpecialists';
import { PREPARATIONS } from './roguelitePreparations';
import { DECREES_ONE, DECREES_TWO } from './rogueliteDecrees';
import { LATE_COACHES, OPENING_COACHES } from './rogueliteCoaches';
import { CLUB_EXPENSES } from './clubExpenses';
import { PARTNER_DRILLS } from './partnerDrills';

export type DeckSource = 'founding' | 'library' | 'match' | 'decree';
export interface RogueliteSet {
  version: number;
  cards: readonly CardDef[];
  sources: readonly DeckSource[];
}

export const ROGUELITE_SETS: readonly RogueliteSet[] = [
  { version: 1, cards: TRAITS_ONE, sources: ['founding', 'library', 'match'] },
  { version: 2, cards: SPECIALISTS_ONE, sources: ['founding', 'library', 'match'] },
  { version: 3, cards: DECREES_ONE, sources: ['decree'] },
  { version: 4, cards: TRAITS_TWO, sources: ['founding', 'library', 'match'] },
  { version: 5, cards: OPENING_COACHES, sources: ['founding', 'library', 'match'] },
  { version: 5, cards: LATE_COACHES, sources: ['match'] },
  { version: 6, cards: SPECIALISTS_EDGES, sources: ['founding', 'library', 'match'] },
  { version: 7, cards: SPECIALISTS_MIDDLE, sources: ['founding', 'library', 'match'] },
  { version: 8, cards: DECREES_TWO, sources: ['decree'] },
  { version: 9, cards: ROGUELITE_SPONSOR_CARDS, sources: ['match'] },
  { version: 10, cards: PARTNER_DRILLS, sources: ['match'] },
  { version: 11, cards: PREPARATIONS, sources: ['match'] },
  { version: 12, cards: CLUB_EXPENSES, sources: ['match'] },
];
