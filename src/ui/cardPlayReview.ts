import { kitFromColors } from '../art/match/kit';
import { portraitDataUrl } from '../art/portrait';
import { DEFAULT_PLAYER_COLORS } from '../config';
import { careerActionClock } from '../core/season';
import { getState, type GameState, type Player } from '../core/state';
import { playerStars } from '../data/player';
import { commitment, publishedCap } from '../systems/cap';
import { captureCardSession, type CardFaceView, type CardTake } from '../systems/cardWeek';
import { POSITION_SHORT, signingNote, spotOf } from '../systems/lineup';
import { weeklyFatigueOf } from '../systems/weeklyFatigue';
import { fmtMoney } from '../utils/money';
import { animateCardUi, cardMotionAvailable, cardSnapshot, duplicateCardMotion, playCardMotion } from './cardMotion';
import { CARD_MOTION } from './tokens';
import { cardAction, cardFacts, cardProblem, cardTargetRows } from './cardWeekPresentation';
import { CARD_FAMILY_COLOURS, priceBadge } from './cards';
import { setBackLayer } from './back';
import { closeModal, el, openModal } from './dom';
import { ensurePartsStyles, playerCard } from './parts';
import { ensureLineupStyles, pitchLanes, shortName } from './screens/lineup';
import { appendFatigueBar } from './weeklyFatigue';
import { partnerDrillReview } from './partnerDrillReview';
import { clubExpenseReview } from './clubExpenseReview';
import styles from './cardPlayReview.css?inline';

type PlayPreview = (targetId?: string) => CardTake | string;

