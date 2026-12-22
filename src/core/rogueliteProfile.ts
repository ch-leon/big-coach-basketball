import { MICK_CARD, mickCardEarned } from '../data/mickDerby';
import type { IndividualChallengeRecord } from '../data/individualChallenges';
import type { RogueliteCareer } from '../data/roguelite';
import { deckCards, deckVersion, hasVersionedDeck, openingIdFor } from '../data/rogueliteDeck';
import { browserStorage, careerNamespace, type StorageLike } from './storage/local';
import type { GameState } from './state';
import { ACADEMY_CLUB_KEY, ACADEMY_PIN_KEY, ROGUELITE_CARD_PREFIX } from './storageKeys';

export function openingLibrary(storage = browserStorage(), deck = 0): string[] {
  if (careerNamespace() !== null || !storage) return [];
  try {
    return [...deckCards(deck, 'library').map(def => def.id), MICK_CARD].filter(id => storage.getItem(ROGUELITE_CARD_PREFIX + id) === '1');
  } catch { return []; }
}

/** Only definitions in the original pack can become opening discoveries. */
export function openingDiscoveries(career: RogueliteCareer): string[] {
  if (!career.libraryEarned) return [];
  const deck = deckVersion({ roguelite: career });
  return career.opening.pack.map(card => card.cardId)
    .filter(id => openingIdFor(deck, id) && openingIdFor(deck, id, true));
}

/** Each discovery has its own key, so two careers can bank without replacing each other's discoveries. */
export function reconcileRogueliteLibrary(career: RogueliteCareer | undefined, storage: StorageLike | null,
  records?: readonly IndividualChallengeRecord[]): boolean {
  if (!career || careerNamespace() !== null) return true;
  const earned = openingDiscoveries(career);
  if (mickCardEarned(career.mick, records)) earned.push(MICK_CARD);
  if (!earned.length) return true;
  if (!storage) return false;
  try {
    for (const id of earned) {
      const key = ROGUELITE_CARD_PREFIX + id;
      if (storage.getItem(key) !== '1') storage.setItem(key, '1');
      if (storage.getItem(key) !== '1') return false;
    }
    return true;
  } catch { return false; }
}

function profileFlag(key: string, storage = browserStorage()): boolean {
  if (careerNamespace() !== null) return false;
  try { return storage?.getItem(key) === '1'; } catch { return false; }
}

export const academyClubUnlocked = (): boolean => profileFlag(ACADEMY_CLUB_KEY);
export const academyGoalPinned = (): boolean => !academyClubUnlocked() && profileFlag(ACADEMY_PIN_KEY);

export function pinAcademyGoal(pinned: boolean): boolean {
  const storage = browserStorage();
  if (careerNamespace() !== null || !storage || academyClubUnlocked()) return false;
  try {
    if (pinned) storage.setItem(ACADEMY_PIN_KEY, '1');
    else storage.removeItem(ACADEMY_PIN_KEY);
    return profileFlag(ACADEMY_PIN_KEY, storage) === pinned;
  } catch { return false; }
}

/** Only called on accepted save bytes or a validated load. The receipt survives a profile write failure. */
export function reconcileRogueliteProfile(state: GameState, storage: StorageLike | null): boolean {
  if (!state.roguelite || careerNamespace() !== null) return true;
  if (state.roguelite.deckVersion !== undefined && (!hasVersionedDeck(state) || !state.cardWeek
    || !state.competitions?.leagueCareer || (state.roguelite.libraryEarned && !state.history.some(row => row.league)))) return false;
  const librarySaved = reconcileRogueliteLibrary(state.roguelite, storage, state.competitions?.individualChallenges);
  if (state.roguelite.startingClub !== 'local' || !state.history.some(row => row.review?.academy?.met)) return librarySaved;
  if (!storage) return false;
  try {
    if (storage.getItem(ACADEMY_CLUB_KEY) !== '1') storage.setItem(ACADEMY_CLUB_KEY, '1');
    if (storage.getItem(ACADEMY_CLUB_KEY) !== '1') return false;
    if (storage.getItem(ACADEMY_PIN_KEY) !== null) storage.removeItem(ACADEMY_PIN_KEY);
    return librarySaved;
  } catch { return false; }
}
