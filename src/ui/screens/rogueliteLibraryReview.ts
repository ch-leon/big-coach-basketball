import { openingDiscoveries, openingLibrary } from '../../core/rogueliteProfile';
import { getActiveSlot, retryRogueliteProfile } from '../../core/save';
import { getState, stateInstallation, type GameState, type SeasonRecord } from '../../core/state';
import { careerNamespace } from '../../core/storage/local';
import { OPENING_LIBRARY_PICKS } from '../../data/roguelite';
import { cardFor, deckVersion, hasVersionedDeck } from '../../data/rogueliteDeck';
import { button, el } from '../dom';
import { ROTATE_ON_CLASS } from '../orientation';

/** A season close earns the pack. Its individual profile writes may still be pending. */
export function libraryReview(entry: SeasonRecord, retryAwards: () => void, view: 'season' | 'dismissal' = 'season') {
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

  function refresh(attempted: boolean): number {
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
    return count;
  }
  const saved = refresh(false);
  const node = el('section', { attrs: { 'data-library-review': '', 'aria-label': 'Card library' } },
    el('div', { class: 'nrl-label', text: 'Card library' }), status, retry,
    view === 'dismissal' ? list : el('details', {}, el('summary', { text: 'View opening cards' }), list));
  return { node, refresh, saved, total: ids.length };
}

/** The final board decision blocks History. Keep the first season's receipt reachable here too. */
export function addDismissalLibrary(state: GameState, content: HTMLElement, note: HTMLElement, actions: HTMLElement): void {
  if (!state.sacked || !state.roguelite?.libraryEarned || state !== getState()) return;
  const first = state.history.find(row => row.season === 1);
  if (!first) return;
  const slot = getActiveSlot();
  const installation = stateInstallation();
  const current = () => slot === getActiveSlot() && installation === stateInstallation() && careerNamespace() === null;
  const library = libraryReview(first, () => {
    if (!library?.node.isConnected || !current()) return;
    // The dismissal was committed before opening the dialog. Only retry the profile from durable bytes.
    retryRogueliteProfile();
    if (library.refresh(true) === library.total) library.node.focus();
  }, 'dismissal');
  if (!library) return;

  note.textContent = `Slot ${slot} is kept. Bring up to ${OPENING_LIBRARY_PICKS} saved cards to a new Roguelite club.`;
  const result = el('div', { class: 'nrl-sacked-result', attrs: { role: 'region', 'aria-label': 'Club result' } },
    ...Array.from(content.children));
  for (const panel of [result, library.node]) {
    panel.setAttribute('data-sacked-panel', '');
    panel.tabIndex = 0;
  }
  content.setAttribute('aria-modal', 'true');
  content.replaceChildren(result);
  const label = (count: number) => `Cards · ${count}/${library.total} saved`;
  const toggle = button(label(library.saved), () => {
    if (!toggle.isConnected || !current()) return;
    const show = !library.node.isConnected;
    const count = library.refresh(false);
    toggle.textContent = show ? 'Back to result' : label(count);
    toggle.setAttribute('aria-expanded', String(show));
    const panel = show ? library.node : result;
    content.replaceChildren(panel, actions);
    panel.scrollTop = 0;
    (show ? library.node : toggle).focus();
  }, { class: 'nrl-btn-outline' });
  toggle.setAttribute('data-sacked-library', '');
  toggle.setAttribute('aria-expanded', 'false');
  actions.prepend(toggle);
}

/** When resuming a dismissed club, the dock mounts after the dialog. Keep Tab inside either panel. */
export function focusDismissalLibrary(content: HTMLElement): () => void {
  const panel = content.querySelector<HTMLElement>('[data-sacked-panel]');
  if (!panel) return () => {};
  const trap = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || !content.isConnected || document.documentElement.classList.contains(ROTATE_ON_CLASS)) return;
    const order = Array.from(content.querySelectorAll<HTMLElement>('[data-sacked-panel], button:not([hidden]):enabled'));
    const i = order.findIndex(item => item === document.activeElement);
    const next = i < 0 ? (event.shiftKey ? order.length - 1 : 0) : (i + (event.shiftKey ? -1 : 1) + order.length) % order.length;
    event.preventDefault();
    order[next]?.focus();
  };
  document.addEventListener('keydown', trap, true);
  panel.focus();
  return () => document.removeEventListener('keydown', trap, true);
}
