// System Back, installed once before the title can open a dialog.
import { activeScreen, closeModal, closeScreen, dialogOpen, onDialogChange, onScreenChange } from './dom';
import { APP_PLATFORM } from '../platform';

type Action = () => void;
let officeBack: Action | null = null;
let matchBack: Action | null = null;
let sync: Action | undefined;
// A page that is reloading must not also step the history back: that Back
// would cancel the reload and leave the player in the game.
let leaving = false;
// Layers that dom.ts does not track: a review nested inside a dialog, or a
// dialog that Back must not close. Each lives while its element is attached.
const layers: { owner: Element; action: Action }[] = [];

// Replacing a sheet can close and reopen the slot in the same turn.
function changed(): void {
  if (sync) queueMicrotask(sync);
}

export function setOfficeBack(action: Action | null): void {
  officeBack = action;
  changed();
}

export function setMatchBack(action: Action | null): void {
  matchBack = action;
  changed();
}

/**
 * Give Back a custom action while the owner element stays in the page. The newest
 * attached, visible layer wins. Remove it explicitly if its element will remain
 * attached. Pass a no-op to keep a dialog that must not be dismissed.
 */
export function setBackLayer(owner: Element, action: Action): Action {
  const layer = { owner, action };
  layers.push(layer);
  changed();
  return () => {
    const index = layers.indexOf(layer);
    if (index === -1) return;
    layers.splice(index, 1);
    changed();
  };
}

function topLayer(): (typeof layers)[number] | null {
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i]!;
    const { owner } = layer;
    if (!owner.isConnected) layers.splice(i, 1);
    else if (owner.closest('[inert]')) continue;
    // A hidden overlay (such as challenge help) stays registered but waits.
    else if (!owner.hasAttribute('hidden')) return layer;
  }
  return null;
}

export function isTopBackLayer(owner: Element): boolean {
  return topLayer()?.owner === owner;
}

function topAction(): Action | null {
  const layer = topLayer();
  if (layer) return layer.action;
  if (dialogOpen()) return closeModal;
  if (activeScreen()) return closeScreen;
  return officeBack ?? matchBack;
}

export function closeTopMost(): boolean {
  const action = topAction();
  if (!action) return false;
  // Consume Back at the rotate prompt while preserving the covered layer and its history entry.
  if (document.querySelector('.nrl-rotate')?.getClientRects().length) return true;
  action();
  return true;
}

async function installAndroidBack(): Promise<void> {
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', closeTopMost);
  // Disabled in capacitor.config.ts so the original dispatcher handles an empty stack.
  let enabled = false;
  sync = () => {
    const needed = topAction() !== null;
    if (enabled === needed) return;
    enabled = needed;
    void App.toggleBackButtonHandler({ enabled });
  };
  sync();
}

/** Reload the page for good (save and quit, a new club). Back stops managing the history first. */
export function reloadApp(): void {
  leaving = true;
  location.reload();
}

function installBrowserBack(): void {
  // A fragment is a same-document navigation. Back returns to the original
  // URL, and setting it again replaces the forward entry, even for nested UI.
  const marker = '#nrl-back';
  const marked = () => window.location.hash === marker;
  let retiring = false;
  const reconcile = () => {
    if (retiring || leaving) return;
    if (topAction()) {
      if (!marked()) window.location.hash = marker;
    } else if (marked()) {
      retiring = true;
      history.back();
    }
  };
  window.addEventListener('hashchange', (event) => {
    if (new URL(event.oldURL).hash !== marker) {
      // Forward into a marker entry with nothing open: step back off it once,
      // without the empty-screen branch below issuing a second Back.
      if (marked() && !retiring && !topAction()) {
        retiring = true;
        history.back();
      }
      return;
    }
    // A tap on Close already did the work. A new sheet may have opened since.
    if (leaving) return;
    if (!retiring && !closeTopMost()) {
      // A reload may have restored the marker over an empty title screen.
      history.back();
      return;
    }
    retiring = false;
    reconcile();
  });
  sync = reconcile;
  if (topAction()) reconcile();
}

export function installBack(): void {
  if (APP_PLATFORM === 'ios') return;
  onDialogChange(changed);
  onScreenChange(changed);
  if (APP_PLATFORM === 'android') void installAndroidBack();
  else installBrowserBack();
}
