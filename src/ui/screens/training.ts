// src/ui/screens/training.ts — the TRAINING tab (#1377, docs/specs/club-dock.md). It opens in
// every mode: with the club loop on it is Drills (drills.ts: the weekly focus on top, then
// the drills, beside the Kit bag segment); in Card Week and careers without the loop,
// where Drills and the Kit bag open nothing, it is the weekly focus and a line saying so.

import { getState } from '../../core/state';
import { clubLoopOn } from '../../systems/clubLoop';
import { el, openScreen, screenHead } from '../dom';
import { trainingTabs } from '../dockTabs';
import { trainingFocusStrip } from '../trainingFocus';
import { openDrillsScreen } from './drills';

/** Outside the club loop: what TRAINING says under the focus. */
export const TRAINING_NO_DRILLS = 'Drills and the Kit bag are part of a League career with Card Week off.';

/** Open TRAINING, keyed 'training', in any career. */
export function openTrainingScreen(): HTMLElement {
  if (clubLoopOn(getState())) {
    const drills = openDrillsScreen();
    if (drills) return drills;
  }
  const focus = trainingFocusStrip();
  const screen = el('div', { class: 'nrl-screen nrl-training', attrs: { 'data-training-screen': '' } },
    screenHead('', { lead: [trainingTabs('training')] }),
    el('div', { class: 'nrl-training-body' }, focus.el,
      el('p', { class: 'nrl-training-note', text: TRAINING_NO_DRILLS })));
  ensureTrainingStyles();
  return openScreen(screen, focus.dispose, 'training');
}

const STYLE_ID = 'nrl-training-styles';
function ensureTrainingStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.nrl-training-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding-top: 4px; }
.nrl-training-note { margin: 8px 0 0; font-size: 0.8125rem; color: var(--nrl-muted); }
`;
  document.head.appendChild(style);
}
