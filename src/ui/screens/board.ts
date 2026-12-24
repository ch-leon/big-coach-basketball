// src/ui/screens/board.ts — the Staff & Board screen, board objectives section and
// sacked game-over modal (GitHub #47, part of #49; Broadcast Quiet 3k). The
// Board tab shows "The board wants" (boardGoals.ts, #1379), and Staff is a catalogue of roles.
// The modal reuses the
// title/slot flow for "New club" by reloading to the title screen. The save is
// never deleted: the sacked slot stays and can be reviewed.
import { inFinalsTrial } from '../../prologue/finalsTrial';
import { bus } from '../../core/events';
import { getState, type AttackCoachSpeciality, type GameState, type StaffMember, type StaffRole } from '../../core/state';
import { getActiveSlot } from '../../core/save';
import { fmtMoney } from '../../utils/money';
import { sackedSummary } from '../../systems/board';
import { boardWantsBlock } from '../boardGoals';
import { ATTACK_COACHES, ATTACK_SPECIALITIES, STAFF, STAFF_ROLES, attackCoach, attackCoachRefusal, attackCoachWage, hireAttackCoach, hireStaff, releaseStaff, staffWage, STAFF_APPOINTMENT_PRICES } from '../../systems/staff';
import { ARMED_CLASS, armGuard, armedTap, el, button, openModal, openScreen, closeScreen, ensureStyles, guardDoubleTap, screenHead, segmented } from '../dom';
import { reloadApp, setBackLayer } from '../back';
import { cardFace, formatCardPrice, priceBadge, type CardPrice, type CardView } from '../cards';
import { ensureCardShopStyles, markShopCard } from '../cards/shop';
import { supportersText } from '../../systems/supporters';
import { ordinal } from '../../utils/ordinal';
import { addDismissalLibrary } from './rogueliteLibraryReview';

/**
 * The Board segment (3k; SuperCOOKED 52): BOARD · SEASON N over "The board wants" (#1379), the
 * same block as the top of SEASON ▸ Ladder: each goal with its state and detail, patience as
 * pips, Card Week strikes and the Roguelite academy goal.
 */
export function buildObjectivesSection(state: GameState): HTMLElement {
  const box = el('div', { class: 'nrl-board' });
  box.append(el('h2', { class: 'nrl-screen-title nrl-board-title', text: `Board · Season ${state.season}` }));
  const wants = boardWantsBlock(state, 'staff');
  if (wants) box.append(wants);
  return el('div', { class: 'nrl-board-panel' }, box);
}

const STAFF_ROW_COUNT = STAFF_ROLES.length + 1;
export const STAFF_SCREEN_TITLE = 'Staff & Board';

const STAFF_CARD_COPY = {
  assistantCoach: { effect: 'Changes plans at the break on fast-forward, like rival coaches.', iconPath: 'M4 5h16v14H4zM12 5v14M4 12h16' },
  analyst: { effect: 'Shows rivals’ trailing tactics on next-match cards and rival squad pages.', iconPath: 'M3 5h18v12H3zM8 21h8M12 17v4M7 13l3-3 3 2 4-4' },
  welfare: { effect: 'Halves grievance and outing risks. Pay asks up to 3% lower.', iconPath: 'M12 21S4 16 4 10a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z' },
};

const ATTACK_CARD_EFFECT = {
  direct: 'Block plays, short balls and the blind side.',
  width: 'Shifts, second-man plays and the cut-out ball.',
  kicking: 'Cross-field kicks for the corner and chips over the line.',
  razzle: 'Risky plays off a tap or scrum.',
};

type StaffCardId = StaffRole | AttackCoachSpeciality;

interface StaffCard {
  id: StaffCardId;
  view: CardView;
  member: StaffMember | undefined;
  wage: number;
  fee: number | undefined;
  reason: string | undefined;
  act: () => void;
}

