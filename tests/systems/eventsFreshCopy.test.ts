// tests/systems/eventsFreshCopy.test.ts — a decision card drawn in the last two seasons waits while a
// fresher one can be drawn (#1646), so "The floor is winning" doesn't come back word for word a season later.
import { createLegacyGame as createNewGame } from '../helpers/legacyGame';
import { beforeEach, describe, expect, it } from 'vitest';
import { drawEvent, eventsTick, freshCards } from '../../src/systems/events';
import { EVENT_CARDS } from '../../src/data/events';
import { initLeague } from '../../src/systems/fixtures';
import { getState, type GameState } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { EVENTS } from '../../src/config';
import { makeRng } from '../../src/utils/rng';

beforeEach(() => bus.clear());

const fresh = (season = 3): GameState => {
  createNewGame('Test FC', 7);
  initLeague(getState());
  const s = getState();
  // One youngster, so every kind of card has someone to be about.
  return { ...s, season, squad: s.squad.map((p, i) => i === 0 ? { ...p, age: 20 } : p) };
};
const seen = (s: GameState, drawnSeason: Record<string, number>): GameState => ({ ...s, eventDeck: { ...s.eventDeck, drawnSeason } });
const draws = (s: GameState, n = 400): (string | null)[] => Array.from({ length: n }, (_, i) => drawEvent(s, 10, makeRng(i))?.cardId ?? null);

describe('freshCards', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  it('leaves out a card drawn this season or last, and keeps one drawn two seasons back', () => {
    expect(freshCards(cards, { drawnSeason: { a: 5, b: 4, c: 3 } }, 5).map(c => c.id)).toEqual(['c']);
    expect(EVENTS.FRESH_SEASONS).toBe(2);
  });
  it('draws from every card when all are recent, or when nothing is remembered', () => {
    expect(freshCards(cards, { drawnSeason: { a: 5, b: 5, c: 4 } }, 5)).toEqual(cards);
    expect(freshCards(cards, {}, 5)).toEqual(cards);
  });
});

describe('the draw', () => {
  it('skips a card drawn last season while others can be drawn, and draws it again two seasons on', () => {
    const s = fresh(3);
    expect(draws(s)).toContain('hoopsStickyFloor'); // the card is in reach at all
    expect(draws(seen(s, { hoopsStickyFloor: 2 }))).not.toContain('hoopsStickyFloor');
    expect(draws(seen(s, { hoopsStickyFloor: 1 }))).toContain('hoopsStickyFloor');
  });

  it('never goes quiet for it: with every card recent, the same weeks draw a card', () => {
    const s = fresh(3);
    const all = seen(s, Object.fromEntries(EVENT_CARDS.map(c => [c.id, 3])));
    expect(draws(all).map(Boolean)).toEqual(draws(s).map(Boolean));
  });

  it('remembers the season a card was drawn', () => {
    let s = fresh(3);
    for (let i = 0; i < 200 && !s.eventDeck.pending.length; i++) {
      s = eventsTick({ ...s, eventDeck: { ...s.eventDeck, rng: i, lastDrawn: 0 } }).state;
    }
    const drawn = s.eventDeck.pending[0]!;
    expect(s.eventDeck.drawnSeason?.[drawn.cardId]).toBe(3);
  });
});
