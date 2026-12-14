import { afterEach, expect, it, vi } from 'vitest';
import { __setStorage, __unlockSaves, importSave, setActiveSlot, writeSlot } from '../../src/core/save';
import { getState, loadState, type GameState } from '../../src/core/state';
import { openingLibrary, reconcileRogueliteLibrary } from '../../src/core/rogueliteProfile';
import { ROGUELITE_CARD_PREFIX } from '../../src/core/storageKeys';
import { CARD_WEEK, CARDS, DECREES } from '../../src/data/cards';
import { OPENING_CARD_DEFS } from '../../src/data/roguelite';
import { cardFor, deckCards, deckVersion, drawWeights, hasVersionedDeck } from '../../src/data/rogueliteDeck';
import { captureCardSession, cardHandView, cardOfferView, drawOffer, openingCardAction, openingCardView,
  plantCard, playCard, playChosenCard, playPickCard, rerollPick, takeCard } from '../../src/systems/cardWeek';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { stubLocalStorage } from '../commercial/memStorage';

// Exercise all the real paths before the first playable release. Mock the
// additive list alone so this fixture also survives later catalogue changes.
vi.mock('../../src/data/rogueliteSets', () => {
  const cash = { kind: 'cash', family: 'Special', type: 'Cash', tier: 'common', weight: 8, amount: 3000 };
  return { ROGUELITE_SETS: [
    { version: 1, sources: ['founding', 'match', 'library'], cards: [{ ...cash, id: 'testGrant', title: 'Grant' }] },
    { version: 2, sources: ['match'], cards: [{ ...cash, id: 'testWeekly', title: 'Weekly' }] },
  ] };
});

const options = { clubName: 'Riverside', seed: 35, roguelite: true };
const start = (seed: number, extra = {}) => prepareLeagueCareer({ ...options, seed, ...extra });

function ok<T>(result: T | string): T {
  if (typeof result === 'string') throw new Error(result);
  return result;
}

afterEach(() => {
  __setStorage(null);
  setActiveSlot(1);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps the base data intact, including the 37 founding candidates and six Decrees', () => {
  expect([CARDS.length, OPENING_CARD_DEFS.length, DECREES.length]).toEqual([55, 37, 6]);
  expect(deckCards(1, 'founding')).toHaveLength(38);
  expect(deckCards(2, 'library')).toHaveLength(38);
  expect(deckCards(2, 'match')).toHaveLength(51);
  expect(deckCards(2, 'decree')).toEqual(DECREES);
  expect(deckCards(9999, 'match')).toEqual(deckCards(0, 'match'));
  const cash = deckCards(2, 'match').filter(c => c.kind === 'cash');
  const weights = drawWeights(2, cash)!;
  expect(cash.reduce((total, c) => total + weights.get(c)!, 0)).toBeCloseTo(8);
  expect(drawWeights(0, CARDS)).toBeUndefined();
});

it('pins the chosen release before the first roll and preserves real old packs and RNG', async () => {
  for (const startingClub of ['local', 'academy'] as const) {
    const original = await start(45, { startingClub, deckVersionForQA: 0 });
    const state = await start(45, { startingClub, deckVersionForQA: 1 });
    expect(hasVersionedDeck(original)).toBe(false);
    expect(deckVersion(state)).toBe(1);
    expect(cardFor(state, 'testGrant')).toBeDefined();
    expect(cardFor(state, 'testWeekly')).toBeUndefined();
    for (const run of [state, original]) {
      const result = importSave(JSON.stringify(run));
      if (!result.ok) throw new Error(result.message);
      expect(result.state).toEqual(run);
      expect(drawOffer(result.state)).toEqual(drawOffer(run));
      expect(result.state.roguelite?.opening.pack).toHaveLength(8);
    }
    expect(state.rngSeed).toBe(original.rngSeed);
    expect(state.squad).toEqual(original.squad);
    expect(state.league).toEqual(original.league);
    expect(state.money).toEqual(original.money);
    expect(state.cardWeek?.rng).toBe(original.cardWeek?.rng);
    expect(drawOffer(state, 'starter')).toEqual(drawOffer(original, 'starter'));
    expect(drawOffer(state, 'decree')).toEqual(drawOffer(original, 'decree'));
  }
});