function staffCard(
  id: StaffCardId,
  title: string,
  wage: number,
  detail: string,
  act: () => void,
  options: { member?: StaffMember | undefined; fee?: number | undefined; reason?: string | undefined; effect: string; iconPath?: string; coach?: boolean },
): StaffCard {
  const { member, fee, reason } = options;
  const weekly: CardPrice = { kind: 'cash', amount: wage, rate: 'week' };
  return {
    id, member, wage, fee, reason, act,
    view: {
      family: 'Club', type: options.coach ? 'Attack coach' : 'Staff', title,
      ...(options.iconPath ? { iconPath: options.iconPath } : {}),
      facts: [[member ? `${member.name} · appointed` : `${fmtMoney(wage)}/wk`]],
      effect: options.effect,
      ...(member && options.coach && detail ? { hint: detail } : {}),
      promise: member ? 'Hired' : 'Hire',
      price: fee === undefined ? weekly : { kind: 'cash', amount: fee, rate: 'once' },
      ...(reason ? { availability: { kind: 'refused', reason } } : {}),
      description: [member ? `${member.name} · appointed` : formatCardPrice(weekly), detail].join('. '),
    },
  };
}

function staffCatalogue(state: GameState): { roles: StaffCard[]; coaches: StaffCard[]; coach: StaffMember | null } {
  const roles = STAFF_ROLES.map((role) => {
    const def = STAFF[role];
    const member = state.staff.find((m) => m.role === role);
    const fee = member ? undefined : STAFF_APPOINTMENT_PRICES[role];
    return staffCard(role, def.title, member?.wage ?? staffWage(state, role), def.blurb,
      () => { if (member) releaseStaff(role); else hireStaff(role); },
      { ...STAFF_CARD_COPY[role], member, fee, reason: fee !== undefined && state.money < fee ? 'Not enough cash' : undefined });
  });
  const coach = attackCoach(state);
  const coaches = coach ? [
    staffCard('attackCoach', coach.speciality ? ATTACK_COACHES[coach.speciality].title : 'Attack Coach',
      coach.wage, coach.speciality ? ATTACK_COACHES[coach.speciality].blurb : '', () => { releaseStaff('attackCoach'); },
      { member: coach, coach: true, effect: 'Plays you buy stay if he goes.' }),
  ] : ATTACK_SPECIALITIES.map((sp) => {
    const def = ATTACK_COACHES[sp];
    const fee = STAFF_APPOINTMENT_PRICES[sp];
    const reason = attackCoachRefusal(state, sp) ?? (state.money < fee ? 'Not enough cash' : undefined);
    return staffCard(sp, def.title, attackCoachWage(state, sp), def.blurb, () => { hireAttackCoach(sp); },
      { fee, reason, coach: true, effect: ATTACK_CARD_EFFECT[sp] });
  });
  return { roles, coaches, coach };
}

function staffAction(card: StaffCard, onArm: (cancel: () => void) => void): HTMLElement {
  const label = card.member ? 'Release' : 'Hire';
  let armedAt: number | undefined;
  const act = button(label, () => {
    if (!card.member) { card.act(); return; }
    if (armedAt === undefined) {
      armedAt = performance.now();
      act.textContent = 'Really release?';
      act.classList.add(ARMED_CLASS);
      onArm(armGuard(() => {
        armedAt = undefined;
        act.textContent = label;
        act.classList.remove(ARMED_CLASS);
      }));
      return;
    }
    if (armedTap(performance.now() - armedAt)) card.act();
  }, { class: card.member ? 'nrl-btn-danger' : 'nrl-btn-primary' });
  act.setAttribute('data-staff-action', card.id);
  act.disabled = !!card.reason;
  if (card.fee !== undefined) act.replaceChildren('Hire · ', priceBadge({ kind: 'cash', amount: card.fee }, 'long'));

  return el('div', { class: 'nrl-shop-bar' },
    el('div', { class: 'nrl-shop-summary' }, el('b', { text: card.view.title }),
      el('p', { class: 'nrl-shop-detail', text: `${card.member ? `${card.member.name} · appointed · ` : ''}${card.fee === undefined ? '' : `${fmtMoney(card.fee)} once · `}${fmtMoney(card.wage)}/wk` }),
      ...(card.reason ? [el('p', { class: 'nrl-shop-reason', text: card.reason })] : [])),
    act);
}

