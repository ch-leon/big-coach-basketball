import { isTopBackLayer, setBackLayer } from './back';
import { button, dialogOpen, el, onDialogChange } from './dom';

/** Give a visible button menu first refusal of Back and keep keyboard focus inside it. */
export function activateMenu(menu: HTMLElement, dismiss: (restoreFocus: boolean) => void): () => void {
  const buttons = () => Array.from(menu.querySelectorAll<HTMLButtonElement>('button'))
    .filter((button) => !button.hidden && !button.disabled);
  const onKey = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || !isTopBackLayer(menu)) return;

    const key = event.key === 'Tab' ? (event.shiftKey ? 'ArrowUp' : 'ArrowDown') : event.key;
    if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      dismiss(true);
      return;
    }

    const items = buttons();
    const index = items.findIndex((item) => item === document.activeElement);
    let next: number;
    switch (key) {
      case 'Home': next = 0; break;
      case 'End': next = items.length - 1; break;
      case 'ArrowDown':
      case 'ArrowRight':
        next = index === items.length - 1 ? 0 : index + 1;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        next = index <= 0 ? items.length - 1 : index - 1;
        break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    items[next]?.focus();
  };

  const unregisterBack = setBackLayer(menu, () => dismiss(true));
  const offDialog = onDialogChange(() => { if (dialogOpen()) dismiss(false); });
  document.addEventListener('keydown', onKey, true);
  buttons()[0]?.focus();
  return () => {
    document.removeEventListener('keydown', onKey, true);
    unregisterBack();
    offDialog();
  };
}

/** Shared positioning and document-listener lifetime for menus attached to screen controls. */
export interface AnchoredMenu {
  readonly isOpen: boolean;
  open(menu: HTMLElement): void;
  close(restoreFocus?: boolean): void;
  dispose(): void;
}

export function anchoredMenu(trigger: HTMLElement): AnchoredMenu {
  let menu: HTMLElement | null = null;
  let disposed = false;
  let releaseMenu: (() => void) | null = null;
  let observer: MutationObserver | null = null;

  const position = (): boolean => {
    const host = trigger.closest('.nrl-screen') as HTMLElement | null;
    if (!host || !menu) return false;
    const hostRect = host.getBoundingClientRect();
    const triggerRect = trigger.getBoundingClientRect();
    const top = Math.round(triggerRect.bottom - hostRect.top + 4);
    menu.style.top = `${top}px`;
    menu.style.maxHeight = `calc(100% - ${top + 4}px)`;
    menu.style.right = `${Math.max(14, Math.round(hostRect.right - triggerRect.right))}px`;
    return true;
  };

  const cleanupListeners = (): void => {
    if (!releaseMenu) return;
    releaseMenu();
    releaseMenu = null;
    document.removeEventListener('pointerdown', outside, true);
    if (typeof window !== 'undefined') window.removeEventListener('resize', onResize);
    observer?.disconnect();
    observer = null;
  };

  const close = (restoreFocus = false): void => {
    menu?.remove();
    menu = null;
    trigger.setAttribute('aria-expanded', 'false');
    cleanupListeners();
    if (restoreFocus && trigger.isConnected) trigger.focus();
  };

  const outside = (event: Event): void => {
    const open = menu;
    if (!open) return;
    if (!trigger.isConnected || !open.isConnected) { close(); return; }
    const target = event.target as Node | null;
    if (target && !trigger.contains(target) && !open.contains(target)) close();
  };

  const onResize = (): void => {
    if (!trigger.isConnected || !menu?.isConnected || !position()) close();
  };

  return {
    get isOpen(): boolean { return menu !== null; },
    open(next): void {
      if (disposed || !trigger.isConnected) return;
      if (menu) close();
      const host = trigger.closest('.nrl-screen') as HTMLElement | null;
      if (!host) return;
      menu = next;
      if (!position()) { menu = null; return; }
      host.append(next);
      trigger.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', outside, true);
      releaseMenu = activateMenu(next, close);
      if (typeof window !== 'undefined') window.addEventListener('resize', onResize);
      if (typeof MutationObserver !== 'undefined' && document.documentElement) {
        observer = new MutationObserver(() => {
          if (!trigger.isConnected || !menu?.isConnected) close();
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
      }
    },
    close,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      close();
    },
  };
}

export interface PopItem<T extends string> { id: T; label: string; title?: string }

/**
 * A header button ("SORT: OVR ▾") that opens a small tray of choices under it,
 * over the sheet; the picked one is yellow. A tap outside or a pick closes it.
 * `cols` lays the choices out in a grid; `note` is a line under them. The
 * tray holds `trayClass` and each choice `itemAttr`=id, for hooks.
 */
export function popMenu<T extends string>(opts: {
  label: () => string;
  items: readonly PopItem<T>[];
  current: () => T;
  onPick: (id: T) => void;
  cols?: number;
  note?: () => string;
  trayClass?: string;
  itemAttr?: string;
  title?: string;
}): { button: HTMLButtonElement; refresh: () => void; dispose: () => void } {
  const btn = button('', () => (lifetime.isOpen ? lifetime.close(true) : open()));
  btn.setAttribute('aria-haspopup', 'true');
  btn.setAttribute('aria-expanded', 'false');
  if (opts.title) btn.title = opts.title;
  const refresh = (): void => { btn.textContent = `${opts.label()} ▾`; };
  const lifetime = anchoredMenu(btn);
  function open(): void {
    const cur = opts.current();
    const t = el('div', { class: `nrl-pop${opts.trayClass ? ` ${opts.trayClass}` : ''}`, attrs: { role: 'menu' } });
    t.style.gridTemplateColumns = `repeat(${opts.cols ?? 1}, minmax(0, auto))`;
    for (const it of opts.items) {
      const b = button(it.label, () => { lifetime.close(true); opts.onPick(it.id); refresh(); });
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', String(it.id === cur));
      if (opts.itemAttr) b.setAttribute(opts.itemAttr, it.id);
      if (it.title) b.title = it.title;
      b.classList.toggle('nrl-sort-active', it.id === cur);
      t.append(b);
    }
    if (opts.note) t.append(el('div', { class: 'nrl-pop-note', text: opts.note() }));
    lifetime.open(t);
  }
  refresh();
  return { button: btn, refresh, dispose: () => lifetime.dispose() };
}
