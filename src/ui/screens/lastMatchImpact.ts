import { advanceInProgress } from '../../core/advance';
import { bus } from '../../core/events';
import { getState, setState, type GameState } from '../../core/state';
import { saveIfChanged } from '../../core/save';
import { cardFor } from '../../data/rogueliteDeck';
import { CARD_WEEK, WEEKLY_FATIGUE, weeklyFatigueInjuryTier } from '../../data/cards';
import { pickBlocked, preferredCardOffer, strikeText } from '../../systems/cardWeek';
import { sponsorProgressLine } from '../../systems/sponsorDeals';
import { lastMatchView, openCardPick, picksWaitingText, type LastMatchView } from '../cardWeek';
import { CARD_FAMILY_COLOURS, cardBack, ensureCardPartStyles } from '../cards';
import { button, closeModal, el, openModal } from '../dom';

function lastMatchPanel(view: LastMatchView | null): HTMLElement {
  const heading = el('h3', { text: 'Last match' });
  const panel = el('section', { class: 'nrl-impact-panel', attrs: { 'data-card-last-match': '' } }, heading);
  if (!view?.rows.length) {
    panel.append(el('p', { text: 'No player stats available.' }));
    return panel;
  }
  const head = el('thead', {}, el('tr', {},
    ...['Player', 'Tries', 'Breaks', 'Tackles', 'Fatigue now'].map(text => el('th', { text, attrs: { scope: 'col' } }))));
  const rows = view.rows.map(row => {
    const tier = weeklyFatigueInjuryTier(row.fatigue);
    const name = el('th', { attrs: { scope: 'row' } }, row.name, ' ',
      el('span', { class: 'nrl-impact-position', text: row.position }));
    if (row.card) name.append(' ', el('span', {
      class: 'nrl-impact-mark', attrs: { role: 'img', 'aria-label': 'Joined from a card or holds a card trait' },
    }));
    return el('tr', { attrs: { 'data-card-last-row': row.playerId } }, name,
      ...[row.tries, row.lineBreaks, row.tackles].map(value => el('td', { text: String(value) })),
      el('td', { attrs: { 'data-card-fatigue': String(row.fatigue), ...(tier ? { 'data-risk': String(tier.above) } : {}) } },
        el('span', { class: 'nrl-impact-fatigue' },
          el('span', { text: String(row.fatigue) }),
          el('span', { class: 'nrl-impact-track', attrs: { 'aria-hidden': 'true' } },
            el('span', { attrs: { style: `width:${row.fatigue / WEEKLY_FATIGUE.MAX * 100}%` } })))));
  });
  panel.append(el('table', { attrs: { 'aria-label': 'Last match player stats' } }, head, el('tbody', {}, ...rows)));
  return panel;
}

function inPlayPanel(state: GameState, view: LastMatchView | null): HTMLElement {
  const cw = state.cardWeek!;
  const decree = cw.decree?.season === state.season ? cardFor(state, cw.decree.id) : undefined;
  const sponsor = sponsorProgressLine(state);
  const names = new Map(state.squad.map(player => [player.id, player.name]));
  const lines = [
    ...(decree?.kind === 'decree' ? [el('p', {}, el('strong', { text: decree.title }), el('br'), decree.effect)] : []),
    ...(sponsor ? [el('p', { text: sponsor })] : []),
    ...(cw.matchBoosters ?? []).flatMap(booster => {
      const name = names.get(booster.playerId);
      const def = cardFor(state, booster.cardId);
      return name && def ? [el('p', { text: `${def.title} · ${name}` })] : [];
    }),
  ];
  return el('section', { class: 'nrl-impact-panel', attrs: { 'data-impact-in-play': '' } },
    el('h3', { text: 'Cards in play' }),
    ...(lines.length ? lines : [el('p', { text: 'No cards in play.' })]),
    ...(view?.rows.some(row => row.card) ? [el('p', {}, el('span', {
      class: 'nrl-impact-mark', attrs: { 'aria-hidden': 'true' },
    }), ' Joined from a card or holds a card trait')] : []));
}

/** Later dismisses the automatic prompt for the picks shown here. They stay available from the club. */
function leavePicksWaiting(): void {
  const state = getState();
  const cw = state.cardWeek;
  if (cw?.offers.some(offer => !offer.seen)) {
    setState({ cardWeek: { ...cw, seenGrant: cw.grants, offers: cw.offers.map(offer => ({ ...offer, seen: true })) } });
    saveIfChanged(getState());
  }
  closeModal();
}