export function openStaffScreen(): HTMLElement {
  ensureBoardStyles();
  ensureCardShopStyles();
  const board = el('div', { class: 'nrl-staff-board nrl-shop-scroll' });
  const label = el('div', { class: 'nrl-label nrl-staff-label' });
  const list = el('div', { class: 'nrl-staff-list nrl-shop-scroll' });
  const bar = el('div', { class: 'nrl-staff-bar' });
  const staff = el('div', { class: 'nrl-staff-col' }, label, list, bar);
  let selected: StaffCardId | undefined;
  let cancelConfirm: (() => void) | undefined;
  let panel: 'staff' | 'board' = 'staff';
  const tabs = segmented([{ id: 'staff', label: 'Staff' }, { id: 'board', label: 'Board' }], panel, (id) => {
    cancelConfirm?.();
    selected = undefined;
    panel = id;
    tabs.set(id);
    render();
  }, { label: 'Staff & Board section' });
  const sheet = el('div', { class: 'nrl-screen nrl-staff nrl-card-shop' },
    screenHead(STAFF_SCREEN_TITLE, { controls: [tabs.el] }), staff, board);
  guardDoubleTap(sheet);

  const render = (): void => {
    const state = getState();
    staff.hidden = panel !== 'staff';
    board.hidden = panel !== 'board';
    board.replaceChildren(buildObjectivesSection(state));
    if (staff.hidden) return;

    const { roles, coaches, coach } = staffCatalogue(state);
    if (selected && ![...roles, ...coaches].some((card) => card.id === selected)) {
      selected = coach?.speciality === selected ? 'attackCoach' : undefined;
    }
    const showAction = (card?: StaffCard): void => {
      cancelConfirm?.();
      cancelConfirm = undefined;
      const focused = document.activeElement === bar.querySelector('[data-staff-action]');
      bar.replaceChildren(...(card ? [staffAction(card, (cancel) => { cancelConfirm = cancel; })] : []));
      if (focused) bar.querySelector<HTMLElement>('[data-staff-action]')?.focus();
    };
    const face = (card: StaffCard): HTMLElement => {
      const node = cardFace(card.view, {
        selected: selected === card.id,
        onSelect: () => {
          markShopCard(list.querySelector('[data-selected]'), false);
          selected = card.id;
          markShopCard(node, true);
          showAction(card);
        },
      });
      node.setAttribute('data-staff-card', card.id);
      if (roles.includes(card)) node.setAttribute('data-staff', card.id);
      if (!coach && coaches.includes(card)) node.setAttribute('data-hire-attack', card.id);
      return node;
    };

    label.textContent = `Staff · ${state.staff.length} of ${STAFF_ROW_COUNT} hired`;
    list.replaceChildren(
      el('div', { class: 'nrl-shop-grid' }, ...roles.map(face)),
      el('section', { class: 'nrl-staff-coaches', attrs: { 'data-staff': 'attackCoach', ...(coach?.speciality ? { 'data-speciality': coach.speciality } : {}) } },
        el('h3', { class: 'nrl-label', text: 'Attack Coach · one at a time' }),
        el('p', { class: 'nrl-shop-detail', text: 'Opens a family of set plays to buy on the Playbook. Plays you buy stay if he goes.' }),
        el('div', { class: 'nrl-shop-grid' }, ...coaches.map(face))));
    showAction([...roles, ...coaches].find((card) => card.id === selected));
  };
  render();
  const off = bus.on('state:changed', () => { if (sheet.isConnected) render(); });
  return openScreen(sheet, () => { cancelConfirm?.(); off(); }, 'staff');
}

