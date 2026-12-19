import { portraitDataUrl, TRAINING_KIT } from '../art/portrait';
import { bus } from '../core/events';
import { getState, setState, type CardOffer, type GameState, type Player, type Position } from '../core/state';
import { advanceInProgress } from '../core/advance';
import { saveIfChanged } from '../core/save';
import { cardFor } from '../data/rogueliteDeck';
import { CARD_RECOVERY, CARD_WEEK, holdsSeparateCopies, type CardKind } from '../data/cards';
import { overallRating } from '../data/player';
import { ROMAN, TRAITS } from '../data/traits';
import { captureCardSession, rerollCost, rerollPick, rerollRefusal, cardHandView, cardOfferView, chooseCard, discardHeldCard, passPick, pickBlocked, playChosenCard, playPickCard, preferredCardOffer, unshownCardOffer, type CardFaceView } from '../systems/cardWeek';
import { POSITION_SHORT } from '../systems/lineup';
import { weeklyFatigueOf } from '../systems/weeklyFatigue';
import { fmtMoney } from '../utils/money';
import { el, button, openModal, closeModal, activeScreen, dialogOpen } from './dom';
import { CARD_FAMILY_COLOURS, cardFace, ensureCardPartStyles, priceBadge, type CardFact, type CardPrice, type CardView } from './cards';
import { MATCH_ACTIVE_CLASS } from './screens/matchOverlay';
import { isTutorialActive } from './tutorial';
import { openCardPlayReview } from './cardPlayReview';
import { cardSnapshot, duplicateCardMotion, revealCards, takeCardMotion } from './cardMotion';
import { iceBathsMotion, trackWeekRecovery } from './weeklyFatigue';

// ── View model (pure) ─────────────────────────────────────────────────────────

/** "Replaces Sam Smith (release costs $4,000)", or null when he fits as things are. */
export function replacesLine(face: { player?: { replacesName?: string; releaseCost?: number } }): string | null {
  const p = face.player;
  if (!p?.replacesName) return null;
  return p.releaseCost ? `Replaces ${p.replacesName} (release costs ${fmtMoney(p.releaseCost)})` : `Replaces ${p.replacesName}`;
}

export interface CardTargetRow { playerId: string; name: string; position: Position; label: string; starter: boolean; suited: boolean }

/** The level a target holds and would reach: "Last Line I → II", or "Last Line new → I". */
export function traitStepLabel(traitName: string, current: number, level: number): string {
  return `${traitName} ${current ? ROMAN[current as 1 | 2 | 3] : 'new'} → ${ROMAN[level as 1 | 2 | 3]}`;
}

/** Who a targeted card can go to, starters first (in the nine's order), then the rest by name, each with his step ("Playmaker I → II"). */
export function cardTargetRows(state: GameState, face: CardFaceView): CardTargetRow[] {
  const def = cardFor(state, face.cardId);
  if (!def || !face.targets) return [];
  const starters = state.lineup.starters;
  const byId = new Map(state.squad.map((p) => [p.id, p]));
  const rows = face.targets.flatMap((t) => {
    const p = byId.get(t.playerId);
    if (!p) return [];
    const at = starters.indexOf(t.playerId);
    const label = 'label' in t ? t.label : def.kind === 'trait' ? traitStepLabel(TRAITS[def.trait].name, t.current, t.level) : '';
    return [{ row: { playerId: t.playerId, name: t.name, position: p.position, label, starter: 'starter' in t ? t.starter ?? at >= 0 : at >= 0, suited: 'suited' in t && t.suited }, at }];
  });
  if (def.kind !== 'booster') rows.sort((a, b) => (a.at < 0 ? 99 : a.at) - (b.at < 0 ? 99 : b.at) || a.row.name.localeCompare(b.row.name));
  return rows.map((r) => r.row);
}

export interface LastMatchRowView { playerId: string; name: string; position: string; tries: number; lineBreaks: number; tackles: number; fatigue: number; card: boolean }
export interface LastMatchView { opponent: string; rows: LastMatchRowView[] }

/** The last match's lines, each marked when the man joined from a card or holds a card trait. Null before the first match. */
export function lastMatchView(state: GameState): LastMatchView | null {
  const cw = state.cardWeek;
  const m = cw?.lastMatch;
  if (!cw || !m) return null;
  const byId = new Map(state.squad.map((p) => [p.id, p]));
  const marked = new Set([...cw.cardPlayers, ...cw.cardTraits.map((t) => t.playerId)]);
  return {
    opponent: m.opponentName,
    rows: m.rows.map((r) => {
      const p = byId.get(r.playerId);
      return { playerId: r.playerId, name: r.name, position: p ? POSITION_SHORT[p.position] : '—', tries: r.tries, lineBreaks: r.lineBreaks, tackles: r.tackles, fatigue: weeklyFatigueOf(state, r.playerId), card: marked.has(r.playerId) };
    }),
  };
}

export function handCountText(state: GameState): string {
  const hand = state.cardWeek?.hand ?? [];
  const recovery = hand.filter(card => card.offered.kind === 'recovery').length;
  return `Hand ${hand.length}/${CARD_WEEK.HAND_CAP} · recovery ${recovery}/${CARD_RECOVERY.HAND_CAP}`;
}