/** Review what the same pure play operation will do before committing the card. */
export function openCardPlayReview(
  state: GameState, face: CardFaceView, preview: PlayPreview, play: (targetId?: string) => boolean, parent?: HTMLElement, source?: HTMLElement,
): void {
  const currentSession = face.drillPairs || face.expenses ? captureCardSession() : undefined;
  const card = cardSnapshot(source);
  const colour = CARD_FAMILY_COLOURS[face.family];
  const opener = document.activeElement as HTMLElement | null;
  if (!document.getElementById('nrl-card-review-styles')) {
    document.head.append(el('style', { attrs: { id: 'nrl-card-review-styles' }, text: styles }));
  }
  const targeting = !!(face.targets || face.drillPairs || face.expenses);
  const preparing = face.preparation;
  const signing = targeting || preparing ? null : preview();
  const upgrading = signing !== null && typeof signing !== 'string' && !signing.joined;
  const playerName = face.player?.name ?? face.title;
  const adopting = face.kind === 'decree';
  const title = preparing ? `Prepare · ${face.title}` : adopting ? `Adopt ${face.title}` : targeting ? `Play ${face.title}` : upgrading ? `Upgrade ${playerName}` : `Sign ${playerName}`;
  const heading = el('h2', { text: title, attrs: { id: 'nrl-card-review-title', tabindex: '-1' } });
  const content = el('div', { class: 'nrl-pick-scroll nrl-card-review-content' });
  const message = el('div', { class: 'nrl-card-review-message', attrs: { role: 'status' } });
  const cancel = cardAction('Cancel', () => {
    dismiss();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  });
  cancel.setAttribute('data-card-back', '');
  const confirm = cardAction('', () => {
    if (getState() !== state || currentSession && !currentSession()) {
      confirm.disabled = true;
      message.replaceChildren(cardProblem('The club has changed. Go back and review the card again.'));
      return;
    }
    const target = selectedId ? controls.get(selectedId) : undefined;
    const targetArt = cardSnapshot(target);
    const effect = target?.querySelector('.nrl-card-target-level')?.textContent ?? face.effect;
    const twin = upgrading ? cardSnapshot(content.querySelector<HTMLElement>('.nrl-cardpart')) : undefined;
    dismiss();
    if (!play(selectedId)) return;
    if (targetArt) playCardMotion(card, targetArt, colour, effect);
    else if (upgrading && face.level !== 1) duplicateCardMotion(card, twin, face.level);
  }, null, true);
  confirm.setAttribute('data-card-confirm', '');
  const bar = el('footer', { class: 'nrl-pick-bar nrl-card-review-bar' }, message,
    el('div', { class: 'nrl-pick-actions' }, cancel, confirm));
  const review = el('section', {
    class: 'nrl-card-pick nrl-card-play-review',
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': heading.id },
  }, el('header', { class: 'nrl-card-head' }, heading), content, bar);
  review.style.setProperty('--nrl-review-family', CARD_FAMILY_COLOURS[face.family]);
  const dismiss = (): void => {
    if (parent) review.remove();
    else closeModal();
  };
  let selectedId: string | undefined;
  const controls = new Map<string, HTMLButtonElement>();

  if (face.expenses) {
    content.append(clubExpenseReview(face.expenses, state.money, face.effect, option => {
      selectedId = option?.key;
      confirm.disabled = !option;
      confirm.textContent = option ? option.due ? `${option.action} ${fmtMoney(option.due)}` : option.action : 'Confirm';
      message.textContent = option ? `${option.label} · Tap again to change.` : 'Choose an expense to review.';
      content.scrollTop = 0;
    }));
  } else if (face.drillPairs) {
    confirm.textContent = 'Train pair';
    content.append(partnerDrillReview(face.drillPairs, face.effect, (key, prompt) => {
      selectedId = key;
      confirm.disabled = !key;
      message.textContent = prompt;
      content.scrollTop = 0;
    }));
  } else if (targeting) {
    const prompt = adopting ? 'Nominate one player for the rest of the season.' : 'Tap a player to see what the card does.';
    if (adopting) content.append(el('p', { class: 'nrl-card-review-note', text: face.effect }));
    const select = (id: string, label: string, refusal: string | null, name: string): void => {
      selectedId = refusal ? undefined : id;
      for (const [key, tile] of controls) tile.setAttribute('aria-pressed', String(key === id));
      confirm.disabled = !!refusal;
      confirm.textContent = adopting ? refusal ? 'Adopt' : `Nominate ${name}` : refusal ? 'Play card' : `Play on ${name}`;
      message.replaceChildren(refusal ? cardProblem(refusal) : el('span', { text: label }));
    };
    confirm.textContent = adopting ? 'Adopt' : 'Play card';
    confirm.disabled = true;
    message.textContent = prompt;
    if (face.trait) content.append(el('p', { class: 'nrl-card-review-note', text: face.trait.blurb }));
    content.append(targetPitch(state, face, preview, controls, select));
  } else if (preparing) {
    confirm.textContent = 'Prepare for match';
    message.textContent = 'One game only. Cancel from In play before kick-off.';
    content.append(el('div', { class: 'nrl-card-signing', attrs: { 'data-card-preparation': '' } },
      cardFacts(face),
      el('dl', {}, el('div', {}, el('dt', { text: 'Next match' }), el('dd', { text: preparing.match })),
        ...preparing.rows.map(row => el('div', {}, el('dt', { text: row.name }), el('dd', { text: row.label }))))),
      el('p', { class: 'nrl-card-review-note',
        text: 'If the named line-up no longer qualifies or the game is a walkover, this waits for the next eligible game this season.' }));
  } else {
    confirm.textContent = upgrading ? 'Upgrade player' : 'Sign player';
    if (typeof signing === 'string') {
      confirm.disabled = true;
      content.append(cardFacts(face, signing));
      message.append(cardProblem(signing));
    } else if (signing) {
      content.append(signingReview(state, face, signing));
      message.append(priceBadge({ kind: 'cash', amount: state.money - signing.state.money }, 'long'));
    }
  }
  review.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel.click();
  });
  if (parent) {
    parent.append(review);
    // The parent dialog owns Back, so close only this review first.
    setBackLayer(review, () => cancel.click());
  } else openModal(review, { fullScreen: true });
  heading.focus({ preventScroll: true });
  if (!cardMotionAvailable()) return;
  for (const tile of controls.values()) {
    if (tile.hasAttribute('aria-disabled')) continue;
    animateCardUi(tile, 'card-valid-target', [
      { boxShadow: `inset 0 0 0 2px ${colour}00` },
      { boxShadow: `inset 0 0 0 2px ${colour}, 0 0 12px ${colour}70` },
      { boxShadow: `inset 0 0 0 2px ${colour}` },
    ], CARD_MOTION.slotRing, { fade: [{ opacity: .75 }, { opacity: 1 }] });
  }
}