/** Game-over modal (a full-time-style card). Stays until "New club"; the save is kept in its slot. */
export function openSackedScreen(state: GameState = getState()): HTMLElement {
  ensureBoardStyles();
  closeScreen();
  const sum = sackedSummary(state);
  // SuperCOOKED 63: four career tiles, each from sackedSummary (state.history, reputation).
  const tile = (label: string, value: string): HTMLElement =>
    el('div', { class: 'nrl-sacked-chip' }, el('span', { class: 'nrl-label', text: label }), el('b', { class: 'nrl-display', text: value }));
  const content = el('div', { class: 'nrl-sacked', attrs: { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'You have been sacked' } });
  const head = el('h2', { text: "You're " });
  head.append(el('span', { class: 'nrl-sacked-hot', text: 'cooked.' }));
  const note = el('p', { class: 'nrl-sacked-note', text: `Your save in slot ${getActiveSlot()} is kept. Start a new club in any slot.` });
  const newClub = button('New club ▸', () => {
    if (typeof location !== 'undefined') reloadApp(); // back to the title/slot flow (#34)
  }, { class: 'nrl-btn-primary' });
  const actions = el('div', { class: 'nrl-sacked-actions' }, newClub);
  content.append(
    el('div', { class: 'nrl-sacked-tag nrl-num', text: `Sacked · end of season ${sum.season}` }),
    head,
    el('p', { class: 'nrl-sacked-reason', text: `${state.clubName} have let you go. ${sum.reason}` }),
    el('div', { class: 'nrl-sacked-chips' },
      tile('Seasons', String(sum.seasons)),
      tile('Titles', String(sum.premierships)),
      tile('Best', sum.bestFinish ? ordinal(sum.bestFinish) : '—'),
      tile('Supporters', supportersText(sum.reputation))),
    note,
  );
  addDismissalLibrary(state, content, note, actions);
  content.append(actions);
  // Not a closable dialog: a tap beside the card does nothing, and the game
  // cannot advance while sacked.
  const backdrop = openModal(content, { class: 'nrl-sacked-modal', dismissible: false, initialFocus: newClub });
  // System Back leaves it up too; New club is the only way on.
  setBackLayer(backdrop, () => {});
  return backdrop;
}

/** Show the game-over modal on 'board:sacked' and for an already-sacked loaded save. */
export function initBoardUi(): () => void {
  // The launch demo's board gives its verdict after the club (#1321, ui/prologue/ending.ts).
  if (inFinalsTrial()) return () => {};
  if (getState().sacked) openSackedScreen();
  return bus.on('board:sacked', () => openSackedScreen());
}

// ── Styles (injected once, beside the shared kit) ───────────────────────────

const BOARD_STYLE_ID = 'nrl-board-styles';