it('plays a real founding card, banks it only after the season and respects library entitlement', async () => {
  const store = stubLocalStorage();
  let state = await start(1);
  for (let seed = 2; seed <= 40 && !state.roguelite!.opening.pack.some(c => c.cardId === 'testGrant'); seed++) state = await start(seed);
  const career = state.roguelite!;
  const grant = career.opening.pack.find(card => card.cardId === 'testGrant')!;
  expect(grant).toBeDefined();
  expect(openingCardView(state, grant, 0).title).toBe('Grant');
  expect(reconcileRogueliteLibrary(career, store)).toBe(true);
  expect(store.writes).toEqual([]);
  career.opening.confirmed = true;
  career.opening.remaining = ['testGrant'];
  const { state: after, money } = ok(openingCardAction(state, 'testGrant', 'play'));
  expect(money).toMatchObject([{ amount: 3000 }]);
  expect(importSave(JSON.stringify(after))).toMatchObject({ ok: true });
  expect(typeof openingCardAction(after, 'testGrant', 'play')).toBe('string');
  expect(reconcileRogueliteLibrary({ ...career, libraryEarned: true }, store)).toBe(true);
  expect(openingLibrary(store)).not.toContain('testGrant');
  expect(openingLibrary(store, 1)).toContain('testGrant');
  store.setItem(ROGUELITE_CARD_PREFIX + 'testWeekly', '1');
  expect(openingLibrary(store, 2)).not.toContain('testWeekly');
  const next = await start(100);
  expect(next.roguelite!.opening.library.map(c => c.cardId)).toContain('testGrant');
  expect(importSave(JSON.stringify(next)).ok).toBe(true);
  for (const change of [{ deckVersionForQA: 0 }, { mickPreset: 'thin' }, { mickPreset: 'ready' }, { pinnedPlaytest: true }, { pack: 'uk' }]) {
    const control = await start(100, change);
    expect(hasVersionedDeck(control)).toBe(false);
    expect(cardFor(control, 'testGrant')).toBeUndefined();
    expect(control.roguelite!.opening.library.map(c => c.cardId)).not.toContain('testGrant');
  }
  expect(store.getItem(ROGUELITE_CARD_PREFIX + 'testGrant')).toBe('1');
});

it('round-trips a weekly keep, its hand and an upgrade, and refuses a forged source or release', async () => {
  const state = await start(15);
  const waiting = ok(plantCard(state, 'testWeekly'));
  expect(cardOfferView(waiting).cards[0]?.title).toBe('Weekly');
  const taken = ok(takeCard(waiting, 0));
  expect(importSave(JSON.stringify(taken)).ok).toBe(true);
  const { state: played, money } = ok(playCard(taken, 0));
  expect(money).toMatchObject([{ amount: 3000 }]);
  const { state: again, money: second } = ok(playPickCard(ok(plantCard(played, 'testWeekly')), 0));
  expect(second).toMatchObject([{ amount: 3000 * CARD_WEEK.CASH_FACTOR[2] }]);
  expect(importSave(JSON.stringify(again)).ok).toBe(true);
  for (const live of [waiting, taken, played, again]) {
    for (const deckVersion of [undefined, 0, 1, 3, -1, '2']) {
      expect(importSave(JSON.stringify({ ...live, roguelite: { ...live.roguelite, deckVersion } })).ok).toBe(false);
    }
  }
  const wrong = structuredClone(state);
  const fake = { kind: 'cash', cardId: 'testWeekly' } as const;
  wrong.roguelite!.opening.library.push(fake);
  expect(importSave(JSON.stringify(wrong)).ok).toBe(false);
  expect(openingCardView(wrong, fake, 0).refusal).toBeTruthy();
  const ordinary = await start(15, { roguelite: false, cardWeek: true });
  const management = await start(15, { roguelite: false });
  for (const other of [ordinary, management]) {
    expect(typeof plantCard(other, 'testWeekly')).toBe('string');
    const stale = { ...other, cardWeek: taken.cardWeek! };
    expect(importSave(JSON.stringify(stale)).ok).toBe(false);
    expect(cardHandView(stale)).toEqual([]);
    expect(typeof playCard(stale, 0)).toBe('string');
    expect(typeof playPickCard({ ...other, cardWeek: waiting.cardWeek! }, 0)).toBe('string');
  }
});

it('refuses a stale session or failed write before publishing a spend, keep or reroll', async () => {
  const storage = stubLocalStorage();
  __setStorage(storage);
  __unlockSaves();
  setActiveSlot(1);
  const state: GameState = ok(plantCard(await start(18), 'testWeekly'));
  loadState(state);
  const session = captureCardSession();
  expect(session()).toBe(true);
  setActiveSlot(2);
  expect(session()).toBe(false);
  setActiveSlot(1);
  loadState(structuredClone(state));
  expect(session()).toBe(false);
  const before = getState();
  const regular = await start(18, { roguelite: false, cardWeek: true });
  expect(writeSlot(1, { ...regular, cardWeek: before.cardWeek! }, null)).toBe(false);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(storage.setItem).mockImplementation(() => { throw new Error('quota'); });
  expect(playChosenCard('pick', 0)).toMatchObject({ ok: false, reason: expect.stringMatching(/saved/) });
  expect(rerollPick()).toMatchObject({ ok: false, reason: expect.stringMatching(/saved/) });
  expect(getState()).toBe(before);
  expect(getState()).toEqual(state);
  expect(storage.map.size).toBe(0);
});