/** The pick's header line. */
export function picksWaitingText(owed: number, starter = 0): string {
  return `${owed} ${owed === 1 ? 'pick' : 'picks'} waiting${starter ? ` (${starter} starter)` : ''}`;
}

/** One extra line on a face, with its look: plain, a number that helps, a cost, or a note. The words carry the meaning; the colour only repeats it. */
export interface FaceLine { text: string; tone: 'plain' | 'pos' | 'neg' | 'note' }

/**
 * The facts a face shows under its effect line, in order (#846 play-test: enough to
 * choose with). A man not yet here: the club's best there and the gap over him. The
 * dilemma: board patience before and after. A trait: what it does and whom it suits.
 * Staff: the job, the wage as paid at this level, any fee saved and an attack coach's
 * plays. A set play: what it is and any price saved (its name is the detail line).
 * Cash and decrees have none.
 */
type FaceFacts = Pick<CardFaceView, 'floor' | 'board' | 'trait' | 'staff' | 'play' | 'buildCost' | 'pairingLines' | 'specialist'>;

export function faceLines(face: FaceFacts): FaceLine[] {
  const out: FaceLine[] = [];
  if (face.specialist) {
    out.push({ text: face.specialist.strengths, tone: 'pos' },
      { text: `Weak spot · ${face.specialist.weakness}`, tone: 'neg' },
      { text: face.specialist.role, tone: 'plain' });
  }
  if (face.floor) {
    out.push({ text: face.floor.line, tone: 'plain' });
    if (face.floor.gap !== null && face.floor.gap > 0) out.push({ text: `+${face.floor.gap} better`, tone: 'pos' });
  }
  for (const text of face.pairingLines ?? []) out.push({ text, tone: 'note' });
  if (face.board) out.push({ text: face.board.line, tone: 'neg' });
  if (face.trait) {
    out.push({ text: face.trait.blurb, tone: 'plain' });
    if (face.trait.suits) out.push({ text: `Suits: ${face.trait.suits.join(', ')}`, tone: 'note' });
  }
  if (face.staff) {
    out.push({ text: face.staff.blurb, tone: 'plain' }, { text: `Wage ${fmtMoney(face.staff.wage)} a week`, tone: 'note' });
    if (face.staff.feeSaved > 0) out.push({ text: `Saves the ${fmtMoney(face.staff.feeSaved)} fee`, tone: 'pos' });
    if (face.staff.teaches) {
      out.push({ text: face.staff.plays?.length
        ? `Still to learn · ${face.staff.plays.join(', ')}. Buy a play or wait for a staff card, then equip it in Lineup.`
        : 'All his plays are learned. Equip them in Lineup.', tone: 'note' });
    } else if (face.staff.plays?.length) out.push({ text: `Opens ${face.staff.plays.join(', ')}; each still bought separately`, tone: 'note' });
  }
  if (face.play) {
    out.push({ text: face.play.blurb, tone: 'note' });
    if (face.play.priceSaved > 0) out.push({ text: `Saves ${fmtMoney(face.play.priceSaved)}`, tone: 'pos' });
  }
  if (face.buildCost !== undefined) out.push({ text: `Build cost ${fmtMoney(face.buildCost)}`, tone: 'note' });
  return out;
}

// ── DOM ───────────────────────────────────────────────────────────────────────

const CARD_PROMISE: Record<CardKind, string> = {
  player: 'Joins now',
  dilemma: 'Joins now',
  trait: 'On one player',
  staff: 'Hires now',
  setPlay: 'Playbook',
  decree: 'Rest of season',
  recovery: 'Any week',
  blueprint: 'Unlocks build',
  capBoost: '',
  training: 'On one player',
  partnerDrill: 'Permanent gains',
  clubExpense: 'One expense',
  booster: 'Next match',
  preparation: 'One game',
  cash: '',
  sponsor: 'Deal',
};

export function cardWeekPlayer(
  player: Pick<Player, 'position' | 'id' | 'appearanceKey' | 'age'>, overall: number, cardName?: string,
): NonNullable<CardView['player']> {
  return {
    overall, position: POSITION_SHORT[player.position], age: player.age,
    portraitSrc: portraitDataUrl(player, TRAINING_KIT),
    ...(cardName ? { cardName } : {}),
  };
}

export function cardActionPrice(face: CardFaceView): CardPrice {
  if (!face.expenses) return { kind: 'cash', amount: face.price };
  if (!face.expenses.length) return [];
  if (face.expenses[0]!.status === 'pending') return { kind: 'noUpfront' };
  return { kind: 'cash', amount: face.price, from: face.expenses.some(option => option.due !== face.price) };
}

