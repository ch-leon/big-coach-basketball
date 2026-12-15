// The club's set plays (#326): the coach who teaches them, the plays you own,
// the ones you can buy and the other coaches' plays, folded away.
import { el, backButton, button, guardDoubleTap, openScreen, screenHead } from '../dom';
import { cardFace, priceBadge, type CardView } from '../cards';
import { ensureCardShopStyles, markShopCard } from '../cards/shop';
import { getState, type GameState } from '../../core/state';
import { bus } from '../../core/events';
import { save } from '../../core/save';
import { PLAY_LIST, playsOfFamily, type Play, type PlayId } from '../../data/plays';
import { PLAYS, type PlayMan } from '../../match/league/plays';
import { buyPlay, buyRefusal, ownedPlays, takePlay, validPlays } from '../../systems/playbook';
import { ATTACK_COACHES, attackCoach } from '../../systems/staff';
import { fmtMoney } from '../../utils/money';
import { uiScreenLockReason } from '../../labs/screenOverride';
import { playFitLine, playFitShort, playStyleLabel, playWhenLine, todaysNine } from '../playbookText';
import { openStaffScreen, STAFF_SCREEN_TITLE } from './board';

/** The page's name, in the nav's Office sheet. */
export const PLAYBOOK_TITLE = 'Playbook';

/** The Office tile's line: "2 plays · 1 taken", or what to do first. */
export function playbookStatus(state: Pick<GameState, 'playbook' | 'staff' | 'lineup'>): string {
  const owned = ownedPlays(state);
  if (owned.length === 0) return attackCoach(state) ? 'No plays yet' : 'No attack coach';
  const taken = validPlays(state.lineup.plays, owned).length;
  return `${owned.length} play${owned.length === 1 ? '' : 's'} · ${taken} taken`;
}

const PLAY_ICONS = {
  direct: 'M12 20V4m-5 5 5-5 5 5M5 17h3m8 0h3',
  width: 'M3 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 15l11-9m-6 0h6v6',
  kicking: 'M3 19Q9 0 21 11m-5 0h5V6M8 21h5',
  razzle: 'M13 2 5 13h6l-1 9 9-12h-6z',
};

interface PlayCard {
  play: Play;
  iq: ReturnType<typeof playFitShort>;
  needs: string;
  taken: number;
  owned: boolean;
  other: boolean;
  reason: string | null;
}

function playCardView(card: PlayCard, bank: number): CardView {
  const { play, iq, taken, owned, other, reason } = card;
  return {
    family: 'Club',
    type: `${ATTACK_COACHES[play.family].short} play`,
    title: play.name,
    iconPath: PLAY_ICONS[play.family],
    artTag: playStyleLabel(play),
    facts: [[{ kind: 'pill', text: iq.text, tone: iq.ok ? 'positive' : 'caution' }]],
    hint: `When · ${playWhenLine(play)}\n${play.blurb}`,
    description: [playStyleLabel(play), iq.text, playWhenLine(play), taken ? `Taken · ${taken}` : '', play.blurb].filter(Boolean).join('. '),
    ...(owned ? { promise: taken ? `Taken · ${taken}` : 'Not taken' } : {}),
    ...(!owned && !other ? {
      promise: 'Buy',
      price: reason ? { kind: 'short', amount: play.price - bank } : { kind: 'cash', amount: play.price },
    } : {}),
    ...(reason ? { availability: { kind: other ? 'locked' : 'refused', reason } } : {}),
  };
}

function playAction(card: PlayCard): HTMLElement {
  const { play, taken, owned, other, reason } = card;
  const action = button(owned ? taken ? `Taken · ${taken}` : 'Take into the match' : 'Buy', () => {
    if (reason) {
      if (!owned && !other) bus.emit('ui:notify', { text: reason, kind: 'danger' });
      return;
    }
    if (owned) takePlay(play.id);
    else tapBuy(play.id);
  }, { class: 'nrl-btn-primary' });
  action.setAttribute(owned ? 'data-play-take' : 'data-play-buy', play.id);
  if (owned) action.setAttribute('aria-pressed', String(taken > 0));
  if (!owned) action.replaceChildren('Buy · ', priceBadge({ kind: 'cash', amount: play.price }, 'long'));
  if (reason) {
    // A short bank still gives the existing refusal toast on activation.
    if (!owned && !other) {
      action.setAttribute('aria-disabled', 'true');
      action.setAttribute('data-refused', '');
    } else {
      action.disabled = true;
    }
    action.title = reason;
  }
  return el('div', { class: 'nrl-shop-bar' },
    el('div', { class: 'nrl-shop-summary' }, el('b', { text: play.name }),
      el('p', { class: 'nrl-shop-detail', attrs: { 'data-play-fit': card.iq.ok ? 'met' : 'short' }, text: card.needs }),
      ...(reason ? [el('p', { class: 'nrl-shop-reason', text: reason })] : [])),
    action);
}

