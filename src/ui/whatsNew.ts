import { APP_VERSION, CHANGELOG, releaseNotice } from '../content/releases';
import { browserStorage } from '../core/storage/local';
import { LAST_SEEN_VERSION_KEY } from '../core/storageKeys';
import { activeScreen, button, closeModal, dialogOpen, el, getRoot, openModal } from './dom';
import { MATCH_ACTIVE_CLASS } from './updatePrompt';

function notice() {
  try {
    const storage = browserStorage();
    if (!storage) return;
    const result = releaseNotice(storage.getItem(LAST_SEEN_VERSION_KEY));
    if (result.kind === 'baseline') storage.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION);
    return result;
  } catch { return; } // Blocked storage must never interrupt boot.
}

function bullets(lines: readonly string[]) {
  return el('ul', {}, ...lines.map(text => el('li', { text })));
}

function history(): void {
  openModal(el('div', {}, el('h2', { text: 'All changes' }),
    ...CHANGELOG.map(entry => el('section', {},
      el('h3', { text: entry.version + ' · ' + entry.date }),
      bullets([...entry.bullets, ...(entry.details ?? [])])))),
  { class: 'nrl-release-notes', region: true, closeButton: true });
}

export function changesRow() {
  return el('div', { class: 'nrl-audio-row nrl-audio-btnrow' },
    button('See all changes', history, { class: 'nrl-btn-outline nrl-all-changes' }));
}

/** Read at the title so a new install has a baseline even before choosing a club. */
export function initReleaseNotes(): void {
  if (notice()?.kind !== 'show') return;
  // League choice and the expansion intro can precede the tutorial. Wait for
  // the career to finish guidance before watching for a free dialog slot.
  pending = true;
}

let pending = false;

export function afterGuidance(): void {
  if (!pending) return;
  pending = false;
  const check = (): void => {
    if (dialogOpen() || activeScreen() || document.body.classList.contains(MATCH_ACTIVE_CLASS)
      || document.querySelector('.nrl-update-toast, .nrl-tutorial, .nrl-toast, [data-expansion-intro]')) return;
    observer.disconnect();
    const result = notice();
    if (result?.kind !== 'show') return;
    const { entry, earlier } = result;
    const card = el('div', {}, el('h2', { text: "What's new in " + entry.version }), bullets(entry.bullets));
    if (earlier) card.append(button(`and ${earlier} earlier update${earlier === 1 ? '' : 's'}`, history, { class: 'nrl-btn-outline' }));
    card.append(button('OK', closeModal, { class: 'nrl-btn-primary' }));
    openModal(card, { class: 'nrl-release-notes nrl-whats-new' });
    try { browserStorage()?.setItem(LAST_SEEN_VERSION_KEY, APP_VERSION); } catch { /* storage full */ }
  };
  const observer = new MutationObserver(check);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  observer.observe(getRoot(), { childList: true, subtree: true });
  requestAnimationFrame(check);
}