export function cardWeekFaceView(face: CardFaceView, refusal: string | null = face.refusal): CardView {
  const { family, type, tier, kind, title, detail, effect, source, player, price } = face;
  const facts: CardFact[][] = [];
  const hasPlayerFrame = kind === 'player' && player;
  if (face.specialist) facts.push([face.title]);
  if (player) {
    const wage = `${fmtMoney(player.salary)} a year`;
    facts.push(hasPlayerFrame ? [wage] : [player.name, POSITION_SHORT[player.position], String(player.rating), wage]);
  }
  if (detail) facts.push([detail]);
  for (const { text, tone } of faceLines(face)) {
    facts.push([tone === 'pos' || tone === 'neg'
      ? { kind: 'pill', text, tone: tone === 'pos' ? 'positive' : 'caution' }
      : text]);
  }
  const replacement = replacesLine(face);
  if (replacement) facts.push([{ kind: 'pill', text: replacement, tone: 'caution' }]);
  // The shared short badge can round a release payout included in the total.
  if (face.specialist) {
    // The player's frame follows his stars. Quote the actual card tier and full price separately.
    facts.push([`${tier[0]!.toUpperCase() + tier.slice(1)} fee · ${fmtMoney(price)}`]);
  } else if (!face.expenses && price >= 1000 && (price % 100 !== 0 || price >= 1_000_000)) {
    facts.push([`${fmtMoney(price)} to play`]);
  }
  const hasLevel = kind !== 'decree' && kind !== 'blueprint' && !holdsSeparateCopies(kind);
  const upgrading = face.upgrade && face.level > 1 && face.refusal !== 'That card is already Level III.';
  return {
    family, type, tier, title: hasPlayerFrame ? player.name : title,
    ...(hasPlayerFrame ? { player: cardWeekPlayer(player, player.overall, title) } : {}),
    ...(source ? { ribbon: `From ${source}` } : {}),
    ...(hasLevel ? { level: {
      current: upgrading ? (face.level - 1) as 1 | 2 : face.level, upgrading,
      // A player or cash duplicate with no held copy goes to the hand and can be refused when it is full.
      takesSlot: kind === 'player' || kind === 'cash',
    } } : {}),
    facts, effect,
    ...(face.specialist && player ? { description: [player.position, effect, ...facts.flat().map(f =>
      typeof f === 'string' ? f : f.kind === 'pill' ? f.text : '')].join('. ') } : {}),
    promise: face.specialist && !face.floor ? 'Upgrade' : CARD_PROMISE[kind],
    price: cardActionPrice(face),
    ...(refusal ? { availability: { kind: 'refused', reason: refusal } } : {}),
  };
}

/** Name the group for the hand's actions beside the face. */
export function cardFacts(face: CardFaceView, refusal = face.refusal): HTMLElement {
  return el('div', { class: 'nrl-card-face', attrs: { role: 'group', 'aria-label': face.title } }, cardFace(cardWeekFaceView(face, refusal)));
}

export function cardAction(label: string, run: () => void, refusal: string | null = null, primary = false): HTMLButtonElement {
  const b = button(label, run, { class: primary ? 'nrl-btn-primary' : 'nrl-btn-outline' });
  b.disabled = refusal !== null;
  if (refusal) b.title = refusal;
  return b;
}

export function cardProblem(reason: string): HTMLElement {
  return el('p', { class: 'nrl-card-refusal', text: reason });
}

type Step = { kind: 'cards' } | { kind: 'pass' } | { kind: 'discard' };

function matchOnScreen(): boolean {
  return typeof document !== 'undefined' && !!document.body?.classList.contains(MATCH_ACTIVE_CLASS);
}

const pickHeading = (kind: CardOffer['kind']): string =>
  kind === 'decree' ? 'Decree pick' : kind === 'match' ? 'Match pick' : 'Pick a card';

export function cardOfferLabel(offer: CardOffer, index: number): string {
  return offer.kind === 'starter' ? `Starter pick ${index + 1}`
    : `${pickHeading(offer.kind)} · Season ${offer.season}, Week ${offer.week}`;
}

function pickSlots(filled: readonly (string | undefined)[], cap: number): HTMLElement {
  return el('span', { class: 'nrl-pick-slots', attrs: { 'aria-hidden': 'true' } },
    ...Array.from({ length: cap }, (_, i) => {
      const family = filled[i];
      const slot = el('span', { class: 'nrl-pick-slot' });
      if (family) slot.style.setProperty('--nrl-pick-slot-colour', family);
      return slot;
    }));
}