export function openLastMatchImpact(
  match: { round: string; us: number; them: number; opponent: string; ladder?: string | undefined },
  onReport: () => void,
): HTMLElement | null {
  const state = getState();
  const cw = state.cardWeek;
  const offer = preferredCardOffer(state);
  if (!cw || !offer) return null;

  ensureCardPartStyles();
  ensureImpactStyles();
  const view = lastMatchView(state);
  const verdict = match.us > match.them ? 'Won' : match.us < match.them ? 'Lost' : 'Drew';
  const strikes = cw.strikes.count;
  const lastStrike = cw.strikes.log[cw.strikes.log.length - 1];
  const heading = el('h2', { text: `${verdict} ${match.us}–${match.them}`, attrs: { id: 'nrl-impact-title', tabindex: '-1' } });
  const reason = el('p', { attrs: { role: 'status' } });
  const pick = button('Pick cards ▸', () => openCardPick(), { class: 'nrl-btn-primary' });
  pick.setAttribute('data-impact-pick', '');
  const refreshPick = (): void => {
    const current = getState();
    const blocked = pickBlocked(current) ?? (advanceInProgress() ? 'Finish the current advance first.' : null)
      ?? (!preferredCardOffer(current) ? 'No picks waiting.' : null);
    pick.disabled = blocked !== null;
    reason.textContent = blocked ?? '';
    reason.hidden = blocked === null;
  };
  refreshPick();
  const later = button('Later', leavePicksWaiting, { class: 'nrl-btn-outline' });
  later.setAttribute('data-impact-later', '');
  const report = button('Report', onReport, { class: 'nrl-btn-outline' });
  const shown = offer.cards.length;
  const keeps = Math.min(shown, CARD_WEEK.PICKS[offer.kind].keep - offer.keptCardIds.length);
  const slots = CARD_WEEK.HAND_CAP - cw.hand.length;
  const screen = el('section', {
    class: 'nrl-impact',
    attrs: { 'data-last-match-impact': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': heading.id },
  },
    el('div', { class: 'nrl-impact-scroll', attrs: { tabindex: '0', role: 'region', 'aria-label': 'Match impact' } },
      el('header', {},
        el('p', { class: 'nrl-impact-label', text: `${match.round} · Full time` }),
        el('div', { class: 'nrl-impact-result' }, heading, el('span', { text: `v ${view?.opponent || match.opponent}` })),
        el('div', { class: 'nrl-impact-pills' },
          ...(match.ladder ? [el('span', { text: match.ladder })] : []),
          el('span', { attrs: { 'data-impact-strikes': '' }, text: `${strikes} ${strikes === 1 ? 'strike' : 'strikes'} this season` })),
        ...(lastStrike ? [el('p', { class: 'nrl-impact-strike-note', text: `Week ${lastStrike.week} · ${strikeText(lastStrike, false)}`
          + (lastStrike.absorbed ? ' · Strike absorbed' : '') })] : [])),
      el('div', { class: 'nrl-impact-grid' }, lastMatchPanel(view),
        el('aside', {}, inPlayPanel(state, view),
          el('section', { class: 'nrl-impact-panel' }, el('h3', { text: 'Fatigue' }),
            el('p', { text: [...WEEKLY_FATIGUE.INJURY_TIERS].reverse().map(tier => `Over ${tier.above} · injury risk ×${tier.factor}`).join('  /  ') }))))),
    el('footer', {},
      el('div', { class: 'nrl-impact-waiting' },
        el('span', { class: 'nrl-impact-stack', attrs: { 'aria-hidden': 'true' } }, cardBack('mini')),
        el('div', {}, el('strong', { text: picksWaitingText(cw.offers.length, cw.starterLeft) }),
          el('p', { text: `Shown ${shown}, keep ${keeps}. ${slots} free hand ${slots === 1 ? 'slot' : 'slots'}.` }), reason)),
      el('div', { class: 'nrl-impact-actions' }, later, report, pick)));
  screen.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    leavePicksWaiting();
  });
  const offState = bus.on('state:changed', refreshPick);
  const offWeek = bus.on('week:advanced', refreshPick);
  openModal(screen, { fullScreen: true, onRemove: () => { offState(); offWeek(); } });
  heading.focus({ preventScroll: true });
  return screen;
}

const IMPACT_STYLE = 'nrl-impact-styles';