/** The top card: your attack coach and what he opens, or a way to hire one. */
function coachCard(state: GameState): HTMLElement {
  const coach = attackCoach(state);
  if (coach?.speciality) {
    const def = ATTACK_COACHES[coach.speciality];
    return el('div', { class: 'nrl-pb-coach', attrs: { 'data-playbook-coach': coach.speciality } },
      el('b', { text: `${def.title}: ${coach.name}` }),
      el('p', { text: `Opens ${playsOfFamily(coach.speciality).map((p) => p.name).join(', ')}. Plays you buy stay if he goes.` }));
  }
  const locked = uiScreenLockReason(state, 'staff');
  const go = button(STAFF_SCREEN_TITLE, () => { openStaffScreen(); }, { class: 'nrl-btn-outline' });
  go.setAttribute('data-playbook-staff', '');
  if (locked) { go.disabled = true; go.title = `${STAFF_SCREEN_TITLE}: ${locked.toLowerCase()}`; }
  return el('div', { class: 'nrl-pb-coach', attrs: { 'data-playbook-coach': '' } },
    el('div', { class: 'nrl-pb-coach-text' },
      el('b', { text: 'No attack coach: hire one on Staff & Board' }),
      el('p', { text: locked ? `${STAFF_SCREEN_TITLE} ${locked.charAt(0).toLowerCase()}${locked.slice(1)}. Each coach opens a family of plays to buy.` : 'Each coach opens a family of plays to buy. Plays you buy stay if he goes.' })),
    go);
}

function section(title: string, attr: string, cards: HTMLElement[], empty: string): HTMLElement {
  return el('section', { attrs: { [attr]: '' } },
    el('h3', { class: 'nrl-label nrl-pb-title', text: title }),
    cards.length ? el('ul', { class: 'nrl-shop-grid' }, ...cards) : el('p', { class: 'nrl-pb-empty', text: empty }));
}

function catalogue(state: GameState, owned: readonly PlayId[], taken: readonly PlayId[], nine: readonly PlayMan[]): PlayCard[] {
  const coach = attackCoach(state);
  return PLAY_LIST.map((play) => {
    const yours = owned.includes(play.id);
    const order = taken.indexOf(play.id) + 1;
    const other = !yours && play.family !== coach?.speciality;
    const coachName = ATTACK_COACHES[play.family].title.replace(/^Attack Coach \((.*)\)$/, '$1');
    const reason = yours ? (order === 0 && taken.length >= PLAYS.takeMax ? 'Three is the most' : null)
      : other ? `Hire the ${coachName} coach to buy` : buyRefusal(state, play.id);
    return { play, iq: playFitShort(play, nine), needs: playFitLine(play, nine), taken: order, owned: yours, other, reason };
  });
}

function tapBuy(id: PlayId): void {
  const why = buyRefusal(getState(), id);
  if (why !== null || !buyPlay(id)) {
    bus.emit('ui:notify', { text: why ?? 'Not enough money', kind: 'danger' });
    return;
  }
  save(getState());
}

