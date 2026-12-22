import { expect, it } from 'vitest';
import { CARD_PASS, CARDS, cardDefById, holdsSeparateCopies } from '../../src/data/cards';
import { deckCardById, deckCards, drawWeights, LATEST_DECK_VERSION } from '../../src/data/rogueliteDeck';
import { ROGUELITE_SETS, type DeckSource } from '../../src/data/rogueliteSets';
import { TRAITS } from '../../src/data/traits';
import { POSITIONS } from '../../src/data/player';

const sources: DeckSource[] = ['founding', 'library', 'match', 'decree'];

// These are the supported rule paths. Every new kind must add its own
// play/refusal cases as well as this source and persistence contract.
const rules: Record<string, { target: string; levels: 1 | 3; sources: DeckSource[] }> = {
  player: { target: 'resolved recruit', levels: 3, sources: ['founding', 'library', 'match'] },
  trait: { target: 'squad player', levels: 3, sources: ['founding', 'library', 'match'] },
  staff: { target: 'appointment', levels: 3, sources: ['founding', 'library', 'match'] },
  decree: { target: 'team sheet', levels: 1, sources: ['decree'] },
  partnerDrill: { target: 'two eligible players', levels: 1, sources: ['match'] },
  preparation: { target: 'named match sheet', levels: 1, sources: ['match'] },
  clubExpense: { target: 'quoted club transaction', levels: 1, sources: ['match'] },
  sponsor: { target: 'sponsor slot', levels: 1, sources: ['match'] },
};

it('has permanent, reachable card IDs and valid source, target, face and level policies', () => {
  const seen = new Set([...CARDS.map(card => card.id), CARD_PASS, 'expired', 'reroll', 'decree-pick']);
  let previous = 0;
  for (const set of ROGUELITE_SETS) {
    expect(Number.isSafeInteger(set.version) && set.version > 0 && set.version >= previous).toBe(true);
    previous = set.version;
    expect(set.cards.length).toBeGreaterThan(0);
    expect(new Set(set.sources).size).toBe(set.sources.length);
    expect(set.sources.length).toBeGreaterThan(0);
    expect(set.sources.includes('library')).toBe(set.sources.includes('founding'));
    for (const card of set.cards) {
      const rule = rules[card.kind];
      expect(rule, card.id).toBeDefined();
      expect(rule.target).toBeTruthy();
      expect(rule.levels, card.id).toBe(card.kind === 'decree' || holdsSeparateCopies(card.kind) ? 1 : 3);
      expect(set.sources.every(s => rule.sources.includes(s))).toBe(true);
      expect(cardDefById(card.id)).toBeUndefined(); // includes legacy migration aliases
      expect(seen.has(card.id), card.id).toBe(false);
      seen.add(card.id);
      expect(card.id.trim() && card.title.trim() && card.type.trim()).toBeTruthy();
      if (set.sources.includes('library')) expect(card.id).toMatch(/^[a-zA-Z:-]+$/); // native mirror
      expect(['common', 'rare', 'gold']).toContain(card.tier);
      expect(['Squad', 'Club', 'Matchday', 'Special']).toContain(card.family);
      expect(Number.isFinite(card.weight) && (card.kind === 'decree' ? card.weight === 0 : card.weight > 0)).toBe(true);
      expect(deckCardById(set.version - 1, card.id)).toBeUndefined();
      expect(deckCardById(set.version, card.id)).toBe(card);
      for (const source of sources) {
        expect(deckCards(LATEST_DECK_VERSION, source).includes(card), card.id).toBe(set.sources.includes(source));
      }
      if (card.kind === 'player') expect(POSITIONS).toContain(card.position);
      if (card.kind === 'trait') expect(TRAITS[card.trait].blurb).toBeTruthy();
      if (card.kind === 'decree') expect(card.effect.trim()).toBeTruthy();
    }
  }
  expect(previous).toBe(LATEST_DECK_VERSION);
  const all = [...deckCards(previous, 'match'), ...deckCards(previous, 'decree')];
  expect(new Set(all.map(def => def.id)).size).toBe(55 + ROGUELITE_SETS.reduce((n, s) => n + s.cards.length, 0));
});

it('caps each new weekly family without inflating a scarce option', () => {
  const cards = deckCards(LATEST_DECK_VERSION, 'match');
  for (const kind of ['partnerDrill', 'clubExpense', 'preparation']) {
    const additions = cards.filter(c => c.kind === kind);
    expect(additions).toHaveLength(6);
    const weights = drawWeights(LATEST_DECK_VERSION, cards)!;
    expect(additions.reduce((n, card) => n + weights.get(card)!, 0)).toBeCloseTo(9);
    const first = additions[0]!;
    expect(drawWeights(LATEST_DECK_VERSION, [first])!.get(first)).toBe(first.weight);
  }
});

it.each([
  // Release, distinct definitions, founding and library definitions, Decrees
  [0, 55, 37, 6],
  [3, 70, 48, 10],
  [7, 90, 67, 10],
  [12, 120, 67, 14],
] as const)('accounts for the entire release %i catalogue without double-counting sources', (release, total, founding, decrees) => {
  const opening = deckCards(release, 'founding');
  const library = deckCards(release, 'library');
  const pool = deckCards(release, 'match');
  const seasonal = deckCards(release, 'decree');
  const ids = new Set([...pool, ...seasonal].map(card => card.id));
  expect(ids.size).toBe(total);
  expect(pool.length + seasonal.length).toBe(total);
  expect(seasonal).toHaveLength(decrees);
  expect(opening).toHaveLength(founding);
  expect(library).toEqual(opening);
  expect(opening.every(card => ids.has(card.id))).toBe(true);
  expect(CARDS.every(card => ids.has(card.id))).toBe(true);
});
