// src/ui/screens/board.ts — the Staff & Board screen, board objectives section and
// sacked game-over modal (GitHub #47, part of #49; Broadcast Quiet 3k). The
// Board tab shows patience and objectives, and Staff is a catalogue of roles.
// The modal reuses the
// title/slot flow for "New club" by reloading to the title screen. The save is
// never deleted: the sacked slot stays and can be reviewed.
import { bus } from '../../core/events';
import { getState, type AttackCoachSpeciality, type GameState, type Objective, type StaffMember, type StaffRole } from '../../core/state';
import { getActiveSlot } from '../../core/save';
import { BOARD } from '../../config';
import { fmtMoney } from '../../utils/money';
import { FINALS_OBJECTIVE_CLAUSE, objectiveLine, objectiveRisk, sackedSummary } from '../../systems/board';
import { runwayWeeks } from '../../systems/runway';
import { ladderPosition } from '../../systems/fixtures';
import { ATTACK_COACHES, ATTACK_SPECIALITIES, STAFF, STAFF_ROLES, attackCoach, attackCoachRefusal, attackCoachWage, hireAttackCoach, hireStaff, releaseStaff, staffWage, STAFF_APPOINTMENT_PRICES } from '../../systems/staff';
import { ARMED_CLASS, armGuard, armedTap, el, button, openModal, openScreen, closeScreen, ensureStyles, guardDoubleTap, screenHead, segmented } from '../dom';
import { reloadApp, setBackLayer } from '../back';
import { cardFace, formatCardPrice, priceBadge, type CardPrice, type CardView } from '../cards';
import { ensureCardShopStyles, markShopCard } from '../cards/shop';
import { supportersText } from '../../systems/supporters';
import { ordinal } from '../../utils/ordinal';

/** How an objective stands (3k): ON TRACK / AT RISK while the season runs, MET / FAILED once reviewed, PENDING before a ball is kicked. */
export type ObjectiveStatus = 'on-track' | 'at-risk' | 'pending' | 'met' | 'failed' | 'off-track';

/** The status chip's words. */
export const OBJECTIVE_STATUS_LABEL: Record<ObjectiveStatus, string> = {
  'on-track': 'On track', 'at-risk': 'At risk', pending: 'Pending', met: 'Met', failed: 'Failed', 'off-track': 'Off track',
};

/**
 * Where an objective stands today, read the way the board will at the season's
 * end (systems/board evaluateObjective): the ladder place against the target,
 * the bank against the floor, the facilities against the count, the club above
 * the rival. Pure.
 */
export function objectiveStatus(o: Objective, state: Pick<GameState, 'money' | 'facilities' | 'league' | 'clubId'>): ObjectiveStatus {
  if (o.status === 'met') return 'met';
  if (o.status === 'missed') return 'failed';
  const started = state.league.ladder.some((r) => r.played > 0);
  const pos = (id: string): number => ladderPosition(state as GameState, id);
  switch (o.kind) {
    case 'finals': return !started ? 'pending' : pos(state.clubId) > 0 && pos(state.clubId) <= o.target ? 'on-track' : 'at-risk';
    case 'solvent': return state.money >= o.target ? 'on-track' : 'at-risk';
    case 'build': return state.facilities.length >= o.target ? 'on-track' : 'at-risk';
    case 'beatRival': {
      if (!started || !o.rivalId) return 'pending';
      const rival = pos(o.rivalId);
      return rival > 0 && pos(state.clubId) < rival ? 'on-track' : 'at-risk';
    }
    default: return 'pending';
  }
}

/**
 * The words on the objective card. A finals goal from before this rule still
 * reads as a ladder place; the card says the grand final or the title counts.
 */
export function objectiveCardText(o: Objective): string {
  if (o.kind !== 'finals' || o.text.toLowerCase().includes(FINALS_OBJECTIVE_CLAUSE)) return o.text;
  return `${o.text} (${FINALS_OBJECTIVE_CLAUSE})`;
}

/** The detail after the objective's text ("currently 4th", "now $120,000"), from objectiveLine. */
function objectiveDetail(o: Objective, state: GameState): string {
  const line = objectiveLine(o, state);
  const cut = line.indexOf(' — ');
  const detail = cut < 0 ? '' : line.slice(cut + 3);
  // Reviewed: the chip says met / missed, and "pending" says nothing the chip doesn't.
  return o.status !== 'pending' || detail === 'pending' ? '' : detail;
}

