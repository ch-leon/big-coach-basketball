// Catalogue boundary for new, unpinned AU Roguelite careers (#1290).
// Old saves, shared starts and ordinary Card Week still see the original
// arrays, in their original order. A version is a release, not an unlock.
import type { GameState } from '../core/state';
import { CARDS, DECREES, cardDefById, type CardDef } from './cards';
import { OPENING_CARD_DEFS } from './roguelite';
import { ROGUELITE_SETS, type DeckSource } from './rogueliteSets';

type DeckContext = Pick<GameState, 'roguelite' | 'pack'>;
export const LATEST_DECK_VERSION = Math.max(0, ...ROGUELITE_SETS.map(set => set.version));

export function validDeckVersion(value: unknown): value is number {
  return value === 0 || ROGUELITE_SETS.some(set => set.version === value);
}

export function hasVersionedDeck(state: DeckContext): boolean {
  const career = state.roguelite;
  return !!career && !!career.opening && !career.mick && (state.pack ?? 'au') === 'au'
    && (career.startingClub === 'local' || career.startingClub === 'academy')
    && validDeckVersion(career.deckVersion);
}

export function deckVersion(state: DeckContext): number {
  return hasVersionedDeck(state) ? state.roguelite!.deckVersion! : 0;
}

const additions = new Map(ROGUELITE_SETS.flatMap(set =>
  set.cards.map(card => [card.id, { card, version: set.version, sources: set.sources }] as const)));

export function deckCardById(version: number, id: string): CardDef | undefined {
  const added = additions.get(id);
  if (!added) return cardDefById(id);
  return version >= added.version && validDeckVersion(version) ? added.card : undefined;
}

export function cardFor(state: DeckContext, id: string): CardDef | undefined {
  return deckCardById(deckVersion(state), id);
}

const originals: Record<DeckSource, readonly CardDef[]> = {
  founding: OPENING_CARD_DEFS,
  library: OPENING_CARD_DEFS,
  match: CARDS.filter(card => card.weight > 0),
  decree: DECREES,
};

export function deckCards(version: number, source: DeckSource): readonly CardDef[] {
  if (!version || !validDeckVersion(version)) return originals[source];
  return originals[source].concat(ROGUELITE_SETS.flatMap(set =>
    set.version <= version && set.sources.includes(source) ? set.cards : []));
}

/** Check an expansion ID without rejecting historical or dynamic base cards. */
export function expansionAllowed(version: number, id: string, source?: DeckSource): boolean {
  const entry = additions.get(id);
  return !entry || (validDeckVersion(version) && version >= entry.version && (!source || entry.sources.includes(source)));
}

export function openingIdFor(version: number, id: string, library = false): boolean {
  const entry = additions.get(id);
  return entry ? expansionAllowed(version, id, library ? 'library' : 'founding')
    : OPENING_CARD_DEFS.some(def => def.id === id);
}

// The envelope for a growing group comes from its original definitions,
// rather than growing every time another name is added. Eligibility is
// resolved first. A group can't gain weight when few choices are left.
function drawGroup(card: CardDef): string {
  return card.kind === 'staff' && typeof card.role === 'object' ? 'attackCoach' : card.kind;
}

function totals(cards: readonly CardDef[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const card of cards) {
    const group = drawGroup(card);
    sums.set(group, (sums.get(group) ?? 0) + card.weight);
  }
  return sums;
}

const groupBudget = totals(CARDS);
// New weekly families get at most the existing sponsor budget each.
// Sparse pools keep their literal weights. They cannot inherit the
// missing cards' chances when only one or two options are legal.
groupBudget.set('partnerDrill', 9);
groupBudget.set('preparation', 9);
groupBudget.set('clubExpense', 9);
export function drawWeights(version: number, pool: readonly CardDef[]): ReadonlyMap<CardDef, number> | undefined {
  // The base path uses the literal weights and exactly the same arithmetic.
  if (!version) return undefined;
  const sums = totals(pool);
  const weights = new Map<CardDef, number>();
  for (const card of pool) {
    const group = drawGroup(card);
    const budget = groupBudget.get(group);
    const total = sums.get(group)!;
    weights.set(card, budget && total > budget ? card.weight * budget / total : card.weight);
  }
  return weights;
}
