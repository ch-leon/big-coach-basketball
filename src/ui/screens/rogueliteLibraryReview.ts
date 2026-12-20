import { openingDiscoveries, openingLibrary } from '../../core/rogueliteProfile';
import { getState, type SeasonRecord } from '../../core/state';
import { careerNamespace } from '../../core/storage/local';
import { OPENING_LIBRARY_PICKS } from '../../data/roguelite';
import { cardFor, deckVersion, hasVersionedDeck } from '../../data/rogueliteDeck';
import { button, el } from '../dom';

/** A season close earns the pack. Its individual profile writes may still be pending. */
export function libraryReview(entry: SeasonRecord, retryAwards: () => void) {
  const state = getState();
  const closeId = entry.league?.closeId;
  if (entry.season !== 1 || !closeId || !state.cardWeek || !state.roguelite?.libraryEarned
    || !hasVersionedDeck(state) || careerNamespace() !== null
    || !state.history.some(row => row.season === 1 && row.league?.closeId === closeId)) return null;
  const ids = openingDiscoveries(state.roguelite);
  if (!ids.length) return null;

  const status = el('span', { attrs: { role: 'status' } });
  const list = el('ul');
  const retry = button('Retry saving cards', () => {
    if (!retry.hidden) retryAwards();
  }, { class: 'nrl-btn-outline' });
  retry.setAttribute('data-library-retry', '');

  function refresh(attempted: boolean): void {
    const owned = new Set(openingLibrary(undefined, deckVersion(state)));
    const count = ids.filter(id => owned.has(id)).length;
    retry.hidden = count === ids.length;
    status.textContent = `${count} of ${ids.length} opening cards confirmed in your library. `
      + (retry.hidden ? `Bring up to ${OPENING_LIBRARY_PICKS} to a new Roguelite club.`
        : attempted ? 'Check device storage and try again.' : 'Some cards still need saving.');
    list.replaceChildren(...ids.map(id => el('li', {
      text: `${cardFor(state, id)!.title} · ${owned.has(id) ? 'Saved' : 'Unconfirmed'}`,
      attrs: { 'data-library-discovery': id },
    })));
  }
  refresh(false);
  const node = el('section', { attrs: { 'data-library-review': '', 'aria-label': 'Card library' } },
    el('div', { class: 'nrl-label', text: 'Card library' }), status, retry,
    el('details', {}, el('summary', { text: 'View opening cards' }), list));
  return { node, refresh };
}