/** The board (3k; SuperCOOKED 52): BOARD · SEASON N, patience as pips, and each objective as a card with its chip. */
export function buildObjectivesSection(state: GameState): HTMLElement {
  const box = el('div', { class: 'nrl-board' });
  box.append(el('h2', { class: 'nrl-screen-title nrl-board-title', text: `Board · Season ${state.season}` }));
  // One pip a point of patience: lit while it lasts, red at two or less.
  const pips = Array.from({ length: BOARD.MAX_PATIENCE }, (_, i) => el('i', { class: i < state.boardPatience ? 'nrl-board-pip-on' : '' }));
  box.append(el('div', { class: 'nrl-board-patience', attrs: { 'aria-label': `Board patience ${state.boardPatience} of ${BOARD.MAX_PATIENCE}` } },
    el('span', { class: 'nrl-label', text: 'Patience' }),
    el('span', { class: `nrl-board-pips${state.boardPatience <= 2 ? ' nrl-board-pips-low' : ''}`, attrs: { 'aria-hidden': 'true' } }, ...pips),
    el('span', { class: 'nrl-num', text: `${state.boardPatience}/${BOARD.MAX_PATIENCE}` })));
  if (state.objectives.length === 0) {
    box.append(el('p', { class: 'nrl-board-empty', text: 'The board will set goals once the season is under way.' }));
  } else {
    // #368: while the season runs, the board's own risk read (systems/board objectiveRisk, from the
    // same runway as the money readout), so this screen and the hub's chip never disagree.
    const runway = runwayWeeks(state);
    for (const o of state.objectives) {
      const now = objectiveStatus(o, state);
      const st: ObjectiveStatus = now === 'on-track' || now === 'at-risk' ? objectiveRisk(o, state, runway) : now;
      const detail = objectiveDetail(o, state);
      box.append(el('div', { class: `nrl-board-obj nrl-board-${o.status}`, attrs: { 'data-objective': o.kind, 'data-status': st } },
        el('div', { class: 'nrl-board-obj-text' }, el('span', { text: objectiveCardText(o) }), ...(detail ? [el('small', { text: detail })] : [])),
        el('span', { class: `nrl-board-status nrl-board-status-${st}`, text: OBJECTIVE_STATUS_LABEL[st] })));
    }
  }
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
  const content = el('div', { class: 'nrl-sacked', attrs: { role: 'alertdialog', 'aria-label': 'You have been sacked' } });
  const head = el('h2', { text: "You're " });
  head.append(el('span', { class: 'nrl-sacked-hot', text: 'cooked.' }));
  content.append(
    el('div', { class: 'nrl-sacked-tag nrl-num', text: `Sacked · end of season ${sum.season}` }),
    head,
    el('p', { class: 'nrl-sacked-reason', text: `${state.clubName} have let you go. ${sum.reason}` }),
    el('div', { class: 'nrl-sacked-chips' },
      tile('Seasons', String(sum.seasons)),
      tile('Titles', String(sum.premierships)),
      tile('Best', sum.bestFinish ? ordinal(sum.bestFinish) : '—'),
      tile('Supporters', supportersText(sum.reputation))),
    el('p', { class: 'nrl-sacked-note', text: `Your save in slot ${getActiveSlot()} is kept. Start a new club in any slot.` }),
    el('div', { class: 'nrl-sacked-actions' }, button('New club ▸', () => {
      if (typeof location !== 'undefined') reloadApp(); // back to the title/slot flow (#34)
    }, { class: 'nrl-btn-primary' })),
  );
  // Not a closable dialog: a tap beside the card does nothing, and the game
  // cannot advance while sacked.
  const backdrop = openModal(content, { class: 'nrl-sacked-modal' });
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) e.stopImmediatePropagation(); }, true);
  // System Back leaves it up too; New club is the only way on.
  setBackLayer(backdrop, () => {});
  return backdrop;
}

/** Show the game-over modal on 'board:sacked' and for an already-sacked loaded save. */
export function initBoardUi(): () => void {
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
.nrl-board-patience { display: flex; align-items: center; gap: 8px; }
.nrl-board-patience .nrl-num { font-size: 0.8125rem; font-weight: 500; }
.nrl-board-patience .nrl-label { font-family: var(--nrl-f-num); font-size: 0.625rem; letter-spacing: 0.16em; }
/* SuperCOOKED 52: patience as pips, one a point. */
.nrl-board-pips { flex: 1 1 auto; display: flex; gap: 3px; }
.nrl-board-pips i { flex: 0 1 22px; height: 8px; border-radius: 4px; background: var(--nrl-line); }
.nrl-board-pips i.nrl-board-pip-on { background: var(--nrl-text); }
.nrl-board-pips.nrl-board-pips-low i.nrl-board-pip-on { background: var(--nrl-neg); }
/* Each objective a ringed card with one status chip. */
.nrl-board-obj { display: flex; align-items: center; justify-content: space-between; gap: 10px; background: var(--nrl-panel); border: 1px solid var(--nrl-line); border-radius: 12px; padding: 8px 10px; font-size: 0.875rem; }
.nrl-board-obj-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
.nrl-board-obj-text > span { font-weight: 600; overflow-wrap: break-word; }
.nrl-board-obj-text small { font-size: 0.6875rem; color: var(--nrl-muted); }
.nrl-board-status { display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 11px; border: 1px solid currentColor; font-size: 0.6875rem; font-weight: 700; white-space: nowrap; background: color-mix(in srgb, currentColor 12%, transparent); }
.nrl-board-status-on-track, .nrl-board-status-met { color: var(--nrl-pos); }
.nrl-board-status-at-risk { color: var(--nrl-accent); }
.nrl-board-status-failed, .nrl-board-status-off-track { color: var(--nrl-neg); }
.nrl-board-status-pending { color: var(--nrl-muted); }
.nrl-board-empty { color: var(--nrl-muted); margin: 4px 0; }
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
@media (max-height: 420px) {
  .nrl-modal.nrl-sacked-modal { padding: 10px 18px; }
  .nrl-sacked { gap: 6px; }
  .nrl-sacked h2 { font-size: 1.875rem; }
  .nrl-sacked-actions .nrl-btn { min-height: 44px; }
}
`;
