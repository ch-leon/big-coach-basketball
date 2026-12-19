import { getState, stateInstallation, type GameState, type Player } from '../core/state';
import { button, closeModal, el, openModal } from './dom';
import { openContractsScreen } from './screens/contracts';

/**
 * Put the decision to let deals lapse in front of the coach before rollover.
 * `review` runs for Review contracts; by default it opens the Contracts sheet.
 */
export function reviewContractExpiry(state: GameState, players: readonly Player[],
  proceed: () => void, onChanged: () => void, review: () => void = () => { openContractsScreen(); }): void {
  const remaining = state.squad.length - players.length;
  const title = `${players.length} of ${state.squad.length} players will leave`;
  const installation = stateInstallation();
  const reviewButton = button('Review contracts', () => {
    if (!reviewButton.isConnected) return;
    closeModal();
    if (stateInstallation() === installation) review();
  }, { class: 'nrl-btn-primary' });
  const continueAnyway = button('Start season anyway', () => {
    if (!continueAnyway.isConnected) return;
    closeModal();
    if (stateInstallation() !== installation) return;
    if (getState() === state) proceed();
    else onChanged();
  });
  continueAnyway.setAttribute('data-contract-expiry-continue', '');
  reviewButton.setAttribute('data-contract-expiry-review', '');
  const names = el('ul', { attrs: { tabindex: '0', 'aria-label': 'Players whose deals are ending' } },
    ...players.map(({ name }) => el('li', { text: name })));
  const content = el('div', { class: 'nrl-contract-expiry', attrs: {
    role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title, 'data-contract-expiry': '',
  } },
    el('h2', { text: title }),
    el('p', { text: `Their deals end this season. Renew the players you want to keep. ${remaining} would stay under contract.` }),
    names,
    el('div', { class: 'nrl-decisions-actions' }, continueAnyway, reviewButton));
  const opener = document.activeElement;
  const modal = openModal(content, { closeButton: true, onRemove: () => {
    if (opener?.isConnected && opener instanceof HTMLElement) opener.focus();
  } });
  const dismiss = modal.querySelector<HTMLButtonElement>('.nrl-screen-x');
  modal.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeModal();
    } else if (event.key === 'Tab' && dismiss) {
      if (event.shiftKey && document.activeElement === dismiss) {
        event.preventDefault();
        reviewButton.focus();
      } else if (!event.shiftKey && document.activeElement === reviewButton) {
        event.preventDefault();
        dismiss.focus();
      }
    }
  });
  reviewButton.focus();
}