/** Open the saved pick and acknowledge this grant, including when opened manually. */
export function openCardPick(grant?: number): HTMLElement | null {
  const currentSession = captureCardSession();
  const s = getState();
  const offer = grant === undefined ? preferredCardOffer(s) : s.cardWeek?.offers.find(o => o.grant === grant);
  if (!offer || advanceInProgress() || matchOnScreen()) return null;
  let showing = offer.grant;
  let selected: number | undefined;
  let step: Step = { kind: 'cards' };
  let outcome = '';
  let problem = '';
  let dealNext = true;
  let reveal: ReturnType<typeof revealCards> | undefined;

  ensureCardStyles();
  const screen = el('section', {
    class: 'nrl-card-pick',
    attrs: { 'data-card-pick': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nrl-pick-title' },
  });
  const header = el('header', { class: 'nrl-card-head' });
  const scroll = el('div', { class: 'nrl-pick-scroll' });
  const bar = el('footer', { class: 'nrl-pick-bar' });
  const close = button('✕', closeModal, { class: 'nrl-screen-x' });
  close.setAttribute('aria-label', 'Close');
  screen.append(header, scroll, bar);
  const skipReveal = (): void => { reveal?.skip(); reveal = undefined; };
  screen.addEventListener('click', skipReveal, { capture: true });
  scroll.addEventListener('scroll', skipReveal, { passive: true });
  screen.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeModal();
    }
  });

  const reset = (): void => { scroll.scrollTop = 0; };
  const back = (): void => {
    step = { kind: 'cards' };
    problem = '';
    render();
    if (selected !== undefined) screen.querySelector<HTMLElement>(`[data-card-select="${selected}"]`)?.focus();
  };
  const choose = (index: number, play = false, targetId?: string, expected?: string): boolean => {
    if (!currentSession()) return false;
    const before = getState();
    const kind = before.cardWeek?.offers.find(o => o.grant === showing)?.kind;
    const face = cardOfferView(before, showing).cards.find(card => card.index === index);
    const source = cardSnapshot(screen.querySelector<HTMLElement>(`[data-card-select="${index}"]`));
    const held = before.cardWeek?.hand.findIndex(card => card.cardId === face?.cardId) ?? -1;
    const twin = source && face?.upgrade && face.level >= 2 && !targetId
      ? cardSnapshot(document.querySelector<HTMLElement>(`[data-tray-slot="${held}"] > .nrl-cardpart`))
        ?? { box: source.box, node: cardFace(cardWeekFaceView(face, null)) }
      : undefined;
    const r = play ? playChosenCard('pick', index, targetId, showing, expected) : chooseCard(index, showing, expected);
    problem = r.ok ? '' : r.reason;
    step = { kind: 'cards' };
    const after = getState();
    let closed = false;
    if (r.ok) {
      outcome = r.outcome;
      selected = undefined;
      if (!after.cardWeek?.offers.some(o => o.grant === showing)) {
        if (kind === 'match' || !preferredCardOffer(after)) {
          closeModal();
          closed = true;
          if (!play) bus.emit('ui:notify', { text: outcome, kind: 'success' });
        } else {
          showing = preferredCardOffer(after)?.grant;
          dealNext = true;
          reset();
        }
      }
    }
    if (!closed) render();
    if (r.ok && face) {
      if (source && (after.cardWeek?.hand.length ?? 0) > (before.cardWeek?.hand.length ?? 0)) {
        const i = after.cardWeek!.hand.length - 1;
        const slot = closed ? document.querySelector<HTMLElement>(`[data-tray-slot="${i}"]`)
          : screen.querySelector<HTMLElement>(`.nrl-pick-hand .nrl-pick-slot:nth-child(${i + 1})`);
        takeCardMotion(source, slot, CARD_FAMILY_COLOURS[face.family]);
      } else if (twin && face.level !== 1) duplicateCardMotion(source, twin, face.level);
      if (play && face.cardId === 'iceBaths') iceBathsMotion(before, after);
    }
    return r.ok;
  };

  const render = (): void => {
    if (!currentSession()) return;
    skipReveal();
    const state = getState();
    const cw = state.cardWeek;
    const displayed = cw?.offers.find(o => o.grant === showing);
    const view = cardOfferView(state, showing);
    if (!cw || !displayed || !view.cards.length) { closeModal(); return; }
    const decree = displayed.kind === 'decree';
    const blocked = pickBlocked(state);
    const full = !decree && cw.hand.length >= CARD_WEEK.HAND_CAP;
    const kept = displayed.keptCardIds.flatMap(id => cardFor(state, id) ?? []);
    const keeps = displayed.keptCardIds.length
      ? `${view.keepsLeft} ${view.keepsLeft === 1 ? 'keep' : 'keeps'} left`
      : `Keep ${view.keepsLeft} ${view.keepsLeft === 1 ? 'card' : 'cards'}`;
    screen.setAttribute('data-card-grant', String(showing));
    const heading = el('h2', { text: pickHeading(displayed.kind), attrs: { id: 'nrl-pick-title', tabindex: '-1' } });
    const counts = el('div', { class: 'nrl-pick-counts' },
      el('span', { text: picksWaitingText(view.owed, view.starterLeft), attrs: { 'data-card-owed': String(view.owed) } }),
      ...(decree ? [] : [el('span', { text: keeps, attrs: { 'data-card-keeps': String(view.keepsLeft), role: 'status' } })]));
    const titles = el('div', { class: 'nrl-pick-titles' }, heading, counts);
    header.replaceChildren(titles);
    scroll.replaceChildren();
    bar.replaceChildren();
    bar.hidden = true;
    if (outcome) scroll.append(el('p', { class: 'nrl-card-outcome', text: outcome, attrs: { 'data-card-outcome': '', role: 'status' } }));
    if (problem) scroll.append(el('p', { class: 'nrl-card-problem', text: problem, attrs: { role: 'alert' } }));

    const finishHeader = (tools?: HTMLElement): void => {
      if (tools) header.append(tools);
      header.append(close);
      heading.focus({ preventScroll: true });
    };
    if (step.kind === 'discard') {
      scroll.append(el('p', { text: 'Choose a card to discard.' }));
      if (blocked) scroll.append(cardProblem(blocked));
      const list = el('div', { class: 'nrl-card-targets' });
      for (const face of cardHandView(state)) {
        const discard = cardAction(`Discard ${face.title}`, () => {
          if (!currentSession()) return;
          const result = discardHeldCard(face.index);
          if (result.ok) { outcome = result.outcome; back(); }
          else { problem = result.reason; render(); }
        }, blocked);
        discard.setAttribute('data-card-discard', String(face.index));
        list.append(discard);
      }
      scroll.append(list, cardAction('Back to pick', back));
      finishHeader();
      return;
    }
    if (step.kind === 'pass') {
      const yes = cardAction('Pass', () => {
        if (!currentSession()) return;
        const r = passPick(showing);
        if (!r.ok) {
          problem = r.reason;
          step = { kind: 'cards' };
          render();
          return;
        }
        outcome = 'Pick passed.';
        showing = preferredCardOffer(getState())?.grant;
        dealNext = true;
        selected = undefined;
        if (!preferredCardOffer(getState())) { closeModal(); return; }
        back();
      }, blocked, true);
      yes.setAttribute('data-card-pass-confirm', '');
      const question = decree ? 'Pass and go without a Decree this season?'
        : displayed.keptCardIds.length ? 'Pass the rest of this pick?' : 'Pass this pick? It will be gone.';
      scroll.append(el('p', { class: 'nrl-card-pass-ask', text: question }), ...(blocked ? [cardProblem(blocked)] : []));
      bar.hidden = false;
      bar.append(el('div', { class: 'nrl-pick-actions' }, cardAction('Keep picking', back), yes));
      finishHeader();
      return;
    }

    const rerollProblem = rerollRefusal(state, displayed);
    const reroll = cardAction(decree ? 'Reroll' : `Reroll (${fmtMoney(rerollCost(state))})`, () => {
      if (!currentSession()) return;
      const result = rerollPick(showing);
      if (result.ok) {
        outcome = result.outcome;
        selected = undefined;
        problem = '';
        dealNext = true;
        reset();
      } else problem = result.reason;
      render();
    }, rerollProblem);
    reroll.setAttribute('data-card-reroll', '');
    const pass = cardAction('Pass', () => { step = { kind: 'pass' }; reset(); render(); }, blocked);
    pass.setAttribute('data-card-pass', '');
    const keptCount = displayed.keptCardIds.length;
    if (keptCount) {
      const cap = CARD_WEEK.PICKS[displayed.kind].keep;
      counts.append(el('span', { class: 'nrl-pick-kept' },
        `Kept ${keptCount} of ${cap}`, pickSlots(kept.map(card => CARD_FAMILY_COLOURS[card.family]), cap)));
    }
    finishHeader(el('div', { class: 'nrl-pick-tools' }, reroll, pass));
    if (rerollProblem) header.append(cardProblem(rerollProblem));

    if (cw.offers.length > 1) {
      const chips = el('div', { class: 'nrl-pick-chips', attrs: { role: 'group', 'aria-label': 'Picks waiting' } });
      const latest = cw.offers[cw.offers.length - 1];
      for (const [index, queued] of cw.offers.entries()) {
        const chip = button(cardOfferLabel(queued, index), () => {
          if (showing === queued.grant) return;
          showing = queued.grant;
          dealNext = true;
          selected = undefined;
          outcome = '';
          reset();
          back();
          scroll.querySelector<HTMLElement>(`[data-pick-offer="${showing}"]`)?.focus({ preventScroll: true });
        }, { class: 'nrl-pick-chip' });
        chip.setAttribute('aria-pressed', String(queued === displayed));
        chip.setAttribute('data-pick-offer', String(queued.grant));
        if (queued === latest) chip.append(el('span', { class: 'nrl-cards-latest', text: 'Latest' }));
        chips.append(chip);
      }
      scroll.append(chips);
    }

    bar.hidden = false;
    const detail = el('div', { class: 'nrl-pick-detail', attrs: { 'aria-live': 'polite' } });
    const actions = el('div', { class: 'nrl-pick-actions' });
    const barRow = el('div', { class: 'nrl-pick-bar-row' });
    if (!decree) {
      const count = el('strong', { class: 'nrl-pick-hand', text: `Hand ${cw.hand.length}/${CARD_WEEK.HAND_CAP}` });
      count.append(pickSlots(cw.hand.map(card => {
        const def = cardFor(state, card.cardId);
        return def ? CARD_FAMILY_COLOURS[def.family] : undefined;
      }), CARD_WEEK.HAND_CAP), el('span', {
        text: `Recovery ${cw.hand.filter(h => h.offered.kind === 'recovery').length}/${CARD_RECOVERY.HAND_CAP}`,
      }));
      barRow.append(count);
    }
    barRow.append(actions);
    bar.append(detail, barRow);

    const renderBar = (): void => {
      const face = view.cards.find(c => c.index === selected);
      const noSelection = 'Tap a card to choose it.';
      const reasons = new Set(face ? [face.takeRefusal, ...(!decree ? [face.refusal] : [])] : []);
      if (full) reasons.add('Hand full. Play or discard a card first.');
      detail.replaceChildren(...(face ? [el('strong', {}, face.player?.name ?? face.title),
        priceBadge(cardActionPrice(face), 'long')]
        : [el('span', { class: 'nrl-card-hint', text: noSelection })]));
      for (const reason of reasons) if (reason) detail.append(cardProblem(reason));
      actions.replaceChildren();
      if (full) {
        const manage = cardAction('Discard a card', () => { step = { kind: 'discard' }; reset(); render(); }, blocked);
        manage.setAttribute('data-card-make-room', '');
        actions.append(manage);
      }
      const action = decree ? 'Adopt' : face?.upgrade ? 'Upgrade' : 'Take';
      const review = (face: CardFaceView): void => {
        const current = getState();
        const currentFace = cardOfferView(current, showing).cards.find(card => card.index === face.index && card.selectionKey === face.selectionKey);
        if (!currentFace || currentFace.refusal) { render(); return; }
        openCardPlayReview(current, currentFace, id => playPickCard(current, face.index, id, showing),
          id => choose(face.index, true, id, face.selectionKey), screen, faces.get(face.index));
      };
      const take = cardAction(action, () => {
        if (!face) return;
        if (decree && face.targets) review(face);
        else choose(face.index, false, undefined, face.selectionKey);
      }, face ? face.takeRefusal : noSelection, true);
      if (face) {
        take.setAttribute('data-card-choice', String(face.index));
        take.setAttribute('aria-label', `${action} ${face.title}`);
      }
      if (!decree) {
        const play = cardAction('Play now', () => {
          if (!face) return;
          if (face.targets || face.drillPairs || face.preparation || face.expenses || face.kind === 'player') review(face);
          else choose(face.index, true, undefined, face.selectionKey);
        }, face ? face.refusal : noSelection);
        if (face) {
          play.setAttribute('data-card-play-now', String(face.index));
          play.setAttribute('aria-label', `Play ${face.title} now`);
        }
        actions.append(play);
      }
      actions.append(take);
    };

    const row = el('div', { class: 'nrl-card-row' });
    for (const card of kept) {
      const held = cw.hand.find(h => h.cardId === card.id)?.offered;
      const active = cw.active.find(a => a.cardId === card.id && a.kind === 'player');
      const player = held?.kind === 'player' ? held.player
        : active?.kind === 'player' ? state.squad.find(p => p.id === active.playerId) : undefined;
      const face = cardFace({
        family: card.family, type: card.type, tier: card.tier,
        title: player?.name ?? card.title,
        ...(player ? { player: cardWeekPlayer(player, overallRating(player), card.title) } : {}),
        availability: { kind: 'kept' },
      });
      row.append(el('div', { class: 'nrl-card-kept' }, face));
    }
    const faces = new Map<number, HTMLElement>();
    for (const face of view.cards) {
      const refused = decree ? face.takeRefusal : face.takeRefusal && face.refusal;
      const card = cardFace(cardWeekFaceView(face, refused === blocked ? null : refused), {
        selected: face.index === selected,
        onSelect: () => {
          skipReveal();
          selected = face.index;
          for (const [index, node] of faces) {
            node.setAttribute('aria-pressed', String(index === selected));
            node.toggleAttribute('data-selected', index === selected);
          }
          renderBar();
        },
      });
      card.setAttribute('data-card-select', String(face.index));
      card.setAttribute('data-card-id', face.cardId);
      faces.set(face.index, card);
      const box = el('div', { class: 'nrl-card-face' }, card);
      const reasons = new Set(decree ? [face.takeRefusal] : [face.refusal, face.takeRefusal]);
      for (const reason of reasons) {
        if (reason && reason !== blocked && reason !== refused) box.append(cardProblem(reason));
      }
      row.append(box);
    }
    scroll.append(row);
    renderBar();
    if (dealNext) {
      dealNext = false;
      reveal = revealCards(view.cards.map(face => ({
        face: faces.get(face.index)!,
        gold: face.tier === 'gold',
        staff: !displayed.seen && !!displayed.cards[face.index]?.staffSource,
      })), scroll);
    }
    if (displayed.grant !== undefined && !displayed.seen) {
      setState({ cardWeek: {
        ...cw, seenGrant: Math.max(cw.seenGrant, displayed.grant),
        offers: cw.offers.map(o => o === displayed ? { ...o, seen: true } : o),
      } });
      saveIfChanged(getState());
    }
  };

  openModal(screen, { fullScreen: true, onRemove: skipReveal });
  render();
  return screen;
}

