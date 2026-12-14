// A release is additive. New games pin the newest release, a resumed career
// keeps the exact list it started with. Never add these cards to CARDS.
import type { CardDef } from './cards';

export type DeckSource = 'founding' | 'library' | 'match' | 'decree';
export interface RogueliteSet {
  version: number;
  cards: readonly CardDef[];
  sources: readonly DeckSource[];
}

export const ROGUELITE_SETS: readonly RogueliteSet[] = [
];
