import { advanceInProgress } from '../core/advance';
import { bus } from '../core/events';
import { getState, type GameState } from '../core/state';
import { cardFor } from '../data/rogueliteDeck';
import { CARD_WEEK, type CardFamily } from '../data/cards';
import { cardHandView, pickBlocked } from '../systems/cardWeek';
import { leagueSeasonView } from '../systems/leagueSeasonView';
import { boosterMatch } from '../systems/matchBoosters';
import { sponsorProgressLine } from '../systems/sponsorDeals';
import { fmtMoney } from '../utils/money';
import { ensureCardStyles, handCountText, openCardPick, picksWaitingText } from './cardWeek';
import { cardWeekFaceView } from './cardWeekPresentation';
import { CARD_FAMILY_COLOURS, cardBack, miniCard } from './cards';
import { el } from './dom';
import { openCardHand } from './screens/cardHand';
import { openInPlaySheet } from './screens/cards';

function nextPickText(state: GameState): string {
  const view = leagueSeasonView(state);
  const next = view?.fixtures.find(({ fixture, instance, slot, stageKind, status }) =>
    instance.id === view.instance.id && (stageKind === 'league' || stageKind === 'knockout')
    && slot !== null && slot >= state.week && status === 'scheduled'
    && (fixture.homeId === state.clubId || fixture.awayId === state.clubId));
  if (!next) return 'Next pick after the next League match';
  return `Next pick after ${next.stageKind === 'league' ? `R${next.fixture.round}` : next.stageLabel}`;
}

export function createCardWeekTray(): { el: HTMLElement; refresh(): void; destroy(): void } | undefined {
  if (!getState().cardWeek) return;
  ensureCardStyles();
  if (!document.getElementById('nrl-card-tray-styles')) {
    document.head.append(el('style', { text: CARD_TRAY_CSS, attrs: { id: 'nrl-card-tray-styles' } }));
  }

  const pickLabel = el('span', { class: 'nrl-tray-pick-label' });
  const pickCount = el('span', { class: 'nrl-tray-badge' });
  const pick = el('button', {
    class: 'nrl-tray-picks', attrs: { type: 'button', 'data-tray-picks': '', 'aria-haspopup': 'dialog' },
    onClick: () => { openCardPick(); },
  }, el('span', { class: 'nrl-tray-backs', attrs: { 'aria-hidden': 'true' } }, cardBack('mini'), cardBack('mini')),
  pickLabel, pickCount);

  const countLabel = el('span', { class: 'nrl-tray-hand-count' });
  const fan = el('span', { class: 'nrl-tray-fan', attrs: { 'aria-hidden': 'true' } });
  const hand = el('button', {
    class: 'nrl-tray-hand', attrs: { type: 'button', 'data-tray-hand': '', 'aria-haspopup': 'dialog' }, onClick: openCardHand,
  }, countLabel, fan);

  const inPlay = el('button', {
    class: 'nrl-tray-in-play', attrs: { type: 'button', 'data-tray-in-play': '' }, onClick: openInPlaySheet,
  });
  const tray = el('section', { class: 'nrl-card-tray', attrs: { 'data-card-tray': '', 'aria-label': 'Card Week' } },
    pick, hand, inPlay);

  const render = (state: GameState): void => {
    const cw = state.cardWeek;
    tray.toggleAttribute('data-card-career', !!cw);
    if (!cw) return;
    const waiting = cw.offers.length;
    const why = pickBlocked(state) ?? (advanceInProgress() ? 'Finish the current week first.' : null);
    pickCount.hidden = !waiting;
    pickCount.textContent = String(waiting);
    pick.toggleAttribute('data-waiting', waiting > 0);
    pick.disabled = !waiting || why !== null;
    pickLabel.textContent = waiting ? why ?? 'Pick cards' : why ?? nextPickText(state);
    pick.setAttribute('aria-label', waiting ? [picksWaitingText(waiting, cw.starterLeft), why].filter(Boolean).join('. ') : pickLabel.textContent);
    countLabel.textContent = handCountText(state);
    hand.setAttribute('aria-label', `${countLabel.textContent}. Open hand`);
    const faces = new Map(cardHandView(state).map(face => [face.index, face]));
    fan.replaceChildren(...Array.from({ length: CARD_WEEK.HAND_CAP }, (_, index) => {
      const face = faces.get(index);
      return el('span', { class: 'nrl-tray-slot', attrs: { 'data-tray-slot': String(index) } }, ...(face ? [miniCard(cardWeekFaceView(face, null))] : []));
    }));

    const decree = cw.decree?.season === state.season ? cardFor(state, cw.decree.id) : undefined;
    const deal = cw.sponsorDeal;
    const sponsor = deal && cardFor(state, deal.cardId);
    const boosts = cw.matchBoosters?.length ?? 0;
    const prep = cw.preparation?.season === state.season && cardFor(state, cw.preparation.cardId);
    const match = boosterMatch(state);
    const opening = state.roguelite?.opening;
    const chip = (family: CardFamily, text: string) =>
      el('span', { class: 'nrl-tray-chip', text, attrs: { 'data-family': family } });
    inPlay.replaceChildren(
      el('strong', { class: 'nrl-tray-in-play-label', text: 'In play' }),
      chip('Special', decree ? `Decree · ${decree.title}` : 'No Decree'),
      chip('Club', deal && sponsor ? `${sponsor.title} · ${fmtMoney(deal.payout)}` : 'No deal'),
      chip('Matchday', boosts ? `${boosts} ${boosts === 1 ? 'booster' : 'boosters'} for the next match`
        : match ? 'No boosters for the next match' : 'No boosters'),
      ...(prep && prep.kind === 'preparation' ? [chip('Matchday', prep.title)] : []),
      ...(opening?.confirmed && opening.remaining.length ? [chip('Club', `${opening.remaining.length} opening cards`)] : []),
    );
    inPlay.title = [sponsorProgressLine(state), match?.label].filter(Boolean).join(' · ');
  };
  render(getState());
  const unsubscribe = bus.on('state:changed', render);
  return { el: tray, refresh: () => render(getState()), destroy: () => { unsubscribe(); tray.remove(); } };
}

