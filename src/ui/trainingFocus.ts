// src/ui/trainingFocus.ts — the weekly training focus (N11) at the top of TRAINING ▸ Drills
// (#1377, docs/specs/club-dock.md). It was in Squad's ⋯ tray and the Training dialog; now
// it leads the tab in every mode, free and saved at once. Drills (club loop only) and the
// plain TRAINING screen for other careers both put it first.

import { bus } from '../core/events';
import { getState, type TrainingFocus } from '../core/state';
import { save } from '../core/save';
import { TRAINING_FOCI, focusLabel, setTrainingFocus } from '../systems/training';
import { button, el } from './dom';

/** Where each training focus spends automatic stat points. */
export function focusLine(f: TrainingFocus): string {
  return f === 'balanced'
    ? 'Auto-spends stat points where there’s the most room to grow.'
    : `Auto-spends stat points on ${focusLabel(f)} first when it can.`;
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
    b.title = focusLine(f);
    return b;
  });
  const strip = el('section', { class: 'nrl-focus', attrs: { 'aria-label': 'Weekly training focus', 'data-training-focus-strip': '' } },
    el('div', { class: 'nrl-focus-row' },
      el('span', { class: 'nrl-focus-label', text: 'Weekly focus · free' }),
      el('div', { class: 'nrl-focus-picks', attrs: { role: 'group', 'aria-label': 'Weekly training focus' } }, ...buttons)),
    note);
  const render = (): void => {
    const now = getState().training?.focus ?? 'balanced';
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.getAttribute('data-training-focus') === now));
    note.textContent = `${focusLabel(now)}: ${focusLine(now)}`;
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
.nrl-focus-note { margin: 0; font-size: 0.75rem; color: var(--nrl-text-2); }
`;
