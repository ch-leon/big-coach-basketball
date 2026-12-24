// src/native/ios.ts — what only the iPhone app runs (docs/specs/ios.md): the club widgets. main.ts
// imports this behind `__NRL_PLATFORM__ === 'ios'`, which the build folds to false for the web
// and Android, so the whole module (and @capacitor/core with it) stays out of their bundles.

import { bus } from '../core/events';
import { getState } from '../core/state';
import { installClubWidgets, type ClubWidgetsNative } from './clubWidgets';
import { ClubWidgets } from './clubWidgetsPlugin';

/** The career in play, or null before there is one (a fresh install at the title screen). */
function career() {
  try {
    return getState();
  } catch {
    return null;
  }
}

/** Start the club widgets (Phase 5). Returns a stop function (tests). */
export function startIosNative(widgets: ClubWidgetsNative = ClubWidgets): () => void {
  return installClubWidgets({ bus, native: widgets, read: career });
}
