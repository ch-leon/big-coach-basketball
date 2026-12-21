import { bus } from '../../core/events';
import { getState } from '../../core/state';
import { CARD_WEEK } from '../../data/cards';
import { captureCardSession, cardHandView, discardHeldCard, pickBlocked, playCard, playChosenCard } from '../../systems/cardWeek';
import { ensureCardStyles, handCountText } from '../cardWeek';
import { cardAction, cardActionPrice, cardFacts, cardProblem, cardTargetRows, cardWeekFaceView } from '../cardWeekPresentation';
import { miniCard, priceBadge } from '../cards';
import { openCardPlayReview } from '../cardPlayReview';
import { iceBathsMotion } from '../weeklyFatigue';
import { button, closeModal, el, openModal } from '../dom';

export function openCardHand(): void {
  const currentSession = captureCardSession();
  if (!getState().cardWeek) return;
  ensureCardStyles();
  const heading = el('h2', { text: 'Hand', attrs: { id: 'nrl-card-hand-title', tabindex: '-1' } });
  const close = button('✕', closeModal, { class: 'nrl-screen-x' });
  close.setAttribute('aria-label', 'Close');
  const scroll = el('div', { class: 'nrl-pick-scroll' });
  const choices = el('div', { class: 'nrl-card-hand-choices', attrs: { 'aria-label': 'Cards in hand', role: 'group' } });
  const bar = el('footer', { class: 'nrl-pick-bar' });
  const screen = el('section', {
    class: 'nrl-card-pick nrl-card-hand-open',
    attrs: { 'data-card-hand-open': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': heading.id },
  }, el('header', { class: 'nrl-card-head' }, heading, close), scroll, choices, bar);

  let selected = 0;
  let problem = '';
  let outcome = '';

  const render = (): void => {
    if (!currentSession()) return;
    const state = getState();
    const hand = cardHandView(state);
    const face = hand.find(card => card.index === selected) ?? hand[0];
    selected = face?.index ?? 0;
    scroll.replaceChildren();
    choices.replaceChildren();
    choices.hidden = !face;
    bar.replaceChildren();
    if (outcome) scroll.append(el('p', { class: 'nrl-card-outcome', text: outcome, attrs: { role: 'status' } }));
    if (problem) scroll.append(el('p', { class: 'nrl-card-problem', text: problem, attrs: { role: 'alert' } }));
    if (!face) {
      scroll.append(el('p', { text: 'Take cards to keep them here.' }));
      bar.append(el('p', { class: 'nrl-pick-counts', text: handCountText(state) }));
      return;
    }

    const apply = (action: 'play' | 'discard', targetId?: string): boolean => {
      if (!currentSession()) return false;
      const before = getState();
      const result = action === 'play' ? playChosenCard('hand', face.index, targetId, undefined, face.selectionKey) : discardHeldCard(face.index);
      problem = result.ok ? '' : result.reason;
      outcome = result.ok ? result.outcome : '';
      scroll.scrollTop = 0;
      render();
      heading.focus({ preventScroll: true });
      if (result.ok && action === 'play' && face.cardId === 'iceBaths') iceBathsMotion(before, getState());
      return result.ok;
    };

    const large = cardFacts(face);
    const detail = el('div', { class: 'nrl-card-hand-detail', attrs: { 'data-hand-card': face.cardId } }, large);
    scroll.append(detail);
    const rows = cardTargetRows(state, face);
    detail.append(el('div', { class: 'nrl-card-hand-context' },
      el('p', { class: 'nrl-card-hint', text: face.hint }),
      ...(rows.length ? [
        el('h3', { text: 'Who it suits' }),
        el('ul', {}, ...rows.slice(0, 4).map(row => el('li', {}, el('bdi', { text: row.name }), row.label ? ` · ${row.label}` : ''))),
      ] : [])));
    for (const card of hand) {
      const mini = miniCard(cardWeekFaceView(card, null), { selected: card.index === selected, onSelect: () => {
        selected = card.index;
        problem = '';
        outcome = '';
        render();
        scroll.scrollTop = 0;
        choices.querySelector<HTMLElement>(`[data-hand-select="${selected}"]`)?.focus({ preventScroll: true });
      } });
      mini.setAttribute('data-hand-select', String(card.index));
      choices.append(mini);
    }
    for (let i = hand.length; i < CARD_WEEK.HAND_CAP; i++) {
      choices.append(el('span', { class: 'nrl-card-hand-slot', attrs: { 'aria-hidden': 'true' } }));
    }

    const blocked = pickBlocked(state);
    const play = cardAction('Play', () => {
      if (face.targets || face.drillPairs || face.preparation || face.expenses || face.kind === 'player') {
        openCardPlayReview(state, face, id => playCard(state, face.index, id), id => apply('play', id), screen, large);
      } else apply('play');
    }, face.refusal, true);
    play.setAttribute('data-hand-play', String(face.index));
    const discard = cardAction('Discard', () => apply('discard'), blocked);
    discard.setAttribute('data-hand-discard', String(face.index));
    const reason = face.refusal ?? blocked;
    bar.append(el('div', { class: 'nrl-pick-bar-row' },
      el('span', { class: 'nrl-pick-counts', text: handCountText(state) }),
      el('div', { class: 'nrl-pick-actions' }, priceBadge(cardActionPrice(face), 'long'), discard, play)),
    ...(reason ? [cardProblem(reason)] : []));
  };

  screen.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    closeModal();
  });
  const unsubscribe = bus.on('state:changed', render);
  openModal(screen, { fullScreen: true, onRemove: unsubscribe });
  render();
  heading.focus();
}
