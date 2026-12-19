import { afterEach, expect, it, vi } from 'vitest';
import { openingLibrary, reconcileRogueliteLibrary } from '../../src/core/rogueliteProfile';
import { importSave } from '../../src/core/save';
import { setCareerNamespace } from '../../src/core/storage/local';
import { ROGUELITE_CARD_PREFIX } from '../../src/core/storageKeys';
import { OPENING_CARD_DEFS } from '../../src/data/roguelite';
import { openingCardAction } from '../../src/systems/cardWeek';
import { acceptLeagueEntry } from '../../src/systems/leagueEntry';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';

const options = { clubName: 'Local', seed: 574, roguelite: true };

afterEach(() => {
  vi.unstubAllGlobals();
  setCareerNamespace(null);
});

function profile() {
  const bytes = new Map<string, string>();
  const storage = {
    getItem: (key: string) => bytes.get(key) ?? null,
    setItem: (key: string, value: string) => { bytes.set(key, value); },
    removeItem: (key: string) => { bytes.delete(key); },
  };
  vi.stubGlobal('localStorage', storage);
  return { bytes, storage };
}

it.each(['AU', 'GB'])('deals a repeatable mixed pack with distinct, additional library cards in %s', async country => {
  const { bytes } = profile();
  const first = await prepareLeagueCareer({ ...options, pack: country === 'GB' ? 'uk' as const : 'au' as const });
  const opening = first.roguelite!.opening;
  expect(opening.pack).toHaveLength(8);
  expect(new Set(opening.pack.map(card => card.cardId)).size).toBe(8);
  expect(opening.pack.some(card => card.kind === 'player')).toBe(true);
  expect(opening.pack.some(card => card.kind === 'staff' || card.kind === 'blueprint')).toBe(true);
  expect(opening.library).toEqual([]);
  expect(first.cardWeek?.offers).toEqual([]);
  for (const def of OPENING_CARD_DEFS) bytes.set(ROGUELITE_CARD_PREFIX + def.id, '1');
  const second = await prepareLeagueCareer({ ...options, pack: country === 'GB' ? 'uk' as const : 'au' as const });
  expect(second.roguelite!.opening.pack).toEqual(opening.pack);
  expect(second.roguelite!.opening.library.length).toBeGreaterThan(3);
  expect(second.roguelite!.opening.library.some(card => opening.pack.some(drawn => drawn.cardId === card.cardId))).toBe(false);
  expect(importSave(JSON.stringify(second))).toMatchObject({ ok: true, state: second });
  expect(acceptLeagueEntry(second, { leagueId: 'au-local', previewKey: '' })).toMatchObject({ ok: false, reason: 'unavailable' });
  const ordinary = await prepareLeagueCareer({ ...options, roguelite: false, cardWeek: true });
  expect(ordinary.cardWeek?.starterLeft).toBe(3);
  expect(ordinary.roguelite).toBeUndefined();
});

it('consumes opening cards only after a legal action and banks the entire original pack once', async () => {
  const { bytes, storage } = profile();
  const state = await prepareLeagueCareer(options);
  const career = state.roguelite!;
  const card = career.opening.pack[0]!;
  expect(openingCardAction(state, card.cardId, 'discard')).toEqual(expect.any(String));
  career.opening = { ...career.opening, confirmed: true, remaining: career.opening.pack.map(item => item.cardId) };
  const out = openingCardAction(state, card.cardId, 'discard');
  if (typeof out === 'string') throw new Error(out);
  expect(out.state.roguelite!.opening.remaining).not.toContain(card.cardId);
  expect(out.state.roguelite!.opening.pack).toEqual(career.opening.pack);
  expect(reconcileRogueliteLibrary(out.state.roguelite, storage)).toBe(true);
  expect(bytes.size).toBe(0);
  const earned = { ...out.state.roguelite!, libraryEarned: true as const };
  const write = vi.spyOn(storage, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
  expect(reconcileRogueliteLibrary(earned, storage)).toBe(false);
  expect(reconcileRogueliteLibrary(earned, storage)).toBe(true);
  expect(new Set(openingLibrary(storage, career.deckVersion))).toEqual(new Set(career.opening.pack.map(item => item.cardId)));
  expect(reconcileRogueliteLibrary(earned, storage)).toBe(true);
  expect(write).toHaveBeenCalledTimes(9);
  setCareerNamespace('scratch:');
  expect(openingLibrary()).toEqual([]);
  expect(reconcileRogueliteLibrary(earned, storage)).toBe(true);
  expect(write).toHaveBeenCalledTimes(9);
});
