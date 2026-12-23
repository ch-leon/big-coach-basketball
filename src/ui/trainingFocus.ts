// src/ui/trainingFocus.ts — the weekly training focus (N11) at the top of TRAINING ▸ Drills
// (#1377, docs/specs/club-dock.md). It was in Squad's ⋯ tray and the Training dialog; now
// it leads the tab in every mode, free and saved at once. Drills (club loop only) and the
// plain TRAINING screen for other careers both put it first. When the coach spends points by
// hand (⚙ ▸ Settings ▸ Spend points myself, on by default in League, #1642) the focus spends
// nothing, so the note says so, counts the points waiting and links to the switch.

import { bus } from '../core/events';
import { getState, type GameState, type TrainingFocus } from '../core/state';
import { save } from '../core/save';
import { TRAINING_FOCI, focusLabel, setTrainingFocus, spendsPointsMyself } from '../systems/training';
import { button, el } from './dom';

/** Where each training focus spends automatic stat points, or, spending by hand, that it spends none. */
export function focusLine(f: TrainingFocus, byHand = false): string {
  if (byHand) return 'You spend stat points yourself on each player’s Stats tab, so your focus spends none.';
  return f === 'balanced'
    ? 'Auto-spends stat points where there’s the most room to grow.'
    : `Auto-spends stat points on ${focusLabel(f)} first when it can.`;
}

/** Stat points banked across the squad (not juniors or the departed), and how many players hold them. */
export function pointsWaiting(s: Pick<GameState, 'squad'>): { points: number; players: number } {
  let points = 0, players = 0;
  for (const p of s.squad) {
    const n = p.departed || p.junior ? 0 : Math.max(0, p.unspentPoints ?? 0);
    if (n > 0) { points += n; players += 1; }
  }
  return { points, players };
}

/** The hand-spending line under the focus: how many points wait, or none. */
export function waitingLine({ points, players }: { points: number; players: number }): string {
  if (points === 0) return 'No points waiting.';
  return `${points} point${points === 1 ? '' : 's'} waiting across ${players} player${players === 1 ? '' : 's'}.`;
}

/** The focus buttons and what the picked one does, kept in step with the save while on screen. */
export function trainingFocusStrip(): { el: HTMLElement; dispose: () => void } {
  ensureTrainingFocusStyles();
  const note = el('p', { class: 'nrl-focus-note', attrs: { 'data-focus-note': '' } });
  const buttons = TRAINING_FOCI.map((f) => {
    const b = button(focusLabel(f), () => {
      if (f === (getState().training?.focus ?? 'balanced')) return;
      setTrainingFocus(f);
      save(getState());
    }, { class: 'nrl-btn-outline' });
    b.setAttribute('data-training-focus', f);
    return b;
  });
  // Spending by hand: the points waiting and a way to the switch, beside the note.
  const waiting = el('span', { class: 'nrl-focus-waiting', attrs: { 'data-focus-waiting': '' } });
  const settings = el('button', { class: 'nrl-focus-settings', text: 'Change in Settings ▸',
    attrs: { type: 'button', 'data-focus-settings': '' }, onClick: () => bus.emit('ui:openScreen', { id: 'settings' }) });
  const spend = el('div', { class: 'nrl-focus-spend', attrs: { 'data-focus-spend': '' } }, waiting, settings);
  const strip = el('section', { class: 'nrl-focus', attrs: { 'aria-label': 'Weekly training focus', 'data-training-focus-strip': '' } },
    el('div', { class: 'nrl-focus-row' },
      el('span', { class: 'nrl-focus-label', text: 'Weekly focus · free' }),
      el('div', { class: 'nrl-focus-picks', attrs: { role: 'group', 'aria-label': 'Weekly training focus' } }, ...buttons)),
    el('div', { class: 'nrl-focus-foot' }, note, spend));
  const render = (): void => {
    const s = getState();
    const now = s.training?.focus ?? 'balanced';
    const byHand = spendsPointsMyself(s);
    for (const b of buttons) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-training-focus') === now));
      b.title = focusLine(b.getAttribute('data-training-focus') as TrainingFocus, byHand);
    }
    note.textContent = byHand ? focusLine(now, true) : `${focusLabel(now)}: ${focusLine(now)}`;
    note.setAttribute('data-spend', byHand ? 'hand' : 'focus');
    spend.hidden = !byHand;
    if (byHand) waiting.textContent = waitingLine(pointsWaiting(s));
  };
  render();
  const off = bus.on('state:changed', () => { if (strip.isConnected) render(); });
  return { el: strip, dispose: off };
}

const STYLE_ID = 'nrl-training-focus-styles';
function ensureTrainingFocusStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = TRAINING_FOCUS_CSS;
  document.head.appendChild(style);
}

export const TRAINING_FOCUS_CSS = `
.nrl-focus { flex: 0 0 auto; display: flex; flex-direction: column; gap: 2px; margin: 0 0 6px; }
.nrl-focus-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; min-width: 0; }
.nrl-focus-label { font-family: var(--nrl-f-num); font-size: 0.6875rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--nrl-muted); white-space: nowrap; }
.nrl-focus-picks { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.nrl-focus-picks > .nrl-btn { min-height: 36px; padding: 0 10px; border-radius: 8px; font-size: 0.8125rem; }
.nrl-focus-picks > .nrl-btn[aria-pressed="true"] { background: var(--nrl-accent); color: var(--nrl-on-accent); box-shadow: none; }
@media (pointer: coarse) { .nrl-focus-picks > .nrl-btn { min-height: 44px; } }
.nrl-focus-foot { display: flex; align-items: center; flex-wrap: wrap; gap: 0 10px; min-width: 0; }
.nrl-focus-note { margin: 0; font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-focus-spend[hidden] { display: none; }
.nrl-focus-spend { display: flex; align-items: center; flex-wrap: wrap; gap: 0 10px; min-width: 0; font-size: 0.75rem; color: var(--nrl-text-2); }
.nrl-focus-waiting { font-weight: 700; color: var(--nrl-text); }
.nrl-focus-settings { flex: 0 0 auto; min-height: 44px; margin: -12px -6px; padding: 0 6px; border: 0; background: none; font: inherit; font-weight: 700; color: var(--nrl-accent); cursor: pointer; }
.nrl-focus-settings:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: -8px; }
`;