/** Wait behind the week summary, decisions, screens and tutorial. A grant is acknowledged once. */
export function initCardWeekPick(summaryPending: () => boolean = () => false): () => void {
  if (!getState().cardWeek) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  const stopPoll = (): void => { if (poll) clearInterval(poll); poll = undefined; };

  const tryShow = (): void => {
    const s = getState();
    const offer = unshownCardOffer(s);
    if (!offer || s.sacked) { stopPoll(); return; }
    // CLUB's tiles count as a screen (#1377): the tutorial's first step leaves them up when skipped.
    if (pickBlocked(s) || advanceInProgress() || summaryPending() || dialogOpen() || activeScreen() !== null
      || isTutorialActive() || matchOnScreen() || document.querySelector('[data-expansion-intro]') || document.getElementById('nrl-nav-sheet')?.hidden === false) return;
    stopPoll();
    openCardPick(offer.grant);
  };
  const soon = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(tryShow, 50);
    if (!poll) poll = setInterval(tryShow, 400);
  };
  const offRecovery = trackWeekRecovery();
  const offWeek = bus.on('week:advanced', soon);
  const offState = bus.on('state:changed', (s) => {
    if (!poll && unshownCardOffer(s) && !s.sacked) soon();
  });
  soon();
  return () => {
    offWeek();
    offState();
    offRecovery();
    if (timer) clearTimeout(timer);
    stopPoll();
  };
}