function ensureBoardStyles(): void {
  if (typeof document === 'undefined') return;
  ensureStyles();
  if (document.getElementById(BOARD_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = BOARD_STYLE_ID;
  style.textContent = BOARD_CSS;
  document.head.appendChild(style);
}

export const BOARD_CSS = `
.nrl-board { display: flex; flex-direction: column; gap: 6px; }
.nrl-board .nrl-board-title { margin: 0; letter-spacing: 0.04em; line-height: 30px; white-space: normal; }
.nrl-staff-col { display: flex; flex: 1 1 auto; flex-direction: column; min-height: 0; }
.nrl-staff-col[hidden], .nrl-staff-board[hidden] { display: none; }
.nrl-staff .nrl-seg .nrl-btn { min-height: 44px; }
.nrl-staff-label { margin: 0 0 2px 8px; }
.nrl-staff-coaches { padding-top: 8px; border-top: 1px solid var(--nrl-line); }
.nrl-staff-coaches > h3, .nrl-staff-coaches > p { margin: 0 8px 2px; }

/* SuperCOOKED 63: the sacked card, navy with a red edge, centred. */
.nrl-modal.nrl-sacked-modal { width: min(540px, calc(100vw - 24px)); max-width: none; border-radius: 18px; padding: 18px 22px; border: 1px solid color-mix(in srgb, var(--nrl-alert) 45%, transparent); }
.nrl-sacked { display: flex; flex-direction: column; gap: 10px; }
.nrl-sacked-tag { align-self: flex-start; font-size: 0.625rem; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; padding: 4px 9px; border-radius: 10px;
  background: color-mix(in srgb, var(--nrl-alert) 15%, transparent); border: 1px solid color-mix(in srgb, var(--nrl-alert) 50%, transparent); color: color-mix(in srgb, var(--nrl-alert) 80%, #fff); }
.nrl-sacked h2 { margin: 0; font-size: 2.875rem; line-height: 0.95; }
.nrl-sacked-hot { color: var(--nrl-accent); }
.nrl-sacked p { margin: 0; }
.nrl-sacked-reason { font-size: 0.9375rem; color: var(--nrl-text-2); line-height: 1.45; }
.nrl-sacked-chips { display: flex; gap: 6px; }
.nrl-sacked-chip { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 12px; background: var(--nrl-panel); border: 1px solid var(--nrl-line); }
.nrl-sacked-chip .nrl-label { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.14em; }
.nrl-sacked-chip b { font-size: 1.25rem; font-weight: 400; }
.nrl-sacked-note { font-size: 0.75rem; color: var(--nrl-muted); }
.nrl-sacked-actions { display: flex; }
.nrl-sacked-actions .nrl-btn { flex: 1; min-height: 50px; border-radius: 10px; font-size: 1.0625rem; }
.nrl-modal.nrl-sacked-modal:has([data-sacked-library]) { display: flex; flex-direction: column; max-height: calc(100dvh - 16px); }
.nrl-sacked:has([data-sacked-library]) { min-height: 0; }
.nrl-sacked [data-sacked-panel] { overflow-y: auto; overscroll-behavior: contain; min-height: 0; }
.nrl-sacked [data-sacked-panel]:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 2px; }
.nrl-sacked-result { display: flex; flex-direction: column; gap: inherit; }
.nrl-sacked-result > * { flex-shrink: 0; }
.nrl-sacked-actions:has([data-sacked-library]) { gap: 8px; flex: none; }
.nrl-sacked-actions:has([data-sacked-library]) .nrl-btn { min-width: 0; white-space: normal; padding: 4px 8px; }
.nrl-sacked [data-library-review] { font-size: .8125rem; line-height: 1.3; overflow-wrap: anywhere; background: var(--nrl-panel); border: 1px solid var(--nrl-line); border-radius: 12px; padding: 8px 12px; }
.nrl-sacked [data-library-review] .nrl-label { color: var(--nrl-accent); margin-bottom: 4px; }
.nrl-sacked [data-library-review] ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13em), 1fr)); gap: 4px 10px; padding: 0; margin: 6px 0 0; list-style: none; }
.nrl-sacked [data-library-review] li { margin: 0; }
.nrl-sacked [data-library-retry] { display: block; width: 100%; white-space: normal; margin-top: 6px; }
.nrl-sacked [data-library-retry][hidden] { display: none; }
@media (min-width: 560px) and (max-height: 400px) {
  .nrl-sacked-result { display: grid; grid-template-columns: auto 1fr; align-items: center; }
  .nrl-sacked-result > :is(p, .nrl-sacked-chips) { grid-column: 1 / -1; }
  .nrl-sacked-result .nrl-sacked-tag { align-self: center; letter-spacing: .1em; padding: 4px 7px; }
  .nrl-sacked .nrl-sacked-result h2 { font-size: 1.5rem; text-align: right; }
  .nrl-sacked-result .nrl-sacked-reason { font-size: .875rem; line-height: 1.3; }
  .nrl-sacked-result .nrl-sacked-chip { padding: 5px 8px; }
  .nrl-sacked-result .nrl-sacked-chip b { font-size: 1.125rem; }
}
@media (max-height: 420px) {
  .nrl-modal.nrl-sacked-modal { padding: 10px 18px; }
  .nrl-sacked { gap: 6px; }
  .nrl-sacked h2 { font-size: 1.875rem; }
  .nrl-sacked-actions .nrl-btn { min-height: 44px; }
}
`;