function ensureImpactStyles(): void {
  if (document.getElementById(IMPACT_STYLE)) return;
  document.head.append(el('style', { attrs: { id: IMPACT_STYLE }, text: `
.nrl-impact {
  position: fixed; inset: 0; z-index: 59; display: flex; flex-direction: column; pointer-events: auto;
  padding: var(--nrl-safe-t) var(--nrl-safe-r) var(--nrl-safe-b) var(--nrl-safe-l);
  background: radial-gradient(ellipse at 30% 0%, #101a33, var(--nrl-ink) 75%);
  color: var(--nrl-text); font: .8125rem/1.4 var(--nrl-f-body); overflow-wrap: anywhere;
}
.nrl-impact-scroll {
  flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain;
  padding: 12px clamp(10px, 2vw, 20px);
}
:root[data-nrl-dev] .nrl-impact-scroll { padding-top: 20px; }
.nrl-impact header, .nrl-impact-grid { max-width: 960px; margin: 0 auto; }
.nrl-impact header { margin-bottom: 10px; }
.nrl-impact h2, .nrl-impact h3, .nrl-impact p { margin: 0; }
.nrl-impact h2 { font: 400 1.625rem/1.12 var(--nrl-f-display); text-transform: uppercase; }
.nrl-impact h2:focus { outline: none; }
.nrl-impact h3, .nrl-impact-label {
  font: 600 .6875rem/1.35 var(--nrl-f-num);
  color: var(--nrl-muted); letter-spacing: .08em; text-transform: uppercase;
}
.nrl-impact-result, .nrl-impact-pills { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.nrl-impact-result { margin-block: 4px 6px; }
.nrl-impact-strike-note { color: var(--nrl-text-2); font-size: .6875rem; }
.nrl-impact-pills > span {
  padding: 2px 8px; border: 1px solid var(--nrl-line-2); border-radius: 999px;
  background: var(--nrl-panel); color: var(--nrl-text-2);
}
.nrl-impact-grid, .nrl-impact aside { display: grid; gap: 8px; align-content: start; }
.nrl-impact-panel {
  min-width: 0; padding: 8px; border: 1px solid var(--nrl-line);
  border-radius: 12px; background: var(--nrl-panel);
}
.nrl-impact-panel p { margin-top: 6px; color: var(--nrl-text-2); }
.nrl-impact table { width: 100%; table-layout: fixed; border-collapse: collapse; }
.nrl-impact :is(th, td) { padding: 4px 2px; vertical-align: middle; text-align: end; }
.nrl-impact :is(th, td):first-child { text-align: start; }
.nrl-impact thead th {
  font: 500 .625rem/1.15 var(--nrl-f-num); color: var(--nrl-text-2); text-transform: uppercase;
}
.nrl-impact thead th:nth-child(2) { width: 10%; }
.nrl-impact thead th:nth-child(3) { width: 13%; }
.nrl-impact thead th:nth-child(4) { width: 15%; }
.nrl-impact thead th:last-child { width: 23%; }
.nrl-impact tbody tr { border-top: 1px solid var(--nrl-line); }
.nrl-impact tbody th { font-weight: 600; }
.nrl-impact td, .nrl-impact-position { font-family: var(--nrl-f-num); }
.nrl-impact-position { color: var(--nrl-muted); font-size: .75em; }
.nrl-impact-mark {
  display: inline-block; width: .45em; height: .45em; vertical-align: middle;
  border-radius: 50%; background: ${CARD_FAMILY_COLOURS.Squad};
}
.nrl-impact-fatigue { display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
.nrl-impact-track { width: 52%; height: 5px; border-radius: 4px; background: var(--nrl-line-2); }
.nrl-impact-track > span { display: block; height: 100%; border-radius: inherit; background: var(--nrl-pos); }
.nrl-impact td[data-risk] .nrl-impact-track > span { background: var(--nrl-neg); }
.nrl-impact td[data-risk="${WEEKLY_FATIGUE.INJURY_TIERS[0].above}"] .nrl-impact-track > span { background: var(--nrl-alert); }
.nrl-impact footer {
  display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px 12px;
  padding: 6px clamp(10px, 2vw, 20px); background: var(--nrl-navy); border-top: 1px solid var(--nrl-line);
}
.nrl-impact-waiting { display: flex; align-items: center; gap: 7px; }
.nrl-impact-waiting p { color: var(--nrl-text-2); font-size: .6875rem; }
.nrl-impact-stack { width: 43px; height: 52px; flex-shrink: 0; }
.nrl-impact-stack .nrl-cardpart-mark { white-space: nowrap; }
.nrl-impact-stack > * { transform: rotate(-7deg) scale(.6); transform-origin: top left; }
.nrl-impact-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-inline-start: auto; }
.nrl-impact .nrl-btn { min-width: 44px; min-height: 44px; height: auto; white-space: normal; }
body:has(.nrl-impact) .nrl-rotate { display: none; }
@media (min-width: 620px) {
  .nrl-impact-grid { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); align-items: start; }
  .nrl-impact header { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 8px; }
  .nrl-impact-label, .nrl-impact-strike-note { grid-column: 1 / -1; }
  .nrl-impact-pills { justify-content: flex-end; }
}
` }));
}