function targetPitch(
  state: GameState, face: CardFaceView, preview: PlayPreview, controls: Map<string, HTMLButtonElement>,
  select: (id: string, label: string, refusal: string | null, name: string) => void,
): HTMLElement {
  ensureLineupStyles();
  ensurePartsStyles();
  const targets = new Map(cardTargetRows(state, face).map(row => [row.playerId, row]));
  const players = new Map(state.squad.map(p => [p.id, p]));
  const drawn = new Set<string>();
  const kit = kitFromColors(state.league.clubs.find(c => c.id === state.clubId)?.colors ?? DEFAULT_PLAYER_COLORS, state.clubId);
  const tile = (p: Player): HTMLElement => {
    drawn.add(p.id);
    const target = targets.get(p.id);
    const probe = target ? null : preview(p.id);
    const refusal = typeof probe === 'string' ? probe : null;
    const label = target?.label ?? refusal ?? '';
    const card = playerCard({ name: shortName(p.name), portrait: portraitDataUrl(p, kit),
      position: POSITION_SHORT[p.position], stars: playerStars(p), fitness: { tone: 'muted', word: '' } });
    const suited = !!(target?.suited && face.trait?.suits);
    if (suited) card.setAttribute('data-card-suited', '');
    card.setAttribute(refusal ? 'data-card-target-refused' : 'data-card-target', p.id);
    card.setAttribute('aria-pressed', 'false');
    if (refusal) card.setAttribute('aria-disabled', 'true');
    card.setAttribute('aria-label', [p.name, POSITION_SHORT[p.position], label, ...(suited ? ['The trait suits his position'] : [])].join('. '));
    const body = card.querySelector<HTMLElement>('.nrl-pcard-body') ?? card;
    if (face.cardId === 'fatigueWipe') appendFatigueBar(card, p, weeklyFatigueOf(state, p.id), '', body);
    body.append(el('span', { class: 'nrl-card-target-level', text: label }),
      ...(suited ? [el('span', { class: 'nrl-card-mark', text: 'suits' })] : []));
    card.addEventListener('click', () => select(p.id, label, refusal, p.name));
    controls.set(p.id, card);
    return card;
  };
  const at = (id: string | null | undefined, label: string): HTMLElement => {
    const p = id ? players.get(id) : undefined;
    return p && !drawn.has(p.id) ? tile(p) : el('span', { class: 'nrl-review-empty', text: label });
  };
  const field = el('div', { class: 'nrl-lineup-field' },
    ...pitchLanes((slot, position) => at(state.lineup.starters[slot], POSITION_SHORT[position])));
  const bench = state.lineup.bench.filter((id): id is string => !!id && players.has(id) && !drawn.has(id));
  const section = (label: string, cards: HTMLElement[]): HTMLElement | null => cards.length
    ? el('section', {}, el('h3', { text: `${label} ${cards.length}` }), el('div', { class: 'nrl-side-cards' }, ...cards)) : null;
  const benchSection = section('Bench', bench.map(id => at(id, 'Bench')));
  const reserves = section('Reserves', state.squad.filter(p => !drawn.has(p.id)).map(tile));
  return el('div', { class: 'nrl-lineup-body nrl-card-target-pitch' }, field,
    el('aside', { class: 'nrl-card-target-side' }, ...(benchSection ? [benchSection] : []), ...(reserves ? [reserves] : [])));
}

function signingReview(state: GameState, face: CardFaceView, result: CardTake): HTMLElement {
  const { season } = careerActionClock(state);
  const signed = result.joined ?? result.state.squad.find(p => p.id === face.player?.id);
  const release = result.money.find(move => move.reason.startsWith('release:'));
  const replaced = state.squad.find(p => `release:${p.id}` === release?.reason)
    ?? state.squad.find(p => !result.state.squad.some(after => after.id === p.id));
  const after = commitment(result.state.squad, season);
  const cap = publishedCap(result.state.capAccount);
  const spot = signed && spotOf(result.state.lineup, signed.id);
  const placement = result.joined
    ? signingNote(spot?.kind === 'starter' ? { where: 'nine', slot: spot.slot } : { where: spot ? 'bench' : 'out' })
    : 'Keeps his current spot';
  const row = (term: string, ...values: (HTMLElement | string)[]): HTMLElement =>
    el('div', {}, el('dt', { text: term }), el('dd', {}, ...values));
  const total = state.money - result.state.money;
  const wage = signed?.deal?.salary ?? face.player?.salary ?? 0;
  const capLabel = `${fmtMoney(commitment(state.squad, season))} → ${fmtMoney(after)} of ${fmtMoney(cap)}`;
  const capFill = (amount: number, className: string): HTMLElement => el('span', { class: className,
    attrs: { style: `width:${100 * amount / Math.max(cap, after)}%`, 'aria-hidden': 'true' } });
  const meter = el('span', { class: 'nrl-card-cap-meter', attrs: {
    role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(Math.max(cap, after)), 'aria-valuenow': String(after),
    'aria-label': 'Salary cap commitment after playing the card', 'aria-valuetext': capLabel,
  } }, capFill(after, 'nrl-card-cap-after'), capFill(result.joined ? Math.min(commitment(state.squad, season), after) : after, 'nrl-card-cap-base'));
  return el('div', { class: 'nrl-card-signing', attrs: { 'data-card-signing': '' } }, cardFacts({ ...face, price: total }),
    el('dl', {},
      row('Card fee', fmtMoney(total + (release?.amount ?? 0))),
      row('Cash', `${fmtMoney(state.money)} → ${fmtMoney(result.state.money)}`),
      row('Wage on the cap', `${fmtMoney(wage)} a year`, meter, capLabel),
      row('Contract', signed ? `${signed.contractWeeks} ${signed.contractWeeks === 1 ? 'week' : 'weeks'}${result.joined ? ' · rest of season' : ''}` : 'Current contract'),
      row('Lineup', placement),
      ...(replaced ? [row(`Replaces ${replaced.name}`, `Release payout ${fmtMoney(-(release?.amount ?? 0))}`)] : [])));
}