// ── Styles ────────────────────────────────────────────────────────────────────

const CARD_STYLE_ID = 'nrl-card-week-styles';

export function ensureCardStyles(): void {
  if (typeof document === 'undefined') return;
  ensureCardPartStyles();
  if (document.getElementById(CARD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = CARD_STYLE_ID;
  style.textContent = CARD_CSS;
  document.head.appendChild(style);
}

/** Cards in rows when there is width, stacked in portrait; rem throughout, so Larger text scales it. */
export const CARD_CSS = `
.nrl-card-pick {
  --nrl-pick-gutter: clamp(10px, 2.8vw, 24px);
  pointer-events: auto;
  position: fixed;
  inset: 0;
  z-index: 59;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: var(--nrl-safe-t) var(--nrl-safe-r) 0 var(--nrl-safe-l);
  background: radial-gradient(ellipse at center, #14213f, var(--nrl-ink) 75%);
  color: var(--nrl-text);
}
.nrl-card-head, .nrl-pick-scroll, .nrl-pick-bar { padding-inline: var(--nrl-pick-gutter); }
.nrl-card-head {
  flex: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 44px;
  align-items: center;
  gap: 4px 8px;
  padding-block: 8px 4px;
}
.nrl-pick-titles { min-width: 0; }
:root[data-nrl-dev] .nrl-card-head { padding-top: 18px; }
.nrl-card-head h2 {
  margin: 0;
  font: 400 1.375rem/1.15 var(--nrl-f-display);
  text-transform: uppercase;
}
.nrl-card-head h2:focus { outline: none; }
.nrl-pick-counts, .nrl-pick-kept, .nrl-pick-hand {
  display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px;
  color: var(--nrl-text-2); font: 500 .75rem/1.3 var(--nrl-f-num);
}
.nrl-pick-counts { margin-top: 4px; }
.nrl-pick-tools, .nrl-pick-actions, .nrl-pick-chips {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
}
.nrl-card-pick .nrl-btn { min-height: 44px; min-width: 44px; height: auto; white-space: normal; }
.nrl-card-head .nrl-screen-x { position: static; grid-column: 3; grid-row: 1; }
.nrl-card-head .nrl-screen-x::after { content: none; }
.nrl-card-head > .nrl-card-refusal { grid-column: 1 / -1; margin: 0; text-align: end; }
.nrl-pick-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding-block: 4px 12px;
}
.nrl-pick-chips { justify-content: center; margin-bottom: 8px; }
.nrl-btn.nrl-pick-chip {
  padding-inline: 10px; font-size: .75rem;
  background: var(--nrl-panel); border: 1px solid var(--nrl-line);
}
.nrl-btn.nrl-pick-chip[aria-pressed="true"] { background: var(--nrl-text); color: var(--nrl-ink); }
.nrl-pick-chip .nrl-cards-latest {
  padding: 1px 5px; border: 1px solid var(--nrl-accent); border-radius: 5px;
}
.nrl-pick-chip[aria-pressed="true"] .nrl-cards-latest { color: var(--nrl-ink); }
.nrl-pick-bar {
  flex: none;
  min-width: 0;
  padding-block: 6px calc(6px + var(--nrl-safe-b));
  background: var(--nrl-ink);
  border-top: 1px solid var(--nrl-line);
}
.nrl-pick-bar[hidden] { display: none; }
.nrl-pick-detail, .nrl-pick-bar-row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; }
.nrl-pick-bar-row { justify-content: space-between; gap: 4px 8px; }
.nrl-pick-detail { margin-block-end: 4px; font-size: .8rem; overflow-wrap: anywhere; }
.nrl-pick-detail > .nrl-card-refusal { margin: 0; }
.nrl-pick-actions { justify-content: flex-end; margin-inline-start: auto; }
.nrl-pick-slots { display: inline-flex; gap: 3px; }
.nrl-pick-slot {
  width: 13px; height: 18px; box-sizing: border-box;
  border: 1px dashed var(--nrl-muted); border-radius: 3px;
}
.nrl-pick-slot[style] {
  border: 1px solid var(--nrl-line-2);
  background: var(--nrl-panel); box-shadow: inset 0 4px var(--nrl-pick-slot-colour);
}
.nrl-card-pick .nrl-card-targets { max-height: none; overflow: visible; }
@media (max-width: 500px) {
  .nrl-pick-titles { grid-column: 1 / 3; }
  .nrl-pick-tools { grid-column: 1 / -1; justify-self: end; }
}

.nrl-card-outcome { margin: 4px 0 8px; padding: 6px 10px; border-radius: 8px; color: var(--nrl-pos); background: color-mix(in srgb, var(--nrl-pos) 12%, transparent); font-size: 0.875rem; overflow-wrap: anywhere; }
.nrl-card-problem { margin: 4px 0 8px; color: var(--nrl-neg); font-size: 0.875rem; overflow-wrap: anywhere; }
.nrl-card-row {
  display: flex; flex-wrap: wrap; justify-content: center; align-items: flex-start;
  gap: clamp(8px, 1.4vw, 12px); padding: 14px 4px 4px;
}
.nrl-card-row > div { width: 148px; max-width: 100%; }
.nrl-card-row .nrl-card-refusal { width: 100%; }
.nrl-card-kept { text-align: center; }
.nrl-card-face {
  display: flex; flex-direction: column; align-items: center; min-width: 0; gap: 6px;
}
.nrl-card-face > .nrl-cardpart { flex: 1 0 auto; }
.nrl-card-buttons { display: flex; flex-wrap: wrap; gap: 4px; margin-top: auto; width: 100%; }
.nrl-card-buttons .nrl-btn { min-height: 44px; min-width: 44px; flex: 1 1 auto; height: auto; padding: 0 6px; font-size: 0.8125rem; white-space: normal; }
.nrl-card-targets + .nrl-btn { min-height: 44px; margin-top: 0.5rem; }
.nrl-card-face > .nrl-card-refusal { margin: 0; }
.nrl-card-targets .nrl-btn { min-height: 44px; height: auto; white-space: normal; }
.nrl-card-refusal { font-size: 0.8125rem; color: var(--nrl-neg); overflow-wrap: anywhere; }
.nrl-card-pass-ask { flex: 1 1 100%; margin: 0; color: var(--nrl-text-2); font-size: 0.875rem; }
.nrl-card-targets { display: flex; flex-direction: column; gap: 6px; max-height: 50vh; overflow-y: auto; overscroll-behavior: contain; }
.nrl-card-mark { display: inline-block; padding: 0 5px; border-radius: 6px; font-size: 0.6875rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nrl-accent); border: 1px solid var(--nrl-accent); }
.nrl-cards-content { display: grid; gap: 0.875rem; }
.nrl-cards-content > h2 { margin: 0; padding-right: 44px; }
.nrl-cards-content h3 { font-size: 1rem; margin: 0 0 0.375rem; }
.nrl-cards-content p, .nrl-cards-content ul { margin: 0.25rem 0; }
.nrl-cards-content ul { padding-left: 1.25rem; }
.nrl-cards-content li { margin: 0.25rem 0; }
.nrl-cards-content summary { cursor: pointer; min-height: 44px; align-content: center; font-weight: 700; }
.nrl-cards-latest { margin-left: 0.375rem; font-size: 0.75em; color: var(--nrl-accent); }
.nrl-cards-hand { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
.nrl-card-hint { color: var(--nrl-muted); font-size: 0.8125rem; }
@media (orientation: portrait) {
  .nrl-cards-hand { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  html.nrl-rotate-on body:has(.nrl-cards-screen, .nrl-card-pick) .nrl-rotate { display: none; }
  /* A canvas paused by the rotate guard can retain its previous width. */
  body:has(.nrl-card-pick) #game-root { overflow: hidden; }
}

.nrl-card-hand-open { z-index: 61; background: rgba(5, 7, 13, .93); }
.nrl-card-hand-open .nrl-card-head { grid-template-columns: minmax(0, 1fr) 1fr 44px; }
.nrl-card-hand-open .nrl-pick-scroll { display: flex; flex-direction: column; gap: 12px; }
.nrl-card-hand-open .nrl-pick-bar .nrl-btn { min-width: 46px; min-height: 46px; }
.nrl-card-hand-open .nrl-pick-bar > .nrl-card-refusal { margin: 4px 0 0; }
.nrl-card-hand-detail {
  display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 12px; align-items: start;
  width: min(100%, 660px); margin-inline: auto;
}
.nrl-card-hand-detail .nrl-card-face { min-width: 0; }
.nrl-card-hand-context {
  background: var(--nrl-panel); border: 1px solid var(--nrl-line); border-radius: 12px;
  padding: 8px 12px; overflow-wrap: anywhere; font-size: .8125rem;
}
.nrl-card-hand-context :is(p, h3, ul) { margin: 0 0 6px; }
.nrl-card-hand-context ul { padding-inline-start: 1rem; }
.nrl-card-hand-choices {
  flex: none; display: flex; justify-content: center; align-items: stretch; gap: 6px;
  padding: 12px var(--nrl-pick-gutter) 5px;
}
.nrl-card-hand-choices[hidden] { display: none; }
.nrl-card-hand-slot {
  width: 62px; min-height: 86px; box-sizing: border-box; border: 1px dashed var(--nrl-outline); border-radius: 9px;
}
@media (max-height: 420px), (max-width: 350px) {
  .nrl-card-hand-choices > .nrl-cardpart-mini {
    --nrl-cardpart-size: 48px;
    --nrl-cardpart-height: 64px;
  }
  .nrl-card-hand-choices :is(.nrl-cardpart-art, .nrl-cardpart-portrait) { min-block-size: 27px; }
  .nrl-card-hand-choices .nrl-cardpart-portrait { width: 27px; height: 27px; image-rendering: auto; }
  .nrl-card-hand-choices .nrl-card-hand-slot { width: 48px; min-height: 64px; }
}
@media (max-width: 560px) {
  .nrl-card-hand-detail { gap: 8px; }
}
`;