const CARD_TRAY_CSS = `
.nrl-card-tray {
  display: grid; grid-template-columns: minmax(58px, 6.5rem) max-content minmax(78px, 13rem);
  justify-content: center; gap: clamp(4px, 2vw, 16px); align-items: center;
  padding: 3px 0 6px; min-width: 0;
}
.nrl-card-tray[hidden], .nrl-card-tray:not([data-card-career]) { display: none; }
.nrl-card-tray > button {
  pointer-events: auto; min-height: 44px; min-width: 44px; padding: 0; border: 0;
  border-radius: 8px; color: var(--nrl-text); background: none; cursor: pointer;
  font: 600 .75rem/1.12 var(--nrl-f-label);
}
.nrl-card-tray > button:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 2px; }
.nrl-card-tray > button:disabled { cursor: default; }
.nrl-tray-picks { position: relative; display: grid; align-items: end; justify-items: center; height: 100%; }
.nrl-tray-backs { position: absolute; left: 50%; bottom: 4px; translate: -50% 0; width: 62px; height: 86px; }
.nrl-tray-backs > .nrl-cardpart { position: absolute; inset: 0; }
.nrl-tray-backs > .nrl-cardpart:first-child { transform: translateX(-5px) rotate(-8deg); }
.nrl-tray-picks[data-waiting] .nrl-tray-backs > :last-child { box-shadow: 0 0 12px 2px var(--nrl-accent); }
.nrl-tray-pick-label, .nrl-tray-hand-count {
  z-index: 1; width: fit-content; max-width: 100%; box-sizing: border-box; padding: 3px 6px;
  border-radius: 5px; background: var(--nrl-ink); overflow-wrap: anywhere;
}
.nrl-tray-badge {
  position: absolute; top: 1px; left: calc(50% + 14px); z-index: 2; display: grid; place-items: center;
  min-width: 22px; height: 22px; border-radius: 22px; background: var(--nrl-accent); color: var(--nrl-ink);
  font: 700 .75rem/1 var(--nrl-f-num);
}
.nrl-tray-badge[hidden] { display: none; }
.nrl-tray-hand { display: grid; justify-items: center; }
.nrl-tray-fan { display: flex; justify-content: center; align-items: end; padding: 1px 6px 3px; }
.nrl-tray-slot {
  display: grid; flex: none; width: 62px; height: 86px; border-radius: 9px; box-sizing: border-box;
  background: var(--nrl-ink); box-shadow: inset 0 0 0 1px var(--nrl-outline);
}
.nrl-tray-slot:empty { border: 1px dashed var(--nrl-outline); box-shadow: none; background: rgba(5, 7, 13, .7); }
.nrl-tray-slot + .nrl-tray-slot { margin-inline-start: -11px; }
.nrl-tray-slot > .nrl-cardpart { max-height: 100%; overflow: hidden; }
.nrl-tray-slot:first-child { rotate: -8deg; translate: 0 3px; }
.nrl-tray-slot:nth-child(2) { rotate: -4deg; }
.nrl-tray-slot:nth-child(4) { rotate: 4deg; }
.nrl-tray-slot:nth-child(5) { rotate: 8deg; translate: 0 3px; }
.nrl-card-tray .nrl-tray-in-play {
  display: grid; justify-items: start; gap: 2px; text-align: start; padding: 4px 6px;
  background: var(--nrl-ink); box-shadow: inset 0 0 0 1px var(--nrl-line);
}
.nrl-tray-in-play-label { text-transform: uppercase; letter-spacing: .06em; }
.nrl-tray-chip { padding-inline-start: 5px; border-inline-start: 2px solid var(--nrl-outline); overflow-wrap: anywhere; }
${Object.entries(CARD_FAMILY_COLOURS).map(([family, colour]) =>
  `.nrl-tray-chip[data-family="${family}"] { border-color: ${colour}; }`).join('\n')}
@media (max-height: 420px), (max-width: 560px) {
  .nrl-tray-slot, .nrl-tray-backs { zoom: .67; }
  .nrl-tray-slot + .nrl-tray-slot { margin-inline-start: -14px; }
  .nrl-tray-pick-label { padding-inline: 3px; }
}
@media (max-width: 380px) {
  .nrl-card-tray { grid-template-columns: minmax(52px, .8fr) max-content minmax(72px, 1fr); gap: 3px; }
  .nrl-tray-slot + .nrl-tray-slot { margin-inline-start: -18px; }
}
/* A short pitch sheet scrolls as a whole so the header and fatigue forecast
   cannot use up the space the tray leaves for the lineup. */
@media (max-height: 450px), (max-width: 560px) {
  #ui-root:has(.nrl-card-tray[data-card-career]:not([hidden])) > .nrl-lineup {
    overflow-y: auto; overscroll-behavior: contain;
  }
  #ui-root:has(.nrl-card-tray[data-card-career]:not([hidden])) > .nrl-lineup > .nrl-lineup-body { flex: 1 0 auto; }
  #ui-root:has(.nrl-card-tray[data-card-career]:not([hidden]))
    .nrl-lineup :is(.nrl-lineup-field, .nrl-side-cards, .nrl-lineup-list) { overflow: visible; }
}
@media (max-width: 560px) {
  #ui-root:has(.nrl-card-tray[data-card-career]:not([hidden])) > .nrl-lineup > .nrl-lineup-body { grid-template-rows: auto auto; }
}
@media (max-height: 450px) {
  #ui-root:has(.nrl-card-tray[data-card-career]:not([hidden])) .nrl-lineup:not([data-cup-lineup]) > .nrl-weekly-fatigue-heading { order: 1; }
}
@media (orientation: portrait) {
  html.nrl-rotate-on body:not(.nrl-match-active):has(.nrl-in-play-screen) > .nrl-rotate { display: none; }
}
`;