/** `back`: Plays' "Playbook ▸" link brings the coach back to the plays (#1377). */
export function openPlaybookScreen(back?: { label: string; open: () => void }): HTMLElement {
  ensurePlaybookStyles();
  ensureCardShopStyles();
  const sub = el('span', { class: 'nrl-screen-sub' });
  const body = el('div', { class: 'nrl-pb-scroll nrl-shop-scroll' });
  const bar = el('div', { class: 'nrl-pb-bar' });
  const sheet = el('div', { class: 'nrl-screen nrl-playbook nrl-card-shop', attrs: { 'data-playbook': '' } },
    screenHead(PLAYBOOK_TITLE, { sub, lead: back ? [backButton(back.label, back.open)] : [] }), body, bar);
  guardDoubleTap(sheet);
  let selected: PlayId | undefined;

  const showAction = (card?: PlayCard): void => {
    const focused = document.activeElement === (bar.querySelector('[data-play-take]') ?? bar.querySelector('[data-play-buy]'));
    bar.replaceChildren(...(card ? [playAction(card)] : []));
    if (focused) (bar.querySelector<HTMLElement>('[data-play-take]') ?? bar.querySelector<HTMLElement>('[data-play-buy]'))?.focus();
  };
  const render = (): void => {
    const state = getState();
    const open = body.querySelector<HTMLDetailsElement>('[data-playbook-others]')?.open ?? false;
    const coach = attackCoach(state);
    const owned = ownedPlays(state);
    const taken = validPlays(state.lineup.plays, owned);
    const cards = catalogue(state, owned, taken, todaysNine(state));
    sub.textContent = `${playbookStatus(state)} · ${fmtMoney(state.money)} in the bank`;

    const face = (card: PlayCard): HTMLElement => {
      const { play } = card;
      const node = cardFace(playCardView(card, state.money), {
        selected: selected === play.id,
        onSelect: () => {
          markShopCard(body.querySelector('[data-selected]'), false);
          selected = play.id;
          markShopCard(node, true);
          showAction(card);
        },
      });
      node.setAttribute('data-play-card', play.id);
      return el('li', { attrs: {
        'data-play': play.id,
        ...(card.owned ? { 'data-owned': '' } : card.other ? { 'data-other': play.family } : { 'data-to-buy': '' }),
        ...(card.taken ? { 'data-taken': String(card.taken) } : {}),
      } }, node);
    };
    const mine = cards.filter((card) => card.owned).map(face);
    const toBuy = cards.filter((card) => !card.owned && !card.other).map(face);
    const others = cards.filter((card) => card.other).map(face);
    const playbook = el('div', { class: 'nrl-pb-body', attrs: { 'data-playbook-body': '' } },
      coachCard(state),
      el('p', { class: 'nrl-shop-detail', text: `${taken.length} of ${PLAYS.takeMax} taken into the match: your half calls them when they're on.` }),
      section('Your plays', 'data-playbook-owned', mine, coach ? 'None yet. Buy one of your coach’s plays.' : 'None yet. Hire an attack coach to buy plays.'));
    if (coach?.speciality) playbook.append(section('To buy', 'data-playbook-buy', toBuy, 'You have every play your coach teaches.'));
    if (others.length) {
      const details = el('details', { class: 'nrl-pb-others', attrs: { 'data-playbook-others': '' } },
        el('summary', { class: 'nrl-pb-others-head', text: `Other coaches’ plays · ${others.length}` }),
        el('ul', { class: 'nrl-shop-grid' }, ...others));
      details.open = open;
      playbook.append(details);
    }
    body.replaceChildren(playbook);
    showAction(cards.find((card) => card.play.id === selected));
  };
  render();
  const off = bus.on('state:changed', () => { if (sheet.isConnected) render(); });
  return openScreen(sheet, off, 'playbook');
}

// ── Styles (injected once, beside the shared kit) ───────────────────────────

const PLAYBOOK_STYLE_ID = 'nrl-playbook-styles';

function ensurePlaybookStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(PLAYBOOK_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PLAYBOOK_STYLE_ID;
  style.textContent = PLAYBOOK_CSS;
  document.head.appendChild(style);
}

const PLAYBOOK_CSS = `
.nrl-pb-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.nrl-pb-coach { display: flex; align-items: center; gap: 6px 10px; flex-wrap: wrap; background: var(--nrl-raised); border-radius: 10px; padding: 8px 10px; font-size: 0.8125rem; line-height: 1.35; }
.nrl-pb-coach-text { flex: 1 1 220px; min-width: 0; }
.nrl-pb-coach p { margin: 0; color: var(--nrl-text-2); font-size: 0.75rem; }
.nrl-pb-coach .nrl-btn { min-height: 44px; padding: 0 16px; border-radius: 8px; }
.nrl-playbook .nrl-cardpart-hint { white-space: pre-line; }
.nrl-pb-title { margin: 0 2px; }
.nrl-pb-empty { margin: 4px 0 0; padding: 6px 10px; border-radius: 12px; background: var(--nrl-panel); color: var(--nrl-text-2); }
.nrl-pb-others { background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); border-radius: 12px; padding: 0 8px; }
.nrl-pb-others-head { min-height: 44px; display: flex; align-items: center; cursor: pointer; list-style: none; font-family: var(--nrl-f-label); font-weight: 700; }
.nrl-pb-others-head::-webkit-details-marker { display: none; }
.nrl-pb-others-head::after { content: '▸'; margin-left: auto; padding-left: 12px; color: var(--nrl-muted); }
.nrl-pb-others[open] > .nrl-pb-others-head::after { content: '▾'; }
`;
